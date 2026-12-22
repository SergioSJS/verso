// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The doors of a table's scenes as they are played (ADR 0121 item 7, step
//! T8; Status item 18 (b), decided 2026-11-17). Whether a door is open and
//! whether it is locked is **play state** kept in the server's database per
//! table (`db/table_doors.rs`), never in the board's file: the file's door
//! says only how it starts, and a toggle is one small message instead of the
//! scene's whole node (0.28 MB at 4,000 segments, a measured size: a scene has no segment bound, ADR 0121 Q19).
//!
//! - `table_doors`: the doors of a board whose state the table keeps. **The
//!   game master's alone**: a player is refused, so no door's state (and
//!   above all no locked door) is told to one.
//! - `table_doors_edit`: set, forget or reset (the game master's,
//!   `ManageTable`; a player's is refused). The answer is the board's
//!   doors again only for a reset; a set or a forget answers an empty list
//!   (the asker already holds what it sent).
//!
//! The event `table-doors` carries the change itself. It goes to the game
//! master's other windows only (the asker applies its own change, and no
//! player or share is ever sent it). The check is the window's seat, not a
//! list of who is a player, so a window of a kind added later is not told by
//! default.
//!
//! The hot path (one toggle) reads nothing of the folder: the board is named
//! by its path and judged by the table's veil, which is in memory.

use std::sync::Arc;

use serde_json::{Value, json};
use verso_contract::{ContractError, DoorPlay, DoorsChange, TableDoors, TableDoorsChanged};
use verso_service::lock;

use crate::access::{Action, Kind};
use crate::auth::Who;
use crate::campaign;
use crate::db::{DOOR_ID_MOST, DoorRow};
use crate::rpc::{arg, blocking, to_value};
use crate::state::Server;
use crate::table_play::{At, failed, refused};

/// The commands.
pub const COMMANDS: [&str; 2] = ["table_doors", "table_doors_edit"];

#[must_use]
pub fn is_command(cmd: &str) -> bool {
    COMMANDS.contains(&cmd)
}

/// The board the window named, as a path of the folder, judged against the
/// table by its veil (no file is read).
fn board_of(place: &At, given: &str) -> Result<String, ContractError> {
    let full = place.full(given)?;
    let here = place
        .veil
        .table(&full)
        .is_some_and(|t| campaign::key(&t.root) == campaign::key(&place.root));
    if !crate::readers::is_board(&full) || !here {
        return Err(refused("not a board of this table"));
    }
    Ok(full)
}

fn id_ok(id: &str) -> Result<(), ContractError> {
    if id.is_empty() || id.len() > DOOR_ID_MOST || id.chars().any(char::is_control) {
        return Err(refused("not a scene or a wall of a board"));
    }
    Ok(())
}

fn answer(server: &Server, place: &At, board: &str) -> Result<Value, ContractError> {
    let rows = server
        .db
        .doors_of(&place.folder, &place.root, board)
        .map_err(failed)?;
    to_value(TableDoors {
        table: place.table_name(),
        board: place.rel(board).unwrap_or_default(),
        doors: rows
            .into_iter()
            .map(|r| DoorPlay {
                scene: r.scene,
                wall: r.wall,
                open: r.open,
                locked: r.locked,
            })
            .collect(),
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
    // Only the game master and a co-game-master (T9c), for the read as for
    // the change: a door's state (locked above all) is never told to a
    // player.
    place.run_only()?;
    let board = board_of(&place, &given)?;
    let s = Arc::clone(server);
    match cmd {
        "table_doors" => blocking(move || answer(&s, &place, &board)).await,
        "table_doors_edit" => {
            let change: DoorsChange = arg(&args, "change")?;
            let asker = client.to_owned();
            blocking(move || {
                let reset = matches!(change, DoorsChange::Reset);
                edit(&s, &place, &board, &change)?;
                // Sight (ADR 0121 T12): the players' shadows follow; only the
                // sights the door touches are computed again.
                crate::collab::sight_changed(&s, &place.key, &board);
                let which = match &change {
                    DoorsChange::Set { scene, wall, .. } | DoorsChange::Forget { scene, wall } => {
                        Some((scene.as_str(), wall.as_str()))
                    }
                    DoorsChange::Reset => None,
                };
                crate::table_doors_seen::tell_players(&s, &place, (&asker, &board), which);
                tell(&s, &place, (&asker, &given), change);
                if reset {
                    answer(&s, &place, &board)
                } else {
                    to_value(TableDoors {
                        table: place.table_name(),
                        board: given,
                        doors: Vec::new(),
                    })
                }
            })
            .await
        }
        _ => Err(refused("no such command")),
    }
}

fn edit(
    server: &Server,
    place: &At,
    board: &str,
    change: &DoorsChange,
) -> Result<(), ContractError> {
    let (f, r) = (place.folder.as_str(), place.root.as_str());
    match change {
        DoorsChange::Set {
            scene,
            wall,
            open,
            locked,
        } => {
            id_ok(scene)?;
            id_ok(wall)?;
            let kept = server
                .db
                .door_set(
                    f,
                    r,
                    board,
                    &DoorRow {
                        scene: scene.clone(),
                        wall: wall.clone(),
                        open: *open,
                        locked: *locked,
                    },
                )
                .map_err(failed)?;
            if kept {
                Ok(())
            } else {
                Err(refused(
                    "this table keeps the state of as many doors as it can",
                ))
            }
        }
        DoorsChange::Forget { scene, wall } => {
            id_ok(scene)?;
            id_ok(wall)?;
            server
                .db
                .door_forget(f, r, board, (scene, wall))
                .map_err(failed)
        }
        DoorsChange::Reset => server.db.doors_reset(f, r, board).map_err(failed),
    }
}

/// The game master's windows at this table, but the asker's own.
fn masters(server: &Server, place: &At, asker: &str) -> Vec<String> {
    lock(&server.clients)
        .iter()
        .filter(|(id, _)| id.as_str() != asker)
        .filter(|(_, c)| c.folder.as_ref().is_some_and(|(f, _)| *f == place.folder))
        .filter(|(_, c)| c.scope.is_none())
        .filter(|(_, c)| {
            crate::access::may_client(server, c, Action::Run, &place.root, Kind::Table)
        })
        .map(|(id, _)| id.clone())
        .collect()
}

/// The game master's other windows hear the change itself.
fn tell(server: &Server, place: &At, (asker, board): (&str, &str), change: DoorsChange) {
    let to = masters(server, place, asker);
    if to.is_empty() {
        return;
    }
    let payload = TableDoorsChanged {
        table: place.table_name(),
        board: board.to_owned(),
        change,
    };
    server.push(&to, &json!({ "event": "table-doors", "payload": payload }));
}
