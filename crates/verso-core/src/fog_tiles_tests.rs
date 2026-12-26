// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use super::*;

fn png_of(w: u32, h: u32, px: impl Fn(u32, u32) -> [u8; 3]) -> Vec<u8> {
    let mut out = Vec::new();
    {
        let mut e = png::Encoder::new(&mut out, w, h);
        e.set_color(png::ColorType::Rgb);
        e.set_depth(png::BitDepth::Eight);
        let mut wr = e.write_header().unwrap();
        let mut data = Vec::new();
        for y in 0..h {
            for x in 0..w {
                data.extend_from_slice(&px(x, y));
            }
        }
        wr.write_image_data(&data).unwrap();
    }
    out
}

fn decode_webp(bytes: &[u8]) -> (u32, u32, Vec<u8>) {
    let (w, h, px) = rgba(bytes).unwrap();
    (w, h, px)
}

/// A scene of 256 × 256 units from the origin (32 × 32 squares of 8), a
/// picture of 512 × 512 pixels fitted in it (half a unit a pixel).
fn scene() -> (Raster, Placed) {
    let raster = Raster::of(&[0.0, 0.0, 256.0, 256.0]).unwrap();
    let placed = Placed::fitted([0.0, 0.0, 256.0, 256.0], 512, 512).unwrap();
    (raster, placed)
}

#[test]
fn a_tile_with_no_covered_square_is_served_as_it_is() {
    let (ra, pl) = scene();
    let mut bits = Bits::new(ra.cols, ra.rows, false);
    assert_eq!(cover(&ra, Some(&bits), &pl, (0, 0, 0)), Some(Cover::Clear));
    assert_eq!(cover(&ra, None, &pl, (0, 1, 1)), Some(Cover::Clear));
    // Covered: the lower right quarter (squares 16..31 both ways).
    for r in 16..32 {
        bits.fill(r, 16, 31, true);
    }
    assert_eq!(cover(&ra, Some(&bits), &pl, (0, 0, 0)), Some(Cover::Clear));
    assert_eq!(
        cover(&ra, Some(&bits), &pl, (0, 1, 1)),
        Some(Cover::Covered)
    );
    // The top level holds all of it: a part.
    let Some(Cover::Part(m)) = cover(&ra, Some(&bits), &pl, (1, 0, 0)) else {
        panic!("the top level is masked in part");
    };
    assert_eq!((m.w, m.h), (256, 256));
    assert!(m.get(255 * 256 + 255) && !m.get(0));
    assert!(cover(&ra, Some(&bits), &pl, (2, 0, 0)).is_none());
}

#[test]
fn a_pixel_is_served_only_when_every_square_it_touches_is_uncovered() {
    let (ra, pl) = scene();
    let mut bits = Bits::new(ra.cols, ra.rows, false);
    // One square covered: (3, 2) — units 24..32 across, 16..24 down;
    // pixels 48..64 across, 32..48 down at level 0.
    bits.fill(2, 3, 3, true);
    let Some(Cover::Part(m)) = cover(&ra, Some(&bits), &pl, (0, 0, 0)) else {
        panic!("masked in part");
    };
    let at = |x: usize, y: usize| m.get(y * 256 + x);
    assert!(at(48, 32) && at(63, 47));
    assert!(!at(47, 32) && !at(64, 32) && !at(48, 31) && !at(48, 48));
    // At level 1 a pixel is two of the picture's: the edge rounds toward
    // covered, never away.
    let Some(Cover::Part(m1)) = cover(&ra, Some(&bits), &pl, (1, 0, 0)) else {
        panic!("masked in part");
    };
    let at1 = |x: usize, y: usize| m1.get(y * 256 + x);
    assert!(at1(24, 16) && at1(31, 23) && !at1(32, 16) && !at1(23, 16));
}

#[test]
fn a_picture_reaching_past_the_scene_is_covered_there() {
    let ra = Raster::of(&[0.0, 0.0, 128.0, 256.0]).unwrap();
    // The picture is twice as wide as the scene: its right half lies past
    // the raster.
    let pl = Placed::fitted([0.0, 0.0, 256.0, 256.0], 512, 512).unwrap();
    let mut bits = Bits::new(ra.cols, ra.rows, false);
    bits.fill(0, 0, 0, true);
    assert_eq!(
        cover(&ra, Some(&bits), &pl, (0, 1, 0)),
        Some(Cover::Covered)
    );
    let Some(Cover::Part(m)) = cover(&ra, Some(&bits), &pl, (1, 0, 0)) else {
        panic!("masked in part");
    };
    assert!(m.get(200) && !m.get(100 * 256 + 20));
}

#[test]
fn a_picture_is_fitted_in_its_node_as_the_window_draws_it() {
    let p = Placed::fitted([10.0, 20.0, 400.0, 100.0], 200, 100).unwrap();
    assert_eq!(p.k, 1.0);
    assert_eq!((p.x, p.y), (110.0, 20.0));
    assert_eq!(p.rect(), [110.0, 20.0, 200.0, 100.0]);
    assert!(Placed::fitted([0.0, 0.0, 0.0, 10.0], 10, 10).is_none());
}

#[test]
fn the_pyramid_s_tiles_have_their_sizes() {
    assert_eq!(tile_size(600, 300, (0, 2, 1)), Some((88, 44)));
    assert_eq!(tile_size(600, 300, (1, 1, 0)), Some((44, 150)));
    assert_eq!(tile_size(600, 300, (2, 0, 0)), Some((150, 75)));
    assert_eq!(tile_size(600, 300, (3, 0, 0)), None);
    assert_eq!(tile_size(600, 300, (0, 3, 0)), None);
}

/// The bound raised on 2026-12-06: up to 16,384 a side, its tiles' bytes
/// bound by its pixels (a map of at most 8,192 a side as before).
#[test]
fn a_map_up_to_16384_a_side_is_taken_its_bytes_bound_by_its_pixels() {
    assert!(size_ok(16_384, 16_384));
    assert!(size_ok(16_384, 1));
    assert!(size_ok(8193, 600));
    assert!(!size_ok(16_385, 10));
    assert!(!size_ok(10, 16_385));
    assert!(!size_ok(0, 10));
    let mb = 1024 * 1024;
    assert_eq!(map_bytes_most(8192, 8192), 96 * mb);
    assert_eq!(map_bytes_most(800, 600), 96 * mb);
    assert_eq!(map_bytes_most(12_288, 12_288), 3 * 96 * mb);
    assert_eq!(map_bytes_most(16_384, 16_384), 4 * 96 * mb);
    // Its top level, the seventh: one tile of 256.
    assert_eq!(tile_size(16_384, 16_384, (6, 0, 0)), Some((256, 256)));
    assert_eq!(tile_size(16_384, 16_384, (7, 0, 0)), None);
    assert_eq!(tile_size(16_384, 16_384, (0, 63, 63)), Some((256, 256)));
    // Its tiles land on the same squares: on an 8,192-unit scene, the right
    // half covered, a tile of the right half is covered, one of the left
    // clear, the top level in part, its covered pixels the right half's.
    let ra = Raster::of(&[0.0, 0.0, 8192.0, 8192.0]).unwrap();
    let pl = Placed::fitted([0.0, 0.0, 8192.0, 8192.0], 16_384, 16_384).unwrap();
    let mut bits = Bits::new(ra.cols, ra.rows, false);
    for r in 0..ra.rows {
        bits.fill(r, ra.cols / 2, ra.cols - 1, true);
    }
    assert_eq!(
        cover(&ra, Some(&bits), &pl, (0, 32, 5)),
        Some(Cover::Covered)
    );
    assert_eq!(cover(&ra, Some(&bits), &pl, (0, 31, 5)), Some(Cover::Clear));
    let Some(Cover::Part(m)) = cover(&ra, Some(&bits), &pl, (6, 0, 0)) else {
        panic!("the top level is masked in part");
    };
    assert!(!m.get(10 * 256 + 127) && m.get(10 * 256 + 128));
}

#[test]
fn a_masked_tile_keeps_its_uncovered_pixels_and_blanks_the_rest() {
    let png = png_of(256, 256, |x, y| [(x % 251) as u8, (y % 241) as u8, 7]);
    let mut mask = Mask::new(256, 256);
    for i in 0..256 * 128 {
        mask.set(i);
    }
    let out = masked(&png, &mask).unwrap();
    assert_eq!(header(&out), Some((Format::Webp, 256, 256)));
    let (_, _, px) = decode_webp(&out);
    for (x, y) in [(0usize, 0usize), (255, 127), (17, 3)] {
        assert_eq!(&px[(y * 256 + x) * 4..][..4], &[0, 0, 0, 0], "{x},{y}");
    }
    for (x, y) in [(0usize, 128usize), (255, 255), (17, 200)] {
        let p = &px[(y * 256 + x) * 4..][..4];
        assert_eq!(p, &[(x % 251) as u8, (y % 241) as u8, 7, 255], "{x},{y}");
    }
    // The same mask, the same key; another, another.
    let mut other = mask.clone();
    other.set(256 * 200);
    assert_eq!(mask.key(), mask.clone().key());
    assert_ne!(mask.key(), other.key());
    // A mask of another size is refused (the tile is not served).
    assert!(masked(&png, &Mask::new(255, 256)).is_err());
}

#[test]
fn an_uploaded_png_is_kept_as_lossless_webp_and_a_webp_as_it_came() {
    let png = png_of(100, 50, |x, y| [x as u8, y as u8, 3]);
    let w = kept(&png).unwrap();
    assert_eq!(header(&w), Some((Format::Webp, 100, 50)));
    let (_, _, px) = decode_webp(&w);
    assert_eq!(&px[(10 * 100 + 20) * 4..][..4], &[20, 10, 3, 255]);
    assert_eq!(kept(&w).unwrap(), w);
    assert!(kept(b"GIF89a").is_err());
    // Too many bytes: no header is read.
    let mut big = png.clone();
    big.resize(TILE_BYTES_MOST + 1, 0);
    assert!(header(&big).is_none());
}

#[test]
fn a_tile_larger_than_its_place_is_not_decoded() {
    let png = png_of(300, 10, |_, _| [1, 2, 3]);
    assert_eq!(header(&png), Some((Format::Png, 300, 10)));
    assert!(kept(&png).is_err());
    assert!(masked(&png, &Mask::new(300, 10)).is_err());
}

/// A painted-like tile: soft bands and a grain (as `map_tiles_bench.rs`).
fn painted(x: u32, y: u32) -> [u8; 3] {
    let mut h = x.wrapping_mul(0x9E37_79B1) ^ y.wrapping_mul(0x85EB_CA6B);
    h ^= h >> 15;
    h = h.wrapping_mul(0x2C1B_3C6D);
    let g = (h >> 12 & 31) as u8;
    [
        60 + ((x / 37) % 5) as u8 * 25 + g,
        110 + g,
        70 + ((y / 23) % 3) as u8 * 30 + g,
    ]
}

/// A drawn-like tile: flat floors, black walls on an 8-pixel grid.
fn drawn(x: u32, y: u32) -> [u8; 3] {
    if x % 40 < 3 || y % 40 < 3 {
        [20, 20, 20]
    } else if (x / 40 + y / 40).is_multiple_of(3) {
        [240, 236, 220]
    } else {
        [200, 196, 180]
    }
}

/// Masking measured (ADR 0121 T11b, item 9's "masking cost, measured
/// first"): a tile's whole serving — the mask from the squares, decode,
/// mask, encode — for a drawn and a painted tile, the maskings a second on
/// one core, and the bytes. `cargo test -p verso-core --release --lib
/// fog_tiles::tests::measured -- --ignored --nocapture`.
#[test]
#[ignore = "a measurement for ADR 0121 T11b"]
fn measured_masking() {
    use std::time::Instant;
    let (ra, pl) = scene();
    let mut bits = Bits::new(ra.cols, ra.rows, true);
    // A room revealed with a ragged edge through tile (0, 0).
    for r in 3..20 {
        bits.fill(r, 2, 9 + r % 5, false);
    }
    for (name, f) in [
        ("drawn", drawn as fn(u32, u32) -> [u8; 3]),
        ("painted", painted),
    ] {
        let png = png_of(256, 256, f);
        let stored = kept(&png).unwrap();
        let n = 200u32;
        let t = Instant::now();
        let mut out = Vec::new();
        for _ in 0..n {
            let Some(Cover::Part(m)) = cover(&ra, Some(&bits), &pl, (0, 0, 0)) else {
                panic!("masked in part");
            };
            out = masked(&stored, &m).unwrap();
        }
        let each = t.elapsed().as_secs_f64() / f64::from(n);
        let t = Instant::now();
        for _ in 0..n {
            let _ = cover(&ra, Some(&bits), &pl, (0, 0, 0));
        }
        let mask_only = t.elapsed().as_secs_f64() / f64::from(n);
        let t = Instant::now();
        for _ in 0..n {
            let _ = rgba(&stored).unwrap();
        }
        let decode = t.elapsed().as_secs_f64() / f64::from(n);
        println!(
            "{name}: stored {} B (png {} B); masked {} B; per tile {:.3} ms (mask from squares {:.3} ms, decode {:.3} ms); {:.0} maskings/s on one core",
            stored.len(),
            png.len(),
            out.len(),
            each * 1e3,
            mask_only * 1e3,
            decode * 1e3,
            1.0 / each
        );
    }
    // The top level of an 8,192-pixel map on an 8,192-unit scene (1,024 ×
    // 1,024 squares): the mask alone.
    let ra = Raster::of(&[0.0, 0.0, 8192.0, 8192.0]).unwrap();
    let pl = Placed::fitted([0.0, 0.0, 8192.0, 8192.0], 8192, 8192).unwrap();
    let mut bits = Bits::new(ra.cols, ra.rows, true);
    for r in 100..900 {
        bits.fill(r, 100 + r % 7, 800, false);
    }
    let t = Instant::now();
    let top = cover(&ra, Some(&bits), &pl, (5, 0, 0));
    println!(
        "top level of 8,192 px: mask in {:.3} ms ({})",
        t.elapsed().as_secs_f64() * 1e3,
        matches!(top, Some(Cover::Part(_)))
    );
}
