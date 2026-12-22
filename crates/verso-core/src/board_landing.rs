// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Where a token stands when a teleport brings it to a point (ADR 0121 item
//! 21), on this board (`board_teleport`) or another (`board_teleport_far`):
//! the one rule of both, mirrored in the window
//! (`app/ui/src/board/landing.ts`, the same vectors:
//! `board_landing_vectors.json`). Pure: numbers in, a box out.
//!
//! A stair or a trapdoor stands beside a wall more often than not, and a
//! token of two cells set down with its first cell on the point's grew
//! through that wall, saw what is behind it and walked out on the other
//! side; two tokens that took one stair stood one over the other (the play
//! test of 2026-12-22). So a landing is:
//!
//! 1. a box of the token's size there (`board_teleport::box_in`: its cells,
//!    snapped as that scene snaps a token) that **holds the point**, the one
//!    the snapping gives first; then one within [`REACH`] cells of it, the
//!    nearest first;
//! 2. **inside the scene**, its middle in that scene and in none smaller;
//! 3. **with no wall between**: the straight way from the point to the
//!    middle of every cell it covers meets no wall and no shut door. (One of
//!    a single cell on the point's own is always so: a stair in a tight
//!    corner still works.)
//! 4. **free**, when one such box is: of the tokens the CALLER names
//!    ([`Ground::taken`]), none lies on it. All taken, the first that fits,
//!    over them: tokens never block tokens (`board_move`, N-M6).
//!
//! None that fits: there is no room there, and the token stays where it is.
//!
//! **What a free place may tell**: a token that lands beside a point says
//! that something stands on it. The caller names only tokens the mover is
//! served, or another player's: never one the game master hides, nor a
//! creature she does not see.

use crate::board_move::{Rect, Scene, Wall, crosses, inside, meets, scene_at};
use crate::board_route::Shape;
use crate::board_teleport::{box_in, cells_of};

/// What a box is tried by: whether it is off the point, how far its middle
/// lies from it, how many steps it is moved, then down and right.
type Order = (bool, i64, i32, i32, i32);

/// How many cells off the boxes that hold the point a place is looked for.
pub const REACH: f64 = 3.0;

/// How much of the smaller of two tokens the other covers for its place to
/// be taken: tokens side by side on a turned grid, or on hexes, overlap by
/// the corners of their boxes (under a tenth).
const OVER: f64 = 0.25;

/// What stands on the ground a token lands on, as the caller knows it.
pub struct Ground<'a> {
    /// The boxes of the tokens there that count (the module's rule), the
    /// one that lands left out.
    pub taken: &'a [Rect],
    /// Whether the door (scene, wall) is open as the table keeps it;
    /// `None`: as its file starts it (`board_move::Play::door`).
    pub door: &'a dyn Fn(&str, &str) -> Option<bool>,
}

fn no_door(_: &str, _: &str) -> Option<bool> {
    None
}

impl Ground<'_> {
    /// Nobody there, the doors as the file starts them.
    pub const BARE: Ground<'static> = Ground {
        taken: &[],
        door: &no_door,
    };
}

fn middle(r: &Rect) -> [f64; 2] {
    [(r[0] + r[2]) / 2.0, (r[1] + r[3]) / 2.0]
}

fn hundredths(n: f64) -> f64 {
    (n * 100.0 + 0.5).floor()
}

/// The box moved into the scene, along each side it sticks out of and fits.
fn slid(r: &Rect, scene: &Rect) -> Rect {
    let along = |a: f64, b: f64, lo: f64, hi: f64| {
        if b - a > hi - lo {
            0.0
        } else {
            (lo - a).max(0.0) - (b - hi).max(0.0)
        }
    };
    let dx = along(r[0], r[2], scene[0], scene[2]);
    let dy = along(r[1], r[3], scene[1], scene[3]);
    [r[0] + dx, r[1] + dy, r[2] + dx, r[3] + dy]
}

/// The boxes of a token of `n` cells in `scene`, in the order they are
/// tried (the module's rule 1).
fn boxes(scene: &Scene, at: [f64; 2], n: f64) -> Vec<Rect> {
    let cell = &scene.cell;
    // Of a hex grid that snaps, whether its hexes stand on a point.
    let hex = scene
        .lattice
        .filter(|l| l.snap)
        .and_then(|l| match l.shape {
            Shape::Square => None,
            Shape::HexPointy => Some(true),
            Shape::HexFlat => Some(false),
        });
    let mut first = box_in(cell, at, n);
    if cell.square.is_none() && hex.is_none() {
        first = slid(&first, &scene.rect);
    }
    let (w, h) = (first[2] - first[0], first[3] - first[1]);
    // A token under one cell steps by its own side; on hexes, by a hex.
    let part = if hex.is_some() { 1.0 } else { n.min(1.0) };
    let (sx, sy) = (cell.size * part, cell.size_y * part);
    let (sin, cos) = cell.angle.to_radians().sin_cos();
    let shift = |i: f64, j: f64| {
        let tall = sx * 3f64.sqrt() / 2.0;
        let (x, y) = match hex {
            None => (i * sx, j * sx),
            Some(true) => (sx * (i + j / 2.0), j * tall),
            Some(false) => (i * tall, sx * (j + i / 2.0)),
        };
        let y = y * sy / sx;
        if cell.angle == 0.0 {
            (x, y)
        } else {
            (x * cos - y * sin, x * sin + y * cos)
        }
    };
    let most = ((n.max(1.0) - 1.0 + REACH) / part).round() as i32;
    let mut out: Vec<(Order, Rect)> = Vec::new();
    for j in -most..=most {
        for i in -most..=most {
            let r = if (i, j) == (0, 0) {
                first
            } else {
                let (dx, dy) = shift(f64::from(i), f64::from(j));
                let (mut x, mut y) = (first[0] + dx, first[1] + dy);
                if hex.is_some() || cell.angle != 0.0 {
                    (x, y) = (hundredths(x) / 100.0, hundredths(y) / 100.0);
                }
                [x, y, x + w, y + h]
            };
            let m = middle(&r);
            let off = hundredths((m[0] - at[0]).hypot(m[1] - at[1])) as i64;
            let holds = at[0] >= r[0] && at[0] < r[2] && at[1] >= r[1] && at[1] < r[3];
            // The snapping's own first, whatever the others' distance: an
            // even number of cells has four boxes as near.
            let (away, off) = if (i, j) == (0, 0) {
                (false, -1)
            } else {
                (!holds, off)
            };
            out.push(((away, off, i.abs() + j.abs(), j, i), r));
        }
    }
    out.sort_by_key(|(k, _)| *k);
    out.into_iter().map(|(_, r)| r).collect()
}

/// Whether `b` lies on one of the `taken`.
fn lies_on(b: &Rect, taken: &[Rect]) -> bool {
    let area = |r: &Rect| (r[2] - r[0]) * (r[3] - r[1]);
    taken.iter().any(|t| {
        let w = b[2].min(t[2]) - b[0].max(t[0]);
        let h = b[3].min(t[3]) - b[1].max(t[1]);
        w > 0.0 && h > 0.0 && w * h > OVER * area(b).min(area(t))
    })
}

/// Where a token of `cells` cells stands in `scene` (one of `scenes`) when
/// it is brought to the point `at` of it (the module's rule); `None`: there
/// is no room for it there.
#[must_use]
pub fn place<S: AsRef<Scene>>(
    scenes: &[S],
    scene: &Scene,
    at: [f64; 2],
    cells: f64,
    ground: &Ground<'_>,
) -> Option<Rect> {
    let n = cells_of(cells);
    let tried = boxes(scene, at, n);
    let all = tried.iter().fold([at[0], at[1], at[0], at[1]], |a, r| {
        [
            a[0].min(r[0]),
            a[1].min(r[1]),
            a[2].max(r[2]),
            a[3].max(r[3]),
        ]
    });
    // The walls by the point, once: a door that stands open is none.
    let walls: Vec<&Wall> = scenes
        .iter()
        .map(AsRef::as_ref)
        .filter(|s| meets(&all, &s.rect))
        .flat_map(|s| s.walls.iter().map(move |w| (s, w)))
        .filter(|(_, w)| {
            let l = &w.line;
            meets(
                &all,
                &[
                    l[0].min(l[2]),
                    l[1].min(l[3]),
                    l[0].max(l[2]),
                    l[1].max(l[3]),
                ],
            )
        })
        .filter(|(s, w)| {
            !w.door
                .is_some_and(|start| (ground.door)(&s.id, &w.id).unwrap_or(start))
        })
        .map(|(_, w)| w)
        .collect();
    // The middles of the cells a box covers, from its own.
    let (sin, cos) = scene.cell.angle.to_radians().sin_cos();
    let side = n.max(1.0) as i32;
    let under: Vec<[f64; 2]> = (0..side)
        .flat_map(|b| (0..side).map(move |a| (a, b)))
        .map(|(a, b)| {
            let mid = f64::from(side - 1) / 2.0;
            let x = (f64::from(a) - mid) * scene.cell.size;
            let y = (f64::from(b) - mid) * scene.cell.size_y;
            if scene.cell.square.is_none() || scene.cell.angle == 0.0 {
                [x, y]
            } else {
                [x * cos - y * sin, x * sin + y * cos]
            }
        })
        .collect();
    let fits = |r: &Rect| {
        let m = middle(r);
        inside(r, &scene.rect)
            && scene_at(scenes, r).is_some_and(|s| s.id == scene.id)
            && !under.iter().any(|u| {
                let q = [m[0] + u[0], m[1] + u[1]];
                walls.iter().any(|w| crosses(at, q, &w.line))
            })
    };
    let mut over = None;
    for r in tried {
        let taken = lies_on(&r, ground.taken);
        if (taken && over.is_some()) || !fits(&r) {
            continue;
        }
        if !taken {
            return Some(r);
        }
        over = Some(r);
    }
    over
}

#[cfg(test)]
#[path = "board_landing_tests.rs"]
mod tests;
