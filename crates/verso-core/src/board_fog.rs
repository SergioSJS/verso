// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Manual fog (ADR 0121 item 8, step T11a). Pure: numbers and JSON in,
//! answers out; no IO, the same code in the server, the app-as-server
//! (0117) and a device's reader projection.
//!
//! **The fine raster** (item 9's "The edge of what is served", decided
//! 2026-11-17): a scene is cut into squares of [`STEP`] board units from its
//! group's corner, whatever its grid (a scene may have none), never shown.
//! A larger scene takes larger squares so that a side holds at most
//! [`MOST_SIDE`] of them (an 8,192-unit scene is 1,024 × 1,024 squares of 8;
//! one bit each is 128 KiB): the bound of item 15, measured.
//!
//! **The painted fog** (Q4, Status 2 and 3): the game master's preparation,
//! one per scene, the same for every player. Since T11a′ (decided
//! 2026-11-17 (b)) each stroke is an item of its own in the board file, a
//! drawn element grouped under its scene by the scene's id and ordered by a
//! number (`board_fog_items.rs`): a stroke sends a few hundred bytes, not
//! the scene's node with its walls. The game master's window draws the
//! strokes as they are (his exact shapes); a player is served only squares.
//!
//! **What is covered** (fails closed): a stroke that covers covers every
//! square it touches with any area; a stroke that reveals reveals only the
//! squares it holds whole. So a square is served uncovered only when no
//! fog lies anywhere in it. A stroke this build cannot read covers the
//! whole scene.
//!
//! **What a player is served** (item 1's table, before the scene has
//! vision): the covered squares, their bits deflated ([`served`]), never the
//! strokes, their order or their history. **What is not served** (Q13): an
//! element of a scene that touches a covered square, tested on its shape
//! (a turned box, a stroke's line thickened by its width), not its bounding
//! box ([`Fogs::hides`]); the map picture of a scene with fog, or of a
//! scene naming a players' picture (item 9: only as tiles, `fog_tiles`,
//! T11b); never the player's own token.
//!
//! **Light** (the standing rule): the squares are one bit each, a row of
//! them a few machine words; an element is tested only on the rows it lies
//! on, a row as one span of words. A scene's raster is made once per box
//! and items and kept ([`made_of`]), so a player's projection made again
//! for every change does not paint the fog again, and a stroke more is laid
//! on the kept squares.

use std::sync::Arc;

use serde_json::{Value, json};

/// The side of a fine square, in board units (item 9: "about 8 px").
pub const STEP: f64 = 8.0;
/// The most squares a scene's side is cut into; a larger scene takes larger
/// squares.
pub const MOST_SIDE: u32 = 1024;
/// The most numbers a scene's fog items may hold together (item 15: an
/// outline of 20,000 vertices, two numbers each); past it the fog covers the
/// whole scene, and the game master's window refuses the stroke.
pub const MOST_NUMBERS: usize = 40_000;

/// A box: left, top, right, bottom.
pub type Rect = [f64; 4];

/// A scene's fine raster: where its squares lie on the board.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Raster {
    pub x: f64,
    pub y: f64,
    pub step: f64,
    pub cols: u32,
    pub rows: u32,
}

impl Raster {
    /// The raster of a scene whose box is `rect`; `None` for a box with no
    /// area.
    #[must_use]
    pub fn of(rect: &Rect) -> Option<Self> {
        let (w, h) = (rect[2] - rect[0], rect[3] - rect[1]);
        if !(w.is_finite() && h.is_finite() && rect[0].is_finite() && rect[1].is_finite())
            || w <= 0.0
            || h <= 0.0
        {
            return None;
        }
        let step = STEP.max((w.max(h) / f64::from(MOST_SIDE)).ceil());
        let side = |len: f64| ((len / step).ceil() as u32).clamp(1, MOST_SIDE);
        Some(Self {
            x: rect[0],
            y: rect[1],
            step,
            cols: side(w),
            rows: side(h),
        })
    }

    /// The columns (or rows, with the same arithmetic) an interval
    /// `[a, b]` relative to the scene's corner overlaps with some length:
    /// `touch` every square it meets, else only those it holds whole.
    /// `None` when there is none.
    fn span(&self, a: f64, b: f64, most: u32, touch: bool) -> Option<(u32, u32)> {
        if !(a.is_finite() && b.is_finite()) || b < a {
            return None;
        }
        let (lo, hi) = if touch {
            ((a / self.step).floor(), (b / self.step).ceil() - 1.0)
        } else {
            ((a / self.step).ceil(), (b / self.step).floor() - 1.0)
        };
        // A point or a line on a square's edge touches no square's inside.
        let (lo, hi) = if touch && a == b {
            let f = (a / self.step).floor();
            if (a / self.step - f).abs() < 1e-12 {
                return None;
            }
            (f, f)
        } else {
            (lo, hi)
        };
        let hi = hi.min(f64::from(most) - 1.0);
        let lo = lo.max(0.0);
        (hi >= lo).then_some((lo as u32, hi as u32))
    }
}

/// One bit per fine square: 1 is covered. Row-major, each row whole words.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Bits {
    pub cols: u32,
    pub rows: u32,
    stride: usize,
    words: Vec<u64>,
}

impl Bits {
    /// Squares all covered or all clear.
    #[must_use]
    pub fn new(cols: u32, rows: u32, covered: bool) -> Self {
        let stride = (cols as usize).div_ceil(64);
        let mut b = Self {
            cols,
            rows,
            stride,
            words: vec![0; stride * rows as usize],
        };
        if covered {
            for r in 0..rows {
                b.fill(r, 0, cols.saturating_sub(1), true);
            }
        }
        b
    }

    #[must_use]
    pub fn get(&self, c: u32, r: u32) -> bool {
        if c >= self.cols || r >= self.rows {
            return false;
        }
        let i = r as usize * self.stride + c as usize / 64;
        self.words[i] >> (c % 64) & 1 == 1
    }

    /// Squares `c0..=c1` of row `r` set to `on`.
    pub fn fill(&mut self, r: u32, c0: u32, c1: u32, on: bool) {
        if r >= self.rows || c0 > c1 || c0 >= self.cols {
            return;
        }
        let c1 = c1.min(self.cols - 1);
        let row = r as usize * self.stride;
        let (w0, w1) = (c0 as usize / 64, c1 as usize / 64);
        for w in w0..=w1 {
            let lo = if w == w0 { c0 % 64 } else { 0 };
            let hi = if w == w1 { c1 % 64 } else { 63 };
            let mask = (u64::MAX >> (63 - hi)) & (u64::MAX << lo);
            if on {
                self.words[row + w] |= mask;
            } else {
                self.words[row + w] &= !mask;
            }
        }
    }

    /// Whether some square `c0..=c1` of row `r` is covered.
    #[must_use]
    pub fn any_in(&self, r: u32, c0: u32, c1: u32) -> bool {
        if r >= self.rows || c0 > c1 || c0 >= self.cols {
            return false;
        }
        let c1 = c1.min(self.cols - 1);
        let row = r as usize * self.stride;
        let (w0, w1) = (c0 as usize / 64, c1 as usize / 64);
        (w0..=w1).any(|w| {
            let lo = if w == w0 { c0 % 64 } else { 0 };
            let hi = if w == w1 { c1 % 64 } else { 63 };
            let mask = (u64::MAX >> (63 - hi)) & (u64::MAX << lo);
            self.words[row + w] & mask != 0
        })
    }

    /// Whether any square is covered.
    #[must_use]
    pub fn any(&self) -> bool {
        self.words.iter().any(|w| *w != 0)
    }

    /// How many squares are covered.
    #[must_use]
    pub fn count(&self) -> usize {
        self.words.iter().map(|w| w.count_ones() as usize).sum()
    }

    /// The squares as runs, row after row: clear, covered, clear, … (the
    /// first may be 0). Their sum is `cols × rows`.
    #[must_use]
    pub fn runs(&self) -> Vec<u32> {
        let mut out = Vec::new();
        let mut at = false;
        let mut len: u32 = 0;
        for r in 0..self.rows {
            for c in 0..self.cols {
                let v = self.get(c, r);
                if v == at {
                    len += 1;
                } else {
                    out.push(len);
                    at = v;
                    len = 1;
                }
            }
        }
        out.push(len);
        out
    }

    /// Bits made of [`Bits::runs`]; `None` when the runs do not add up.
    #[must_use]
    pub fn from_runs(cols: u32, rows: u32, runs: &[u64]) -> Option<Self> {
        let total = u64::from(cols) * u64::from(rows);
        if runs.iter().try_fold(0_u64, |a, n| a.checked_add(*n))? != total {
            return None;
        }
        let mut b = Self::new(cols, rows, false);
        let mut at: u64 = 0;
        for (i, n) in runs.iter().enumerate() {
            if i % 2 == 1 {
                b.fill_flat(at, at + n, true);
            }
            at += n;
        }
        Some(b)
    }

    /// The squares `from..to` counted row after row, set to `on`.
    fn fill_flat(&mut self, from: u64, to: u64, on: bool) {
        let cols = u64::from(self.cols);
        let mut i = from;
        while i < to {
            let (r, c) = (i / cols, i % cols);
            let end = to.min((r + 1) * cols);
            self.fill(r as u32, c as u32, (end - 1 - r * cols) as u32, on);
            i = end;
        }
    }

    /// The squares packed row after row, eight to a byte, the first in the
    /// lowest bit (no padding between rows).
    #[must_use]
    pub fn packed(&self) -> Vec<u8> {
        let total = self.cols as usize * self.rows as usize;
        let mut out = vec![0_u8; total.div_ceil(8)];
        // A row's words appended whole, a byte's worth at a time (T11a′: the
        // square by square loop was 1.5 ms of a stroke at 1,024 a side).
        let mut at = 0_usize;
        for r in 0..self.rows as usize {
            let mut left = self.cols as usize;
            for w in &self.words[r * self.stride..(r + 1) * self.stride] {
                let n = left.min(64);
                let word = if n < 64 { *w & ((1_u64 << n) - 1) } else { *w };
                let mut k = 0;
                while k < n {
                    let (byte, off) = ((at + k) / 8, (at + k) % 8);
                    let take = (8 - off).min(n - k);
                    out[byte] |= (((word >> k) & ((1_u64 << take) - 1)) as u8) << off;
                    k += take;
                }
                at += n;
                left -= n;
            }
        }
        out
    }

    /// Bits of [`Bits::packed`]; `None` when there are too few bytes.
    #[must_use]
    pub fn from_packed(cols: u32, rows: u32, bytes: &[u8]) -> Option<Self> {
        let total = cols as usize * rows as usize;
        if bytes.len() < total.div_ceil(8) {
            return None;
        }
        let mut b = Self::new(cols, rows, false);
        let mut i = 0;
        for r in 0..rows {
            let mut start: Option<u32> = None;
            for c in 0..cols {
                let on = bytes[i / 8] >> (i % 8) & 1 == 1;
                i += 1;
                match (on, start) {
                    (true, None) => start = Some(c),
                    (false, Some(s)) => {
                        b.fill(r, s, c - 1, true);
                        start = None;
                    }
                    _ => {}
                }
            }
            if let Some(s) = start {
                b.fill(r, s, cols - 1, true);
            }
        }
        Some(b)
    }

    /// `self` with every square of `other` cleared (`self ∧ ¬other`): the
    /// covered squares an explored area does not hold. Of the same size.
    pub fn clear_where(&mut self, other: &Self) {
        if self.words.len() == other.words.len() {
            for (a, b) in self.words.iter_mut().zip(&other.words) {
                *a &= !*b;
            }
        }
    }

    /// `self ∨ other`; the squares `other` sets that `self` did not, as
    /// flat indices (the delta a message carries). Of the same size.
    pub fn or_new(&mut self, other: &Self) -> Vec<u32> {
        let mut out = Vec::new();
        if self.words.len() != other.words.len() {
            return out;
        }
        for (wi, (a, b)) in self.words.iter_mut().zip(&other.words).enumerate() {
            let mut fresh = *b & !*a;
            *a |= *b;
            while fresh != 0 {
                let bit = fresh.trailing_zeros();
                fresh &= fresh - 1;
                let (r, w) = (wi / self.stride, wi % self.stride);
                out.push(r as u32 * self.cols + w as u32 * 64 + bit);
            }
        }
        out
    }
}

impl Bits {
    /// `self ∧ other`, of the same size (ADR 0121 T13: a sight narrowed to
    /// what is lit).
    pub fn and(&mut self, other: &Self) {
        if self.words.len() == other.words.len() {
            for (a, b) in self.words.iter_mut().zip(&other.words) {
                *a &= *b;
            }
        }
    }

    /// The `cols` × `rows` squares of `self` whose first is at row `r0`,
    /// column `c0` (what lies past `self` is clear): a patch's window of a
    /// whole raster's bits (T13).
    #[must_use]
    pub fn window(&self, r0: u32, c0: u32, cols: u32, rows: u32) -> Self {
        let mut out = Self::new(cols, rows, false);
        let tail = cols % 64;
        for r in 0..rows {
            let sr = r0 as usize + r as usize;
            if sr >= self.rows as usize {
                break;
            }
            let src = sr * self.stride;
            for wi in 0..out.stride {
                let sc = c0 as usize + wi * 64;
                let (si, shift) = (sc / 64, sc % 64);
                let lo = if si < self.stride {
                    self.words[src + si] >> shift
                } else {
                    0
                };
                let hi = if shift != 0 && si + 1 < self.stride {
                    self.words[src + si + 1] << (64 - shift)
                } else {
                    0
                };
                let mut w = lo | hi;
                if tail != 0 && wi + 1 == out.stride {
                    w &= (1_u64 << tail) - 1;
                }
                out.words[r as usize * out.stride + wi] = w;
            }
        }
        out
    }
}

impl Bits {
    /// `self ∨ other`, of the same size (ADR 0121 T12: sights put together).
    pub fn or(&mut self, other: &Self) {
        if self.words.len() == other.words.len() {
            for (a, b) in self.words.iter_mut().zip(&other.words) {
                *a |= *b;
            }
        }
    }

    /// Every square flipped (`¬self`): the squares beyond its last column
    /// stay clear.
    pub fn not(&mut self) {
        let tail = self.cols % 64;
        for r in 0..self.rows as usize {
            let row = &mut self.words[r * self.stride..(r + 1) * self.stride];
            for w in row.iter_mut() {
                *w = !*w;
            }
            if tail != 0
                && let Some(last) = row.last_mut()
            {
                *last &= (1_u64 << tail) - 1;
            }
        }
    }

    /// The squares of `patch` set, its first at row `r0`, column `c0` of
    /// `self` (what lies past `self` is left out).
    pub fn or_at(&mut self, r0: u32, c0: u32, patch: &Self) {
        for pr in 0..patch.rows {
            let r = r0 + pr;
            if r >= self.rows {
                break;
            }
            let row = r as usize * self.stride;
            for (wi, w) in patch.words[pr as usize * patch.stride..(pr as usize + 1) * patch.stride]
                .iter()
                .enumerate()
            {
                if *w == 0 {
                    continue;
                }
                let tc = c0 as usize + wi * 64;
                let (ti, shift) = (tc / 64, tc % 64);
                if ti < self.stride {
                    self.words[row + ti] |= *w << shift;
                }
                if shift > 0 && ti + 1 < self.stride {
                    self.words[row + ti + 1] |= *w >> (64 - shift);
                }
            }
            // Nothing past the last column.
            let tail = self.cols % 64;
            if tail != 0 {
                self.words[row + self.stride - 1] &= (1_u64 << tail) - 1;
            }
        }
    }
}

/// Numbers written as LEB128 (seven bits a byte, the high bit saying more
/// follow): the run-length form the server keeps an explored area in, and
/// the delta a message carries (ADR 0121 Status 3).
fn put_varint(out: &mut Vec<u8>, mut n: u64) {
    loop {
        let b = (n & 0x7f) as u8;
        n >>= 7;
        if n == 0 {
            out.push(b);
            return;
        }
        out.push(b | 0x80);
    }
}

fn varints(bytes: &[u8]) -> Option<Vec<u64>> {
    let mut out = Vec::new();
    let (mut n, mut shift) = (0_u64, 0_u32);
    for b in bytes {
        if shift > 56 {
            return None;
        }
        n |= u64::from(b & 0x7f) << shift;
        if b & 0x80 == 0 {
            out.push(n);
            n = 0;
            shift = 0;
        } else {
            shift += 7;
        }
    }
    (shift == 0).then_some(out)
}

impl Bits {
    /// The squares as [`Bits::runs`] in LEB128: what the server's database
    /// keeps of an explored area (`table_explored`), a few bytes for a
    /// room-shaped one.
    #[must_use]
    pub fn rle(&self) -> Vec<u8> {
        let mut out = Vec::new();
        for n in self.runs() {
            put_varint(&mut out, u64::from(n));
        }
        out
    }

    /// Bits of [`Bits::rle`]; `None` when it does not read whole.
    #[must_use]
    pub fn from_rle(cols: u32, rows: u32, bytes: &[u8]) -> Option<Self> {
        Self::from_runs(cols, rows, &varints(bytes)?)
    }
}

/// The squares newly explored (flat indices, ascending, as
/// [`Bits::or_new`] gives them) as a message carries them: each the gap from
/// the one before, in LEB128 — a step of a token is a few bytes.
#[must_use]
pub fn delta_bytes(indices: &[u32]) -> Vec<u8> {
    let mut out = Vec::new();
    let mut at = 0_u64;
    for (k, i) in indices.iter().enumerate() {
        let i = u64::from(*i);
        put_varint(&mut out, if k == 0 { i } else { i - at - 1 });
        at = i;
    }
    out
}

/// The indices of [`delta_bytes`]; `None` when it does not read whole.
#[must_use]
pub fn delta_of(bytes: &[u8]) -> Option<Vec<u32>> {
    let mut out = Vec::new();
    let mut at: Option<u64> = None;
    for g in varints(bytes)? {
        let i = match at {
            None => g,
            Some(a) => a.checked_add(g)?.checked_add(1)?,
        };
        out.push(u32::try_from(i).ok()?);
        at = Some(i);
    }
    Some(out)
}

/// A stroke's sense.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    Cover,
    Reveal,
}

/// One stroke of a painted fog, every place relative to the scene's corner:
/// the whole scene ("cover all", "reveal all"), a rectangle, a polygon, a
/// brush's line of a radius.
#[derive(Debug, Clone, PartialEq)]
pub enum Stroke {
    All(Mode),
    Rect(Mode, Rect),
    Poly(Mode, Vec<[f64; 2]>),
    Brush(Mode, f64, Vec<[f64; 2]>),
}

fn num(v: &Value) -> Option<f64> {
    v.as_f64().filter(|x| x.is_finite())
}

fn points(v: &Value) -> Option<Vec<[f64; 2]>> {
    let list = v.as_array()?;
    if list.len() % 2 != 0 || list.is_empty() {
        return None;
    }
    list.chunks(2)
        .map(|p| Some([num(&p[0])?, num(&p[1])?]))
        .collect()
}

/// A stroke as an item writes it (`["rect", sense, x, y, w, h]`,
/// `["poly", sense, [x1, y1, …]]`, `["brush", sense, r, [x1, y1, …]]`,
/// `["all", sense]`), and how many numbers it holds (`all` counts one); `None`
/// when this build cannot read it. A sense it does not know covers.
#[must_use]
pub fn stroke_of(op: &Value) -> Option<(Stroke, usize)> {
    let a = op.as_array()?;
    let mode = match a.get(1)?.as_str()? {
        "reveal" => Mode::Reveal,
        // "cover", and a sense this build does not know.
        _ => Mode::Cover,
    };
    Some(match a.first()?.as_str()? {
        "all" if a.len() == 2 => (Stroke::All(mode), 1),
        "rect" if a.len() == 6 => {
            let (x, y, w, h) = (num(&a[2])?, num(&a[3])?, num(&a[4])?, num(&a[5])?);
            (
                Stroke::Rect(
                    mode,
                    [x.min(x + w), y.min(y + h), x.max(x + w), y.max(y + h)],
                ),
                4,
            )
        }
        "poly" if a.len() == 3 => {
            let p = points(&a[2])?;
            let n = p.len() * 2;
            (Stroke::Poly(mode, p), n)
        }
        "brush" if a.len() == 4 => {
            let r = num(&a[2]).filter(|r| *r > 0.0)?;
            let p = points(&a[3])?;
            let n = p.len() * 2 + 1;
            (Stroke::Brush(mode, r, p), n)
        }
        _ => return None,
    })
}

/// The `x` range a segment `a → b` takes inside the band of `y` between
/// `y0` and `y1` (both ends included), `None` when it does not reach it.
fn x_in_band(a: [f64; 2], b: [f64; 2], y0: f64, y1: f64) -> Option<(f64, f64)> {
    let (lo, hi) = (a[1].min(b[1]), a[1].max(b[1]));
    if hi < y0 || lo > y1 {
        return None;
    }
    if (b[1] - a[1]).abs() < 1e-12 {
        return Some((a[0].min(b[0]), a[0].max(b[0])));
    }
    let at = |y: f64| a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]);
    let (ya, yb) = (lo.max(y0), hi.min(y1));
    let (xa, xb) = (at(ya), at(yb));
    Some((xa.min(xb), xa.max(xb)))
}

/// What a shape is to the raster's squares, one row at a time.
struct Painter<'a> {
    ra: &'a Raster,
    /// Each row's touched squares, as a list of spans.
    touched: Vec<Vec<(u32, u32)>>,
}

impl<'a> Painter<'a> {
    fn new(ra: &'a Raster) -> Self {
        Self {
            ra,
            touched: vec![Vec::new(); ra.rows as usize],
        }
    }

    /// The rows a `y` range relative to the corner meets with some length.
    fn rows(&self, y0: f64, y1: f64) -> Option<(u32, u32)> {
        self.ra.span(y0, y1, self.ra.rows, true)
    }

    fn band(&self, r: u32) -> (f64, f64) {
        let s = self.ra.step;
        (f64::from(r) * s, f64::from(r + 1) * s)
    }

    /// The squares a segment (relative), thickened by `half`, meets.
    fn segment(&mut self, a: [f64; 2], b: [f64; 2], half: f64) {
        let Some((r0, r1)) = self.rows(a[1].min(b[1]) - half, a[1].max(b[1]) + half) else {
            return;
        };
        for r in r0..=r1 {
            let (y0, y1) = self.band(r);
            let Some((xa, xb)) = x_in_band(a, b, y0 - half, y1 + half) else {
                continue;
            };
            if let Some(s) = self.ra.span(xa - half, xb + half, self.ra.cols, true) {
                self.touched[r as usize].push(s);
            }
        }
    }
}

fn dist2(p: [f64; 2], a: [f64; 2], b: [f64; 2]) -> f64 {
    let d = [b[0] - a[0], b[1] - a[1]];
    let len2 = d[0] * d[0] + d[1] * d[1];
    let t = if len2 == 0.0 {
        0.0
    } else {
        (((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / len2).clamp(0.0, 1.0)
    };
    let q = [a[0] + d[0] * t - p[0], a[1] + d[1] * t - p[1]];
    q[0] * q[0] + q[1] * q[1]
}

/// The squares a polygon (relative) covers with some area (`touch`) or
/// holds whole: its edges' squares, and those whose centre is inside.
fn poly_squares(ra: &Raster, poly: &[[f64; 2]], touch: bool, out: &mut dyn FnMut(u32, u32, u32)) {
    if poly.len() < 3 {
        if touch {
            // A polygon of two points is a line: its squares.
            let mut p = Painter::new(ra);
            if let [a, b] = poly {
                p.segment(*a, *b, 0.0);
            }
            emit(&p, out);
        }
        return;
    }
    let mut edges = Painter::new(ra);
    for i in 0..poly.len() {
        edges.segment(poly[i], poly[(i + 1) % poly.len()], 0.0);
    }
    let (ymin, ymax) = poly
        .iter()
        .fold((f64::MAX, f64::MIN), |(a, b), p| (a.min(p[1]), b.max(p[1])));
    let Some((r0, r1)) = edges.rows(ymin, ymax) else {
        return;
    };
    let s = ra.step;
    for r in r0..=r1 {
        let yc = (f64::from(r) + 0.5) * s;
        // The crossings of the row's centre line, in order.
        let mut xs: Vec<f64> = Vec::new();
        for i in 0..poly.len() {
            let (a, b) = (poly[i], poly[(i + 1) % poly.len()]);
            if (a[1] > yc) != (b[1] > yc) {
                xs.push(a[0] + (yc - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
            }
        }
        xs.sort_by(f64::total_cmp);
        let edge = &edges.touched[r as usize];
        let on_edge = |c: u32| edge.iter().any(|(a, b)| *a <= c && c <= *b);
        for pair in xs.chunks(2) {
            let [a, b] = pair else { continue };
            // The squares whose centre lies between the two crossings.
            let c0 = ((a / s) - 0.5).ceil().max(0.0);
            let c1 = ((b / s) - 0.5).floor().min(f64::from(ra.cols) - 1.0);
            if c1 < c0 {
                continue;
            }
            let (c0, c1) = (c0 as u32, c1 as u32);
            if touch {
                out(r, c0, c1);
            } else {
                // Whole only where no edge crosses.
                let mut start: Option<u32> = None;
                for c in c0..=c1 {
                    match (on_edge(c), start) {
                        (false, None) => start = Some(c),
                        (true, Some(st)) => {
                            out(r, st, c - 1);
                            start = None;
                        }
                        _ => {}
                    }
                }
                if let Some(st) = start {
                    out(r, st, c1);
                }
            }
        }
    }
    if touch {
        emit(&edges, out);
    }
}

fn emit(p: &Painter<'_>, out: &mut dyn FnMut(u32, u32, u32)) {
    for (r, spans) in p.touched.iter().enumerate() {
        for (a, b) in spans {
            out(r as u32, *a, *b);
        }
    }
}

/// The squares a brush's stroke (relative points, radius `r`) covers with
/// some area (`touch`) or holds whole (each square whole inside one of its
/// round-ended segments: its four corners near enough).
fn brush_squares(
    ra: &Raster,
    pts: &[[f64; 2]],
    r: f64,
    touch: bool,
    out: &mut dyn FnMut(u32, u32, u32),
) {
    let segs: Vec<([f64; 2], [f64; 2])> = if pts.len() == 1 {
        vec![(pts[0], pts[0])]
    } else {
        pts.windows(2).map(|w| (w[0], w[1])).collect()
    };
    if touch {
        let mut p = Painter::new(ra);
        for (a, b) in &segs {
            p.segment(*a, *b, r);
        }
        emit(&p, out);
        return;
    }
    let s = ra.step;
    let r2 = r * r;
    for (a, b) in &segs {
        let (Some((r0, r1)), Some((c0, c1))) = (
            ra.span(a[1].min(b[1]) - r, a[1].max(b[1]) + r, ra.rows, false),
            ra.span(a[0].min(b[0]) - r, a[0].max(b[0]) + r, ra.cols, false),
        ) else {
            continue;
        };
        for row in r0..=r1 {
            let (y0, y1) = (f64::from(row) * s, f64::from(row + 1) * s);
            let mut start: Option<u32> = None;
            for c in c0..=c1 {
                let (x0, x1) = (f64::from(c) * s, f64::from(c + 1) * s);
                let whole = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]
                    .iter()
                    .all(|p| dist2(*p, *a, *b) <= r2);
                match (whole, start) {
                    (true, None) => start = Some(c),
                    (false, Some(st)) => {
                        out(row, st, c - 1);
                        start = None;
                    }
                    _ => {}
                }
            }
            if let Some(st) = start {
                out(row, st, c1);
            }
        }
    }
}

/// One stroke laid on the squares: a cover covers what it touches, a
/// reveal clears what it holds whole; "all" sets every square.
pub fn lay(bits: &mut Bits, ra: &Raster, stroke: &Stroke) {
    let mode = match stroke {
        Stroke::All(m) | Stroke::Rect(m, _) | Stroke::Poly(m, _) | Stroke::Brush(m, _, _) => *m,
    };
    let touch = mode == Mode::Cover;
    if let Stroke::All(_) = stroke {
        *bits = Bits::new(ra.cols, ra.rows, touch);
        return;
    }
    let mut put = |r: u32, c0: u32, c1: u32| bits.fill(r, c0, c1, touch);
    match stroke {
        Stroke::All(_) => {}
        Stroke::Rect(_, b) => {
            if let (Some((c0, c1)), Some((r0, r1))) = (
                ra.span(b[0], b[2], ra.cols, touch),
                ra.span(b[1], b[3], ra.rows, touch),
            ) {
                for r in r0..=r1 {
                    put(r, c0, c1);
                }
            }
        }
        Stroke::Poly(_, p) => poly_squares(ra, p, touch, &mut put),
        Stroke::Brush(_, rad, p) => brush_squares(ra, p, *rad, touch, &mut put),
    }
}

/// The squares a scene starts from, before its fog items (ADR 0121 T11a′):
/// clear with no `verso.scene.fog`; the squares of a fog as a player is
/// served it ([`served`]: the projection of a projection is itself); and
/// covered whole for any other `fog` there — the painted fog T11a kept in
/// the scene's node, which this build no longer reads (fails closed).
#[must_use]
pub fn start_of(fog: Option<&Value>, ra: &Raster) -> Bits {
    let Some(fog) = fog else {
        return Bits::new(ra.cols, ra.rows, false);
    };
    let mask = fog
        .as_object()
        .filter(|o| o.get("v").and_then(Value::as_u64) == Some(1) && o.contains_key("bits"))
        .and_then(served_mask);
    let Some((step, cols, runs)) = mask else {
        return Bits::new(ra.cols, ra.rows, true);
    };
    let mut bits = Bits::new(ra.cols, ra.rows, false);
    // The mask's squares as rectangles: they may be of another size than
    // the scene's now (the group was resized since).
    let mut at: u64 = 0;
    let c = u64::from(cols);
    for (i, n) in runs.iter().enumerate() {
        let mode = if i % 2 == 1 {
            Mode::Cover
        } else {
            Mode::Reveal
        };
        let mut k = at;
        while k < at + n {
            let (r, c0) = (k / c, k % c);
            let end = (at + n).min((r + 1) * c);
            let x0 = c0 as f64 * step;
            let x1 = (end - r * c) as f64 * step;
            let y0 = r as f64 * step;
            lay(&mut bits, ra, &Stroke::Rect(mode, [x0, y0, x1, y0 + step]));
            k = end;
        }
        at += n;
    }
    bits
}

/// The covered squares of a scene of box `rect` that starts from `fog` (its
/// node's `verso.scene.fog`, [`start_of`]) and is painted with `strokes` in
/// their order.
#[must_use]
pub fn paint(fog: Option<&Value>, strokes: &[&Stroke], rect: &Rect) -> Option<(Raster, Bits)> {
    let ra = Raster::of(rect)?;
    let mut bits = start_of(fog, &ra);
    for s in strokes {
        lay(&mut bits, &ra, s);
    }
    Some((ra, bits))
}

/// What a scene's fog is served to a player as (item 1, before the scene has
/// vision): the squares and which are covered, never the strokes — the
/// bits ([`Bits::packed`]) deflated (zlib) in base64, the lightest form
/// measured (`tests/board_fog.rs`).
#[must_use]
pub fn served(ra: &Raster, bits: &Bits) -> Value {
    json!({ "v": 1, "step": ra.step, "cols": ra.cols, "rows": ra.rows, "bits": bits_text(bits) })
}

/// Squares as a served fog carries them ([`served`]'s `bits`): packed
/// ([`Bits::packed`]), deflated (zlib) in base64.
#[must_use]
pub fn bits_text(bits: &Bits) -> String {
    use base64::Engine;
    let z = miniz_oxide::deflate::compress_to_vec_zlib(&bits.packed(), 6);
    base64::engine::general_purpose::STANDARD.encode(z)
}

/// The squares of a fog as a player is served it ([`served`]), as a
/// mask's step, columns and runs; `None` when it does not read whole.
fn served_mask(o: &serde_json::Map<String, Value>) -> Option<(f64, u32, Vec<u64>)> {
    use base64::Engine;
    let step = o.get("step").and_then(num).filter(|s| *s > 0.0)?;
    let cols = u32::try_from(o.get("cols")?.as_u64()?).ok()?;
    let rows = u32::try_from(o.get("rows")?.as_u64()?).ok()?;
    if cols == 0 || rows == 0 || cols > MOST_SIDE || rows > MOST_SIDE {
        return None;
    }
    let z = base64::engine::general_purpose::STANDARD
        .decode(o.get("bits")?.as_str()?)
        .ok()?;
    // Never more than the squares' bytes (a deflated bomb stops there).
    let want = (cols as usize * rows as usize).div_ceil(8);
    let bytes = miniz_oxide::inflate::decompress_to_vec_zlib_with_limit(&z, want).ok()?;
    let bits = Bits::from_packed(cols, rows, &bytes)?;
    Some((step, cols, bits.runs().into_iter().map(u64::from).collect()))
}

/// A scene's fog painted: its raster, its squares, and the fog a player is
/// served of it ([`served`], made once with them).
#[derive(Debug, Clone)]
pub struct Made {
    pub raster: Raster,
    pub bits: Bits,
    pub served: Value,
}

/// A scene with a painted fog, as the projection tests elements against it.
#[derive(Debug, Clone)]
pub struct SceneFog {
    pub id: String,
    pub rect: Rect,
    /// The scene's corner (its node's `x`, `y`): what a teleport point's
    /// `at` is relative to (`board_teleport::points_of`).
    pub corner: [f64; 2],
    /// The map node the scene names (`verso.scene.map`).
    pub map: Option<String>,
    /// A drawn scene (`scene_drawing::is_drawn`): its drawing is its map,
    /// served to a player only as tiles.
    pub drawn: bool,
    /// The squares covered for the viewer: the painted fog; in a scene with
    /// vision (T12) only where it is neither in sight nor explored.
    pub made: Arc<Made>,
    /// A scene with vision (ADR 0121 T12): its painted fog and the viewer's
    /// sight laid on it (`board_vision::seen`).
    pub seen: Option<Arc<crate::board_vision::Seen>>,
}

impl SceneFog {
    /// Whether some square is covered.
    #[must_use]
    pub fn covers(&self) -> bool {
        self.made.bits.any()
    }

    /// Whether a shown teleport point at `at` (relative to the scene's
    /// corner) is served to this viewer (ADR 0121 item 21; the gate of
    /// 2026-11-18, B2): in a scene with vision only while its square is in
    /// sight or explored; in one without, while its square is not covered.
    /// A point off the scene's squares is not (fails closed).
    #[must_use]
    pub fn shows_point(&self, at: [f64; 2]) -> bool {
        let p = [self.corner[0] + at[0], self.corner[1] + at[1]];
        let Some((c, r)) = crate::board_vision::square_at(&self.made.raster, p) else {
            return false;
        };
        match &self.seen {
            Some(seen) => seen.shown.get(c, r),
            None => !self.made.bits.get(c, r),
        }
    }

    /// A scene node's `verso.scene.teleports` (already cut to the shown
    /// points) kept to those [`Self::shows_point`] serves.
    pub fn keep_points(&self, scene: &mut serde_json::Map<String, Value>) {
        if let Some(Value::Array(points)) = scene.get_mut("teleports") {
            points.retain(|p| self.point_kept(p));
        }
    }

    /// Whether one served point (its `at` read as two numbers) is kept.
    #[must_use]
    pub fn point_kept(&self, p: &Value) -> bool {
        let at = p.get("at").and_then(Value::as_array);
        match at.map(|a| a.iter().filter_map(Value::as_f64).collect::<Vec<_>>()) {
            Some(n) if n.len() == 2 && n.iter().all(|x| x.is_finite()) => {
                self.shows_point([n[0], n[1]])
            }
            _ => false,
        }
    }
}

fn f(v: &Value, k: &str) -> Option<f64> {
    v.get(k).and_then(num)
}

/// An element's or a canvas node's place: its own `x`, `y`, size; for an
/// element made of a file's node (no place of its own), the node's.
#[must_use]
pub fn place_of(v: &Value) -> Option<[f64; 4]> {
    let at = |o: &Value| -> Option<[f64; 4]> {
        Some([
            f(o, "x")?,
            f(o, "y")?,
            f(o, "width").unwrap_or(0.0),
            f(o, "height").unwrap_or(0.0),
        ])
    };
    at(v).or_else(|| v.pointer("/customData/canvas").and_then(at))
}

#[must_use]
pub fn rect_of(p: [f64; 4]) -> Rect {
    [
        p[0].min(p[0] + p[2]),
        p[1].min(p[1] + p[3]),
        p[0].max(p[0] + p[2]),
        p[1].max(p[1] + p[3]),
    ]
}

/// An element's shape on the board, for the test against the fog.
#[derive(Debug, Clone)]
pub enum Shape {
    /// A convex outline: a box, turned or not.
    Outline(Vec<[f64; 2]>),
    /// A line through points, thickened by `half` on each side.
    Line(Vec<[f64; 2]>, f64),
}

impl Shape {
    /// The middle of its bounds.
    #[must_use]
    pub fn centre(&self) -> [f64; 2] {
        let b = self.bounds();
        [(b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0]
    }

    /// Its bounds on the board, its thickness included.
    #[must_use]
    pub fn bounds(&self) -> Rect {
        let (pts, h) = match self {
            Self::Outline(p) => (p, 0.0),
            Self::Line(p, h) => (p, *h),
        };
        let mut b = [f64::MAX, f64::MAX, f64::MIN, f64::MIN];
        for p in pts {
            b = [
                b[0].min(p[0]),
                b[1].min(p[1]),
                b[2].max(p[0]),
                b[3].max(p[1]),
            ];
        }
        [b[0] - h, b[1] - h, b[2] + h, b[3] + h]
    }
}

/// The shape of an element of a room (or of a file's node): a line, an
/// arrow or a pen's stroke by its points (thickened by its stroke and an
/// arrow's head); anything else by its box, turned by its angle. `None`
/// when it has no place.
#[must_use]
pub fn shape_of(v: &Value) -> Option<Shape> {
    let p = place_of(v)?;
    let angle = f(v, "angle").unwrap_or(0.0);
    let (cx, cy) = (p[0] + p[2] / 2.0, p[1] + p[3] / 2.0);
    let (sin, cos) = angle.sin_cos();
    let turn = |x: f64, y: f64| -> [f64; 2] {
        if angle == 0.0 {
            return [x, y];
        }
        let (dx, dy) = (x - cx, y - cy);
        [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos]
    };
    let kind = v.get("type").and_then(Value::as_str).unwrap_or("");
    let pts = v.get("points").and_then(Value::as_array);
    if matches!(kind, "line" | "arrow" | "freedraw")
        && let Some(list) = pts.filter(|l| !l.is_empty())
    {
        let mut out = Vec::with_capacity(list.len());
        for q in list {
            let (Some(x), Some(y)) = (q.get(0).and_then(num), q.get(1).and_then(num)) else {
                return Some(Shape::Outline(box_outline(p, &turn)));
            };
            out.push(turn(p[0] + x, p[1] + y));
        }
        let stroke = f(v, "strokeWidth").unwrap_or(1.0).abs();
        // An arrow's head reaches past its line by about its length.
        let head = if kind == "arrow" {
            30.0 + stroke * 2.0
        } else {
            0.0
        };
        return Some(Shape::Line(out, stroke / 2.0 + 1.0 + head));
    }
    Some(Shape::Outline(box_outline(p, &turn)))
}

fn box_outline(p: [f64; 4], turn: &dyn Fn(f64, f64) -> [f64; 2]) -> Vec<[f64; 2]> {
    let r = rect_of(p);
    vec![
        turn(r[0], r[1]),
        turn(r[2], r[1]),
        turn(r[2], r[3]),
        turn(r[0], r[3]),
    ]
}

/// Whether `shape` (on the board) touches a covered square of `fog`.
#[must_use]
pub fn touches(fog: &SceneFog, shape: &Shape) -> bool {
    touches_bits(&fog.made.raster, &fog.made.bits, &fog.rect, shape)
}

/// Whether `shape` touches a set square of `bits`, the squares of the
/// raster `ra` of a scene of box `rect`.
#[must_use]
pub fn touches_bits(ra: &Raster, bits: &Bits, rect: &Rect, shape: &Shape) -> bool {
    let b = shape.bounds();
    if b[2] < rect[0] || b[0] > rect[2] || b[3] < rect[1] || b[1] > rect[3] {
        return false;
    }
    let rel = |p: &[f64; 2]| [p[0] - ra.x, p[1] - ra.y];
    let mut hit = false;
    let mut test = |r: u32, c0: u32, c1: u32| {
        if !hit && bits.any_in(r, c0, c1) {
            hit = true;
        }
    };
    match shape {
        Shape::Outline(pts) => {
            let rel: Vec<[f64; 2]> = pts.iter().map(rel).collect();
            if rel.len() == 4
                && (rel[0][1] - rel[1][1]).abs() < 1e-9
                && (rel[0][0] - rel[3][0]).abs() < 1e-9
            {
                // An unturned box: whole rows at once (a line or a point
                // of a box with no size still touches its square).
                let w = rel[1][0] - rel[0][0];
                let h = rel[3][1] - rel[0][1];
                let grow = |a: f64, b: f64| {
                    if b - a <= 0.0 {
                        (a - 1e-6, b + 1e-6)
                    } else {
                        (a, b)
                    }
                };
                let (x0, x1) = grow(rel[0][0], rel[0][0] + w);
                let (y0, y1) = grow(rel[0][1], rel[0][1] + h);
                if let (Some((c0, c1)), Some((r0, r1))) = (
                    ra.span(x0, x1, ra.cols, true),
                    ra.span(y0, y1, ra.rows, true),
                ) {
                    for r in r0..=r1 {
                        test(r, c0, c1);
                    }
                }
            } else {
                poly_squares(ra, &rel, true, &mut test);
            }
        }
        Shape::Line(pts, half) => {
            let rel: Vec<[f64; 2]> = pts.iter().map(rel).collect();
            let mut p = Painter::new(ra);
            if rel.len() == 1 {
                p.segment(rel[0], rel[0], half.max(1e-6));
            }
            for w in rel.windows(2) {
                p.segment(w[0], w[1], *half);
            }
            emit(&p, &mut test);
        }
    }
    hit
}

/// The scenes of a board with a painted fog that covers something, as the
/// projection reads them (made by [`Fogs::of`], `board_fog_items.rs`).
#[derive(Debug, Clone, Default)]
pub struct Fogs {
    pub scenes: Vec<SceneFog>,
    /// The map nodes of scenes that name a players' picture (Watabou's two
    /// pictures, item 9, T11b): never served to a player, fog or none —
    /// she is served the players' picture's tiles instead.
    pub withheld: Vec<String>,
    /// The picture files of those map nodes: a card naming one is withheld
    /// too, whatever its id (a copy of the scene made outside the window).
    /// And every scene's video map with its poster, fog or none (below).
    pub withheld_files: Vec<String>,
    /// The map nodes of scenes whose map is a video (ADR 0121 item 9, "As
    /// built (a video map)", the real-app test of 2026-11-21, B1): never
    /// served to a player, fog or none — her window is told the scene's
    /// map by `table_fog_map` (the poster's tiles while the scene hides
    /// anything, else the video through the scene's own address), so the
    /// video's path never reaches her.
    pub videos: Vec<String>,
    /// The map nodes of scenes whose map card is cropped (`verso.crop`,
    /// readable or not; the maintainer's decision of 2026-12-06, "a map
    /// card's crop hides"): never served to a player, fog or none — what
    /// the game master cropped away must never reach her device; she is
    /// served the crop's part as tiles (`table_fog_map`), and the card no
    /// longer releases its picture (`campaign_serve::opened` reads the
    /// board as she is served it).
    pub cropped: Vec<String>,
    /// The picture files of those map nodes: another card naming one is
    /// withheld too while it carries a crop of its own (a copy of the scene
    /// made outside the window names the original's map, its own card a new
    /// id). An uncropped card of the same picture is the game master's
    /// showing it whole: served as any card.
    pub cropped_files: Vec<String>,
}

impl Fogs {
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.scenes.is_empty()
            && self.withheld.is_empty()
            && self.withheld_files.is_empty()
            && self.videos.is_empty()
            && self.cropped.is_empty()
    }

    /// Whether another person's cursor at the board point `p` is told this
    /// viewer (the maintainer's decision of 2026-11-20, F2: the game
    /// master's cursor, streamed to the players, followed his hand through
    /// hidden rooms): outside every fogged scene, yes; in one with vision,
    /// only on a square in her sight now (explored keeps the map, never
    /// what moves there); in one without, only on a square not covered. A
    /// point in a scene but off its squares is not (fails closed). A ping
    /// is not a cursor: it is told by its scene (`presence::for_player`).
    #[must_use]
    pub fn shows_cursor(&self, p: [f64; 2]) -> bool {
        self.scenes.iter().all(|s| {
            let r = &s.rect;
            if !(p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3]) {
                return true;
            }
            let Some((c, row)) = crate::board_vision::square_at(&s.made.raster, p) else {
                return false;
            };
            match &s.seen {
                Some(seen) => seen.insight.get(c, row),
                None => !s.made.bits.get(c, row),
            }
        })
    }

    /// Whether the element `v` (id `id`) is not served a player for the fog
    /// (Q13): it touches a covered square of a scene it lies in, by its
    /// shape; or it is the map picture of a scene with fog, or of a scene
    /// naming a players' picture (item 9: served only as tiles, T11b); or,
    /// having no place, it is no edge (an
    /// edge goes with its ends). A scene's own node is never; nor is a
    /// token of the player's own (`own`: they move it, I3). A fog item is
    /// Gone before this is asked (`canvas_secret::drawn_is_secret`).
    #[must_use]
    pub fn hides(&self, id: &str, v: &Value, own: bool) -> bool {
        self.hides_but(id, v, own, &|_| false)
    }

    /// [`Fogs::hides`], the fog of the scenes `but` says left out: a card
    /// she set down over a hidden scene lies in none she knows
    /// (`canvas_over`).
    #[must_use]
    pub fn hides_but(&self, id: &str, v: &Value, own: bool, but: &dyn Fn(&str) -> bool) -> bool {
        if own {
            return false;
        }
        if self
            .withheld
            .iter()
            .chain(&self.videos)
            .chain(&self.cropped)
            .any(|m| m == id)
        {
            return true;
        }
        if !self.cropped_files.is_empty()
            && crate::scene_anchor::has_crop(v)
            && items::file_of(v).is_some_and(|f| self.cropped_files.iter().any(|w| w == f))
        {
            return true;
        }
        if !self.withheld_files.is_empty()
            && items::file_of(v).is_some_and(|f| self.withheld_files.iter().any(|w| w == f))
        {
            return true;
        }
        if self.scenes.is_empty() {
            return false;
        }
        if self.scenes.iter().any(|s| s.map.as_deref() == Some(id)) {
            return true;
        }
        let node = v.pointer("/customData/canvas");
        let edge = node.is_some_and(|n| n.get("fromNode").is_some() || n.get("toNode").is_some());
        let shape = shape_of(v);
        // A drawn scene (marked, no map picture: its drawing is its map, the
        // maintainer's decision of 2026-11-19): every element of its drawing
        // is withheld, lit or not — she is served it as masked tiles.
        if self.scenes.iter().any(|s| {
            s.drawn
                && !but(&s.id)
                && s.id != id
                && crate::scene_drawing::withheld_shaped(v, shape.as_ref(), &s.rect)
        }) {
            return true;
        }
        let Some(shape) = shape else {
            return !edge;
        };
        let token = crate::canvas_token::is_token_value(node.unwrap_or(v));
        let annotation = crate::board_vision::is_annotation(v);
        let others = self.scenes.iter().filter(|s| s.id != id && !but(&s.id));
        others.into_iter().any(|s| {
            let Some(seen) = &s.seen else {
                return touches(s, &shape);
            };
            // A scene with vision (ADR 0121 T12, Status 11).
            let ra = &s.made.raster;
            let r = &s.rect;
            let c = shape.centre();
            let home = c[0] >= r[0] && c[0] <= r[2] && c[1] >= r[1] && c[1] <= r[3];
            if token && home {
                // A token: its centre's square in sight now, painted or not
                // (decided 2026-11-18); explored keeps the map, never a token.
                return !crate::board_vision::square_at(ra, c)
                    .is_some_and(|(col, row)| seen.insight.get(col, row));
            }
            if annotation {
                // A players' annotation: wholly in what she is shown.
                return touches(s, &shape);
            }
            // The game master's: wholly in sight now, painted or not.
            touches_bits(ra, &seen.strict, r, &shape)
        })
    }
}

#[path = "board_fog_items.rs"]
mod items;
pub use items::*;

#[cfg(test)]
#[path = "board_fog_tests.rs"]
mod tests;
