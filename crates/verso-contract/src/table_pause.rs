// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The paused scenes of a board at a table (ADR 0121 item 20, step T10,
//! decided 2026-11-17): the game master's switch. While a scene is paused
//! the server refuses every player's move and edit inside it with one
//! answer; the game master moves anything. Play state kept on the server
//! beside the doors and the initiative, never in the board's file. Every
//! viewer of the board is told, a player included (unlike the doors). Every
//! type here is new, so the contract only grows (N/N-1).

use serde::{Deserialize, Serialize};
use specta::Type;

/// What `table_pauses` and `table_pause_set` answer: the board's paused
/// scenes (the scenes' group node ids).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TablePauses {
    pub table: String,
    pub board: String,
    pub scenes: Vec<String>,
}

/// The event `table-pause`: the board's paused scenes changed; sent to every
/// window at the table whose person sees the board.
pub type TablePauseChanged = TablePauses;
