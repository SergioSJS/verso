// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Dynamic lighting measured first (ADR 0121 item 11 and item 15, step
//! T13): the lit squares of a dark scene and a token's sight narrowed to
//! them, per move, at the sizes real maps have (the research of
//! 2026-11-20: a typical Dungeondraft export 100–400 walls and 10–40
//! lights; a large Foundry scene 1,632 walls and 53 lights; Atlas's cost
//! scene 1,000 walls and 40 lights) and past them (4,000 walls, the T12
//! stress scene; 20,000, an unsimplified cave). Run with
//! `cargo test -p verso-core --release --test board_light -- --ignored --nocapture`.

use std::time::{Duration, Instant};

use serde_json::{Value, json};
use verso_core::board_fog::{Bits, Raster};
use verso_core::board_light::{Lamp, lit, lit_of, narrow};
use verso_core::board_move::Scene;
use verso_core::board_vision::{Reach, Walls, compute, sight_of};

const CELL: f64 = 70.0;

struct Lcg(u64);

impl Lcg {
    fn next(&mut self) -> f64 {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        (self.0 >> 11) as f64 / (1_u64 << 53) as f64
    }
}

/// A dungeon of `n` × `n` rooms of 10 cells, walled in one-cell segments,
/// a door in every inner side, a pillar of 16 sides in each room when
/// `pillars`, debris up to `total` segments.
fn dungeon(n: u32, pillars: bool, total: usize) -> Scene {
    let side = f64::from(n) * 10.0 * CELL;
    let mut segs: Vec<Value> = Vec::new();
    let mut k_id = 0;
    let mut push = |line: [f64; 4], door: bool, segs: &mut Vec<Value>| {
        k_id += 1;
        let mut s = json!({ "id": format!("w{k_id}"), "line": line });
        if door {
            s["door"] = json!({});
        }
        segs.push(s);
    };
    for k in 0..=n {
        let at = f64::from(k) * 10.0 * CELL;
        for c in 0..n * 10 {
            let (a, b) = (f64::from(c) * CELL, f64::from(c + 1) * CELL);
            let door = k > 0 && k < n && c % 10 == 5;
            push([a, at, b, at], door, &mut segs);
            push([at, a, at, b], door, &mut segs);
        }
    }
    let mut rng = Lcg(7);
    if pillars {
        for rx in 0..n {
            for ry in 0..n {
                let (cx, cy) = (
                    (f64::from(rx) * 10.0 + 5.0) * CELL,
                    (f64::from(ry) * 10.0 + 3.0) * CELL,
                );
                let pts: Vec<[f64; 2]> = (0..16)
                    .map(|i| {
                        let t = f64::from(i) / 16.0 * std::f64::consts::TAU;
                        let r = CELL * (0.6 + 0.5 * rng.next());
                        [cx + r * t.cos(), cy + r * t.sin()]
                    })
                    .collect();
                for i in 0..16 {
                    let (a, b) = (pts[i], pts[(i + 1) % 16]);
                    push([a[0], a[1], b[0], b[1]], false, &mut segs);
                }
            }
        }
    }
    while segs.len() < total {
        let (x, y) = (rng.next() * side, rng.next() * side);
        push([x, y, x + 20.0, y + 10.0], false, &mut segs);
    }
    Scene::of(
        "s",
        (0.0, 0.0, side, side),
        Some(&json!({ "walls": { "segments": segs } })),
    )
}

/// `total` short segments strewn over an open scene `side` units wide.
fn outdoor(total: usize, side: f64) -> Scene {
    let mut rng = Lcg(11);
    let segs: Vec<Value> = (0..total)
        .map(|i| {
            let (x, y) = (rng.next() * side, rng.next() * side);
            let (t, l) = (rng.next() * std::f64::consts::TAU, 20.0 + rng.next() * 60.0);
            json!({ "id": format!("o{i}"), "line": [x, y, x + l * t.cos(), y + l * t.sin()] })
        })
        .collect();
    Scene::of(
        "s",
        (0.0, 0.0, side, side),
        Some(&json!({ "walls": { "segments": segs } })),
    )
}

fn reach(o: [f64; 2], cells: Option<f64>) -> Reach {
    Reach {
        o,
        range: cells.map(|c| c * CELL),
        angle: 360.0,
        facing: 0.0,
    }
}

/// `count` placed lights of 6 to 12 cells (dim) spread over the scene.
fn lights(rect: [f64; 4], count: usize, seed: u64) -> Vec<Reach> {
    let mut rng = Lcg(seed);
    (0..count)
        .map(|_| {
            let o = [
                rect[0] + rng.next() * (rect[2] - rect[0]),
                rect[1] + rng.next() * (rect[3] - rect[1]),
            ];
            reach(o, Some(6.0 + (rng.next() * 6.0).floor()))
        })
        .collect()
}

/// One scene measured: the light walls read, the lit squares cold, then
/// `steps` moves of a party of 6 tokens (sight 12 cells, the first one
/// carrying a torch of 8 cells), one cell a move: the lit squares again
/// with their bright cores and flicker (the placed lights kept, the torch
/// computed), the six sights by rule A (2026-11-20: the line of sight with
/// no range, narrowed to what is lit), and the glow a viewer is served
/// (her lit squares and core, packed).
fn measure(name: &str, scene: &Scene, count: usize, steps: u32) {
    let Some(ra) = Raster::of(&scene.rect) else {
        return;
    };
    let t = Instant::now();
    let lw = Walls::of_light(scene);
    let read = t.elapsed();
    let sw = Walls::of(scene);
    let placed = lights(scene.rect, count, 5);
    let t = Instant::now();
    let mut cold = Bits::new(ra.cols, ra.rows, false);
    for r in &placed {
        if let (Some(p), _) = compute(&lw, &ra, r, &|_| false) {
            p.or_into(&mut cold);
        }
    }
    let cold_t = t.elapsed();
    // Warm the kept lights.
    let _ = lit(&lw, &ra, &placed, &|_| false);
    let lamp = |r: &Reach| Lamp {
        reach: *r,
        bright: r.range.unwrap_or(0.0) / 2.0,
        waver: true,
        hue: None,
    };
    let start = [5.5 * CELL, 5.5 * CELL];
    let party: Vec<[f64; 2]> = (0..6)
        .map(|i| {
            [
                start[0] + f64::from(i % 3) * CELL,
                start[1] + f64::from(i / 3) * CELL,
            ]
        })
        .collect();
    let (mut total, mut worst, mut lit_t, mut narrow_t, mut glow_t) = (
        Duration::ZERO,
        Duration::ZERO,
        Duration::ZERO,
        Duration::ZERO,
        Duration::ZERO,
    );
    let mut shown = 0_usize;
    for i in 0..steps {
        let mover = [start[0] + CELL * f64::from(i % 40), start[1]];
        let t = Instant::now();
        let mut all: Vec<Lamp> = placed.iter().map(lamp).collect();
        all.push(lamp(&reach(mover, Some(8.0))));
        let lit_now = lit_of(&lw, &ra, &all, &|_| false);
        let on = &lit_now.any;
        let lt = t.elapsed();
        let t2 = Instant::now();
        let mut insight = Bits::new(ra.cols, ra.rows, false);
        for (k, o) in party.iter().enumerate() {
            let o = if k == 0 { mover } else { *o };
            if let Some(s) = sight_of(&sw, &ra, &reach(o, None), &|_| false)
                && let Some(n) = narrow(&s, on, None)
            {
                shown += n.bits.count();
                n.or_into(&mut insight);
            }
        }
        let nt = t2.elapsed();
        let t3 = Instant::now();
        if let Some(g) = lit_now.seen_by(&insight) {
            let _ = g.served(&ra);
        }
        glow_t += t3.elapsed();
        let dt = t.elapsed();
        lit_t += lt;
        narrow_t += nt;
        total += dt;
        worst = worst.max(dt);
    }
    println!(
        "{name}: {} walls ({} stop light, {} pieces), {count} lights, raster {}x{}: \
         light walls read {read:?}; all lights lit cold {cold_t:?} ({} squares lit); \
         a move (6 tokens, a torch carried) {:?} mean, {worst:?} worst \
         [lit again {:?}, sights and narrowing {:?}, her glow served {:?}]; {} squares shown a move",
        scene.walls.len(),
        scene.walls.iter().filter(|w| w.light).count(),
        lw.len(),
        ra.cols,
        ra.rows,
        cold.count(),
        total / steps,
        lit_t / steps,
        narrow_t / steps,
        glow_t / steps,
        shown / steps as usize,
    );
}

#[test]
#[ignore = "a measurement, run by hand"]
fn measured_lighting_per_move() {
    measure("typical (4 x 4 rooms)", &dungeon(4, false, 400), 30, 200);
    measure("large (7 x 7 rooms)", &dungeon(7, true, 2000), 60, 200);
    measure("stress dungeon", &dungeon(10, true, 4000), 30, 200);
    measure(
        "stress dungeon, 100 lights",
        &dungeon(10, true, 4000),
        100,
        200,
    );
    measure("stress outdoor", &outdoor(4000, 7000.0), 30, 200);
    measure("cave 20,000", &outdoor(20_000, 14_000.0), 60, 100);
}

#[test]
#[ignore = "a measurement, run by hand"]
fn measured_door_toggled_with_lights() {
    let scene = dungeon(10, true, 4000);
    let ra = Raster::of(&scene.rect).unwrap();
    let lw = Walls::of_light(&scene);
    // A light in every room (100), 8 cells.
    let placed: Vec<Reach> = (0..100)
        .map(|i| {
            let (rx, ry) = (i % 10, i / 10);
            reach(
                [
                    (f64::from(rx) * 10.0 + 4.5) * CELL,
                    (f64::from(ry) * 10.0 + 6.5) * CELL,
                ],
                Some(8.0),
            )
        })
        .collect();
    let _ = lit(&lw, &ra, &placed, &|_| false);
    let t = Instant::now();
    let _ = lit(&lw, &ra, &placed, &|_| false);
    let kept = t.elapsed();
    let door = 0_u32;
    let t = Instant::now();
    let _ = lit(&lw, &ra, &placed, &|d| d == door);
    let toggled = t.elapsed();
    println!(
        "100 lights in 100 rooms, 4,000 walls: lit again, all kept {kept:?}; a door toggled {toggled:?}"
    );
}
