// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Where everyone is at a table, and the game master's call (ADR 0121 item
//! 13; the maintainer, 2026-11-18: when the party splits, *"tem que ser
//! possível invocar o jogador pra ver o mapa certo"*). Each player's window
//! says which board and which scene it is playing; the game master and a
//! co-game-master read the list and call a player (or all) to a board's
//! scene. Session state on the server, in memory only, never in a file.
//! Every type here is new, so the contract only grows (N/N-1).

use serde::{Deserialize, Serialize};
use specta::Type;

/// One person at the table and where their window is playing: a board and
/// the scene open in its play view. No board: "out of any scene" (at the
/// table, on no board of it).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TablePlace {
    /// The person's account.
    pub by_id: String,
    pub name: String,
    /// The board, as the asking window names it.
    pub board: Option<String>,
    /// The scene's group node id, when the play view is open on one.
    pub scene: Option<String>,
}

/// What `table_where` answers: the players of the table and where each
/// plays (their most recent window's place). The game master's and a
/// co-game-master's own windows are never listed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableWhere {
    pub table: String,
    pub people: Vec<TablePlace>,
}

/// The event `table-where`: a listed place changed, or a window went; sent
/// only to the windows that run the table's play (never to a player).
pub type TableWhereChanged = TableWhere;

/// The event `table-summon`: the game master calls this window to a board's
/// scene. Sent only to a player's window that sees the board; it carries no
/// name and nothing of the board — the window reads the scene's name from
/// what it is served.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct TableSummon {
    pub table: String,
    /// The board, as this window names it.
    pub board: String,
    /// The scene's group node id.
    pub scene: String,
    /// A rectangle of the board `[x, y, width, height]` the camera shows when
    /// the window has no token of its own in the scene.
    pub rect: Option<Vec<f64>>,
    /// A number per call, so a window applies each call once.
    pub n: u32,
}

/// What `table_summon` answers: how many windows were told, the names of
/// the players called who do not see the board, and of those who see it but
/// are not served the scene (a secret scene: released to them first;
/// decided 2026-12-06). Neither is told anything.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableSummoned {
    pub reached: u32,
    pub unseen: Vec<String>,
    /// Absent from a server before 2026-12-06.
    #[serde(default)]
    pub scene_hidden: Vec<String>,
}
