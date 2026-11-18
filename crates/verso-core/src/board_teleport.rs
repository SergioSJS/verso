// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Teleport points between scenes (ADR 0121 item 21, step T14). Pure: the
//! scenes in, a landing out; no IO, the same code in the server and in the
//! app-as-server, mirrored in the window (`app/ui/src/board/teleports.ts`,
//! the same vectors: `board_teleport_vectors.json`).
//!
//! **Where a point lives** (chosen in the code in place of item 21's
//! `[PROPOSED]` pin node): in the scene's own record, beside its walls —
//! `verso.scene.teleports`, a list of `{"id": "tp-…", "at": [x, y], "to":
//! "<another point's id>", "shown": true}` — so the move's judge reads them
//! in the same cached pass as the walls (`scene_cache`), and the scene's
//! allowlist (`canvas_scene`) keeps them from players: a player is served
//! only the shown points, each cut to `id`, `at` and `shown`; where a point
//! leads and a hidden point never. `at` is relative to the scene group's
//! corner, in board units; `to` absent makes an arrival only (a one-way
//! link); `shown` absent hides the point. Ids are unique across the board;
//! the two ends lie in two scenes of the same board, or in one scene
//! (never across boards).
//!
//! **When it fires** (item 21's rules): a move that ends with the token's
//! box over a point that leads somewhere — the box holding the point, its
//! left and top edges in, its right and bottom out, so a point on a line
//! between two cells belongs to one cell only — and whose `to` names one
//! point, lying inside some scene of the board: the token goes to the
//! same-size box centred on that point, in the smallest scene holding it.
//! Of several points under the box the one nearest its centre fires (of
//! two as near, the smaller id). **Never on an arrival**: the server's own
//! write (and the window's) is the teleport, never judged again, so a
//! two-way link or an arrival on a point never loops.

use serde_json::Value;

use crate::board_move::{Rect, Scene};

/// How many points of one scene are read (more are left out: they do not
/// fire). Chosen in the code, the measured figure.
pub const POINTS_MOST: usize = 200;

/// One teleport point, in board coordinates.
#[derive(Debug, Clone, PartialEq)]
pub struct Point {
    pub id: String,
    /// The point on the board (the scene's corner added).
    pub at: [f64; 2],
    /// The point it leads to; `None` for an arrival only.
    pub to: Option<String>,
    /// Shown to players (absent: hidden).
    pub shown: bool,
}

fn finite(v: &Value) -> Option<f64> {
    v.as_f64().filter(|x| x.is_finite())
}

/// The points of a scene's `verso.scene` whose group's corner is at
/// `(x, y)`. An entry with no id (a non-empty string) or no `at` of two
/// numbers is left out; a `to` that is no string is none.
#[must_use]
pub fn points_of(scene: Option<&Value>, x: f64, y: f64) -> Vec<Point> {
    let list = scene
        .and_then(|s| s.get("teleports"))
        .and_then(Value::as_array);
    let mut out = Vec::new();
    for p in list.into_iter().flatten() {
        if out.len() >= POINTS_MOST {
            break;
        }
        let Some(id) = p
            .get("id")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        else {
            continue;
        };
        let Some(at) = p.get("at").and_then(Value::as_array) else {
            continue;
        };
        let n: Vec<f64> = at.iter().filter_map(finite).collect();
        if at.len() != 2 || n.len() != 2 {
            continue;
        }
        out.push(Point {
            id: id.to_owned(),
            at: [x + n[0], y + n[1]],
            to: p
                .get("to")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .map(str::to_owned),
            shown: p.get("shown") == Some(&Value::Bool(true)),
        });
    }
    out
}

/// Where a move that ends on a point takes the token.
#[derive(Debug, Clone, PartialEq)]
pub struct Landing {
    /// The point the move ended on.
    pub point: String,
    /// The point it leads to.
    pub to: String,
    /// The scene the token lands in (the smallest holding the point).
    pub scene: String,
    /// The token's box there: its size, centred on the point.
    pub rect: Rect,
    /// Whether the point the move ended on is shown to players. Its far
    /// end's scene paused (ADR 0121 Status 15, decided 2026-11-18): a shown
    /// point refuses the move, saying which scene is paused
    /// (`board_move::PAUSED_THERE`); a hidden one lets the token stand on
    /// it, no teleport and no word.
    pub shown: bool,
}

/// Whether the box `r` holds the point `p`: left and top edges in, right
/// and bottom out.
fn holds(r: &Rect, p: [f64; 2]) -> bool {
    p[0] >= r[0] && p[0] < r[2] && p[1] >= r[1] && p[1] < r[3]
}

fn contains(r: &Rect, p: [f64; 2]) -> bool {
    p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3]
}

fn area(r: &Rect) -> f64 {
    (r[2] - r[0]) * (r[3] - r[1])
}

/// Where a move whose box ends at `to` takes the token, if it ends on a
/// point that leads somewhere (the module's rules); `None` for a plain
/// move.
#[must_use]
pub fn landing<S: AsRef<Scene>>(scenes: &[S], to: &Rect) -> Option<Landing> {
    let c = [(to[0] + to[2]) / 2.0, (to[1] + to[3]) / 2.0];
    let mut best: Option<(&Point, f64)> = None;
    for p in scenes.iter().flat_map(|s| s.as_ref().points.iter()) {
        if p.to.is_none() || !holds(to, p.at) {
            continue;
        }
        let d = (p.at[0] - c[0]).hypot(p.at[1] - c[1]);
        let better = best.is_none_or(|(b, bd)| d < bd || (d == bd && p.id < b.id));
        if better {
            best = Some((p, d));
        }
    }
    let (from, _) = best?;
    let want = from.to.as_deref()?;
    // The far end: one point of that id on the board (two would be a
    // guess), not the point itself.
    let mut found = scenes
        .iter()
        .flat_map(|s| s.as_ref().points.iter())
        .filter(|p| p.id == want);
    let end = found.next()?;
    if found.next().is_some() || end.id == from.id {
        return None;
    }
    let scene = scenes
        .iter()
        .map(AsRef::as_ref)
        .filter(|s| contains(&s.rect, end.at))
        .min_by(|a, b| area(&a.rect).total_cmp(&area(&b.rect)))?;
    let (hw, hh) = ((to[2] - to[0]) / 2.0, (to[3] - to[1]) / 2.0);
    Some(Landing {
        point: from.id.clone(),
        shown: from.shown,
        to: end.id.clone(),
        scene: scene.id.clone(),
        rect: [
            end.at[0] - hw,
            end.at[1] - hh,
            end.at[0] + hw,
            end.at[1] + hh,
        ],
    })
}

/// [`landing`] of a move from `from` to `to`: none when the box stays
/// where it was (no move, as the judge reads it — the place the room
/// accepted, the arrival itself, is never a move onto a point).
#[must_use]
pub fn landing_after<S: AsRef<Scene>>(scenes: &[S], from: &Rect, to: &Rect) -> Option<Landing> {
    if from.iter().zip(to).all(|(a, b)| (a - b).abs() < 1e-6) {
        return None;
    }
    landing(scenes, to)
}

#[cfg(test)]
#[path = "board_teleport_tests.rs"]
mod tests;
