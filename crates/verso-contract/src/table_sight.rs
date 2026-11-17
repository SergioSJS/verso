// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Token vision at a table (ADR 0121 item 10, step T12). What a player is
//! shown of a scene with vision reaches her in the board itself (the scene's
//! served fog: its covered squares, her squares in sight, her ghosts); these
//! commands are the rest:
//!
//! - `table_sight_drag`: a player's live drag (a scene whose sight follows
//!   the drag, Q5b) fed to the server at most 5 times a second; judged as a
//!   drop is before it feeds sight, answered with nothing more than whether
//!   it was taken;
//! - `table_sight_view`: the game master's (and a co-game-master's) view of
//!   one token's sight as its player is served it, or of every player's
//!   sight put together;
//! - `table_fog_reset`, `table_fog_forget`, `table_sight_scope`,
//!   `table_ghost_remove`: the game master's alone.
//!
//! Every type here is new, so the contract only grows (N/N-1).

use serde::{Deserialize, Serialize};
use specta::Type;

/// A ghost as a view shows it: where a token was last seen (relative to the
/// scene's corner) and its public face then.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct SightGhost {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    /// The face's name, empty when it has none.
    pub name: String,
    /// The face's picture, empty when it has none.
    pub image: String,
}

/// What `table_sight_view` answers: a scene's fine squares (`board_fog`'s
/// raster, `step` units each from the scene's corner), as the bits of a
/// served fog — packed eight to a byte, the first square in the lowest bit,
/// deflated (zlib) in base64 — and the ghosts.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct TableSight {
    pub table: String,
    pub board: String,
    pub scene: String,
    pub step: f64,
    pub cols: u32,
    pub rows: u32,
    /// The squares covered to the token's player (painted, or neither in
    /// sight nor explored); empty for every player's sight put together.
    pub covered: String,
    /// The squares in sight.
    pub sight: String,
    pub ghosts: Vec<SightGhost>,
}

/// What the game master's fog acts answer (`table_fog_reset`,
/// `table_fog_forget`, `table_sight_scope`, `table_ghost_remove`): how many
/// kept areas or ghosts they changed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct FogCleared {
    pub table: String,
    pub board: String,
    pub scene: String,
    pub cleared: u32,
}

/// What `table_sight_drag` answers: whether the place fed sight (a place
/// the judge refused, or past the pace, feeds nothing — never why, nor
/// where a wall is).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct SightDrag {
    pub taken: bool,
}
