// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A teleport point that leads to **another board** of the folder (ADR 0121
//! item 21; the maintainer, 2026-11-19: *"ambos!"* — between scenes of one
//! board and between boards). Pure: the scenes of the two boards in, the
//! far end out; no IO. The server moves a player's token
//! (`verso-server`, `board_far.rs`), the window the game master's and solo
//! play's (`app/ui/src/board/teleportFar.ts`, the same vectors:
//! `board_teleport_far_vectors.json`).
//!
//! **How a point names the far end** (`[PROPOSED]`): the point keeps its
//! `to` (the far point's id) and gains `"board": "<path>"`, the other
//! board's path from the folder's root, as a card's `file` names a note
//! (`Campanha/Torre.canvas`). The far point is found by its id on that
//! board, in whatever scene holds it: the scene is not written, so a point
//! moved to another scene of that board still leads there. A path that is
//! not a board's (`.canvas`), climbs (`..`), starts at the root (`/`) or
//! holds a backslash, a colon or a control character is no `board` at all,
//! and its point leads nowhere (it is not read as a point of this board).
//!
//! **When it fires**: as a point of this board does (`board_teleport`: the
//! point under the box nearest its centre, never on an arrival), and only
//! where the far end is found — one point of that id on that board, inside
//! one of its scenes. Its box there: the token's size in cells of that
//! scene's cell, by the far point, where there is room for it
//! (`board_landing`, one rule with this board's points).

use crate::board_landing::{Ground, place};
use crate::board_move::{Rect, Scene};
use crate::board_teleport::{scene_holding, stepped};

/// The longest board path a point may name, in bytes.
pub const PATH_MOST: usize = 1024;

/// Whether `path` may name another board (the module's rule).
#[must_use]
pub fn path_ok(path: &str) -> bool {
    !path.is_empty()
        && path.len() <= PATH_MOST
        && path.ends_with(".canvas")
        && !path.starts_with('/')
        && !path.contains(['\\', ':'])
        && !path.chars().any(char::is_control)
        && path
            .split('/')
            .all(|seg| !seg.is_empty() && seg != "." && seg != "..")
}

/// A move onto a point that leads to another board.
#[derive(Debug, Clone, PartialEq)]
pub struct Far {
    /// The point the move ended on.
    pub point: String,
    /// The other board, from the folder's root.
    pub board: String,
    /// The far point's id on it.
    pub to: String,
    /// Whether the point the move ended on is shown to players.
    pub shown: bool,
}

/// The far end a move from `from` to `to` asks for, if it ends on a point
/// that leads to another board; `None` for any other move, and for no move
/// at all (an arrival is never a move onto a point).
#[must_use]
pub fn far_after<S: AsRef<Scene>>(scenes: &[S], from: &Rect, to: &Rect) -> Option<Far> {
    if from.iter().zip(to).all(|(a, b)| (a - b).abs() < 1e-6) {
        return None;
    }
    let p = stepped(scenes, Some(from), to)?;
    Some(Far {
        point: p.id.clone(),
        board: p.board.clone()?,
        to: p.to.clone()?,
        shown: p.shown,
    })
}

/// Where a token of `cells` cells lands on the other board, whose scenes
/// are `scenes`, at its point `to`, as `ground` stands there: the scene
/// holding the point (the smallest) and the token's box there, `None` when
/// there is no room for it. `None` at all when that board holds no such
/// point, two of them (a guess), or holds it in no scene.
#[must_use]
pub fn landing_there<S: AsRef<Scene>>(
    scenes: &[S],
    to: &str,
    cells: f64,
    ground: &Ground<'_>,
) -> Option<(String, Option<Rect>)> {
    let mut found = scenes
        .iter()
        .flat_map(|s| s.as_ref().points.iter())
        .filter(|p| p.id == to);
    let end = found.next()?;
    if found.next().is_some() {
        return None;
    }
    let scene = scene_holding(scenes, end.at)?;
    Some((
        scene.id.clone(),
        place(scenes, scene, end.at, cells, ground),
    ))
}

#[cfg(test)]
#[path = "board_teleport_far_tests.rs"]
mod tests;
