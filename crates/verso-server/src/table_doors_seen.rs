// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The doors a player sees and turns (decided by the maintainer on
//! 2026-11-22, "É PRA PORTA APARECER PARA JOGADOR ABRIR SIM!"; it replaces
//! ADR 0121 item 7's "only the game master opens a door"). A player is told
//! of a door — where its icon goes (its wall's middle), open or shut,
//! locked or not — only while she sees it: in a scene with vision, when the
//! floor before it, on either side, is in her sight now
//! (`verso_core::board_vision::faces`), or, in the dark too, when a token
//! she sees through touches the door (`touches`, decided 2026-12-23): she
//! finds it with her hand, and may open it; in a scene without vision,
//! when the scene has no painted fog (fails closed: a fogged scene without
//! vision tells her of none). A secret door is never told, and no wall ever
//! is (`board_sight`'s allowlist stands).
//!
//! - `table_doors_seen`: the doors the asker sees now on a board of her
//!   table (the game master: every door, the secret ones too).
//! - `table_door_turn`: open a shut door or shut an open one, the asker
//!   seeing it and it not locked; refused with words when it is locked. Its
//!   state is the table's play state (`table_doors.rs`), the game master's
//!   windows hear it as his own change, the windows of who sees the door
//!   are told the doors changed ([`tell_players`]: `table-doors-seen`, no
//!   state in it), and the players' sight follows.

use std::collections::{BTreeSet, HashMap};
use std::sync::Arc;

use serde_json::{Value, json};
use verso_contract::{ContractError, DoorSeen, DoorsChange, TableDoorsChanged, TableDoorsSeen};
use verso_core::board_fog::Raster;
use verso_core::board_vision::{faces, touches};
use verso_service::lock;

use crate::auth::Who;
use crate::db::DoorRow;
use crate::rpc::{arg, blocking, to_value};
use crate::state::Server;
use crate::table_play::{At, failed, refused};

/// The commands.
pub const COMMANDS: [&str; 2] = ["table_doors_seen", "table_door_turn"];

#[must_use]
pub fn is_command(cmd: &str) -> bool {
    COMMANDS.contains(&cmd)
}

/// What a player is told of a locked door she tried.
pub const LOCKED: &str = "this door is locked";
/// What she is told of a door she does not see (or that is none).
const UNSEEN: &str = "no door you see there";

fn num(v: &Value) -> Option<f64> {
    v.as_f64().filter(|x| x.is_finite())
}

/// A door as its scene's file has it: its wall's id and line on the board.
pub(crate) struct Written<'a> {
    pub(crate) wall: &'a str,
    pub(crate) line: [f64; 4],
    pub(crate) open: bool,
    pub(crate) locked: bool,
    pub(crate) secret: bool,
}

/// The scene the element `el` is, if it is one.
pub(crate) fn scene_of(el: &Value) -> Option<&Value> {
    el.pointer("/customData/canvas/verso/scene")
        .or_else(|| el.pointer("/verso/scene"))
}

/// Whether the scene has painted fog, or stands covered by it.
pub(crate) fn fogged(scene: &Value) -> bool {
    scene.get("fog").is_some() || scene.get("fogged").is_some()
}

/// The doors of `scene`, whose corner is at `(x, y)` on the board.
pub(crate) fn doors_in(scene: &Value, (x, y): (f64, f64)) -> impl Iterator<Item = Written<'_>> {
    let segs = scene
        .pointer("/walls/segments")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or_default();
    segs.iter().filter_map(move |seg| {
        let door = seg.get("door").filter(|d| d.is_object())?;
        let wall = seg.get("id").and_then(Value::as_str)?;
        let line: Vec<f64> = seg
            .get("line")
            .and_then(Value::as_array)
            .map(|l| l.iter().filter_map(num).collect())
            .unwrap_or_default();
        let [a, b, c, d] = line[..] else {
            return None;
        };
        let is = |k: &str| door.get(k) == Some(&Value::Bool(true));
        Some(Written {
            wall,
            line: [x + a, y + b, x + c, y + d],
            open: is("open"),
            locked: is("locked"),
            secret: is("secret"),
        })
    })
}

/// Whether a player whose sight of the scene `played` is `view` sees the
/// door on `line`, or touches it with a token of hers. With no vision in the scene all of it is hers, but under
/// its painted fog (fails closed).
pub(crate) fn before_her(
    played: &verso_core::board_move::Scene,
    line: &[f64; 4],
    (view, fogged): (Option<&verso_core::board_vision::SceneView>, bool),
    open: &dyn Fn(&str, bool) -> bool,
) -> bool {
    match (view, Raster::of(&played.rect)) {
        (Some(v), Some(ra)) => {
            faces(played, line, (&ra, &v.insight), open)
                || v.bodies.iter().any(|b| touches(played, line, b, open))
        }
        _ => !fogged,
    }
}

/// The doors of `board` the asker sees now.
pub(crate) fn seen(
    server: &Server,
    place: &At,
    board: &str,
) -> Result<Vec<DoorSeen>, ContractError> {
    let entries = crate::table_sight_cmds::entries_now(server, place, board)?;
    let els = crate::table_sight::latest(&entries);
    let kept: HashMap<(String, String), (bool, bool)> = server
        .db
        .doors_of(&place.folder, &place.root, board)
        .map_err(failed)?
        .into_iter()
        .map(|d| ((d.scene, d.wall), (d.open, d.locked)))
        .collect();
    let all = place.runs;
    let eyes = if all {
        None
    } else {
        Some(crate::table_sight_cmds::eyes_of_place(server, place, board))
    };
    // A scene hidden from the players is none of hers, by its own mark or by
    // the hidden group it stands in: one she is served, as everywhere else.
    let hers = if all {
        BTreeSet::new()
    } else {
        crate::table_scene_seen::served_kept(
            server,
            (&place.key, &place.folder),
            &place.account,
            board,
        )
    };
    let mut out = Vec::new();
    for (id, el, json) in &els {
        let Some(scene) = scene_of(el) else {
            continue;
        };
        if !all && !hers.contains(id) {
            continue;
        }
        // The scene's place, its file's while only players are in the room
        // (`place_of`): read of the element alone, a board they opened
        // before the game master had no door at all (2026-12-22).
        let (Some([x, y, _, _]), Some(played)) = (
            verso_core::board_fog::place_of(el),
            verso_core::scene_cache::scene_of_entry(json),
        ) else {
            continue;
        };
        let view = eyes.as_ref().and_then(|e| e.scenes.get(id.as_str()));
        // Another door of the scene stops her eyes while it is shut.
        let open = |w: &str, start: bool| {
            kept.get(&(id.clone(), w.to_owned()))
                .map_or(start, |(open, _)| *open)
        };
        let fogged = fogged(scene);
        for door in doors_in(scene, (x, y)) {
            if !all && door.secret {
                continue;
            }
            let sees = all
                || eyes.is_some()
                    && before_her(
                        &played,
                        &door.line,
                        (view.map(AsRef::as_ref), fogged),
                        &open,
                    );
            if !sees {
                continue;
            }
            let (open, locked) = kept
                .get(&(id.clone(), door.wall.to_owned()))
                .copied()
                .unwrap_or((door.open, door.locked));
            out.push(DoorSeen {
                scene: id.clone(),
                wall: door.wall.to_owned(),
                x: (door.line[0] + door.line[2]) / 2.0,
                y: (door.line[1] + door.line[3]) / 2.0,
                open,
                locked,
            });
        }
    }
    Ok(out)
}

pub async fn command(
    server: &Arc<Server>,
    who: &Arc<Who>,
    client: &str,
    cmd: &str,
    args: Value,
) -> Result<Value, ContractError> {
    let named: Option<String> = arg(&args, "table")?;
    let given: String = arg(&args, "board")?;
    let (s, w, c) = (Arc::clone(server), Arc::clone(who), client.to_owned());
    let place = blocking(move || crate::table_play::at(&s, &w, &c, named.as_deref())).await?;
    let board = crate::table_sight_cmds::board_of(server, &place, &given)?;
    let s = Arc::clone(server);
    match cmd {
        "table_doors_seen" => {
            blocking(move || {
                to_value(TableDoorsSeen {
                    table: place.table_name(),
                    board: given,
                    doors: seen(&s, &place, &board)?,
                })
            })
            .await
        }
        "table_door_turn" => {
            let scene: String = arg(&args, "scene")?;
            let wall: String = arg(&args, "wall")?;
            let asker = client.to_owned();
            blocking(move || {
                let now = seen(&s, &place, &board)?;
                let Some(d) = now.iter().find(|d| d.scene == scene && d.wall == wall) else {
                    return Err(refused(UNSEEN));
                };
                if d.locked && !place.runs {
                    return Err(refused(LOCKED));
                }
                let row = DoorRow {
                    scene: scene.clone(),
                    wall: wall.clone(),
                    open: !d.open,
                    locked: d.locked,
                };
                let kept =
                    s.db.door_set(&place.folder, &place.root, &board, &row)
                        .map_err(failed)?;
                if !kept {
                    return Err(refused(
                        "this table keeps the state of as many doors as it can",
                    ));
                }
                crate::collab::sight_changed(&s, &place.key, &board);
                tell(&s, &place, (&asker, &given), &row);
                tell_players(&s, &place, (&asker, &board), Some((&scene, &wall)));
                to_value(TableDoorsSeen {
                    table: place.table_name(),
                    board: given.clone(),
                    doors: seen(&s, &place, &board)?,
                })
            })
            .await
        }
        _ => Err(refused("no such command")),
    }
}

/// The windows of the table's folder but the asker's own, and whether each
/// runs the play, and makes the players' tiles.
pub(crate) fn windows(server: &Server, place: &At, asker: &str) -> Vec<Window> {
    lock(&server.clients)
        .iter()
        .filter(|(id, _)| id.as_str() != asker)
        .filter(|(_, c)| c.folder.as_ref().is_some_and(|(f, _)| *f == place.folder))
        .map(|(id, c)| Window {
            id: id.clone(),
            account: c.account.clone(),
            scope: c.scope.clone(),
            runs: c.scope.is_none()
                && crate::access::may_client(
                    server,
                    c,
                    crate::access::Action::Run,
                    &place.root,
                    crate::access::Kind::Table,
                ),
            cuts: c.scope.is_none()
                && crate::access::may_client(
                    server,
                    c,
                    crate::access::Action::FogTiles,
                    &place.root,
                    crate::access::Kind::Table,
                ),
        })
        .collect()
}

pub(crate) struct Window {
    pub(crate) id: String,
    account: String,
    scope: Option<crate::scope::Scope>,
    pub(crate) runs: bool,
    /// Cuts and uploads a map's tiles (`Action::FogTiles`).
    pub(crate) cuts: bool,
}

/// The place of the player's window `w`, at the table of `place`, and the
/// window's id.
pub(crate) fn hers(place: &At, w: Window) -> (String, At) {
    let at = At {
        folder: place.folder.clone(),
        key: place.key.clone(),
        root: place.root.clone(),
        scope: w.scope,
        master: false,
        runs: false,
        pauses: false,
        fog_tiles: false,
        account: w.account,
        name: String::new(),
        veil: Arc::clone(&place.veil),
    };
    (w.id, at)
}

/// The players who see the door `which` of `board` (a path of the folder)
/// now — any of its doors, when none is named — are told its doors changed,
/// and ask again what they see: the game master's lock, unlock or reset
/// changes nothing else of what they are served, and the icon kept its old
/// state (the review of 2026-12-22). One who sees no such door hears
/// nothing: not that a door she has not found was touched.
pub(crate) fn tell_players(
    server: &Server,
    place: &At,
    (asker, board): (&str, &str),
    which: Option<(&str, &str)>,
) {
    let mut sees: HashMap<String, bool> = HashMap::new();
    for w in windows(server, place, asker) {
        if w.runs {
            continue;
        }
        let (id, hers) = hers(place, w);
        let Some(named) = hers.rel(board) else {
            continue;
        };
        let told = *sees.entry(hers.account.clone()).or_insert_with(|| {
            hers.sees(server, board)
                && seen(server, &hers, board).is_ok_and(|doors| {
                    doors
                        .iter()
                        .any(|d| which.is_none_or(|(s, w)| d.scene == s && d.wall == w))
                })
        });
        if told {
            server.push(
                &[id],
                &json!({ "event": "table-doors-seen", "payload": { "table": hers.table_name(), "board": named } }),
            );
        }
    }
}

/// The game master's windows hear the turn as a change of his own (they
/// keep every door's state); the players' only that the doors changed.
fn tell(server: &Server, place: &At, (asker, board): (&str, &str), row: &DoorRow) {
    let masters: Vec<String> = windows(server, place, asker)
        .into_iter()
        .filter(|w| w.runs)
        .map(|w| w.id)
        .collect();
    let table = place.table_name();
    if !masters.is_empty() {
        let payload = TableDoorsChanged {
            table: table.clone(),
            board: board.to_owned(),
            change: DoorsChange::Set {
                scene: row.scene.clone(),
                wall: row.wall.clone(),
                open: row.open,
                locked: row.locked,
            },
        };
        server.push(
            &masters,
            &json!({ "event": "table-doors", "payload": payload }),
        );
        server.push(
            &masters,
            &json!({ "event": "table-doors-seen", "payload": { "table": table, "board": board } }),
        );
    }
}
