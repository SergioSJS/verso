// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use super::*;

const BOX: Rect = [100.0, 200.0, 900.0, 800.0];

fn painted(fog: &Value) -> (Raster, Bits) {
    paint(fog, &BOX).unwrap()
}

#[test]
fn the_raster_is_eight_units_up_to_its_bound() {
    let ra = Raster::of(&BOX).unwrap();
    assert_eq!((ra.step, ra.cols, ra.rows), (8.0, 100, 75));
    let big = Raster::of(&[0.0, 0.0, 8192.0, 4000.0]).unwrap();
    assert_eq!((big.step, big.cols, big.rows), (8.0, 1024, 500));
    // Past 8,192 units a square grows: never more than 1,024 a side.
    let bigger = Raster::of(&[0.0, 0.0, 16_000.0, 300.0]).unwrap();
    assert_eq!((bigger.step, bigger.cols), (16.0, 1000));
    assert!(Raster::of(&[0.0, 0.0, 0.0, 10.0]).is_none());
    assert!(Raster::of(&[0.0, 0.0, f64::NAN, 10.0]).is_none());
}

#[test]
fn a_cover_covers_what_it_touches_and_a_reveal_only_what_it_holds_whole() {
    // A cover from 4 to 12 touches squares 0 and 1 of each axis.
    let (_, b) = painted(&json!({ "v": 1, "ops": [["rect", "cover", 4, 4, 8, 8]] }));
    assert_eq!(b.count(), 4);
    assert!(b.get(0, 0) && b.get(1, 1) && !b.get(2, 0));
    // A reveal from 4 to 20 of a covered scene holds only square 1 whole.
    let (_, b) =
        painted(&json!({ "v": 1, "base": "covered", "ops": [["rect", "reveal", 4, 4, 16, 16]] }));
    assert!(!b.get(1, 1));
    assert!(b.get(0, 0) && b.get(2, 1) && b.get(1, 2));
    assert_eq!(b.count(), 100 * 75 - 1);
    // On the squares' edges exactly: no square past them.
    let (_, b) = painted(&json!({ "v": 1, "ops": [["rect", "cover", 8, 8, 16, 8]] }));
    assert_eq!(b.count(), 2);
    let (_, b) =
        painted(&json!({ "v": 1, "base": "covered", "ops": [["rect", "reveal", 8, 8, 16, 8]] }));
    assert_eq!(b.count(), 100 * 75 - 2);
    // Later strokes win.
    let (_, b) = painted(
        &json!({ "v": 1, "ops": [["rect", "cover", 0, 0, 80, 80], ["rect", "reveal", 0, 0, 40, 80]] }),
    );
    assert_eq!(b.count(), 5 * 10);
}

#[test]
fn a_polygon_covers_its_edges_and_inside() {
    // A triangle: its hypotenuse crosses squares a reveal never holds.
    let tri = json!([0, 0, 80, 0, 0, 80]);
    let (_, cover) = painted(&json!({ "v": 1, "ops": [["poly", "cover", tri]] }));
    let (_, reveal) =
        painted(&json!({ "v": 1, "base": "covered", "ops": [["poly", "reveal", tri]] }));
    let opened = 100 * 75 - reveal.count();
    assert!(cover.get(0, 0) && cover.get(9, 0) && cover.get(0, 9));
    assert!(!cover.get(9, 9) && !cover.get(10, 0));
    // Every square opened is one the cover would cover, and fewer of them:
    // the edge's squares stay covered.
    assert!(opened < cover.count(), "{opened} {}", cover.count());
    for r in 0..12 {
        for c in 0..12 {
            if !reveal.get(c, r) {
                assert!(cover.get(c, r), "{c},{r}");
                // Whole inside: the square's far corner is under the line.
                assert!(
                    f64::from(c + 1) * 8.0 + f64::from(r + 1) * 8.0 <= 80.0 + 1e-9,
                    "{c},{r}"
                );
            }
        }
    }
    // A concave polygon (a "U"): the notch stays clear.
    let u = json!([0, 0, 80, 0, 80, 80, 56, 80, 56, 24, 24, 24, 24, 80, 0, 80]);
    let (_, b) = painted(&json!({ "v": 1, "ops": [["poly", "cover", u]] }));
    assert!(b.get(1, 8) && b.get(8, 8));
    assert!(!b.get(4, 6), "the notch");
}

#[test]
fn a_brush_covers_round_its_line() {
    let (_, b) = painted(&json!({ "v": 1, "ops": [["brush", "cover", 12, [40, 40, 200, 40]]] }));
    assert!(b.get(5, 5) && b.get(24, 5) && b.get(3, 5));
    assert!(!b.get(5, 8) && !b.get(30, 5));
    let (_, r) = painted(
        &json!({ "v": 1, "base": "covered", "ops": [["brush", "reveal", 12, [40, 40, 200, 40]]] }),
    );
    // Opened: only squares whole within 12 of the line.
    assert!(!r.get(10, 4) && !r.get(10, 5));
    assert!(r.get(10, 3) && r.get(10, 6));
    // One point is a round dab.
    let (_, d) = painted(&json!({ "v": 1, "ops": [["brush", "cover", 3, [44, 44]]] }));
    assert_eq!(d.count(), 1);
}

#[test]
fn a_fog_it_cannot_read_covers_the_scene_whole() {
    for odd in [
        json!("x"),
        json!({ "v": 2 }),
        json!({ "v": 1, "ops": [["circle", "cover", 1, 2, 3]] }),
        json!({ "v": 1, "ops": [["rect", "reveal", 1, 2, 3]] }),
        json!({ "v": 1, "ops": [["poly", "reveal", [1, 2, 3]]] }),
        json!({ "v": 1, "ops": [["brush", "reveal", -1, [1, 2]]] }),
        json!({ "v": 1, "mask": { "step": 8, "cols": 2, "rows": 2, "runs": [1, 2] } }),
    ] {
        let (_, b) = painted(&odd);
        assert_eq!(b.count(), 100 * 75, "{odd}");
    }
    // Strokes past the bound: covered whole too.
    let many: Vec<f64> = (0..MOST_NUMBERS + 2).map(|i| (i % 50) as f64).collect();
    let (_, b) = painted(&json!({ "v": 1, "ops": [["poly", "reveal", many]] }));
    assert_eq!(b.count(), 100 * 75);
    // A sense it does not know covers; a base it does not know is covered.
    let (_, b) = painted(&json!({ "v": 1, "ops": [["rect", "zap", 0, 0, 8, 8]] }));
    assert_eq!(b.count(), 1);
    let (_, b) = painted(&json!({ "v": 1, "base": "zap" }));
    assert_eq!(b.count(), 100 * 75);
}

#[test]
fn runs_go_and_come_back() {
    let (ra, b) = painted(
        &json!({ "v": 1, "base": "covered", "ops": [["rect", "reveal", 16, 16, 300, 120], ["brush", "cover", 9, [40, 40, 120, 90]]] }),
    );
    let runs = b.runs();
    assert_eq!(runs.iter().map(|n| u64::from(*n)).sum::<u64>(), 100 * 75);
    let back = Bits::from_runs(
        ra.cols,
        ra.rows,
        &runs.iter().map(|n| u64::from(*n)).collect::<Vec<_>>(),
    )
    .unwrap();
    assert_eq!(back, b);
    assert!(Bits::from_runs(2, 2, &[1, 2]).is_none());
    let s = served(&ra, &b);
    assert_eq!(s["cols"], 100);
    assert_eq!(s["step"], 8.0);
    // Never a stroke, its kind or its order.
    let text = s.to_string();
    for word in ["brush", "reveal", "cover", "ops", "base"] {
        assert!(!text.contains(word), "{word}: {text}");
    }
    // A mask flattened from these squares paints them again.
    let mask =
        json!({ "v": 1, "mask": { "step": 8, "cols": ra.cols, "rows": ra.rows, "runs": runs } });
    let (_, again) = painted(&mask);
    assert_eq!(again, b);
    // And so does the fog as a player is served it.
    let (_, served_again) = painted(&s);
    assert_eq!(served_again, b);
    assert_eq!(Bits::from_packed(ra.cols, ra.rows, &b.packed()).unwrap(), b);
    // Served bits that do not read whole: the scene covered whole.
    for odd in [json!("x"), json!("eJzLSM3JyQcABiwCFQ==")] {
        let mut bad = s.clone();
        bad["bits"] = odd;
        assert_eq!(painted(&bad).1.count(), 100 * 75);
    }
}

#[test]
fn deltas_say_only_the_new_squares() {
    let mut seen = Bits::new(100, 75, false);
    let mut now = Bits::new(100, 75, false);
    now.fill(3, 10, 12, true);
    assert_eq!(seen.or_new(&now), vec![310, 311, 312]);
    assert!(seen.or_new(&now).is_empty());
    let mut fog = Bits::new(100, 75, true);
    fog.clear_where(&seen);
    assert_eq!(fog.count(), 100 * 75 - 3);
}

fn scene(fog: Value) -> SceneFog {
    let el = json!({ "id": "s", "x": 100, "y": 200, "width": 800, "height": 600,
        "customData": { "canvas": { "id": "s", "type": "group", "verso": { "scene": { "map": "m", "fog": fog } } } } });
    scene_fog_of("s", &el).unwrap()
}

#[test]
fn an_element_is_tested_on_its_shape() {
    // Covered: the scene's right half.
    let s = scene(json!({ "v": 1, "ops": [["rect", "cover", 400, 0, 400, 600]] }));
    let fogs = Fogs { scenes: vec![s] };
    let line = |pts: Value| json!({ "id": "l", "type": "line", "x": 150, "y": 250, "width": 400, "height": 400, "strokeWidth": 2, "points": pts });
    // A diagonal line whose box reaches into the fog, the line itself not.
    assert!(!fogs.hides("l", &line(json!([[0, 0], [300, 20], [340, 400]])), false));
    assert!(fogs.hides("l", &line(json!([[0, 0], [400, 400]])), false));
    // A box on the clear side, and one across the edge.
    let card = |x: f64, angle: f64| json!({ "id": "c", "type": "rectangle", "x": x, "y": 300, "width": 100, "height": 100, "angle": angle });
    assert!(!fogs.hides("c", &card(300.0, 0.0), false));
    assert!(fogs.hides("c", &card(420.0, 0.0), false));
    // Turned, its corner reaches the fog.
    assert!(fogs.hides("c", &card(392.0, 0.7), false));
    // An arrow's head reaches past its points.
    let arrow = json!({ "id": "a", "type": "arrow", "x": 300, "y": 400, "width": 190, "height": 0, "points": [[0, 0], [190, 0]] });
    assert!(fogs.hides("a", &arrow, false));
    // Outside the scene: nothing to do with its fog.
    assert!(!fogs.hides("c", &card(2000.0, 0.0), false));
}

#[test]
fn the_map_is_withheld_and_ones_own_token_and_the_scene_are_not() {
    let s = scene(json!({ "v": 1, "ops": [["rect", "cover", 400, 0, 400, 600]] }));
    let fogs = Fogs { scenes: vec![s] };
    let map =
        json!({ "id": "m", "type": "embeddable", "x": 100, "y": 200, "width": 100, "height": 100 });
    assert!(fogs.hides("m", &map, false));
    let token =
        json!({ "id": "t", "type": "embeddable", "x": 700, "y": 400, "width": 50, "height": 50 });
    assert!(fogs.hides("t", &token, false));
    assert!(!fogs.hides("t", &token, true));
    let own = json!({ "id": "s", "x": 100, "y": 200, "width": 800, "height": 600 });
    assert!(!fogs.hides("s", &own, false));
    // No place: an edge goes with its ends; anything else is withheld.
    let edge = json!({ "id": "e", "customData": { "canvas": { "id": "e", "fromNode": "a", "toNode": "b" } } });
    assert!(!fogs.hides("e", &edge, false));
    assert!(fogs.hides("z", &json!({ "id": "z" }), false));
    // A file's node, wrapped as `entries_of_canvas` does: its node's place.
    let node = json!({ "id": "n", "type": "embeddable", "customData": { "canvas": { "id": "n", "type": "text", "x": 700, "y": 300, "width": 20, "height": 20 } } });
    assert!(fogs.hides("n", &node, false));
}

#[test]
fn a_scene_wholly_clear_is_no_fogged_scene() {
    let clear =
        scene(json!({ "v": 1, "base": "covered", "ops": [["rect", "reveal", 0, 0, 800, 600]] }));
    assert!(!clear.covers());
    let el = json!({ "id": "s", "x": 100, "y": 200, "width": 800, "height": 600,
        "customData": { "canvas": { "id": "s", "type": "group", "verso": { "scene": { "fog": { "v": 1 } } } } } });
    assert!(Fogs::of([("s", &el)].into_iter()).is_empty());
}

#[test]
fn a_raster_is_painted_once_per_fog_and_box() {
    let fog = json!({ "v": 1, "ops": [["rect", "cover", 1, 1, 9, 9], ["zq-once", 1]] });
    let a = raster_of(&fog, &BOX).unwrap();
    let b = raster_of(&fog, &BOX).unwrap();
    assert!(Arc::ptr_eq(&a, &b));
    let c = raster_of(&fog, &[100.0, 200.0, 900.0, 801.0]).unwrap();
    assert!(!Arc::ptr_eq(&a, &c));
}

#[test]
fn an_explored_area_is_kept_and_told_in_a_few_bytes() {
    let mut seen = Bits::new(1024, 1024, false);
    let mut room = Bits::new(1024, 1024, false);
    for r in 100..140 {
        room.fill(r, 200, 260, true);
    }
    let new = seen.or_new(&room);
    assert_eq!(new.len(), 40 * 61);
    let kept = seen.rle();
    assert!(kept.len() < 200, "{}", kept.len());
    assert_eq!(Bits::from_rle(1024, 1024, &kept).unwrap(), seen);
    assert!(Bits::from_rle(1024, 1024, &kept[..kept.len() - 1]).is_none());
    let told = delta_bytes(&new);
    assert!(told.len() < new.len() + 50, "{}", told.len());
    assert_eq!(delta_of(&told).unwrap(), new);
    // A token's step: a column of eight new squares, under twenty bytes.
    let mut step = room.clone();
    for r in 100..108 {
        step.fill(r, 261, 261, true);
    }
    let fresh = seen.or_new(&step);
    assert_eq!(fresh.len(), 8);
    assert!(
        delta_bytes(&fresh).len() < 20,
        "{}",
        delta_bytes(&fresh).len()
    );
    assert!(delta_of(&[0x80]).is_none());
}
