// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! "Reset fog" and "Forget explored" (ADR 0121 item 8, Q4; Status 4,
//! decided 2026-11-17): what the players explored of a scene is session
//! state kept on the server (`db/table_explored.rs`, schema 31); the
//! painted fog is the game master's preparation, in the board's file.
//!
//! - `table_fog_reset`: the scene **back to how he prepared it** — the
//!   explored memory and the ghosts cleared, his painted fog kept;
//! - `table_fog_forget`: the explored memory alone (the ghosts stay).
//!
//! Both of the whole scene (every unit of the fog's scope). Neither takes
//! back what a device already holds; the game master's window says so.
//! Both are **the game master's alone**, as the pause is (`Action::Pause`;
//! a co-game-master is refused — item 22's row gives her neither the tiles
//! nor the pause, and the fog's session state is the same kind of act:
//! *chosen in the code*, `[PROPOSED]`).
//!
//! T12's sight writes the store these clear; the room's shadows follow at
//! once (`table_sight_cmds::changed`).

use std::sync::Arc;

use serde_json::{Value, json};
use verso_contract::ContractError;

use crate::auth::Who;
use crate::campaign;
use crate::db::DOOR_ID_MOST;
use crate::rpc::{arg, blocking};
use crate::state::Server;
use crate::table_play::{At, failed, refused};

/// The commands.
pub const COMMANDS: [&str; 2] = ["table_fog_reset", "table_fog_forget"];

#[must_use]
pub fn is_command(cmd: &str) -> bool {
    COMMANDS.contains(&cmd)
}

/// What a person who may not reset the fog is told.
const NOT_YOURS: &str = "only the game master resets the fog";

/// The board the window named: a board of this table the asker sees.
fn board_of(server: &Server, place: &At, given: &str) -> Result<String, ContractError> {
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

pub async fn command(
    server: &Arc<Server>,
    who: &Arc<Who>,
    client: &str,
    cmd: &str,
    args: Value,
) -> Result<Value, ContractError> {
    let named: Option<String> = arg(&args, "table")?;
    let given: String = arg(&args, "board")?;
    let scene: String = arg(&args, "scene")?;
    let (s, w, c) = (Arc::clone(server), Arc::clone(who), client.to_owned());
    let place = blocking(move || crate::table_play::at(&s, &w, &c, named.as_deref())).await?;
    if !place.pauses {
        return Err(refused(NOT_YOURS));
    }
    if scene.is_empty() || scene.len() > DOOR_ID_MOST || scene.chars().any(char::is_control) {
        return Err(refused("not a scene of a board"));
    }
    let s = Arc::clone(server);
    let cmd = cmd.to_owned();
    blocking(move || {
        let board = board_of(&s, &place, &given)?;
        // The ghosts go with a reset, not with a forgetting (item 8).
        let mut cleared = s
            .db
            .explored_clear(&place.folder, &place.root, (&board, &scene), None)
            .map_err(failed)?;
        if cmd == "table_fog_reset" {
            cleared += s
                .db
                .ghosts_clear(&place.folder, &place.root, (&board, &scene))
                .map_err(failed)?;
        }
        crate::table_sight_cmds::changed(&s, &place, &board, &scene);
        crate::log::info(&format!(
            "{cmd}: {cleared} explored area(s) of a scene of {board} cleared"
        ));
        Ok(json!({ "table": place.table_name(), "board": given, "scene": scene, "cleared": cleared }))
    })
    .await
}
