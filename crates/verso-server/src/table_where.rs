// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Where everyone is at a table, and the game master's call (ADR 0121 item
//! 13; the maintainer, 2026-11-18: when the party splits, *"tem que ser
//! possível invocar o jogador pra ver o mapa certo"*).
//!
//! - `table_here`: a window at the table says which board and which scene it
//!   plays (its play view's open scene), only when that changes. Kept **in
//!   memory only**, per window, and gone with the window (`gone`, from
//!   `table::gone`); a window that runs the table's play is kept but never
//!   listed.
//! - `table_where`: the list, **the game master's and a co-game-master's**
//!   (`Action::Run`): one entry per player, the place of their most recent
//!   window; a player at the table (its roster) who said nothing is listed
//!   with no board.
//! - The event `table-where`: the list again, pushed only to the windows
//!   that run the table's play when a listed place changes, a window goes or
//!   the roster changes — never to a player.
//! - `table_summon`: the game master (or a co-game-master) calls a player,
//!   or every player, to a board's scene. Each called player's window that
//!   **sees the board** hears `table-summon` (the board in its own terms,
//!   the scene's id, a rectangle and a number — never a name or anything of
//!   the board); a called player who does not see it is told nothing and is
//!   named back in `unseen`.
//!
//! - Where the table is playing ([`playing`], told in `table_dashboard`):
//!   the boards the windows that run the play were on, or called to, last
//!   first; the asker is told the first of them it sees, and of its scene
//!   only when it is served it — nothing says there was another before.
//!
//! Every path a window hears is in its own terms (a share's from its root).

use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::sync::Arc;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};

use serde_json::{Value, json};
use verso_contract::{
    ContractError, TableNow, TablePlace, TableSummon, TableSummoned, TableWhere, TableWhereChanged,
};
use verso_service::lock;

use crate::access::{Action, Kind, Right};
use crate::auth::Who;
use crate::campaign;
use crate::db::DOOR_ID_MOST;
use crate::rpc::{arg, blocking, to_value};
use crate::state::Server;
use crate::table_play::{At, failed, refused};

/// The commands.
pub const COMMANDS: [&str; 3] = ["table_here", "table_where", "table_summon"];

#[must_use]
pub fn is_command(cmd: &str) -> bool {
    COMMANDS.contains(&cmd)
}

/// Where one window plays, as kept.
#[derive(Clone, PartialEq, Eq)]
struct Place {
    folder: String,
    root: String,
    account: String,
    name: String,
    /// The board, a path of the folder.
    board: Option<String>,
    scene: Option<String>,
    /// When it was said: the most recent window of an account wins.
    seq: u64,
}

/// A board the table's play was run on, a path of the folder, and its scene.
type Run = (String, Option<String>);

/// The most boards remembered of a table: the game master opens a hidden
/// board or two between the ones the players see.
const RUN_MOST: usize = 8;

/// The places of the windows, by client id; and the calls' numbers.
#[derive(Default)]
pub struct Places {
    map: Mutex<HashMap<String, Place>>,
    /// The boards of each table (folder, root) its play was run on, the last
    /// first, each once, with the scene: at most [`RUN_MOST`].
    run: Mutex<HashMap<(String, String), VecDeque<Run>>>,
    seq: AtomicU64,
    calls: AtomicU32,
}

/// The play of the table at `root` is run on `board`'s `scene` now.
fn ran(server: &Server, (folder, root): (&str, &str), board: &str, scene: Option<&str>) {
    let mut run = lock(&server.places.run);
    let list = run.entry((folder.to_owned(), root.to_owned())).or_default();
    list.retain(|(b, _)| b != board);
    list.push_front((board.to_owned(), scene.map(str::to_owned)));
    list.truncate(RUN_MOST);
}

/// Where the table is playing, as the asker of `place` sees it: the last
/// board it was run on that is still a board of the table (`here`) the asker
/// sees; its scene only when the asker is served it.
pub(crate) fn playing(
    server: &Server,
    place: &At,
    here: &dyn Fn(&str) -> bool,
) -> Option<TableNow> {
    let list: Vec<Run> = lock(&server.places.run)
        .get(&(place.folder.clone(), place.root.clone()))
        .map(|l| l.iter().cloned().collect())
        .unwrap_or_default();
    list.into_iter().find_map(|(board, scene)| {
        if !here(&board) || !place.sees(server, &board) {
            return None;
        }
        let scene = scene.filter(|sc| {
            place.master
                || place.runs
                || crate::table_scene_seen::served_kept(
                    server,
                    (&place.key, &place.folder),
                    &place.account,
                    &board,
                )
                .contains(sc)
        });
        Some(TableNow {
            board: place.rel(&board)?,
            scene,
        })
    })
}

fn scene_ok(scene: &str) -> bool {
    !scene.is_empty() && scene.len() <= DOOR_ID_MOST && !scene.chars().any(char::is_control)
}

/// A rectangle of a board as `presence::bring_of` keeps one: four finite
/// numbers within the world, a positive width and height.
fn rect_of(rect: &[f64]) -> Option<Vec<f64>> {
    if rect.len() != 4 {
        return None;
    }
    let ok = rect
        .iter()
        .enumerate()
        .all(|(i, n)| n.is_finite() && n.abs() <= 1.0e9 && (i < 2 || (*n > 0.0 && *n <= 1.0e8)));
    ok.then(|| rect.to_vec())
}

/// Whether the window `client` runs the table's play at `root`: the game
/// master's every window (the folder's owner on the folder), a
/// co-game-master's.
fn runs(server: &Server, client: &str, owner: bool, root: &str) -> bool {
    owner || crate::access::may_client_id(server, client, Action::Run, root, Kind::Table)
}

pub async fn command(
    server: &Arc<Server>,
    who: &Arc<Who>,
    client: &str,
    cmd: &str,
    args: Value,
) -> Result<Value, ContractError> {
    let named: Option<String> = arg(&args, "table")?;
    let (s, w, c) = (Arc::clone(server), Arc::clone(who), client.to_owned());
    let place = blocking(move || crate::table_play::at(&s, &w, &c, named.as_deref())).await?;
    let (s, c) = (Arc::clone(server), client.to_owned());
    match cmd {
        "table_here" => {
            let board: Option<String> = arg(&args, "board")?;
            let scene: Option<String> = arg(&args, "scene")?;
            if scene.as_deref().is_some_and(|x| !scene_ok(x))
                || (scene.is_some() && board.is_none())
            {
                return Err(refused("not a scene of a board"));
            }
            blocking(move || {
                let board = match board {
                    Some(b) => Some(crate::table_pause::board_of(&s, &place, &b)?),
                    None => None,
                };
                // Only a scene she is served is a place of hers (Fable
                // 2026-11-21 server B3): any other id, made up or secret, is
                // taken as no scene, with the same answer.
                let scene = scene.filter(|sc| {
                    place.runs
                        || place.master
                        || board.as_deref().is_some_and(|b| {
                            crate::table_scene_seen::is_served(
                                &s,
                                &place.key,
                                &place.account,
                                b,
                                sc,
                            )
                        })
                });
                here(&s, &c, &place, board, scene);
                Ok(Value::Null)
            })
            .await
        }
        "table_where" => {
            place.run_only()?;
            blocking(move || {
                let scope = place.scope.clone();
                to_value(TableWhere {
                    table: place.table_name(),
                    people: listed(&s, (&place.folder, &place.root), scope.as_ref()),
                })
            })
            .await
        }
        "table_summon" => {
            place.run_only()?;
            let given: String = arg(&args, "board")?;
            let scene: String = arg(&args, "scene")?;
            let only: Option<String> = arg(&args, "who")?;
            let rect: Option<Vec<f64>> = arg(&args, "rect")?;
            if !scene_ok(&scene) {
                return Err(refused("not a scene of a board"));
            }
            let rect = match rect {
                Some(r) => Some(rect_of(&r).ok_or_else(|| refused("not a place of a board"))?),
                None => None,
            };
            blocking(move || {
                let board = crate::table_pause::board_of(&s, &place, &given)?;
                summon(&s, &place, (&board, &scene), only.as_deref(), rect)
            })
            .await
        }
        _ => Err(refused("no such command")),
    }
}

/// The window `client` plays `board`'s `scene` (none: no board): kept, and
/// the list told again when a listed place changed.
fn here(server: &Server, client: &str, place: &At, board: Option<String>, scene: Option<String>) {
    let seq = server.places.seq.fetch_add(1, Ordering::Relaxed);
    let now = Place {
        folder: place.folder.clone(),
        root: place.root.clone(),
        account: place.account.clone(),
        name: place.name.clone(),
        board,
        scene,
        seq,
    };
    {
        let mut map = lock(&server.places.map);
        if let Some(was) = map.get(client)
            && (Place {
                seq: was.seq,
                ..now.clone()
            }) == *was
        {
            return;
        }
        map.insert(client.to_owned(), now.clone());
    }
    if let Some(board) = now.board.as_deref()
        && (place.runs || place.master)
    {
        ran(
            server,
            (&place.folder, &place.root),
            board,
            now.scene.as_deref(),
        );
    }
    // The ambience of the scene it plays now (ADR 0124 item 11).
    crate::table_sound::moved(
        server,
        client,
        &now.folder,
        now.board.as_deref().zip(now.scene.as_deref()),
    );
    // A window that runs the play is kept but never listed: nothing changed
    // in the list.
    if !place.runs && !place.master {
        tell(server, (&place.folder, &place.root));
    }
}

/// Where the window `client` plays, as it last said: its folder, board (a
/// path of the folder) and scene; none when it said no scene (ADR 0124
/// item 11: the ambience a window hears).
pub(crate) fn place_of(server: &Server, client: &str) -> Option<(String, String, String)> {
    let map = lock(&server.places.map);
    let p = map.get(client)?;
    Some((p.folder.clone(), p.board.clone()?, p.scene.clone()?))
}

/// The window `client` went: its place goes, and the list is told again.
pub fn gone(server: &Server, client: &str) {
    let was = lock(&server.places.map).remove(client);
    if let Some(p) = was {
        tell(server, (&p.folder, &p.root));
    }
}

/// The table's roster changed (a window came to or left the Table panel):
/// the list is told again.
pub fn roster_changed(server: &Server, folder: &str, root: &str) {
    tell(server, (folder, root));
}

/// The players at the table rooted at `root` of `folder` and where each
/// plays, the boards in the terms of a window of `scope`.
fn listed(
    server: &Server,
    (folder, root): (&str, &str),
    scope: Option<&crate::scope::Scope>,
) -> Vec<TablePlace> {
    // Each account's most recent window, by account; then whether each
    // window runs the play (asked outside the lock of the places).
    let silent = crate::table::silent_now(server);
    let kept: Vec<(String, Place)> = lock(&server.places.map)
        .iter()
        .filter(|(c, p)| p.folder == folder && p.root == root && !silent.contains(*c))
        .map(|(c, p)| (c.clone(), p.clone()))
        .collect();
    let owners: HashMap<String, bool> = lock(&server.clients)
        .iter()
        .filter(|(_, c)| c.folder.as_ref().is_some_and(|(f, _)| f == folder))
        .map(|(id, c)| (id.clone(), c.owner))
        .collect();
    let running = |client: &str| {
        runs(
            server,
            client,
            owners.get(client).copied().unwrap_or(false),
            root,
        )
    };
    let mut runners: HashSet<String> = HashSet::new();
    let mut by: BTreeMap<String, Place> = BTreeMap::new();
    for (client, p) in kept {
        if running(&client) {
            runners.insert(p.account.clone());
            continue;
        }
        if by.get(&p.account).is_none_or(|q| q.seq < p.seq) {
            by.insert(p.account.clone(), p);
        }
    }
    let mut people: Vec<TablePlace> = Vec::new();
    for (account, p) in &by {
        if runners.contains(account) {
            continue;
        }
        let board = p.board.as_deref().and_then(|b| match scope {
            Some(s) => s.to_rel(b),
            None => Some(b.to_owned()),
        });
        people.push(TablePlace {
            by_id: account.clone(),
            name: p.name.clone(),
            scene: board.as_ref().and(p.scene.clone()),
            board,
        });
    }
    // At the table and said nothing: out of any scene.
    for (client, account, name) in crate::table::seated(server, folder, root) {
        if by.contains_key(&account)
            || runners.contains(&account)
            || people.iter().any(|x| x.by_id == account)
            || running(&client)
        {
            continue;
        }
        people.push(TablePlace {
            by_id: account,
            name,
            board: None,
            scene: None,
        });
    }
    people.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.by_id.cmp(&b.by_id)));
    people
}

/// Every window on `folder` that runs the play at `root` hears the list, in
/// its own terms. Never a player's, never a phone's.
fn tell(server: &Server, (folder, root): (&str, &str)) {
    type Window = (String, Option<crate::scope::Scope>, bool);
    let windows: Vec<Window> = lock(&server.clients)
        .iter()
        .filter(|(_, c)| !c.phone && c.folder.as_ref().is_some_and(|(f, _)| f == folder))
        .map(|(id, c)| (id.clone(), c.scope.clone(), c.owner))
        .collect();
    let mut plain: Option<Vec<TablePlace>> = None;
    for (id, scope, owner) in windows {
        if !runs(server, &id, owner, root) {
            continue;
        }
        let (table, people) = match &scope {
            Some(s) if campaign::key(&s.root) == campaign::key(root) => {
                (String::new(), listed(server, (folder, root), Some(s)))
            }
            Some(_) => continue,
            None => (
                root.to_owned(),
                plain
                    .get_or_insert_with(|| listed(server, (folder, root), None))
                    .clone(),
            ),
        };
        let payload: TableWhereChanged = TableWhere { table, people };
        server.push(
            &[id],
            &json!({ "event": "table-where", "payload": payload }),
        );
    }
}

/// The players called: `only`, or every player of the table (never a
/// co-game-master); each window of theirs that sees the board hears the
/// call.
fn summon(
    server: &Server,
    place: &At,
    (board, scene): (&str, &str),
    only: Option<&str>,
    rect: Option<Vec<f64>>,
) -> Result<Value, ContractError> {
    let co: HashSet<String> = server
        .db
        .campaign_right_players(&place.folder, &place.root, Right::CoMaster)
        .map_err(failed)?
        .into_iter()
        .collect();
    let players: Vec<(String, String)> =
        crate::campaign_cmds::players_in(server, &place.folder, &place.root)?
            .into_iter()
            .filter(|p| !co.contains(&p.id))
            .filter(|p| only.is_none_or(|o| o == p.id))
            .map(|p| (p.id, p.name))
            .collect();
    if only.is_some() && players.is_empty() {
        return Err(refused("not a player of this table"));
    }
    ran(server, (&place.folder, &place.root), board, Some(scene));
    let closed = campaign::closed_for(server, &place.folder, &place.root, true);
    let sees = |account: &str| {
        !closed && !crate::campaign_serve::is_hidden(server, &place.key, Some(account), board)
    };
    // A scene she is not served (secret, or none of the board's) is no
    // place to call her to: its id and the place never reach her (decided
    // 2026-12-06); the game master is named her, to release it first.
    let served = |account: &str| {
        crate::table_scene_seen::served_kept(server, (&place.key, &place.folder), account, board)
            .contains(scene)
    };
    let (seeing, unseen): (Vec<_>, Vec<_>) = players.iter().partition(|(id, _)| sees(id));
    let (called, hidden): (Vec<_>, Vec<_>) = seeing.into_iter().partition(|(id, _)| served(id));
    let called: HashSet<&str> = called.into_iter().map(|(id, _)| id.as_str()).collect();
    let named = |v: Vec<&(String, String)>| -> Vec<String> {
        v.into_iter().map(|(_, name)| name.clone()).collect()
    };
    let (unseen, scene_hidden) = (named(unseen), named(hidden));
    type Window = (String, String, Option<crate::scope::Scope>, bool);
    let windows: Vec<Window> = lock(&server.clients)
        .iter()
        .filter(|(_, c)| c.folder.as_ref().is_some_and(|(f, _)| *f == place.folder))
        .filter(|(_, c)| called.contains(c.account.as_str()))
        .map(|(id, c)| (id.clone(), c.account.clone(), c.scope.clone(), c.owner))
        .collect();
    let n = server.places.calls.fetch_add(1, Ordering::Relaxed);
    let mut reached: u32 = 0;
    for (id, _, scope, owner) in windows {
        // A window that runs the play is not called (it is not a player's).
        if runs(server, &id, owner, &place.root) {
            continue;
        }
        let (table, path) = match &scope {
            Some(s) => match s.to_rel(board) {
                Some(rel) if campaign::key(&s.root) == campaign::key(&place.root) => {
                    (String::new(), rel)
                }
                _ => continue,
            },
            None => (place.root.clone(), board.to_owned()),
        };
        let payload = TableSummon {
            table,
            board: path,
            scene: scene.to_owned(),
            rect: rect.clone(),
            n,
        };
        server.push(
            &[id],
            &json!({ "event": "table-summon", "payload": payload }),
        );
        reached = reached.saturating_add(1);
    }
    to_value(TableSummoned {
        reached,
        unseen,
        scene_hidden,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_rectangle_is_four_finite_numbers_of_a_positive_size() {
        assert_eq!(
            rect_of(&[1.0, 2.0, 3.0, 4.0]),
            Some(vec![1.0, 2.0, 3.0, 4.0])
        );
        assert_eq!(rect_of(&[1.0, 2.0, 3.0]), None);
        assert_eq!(rect_of(&[1.0, 2.0, 0.0, 4.0]), None);
        assert_eq!(rect_of(&[1.0, 2.0, 3.0, -4.0]), None);
        assert_eq!(rect_of(&[f64::NAN, 2.0, 3.0, 4.0]), None);
        assert_eq!(rect_of(&[2.0e9, 2.0, 3.0, 4.0]), None);
        assert_eq!(rect_of(&[0.0, 0.0, 2.0e8, 4.0]), None);
    }

    #[test]
    fn a_scene_is_a_short_id_with_no_control_character() {
        assert!(scene_ok("s"));
        assert!(!scene_ok(""));
        assert!(!scene_ok("a\nb"));
        assert!(!scene_ok(&"x".repeat(DOOR_ID_MOST + 1)));
    }
}
