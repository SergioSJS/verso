// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Solo play measured (ADR 0121 item 10, with no server): one explore call
//! end to end — the window's elements read, the walls, the party's sight,
//! the memory, the squares encoded and the memory's bytes made — on the
//! test world's scene (2,048 × 1,536, 40 walls, 5 tokens) and on T12's
//! dungeon (4,000 walls). Run with
//! `cargo test -p verso-core --release --test board_solo -- --ignored --nocapture`.

use std::time::{Duration, Instant};

use serde_json::{Value, json};
use verso_core::board_solo::{Ask, Elements, Memory, view};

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

fn scene(w: f64, h: f64, cell: f64, segs: Vec<Value>) -> Value {
    let node = json!({ "id": "cena", "type": "group", "x": 0, "y": 0, "width": w, "height": h,
        "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": cell, "distance": 1.5 },
            "walls": { "version": 1, "segments": segs }, "vision": {} } } });
    json!({ "id": "cena", "type": "frame", "x": 0, "y": 0, "width": w, "height": h,
        "customData": { "canvas": node } })
}

fn token(id: &str, x: f64, y: f64, cell: f64, tok: Value) -> Value {
    let node = json!({ "id": id, "type": "file", "file": format!("Mundo/{id}.md"),
        "x": x, "y": y, "width": cell, "height": cell, "verso": { "token": tok } });
    json!({ "id": id, "type": "rectangle", "x": x, "y": y, "width": cell, "height": cell,
        "customData": { "canvas": node } })
}

/// The test world: three rooms, two shut doors, pillars to 40 walls.
fn world_walls() -> Vec<Value> {
    let mut segs = vec![
        json!({ "id": "n", "line": [0, 0, 2048, 0] }),
        json!({ "id": "s", "line": [0, 1536, 2048, 1536] }),
        json!({ "id": "w", "line": [0, 0, 0, 1536] }),
        json!({ "id": "e", "line": [2048, 0, 2048, 1536] }),
        json!({ "id": "ab1", "line": [1024, 0, 1024, 320] }),
        json!({ "id": "ab2", "line": [1024, 448, 1024, 768] }),
        json!({ "id": "dab", "line": [1024, 320, 1024, 448], "door": {} }),
        json!({ "id": "c1", "line": [0, 768, 448, 768] }),
        json!({ "id": "c2", "line": [576, 768, 2048, 768] }),
        json!({ "id": "dc", "line": [448, 768, 576, 768], "door": {} }),
    ];
    let mut k = 0;
    while segs.len() < 40 {
        let (x, y) = (
            1200.0 + f64::from(k % 6) * 128.0,
            900.0 + f64::from(k / 6) * 160.0,
        );
        for l in [
            [x, y, x + 24.0, y],
            [x + 24.0, y, x + 24.0, y + 24.0],
            [x + 24.0, y + 24.0, x, y + 24.0],
            [x, y + 24.0, x, y],
        ] {
            segs.push(json!({ "id": format!("p{}", segs.len()), "line": l }));
        }
        k += 1;
    }
    segs
}

/// T12's dungeon (`tests/board_vision.rs`): 100 × 100 cells of 70, rooms
/// walled cell by cell, 180 doors, a pillar of 16 sides in each room,
/// debris to 4,000 segments.
fn dungeon_walls() -> Vec<Value> {
    const CELL: f64 = 70.0;
    let mut segs: Vec<Value> = Vec::new();
    let push = |line: [f64; 4], door: bool, segs: &mut Vec<Value>| {
        let mut s = json!({ "id": format!("w{}", segs.len()), "line": line });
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
    segs
}

/// `steps` explore calls, the party's first token one cell further each
/// step: the first call's time, the mean and worst of the others, and the
/// mean bytes of the answer's squares and of the memory kept.
fn walk(
    name: &str,
    sc: &Value,
    others: &[Value],
    lead: impl Fn(u32) -> Value,
    steps: u32,
) -> Option<String> {
    let mut m = Memory::default();
    let (mut total, mut worst, mut first) = (Duration::ZERO, Duration::ZERO, Duration::ZERO);
    let (mut squares, mut kept) = (0_usize, 0_usize);
    for i in 0..steps {
        let mut els = vec![sc.clone(), lead(i)];
        els.extend(others.iter().cloned());
        let text = Value::Array(els).to_string();
        let t = Instant::now();
        let read = Elements::of(&text).ok()?;
        let v = view(&read, "cena", Ask::Explore, &mut m).ok()?;
        let (covered, sight) = (v.covered_text(), v.sight_text());
        let bytes = if v.wrote { m.to_bytes() } else { Vec::new() };
        let dt = t.elapsed();
        squares += covered.len() + sight.len();
        kept += bytes.len();
        if i == 0 {
            first = dt;
        } else {
            total += dt;
            worst = worst.max(dt);
        }
    }
    let n = steps - 1;
    Some(format!(
        "{name}: first call {first:?}; then {:?} mean ({worst:?} worst) a call; squares {} bytes, memory {} bytes",
        total / n,
        squares / steps as usize,
        kept / steps as usize,
    ))
}

#[test]
#[ignore = "a measurement, run by hand"]
fn measured_one_explore_call_end_to_end() {
    // The test world: Ana walking, Bia, two goblins and the skeleton.
    let sc = scene(2048.0, 1536.0, 64.0, world_walls());
    let others = vec![
        token("bia", 320.0, 448.0, 64.0, json!({ "size": 1 })),
        token(
            "gob1",
            704.0,
            320.0,
            64.0,
            json!({ "size": 1, "name": "Goblin" }),
        ),
        token(
            "gob2",
            1536.0,
            320.0,
            64.0,
            json!({ "size": 1, "name": "Goblin" }),
        ),
        token(
            "esq",
            1024.0,
            1152.0,
            64.0,
            json!({ "size": 1, "name": "Esqueleto" }),
        ),
    ];
    let text_len = Value::Array(vec![sc.clone()]).to_string().len();
    println!("test world: the scene's element {text_len} bytes");
    let ana = |i: u32| {
        token(
            "ana",
            64.0 * f64::from(1 + i % 14),
            192.0,
            64.0,
            json!({ "size": 1 }),
        )
    };
    println!(
        "  unlimited: {}",
        walk("test world", &sc, &others, ana, 200).unwrap()
    );

    // The dungeon: the party of two walking a row of rooms, three others.
    let sc = scene(7000.0, 7000.0, 70.0, dungeon_walls());
    let text_len = Value::Array(vec![sc.clone()]).to_string().len();
    println!("dungeon: the scene's element {text_len} bytes");
    for range in [Some(12.0 * 1.5), None] {
        let vision = range.map_or(
            json!({ "size": 1 }),
            |r| json!({ "size": 1, "vision": { "range": r } }),
        );
        let others = vec![
            token("bia", 70.0 * 3.0, 70.0 * 6.0, 70.0, vision.clone()),
            token(
                "gob1",
                70.0 * 8.0,
                70.0 * 5.0,
                70.0,
                json!({ "size": 1, "name": "Goblin" }),
            ),
            token(
                "gob2",
                70.0 * 25.0,
                70.0 * 5.0,
                70.0,
                json!({ "size": 1, "name": "Goblin" }),
            ),
            token(
                "esq",
                70.0 * 45.0,
                70.0 * 25.0,
                70.0,
                json!({ "size": 1, "name": "Esqueleto" }),
            ),
        ];
        let lead = |i: u32| {
            token(
                "ana",
                70.0 * f64::from(1 + i % 98),
                70.0 * 5.0,
                70.0,
                vision.clone(),
            )
        };
        let label = range.map_or("unlimited".to_owned(), |_| "12 cells".to_owned());
        println!(
            "  {label}: {}",
            walk("dungeon", &sc, &others, lead, 200).unwrap()
        );
    }
}
