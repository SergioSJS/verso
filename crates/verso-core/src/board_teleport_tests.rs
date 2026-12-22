// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The teleport's landing (ADR 0121 item 21, step T14): the shared vectors
//! (`board_teleport_vectors.json`, the window's mirror reads them too), the
//! points read with the scene (also through `scene_cache`), and a
//! measurement at 4,000 walls (a measured size, not a bound) and 200 points.

use serde_json::{Value, json};

use super::*;
use crate::board_move::{Play, judge_move, rect_of};

const VECTORS: &str = include_str!("board_teleport_vectors.json");

/// The landing of a move that comes from off the board, nobody at the far
/// end.
fn landing(s: &[Scene], to: &Rect, cells: f64) -> Option<Landing> {
    landing_after(s, &[-9e6, -9e6, -8e6, -8e6], to, cells, &Ground::BARE)
}

fn vectors() -> Value {
    serde_json::from_str(VECTORS).unwrap()
}

fn scenes(v: &Value) -> Vec<Scene> {
    v["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(Scene::of_node)
        .collect()
}

fn rect(v: &Value) -> Rect {
    let n: Vec<f64> = v
        .as_array()
        .unwrap()
        .iter()
        .map(|x| x.as_f64().unwrap())
        .collect();
    [n[0], n[1], n[2], n[3]]
}

#[test]
fn the_shared_vectors_land_where_they_say() {
    let v = vectors();
    let s = scenes(&v);
    for sc in &s {
        assert_eq!(
            sc.points.len() as u64,
            v["points"][&sc.id].as_u64().unwrap(),
            "{}",
            sc.id
        );
    }
    for case in v["cases"].as_array().unwrap() {
        let name = case["name"].as_str().unwrap();
        let cells = case["cells"].as_f64().unwrap_or(1.0);
        let got = landing(&s, &rect(&case["to"]), cells);
        match case["landing"].as_object() {
            None => assert_eq!(got, None, "{name}"),
            Some(want) => {
                let got = got.unwrap_or_else(|| panic!("{name}: no landing"));
                assert_eq!(got.point, want["point"], "{name}");
                assert_eq!(got.to, want["to"], "{name}");
                assert_eq!(got.scene, want["scene"], "{name}");
                assert_eq!(got.shown, want["shown"], "{name}");
                let r = rect(&want["rect"]);
                let rect = got.rect.unwrap_or_else(|| panic!("{name}: no room"));
                for (g, w) in rect.iter().zip(r) {
                    assert!((g - w).abs() < 1e-9, "{name}: {rect:?}");
                }
            }
        }
    }
}

#[test]
fn points_are_read_relative_to_the_scene_and_hidden_unless_shown() {
    let v = vectors();
    let s = scenes(&v);
    let b = s.iter().find(|x| x.id == "s-b").unwrap();
    let p = &b.points[0];
    assert_eq!(p.at, [1595.0, 595.0]);
    assert_eq!(p.to.as_deref(), Some("tp-a1"));
    assert!(!p.shown);
    let a = s.iter().find(|x| x.id == "s-a").unwrap();
    assert!(a.points[0].shown);
    assert!(a.points.iter().all(|p| !p.id.starts_with("zq")));
    // A scene of more than the bound reads the first POINTS_MOST.
    let many: Vec<Value> = (0..POINTS_MOST + 5)
        .map(|i| json!({ "id": format!("p{i}"), "at": [i, 0] }))
        .collect();
    let big = points_of(Some(&json!({ "teleports": many })), 0.0, 0.0);
    assert_eq!(big.len(), POINTS_MOST);
    assert!(points_of(Some(&json!({ "teleports": "zq" })), 0.0, 0.0).is_empty());
    assert!(points_of(None, 0.0, 0.0).is_empty());
}

#[test]
fn the_kept_scene_holds_its_points() {
    let v = vectors();
    let n = &v["nodes"][1];
    let el = json!({ "id": "s-b", "type": "frame", "x": 1000, "y": 0, "width": 700, "height": 700,
        "customData": { "canvas": n } })
    .to_string();
    let kept = crate::scene_cache::scene_of_entry(&el).unwrap();
    assert_eq!(kept.points.len(), 3);
    assert_eq!(kept.points[0].at, [1595.0, 595.0]);
}

#[test]
fn a_move_taken_then_landed_never_lands_again_on_arrival() {
    // The judge first (walls still block on the way to a point), then the
    // landing; the arrival is the teleport's own write, not a move.
    let mut v = vectors();
    v["nodes"][0]["verso"]["scene"]["walls"] =
        json!({ "version": 1, "segments": [{ "id": "w", "line": [175, 0, 175, 700] }] });
    let s = scenes(&v);
    // From east of the wall onto tp-a1 west of it: blocked, no teleport.
    let from = rect_of(210.0, 70.0, 70.0, 70.0);
    let to = rect_of(70.0, 70.0, 70.0, 70.0);
    assert!(judge_move(&s, &from, &to, &Play::FILE).is_err());
    // From beside it, on the same side: taken, and it lands at tp-b1.
    let from = rect_of(70.0, 140.0, 70.0, 70.0);
    assert!(judge_move(&s, &from, &to, &Play::FILE).is_ok());
    let l = landing(&s, &to, 1.0).unwrap();
    assert_eq!(l.to, "tp-b1");
    // The arrival is no move: standing on tp-b1, nothing fires.
    let (at, bare) = (l.rect.unwrap(), &Ground::BARE);
    assert_eq!(landing_after(&s, &at, &at, 1.0, bare), None);
    assert_eq!(landing_after(&s, &from, &to, 1.0, bare), Some(l));
}

/// The maintainer's case of 2026-11-19: his own scene of small cells, a
/// copy of the Torre with cells three times bigger, a teleport between
/// them. The token arrives at its size in cells there — three times wider
/// and taller —, centred on the far point; and back, at its first size.
#[test]
fn a_teleport_into_bigger_cells_lands_the_token_bigger_centred_on_the_point() {
    let board = json!({ "nodes": [
        { "id": "s-small", "type": "group", "x": 0, "y": 0, "width": 500, "height": 500,
          "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 50 },
            "teleports": [{ "id": "tp-s", "at": [225, 225], "to": "tp-t" }] } } },
        { "id": "s-torre", "type": "group", "x": 1000, "y": 0, "width": 3000, "height": 3000,
          "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 150, "origin": [0, 0] },
            "teleports": [{ "id": "tp-t", "at": [975, 975], "to": "tp-s" }] } } }
    ] });
    let s = scenes(&board);
    // One cell, 50 × 50, stepped onto tp-s.
    let from = rect_of(150.0, 200.0, 50.0, 50.0);
    let to = rect_of(200.0, 200.0, 50.0, 50.0);
    let l = landing_after(&s, &from, &to, 1.0, &Ground::BARE).unwrap();
    assert_eq!(l.scene, "s-torre");
    let r = l.rect.unwrap();
    assert_eq!(r, [1900.0, 900.0, 2050.0, 1050.0]);
    let (w, h) = (r[2] - r[0], r[3] - r[1]);
    assert_eq!((w, h), (150.0, 150.0), "three times its 50 × 50");
    assert_eq!(
        [(r[0] + r[2]) / 2.0, (r[1] + r[3]) / 2.0],
        [1975.0, 975.0],
        "centred on the far point"
    );
    // A token of two cells: 300 × 300 there, its corner on a cell's corner.
    let two = landing(&s, &rect_of(175.0, 175.0, 100.0, 100.0), 2.0).unwrap();
    assert_eq!(two.rect, Some([1900.0, 900.0, 2200.0, 1200.0]));
    // Back from the Torre: one cell of 50 again, on tp-s.
    let back = landing(&s, &rect_of(1900.0, 900.0, 150.0, 150.0), 1.0).unwrap();
    assert_eq!(back.rect, Some([200.0, 200.0, 250.0, 250.0]));
}

/// A scene's cell as a token reads it: *Sem grade* keeps its scale and
/// does not snap; no grid, or a grid the window would not read, is 70.
#[test]
fn a_scene_cell_is_its_grid_or_seventy() {
    let c = |g: Value| cell_of(Some(&json!({ "grid": g })), 100.0, 10.0);
    assert_eq!(
        c(json!({ "type": "square", "size": 64, "origin": [8, 4] })),
        Cell {
            size: 64.0,
            size_y: 64.0,
            angle: 0.0,
            square: Some([108.0, 14.0])
        }
    );
    assert_eq!(
        c(json!({ "type": "square", "size": 120, "shown": false, "snap": false })),
        Cell {
            size: 120.0,
            size_y: 120.0,
            angle: 0.0,
            square: None
        }
    );
    assert_eq!(
        c(json!({ "type": "hex-flat", "size": 90 })),
        Cell {
            size: 90.0,
            size_y: 90.0,
            angle: 0.0,
            square: None
        }
    );
    for bad in [
        json!({ "type": "zq", "size": 64 }),
        json!({ "type": "square", "size": 2 }),
        json!("zq"),
    ] {
        assert_eq!(
            c(bad),
            Cell {
                size: NO_GRID_CELL,
                size_y: NO_GRID_CELL,
                angle: 0.0,
                square: None
            }
        );
    }
    assert_eq!(cell_of(None, 0.0, 0.0).size, NO_GRID_CELL);
    // A Sem grade scene of 120: a token lands 120 wide, centred, unsnapped.
    let sem = Cell {
        size: 120.0,
        size_y: 120.0,
        angle: 0.0,
        square: None,
    };
    assert_eq!(
        box_in(&sem, [1000.0, 1000.0], 1.0),
        [940.0, 940.0, 1060.0, 1060.0]
    );
    // The token's size in cells, as the window reads it.
    assert!(
        (token_cells(&json!({ "verso": { "token": { "size": 3 } } })) - 3.0).abs() < f64::EPSILON
    );
    assert!(
        (token_cells(&json!({ "verso": { "token": { "size": 99 } } })) - 8.0).abs() < f64::EPSILON
    );
    assert!((token_cells(&json!({ "verso": { "token": {} } })) - 1.0).abs() < f64::EPSILON);
}

/// A token of ½ or ¼ of a cell (the maintainer's decision of 2026-11-26):
/// read as the window reads it (`token.ts`, `sizeOf`), never refused nor
/// rewritten; under one cell the nearest of ¼, ½ and 1, halfway going up.
#[test]
fn a_token_under_one_cell_is_a_half_or_a_quarter() {
    let read = |v: Value| token_cells(&json!({ "verso": { "token": { "size": v } } }));
    for (given, want) in [
        (json!(0.5), 0.5),
        (json!(0.25), 0.25),
        (json!(0.3), 0.25),
        (json!(0.01), 0.25),
        (json!(0.375), 0.5),
        (json!(0.6), 0.5),
        (json!(0.75), 1.0),
        (json!(0.9), 1.0),
        (json!(1.4), 1.0),
        (json!(2.5), 3.0),
        (json!(0), 1.0),
        (json!(-0.5), 1.0),
        (json!("0.5"), 1.0),
    ] {
        assert!((read(given.clone()) - want).abs() < f64::EPSILON, "{given}");
    }
    // Its box: that share of the cell, on the corner of one of the cell's
    // quarters (½) or sixteenths (¼) nearest; a hex grid's, centred.
    let sq = Cell {
        size: 70.0,
        size_y: 70.0,
        angle: 0.0,
        square: Some([0.0, 0.0]),
    };
    assert_eq!(box_in(&sq, [100.0, 100.0], 0.5), [70.0, 70.0, 105.0, 105.0]);
    assert_eq!(
        box_in(&sq, [120.0, 100.0], 0.5),
        [105.0, 70.0, 140.0, 105.0]
    );
    assert_eq!(box_in(&sq, [80.0, 130.0], 0.25), [70.0, 122.5, 87.5, 140.0]);
    let hex = Cell {
        size: 80.0,
        size_y: 80.0,
        angle: 0.0,
        square: None,
    };
    assert_eq!(
        box_in(&hex, [200.0, 200.0], 0.5),
        [180.0, 180.0, 220.0, 220.0]
    );
    // Its cell's parts on a square grid only, and only under one cell.
    assert_eq!(snap_cell(&sq, 0.25).size, 17.5);
    assert_eq!(snap_cell(&sq, 2.0), sq);
    assert_eq!(snap_cell(&hex, 0.5), hex);
}

/// A stretched or turned grid (`sizeY`, `angle`; A11 of 2026-11-19), read
/// as the window reads it: a token's box is its cells of `size` wide and of
/// `sizeY` high; on a square grid not turned its corner goes to a cell's
/// corner, turned its centre to the centre of its cell (to the hundredth).
#[test]
fn a_stretched_or_turned_grid_lands_a_token_on_its_cells() {
    let c = |g: Value| cell_of(Some(&json!({ "grid": g })), 100.0, 10.0);
    assert_eq!(
        c(json!({ "type": "square", "size": 50, "sizeY": 30, "angle": 15, "origin": [8, 4] })),
        Cell {
            size: 50.0,
            size_y: 30.0,
            angle: 15.0,
            square: Some([108.0, 14.0])
        }
    );
    let read = |more: Value| {
        let mut g = json!({ "type": "square", "size": 50 });
        for (k, v) in more.as_object().unwrap() {
            g[k] = v.clone();
        }
        c(g)
    };
    let eq = |a: f64, b: f64| (a - b).abs() < 1e-12;
    assert!(eq(read(json!({ "angle": 120 })).angle, 90.0));
    assert!(eq(read(json!({ "angle": -200 })).angle, -90.0));
    assert!(eq(read(json!({ "angle": "zq" })).angle, 0.0));
    assert!(eq(read(json!({ "sizeY": 1 })).size_y, MIN_CELL));
    assert!(eq(read(json!({ "sizeY": 99999 })).size_y, MAX_CELL));
    assert!(eq(read(json!({ "sizeY": "zq" })).size_y, 50.0));
    assert!(eq(read(json!({ "sizeY": 50.0004 })).size_y, 50.0));
    // Stretched: corner to corner, 50 across and 30 down.
    let st = Cell {
        size: 50.0,
        size_y: 30.0,
        angle: 0.0,
        square: Some([0.0, 0.0]),
    };
    assert_eq!(
        box_in(&st, [260.0, 320.0], 1.0),
        [250.0, 300.0, 300.0, 330.0]
    );
    assert_eq!(
        box_in(&st, [260.0, 320.0], 2.0),
        [200.0, 300.0, 300.0, 360.0]
    );
    // Turned a quarter: centred on the centre of the cell the point is in.
    let tu = Cell {
        size: 100.0,
        size_y: 100.0,
        angle: 90.0,
        square: Some([0.0, 0.0]),
    };
    assert_eq!(box_in(&tu, [30.0, 60.0], 1.0), [0.0, 0.0, 100.0, 100.0]);
    // A stretched hex: its cells' width and height, centred where it lands.
    let hx = Cell {
        size: 80.0,
        size_y: 60.0,
        angle: -20.0,
        square: None,
    };
    assert_eq!(
        box_in(&hx, [200.0, 200.0], 2.0),
        [120.0, 140.0, 280.0, 260.0]
    );
}

/// The landing at a measured size: a scene of 4,000 walls and 200 points, read
/// once, then a one-cell move judged and its landing asked. Run with
/// `cargo test -p verso-core --release --lib board_teleport -- --ignored --nocapture`.
#[test]
#[ignore = "a measurement, run by hand"]
fn measured_landing_at_four_thousand_walls_and_two_hundred_points() {
    let segs: Vec<Value> = (0..4000)
        .map(|i| {
            let (cx, cy) = (
                f64::from(i % 63) * 110.0 + 5.0,
                f64::from(i / 63) * 110.0 + 5.0,
            );
            json!({ "id": format!("w{i}"), "line": [cx, cy, cx + 60.0, cy + 30.0] })
        })
        .collect();
    let pts: Vec<Value> = (0..200)
        .map(|i| {
            json!({ "id": format!("tp-{i}"), "at": [f64::from(i % 20) * 350.0 + 35.0, f64::from(i / 20) * 700.0 + 35.0],
                "to": format!("tp-{}", (i + 1) % 200) })
        })
        .collect();
    let node = json!({ "id": "s", "x": 0, "y": 0, "width": 7000, "height": 7000,
        "verso": { "scene": { "version": 1, "walls": { "version": 1, "segments": segs }, "teleports": pts } } });
    let text = node.to_string();
    let n = 500;
    let t = std::time::Instant::now();
    let mut scene = None;
    for _ in 0..n {
        scene = Scene::of_node(&node);
    }
    let read = t.elapsed() / n;
    let s = vec![scene.unwrap()];
    assert_eq!(s[0].points.len(), 200);
    let reps = 20_000_u32;
    let t = std::time::Instant::now();
    let mut fired = 0;
    for i in 0..reps {
        let x = f64::from(i % 50) * 70.0;
        if landing(&s, &rect_of(x, 0.0, 70.0, 70.0), 1.0).is_some() {
            fired += 1;
        }
    }
    let land = t.elapsed() / reps;
    let t = std::time::Instant::now();
    for i in 0..reps {
        let x = f64::from(i % 50) * 110.0 + 70.0;
        let to = rect_of(x + 70.0, 3000.0, 70.0, 70.0);
        if judge_move(&s, &rect_of(x, 3000.0, 70.0, 70.0), &to, &Play::FILE).is_ok() {
            let _ = landing(&s, &to, 1.0);
        }
    }
    let both = t.elapsed() / reps;
    println!(
        "4,000 walls + 200 points ({} bytes): read into the scene {read:?}; a landing asked {land:?} \
         ({fired} of {reps} fired); a one-cell move judged and its landing asked {both:?}",
        text.len()
    );
}
