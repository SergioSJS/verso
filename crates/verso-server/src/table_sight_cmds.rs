// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The commands of token vision (ADR 0121 item 10, step T12; contract
//! `verso_contract::table_sight`):
//!
//! - `table_sight_drag` (a player, `MoveToken` on the token's note): a live
//!   drag's place in a scene whose sight follows the drag (Q5b), at most 5
//!   a second per account. **Only judged places feed sight** (N-B1): the
//!   move from the room's place to it must pass `judge_move` (walls,
//!   bounds, the pause); a refused place feeds nothing and the answer says
//!   only `taken: false`, never why. `end` lets the room's place stand again.
//! - `table_sight_view` (the game master or a co-game-master): one token's
//!   sight, its scope's memory and ghosts, as its player is served them —
//!   the game master's token view, nothing served to anyone; with no token,
//!   every player's sight put together (his outline of the players' sight).
//! - `table_sight_scope` (the game master's alone): the fog's scope about to
//!   change — the memories merged as the dialog says (item 8, N-B3): to *per
//!   party* the union of all; to *per player* each player gets every memory
//!   they were served (the party's, their tokens'); to *per token* each token
//!   its own and its players'. Nothing is taken away.
//! - `table_ghost_remove` (the game master's alone, N-M9): one ghost of a
//!   token, from every unit.
//!
//! Reset and forget are `table_fog.rs`'s. Every act that changes what a
//! player is shown makes the room's shadows follow (`collab::sight_changed`).

use std::collections::{BTreeMap, HashMap};
use std::sync::Arc;

use serde_json::Value;
use verso_contract::{ContractError, FogCleared, SightDrag, SightGhost, SightGlow, TableSight};
use verso_core::board_fog::{Bits, Raster};
use verso_core::board_light::Glow;
use verso_core::board_move::{Play, judge_move};
use verso_core::board_vision::{Ghost, SceneView, Scope, Through};

use crate::access::{Action, Kind};
use crate::auth::Who;
use crate::board_sight::Entries;
use crate::db::DOOR_ID_MOST;
use crate::rpc::{arg, blocking, to_value};
use crate::state::Server;
use crate::table_play::{At, failed, refused};
use crate::table_sight::{Vision, forget_kept, live_pace, rect, seers_of, set_live};

/// The commands.
pub const COMMANDS: [&str; 4] = [
    "table_sight_drag",
    "table_sight_view",
    "table_sight_scope",
    "table_ghost_remove",
];

#[must_use]
pub fn is_command(cmd: &str) -> bool {
    COMMANDS.contains(&cmd)
}

/// What one who may not change the fog is told.
const NOT_YOURS: &str = "only the game master changes the fog";

fn id_ok(id: &str, what: &str) -> Result<(), ContractError> {
    if id.is_empty() || id.len() > DOOR_ID_MOST || id.chars().any(char::is_control) {
        return Err(refused(what));
    }
    Ok(())
}

/// The board the window named: a board of this table the asker sees.
pub(crate) fn board_of(server: &Server, place: &At, given: &str) -> Result<String, ContractError> {
    let full = place.full(given)?;
    let here = place
        .veil
        .table(&full)
        .is_some_and(|t| crate::campaign::key(&t.root) == crate::campaign::key(&place.root));
    if !crate::readers::is_board(&full) || !here || !place.sees(server, &full) {
        return Err(refused("not a board of this table"));
    }
    Ok(full)
}

/// The board's entries now: its room's — over its file while no window of
/// the whole board drew it in (`collab::board_entries_now`) —, else its
/// file's.
pub(crate) fn entries_now(
    server: &Server,
    place: &At,
    board: &str,
) -> Result<Entries, ContractError> {
    if let Some(e) = crate::collab::board_entries_now(server, &place.key, board) {
        return Ok(e);
    }
    let path = board.to_owned();
    let text = server
        .service
        .with_key(&place.key, move |ws| Ok(ws.read_text(&path)?.text))?;
    let canvas = crate::board_sight::player_reads(&text)
        .ok_or_else(|| refused("this board cannot be read as it is"))?;
    Ok(crate::board_sight::entries_of_canvas(&canvas))
}

/// What the asker is shown of the board's scenes with vision (a read:
/// nothing written): the game master and a co-game-master need none.
pub(crate) fn eyes_of_place(
    server: &Server,
    place: &At,
    board: &str,
) -> Arc<verso_core::board_vision::Eyes> {
    let none = verso_core::board_vision::Eyes::none;
    let Ok(entries) = entries_now(server, place, board) else {
        return none();
    };
    match Vision::of(server, &place.key, board, &entries, Some(&place.veil)) {
        Some(v) => v.eyes(
            server,
            &place.account,
            &place.veil.view(&place.account),
            false,
        ),
        None => none(),
    }
}

fn deflated(ra: &Raster, bits: &Bits) -> String {
    verso_core::board_fog::served(ra, bits)["bits"]
        .as_str()
        .unwrap_or_default()
        .to_owned()
}

fn ghost_out(g: &Ghost) -> SightGhost {
    let s = |k: &str| {
        g.face
            .get(k)
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_owned()
    };
    SightGhost {
        id: g.id.clone(),
        x: g.at[0],
        y: g.at[1],
        w: g.at[2],
        h: g.at[3],
        name: s("name"),
        image: s("image"),
    }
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
    let s = Arc::clone(server);
    let client = client.to_owned();
    match cmd {
        "table_sight_drag" => {
            let token: String = arg(&args, "token")?;
            let x: f64 = arg(&args, "x")?;
            let y: f64 = arg(&args, "y")?;
            let end: Option<bool> = arg(&args, "end")?;
            let key = place.key.clone();
            let lapse = board_of(&s, &place, &given).ok();
            let s2 = Arc::clone(&s);
            let out = blocking(move || {
                drag(
                    &s,
                    &place,
                    (&client, &given),
                    &token,
                    ([x, y], end == Some(true)),
                )
            })
            .await?;
            // A live place lapses with no word of its own: the players'
            // sight is worked out again from the room's places once it has
            // (the real-Mac review of 2026-11-23), the last drag's alone.
            if end != Some(true)
                && let Some(board) = lapse
            {
                let n = crate::table_sight::lapse_asked(&key, &board);
                tokio::spawn(async move {
                    tokio::time::sleep(crate::table_sight::LIVE_LAPSES).await;
                    if crate::table_sight::lapse_is_last(&key, &board, n) {
                        let _ = blocking(move || {
                            crate::collab::sight_changed(&s2, &key, &board);
                            Ok::<(), ContractError>(())
                        })
                        .await;
                    }
                });
            }
            Ok(out)
        }
        "table_sight_view" => {
            place.run_only()?;
            let scene: String = arg(&args, "scene")?;
            let token: Option<String> = arg(&args, "token")?;
            blocking(move || view(&s, &place, &given, &scene, token.as_deref())).await
        }
        "table_sight_scope" => {
            if !place.pauses {
                return Err(refused(NOT_YOURS));
            }
            let scene: String = arg(&args, "scene")?;
            let to: String = arg(&args, "to")?;
            let to = Scope::of_word(&to).ok_or_else(|| refused("not a scope of the fog"))?;
            blocking(move || scope(&s, &place, &given, &scene, to)).await
        }
        "table_ghost_remove" => {
            if !place.pauses {
                return Err(refused(NOT_YOURS));
            }
            let scene: String = arg(&args, "scene")?;
            let token: String = arg(&args, "token")?;
            blocking(move || {
                id_ok(&scene, "not a scene of a board")?;
                id_ok(&token, "not a token of a scene")?;
                let board = board_of(&s, &place, &given)?;
                let n =
                    s.db.ghost_remove(&place.folder, &place.root, (&board, &scene), None, &token)
                        .map_err(failed)?;
                changed(&s, &place, &board, &scene);
                to_value(FogCleared {
                    table: place.table_name(),
                    board: given,
                    scene,
                    cleared: u32::try_from(n).unwrap_or(u32::MAX),
                })
            })
            .await
        }
        _ => Err(refused("no such command")),
    }
}

/// What the table keeps of a scene's sight changed: forgotten from memory,
/// and the room's shadows follow.
pub(crate) fn changed(server: &Server, place: &At, board: &str, scene: &str) {
    forget_kept(&place.folder, &place.root, board, scene);
    crate::collab::sight_changed(server, &place.key, board);
}

fn drag(
    server: &Server,
    place: &At,
    (client, given): (&str, &str),
    token: &str,
    (at, end): ([f64; 2], bool),
) -> Result<Value, ContractError> {
    let no = || to_value(SightDrag { taken: false });
    id_ok(token, "not a token of a scene")?;
    let board = board_of(server, place, given)?;
    if end {
        let _ = set_live(&place.key, &board, token, None);
        crate::collab::sight_changed(server, &place.key, &board);
        return to_value(SightDrag { taken: true });
    }
    if !at.iter().all(|v| v.is_finite()) || live_pace().take(&place.account).is_some() {
        return no();
    }
    // The room only (its scenes from its file while no window of the
    // whole board drew it in): a drag of a board with no room is no drag.
    let Some(entries) = crate::collab::board_entries_now(server, &place.key, &board) else {
        return no();
    };
    let Some(el) = crate::board_sight::latest_of(&entries, token) else {
        return no();
    };
    let Some(note) = crate::board_sight::file_of(&el).map(str::to_owned) else {
        return no();
    };
    if !crate::board_sight::node(&el).is_some_and(verso_core::canvas_token::is_token_value)
        || !crate::access::may_client_id(server, client, Action::MoveToken, &note, Kind::Note)
    {
        return no();
    }
    let Some(from) = crate::board_moves::rect(&el) else {
        return no();
    };
    let to = rect(at[0], at[1], from[2] - from[0], from[3] - from[1]);
    let Some(vision) = Vision::of(server, &place.key, &board, &entries, Some(&place.veil)) else {
        return no();
    };
    let live = vision
        .scenes
        .iter()
        .any(|s| s.settings.live && s.tokens.iter().any(|t| t.id == token));
    if !live {
        return no();
    }
    // The judge, as a drop is judged: walls, doors as kept, bounds, pause.
    let doors: Option<BTreeMap<(String, String), bool>> = server
        .db
        .doors_of(&place.folder, &place.root, &board)
        .ok()
        .map(|rows| {
            rows.into_iter()
                .map(|d| ((d.scene, d.wall), d.open))
                .collect()
        });
    let paused = crate::table_pause::paused(server, &place.folder, &place.root, &board);
    let door = |s: &str, w: &str| match &doors {
        Some(d) => d.get(&(s.to_owned(), w.to_owned())).copied(),
        None => Some(false),
    };
    let pause = |s: &str| paused.as_ref().is_none_or(|p| p.contains(s));
    let scenes = crate::board_moves::scenes_of_room(&entries);
    let play = Play {
        door: &door,
        paused: &pause,
    };
    if judge_move(&scenes, &from, &to, &play).is_err() {
        return no();
    }
    // A place of a drag already dropped (sent on the way): not fed.
    if !set_live(&place.key, &board, token, Some(to)) {
        return no();
    }
    crate::collab::sight_changed(server, &place.key, &board);
    to_value(SightDrag { taken: true })
}

fn view(
    server: &Server,
    place: &At,
    given: &str,
    scene: &str,
    token: Option<&str>,
) -> Result<Value, ContractError> {
    id_ok(scene, "not a scene of a board")?;
    let board = board_of(server, place, given)?;
    let entries = entries_now(server, place, &board)?;
    let vision = Vision::of(server, &place.key, &board, &entries, Some(&place.veil))
        .ok_or_else(|| refused("no scene with vision on this board"))?;
    let sc = vision
        .scenes
        .iter()
        .find(|s| s.id == scene)
        .ok_or_else(|| refused("no scene with vision on this board"))?;
    let ra = sc.raster;
    // The light over the squares in sight: a token's, the glow its view
    // already made (its player's rule, `SceneView::with_glow`); every
    // player's, the same rule over their union, from the same lit squares.
    let (covered, sight, ghosts, glow) = match token {
        Some(t) => {
            id_ok(t, "not a token of a scene")?;
            let v: SceneView = vision
                .token_view(server, scene, t, &place.veil)
                .ok_or_else(|| refused("not a token of this scene"))?;
            let covered = vision.covered_of(scene, &v).unwrap_or_else(|| {
                let mut c = v.shown.clone();
                c.not();
                c
            });
            (
                deflated(&ra, &covered),
                deflated(&ra, &v.insight),
                v.ghosts.iter().map(ghost_out).collect(),
                v.glow.as_ref().map(|g| glow_out(g, &ra)),
            )
        }
        None => {
            let players: Vec<String> =
                crate::campaign_cmds::players_in(server, &place.folder, &place.root)?
                    .into_iter()
                    .map(|p| p.id)
                    .collect();
            let all = vision
                .players_sight(scene, &place.veil, &players)
                .unwrap_or_else(|| Bits::new(ra.cols, ra.rows, false));
            let glow = vision.glow_over(scene, &all).map(|g| glow_out(&g, &ra));
            (String::new(), deflated(&ra, &all), Vec::new(), glow)
        }
    };
    to_value(TableSight {
        table: place.table_name(),
        board: given.to_owned(),
        scene: scene.to_owned(),
        step: ra.step,
        cols: ra.cols,
        rows: ra.rows,
        covered,
        sight,
        ghosts,
        glow,
    })
}

/// A glow as a view answers it: the served glow's `lit` and `rings`, by
/// the very functions that serve them (`Glow::served`).
fn glow_out(g: &Glow, ra: &Raster) -> SightGlow {
    SightGlow {
        lit: g.lit_text(),
        rings: g.rings_on(ra),
    }
}

/// The units a scope's unit gives its memory to when the scope becomes
/// `to`: by the tokens of the scene (each its id, the players who see
/// through it, and whether its memory is kept its own — a token only chosen
/// players or the game master see through, whose memory never goes to the
/// party).
fn targets(
    from: &str,
    to: Scope,
    players: &[String],
    tokens: &[(String, Vec<String>, bool)],
) -> Vec<String> {
    let token = |id: &str| tokens.iter().find(|(t, _, _)| t == id);
    match to {
        Scope::Party => match from.strip_prefix("t:").and_then(token) {
            Some((_, _, true)) => vec![from.to_owned()],
            _ => vec!["party".to_owned()],
        },
        Scope::Player => {
            if from == "party" {
                players.iter().map(|a| format!("p:{a}")).collect()
            } else if let Some(t) = from.strip_prefix("t:") {
                token(t)
                    .map(|(_, o, _)| o.iter().map(|a| format!("p:{a}")).collect())
                    .unwrap_or_default()
            } else {
                vec![from.to_owned()]
            }
        }
        Scope::Token => {
            if from == "party" {
                tokens.iter().map(|(t, _, _)| format!("t:{t}")).collect()
            } else if let Some(a) = from.strip_prefix("p:") {
                tokens
                    .iter()
                    .filter(|(_, o, _)| o.iter().any(|x| x == a))
                    .map(|(t, _, _)| format!("t:{t}"))
                    .collect()
            } else {
                vec![from.to_owned()]
            }
        }
    }
}

fn scope(
    server: &Server,
    place: &At,
    given: &str,
    scene: &str,
    to: Scope,
) -> Result<Value, ContractError> {
    id_ok(scene, "not a scene of a board")?;
    let board = board_of(server, place, given)?;
    let (f, r) = (place.folder.as_str(), place.root.as_str());
    let players: Vec<String> = crate::campaign_cmds::players_in(server, f, r)?
        .into_iter()
        .map(|p| p.id)
        .collect();
    let entries = entries_now(server, place, &board)?;
    let tokens: Vec<(String, Vec<String>, bool)> =
        match Vision::of(server, &place.key, &board, &entries, Some(&place.veil)) {
            Some(v) => v
                .scenes
                .iter()
                .filter(|s| s.id == scene)
                .flat_map(|s| s.tokens.iter())
                .map(|t| {
                    let kept = matches!(t.through, Through::Chosen(_) | Through::Master);
                    (t.id.clone(), seers_of(&players, &place.veil, t), kept)
                })
                .collect(),
            None => Vec::new(),
        };
    let units = server
        .db
        .sight_units(f, r, (&board, scene))
        .map_err(failed)?;
    // Each target's memory: the union of what every source gives it.
    let mut explored: HashMap<String, Bits> = HashMap::new();
    let mut ghosts: HashMap<String, Vec<Ghost>> = HashMap::new();
    for from in &units {
        let spot = (board.as_str(), scene, from.as_str());
        let e = server.db.explored_of(f, r, spot).map_err(failed)?;
        let g = server.db.ghosts_of(f, r, spot).map_err(failed)?;
        for t in targets(from, to, &players, &tokens) {
            if t == *from {
                continue;
            }
            if let Some(e) = &e {
                match explored.get_mut(&t) {
                    Some(have) if have.cols == e.cols && have.rows == e.rows => have.or(e),
                    Some(_) => {}
                    None => {
                        explored.insert(t.clone(), e.clone());
                    }
                }
            }
            ghosts.entry(t).or_default().extend(g.iter().cloned());
        }
    }
    let mut n = 0_u32;
    for (t, e) in &explored {
        if server
            .db
            .explored_add(f, r, (&board, scene, t), e)
            .map_err(failed)?
            .is_some()
        {
            n += 1;
        }
    }
    for (t, gs) in &ghosts {
        let have: Vec<String> = server
            .db
            .ghosts_of(f, r, (&board, scene, t))
            .map_err(failed)?
            .into_iter()
            .map(|g| g.id)
            .collect();
        for g in gs.iter().filter(|g| !have.contains(&g.id)) {
            server
                .db
                .ghost_put(f, r, (&board, scene, t), g)
                .map_err(failed)?;
        }
    }
    changed(server, place, &board, scene);
    to_value(FogCleared {
        table: place.table_name(),
        board: given.to_owned(),
        scene: scene.to_owned(),
        cleared: n,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_change_of_scope_gives_each_unit_what_it_was_served() {
        let players = vec!["ana".to_owned(), "bia".to_owned()];
        let tokens = vec![
            ("t1".to_owned(), vec!["ana".to_owned()], false),
            ("t2".to_owned(), vec!["bia".to_owned()], false),
            ("t3".to_owned(), vec!["bia".to_owned()], true),
        ];
        assert_eq!(targets("p:ana", Scope::Party, &players, &tokens), ["party"]);
        assert_eq!(
            targets("party", Scope::Player, &players, &tokens),
            ["p:ana", "p:bia"]
        );
        assert_eq!(targets("t:t2", Scope::Player, &players, &tokens), ["p:bia"]);
        assert_eq!(targets("p:ana", Scope::Token, &players, &tokens), ["t:t1"]);
        assert_eq!(
            targets("party", Scope::Token, &players, &tokens),
            ["t:t1", "t:t2", "t:t3"]
        );
        // A token only chosen players see through keeps its memory its
        // own under the party: the party never shows what it showed them.
        assert_eq!(targets("t:t3", Scope::Party, &players, &tokens), ["t:t3"]);
        assert_eq!(targets("t:t1", Scope::Party, &players, &tokens), ["party"]);
    }
}
