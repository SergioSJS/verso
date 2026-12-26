// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Pausing a scene (ADR 0121 item 20, step T10; decided 2026-11-17). Named
//! so because `pause.rs` is a test hook of the server's.
//!
//! The game master's switch on a scene: while it is paused the board's room
//! refuses **every player's move and edit inside the scene** with one
//! answer (`verso_core::board_move::PAUSED`), and a player's window holds
//! its drag of a token until the drop, so no drag is relayed. The game
//! master moves anything. The Table's dice and chat, reading notes, editing
//! one's own sheet and a click on a token's bar (a write to the note, not
//! the board) are not touched by it.
//!
//! Play state, kept per table in the server's database (`db/table_pause.rs`,
//! schema 30) beside the doors and the initiative, never in the board's
//! file (0012).
//!
//! - `table_pauses`: the board's paused scenes, for **anyone at the table who
//!   sees the board** — every viewer is told the scene is paused (item 16),
//!   a player only of the scenes she is served (`table_scene_seen`; a
//!   secret scene's id never reaches her, Fable 2026-11-21 server B3);
//! - `table_pause_set`: pause or go on, **the game master's alone**
//!   (`Action::Pause`; a co-game-master is refused, item 22).
//!
//! The event `table-pause` carries the board's paused scenes to every other
//! window at the table whose person sees the board (a window of a player who
//! does not see it is told nothing: the board is not there to them).

use std::collections::HashSet;
use std::sync::Arc;

use serde_json::{Value, json};
use verso_contract::{ContractError, TablePauseChanged, TablePauses};
use verso_service::lock;

use crate::access::{Action, Kind};
use crate::auth::Who;
use crate::campaign;
use crate::db::DOOR_ID_MOST;
use crate::rpc::{arg, blocking, to_value};
use crate::state::Server;
use crate::table_play::{At, failed, refused};

/// The commands.
pub const COMMANDS: [&str; 2] = ["table_pauses", "table_pause_set"];

#[must_use]
pub fn is_command(cmd: &str) -> bool {
    COMMANDS.contains(&cmd)
}

/// What a person who may not pause is told.
const NOT_YOURS: &str = "only the game master pauses a scene";

/// The board the window named, as a path of the folder: a board of this
/// table the asker sees (one they do not see is not there to them).
pub(crate) fn board_of(server: &Server, place: &At, given: &str) -> Result<String, ContractError> {
    let full = place.full(given)?;
    let here = place
        .veil
        .table(&full)
        .is_some_and(|t| campaign::key(&t.root) == campaign::key(&place.root));
    if !crate::readers::is_board(&full) || !here || !place.sees(server, &full) {
        return Err(refused("not a board of this table"));
    }
    Ok(full)
}

fn answer(
    server: &Server,
    place: &At,
    (board, given): (&str, &str),
) -> Result<Value, ContractError> {
    let mut scenes = server
        .db
        .pauses_of(&place.folder, &place.root, board)
        .map_err(failed)?;
    // A player is told only the scenes she is served (Fable 2026-11-21
    // server B3): a secret scene's id never reaches her.
    if !(place.runs || place.master) && !scenes.is_empty() {
        let at = (place.key.as_str(), place.folder.as_str());
        let hers = crate::table_scene_seen::served_kept(server, at, &place.account, board);
        scenes.retain(|s| hers.contains(s));
    }
    to_value(TablePauses {
        table: place.table_name(),
        board: given.to_owned(),
        scenes,
    })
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
    match cmd {
        "table_pauses" => {
            blocking(move || {
                let board = board_of(&s, &place, &given)?;
                answer(&s, &place, (&board, &given))
            })
            .await
        }
        "table_pause_set" => {
            if !place.pauses {
                return Err(refused(NOT_YOURS));
            }
            let scene: String = arg(&args, "scene")?;
            let paused: bool = arg(&args, "paused")?;
            if scene.is_empty() || scene.len() > DOOR_ID_MOST || scene.chars().any(char::is_control)
            {
                return Err(refused("not a scene of a board"));
            }
            let asker = client.to_owned();
            blocking(move || {
                let board = board_of(&s, &place, &given)?;
                let kept =
                    s.db.pause_set(&place.folder, &place.root, (&board, &scene), paused)
                        .map_err(failed)?;
                if !kept {
                    return Err(refused("this table keeps as many paused scenes as it can"));
                }
                let scenes =
                    s.db.pauses_of(&place.folder, &place.root, &board)
                        .map_err(failed)?;
                tell(&s, &place, (&asker, &board), &scenes);
                to_value(TablePauses {
                    table: place.table_name(),
                    board: given,
                    scenes,
                })
            })
            .await
        }
        _ => Err(refused("no such command")),
    }
}

/// Every other window at this table whose person sees the board hears the
/// board's paused scenes, its own path for the board.
fn tell(server: &Server, place: &At, (asker, board): (&str, &str), scenes: &[String]) {
    type Window = (String, String, Option<crate::scope::Scope>, bool);
    let windows: Vec<Window> = lock(&server.clients)
        .iter()
        .filter(|(id, _)| id.as_str() != asker)
        .filter(|(_, c)| c.folder.as_ref().is_some_and(|(f, _)| *f == place.folder))
        .map(|(id, c)| (id.clone(), c.account.clone(), c.scope.clone(), c.owner))
        .collect();
    let closed = campaign::closed_for(server, &place.folder, &place.root, true);
    let mut served: std::collections::HashMap<String, std::collections::BTreeSet<String>> =
        std::collections::HashMap::new();
    for (id, account, scope, owner) in windows {
        // The game master's every window (a phone, a read-only credential
        // too: the seat decides), a co-game-master's, and a player's who
        // sees the board while the table is open to them.
        let runs = crate::access::may_client_id(server, &id, Action::Run, &place.root, Kind::Table);
        let sees = owner
            || runs
            || (!closed
                && !crate::campaign_serve::is_hidden(server, &place.key, Some(&account), board));
        if !sees {
            continue;
        }
        // A player is told only the scenes she is served (B3).
        let scenes: Vec<String> = if owner || runs {
            scenes.to_vec()
        } else {
            let hers = served.entry(account.clone()).or_insert_with(|| {
                let at = (place.key.as_str(), place.folder.as_str());
                crate::table_scene_seen::served_kept(server, at, &account, board)
            });
            scenes
                .iter()
                .filter(|s| hers.contains(*s))
                .cloned()
                .collect()
        };
        let (table, path) = match &scope {
            Some(s) => match s.to_rel(board) {
                Some(rel) if campaign::key(&s.root) == campaign::key(&place.root) => {
                    (String::new(), rel)
                }
                _ => continue,
            },
            None => (place.root.clone(), board.to_owned()),
        };
        let payload: TablePauseChanged = TablePauses {
            table,
            board: path,
            scenes,
        };
        server.push(
            &[id],
            &json!({ "event": "table-pause", "payload": payload }),
        );
    }
}

/// The paused scenes of `board` at the table rooted at `root` of `folder`:
/// what the room's judge reads at the moment of a move. `None` when they
/// cannot be read (logged): the judge then takes every scene for paused —
/// it fails closed.
#[must_use]
pub fn paused(server: &Server, folder: &str, root: &str, board: &str) -> Option<HashSet<String>> {
    match server.db.pauses_of(folder, root, board) {
        Ok(rows) => Some(rows.into_iter().collect()),
        Err(e) => {
            crate::log::warn(&format!(
                "the paused scenes of {board} could not be read: {e}"
            ));
            None
        }
    }
}
