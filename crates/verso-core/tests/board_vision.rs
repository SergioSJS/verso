// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Token vision measured first (ADR 0121 item 10 and item 15, step T12):
//! sight per token at 6, 12 and 24 cells and unlimited at 4,000 walls, a
//! door toggled, the bytes a step adds, the tiles a step masks again, a
//! scene of 20 tokens. Run with
//! `cargo test -p verso-core --release --test board_vision -- --ignored --nocapture`.

use std::sync::Arc;
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use verso_core::board_fog::{Bits, Raster, delta_bytes, served};
use verso_core::board_move::Scene;
use verso_core::board_vision::{Reach, Walls, compute, sight_of};

const CELL: f64 = 70.0;

/// A small, fixed pseudo-random sequence (no crate for it).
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

/// A dungeon of 100 × 100 cells of 70 units (7,000 units a side): 10 × 10
/// rooms walled in one-cell segments, a door in the middle of every inner
/// side (180), an irregular pillar of 16 sides in each room, debris to
/// 4,000 segments.
fn dungeon() -> Scene {
    let mut segs: Vec<Value> = Vec::new();
    let mut n = 0;
    let mut push = |line: [f64; 4], door: bool, segs: &mut Vec<Value>| {
        n += 1;
        let mut s = json!({ "id": format!("w{n}"), "line": line });
        if door {
            s["door"] = json!({});
        }
        segs.push(s);
    };
    for k in 0..=10 {
        let at = f64::from(k) * 10.0 * CELL;
        for c in 0..100 {
            let (a, b) = (f64::from(c) * CELL, f64::from(c + 1) * CELL);
            let door = k > 0 && k < 10 && c % 10 == 5;
            push([a, at, b, at], door, &mut segs);
            push([at, a, at, b], door, &mut segs);
        }
    }
    let mut rng = Lcg(7);
    for rx in 0..10 {
        for ry in 0..10 {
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
    while segs.len() < 4000 {
        let (x, y) = (rng.next() * 7000.0, rng.next() * 7000.0);
        push([x, y, x + 20.0, y + 10.0], false, &mut segs);
    }
    Scene::of(
        "s",
        (0.0, 0.0, 7000.0, 7000.0),
        Some(&json!({ "walls": { "segments": segs } })),
    )
}

/// 4,000 short segments strewn over an open 7,000-unit scene (trees,
/// rocks): the worst case, a lot in view.
fn outdoor() -> Scene {
    let mut rng = Lcg(11);
    let segs: Vec<Value> = (0..4000)
        .map(|i| {
            let (x, y) = (rng.next() * 7000.0, rng.next() * 7000.0);
            let (t, l) = (rng.next() * std::f64::consts::TAU, 20.0 + rng.next() * 60.0);
            json!({ "id": format!("o{i}"), "line": [x, y, x + l * t.cos(), y + l * t.sin()] })
        })
        .collect();
    Scene::of(
        "s",
        (0.0, 0.0, 7000.0, 7000.0),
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

fn full(ra: &Raster, p: Option<&Arc<verso_core::board_vision::Patch>>) -> Bits {
    let mut b = Bits::new(ra.cols, ra.rows, false);
    if let Some(p) = p {
        p.or_into(&mut b);
    }
    b
}

/// One token stepping one cell at a time along a row of rooms, `steps`
/// steps: the mean sight, the mean squares new to explored, the bytes of
/// that delta, the mean of the served fog's bytes, and the base-level tiles
/// (256 units) whose covered squares changed.
fn walk(walls: &Walls, ra: &Raster, cells: Option<f64>, y: f64, steps: u32) -> String {
    let mut total = Duration::ZERO;
    let mut worst = Duration::ZERO;
    let mut explored = Bits::new(ra.cols, ra.rows, false);
    let (mut new_sq, mut delta, mut fog_bytes, mut tiles) = (0_usize, 0_usize, 0_usize, 0_usize);
    let mut was: Option<Bits> = None;
    for i in 0..steps {
        let o = [CELL * (1.5 + f64::from(i % 98)), y];
        let t = Instant::now();
        let (p, _) = compute(walls, ra, &reach(o, cells), &|_| false);
        let dt = t.elapsed();
        total += dt;
        worst = worst.max(dt);
        let insight = full(ra, p.as_ref());
        let fresh = explored.or_new(&insight);
        new_sq += fresh.len();
        delta += delta_bytes(&fresh).len();
        let mut covered = explored.clone();
        covered.not();
        fog_bytes += served(ra, &covered).to_string().len();
        if let Some(w) = &was {
            // Tiles of 256 units: 32 squares of 8.
            let per = (256.0 / ra.step) as u32;
            let (tc, tr) = (ra.cols.div_ceil(per), ra.rows.div_ceil(per));
            for ty in 0..tr {
                for tx in 0..tc {
                    let changed = (ty * per..((ty + 1) * per).min(ra.rows)).any(|r| {
                        (tx * per..((tx + 1) * per).min(ra.cols))
                            .any(|c| w.get(c, r) != covered.get(c, r))
                    });
                    tiles += usize::from(changed);
                }
            }
        }
        was = Some(covered);
    }
    let n = steps as usize;
    format!(
        "sight {:?} mean ({:?} worst); {} squares new a step, delta {} bytes, served fog {} bytes, tiles masked again {:.1} a step",
        total / steps,
        worst,
        new_sq / n,
        delta / n,
        fog_bytes / n,
        tiles as f64 / f64::from(steps - 1)
    )
}

#[test]
#[ignore = "a measurement, run by hand"]
fn measured_sight_at_four_thousand_walls() {
    for (name, scene) in [("dungeon", dungeon()), ("outdoor", outdoor())] {
        assert_eq!(scene.walls.len(), 4000);
        let t = Instant::now();
        let walls = Walls::of(&scene);
        println!(
            "{name}: 4,000 walls read into sight's walls and buckets {:?} ({} pieces)",
            t.elapsed(),
            walls.len()
        );
        let ra = Raster::of(&scene.rect).unwrap();
        for cells in [Some(6.0), Some(12.0), Some(24.0), None] {
            let label = cells.map_or("unlimited".to_owned(), |c| format!("{c} cells"));
            let y = 5.5 * CELL;
            println!("  {label}: {}", walk(&walls, &ra, cells, y, 200));
        }
    }
}

#[test]
#[ignore = "a measurement, run by hand"]
fn measured_door_toggle_and_twenty_tokens() {
    let scene = dungeon();
    let walls = Walls::of(&scene);
    let ra = Raster::of(&scene.rect).unwrap();
    // 20 tokens in 20 rooms, 12 cells each.
    let at: Vec<[f64; 2]> = (0..20)
        .map(|i| {
            let (rx, ry) = (i % 5, i / 5);
            [
                (f64::from(rx) * 10.0 + 4.5) * CELL,
                (f64::from(ry) * 10.0 + 6.5) * CELL,
            ]
        })
        .collect();
    for cells in [Some(12.0), None] {
        let label = cells.map_or("unlimited".to_owned(), |c| format!("{c} cells"));
        let t = Instant::now();
        let mut party = Bits::new(ra.cols, ra.rows, false);
        for o in &at {
            if let Some(p) = sight_of(&walls, &ra, &reach(*o, cells), &|_| false) {
                p.or_into(&mut party);
            }
        }
        let cold = t.elapsed();
        let t = Instant::now();
        let mut covered = party.clone();
        covered.not();
        let fog = served(&ra, &covered).to_string();
        let put = t.elapsed();
        // Again, nothing changed: every sight kept.
        let t = Instant::now();
        for o in &at {
            let _ = sight_of(&walls, &ra, &reach(*o, cells), &|_| false);
        }
        let kept = t.elapsed();
        // The door of the first room's east side toggled (the door whose
        // segment is at x = 700, y = 385..455 in the first row of rooms).
        let door =
            walls
                .doors
                .iter()
                .position(|(id, _)| {
                    scene.walls.iter().find(|w| &w.id == id).is_some_and(|w| {
                        w.line[0] == 700.0 && w.line[2] == 700.0 && w.line[1] == 350.0
                    })
                })
                .unwrap() as u32;
        let t = Instant::now();
        let mut again = 0;
        for o in &at {
            let open = |d: u32| d == door;
            let before = sight_of(&walls, &ra, &reach(*o, cells), &|_| false);
            let after = sight_of(&walls, &ra, &reach(*o, cells), &open);
            if !matches!((&before, &after), (Some(a), Some(b)) if Arc::ptr_eq(a, b)) {
                again += 1;
            }
        }
        let toggled = t.elapsed();
        println!(
            "20 tokens, {label}: their sights cold {cold:?}, put together and served {put:?} ({} bytes); \
             all kept {kept:?}; a door toggled {toggled:?}, {again} of 20 computed again",
            fog.len()
        );
    }
}

/// What a player is shown laid on the painted fog (Status 11, decided
/// 2026-11-18: painted cover never hides sight): the dungeon's scene with
/// vision, his "cover all" and a room revealed, 20 party tokens' sight and
/// an explored half; 200 tokens and cards tested against it. The fog of
/// the scene read and laid on her view (`Fogs::of_seen`, the node served),
/// then every element asked (`Fogs::hides`), a fresh view each round (no
/// kept answer).
#[test]
#[ignore = "a measurement, run by hand"]
fn measured_seen_laid_on_the_painted_fog() {
    use verso_core::board_fog::Fogs;
    use verso_core::board_vision::{Eyes, SceneView};
    let scene = dungeon();
    let walls = Walls::of(&scene);
    let ra = Raster::of(&scene.rect).unwrap();
    let side = 100.0 * CELL;
    let mut party = Bits::new(ra.cols, ra.rows, false);
    for i in 0..20 {
        let o = [
            (f64::from(i % 5) * 10.0 + 4.5) * CELL,
            (f64::from(i / 5) * 10.0 + 6.5) * CELL,
        ];
        if let Some(p) = sight_of(&walls, &ra, &reach(o, Some(12.0)), &|_| false) {
            p.or_into(&mut party);
        }
    }
    let mut explored = Bits::new(ra.cols, ra.rows, false);
    for r in 0..ra.rows / 2 {
        explored.fill(r, 0, ra.cols - 1, true);
    }
    let node = |id: &str, n: Value| {
        json!({ "id": id, "type": "embeddable", "x": n["x"], "y": n["y"], "width": n["width"], "height": n["height"],
            "customData": { "canvas": n } })
    };
    let mut els: Vec<(String, Value)> = vec![(
        "s".to_owned(),
        node(
            "s",
            json!({ "id": "s", "type": "group", "x": 0, "y": 0, "width": side, "height": side,
                "verso": { "scene": { "version": 1, "vision": {} } } }),
        ),
    )];
    for (i, op) in [
        json!(["all", "cover"]),
        json!(["rect", "reveal", 0, 0, 700, 700]),
    ]
    .into_iter()
    .enumerate()
    {
        els.push((
            format!("f{i}"),
            json!({ "id": format!("f{i}"), "type": "rectangle", "x": 0, "y": 0, "width": 8, "height": 8,
                "version": 1, "versionNonce": 1, "locked": true, "opacity": 0,
                "customData": { "verso": { "fog": { "of": "s", "n": i + 1, "op": op } } } }),
        ));
    }
    let mut rng = Lcg(7);
    for i in 0..200 {
        let (x, y) = (rng.next() * (side - 70.0), rng.next() * (side - 70.0));
        let id = format!("e{i}");
        let n = if i % 2 == 0 {
            json!({ "id": id, "type": "file", "file": "M.md", "x": x, "y": y, "width": 70, "height": 70,
                "verso": { "token": { "name": "M" } } })
        } else {
            json!({ "id": id, "type": "text", "text": "c", "x": x, "y": y, "width": 140, "height": 70 })
        };
        els.push((id.clone(), node(&id, n)));
    }
    let rounds = 50;
    let mut fog = Duration::ZERO;
    let mut asked = Duration::ZERO;
    let mut hidden = 0;
    for _ in 0..rounds {
        let mut eyes = Eyes::default();
        eyes.scenes.insert(
            "s".to_owned(),
            Arc::new(SceneView::new(party.clone(), Some(&explored), vec![])),
        );
        let t = Instant::now();
        let fogs = Fogs::of_seen(els.iter().map(|(id, v)| (id.as_str(), v)), &eyes);
        fog += t.elapsed();
        let t = Instant::now();
        hidden = els
            .iter()
            .filter(|(id, v)| fogs.hides(id, v, false))
            .count();
        asked += t.elapsed();
    }
    println!(
        "seen on the painted fog ({} × {} squares): the fog read and laid on her view {:?} a round, \
         200 elements asked {:?} a round ({hidden} hidden)",
        ra.cols,
        ra.rows,
        fog / rounds,
        asked / rounds
    );
}
