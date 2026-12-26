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
//! - `table_sight_route`: the way of a token to a place tapped (ADR 0121
//!   item 5a), as the places it steps on, never the walls it goes round;
//! - `table_sight_view`: the game master's (and a co-game-master's) view of
//!   one token's sight as its player is served it, or of every player's
//!   sight put together;
//! - `table_fog_reset`, `table_fog_forget`, `table_sight_scope`,
//!   `table_ghost_remove`: the game master's alone.
//!
//! Every type here is new, so the contract only grows (N/N-1); `glow` came
//! later, optional (2026-11-24).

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
    /// The light of a dark scene over the squares in sight, as the core
    /// serves a player hers (`verso.scene.glow`): for one token, what its
    /// player is served; for every player's sight put together, the same
    /// rule over that union. Absent where nothing in sight is lit (no
    /// light, or not dark), and from a server older than the field (the
    /// window then draws its masks square-edged).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub glow: Option<SightGlow>,
}

/// The part of a viewer's served glow (`verso.scene.glow`) her masks are
/// drawn round from, in its own encoding: never a light's name, colour or
/// id — the reach of the lights that light a square in sight, and those
/// squares.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct SightGlow {
    /// The squares in sight that are lit, as a served fog's bits.
    pub lit: String,
    /// Each light that lights one of them: `[x, y, bright, dim, angle,
    /// facing]`, its centre and radii in the raster's squares from the
    /// scene's corner, its cone and the cone's middle in degrees.
    pub rings: Vec<[f64; 6]>,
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

/// What `table_sight_route` answers: the way of a token to a place tapped
/// (ADR 0121 item 5a). Nothing has moved: the window asks first, then walks
/// it a step at a time, each judged as any move is.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
pub struct SightRoute {
    /// Whether there is a way she may be told of: none through what the
    /// token sees now is `false`, never why.
    pub found: bool,
    /// Whether it is refused because the game master paused the scene.
    pub paused: bool,
    /// The middle of the token at each step, on the board, its own place
    /// left out; empty when it already stands there.
    pub way: Vec<[f64; 2]>,
}

#[cfg(test)]
mod tests {
    use super::*;

    /// An older server answers no `glow` (N-1): read as none; none is
    /// never written.
    #[test]
    fn a_sight_without_glow_reads_and_writes_without_it() {
        let old = r#"{"table":"t","board":"b.canvas","scene":"s","step":8.0,"cols":2,"rows":1,"covered":"","sight":"eJw=","ghosts":[]}"#;
        let read = serde_json::from_str::<TableSight>(old).unwrap();
        assert_eq!(read.glow, None);
        assert!(!serde_json::to_string(&read).unwrap().contains("glow"));
        let lit = TableSight {
            glow: Some(SightGlow {
                lit: "eJw=".into(),
                rings: vec![[1.5, 2.0, 1.0, 3.0, 360.0, 0.0]],
            }),
            ..read
        };
        let text = serde_json::to_string(&lit).unwrap();
        assert!(
            text.contains(r#""glow":{"lit":"eJw=","rings":[[1.5,2.0,1.0,3.0,360.0,0.0]]}"#),
            "{text}"
        );
        assert_eq!(serde_json::from_str::<TableSight>(&text).unwrap(), lit);
    }
}
