// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A token's way to a place tapped on a phone (ADR 0121 item 5a; the
//! maintainer, 2026-11-21): the shortest walk of whole cells from where the
//! token stands to the cell tapped, worked out where the walls are (the
//! server: a wall never reaches a player) and answered as places, never as
//! walls. Pure: numbers in, places out; the window asks *Mover?* and then
//! walks it a cell at a time, each step judged as any move is
//! ([`crate::board_move::judge_move`]).
//!
//! - **Only through what is seen** (`sees`): every cell the token would
//!   stand on is one its player sees now, so a way round never tells of a
//!   wall she has not seen. A place unseen, shut off or too far is one
//!   answer, [`Refused::Blocked`], never which.
//! - **A step** is one cell: eight ways on a square grid, six on a hex one.
//!   It meets no wall as the judge reads it; a shut door is a wall, a secret
//!   one too, an open one is not. A slanted step on a square grid cuts no
//!   corner: both ways round it must be open.
//! - **A token of several cells** takes its whole box along: no cell it
//!   covers may meet a wall on the step, and none may stand between them
//!   where it stops. Tokens never block tokens (they may be hidden ones).
//! - **The cost** is the grid's own (`diagonals`): `5-10-5` counts every
//!   second slanted step twice, `equal` one, `euclid` the straight length.
//!   Of ways as short, the one nearest the straight line.
//! - **A shown teleport point** is never crossed on the way, only gone to: a
//!   step onto it would carry the token off. A hidden one is not avoided (a
//!   way round it would tell of it): the walk ends where it carries her.
//! - **No grid**: a straight line, taken when the judge takes it.
//!
//! **Light**: the walls that block are put once into a grid of buckets, a
//! step reads the buckets it passes; a step between two cells is judged once
//! (kept both ways); the search looks at most [`REACH`] cells away and opens
//! at most [`NODES_MOST`]. Measured in `tests/board_route.rs`.

use std::cmp::Ordering;
use std::collections::BinaryHeap;

use serde_json::Value;

use crate::board_move::{Play, Rect, Refused, Scene, crosses, judge_move, scene_at};
use crate::board_teleport::{MAX_CELL, MIN_CELL, angle_of, size_y_of};

/// How far from the token a place may be, in cells to either side.
pub const REACH: i32 = 128;
/// The most cells a search opens.
pub const NODES_MOST: usize = 24_000;
/// The most steps a way has.
pub const STEPS_MOST: usize = 256;
/// The most buckets the walls are put in, a side.
const BUCKETS: usize = 64;

const SQRT3: f64 = 1.732_050_807_568_877_2;

/// The shape of a grid's cells.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Shape {
    Square,
    /// Hexes with a corner on top.
    HexPointy,
    /// Hexes with a side on top.
    HexFlat,
}

/// How a square grid counts a slanted step (`verso.scene.grid.diagonals`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Diagonals {
    /// `5-10-5`: one, then two.
    Alternate,
    /// `equal`: one.
    Equal,
    /// `euclid`: the straight length.
    Euclid,
}

/// A scene's grid as a way is walked on it: its cells' shape, size, turn and
/// place on the board.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Lattice {
    pub shape: Shape,
    pub size: f64,
    pub size_y: f64,
    /// Degrees, clockwise on the screen.
    pub angle: f64,
    /// The grid's origin on the board.
    pub origin: [f64; 2],
    /// Whether tokens are held to its cells.
    pub snap: bool,
    pub diagonals: Diagonals,
}

impl Lattice {
    /// The grid of a scene's `verso.scene` whose group's corner is at
    /// `(x, y)`, read as the window reads it (`scene.ts`, `gridOf`); `None`
    /// for a scene played without one (no grid, or one neither shown nor
    /// snapped to: the window's `isGridless`).
    #[must_use]
    pub fn of(scene: Option<&Value>, x: f64, y: f64) -> Option<Self> {
        let g = scene?.get("grid").filter(|g| g.is_object())?;
        let shape = match g.get("type").and_then(Value::as_str)? {
            "square" => Shape::Square,
            "hex-pointy" => Shape::HexPointy,
            "hex-flat" => Shape::HexFlat,
            _ => return None,
        };
        let size = g
            .get("size")
            .and_then(Value::as_f64)
            .filter(|s| (MIN_CELL..=MAX_CELL).contains(s))?;
        let on = |k: &str| g.get(k) != Some(&Value::Bool(false));
        if !on("snap") && !on("shown") {
            return None;
        }
        let origin = g
            .get("origin")
            .and_then(Value::as_array)
            .filter(|o| o.len() == 2)
            .and_then(|o| Some([o[0].as_f64()?, o[1].as_f64()?]))
            .filter(|o| o.iter().all(|v| v.is_finite()))
            .unwrap_or([0.0, 0.0]);
        let diagonals = match g.get("diagonals").and_then(Value::as_str) {
            Some("equal") => Diagonals::Equal,
            Some("euclid") => Diagonals::Euclid,
            _ => Diagonals::Alternate,
        };
        Some(Self {
            shape,
            size,
            size_y: size_y_of(g, size),
            angle: angle_of(g),
            origin: [x + origin[0], y + origin[1]],
            snap: on("snap"),
            diagonals,
        })
    }

    /// A point of the board in the grid's own space: the regular grid of
    /// origin 0 and cell `size` (`scene.ts`, `toGridSpace`).
    fn inward(&self, p: [f64; 2]) -> [f64; 2] {
        let (dx, dy) = (p[0] - self.origin[0], p[1] - self.origin[1]);
        let (s, c) = self.angle.to_radians().sin_cos();
        [
            dx * c + dy * s,
            (-dx * s + dy * c) * self.size / self.size_y,
        ]
    }

    /// A point of the grid's own space on the board.
    fn outward(&self, q: [f64; 2]) -> [f64; 2] {
        let (s, c) = self.angle.to_radians().sin_cos();
        let (x, y) = (q[0], q[1] * self.size_y / self.size);
        [
            self.origin[0] + x * c - y * s,
            self.origin[1] + x * s + y * c,
        ]
    }

    /// How far the cell `(i, j)` lies from the cell `(0, 0)`, in the grid's
    /// own space.
    fn offset(&self, (i, j): (i32, i32)) -> [f64; 2] {
        self.offset_of((f64::from(i), f64::from(j)))
    }

    fn offset_of(&self, (i, j): (f64, f64)) -> [f64; 2] {
        let s = self.size;
        let h = s * SQRT3 / 2.0;
        match self.shape {
            Shape::Square => [i * s, j * s],
            Shape::HexPointy => [s * (i + j / 2.0), j * h],
            Shape::HexFlat => [i * h, s * (j + i / 2.0)],
        }
    }

    /// The cell whose middle is nearest a point `d` away from the cell
    /// `(0, 0)`'s, in the grid's own space.
    fn near(&self, d: [f64; 2]) -> (f64, f64) {
        let (x, y, s) = (d[0], d[1], self.size);
        let h = s * SQRT3 / 2.0;
        let up = |n: f64| (n + 0.5).floor();
        match self.shape {
            Shape::Square => (up(x / s), up(y / s)),
            Shape::HexPointy => hex_round(x / s - y / h / 2.0, y / h),
            Shape::HexFlat => hex_round(x / h, y / s - x / h / 2.0),
        }
    }

    /// [`Self::near`], `None` past [`REACH`].
    fn nearest(&self, d: [f64; 2]) -> Option<(i32, i32)> {
        let (i, j) = self.near(d);
        let most = f64::from(REACH);
        #[allow(clippy::cast_possible_truncation)]
        (i.abs() <= most && j.abs() <= most).then_some((i as i32, j as i32))
    }

    /// The steps to a cell's neighbours, straight ones first.
    fn steps(&self) -> &'static [(i32, i32)] {
        match self.shape {
            Shape::Square => &[
                (1, 0),
                (0, 1),
                (-1, 0),
                (0, -1),
                (1, 1),
                (-1, 1),
                (-1, -1),
                (1, -1),
            ],
            _ => &[(1, 0), (0, 1), (-1, 0), (0, -1), (1, -1), (-1, 1)],
        }
    }

    /// The middle a token of `cells` cells standing at `at` is held to: a
    /// cell's middle, or for an even number of cells the corner they share
    /// (`scene.ts`, `snapBox`). A token under one cell keeps its place in
    /// its cell, as a step does.
    fn held(&self, at: [f64; 2], cells: f64) -> [f64; 2] {
        if !self.snap || cells < 1.0 {
            return at;
        }
        let q = self.inward(at);
        let s = self.size;
        let mid = match self.shape {
            Shape::Square if cells % 2.0 == 0.0 => {
                [(q[0] / s + 0.5).floor() * s, (q[1] / s + 0.5).floor() * s]
            }
            Shape::Square => [
                ((q[0] / s).floor() + 0.5) * s,
                ((q[1] / s).floor() + 0.5) * s,
            ],
            _ => self.offset_of(self.near(q)),
        };
        self.outward(mid)
    }

    /// The middles of the cells a token of `cells` cells covers, from its
    /// own middle, on the board's axes; and which of them lie side by side.
    fn under(&self, cells: f64) -> (Vec<[f64; 2]>, Vec<(usize, usize)>) {
        if cells < 2.0 {
            return (vec![[0.0, 0.0]], Vec::new());
        }
        let zero = self.outward([0.0, 0.0]);
        let on = |q: [f64; 2]| {
            let p = self.outward(q);
            [p[0] - zero[0], p[1] - zero[1]]
        };
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        let n = cells.min(8.0) as usize;
        let (mut at, mut side) = (Vec::new(), Vec::new());
        #[allow(clippy::cast_precision_loss)]
        let half = (n as f64 - 1.0) / 2.0;
        if self.shape == Shape::Square {
            for r in 0..n {
                for c in 0..n {
                    #[allow(clippy::cast_precision_loss)]
                    let (x, y) = (c as f64 - half, r as f64 - half);
                    at.push(on([x * self.size, y * self.size]));
                    if c > 0 {
                        side.push((r * n + c - 1, r * n + c));
                    }
                    if r > 0 {
                        side.push(((r - 1) * n + c, r * n + c));
                    }
                }
            }
        } else {
            // A hex grid's: its middle and, along the six ways, a point
            // every cell out to the token's edge.
            at.push([0.0, 0.0]);
            for &d in self.steps() {
                let o = self.offset(d);
                let mut before = 0;
                let mut far = half.fract();
                if far == 0.0 {
                    far = 1.0;
                }
                while far <= half {
                    at.push(on([o[0] * far, o[1] * far]));
                    side.push((before, at.len() - 1));
                    before = at.len() - 1;
                    far += 1.0;
                }
            }
        }
        (at, side)
    }

    /// What a step costs, in thousandths of a cell: a slanted one a hair
    /// more than its rule says, so of ways as short the plainer is taken.
    fn cost(&self, d: (i32, i32)) -> u32 {
        if self.shape != Shape::Square || d.0 == 0 || d.1 == 0 {
            return 1000;
        }
        match self.diagonals {
            Diagonals::Alternate => 1501,
            Diagonals::Equal => 1001,
            Diagonals::Euclid => 1414,
        }
    }

    /// The least a way from `a` to `b` costs with no wall in it.
    fn least(&self, a: (i32, i32), b: (i32, i32)) -> u32 {
        let (di, dj) = (b.0 - a.0, b.1 - a.1);
        if self.shape != Shape::Square {
            return (di.abs() + dj.abs() + (di + dj).abs()).unsigned_abs() / 2 * 1000;
        }
        let (long, short) = (
            di.abs().max(dj.abs()).unsigned_abs(),
            di.abs().min(dj.abs()).unsigned_abs(),
        );
        (long - short) * 1000 + short * self.cost((1, 1))
    }
}

/// The axial cell nearest fractional axial coordinates (`scene.ts`,
/// `hexRound`).
fn hex_round(q: f64, r: f64) -> (f64, f64) {
    let up = |n: f64| (n + 0.5).floor();
    let s = -q - r;
    let (mut rq, mut rr, rs) = (up(q), up(r), up(s));
    let (dq, dr, ds) = ((rq - q).abs(), (rr - r).abs(), (rs - s).abs());
    if dq > dr && dq > ds {
        rq = -rr - rs;
    } else if dr > ds {
        rr = -rq - rs;
    }
    (rq, rr)
}

/// The walls that block now, in buckets over a scene's box.
struct Buckets {
    at: [f64; 2],
    /// Board units a bucket, across and down.
    side: [f64; 2],
    n: [usize; 2],
    first: Vec<u32>,
    walls: Vec<[f64; 4]>,
}

impl Buckets {
    fn of(rect: &Rect, lines: &[[f64; 4]]) -> Self {
        let (w, h) = ((rect[2] - rect[0]).max(1.0), (rect[3] - rect[1]).max(1.0));
        // As many buckets as walls ask for: a scene of a few has a few.
        #[allow(
            clippy::cast_possible_truncation,
            clippy::cast_sign_loss,
            clippy::cast_precision_loss
        )]
        let side = ((lines.len() as f64).sqrt().ceil() as usize).clamp(1, BUCKETS);
        #[allow(clippy::cast_precision_loss)]
        let mut b = Self {
            at: [rect[0], rect[1]],
            side: [w / side as f64, h / side as f64],
            n: [side, side],
            first: vec![0; side * side + 1],
            walls: Vec::new(),
        };
        let cells: Vec<(usize, [f64; 4])> = lines
            .iter()
            .flat_map(|l| {
                let mut on = Vec::new();
                b.along(l, |k| on.push((k, *l)));
                on
            })
            .collect();
        for (k, _) in &cells {
            b.first[k + 1] += 1;
        }
        for k in 1..b.first.len() {
            b.first[k] += b.first[k - 1];
        }
        let mut next = b.first.clone();
        b.walls = vec![[0.0; 4]; cells.len()];
        for (k, l) in cells {
            b.walls[next[k] as usize] = l;
            next[k] += 1;
        }
        b
    }

    /// The bucket a place falls in on an axis, held to the scene's.
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    fn slot(&self, axis: usize, v: f64) -> usize {
        let k = ((v - self.at[axis]) / self.side[axis]).floor();
        if k <= 0.0 {
            0
        } else {
            (k as usize).min(self.n[axis] - 1)
        }
    }

    /// Every bucket the segment `l` may touch: row by row, the part of it in
    /// the row, a hair wider.
    #[allow(clippy::cast_precision_loss)]
    fn along(&self, l: &[f64; 4], mut hit: impl FnMut(usize)) {
        const HAIR: f64 = 0.01;
        let (top, foot) = (l[1].min(l[3]) - HAIR, l[1].max(l[3]) + HAIR);
        let (r0, r1) = (self.slot(1, top), self.slot(1, foot));
        let (left, right) = (l[0].min(l[2]), l[0].max(l[2]));
        for r in r0..=r1 {
            let (mut a, mut b) = (left, right);
            if r0 != r1 && (l[3] - l[1]).abs() > HAIR {
                // The outer rows take what lies off the scene too.
                let y0 = if r == 0 {
                    f64::NEG_INFINITY
                } else {
                    self.at[1] + r as f64 * self.side[1] - HAIR
                };
                let y1 = if r + 1 == self.n[1] {
                    f64::INFINITY
                } else {
                    self.at[1] + (r + 1) as f64 * self.side[1] + HAIR
                };
                let x_at = |y: f64| {
                    let t = ((y - l[1]) / (l[3] - l[1])).clamp(0.0, 1.0);
                    l[0] + (l[2] - l[0]) * t
                };
                let (p, q) = (x_at(y0), x_at(y1));
                (a, b) = (p.min(q), p.max(q));
            }
            for c in self.slot(0, a - HAIR)..=self.slot(0, b + HAIR) {
                hit(r * self.n[0] + c);
            }
        }
    }

    /// Whether the way `p → q` meets a wall; `back`: the way back too (the
    /// judge does not count a wall touched where a move starts).
    fn blocked(&self, p: [f64; 2], q: [f64; 2], back: bool) -> bool {
        let mut met = false;
        self.along(&[p[0], p[1], q[0], q[1]], |k| {
            if !met {
                let (a, b) = (self.first[k] as usize, self.first[k + 1] as usize);
                met = self.walls[a..b]
                    .iter()
                    .any(|w| crosses(p, q, w) || (back && crosses(q, p, w)));
            }
        });
        met
    }
}

/// A cell waiting to be opened: the least whole cost through it, then the
/// nearest to the straight line, then the first found.
struct Open {
    total: u32,
    off: f64,
    turn: u32,
    at: usize,
    so_far: u32,
}

impl PartialEq for Open {
    fn eq(&self, o: &Self) -> bool {
        self.cmp(o) == Ordering::Equal
    }
}
impl Eq for Open {}
impl PartialOrd for Open {
    fn partial_cmp(&self, o: &Self) -> Option<Ordering> {
        Some(self.cmp(o))
    }
}
impl Ord for Open {
    /// The heap gives the greatest: the cheapest is it.
    fn cmp(&self, o: &Self) -> Ordering {
        o.total
            .cmp(&self.total)
            .then(o.off.total_cmp(&self.off))
            .then(o.turn.cmp(&self.turn))
    }
}

const UNKNOWN: u8 = 0;
const YES: u8 = 1;
const NO: u8 = 2;

/// What a way is asked of.
pub struct Ask<'a> {
    /// The token's box now.
    pub from: Rect,
    /// Its size in cells (`board_teleport::token_cells`).
    pub cells: f64,
    /// The place tapped, on the board.
    pub to: [f64; 2],
    /// Whether the asker sees the board's point now (who runs the scene:
    /// every one).
    pub sees: &'a dyn Fn([f64; 2]) -> bool,
}

struct Search<'a, S: AsRef<Scene>> {
    scenes: &'a [S],
    home: &'a Scene,
    grid: &'a Lattice,
    walls: Buckets,
    ask: &'a Ask<'a>,
    /// The middle the token is held to, in the grid's own space.
    base: [f64; 2],
    /// Its middle as it stands.
    stands: [f64; 2],
    half: [f64; 2],
    under: Vec<[f64; 2]>,
    side_by_side: Vec<(usize, usize)>,
    /// The window of cells searched: `(i0, j0)`, and how many across and down.
    low: (i32, i32),
    wide: usize,
    high: usize,
    goal: (i32, i32),
    /// Whether a cell may be stood on; whether the step right, down (and
    /// their two slants) from a cell is open.
    stand: Vec<u8>,
    open: [Vec<u8>; 4],
}

impl<S: AsRef<Scene>> Search<'_, S> {
    fn index(&self, c: (i32, i32)) -> Option<usize> {
        let (i, j) = (c.0 - self.low.0, c.1 - self.low.1);
        let (i, j) = (usize::try_from(i).ok()?, usize::try_from(j).ok()?);
        (i < self.wide && j < self.high).then_some(j * self.wide + i)
    }

    #[allow(clippy::cast_possible_truncation, clippy::cast_possible_wrap)]
    fn cell(&self, k: usize) -> (i32, i32) {
        (
            self.low.0 + (k % self.wide) as i32,
            self.low.1 + (k / self.wide) as i32,
        )
    }

    /// The middle of the token standing at the cell `c`.
    fn middle(&self, c: (i32, i32)) -> [f64; 2] {
        if c == (0, 0) {
            return self.stands;
        }
        let o = self.grid.offset(c);
        self.grid
            .outward([self.base[0] + o[0], self.base[1] + o[1]])
    }

    fn box_at(&self, m: [f64; 2]) -> Rect {
        [
            m[0] - self.half[0],
            m[1] - self.half[1],
            m[0] + self.half[0],
            m[1] + self.half[1],
        ]
    }

    /// Whether the token may stand at the cell `c`: its box inside its
    /// scene, seen whole, no wall across it, no shown teleport point on the
    /// way.
    fn stands_at(&mut self, k: usize, c: (i32, i32)) -> bool {
        if self.stand[k] == UNKNOWN {
            self.stand[k] = if self.may_stand(c) { YES } else { NO };
        }
        self.stand[k] == YES
    }

    fn may_stand(&self, c: (i32, i32)) -> bool {
        let m = self.middle(c);
        let b = self.box_at(m);
        crate::board_move::inside(&b, &self.home.rect)
            && scene_at(self.scenes, &b).is_some_and(|s| s.id == self.home.id)
            && self
                .under
                .iter()
                .all(|u| (self.ask.sees)([m[0] + u[0], m[1] + u[1]]))
            && !self.side_by_side.iter().any(|&(a, b)| {
                let (a, b) = (self.under[a], self.under[b]);
                let on = |u: [f64; 2]| [m[0] + u[0], m[1] + u[1]];
                self.walls.blocked(on(a), on(b), true)
            })
            && (c == self.goal
                || !crate::board_teleport::picked(self.scenes, &b).is_some_and(|p| p.shown))
    }

    /// Whether no wall is met from the cell `a` to its neighbour `a + d`, by
    /// any cell the token covers. Read once for each two cells.
    fn clear(&mut self, a: (i32, i32), d: (i32, i32)) -> bool {
        // Kept by the one of the two the step goes right or down from.
        let (from, way) = match d {
            (1, 0) => (a, 0),
            (0, 1) => (a, 1),
            (1, 1) => (a, 2),
            (1, -1) => (a, 3),
            (-1, 0) => ((a.0 - 1, a.1), 0),
            (0, -1) => ((a.0, a.1 - 1), 1),
            (-1, -1) => ((a.0 - 1, a.1 - 1), 2),
            _ => ((a.0 - 1, a.1 + 1), 3),
        };
        let to = (a.0 + d.0, a.1 + d.1);
        // Where it stands now is no cell's middle, and may lie on a wall:
        // read as the judge reads it, never kept.
        let first = a == (0, 0);
        let kept = if first || to == (0, 0) {
            None
        } else {
            self.index(from)
        };
        if let Some(k) = kept
            && self.open[way][k] != UNKNOWN
        {
            return self.open[way][k] == YES;
        }
        let (p, q) = (self.middle(a), self.middle(to));
        let on = |m: [f64; 2], u: &[f64; 2]| [m[0] + u[0], m[1] + u[1]];
        let clear = !self
            .under
            .iter()
            .any(|u| self.walls.blocked(on(p, u), on(q, u), !first));
        if let Some(k) = kept {
            self.open[way][k] = if clear { YES } else { NO };
        }
        clear
    }

    /// Whether the token may step from `a` by `d`.
    fn steps(&mut self, a: (i32, i32), d: (i32, i32)) -> bool {
        if !self.clear(a, d) {
            return false;
        }
        if self.grid.shape != Shape::Square || d.0 == 0 || d.1 == 0 {
            return true;
        }
        // No corner cut: right then down, and down then right.
        let (across, down) = ((d.0, 0), (0, d.1));
        self.clear(a, across)
            && self.clear((a.0 + d.0, a.1), down)
            && self.clear(a, down)
            && self.clear((a.0, a.1 + d.1), across)
    }

    fn run(&mut self) -> Option<Vec<[f64; 2]>> {
        let start = self.index((0, 0))?;
        let goal_at = self.index(self.goal)?;
        let goal = self.goal;
        if !self.stands_at(goal_at, goal) {
            return None;
        }
        let n = self.wide * self.high;
        let mut best = vec![u32::MAX; n];
        let mut came = vec![u32::MAX; n];
        let mut heap = BinaryHeap::new();
        let line = self.grid.offset(goal);
        let long = line[0].hypot(line[1]).max(1e-9);
        best[start] = 0;
        heap.push(Open {
            total: self.grid.least((0, 0), goal),
            off: 0.0,
            turn: 0,
            at: start,
            so_far: 0,
        });
        let (mut opened, mut turn) = (0_usize, 0_u32);
        while let Some(o) = heap.pop() {
            if o.at == goal_at {
                return self.back(&came, start, goal_at);
            }
            if o.so_far > best[o.at] {
                continue;
            }
            opened += 1;
            if opened > NODES_MOST {
                return None;
            }
            let c = self.cell(o.at);
            for &d in self.grid.steps() {
                let to = (c.0 + d.0, c.1 + d.1);
                let Some(k) = self.index(to) else { continue };
                let so_far = o.so_far + self.grid.cost(d);
                if so_far >= best[k] || !self.stands_at(k, to) || !self.steps(c, d) {
                    continue;
                }
                best[k] = so_far;
                came[k] = u32::try_from(o.at).ok()?;
                turn += 1;
                let p = self.grid.offset(to);
                heap.push(Open {
                    total: so_far + self.grid.least(to, goal),
                    off: (p[0] * line[1] - p[1] * line[0]).abs() / long,
                    turn,
                    at: k,
                    so_far,
                });
            }
        }
        None
    }

    fn back(&self, came: &[u32], start: usize, goal: usize) -> Option<Vec<[f64; 2]>> {
        let mut out = Vec::new();
        let mut k = goal;
        while k != start {
            if out.len() >= STEPS_MOST {
                return None;
            }
            out.push(self.middle(self.cell(k)));
            k = came[k] as usize;
        }
        out.reverse();
        Some(out)
    }
}

/// The way of a token to the place tapped: the middles it stands on, step by
/// step, its own place left out and the last one the cell tapped; empty when
/// it already stands there.
///
/// # Errors
/// [`Refused::Paused`] when its scene is paused; [`Refused::Blocked`] when
/// there is no way, or none the asker may be told of.
pub fn route<S: AsRef<Scene>>(
    scenes: &[S],
    ask: &Ask<'_>,
    play: &Play<'_>,
) -> Result<Vec<[f64; 2]>, Refused> {
    let from = &ask.from;
    if !from.iter().chain(&ask.to).all(|v| v.is_finite()) {
        return Err(Refused::Blocked);
    }
    let home = scene_at(scenes, from).ok_or(Refused::Blocked)?;
    if (play.paused)(&home.id) {
        return Err(Refused::Paused);
    }
    let stands = [(from[0] + from[2]) / 2.0, (from[1] + from[3]) / 2.0];
    let half = [(from[2] - from[0]) / 2.0, (from[3] - from[1]) / 2.0];
    let there = |m: [f64; 2]| {
        [
            m[0] - half[0],
            m[1] - half[1],
            m[0] + half[0],
            m[1] + half[1],
        ]
    };
    let Some(grid) = &home.lattice else {
        if !(ask.sees)(ask.to) {
            return Err(Refused::Blocked);
        }
        judge_move(scenes, from, &there(ask.to), play)?;
        return Ok(vec![ask.to]);
    };
    let base = grid.inward(grid.held(stands, ask.cells));
    let tapped = grid.inward(ask.to);
    let goal = grid
        .nearest([tapped[0] - base[0], tapped[1] - base[1]])
        .ok_or(Refused::Blocked)?;
    if goal == (0, 0) {
        return Ok(Vec::new());
    }
    // The cells searched: those of the scene, no further than a way goes.
    let mut low = (0, 0);
    let mut most = (0, 0);
    for p in [
        [home.rect[0], home.rect[1]],
        [home.rect[2], home.rect[1]],
        [home.rect[2], home.rect[3]],
        [home.rect[0], home.rect[3]],
    ] {
        let q = grid.inward(p);
        let c = grid
            .nearest([q[0] - base[0], q[1] - base[1]])
            .unwrap_or_else(|| {
                let far = |v: f64, b: f64| if v < b { -REACH } else { REACH };
                (far(q[0], base[0]), far(q[1], base[1]))
            });
        low = (low.0.min(c.0 - 1), low.1.min(c.1 - 1));
        most = (most.0.max(c.0 + 1), most.1.max(c.1 + 1));
    }
    if grid.shape != Shape::Square {
        // An axial cell's corner is no box's: the whole reach.
        low = (-REACH, -REACH);
        most = (REACH, REACH);
    }
    let low = (low.0.max(-REACH), low.1.max(-REACH));
    let wide = usize::try_from(most.0.min(REACH) - low.0 + 1).map_err(|_| Refused::Blocked)?;
    let high = usize::try_from(most.1.min(REACH) - low.1 + 1).map_err(|_| Refused::Blocked)?;
    let lines: Vec<[f64; 4]> = scenes
        .iter()
        .map(AsRef::as_ref)
        .filter(|s| crate::board_move::meets(&s.rect, &home.rect))
        .flat_map(|s| {
            s.walls.iter().filter_map(|w| {
                let open = w
                    .door
                    .is_some_and(|start| (play.door)(&s.id, &w.id).unwrap_or(start));
                (!open).then_some(w.line)
            })
        })
        .collect();
    let (under, side_by_side) = grid.under(ask.cells);
    let n = wide * high;
    Search {
        scenes,
        home,
        grid,
        walls: Buckets::of(&home.rect, &lines),
        ask,
        base,
        stands,
        half,
        under,
        side_by_side,
        low,
        wide,
        high,
        goal,
        stand: vec![UNKNOWN; n],
        open: std::array::from_fn(|_| vec![UNKNOWN; n]),
    }
    .run()
    .ok_or(Refused::Blocked)
}
