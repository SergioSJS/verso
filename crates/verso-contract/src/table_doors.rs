// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The doors of a table's scenes as they are being played (ADR 0121 item 7,
//! step T8; Status item 18 (b), decided 2026-11-17): whether a door is open
//! and whether it is locked is **play state**, kept in the server's database
//! per table, never in the board's file — the file's door says only how it
//! starts. A door toggled is one small message, not the scene's whole node
//! (up to 0.28 MB at the 4,000-segment cap). Only the game master is told
//! and may change them: a player is never sent a door's state, locked or
//! not. Every type here is new, so the contract only grows (N/N-1).

use serde::{Deserialize, Serialize};
use specta::Type;

/// One door's play state: the scene (the group's node id) and the wall (its
/// id inside the scene's `walls`) it belongs to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct DoorPlay {
    pub scene: String,
    pub wall: String,
    pub open: bool,
    pub locked: bool,
}

/// What `table_doors` answers: the doors of the board whose state the table
/// keeps. A door not listed is as its file starts it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableDoors {
    pub table: String,
    pub board: String,
    pub doors: Vec<DoorPlay>,
}

/// A change of the doors' play state, the game master's.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum DoorsChange {
    /// Keep this door open or shut, locked or not.
    Set {
        scene: String,
        wall: String,
        open: bool,
        locked: bool,
    },
    /// Forget this door's state (it goes back to its file's, or the wall was
    /// deleted).
    Forget { scene: String, wall: String },
    /// Forget every door of the board: all start again as the file has them.
    Reset,
}

/// The event `table-doors`: a door of this board changed; the game master's
/// other windows apply it as it comes (no asking again). Sent to the game
/// master's windows only, never to a player.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableDoorsChanged {
    pub table: String,
    pub board: String,
    pub change: DoorsChange,
}

/// A door as a player is told of it (decided by the maintainer 2026-11-22:
/// players see the door icons and open or shut an unlocked door with a
/// click): where its icon goes on the board (its wall's middle), whether it
/// is open and whether it is locked. Only the doors she sees now, never a
/// secret one, never a wall.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct DoorSeen {
    pub scene: String,
    pub wall: String,
    pub x: f64,
    pub y: f64,
    pub open: bool,
    pub locked: bool,
}

/// What `table_doors_seen` and `table_door_turn` answer: the doors of the
/// board the asker sees now.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct TableDoorsSeen {
    pub table: String,
    pub board: String,
    pub doors: Vec<DoorSeen>,
}
