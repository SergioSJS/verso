// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The map picture under fog (ADR 0121 item 9, step T11b). Pure: bytes and
//! numbers in, answers out; no IO.
//!
//! While a scene has fog (or a players' picture, Watabou's two pictures), a
//! player is served its map **only as tiles**: a pyramid of 256-pixel tiles
//! the game master's device cut once and uploaded (Q6 (b), (b2); Status 1).
//! The server never decodes the picture; it decodes **one small tile at a
//! time**, only a tile the fog covers in part:
//!
//! - a tile no covered square reaches is served as it was uploaded, never
//!   decoded ([`Cover::Clear`]);
//! - a tile every pixel of which is covered is not served
//!   ([`Cover::Covered`]);
//! - a tile in between is decoded, its covered pixels made transparent, and
//!   encoded again as **lossless WebP** ([`masked`]; the pure-Rust
//!   `image-webp`, Status 1).
//!
//! **The edge** (item 9, decided 2026-11-17): masking follows the fine
//! raster of `board_fog`, never the grid. A pixel is served only when every
//! fine square its footprint touches is wholly uncovered (fails closed: a
//! square past the scene's raster counts covered); at the coarse levels a
//! pixel's footprint is larger and so rounds toward covered, as item 9
//! says. The window draws the exact outline over what it is served.
//!
//! The tiles' header is read before anything is decoded: a tile is at most
//! [`TILE_BYTES_MOST`] bytes and exactly the pixel size its place in the
//! pyramid gives ([`tile_size`]), so a decoded tile is at most 256 KiB.

use std::io::Cursor;

use sha2::{Digest, Sha256};

use crate::board_fog::{Bits, Raster};
pub use crate::maptiles::TILE;

/// The longest side of a picture whose tiles are uploaded (item 15, Q19,
/// raised from 8,192 on 2026-12-06): the game master's computer decodes the
/// picture whole once to cut it, and 16,384 × 16,384 (268 megapixels) is the
/// most a computer's web view holds as one picture on a canvas (Chromium,
/// Edge, Safari).
/// The server never decodes the picture: what it holds per upload is one
/// message of tiles, whatever the picture's size.
pub const SIDE_MOST: u32 = 16_384;
/// The most bytes one uploaded tile may have: a 256 × 256 RGBA tile is
/// 256 KiB raw; a compressed one larger than raw is refused.
pub const TILE_BYTES_MOST: usize = 320 * 1024;
/// The most bytes the tiles of a picture may hold together on the server,
/// per 8,192 × 8,192 pixels of it (or part of that): 96 MB, so a picture of
/// at most 8,192 a side holds 96 MB as before, one of 16,384 a side 384 MB
/// ([`map_bytes_most`]).
pub const MAP_BYTES_MOST: u64 = 96 * 1024 * 1024;
/// The pixels [`MAP_BYTES_MOST`] is given for.
const MAP_BYTES_PIXELS: u64 = 8192 * 8192;

/// Whether a picture of `width` × `height` pixels may have its tiles
/// uploaded: some size, at most [`SIDE_MOST`] on its longest side.
#[must_use]
pub fn size_ok(width: u32, height: u32) -> bool {
    width > 0 && height > 0 && width.max(height) <= SIDE_MOST
}

/// The most bytes the tiles of a picture of `width` × `height` pixels may
/// hold together on the server: [`MAP_BYTES_MOST`] per 8,192 × 8,192 pixels
/// of it, rounded up.
#[must_use]
pub fn map_bytes_most(width: u32, height: u32) -> u64 {
    let pixels = u64::from(width.max(1)) * u64::from(height.max(1));
    MAP_BYTES_MOST * pixels.div_ceil(MAP_BYTES_PIXELS)
}

/// What a tile's bytes are.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Png,
    Webp,
}

/// A tile's format and pixel size, read from its header alone; `None` for
/// anything else (an animated WebP, too many bytes, not a picture).
#[must_use]
pub fn header(bytes: &[u8]) -> Option<(Format, u32, u32)> {
    if bytes.len() > TILE_BYTES_MOST {
        return None;
    }
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        let reader = png::Decoder::new(Cursor::new(bytes)).read_info().ok()?;
        let info = reader.info();
        return Some((Format::Png, info.width, info.height));
    }
    if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        let d = image_webp::WebPDecoder::new(Cursor::new(bytes)).ok()?;
        if d.is_animated() {
            return None;
        }
        let (w, h) = d.dimensions();
        return Some((Format::Webp, w, h));
    }
    None
}

/// The size of level `level` of a picture's pyramid: each level half the
/// one below, rounded up (as `maptiles` cuts it).
#[must_use]
pub fn level_size(width: u32, height: u32, level: u32) -> (u32, u32) {
    let (mut w, mut h) = (width.max(1), height.max(1));
    for _ in 0..level {
        w = w.div_ceil(2);
        h = h.div_ceil(2);
    }
    (w, h)
}

/// The pixel size of the tile `(level, x, y)`; `None` outside the pyramid.
#[must_use]
pub fn tile_size(width: u32, height: u32, (level, x, y): (u32, u32, u32)) -> Option<(u32, u32)> {
    let (levels, _) = crate::maptiles::pyramid(width, height);
    if level >= levels {
        return None;
    }
    let (w, h) = level_size(width, height, level);
    let (x0, y0) = (x.checked_mul(TILE)?, y.checked_mul(TILE)?);
    if x0 >= w || y0 >= h {
        return None;
    }
    Some(((w - x0).min(TILE), (h - y0).min(TILE)))
}

/// A picture placed on the board: fitted in its map node and centred, as
/// the window draws it (`object-fit: contain`, `maps.ts` `fitted`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Placed {
    /// The picture's corner on the board.
    pub x: f64,
    pub y: f64,
    /// Board units per pixel of the picture.
    pub k: f64,
    pub width: u32,
    pub height: u32,
}

impl Placed {
    /// The picture of `width` × `height` pixels fitted in the node's box
    /// `[x, y, w, h]`; `None` for a box or a picture with no area.
    #[must_use]
    pub fn fitted(node: [f64; 4], width: u32, height: u32) -> Option<Self> {
        let [x, y, w, h] = node;
        let (pw, ph) = (f64::from(width), f64::from(height));
        if !(x.is_finite() && y.is_finite() && w.is_finite() && h.is_finite())
            || w <= 0.0
            || h <= 0.0
            || width == 0
            || height == 0
        {
            return None;
        }
        let k = (w / pw).min(h / ph);
        Some(Self {
            x: x + (w - pw * k) / 2.0,
            y: y + (h - ph * k) / 2.0,
            k,
            width,
            height,
        })
    }

    /// The fitted picture's box on the board: `[x, y, w, h]`.
    #[must_use]
    pub fn rect(&self) -> [f64; 4] {
        [
            self.x,
            self.y,
            f64::from(self.width) * self.k,
            f64::from(self.height) * self.k,
        ]
    }
}

/// Which pixels of a tile are covered: one bit each, row by row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Mask {
    pub w: u32,
    pub h: u32,
    pub covered: Vec<u64>,
}

impl Mask {
    fn new(w: u32, h: u32) -> Self {
        Self {
            w,
            h,
            covered: vec![0; (w as usize * h as usize).div_ceil(64)],
        }
    }

    fn set(&mut self, i: usize) {
        self.covered[i / 64] |= 1 << (i % 64);
    }

    #[must_use]
    pub fn get(&self, i: usize) -> bool {
        self.covered
            .get(i / 64)
            .is_some_and(|w| w >> (i % 64) & 1 == 1)
    }

    /// What tells this mask from any other (the masked tiles' cache key).
    #[must_use]
    pub fn key(&self) -> [u8; 32] {
        let mut h = Sha256::new();
        h.update(self.w.to_le_bytes());
        h.update(self.h.to_le_bytes());
        for w in &self.covered {
            h.update(w.to_le_bytes());
        }
        h.finalize().into()
    }
}

/// What the fog does to one tile.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Cover {
    /// No pixel covered: served as uploaded.
    Clear,
    /// Every pixel covered: not served.
    Covered,
    /// Some covered: served masked.
    Part(Mask),
}

/// The squares (of `most`) a span `[a, b)` of the scene's raster touches
/// with some length (an edge exactly on a square's side touches only the
/// square it bounds; a value within a billionth of a side is on it);
/// `None` when it reaches past the raster.
fn squares(a: f64, b: f64, step: f64, most: u32) -> Option<(u32, u32)> {
    let snap = |v: f64| {
        let r = v.round();
        if (v - r).abs() < 1e-9 { r } else { v }
    };
    let lo = snap(a / step).floor();
    let hi = snap(b / step).ceil() - 1.0;
    if !(lo.is_finite() && hi.is_finite()) || lo < 0.0 || hi >= f64::from(most) || hi < lo {
        return None;
    }
    Some((lo as u32, hi as u32))
}

/// For each pixel column (or row) of a tile, the squares of the raster its
/// footprint touches (`None`: past the raster, covered).
fn spans(
    first: u32,
    count: u32,
    level: u32,
    side: u32,
    origin: f64,
    k: f64,
    (raster_origin, step, most): (f64, f64, u32),
) -> Vec<Option<(u32, u32)>> {
    (0..count)
        .map(|i| {
            let p0 = u64::from(first + i) << level;
            let p1 = (u64::from(first + i + 1) << level).min(u64::from(side));
            let a = origin + p0 as f64 * k - raster_origin;
            let b = origin + p1 as f64 * k - raster_origin;
            squares(a, b, step, most)
        })
        .collect()
}

/// What the fog's squares `bits` (of the scene's `raster`; `None`: the
/// scene has no fog) do to the tile `(level, x, y)` of the picture `placed`.
/// `None` when the tile is outside the pyramid.
#[must_use]
pub fn cover(
    raster: &Raster,
    bits: Option<&Bits>,
    placed: &Placed,
    (level, tx, ty): (u32, u32, u32),
) -> Option<Cover> {
    let (tw, th) = tile_size(placed.width, placed.height, (level, tx, ty))?;
    let Some(bits) = bits.filter(|b| b.any()) else {
        return Some(Cover::Clear);
    };
    let cols = spans(
        tx * TILE,
        tw,
        level,
        placed.width,
        placed.x,
        placed.k,
        (raster.x, raster.step, raster.cols),
    );
    let rows = spans(
        ty * TILE,
        th,
        level,
        placed.height,
        placed.y,
        placed.k,
        (raster.y, raster.step, raster.rows),
    );
    // The window of squares the tile reaches.
    let lim = |s: &[Option<(u32, u32)>]| {
        s.iter()
            .flatten()
            .fold(None, |acc: Option<(u32, u32)>, &(a, b)| {
                Some(acc.map_or((a, b), |(lo, hi)| (lo.min(a), hi.max(b))))
            })
    };
    let (Some((c0, c1)), Some((r0, r1))) = (lim(&cols), lim(&rows)) else {
        return Some(Cover::Covered);
    };
    let outside = cols.iter().any(Option::is_none) || rows.iter().any(Option::is_none);
    if !outside && (r0..=r1).all(|r| !bits.any_in(r, c0, c1)) {
        return Some(Cover::Clear);
    }
    // A sum of the covered squares over the window, so that a pixel asks
    // its own rectangle of squares at once.
    let (nc, nr) = ((c1 - c0 + 1) as usize, (r1 - r0 + 1) as usize);
    let mut sum = vec![0u32; (nc + 1) * (nr + 1)];
    for r in 0..nr {
        let mut row = 0u32;
        for c in 0..nc {
            row += u32::from(bits.get(c0 + c as u32, r0 + r as u32));
            sum[(r + 1) * (nc + 1) + c + 1] = sum[r * (nc + 1) + c + 1] + row;
        }
    }
    let any = |(ra, rb): (u32, u32), (ca, cb): (u32, u32)| -> bool {
        let (ra, rb, ca, cb) = (
            (ra - r0) as usize,
            (rb - r0 + 1) as usize,
            (ca - c0) as usize,
            (cb - c0 + 1) as usize,
        );
        sum[rb * (nc + 1) + cb] + sum[ra * (nc + 1) + ca]
            != sum[ra * (nc + 1) + cb] + sum[rb * (nc + 1) + ca]
    };
    let mut mask = Mask::new(tw, th);
    let mut count = 0usize;
    for (j, row) in rows.iter().enumerate() {
        for (i, col) in cols.iter().enumerate() {
            let covered = match (row, col) {
                (Some(r), Some(c)) => any(*r, *c),
                _ => true,
            };
            if covered {
                mask.set(j * tw as usize + i);
                count += 1;
            }
        }
    }
    Some(if count == 0 {
        Cover::Clear
    } else if count == tw as usize * th as usize {
        Cover::Covered
    } else {
        Cover::Part(mask)
    })
}

/// A tile decoded to RGBA, its header read first: `(w, h, pixels)`.
pub fn rgba(bytes: &[u8]) -> Result<(u32, u32, Vec<u8>), String> {
    let (format, w, h) = header(bytes).ok_or("not a tile")?;
    if w == 0 || h == 0 || w > TILE || h > TILE {
        return Err("a tile larger than 256 pixels".to_owned());
    }
    let n = w as usize * h as usize;
    let run = move || -> Result<Vec<u8>, String> {
        match format {
            Format::Webp => {
                let mut d =
                    image_webp::WebPDecoder::new(Cursor::new(bytes)).map_err(|e| e.to_string())?;
                d.set_memory_limit(n * 4 + 64 * 1024);
                let alpha = d.has_alpha();
                let mut buf = vec![0; n * if alpha { 4 } else { 3 }];
                if d.output_buffer_size() != Some(buf.len()) {
                    return Err("a tile of another size".to_owned());
                }
                d.read_image(&mut buf).map_err(|e| e.to_string())?;
                Ok(if alpha {
                    buf
                } else {
                    buf.as_chunks::<3>()
                        .0
                        .iter()
                        .flat_map(|p| [p[0], p[1], p[2], 255])
                        .collect()
                })
            }
            Format::Png => {
                let mut d = png::Decoder::new(Cursor::new(bytes));
                d.set_transformations(
                    png::Transformations::EXPAND | png::Transformations::STRIP_16,
                );
                let mut r = d.read_info().map_err(|e| e.to_string())?;
                let (color, _) = r.output_color_type();
                let size = r.output_buffer_size().ok_or("a tile too large")?;
                if size > n * 4 {
                    return Err("a tile too large".to_owned());
                }
                let mut buf = vec![0; size];
                r.next_frame(&mut buf).map_err(|e| e.to_string())?;
                Ok(match color {
                    png::ColorType::Rgba => buf,
                    png::ColorType::Rgb => buf
                        .as_chunks::<3>()
                        .0
                        .iter()
                        .flat_map(|p| [p[0], p[1], p[2], 255])
                        .collect(),
                    png::ColorType::GrayscaleAlpha => buf
                        .as_chunks::<2>()
                        .0
                        .iter()
                        .flat_map(|p| [p[0], p[0], p[0], p[1]])
                        .collect(),
                    png::ColorType::Grayscale => {
                        buf.iter().flat_map(|g| [*g, *g, *g, 255]).collect()
                    }
                    png::ColorType::Indexed => return Err("a palette was not expanded".to_owned()),
                })
            }
        }
    };
    // A codec that panics on a hostile tile fails closed: the tile is not
    // served.
    let px = std::panic::catch_unwind(run).map_err(|_| "a tile could not be read".to_owned())??;
    if px.len() != n * 4 {
        return Err("a tile of another size".to_owned());
    }
    Ok((w, h, px))
}

/// RGBA pixels as lossless WebP.
pub fn webp(w: u32, h: u32, px: &[u8]) -> Result<Vec<u8>, String> {
    if px.len() != w as usize * h as usize * 4 {
        return Err("a tile of another size".to_owned());
    }
    let opaque = px.as_chunks::<4>().0.iter().all(|p| p[3] == 255);
    let mut out = Vec::new();
    let run = || {
        if opaque {
            let rgb: Vec<u8> = px
                .as_chunks::<4>()
                .0
                .iter()
                .flat_map(|p| [p[0], p[1], p[2]])
                .collect();
            image_webp::WebPEncoder::new(&mut out).encode(&rgb, w, h, image_webp::ColorType::Rgb8)
        } else {
            image_webp::WebPEncoder::new(&mut out).encode(px, w, h, image_webp::ColorType::Rgba8)
        }
    };
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(run))
        .map_err(|_| "a tile could not be encoded".to_owned())?
        .map_err(|e| e.to_string())?;
    Ok(out)
}

/// The tile `bytes` with the pixels `mask` covers made transparent, as
/// lossless WebP. Fails (the tile is then not served) when the tile is not
/// of the mask's size.
pub fn masked(bytes: &[u8], mask: &Mask) -> Result<Vec<u8>, String> {
    let (w, h, mut px) = rgba(bytes)?;
    if (w, h) != (mask.w, mask.h) {
        return Err("a tile of another size".to_owned());
    }
    for (i, p) in px.as_chunks_mut::<4>().0.iter_mut().enumerate() {
        if mask.get(i) {
            *p = [0, 0, 0, 0];
        }
    }
    webp(w, h, &px)
}

/// An uploaded tile as it is kept: a WebP as it came (lossy or lossless, as
/// the device made it); a PNG (a device whose canvas encodes no WebP, or a
/// drawn map, lossless) re-encoded once as lossless WebP — one small tile
/// decoded, never the picture.
pub fn kept(bytes: &[u8]) -> Result<Vec<u8>, String> {
    match header(bytes) {
        Some((Format::Webp, _, _)) => Ok(bytes.to_vec()),
        Some((Format::Png, _, _)) => {
            let (w, h, px) = rgba(bytes)?;
            webp(w, h, &px)
        }
        None => Err("not a tile".to_owned()),
    }
}

#[cfg(test)]
#[path = "fog_tiles_tests.rs"]
mod tests;
