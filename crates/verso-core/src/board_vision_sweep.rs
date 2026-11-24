// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A token's sight as squares (ADR 0121 item 10, step T12): the geometry.
//! Pure, no IO.
//!
//! - **The walls of a scene**, read once per scene ([`Walls::of`]): only
//!   the walls that stop sight (`blocks` of `sight+light`, `sight`, or a kind
//!   this build does not know — fails closed; `light` and `move` do not),
//!   doors kept apart by their wall's id; walls that cross are cut where
//!   they cross (the sweep below needs walls that meet only at their ends);
//!   a grid of buckets over the scene, so that a sight of a few cells reads
//!   only the walls near it (the fog research memo: 26 times faster at 12
//!   cells than every wall).
//! - **The visibility polygon** ([`sweep`]): an angular sweep around the
//!   token's centre (Asano 1985; Suri and O'Rourke 1986) over the walls in
//!   range and the range's box, the nearest wall found once per interval
//!   between two ends' angles, at its middle — so no two walls are ever
//!   compared at an end, the known trap of the sweep. A wall through the
//!   centre itself stops nothing (a token the game master left on a wall's
//!   line sees past it, as it may step off it, item 5).
//! - **The squares wholly in sight** ([`squares_in`]): a fine square of the
//!   scene's raster (`board_fog`, 8 units) whose centre is inside the
//!   polygon and that no edge of the polygon touches, then only those wholly
//!   inside the range's disc and the angle's cone (N-B4: a square seen in
//!   part is not seen, so a wall crossing a square never lets the floor
//!   beyond it be served).
//! - **The squares a light reaches** ([`squares_lit`], [`light_of`]): a
//!   square that the light's disc touches (its nearest point strictly
//!   within the exact radius: the maintainer, 2026-11-23) and whose
//!   **centre** is inside the light's polygon and its cone (ADR 0121 item
//!   11: DECIDED 2026-11-21 by the centre, replacing "wholly inside"; the
//!   radius by the disc's touch since 2026-11-23). A light never serves
//!   anything by itself: what a token sees in the dark is its own sight
//!   (wholly in, N-B4) narrowed to these, so a wall crossing a square still
//!   keeps the floor beyond it from her.
//! - **Which doors matter** to a sight: a shut door the polygon's edge lies
//!   on, an open door some of which is in sight. Toggling any other door
//!   leaves the polygon as it is, so a sight is kept by its doors' states
//!   ([`sight_of`]) and a door toggled recomputes only the sights it touches.

use std::f64::consts::PI;
use std::hash::{Hash, Hasher};
use std::sync::{Arc, Mutex};

use crate::board_fog::{Bits, Raster, Rect};
use crate::board_move::Scene;

/// A segment's door: none.
const WALL: u32 = u32::MAX;

#[derive(Debug, Clone, Copy)]
struct Seg {
    a: [f64; 2],
    b: [f64; 2],
    /// The door's index in [`Walls::doors`], or [`WALL`].
    door: u32,
}

/// Buckets of segments over a scene's box, each segment in every bucket
/// its box meets.
#[derive(Debug)]
struct Buckets {
    x: f64,
    y: f64,
    side: f64,
    cols: u32,
    rows: u32,
    starts: Vec<u32>,
    items: Vec<u32>,
}

/// The most buckets on a side.
const BUCKETS_SIDE: f64 = 64.0;
/// The least side of a bucket, in board units.
const BUCKET_LEAST: f64 = 32.0;

impl Buckets {
    fn of(rect: &Rect, segs: &[Seg]) -> Self {
        let (w, h) = ((rect[2] - rect[0]).max(1.0), (rect[3] - rect[1]).max(1.0));
        let side = (w.max(h) / BUCKETS_SIDE).max(BUCKET_LEAST);
        let cols = ((w / side).ceil() as u32).max(1);
        let rows = ((h / side).ceil() as u32).max(1);
        let mut b = Self {
            x: rect[0],
            y: rect[1],
            side,
            cols,
            rows,
            starts: vec![0; (cols * rows + 1) as usize],
            items: Vec::new(),
        };
        let mut counts = vec![0_u32; (cols * rows) as usize];
        for s in segs {
            b.each(&seg_box(s), |i| counts[i] += 1);
        }
        let mut at = 0;
        for (i, n) in counts.iter().enumerate() {
            b.starts[i] = at;
            at += n;
        }
        b.starts[(cols * rows) as usize] = at;
        b.items = vec![0; at as usize];
        let mut fill = b.starts.clone();
        for (k, s) in segs.iter().enumerate() {
            let sb = seg_box(s);
            let (c0, c1, r0, r1) = b.range(&sb);
            for r in r0..=r1 {
                for c in c0..=c1 {
                    let i = (r * cols + c) as usize;
                    b.items[fill[i] as usize] = k as u32;
                    fill[i] += 1;
                }
            }
        }
        b
    }

    fn range(&self, r: &Rect) -> (u32, u32, u32, u32) {
        let cell = |v: f64, o: f64, most: u32| -> u32 {
            let k = ((v - o) / self.side).floor();
            if k.is_nan() || k < 0.0 {
                0
            } else {
                (k as u32).min(most - 1)
            }
        };
        (
            cell(r[0], self.x, self.cols),
            cell(r[2], self.x, self.cols),
            cell(r[1], self.y, self.rows),
            cell(r[3], self.y, self.rows),
        )
    }

    fn each(&self, r: &Rect, mut f: impl FnMut(usize)) {
        let (c0, c1, r0, r1) = self.range(r);
        for row in r0..=r1 {
            for c in c0..=c1 {
                f((row * self.cols + c) as usize);
            }
        }
    }

    /// The segments of the buckets `r` meets, each once.
    fn query(&self, r: &Rect, n: usize) -> Vec<u32> {
        let mut seen = vec![0_u64; n.div_ceil(64)];
        let mut out = Vec::new();
        self.each(r, |i| {
            let (a, b) = (self.starts[i] as usize, self.starts[i + 1] as usize);
            for k in &self.items[a..b] {
                let (w, bit) = (*k as usize / 64, *k % 64);
                if seen[w] >> bit & 1 == 0 {
                    seen[w] |= 1 << bit;
                    out.push(*k);
                }
            }
        });
        out
    }
}

fn seg_box(s: &Seg) -> Rect {
    [
        s.a[0].min(s.b[0]),
        s.a[1].min(s.b[1]),
        s.a[0].max(s.b[0]),
        s.a[1].max(s.b[1]),
    ]
}

fn cross(a: [f64; 2], b: [f64; 2]) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}

fn sub(a: [f64; 2], b: [f64; 2]) -> [f64; 2] {
    [a[0] - b[0], a[1] - b[1]]
}

/// The walls of a scene that stop sight, cut where they cross, in buckets.
#[derive(Debug)]
pub struct Walls {
    /// The scene's box on the board.
    pub rect: Rect,
    segs: Vec<Seg>,
    /// The doors: their wall's id, and whether the file starts them open.
    pub doors: Vec<(String, bool)>,
    buckets: Buckets,
    /// A hash of the walls as read: what a sight kept is told apart by.
    pub hash: u64,
}

/// How far from an end a crossing must lie to cut a wall (a fraction of
/// its length).
const CUT_EDGE: f64 = 1e-9;

impl Walls {
    /// The walls of `scene` that stop sight (its doors among them).
    #[must_use]
    pub fn of(scene: &Scene) -> Self {
        Self::stopping(scene, false)
    }

    /// The walls of `scene` that stop light (ADR 0121 T13: `blocks` of
    /// `sight+light`, `light` or a kind this build does not know), its
    /// doors among them; told apart from the sight's by their hash.
    #[must_use]
    pub fn of_light(scene: &Scene) -> Self {
        Self::stopping(scene, true)
    }

    fn stopping(scene: &Scene, light: bool) -> Self {
        let mut h = std::collections::hash_map::DefaultHasher::new();
        light.hash(&mut h);
        scene.rect.map(f64::to_bits).hash(&mut h);
        let mut doors: Vec<(String, bool)> = Vec::new();
        let mut raw: Vec<Seg> = Vec::new();
        for w in &scene.walls {
            let stops = if light { w.light } else { w.sight };
            w.line.map(f64::to_bits).hash(&mut h);
            stops.hash(&mut h);
            w.door.hash(&mut h);
            w.id.hash(&mut h);
            if !stops {
                continue;
            }
            let door = match w.door {
                Some(open) => {
                    doors.push((w.id.clone(), open));
                    (doors.len() - 1) as u32
                }
                None => WALL,
            };
            let (a, b) = ([w.line[0], w.line[1]], [w.line[2], w.line[3]]);
            if a != b {
                raw.push(Seg { a, b, door });
            }
        }
        // Cut where two walls cross (their insides; an end on another's
        // inside needs no cut: the sweep stops at every end).
        let first = Buckets::of(&scene.rect, &raw);
        let mut cuts: Vec<Vec<f64>> = vec![Vec::new(); raw.len()];
        for i in 0..raw.len() {
            for j in first.query(&seg_box(&raw[i]), raw.len()) {
                let j = j as usize;
                if j <= i {
                    continue;
                }
                let (p, r) = (raw[i].a, sub(raw[i].b, raw[i].a));
                let (q, s) = (raw[j].a, sub(raw[j].b, raw[j].a));
                let d = cross(r, s);
                if d.abs() < 1e-12 {
                    continue;
                }
                let qp = sub(q, p);
                let (t, u) = (cross(qp, s) / d, cross(qp, r) / d);
                if t > CUT_EDGE && t < 1.0 - CUT_EDGE && u > CUT_EDGE && u < 1.0 - CUT_EDGE {
                    cuts[i].push(t);
                    cuts[j].push(u);
                }
            }
        }
        let mut segs = Vec::with_capacity(raw.len());
        for (s, mut at) in raw.into_iter().zip(cuts) {
            if at.is_empty() {
                segs.push(s);
                continue;
            }
            at.sort_by(f64::total_cmp);
            let point = |t: f64| {
                [
                    s.a[0] + (s.b[0] - s.a[0]) * t,
                    s.a[1] + (s.b[1] - s.a[1]) * t,
                ]
            };
            let mut from = s.a;
            for t in at {
                let p = point(t);
                segs.push(Seg {
                    a: from,
                    b: p,
                    door: s.door,
                });
                from = p;
            }
            segs.push(Seg {
                a: from,
                b: s.b,
                door: s.door,
            });
        }
        let buckets = Buckets::of(&scene.rect, &segs);
        Self {
            rect: scene.rect,
            segs,
            doors,
            buckets,
            hash: h.finish(),
        }
    }

    /// How many pieces of wall stop sight (after the cuts).
    #[must_use]
    pub fn len(&self) -> usize {
        self.segs.len()
    }

    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.segs.is_empty()
    }
}

/// One piece of a wall as the sweep sees it: its ends relative to the
/// centre, `a` the first by angle, the angles of its ends.
#[derive(Debug, Clone, Copy)]
struct Piece {
    a: [f64; 2],
    b: [f64; 2],
    s: f64,
    e: f64,
    door: u32,
    /// The segment it is of (a wall cut at the sweep's start is two pieces
    /// of one line).
    line: u32,
}

/// The pieces a segment `a → b` (relative to the centre) is to the sweep:
/// none when it lies on a line through the centre (it hides nothing), else
/// one or two (cut where it crosses the angle ±π).
fn pieces_of(a: [f64; 2], b: [f64; 2], door: u32, line: u32, out: &mut Vec<Piece>) {
    let c = cross(a, b);
    let scale = (a[0] * a[0] + a[1] * a[1] + b[0] * b[0] + b[1] * b[1]).max(1.0);
    if c.abs() <= 1e-12 * scale {
        return;
    }
    let (mut a, mut b) = if c < 0.0 { (b, a) } else { (a, b) };
    // No negative zero: the angle of a point on the cut is +π.
    for p in [&mut a, &mut b] {
        if p[1] == 0.0 {
            p[1] = 0.0;
        }
    }
    let (sa, sb) = (a[1].atan2(a[0]), b[1].atan2(b[0]));
    let mut push = |a: [f64; 2], b: [f64; 2], s: f64, e: f64| {
        if e > s {
            out.push(Piece {
                a,
                b,
                s,
                e,
                door,
                line,
            });
        }
    };
    if sb >= sa {
        push(a, b, sa, sb);
    } else {
        let t = a[1] / (a[1] - b[1]);
        let p = [a[0] + t * (b[0] - a[0]), 0.0];
        push(a, p, sa, PI);
        push(p, b, -PI, sb);
    }
}

/// How far along the ray of angle `m` from the centre a piece lies.
fn along(p: &Piece, d: [f64; 2]) -> f64 {
    let e = sub(p.b, p.a);
    let den = cross(d, e);
    if den.abs() < 1e-300 {
        return f64::INFINITY;
    }
    cross(p.a, e) / den
}

/// The visibility polygon from `o` inside the box `bbox` (on the board),
/// the walls `walls` holds, a door open when `open` says so; with the doors
/// that matter to it (indices into [`Walls::doors`]). Empty when `o` is not
/// inside the box.
#[must_use]
pub fn sweep(
    walls: &Walls,
    o: [f64; 2],
    bbox: Rect,
    open: &dyn Fn(u32) -> bool,
) -> (Vec<[f64; 2]>, Vec<u32>) {
    if !(o[0] > bbox[0] && o[0] < bbox[2] && o[1] > bbox[1] && o[1] < bbox[3]) {
        return (Vec::new(), Vec::new());
    }
    let mut pieces: Vec<Piece> = Vec::new();
    let mut open_pieces: Vec<Piece> = Vec::new();
    for k in walls.buckets.query(&bbox, walls.segs.len()) {
        let s = &walls.segs[k as usize];
        let b = seg_box(s);
        if b[2] < bbox[0] || b[0] > bbox[2] || b[3] < bbox[1] || b[1] > bbox[3] {
            continue;
        }
        let to = if s.door != WALL && open(s.door) {
            &mut open_pieces
        } else {
            &mut pieces
        };
        pieces_of(sub(s.a, o), sub(s.b, o), s.door, k, to);
    }
    let corners = [
        [bbox[0], bbox[1]],
        [bbox[2], bbox[1]],
        [bbox[2], bbox[3]],
        [bbox[0], bbox[3]],
    ];
    for i in 0..4 {
        let line = u32::MAX - 1 - i as u32;
        pieces_of(
            sub(corners[i], o),
            sub(corners[(i + 1) % 4], o),
            WALL,
            line,
            &mut pieces,
        );
    }
    let mut angles: Vec<f64> = pieces.iter().flat_map(|p| [p.s, p.e]).collect();
    angles.push(-PI);
    angles.push(PI);
    angles.sort_by(f64::total_cmp);
    angles.dedup();
    pieces.sort_by(|a, b| a.s.total_cmp(&b.s));
    let mut active: Vec<usize> = Vec::new();
    let mut next = 0;
    let mut nearest: Vec<usize> = Vec::with_capacity(angles.len());
    for k in 0..angles.len() - 1 {
        let (lo, hi) = (angles[k], angles[k + 1]);
        while next < pieces.len() && pieces[next].s <= lo {
            active.push(next);
            next += 1;
        }
        active.retain(|i| pieces[*i].e > lo);
        let m = (lo + hi) / 2.0;
        let d = [m.cos(), m.sin()];
        let best = active
            .iter()
            .map(|i| (*i, along(&pieces[*i], d)))
            .filter(|(_, t)| t.is_finite() && *t > 0.0)
            .min_by(|a, b| a.1.total_cmp(&b.1));
        match best {
            Some((i, _)) => nearest.push(i),
            // No wall, not even the box's: nothing is seen (fails closed).
            None => return (Vec::new(), Vec::new()),
        }
    }
    let n = nearest.len();
    let mut poly: Vec<[f64; 2]> = Vec::with_capacity(n);
    let point = |i: usize, th: f64| -> [f64; 2] {
        let d = [th.cos(), th.sin()];
        let t = along(&pieces[i], d);
        let t = if t.is_finite() { t } else { 0.0 };
        [o[0] + d[0] * t, o[1] + d[1] * t]
    };
    let mut put = |p: [f64; 2]| {
        if poly
            .last()
            .is_none_or(|q| (q[0] - p[0]).abs() > 1e-9 || (q[1] - p[1]).abs() > 1e-9)
        {
            poly.push(p);
        }
    };
    for k in 0..n {
        let (prev, cur) = (nearest[(k + n - 1) % n], nearest[k]);
        if pieces[prev].line != pieces[cur].line {
            put(point(prev, angles[k]));
            put(point(cur, angles[k]));
        }
    }
    if poly.len() > 1 {
        let (f, l) = (poly[0], poly[poly.len() - 1]);
        if (f[0] - l[0]).abs() <= 1e-9 && (f[1] - l[1]).abs() <= 1e-9 {
            poly.pop();
        }
    }
    // The doors that matter: a shut one some interval's nearest; an open one
    // nearer than the nearest somewhere.
    let mut doors: Vec<u32> = nearest
        .iter()
        .map(|i| pieces[*i].door)
        .filter(|d| *d != WALL)
        .collect();
    for p in &open_pieces {
        let from = angles.partition_point(|a| *a <= p.s).saturating_sub(1);
        for k in from..n {
            let (lo, hi) = (angles[k].max(p.s), angles[k + 1].min(p.e));
            if angles[k] >= p.e {
                break;
            }
            if hi <= lo {
                continue;
            }
            let m = (lo + hi) / 2.0;
            let d = [m.cos(), m.sin()];
            if along(p, d) < along(&pieces[nearest[k]], d) {
                doors.push(p.door);
                break;
            }
        }
    }
    doors.sort_unstable();
    doors.dedup();
    if poly.len() < 3 {
        return (Vec::new(), doors);
    }
    (poly, doors)
}

/// Squares of a part of a scene's raster: `bits` (1 is in sight) lies at
/// row `r0`, column `c0` of the raster.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Patch {
    pub r0: u32,
    pub c0: u32,
    pub bits: Bits,
}

impl Patch {
    /// Its squares set in `on`, a whole raster's bits.
    pub fn or_into(&self, on: &mut Bits) {
        on.or_at(self.r0, self.c0, &self.bits);
    }
}

/// The `x` range a segment takes inside the closed band `y0..=y1`.
fn x_in_band(a: [f64; 2], b: [f64; 2], y0: f64, y1: f64) -> Option<(f64, f64)> {
    let (lo, hi) = (a[1].min(b[1]), a[1].max(b[1]));
    if hi < y0 || lo > y1 {
        return None;
    }
    if (b[1] - a[1]).abs() < 1e-12 {
        return Some((a[0].min(b[0]), a[0].max(b[0])));
    }
    let at = |y: f64| a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]);
    let (xa, xb) = (at(lo.max(y0)), at(hi.min(y1)));
    Some((xa.min(xb), xa.max(xb)))
}

/// What limits a sight beside the walls: the centre, the range's radius
/// (board units, `None` unlimited), the cone (its width and its middle, in
/// degrees; 360 is all around).
#[derive(Debug, Clone, Copy)]
pub struct Reach {
    pub o: [f64; 2],
    pub range: Option<f64>,
    pub angle: f64,
    pub facing: f64,
}

/// A small slack, in board units, by which a square must clear an edge.
/** How far into a square (in squares) an edge must reach to pass through it. */
const INSIDE: f64 = 1e-6;

/// The squares of `ra` wholly inside `poly` (on the board) and within
/// `reach`; `None` when there is none.
#[must_use]
pub fn squares_in(poly: &[[f64; 2]], ra: &Raster, reach: &Reach) -> Option<Patch> {
    squares_by(poly, ra, reach, false)
}

/// The squares of `ra` whose centre is inside `poly`, that `reach`'s disc
/// touches and inside its cone: a light's (ADR 0121 item 11, DECIDED
/// 2026-11-21; the disc's touch, not the centre's, the maintainer's of
/// 2026-11-23, so the light is drawn round at its radius). `None` when
/// there is none.
#[must_use]
pub fn squares_lit(poly: &[[f64; 2]], ra: &Raster, reach: &Reach) -> Option<Patch> {
    squares_by(poly, ra, reach, true)
}

/// [`squares_in`] (`by_centre` false: wholly inside) or [`squares_lit`]
/// (true: the centre inside the polygon and the cone, the disc touching
/// the square).
fn squares_by(poly: &[[f64; 2]], ra: &Raster, reach: &Reach, by_centre: bool) -> Option<Patch> {
    if poly.len() < 3 {
        return None;
    }
    let s = ra.step;
    let rel: Vec<[f64; 2]> = poly.iter().map(|p| [p[0] - ra.x, p[1] - ra.y]).collect();
    let (mut x0, mut y0, mut x1, mut y1) = (f64::MAX, f64::MAX, f64::MIN, f64::MIN);
    for p in &rel {
        x0 = x0.min(p[0]);
        y0 = y0.min(p[1]);
        x1 = x1.max(p[0]);
        y1 = y1.max(p[1]);
    }
    let clamp = |v: f64, most: u32| -> u32 { v.max(0.0).min(f64::from(most) - 1.0) as u32 };
    let (c0, c1) = (
        clamp((x0 / s).floor(), ra.cols),
        clamp((x1 / s).floor(), ra.cols),
    );
    let (r0, r1) = (
        clamp((y0 / s).floor(), ra.rows),
        clamp((y1 / s).floor(), ra.rows),
    );
    if x1 < 0.0 || y1 < 0.0 || x0 > f64::from(ra.cols) * s || y0 > f64::from(ra.rows) * s {
        return None;
    }
    let (cols, rows) = (c1 - c0 + 1, r1 - r0 + 1);
    let mut bits = Bits::new(cols, rows, false);
    // The squares whose centre is inside (even-odd), row by row, over the
    // edges that cross the row's middle (an edge table, sorted by its top).
    let n = rel.len();
    let mut edges: Vec<(f64, f64, f64, f64)> = (0..n)
        .filter_map(|i| {
            let (a, b) = (rel[i], rel[(i + 1) % n]);
            if (a[1] - b[1]).abs() < 1e-12 {
                return None;
            }
            let (top, bot) = if a[1] < b[1] { (a, b) } else { (b, a) };
            Some((
                top[1],
                bot[1],
                top[0],
                (bot[0] - top[0]) / (bot[1] - top[1]),
            ))
        })
        .collect();
    edges.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut active: Vec<usize> = Vec::new();
    let mut next = 0;
    let mut xs: Vec<f64> = Vec::new();
    for r in r0..=r1 {
        let yc = (f64::from(r) + 0.5) * s;
        while next < edges.len() && edges[next].0 <= yc {
            active.push(next);
            next += 1;
        }
        active.retain(|i| edges[*i].1 > yc);
        xs.clear();
        for i in &active {
            let (ytop, _, xtop, slope) = edges[*i];
            xs.push(xtop + (yc - ytop) * slope);
        }
        xs.sort_by(f64::total_cmp);
        for pair in xs.chunks(2) {
            let [a, b] = pair else { continue };
            let lo = ((a / s) - 0.5).ceil().max(f64::from(c0));
            let hi = ((b / s) - 0.5).floor().min(f64::from(c1));
            if hi >= lo {
                bits.fill(r - r0, lo as u32 - c0, hi as u32 - c0, true);
            }
        }
    }
    // Every square an edge passes through is not whole (a light's square
    // counts by its centre alone). An edge along a square's side does not
    // pass through it: the squares beside a wall that lies on the raster's
    // lines are whole (the real-Mac review of 2026-11-23: they were left
    // out by touching it, a column short of every wall but at a doorway,
    // where the sight's edge stepped out and back).
    for i in 0..n {
        if by_centre {
            break;
        }
        let (a, b) = (rel[i], rel[(i + 1) % n]);
        let (ylo, yhi) = (a[1].min(b[1]), a[1].max(b[1]));
        // The rows whose inside (open) the edge's span meets.
        let ra0 = ((ylo / s - 1.0 + INSIDE).floor() + 1.0).max(f64::from(r0));
        let ra1 = ((yhi / s - INSIDE).ceil() - 1.0).min(f64::from(r1));
        if ra1 < ra0 {
            continue;
        }
        for r in ra0 as u32..=ra1 as u32 {
            let (by0, by1) = (f64::from(r) * s, f64::from(r + 1) * s);
            let Some((xa, xb)) = x_in_band(a, b, by0, by1) else {
                continue;
            };
            // The columns whose inside the edge's part in the row meets.
            let lo = ((xa / s - 1.0 + INSIDE).floor() + 1.0).max(f64::from(c0));
            let hi = ((xb / s - INSIDE).ceil() - 1.0).min(f64::from(c1));
            if hi >= lo {
                bits.fill(r - r0, lo as u32 - c0, hi as u32 - c0, false);
            }
        }
    }
    let (ox, oy) = (reach.o[0] - ra.x, reach.o[1] - ra.y);
    if by_centre {
        centre_reach(&mut bits, s, [c0, r0], [ox, oy], reach);
        return bits.any().then_some(Patch { r0, c0, bits });
    }
    // The range: a square whose four corners lie in the disc.
    if let Some(rad) = reach.range {
        for r in r0..=r1 {
            let (ya, yb) = (f64::from(r) * s, f64::from(r + 1) * s);
            let dy = (ya - oy).abs().max((yb - oy).abs());
            if dy > rad {
                bits.fill(r - r0, 0, cols - 1, false);
                continue;
            }
            let h = (rad * rad - dy * dy).sqrt();
            let lo = ((ox - h) / s).ceil();
            let hi = ((ox + h) / s).floor() - 1.0;
            if lo > f64::from(c0) {
                let upto = (lo - 1.0).min(f64::from(c1));
                if upto >= f64::from(c0) {
                    bits.fill(r - r0, 0, upto as u32 - c0, false);
                }
            }
            if hi < f64::from(c1) {
                let from = (hi + 1.0).max(f64::from(c0));
                if from <= f64::from(c1) {
                    bits.fill(r - r0, from as u32 - c0, cols - 1, false);
                }
            }
        }
    }
    // The cone: every corner inside it, neither of its sides through the
    // square, and the centre not in it.
    if reach.angle < 360.0 {
        let half = reach.angle.max(0.0).to_radians() / 2.0;
        let mid = reach.facing.to_radians();
        let inside = |p: [f64; 2]| {
            let a = (p[1] - oy).atan2(p[0] - ox) - mid;
            let a = (a + PI).rem_euclid(2.0 * PI) - PI;
            a.abs() <= half
        };
        let sides = [mid - half, mid + half].map(|t| [t.cos(), t.sin()]);
        for r in 0..rows {
            for c in 0..cols {
                if !bits.get(c, r) {
                    continue;
                }
                let (xa, ya) = (f64::from(c + c0) * s, f64::from(r + r0) * s);
                let (xb, yb) = (xa + s, ya + s);
                let corners = [[xa, ya], [xb, ya], [xb, yb], [xa, yb]];
                let centre_in = ox >= xa && ox <= xb && oy >= ya && oy <= yb;
                let crossed = sides.iter().any(|d| {
                    (0..4).any(|k| {
                        let (p, q) = (corners[k], corners[(k + 1) % 4]);
                        let e = sub(q, p);
                        let den = cross(*d, e);
                        if den.abs() < 1e-12 {
                            return false;
                        }
                        let po = [p[0] - ox, p[1] - oy];
                        let t = cross(po, e) / den;
                        let u = cross(po, *d) / den;
                        t >= 0.0 && (-1e-12..=1.0 + 1e-12).contains(&u)
                    })
                });
                if centre_in || crossed || !corners.iter().all(|p| inside(*p)) {
                    bits.fill(r, c, c, false);
                }
            }
        }
    }
    bits.any().then_some(Patch { r0, c0, bits })
}

/// A light's range and cone over `bits` (whose first square is `at`): a
/// square stays when the light's disc touches it (its nearest point
/// strictly within the exact radius) and its centre is inside the cone
/// (its edges included).
fn centre_reach(bits: &mut Bits, s: f64, at: [u32; 2], o: [f64; 2], reach: &Reach) {
    let (half, mid) = (
        reach.angle.max(0.0).to_radians() / 2.0,
        reach.facing.to_radians(),
    );
    for r in 0..bits.rows {
        let yc = (f64::from(r + at[1]) + 0.5) * s - o[1];
        for c in 0..bits.cols {
            if !bits.get(c, r) {
                continue;
            }
            let xc = (f64::from(c + at[0]) + 0.5) * s - o[0];
            // A light holds every square its disc touches (the maintainer,
            // 2026-11-23: a torch drawn round at its radius, not cut at the
            // squares whose centres it holds): the square's nearest point
            // within the radius. Its centre still in the light's line of
            // sight (the polygon above): never across a wall.
            let (nx, ny) = ((xc.abs() - s / 2.0).max(0.0), (yc.abs() - s / 2.0).max(0.0));
            let out_of_range = reach
                .range
                .is_some_and(|rad| nx * nx + ny * ny >= rad * rad);
            let out_of_cone = reach.angle < 360.0 && (xc != 0.0 || yc != 0.0) && {
                let a = yc.atan2(xc) - mid;
                ((a + PI).rem_euclid(2.0 * PI) - PI).abs() > half
            };
            if out_of_range || out_of_cone {
                bits.fill(r, c, c, false);
            }
        }
    }
}

/// One sight kept: what it was made of, the doors that matter with their
/// state then, and its squares.
struct KeptSight {
    walls: u64,
    raster: [u64; 5],
    reach: [u64; 5],
    by_centre: bool,
    doors: Vec<(u32, bool)>,
    patch: Option<Arc<Patch>>,
    bytes: usize,
}

/// The sights kept, the least recently used first.
static SIGHTS: Mutex<Vec<KeptSight>> = Mutex::new(Vec::new());
/// How many sights are kept at most.
pub const SIGHTS_KEPT: usize = 512;
/// How many bytes of squares are kept at most.
pub const SIGHT_BYTES: usize = 24 << 20;

fn raster_key(ra: &Raster) -> [u64; 5] {
    [
        ra.x.to_bits(),
        ra.y.to_bits(),
        ra.step.to_bits(),
        u64::from(ra.cols),
        u64::from(ra.rows),
    ]
}

fn reach_key(r: &Reach) -> [u64; 5] {
    [
        r.o[0].to_bits(),
        r.o[1].to_bits(),
        r.range.map_or(u64::MAX, f64::to_bits),
        r.angle.to_bits(),
        r.facing.to_bits(),
    ]
}

/// The box a sight is swept in: the scene's, cut to the range's, a unit
/// larger all round (its edges never cut a square the range keeps).
/// `more`: past the range, a light's square its disc touches (its centre
/// up to a square beyond the radius).
fn bbox_of(walls: &Walls, reach: &Reach, more: f64) -> Rect {
    let r = walls.rect;
    let mut b = [r[0] - 1.0, r[1] - 1.0, r[2] + 1.0, r[3] + 1.0];
    if let Some(rad) = reach.range {
        let (o, e) = (reach.o, rad + 2.0 + more);
        b = [
            b[0].max(o[0] - e),
            b[1].max(o[1] - e),
            b[2].min(o[0] + e),
            b[3].min(o[1] + e),
        ];
    }
    b
}

/// A token's sight from `reach` among `walls`, as the squares of `ra`
/// wholly in it; a door open when `open` says so. Kept by the walls, the
/// raster, the reach and the state of the doors that matter, so the same
/// asked again — the token not moved, a door elsewhere toggled — is not
/// computed again. `None`: no square is in sight.
#[must_use]
pub fn sight_of(
    walls: &Walls,
    ra: &Raster,
    reach: &Reach,
    open: &dyn Fn(u32) -> bool,
) -> Option<Arc<Patch>> {
    kept_of(walls, ra, reach, open, false)
}

/// A light's squares from `reach` among the walls that stop light: those
/// its disc touches whose centre it reaches ([`squares_lit`]), kept as
/// [`sight_of`] keeps a sight.
#[must_use]
pub fn light_of(
    walls: &Walls,
    ra: &Raster,
    reach: &Reach,
    open: &dyn Fn(u32) -> bool,
) -> Option<Arc<Patch>> {
    kept_of(walls, ra, reach, open, true)
}

fn kept_of(
    walls: &Walls,
    ra: &Raster,
    reach: &Reach,
    open: &dyn Fn(u32) -> bool,
    by_centre: bool,
) -> Option<Arc<Patch>> {
    let (wk, rk, ek) = (walls.hash, raster_key(ra), reach_key(reach));
    if let Ok(mut kept) = SIGHTS.lock()
        && let Some(i) = kept.iter().position(|k| {
            k.walls == wk
                && k.raster == rk
                && k.reach == ek
                && k.by_centre == by_centre
                && k.doors.iter().all(|(d, was)| open(*d) == *was)
        })
    {
        let hit = kept.remove(i);
        let out = hit.patch.clone();
        kept.push(hit);
        return out;
    }
    let (made, doors) = compute_by(walls, ra, reach, open, by_centre);
    let bytes = made.as_ref().map_or(0, |p| {
        (p.bits.cols as usize).div_ceil(64) * 8 * p.bits.rows as usize
    });
    if let Ok(mut kept) = SIGHTS.lock() {
        let mut total: usize = kept.iter().map(|k| k.bytes).sum::<usize>() + bytes;
        while !kept.is_empty() && (kept.len() >= SIGHTS_KEPT || total > SIGHT_BYTES) {
            total -= kept.remove(0).bytes;
        }
        kept.push(KeptSight {
            walls: wk,
            raster: rk,
            reach: ek,
            by_centre,
            doors: doors.iter().map(|d| (*d, open(*d))).collect(),
            patch: made.clone(),
            bytes,
        });
    }
    made
}

/// [`sight_of`], computed every time: the squares, and the doors that
/// matter.
#[must_use]
pub fn compute(
    walls: &Walls,
    ra: &Raster,
    reach: &Reach,
    open: &dyn Fn(u32) -> bool,
) -> (Option<Arc<Patch>>, Vec<u32>) {
    compute_by(walls, ra, reach, open, false)
}

fn compute_by(
    walls: &Walls,
    ra: &Raster,
    reach: &Reach,
    open: &dyn Fn(u32) -> bool,
    by_centre: bool,
) -> (Option<Arc<Patch>>, Vec<u32>) {
    if reach.range.is_some_and(|r| r <= 0.0) || reach.angle <= 0.0 {
        return (None, Vec::new());
    }
    let more = if by_centre { ra.step } else { 0.0 };
    let (poly, doors) = sweep(walls, reach.o, bbox_of(walls, reach, more), open);
    (squares_by(&poly, ra, reach, by_centre).map(Arc::new), doors)
}
