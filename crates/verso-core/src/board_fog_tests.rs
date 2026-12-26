// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use super::*;

const BOX: Rect = [100.0, 200.0, 900.0, 800.0];

/// The squares of a fog written as T11a's form (`base` and `ops`), painted
/// as the items it would be: `base: "covered"` a first `["all", "cover"]`.
fn painted(fog: &Value) -> (Raster, Bits) {
    let mut ops: Vec<Value> = Vec::new();
    if fog["base"] == "covered" {
        ops.push(json!(["all", "cover"]));
    }
    ops.extend(fog["ops"].as_array().cloned().unwrap_or_default());
    let strokes: Vec<Stroke> = ops.iter().map(|o| stroke_of(o).unwrap().0).collect();
    let refs: Vec<&Stroke> = strokes.iter().collect();
    paint(None, &refs, &BOX).unwrap()
}

/// A fog item of the scene `scene`: id, order, stroke.
fn item(id: &str, scene: &str, n: i64, op: Value) -> Value {
    json!({ "id": id, "type": "rectangle", "x": 0, "y": 0, "width": 1, "height": 1, "version": 1, "versionNonce": 1,
        "locked": true, "opacity": 0, "customData": { "verso": { "fog": { "of": scene, "n": n, "op": op } } } })
}

/// The scene "s" at `BOX`, as the room holds its node.
fn scene_el(fog: Option<Value>) -> Value {
    let mut scene = json!({ "map": "m" });
    if let Some(f) = fog {
        scene["fog"] = f;
    }
    json!({ "id": "s", "x": 100, "y": 200, "width": 800, "height": 600,
        "customData": { "canvas": { "id": "s", "type": "group", "verso": { "scene": scene } } } })
}

/// The covered squares of scene "s" with `items` beside it (none: no fog),
/// its map card "m" on the board (a scene naming a map that is not there
/// is a copy made outside the window, covered whole: `board_scene_copy`).
fn of_items(start: Option<Value>, items: &[Value]) -> Option<Bits> {
    let s = scene_el(start);
    let m = json!({ "id": "m", "x": 100, "y": 200, "width": 800, "height": 600,
        "customData": { "canvas": { "id": "m", "type": "file", "file": "mapa.png" } } });
    let all: Vec<(&str, &Value)> = [("s", &s), ("m", &m)]
        .into_iter()
        .chain(items.iter().map(|i| (i["id"].as_str().unwrap(), i)))
        .collect();
    Fogs::of(all.into_iter())
        .scenes
        .first()
        .map(|f| f.made.bits.clone())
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
fn an_item_it_cannot_read_covers_the_scene_whole() {
    let all = 100 * 75;
    for odd in [
        json!(["circle", "cover", 1, 2, 3]),
        json!(["rect", "reveal", 1, 2, 3]),
        json!(["poly", "reveal", [1, 2, 3]]),
        json!(["brush", "reveal", -1, [1, 2]]),
        json!(["all"]),
        json!("x"),
    ] {
        let bad = item("i2", "s", 2, odd.clone());
        let reveal = item("i1", "s", 1, json!(["all", "reveal"]));
        assert_eq!(
            of_items(None, &[reveal, bad]).unwrap().count(),
            all,
            "{odd}"
        );
    }
    // An item with no order: covered whole too.
    let mut no_n = item("i1", "s", 1, json!(["rect", "reveal", 0, 0, 8, 8]));
    no_n["customData"]["verso"]["fog"]
        .as_object_mut()
        .unwrap()
        .remove("n");
    assert_eq!(of_items(None, &[no_n]).unwrap().count(), all);
    // An item that names no scene covers every scene of the board.
    let mut lost = item("i1", "s", 1, json!(["rect", "reveal", 0, 0, 8, 8]));
    lost["customData"]["verso"]["fog"]["of"] = json!(7);
    assert_eq!(of_items(None, &[lost]).unwrap().count(), all);
    // An item of another scene: nothing to do with this one.
    let other = item("i1", "zz", 1, json!(["all", "cover"]));
    assert!(of_items(None, &[other]).is_none());
    // Strokes past the bound, summed over the scene's items: covered whole.
    let half: Vec<f64> = (0..MOST_NUMBERS / 2 + 2).map(|i| (i % 50) as f64).collect();
    let a = item("a", "s", 1, json!(["poly", "reveal", half]));
    let b = item("b", "s", 2, json!(["poly", "reveal", half]));
    assert_eq!(
        of_items(None, std::slice::from_ref(&a)),
        None,
        "one alone reveals nothing covered"
    );
    assert_eq!(of_items(None, &[a, b]).unwrap().count(), all);
    // A sense it does not know covers.
    let zap = item("i1", "s", 1, json!(["rect", "zap", 0, 0, 8, 8]));
    assert_eq!(of_items(None, &[zap]).unwrap().count(), 1);
}

#[test]
fn a_fog_kept_in_the_scenes_node_by_t11a_covers_it_whole() {
    let all = 100 * 75;
    for old in [
        json!({ "v": 1, "ops": [["rect", "cover", 0, 0, 8, 8]] }),
        json!({ "v": 1, "base": "clear" }),
        json!(null),
        json!("x"),
    ] {
        assert_eq!(
            of_items(Some(old.clone()), &[]).unwrap().count(),
            all,
            "{old}"
        );
        // The game master reveals on it as on a scene covered all.
        let r = item("i1", "s", 1, json!(["rect", "reveal", 0, 0, 16, 16]));
        assert_eq!(of_items(Some(old), &[r]).unwrap().count(), all - 4);
    }
}

#[test]
fn items_paint_in_their_order_and_the_rooms_rule_picks_a_version() {
    let cover = item("b", "s", 1, json!(["rect", "cover", 0, 0, 80, 80]));
    let reveal = item("a", "s", 2, json!(["rect", "reveal", 0, 0, 40, 80]));
    // In whatever order they come, `n` orders them.
    assert_eq!(
        of_items(None, &[reveal.clone(), cover.clone()])
            .unwrap()
            .count(),
        50
    );
    // The same `n`: the id orders them ("a" first, then "b" covers it all).
    let mut tie = reveal.clone();
    tie["customData"]["verso"]["fog"]["n"] = json!(1);
    assert_eq!(of_items(None, &[tie, cover.clone()]).unwrap().count(), 100);
    // An item deleted paints nothing.
    let mut gone = reveal.clone();
    gone["isDeleted"] = json!(true);
    gone["version"] = json!(2);
    assert_eq!(
        of_items(None, &[cover.clone(), gone.clone()])
            .unwrap()
            .count(),
        100
    );
    // Two versions of one id: the higher wins, whatever the order.
    assert_eq!(
        of_items(None, &[cover.clone(), reveal.clone(), gone.clone()])
            .unwrap()
            .count(),
        100
    );
    assert_eq!(of_items(None, &[cover, gone, reveal]).unwrap().count(), 100);
    // No item and no fog: no fogged scene; "reveal all" last: none either.
    assert!(of_items(None, &[]).is_none());
    let all = item("z", "s", 9, json!(["all", "reveal"]));
    let c = item("y", "s", 1, json!(["all", "cover"]));
    assert!(of_items(None, &[c, all]).is_none());
}

#[test]
fn a_stroke_more_is_laid_on_the_kept_squares_as_painting_all_again_would() {
    let rect = [5000.0, 5000.0, 5800.0, 5600.0];
    let mut items: Vec<Item> = Vec::new();
    let push = |items: &mut Vec<Item>, n: i64, op: Value| {
        items.push(Item {
            id: format!("i{n}"),
            n,
            stroke: stroke_of(&op).unwrap().0,
        });
    };
    push(&mut items, 1, json!(["all", "cover"]));
    push(&mut items, 2, json!(["rect", "reveal", 16, 16, 300, 120]));
    let a = made_of("inc", &rect, None, items.clone()).unwrap();
    push(
        &mut items,
        3,
        json!(["brush", "cover", 9, [40, 40, 120, 90]]),
    );
    push(
        &mut items,
        4,
        json!(["poly", "reveal", [0, 0, 200, 0, 0, 200]]),
    );
    let b = made_of("inc", &rect, None, items.clone()).unwrap();
    assert!(!Arc::ptr_eq(&a, &b));
    let strokes: Vec<&Stroke> = items.iter().map(|i| &i.stroke).collect();
    let (_, whole) = paint(None, &strokes, &rect).unwrap();
    assert_eq!(b.bits, whole);
    assert_eq!(b.served, served(&b.raster, &whole));
    // The same items again: the kept squares themselves.
    assert!(Arc::ptr_eq(
        &b,
        &made_of("inc", &rect, None, items.clone()).unwrap()
    ));
    // One taken out (an undo): painted again from the start.
    items.remove(1);
    let c = made_of("inc", &rect, None, items.clone()).unwrap();
    let strokes: Vec<&Stroke> = items.iter().map(|i| &i.stroke).collect();
    assert_eq!(c.bits, paint(None, &strokes, &rect).unwrap().1);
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
    // The fog as a player is served it paints them again: the projection
    // of a projection is itself.
    let (_, served_again) = paint(Some(&s), &[], &BOX).unwrap();
    assert_eq!(served_again, b);
    assert_eq!(Bits::from_packed(ra.cols, ra.rows, &b.packed()).unwrap(), b);
    // Served bits that do not read whole: the scene covered whole.
    for odd in [json!("x"), json!("eJzLSM3JyQcABiwCFQ==")] {
        let mut bad = s.clone();
        bad["bits"] = odd;
        assert_eq!(paint(Some(&bad), &[], &BOX).unwrap().1.count(), 100 * 75);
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

fn scene(op: Value) -> SceneFog {
    let el = scene_el(None);
    let it = item("i", "s", 1, op);
    Fogs::of([("s", &el), ("i", &it)].into_iter())
        .scenes
        .remove(0)
}

#[test]
fn an_element_is_tested_on_its_shape() {
    // Covered: the scene's right half.
    let s = scene(json!(["rect", "cover", 400, 0, 400, 600]));
    let fogs = Fogs {
        scenes: vec![s],
        ..Fogs::default()
    };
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
    let s = scene(json!(["rect", "cover", 400, 0, 400, 600]));
    let fogs = Fogs {
        scenes: vec![s],
        ..Fogs::default()
    };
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
fn a_scene_wholly_clear_is_no_fogged_scene_and_an_item_is_never_served() {
    let c = item("c", "s", 1, json!(["all", "cover"]));
    let r = item("r", "s", 2, json!(["rect", "reveal", 0, 0, 800, 600]));
    assert!(of_items(None, &[c.clone(), r]).is_none());
    // An item is Gone as a secret drawn element is, on both readings.
    assert!(crate::board_sight::is_secret(&c));
    let text = c.to_string();
    assert!(crate::board_sight::secret_as_the_file_reads_it(&text));
    let twice =
        r#"{"id":"x","type":"rectangle","customData":{"verso":{"fog":{}}},"customData":{}}"#;
    assert!(crate::board_sight::secret_as_the_file_reads_it(twice));
    let mine = json!({ "id": "x", "type": "rectangle", "verso": { "fog": 1 } });
    assert!(crate::board_sight::is_secret(&mine));
}

#[test]
fn a_scene_is_painted_once_per_box_and_items() {
    let el = scene_el(None);
    let it = item("i", "s", 1, json!(["rect", "cover", 1, 1, 9, 9]));
    let a = Fogs::of([("s", &el), ("i", &it)].into_iter());
    let b = Fogs::of([("i", &it), ("s", &el)].into_iter());
    assert!(Arc::ptr_eq(&a.scenes[0].made, &b.scenes[0].made));
    let mut moved = el.clone();
    moved["height"] = json!(601);
    let c = Fogs::of([("s", &moved), ("i", &it)].into_iter());
    assert!(!Arc::ptr_eq(&a.scenes[0].made, &c.scenes[0].made));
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

#[test]
fn a_shown_point_under_painted_cover_is_not_served() {
    // The gate of 2026-11-18, B2, in a scene with no vision: a shown point
    // is served while its square is not covered.
    let mut s = scene_el(None);
    s["customData"]["canvas"]["verso"]["scene"]["teleports"] = json!([
        { "id": "tp-open", "at": [100, 100], "shown": true },
        { "id": "zqtp-under", "at": [600, 100], "shown": true }
    ]);
    let cover = item("i", "s", 1, json!(["rect", "cover", 400, 0, 400, 600]));
    // The room's path.
    let entries: crate::board_sight::Entries = [("s", &s), ("i", &cover)]
        .into_iter()
        .map(|(id, v)| (format!("{id}\n0\n0"), v.to_string()))
        .collect();
    let seen = crate::board_sight::see(&entries, &|_| None);
    let text: String = seen.shown.values().cloned().collect::<Vec<_>>().join("\n");
    assert!(text.contains("tp-open") && !text.contains("zqtp"), "{text}");
    // The file's path: the scene a node, the stroke a drawn element.
    let mut node = s["customData"]["canvas"].clone();
    for k in ["x", "y", "width", "height"] {
        node[k] = s[k].clone();
    }
    let file =
        json!({ "nodes": [node], "edges": [], "verso": { "version": 1, "drawing": [cover] } })
            .to_string();
    let read = crate::canvas_secret::project(&file).into_owned();
    assert!(read.contains("tp-open") && !read.contains("zqtp"), "{read}");
    // No fog: every shown point.
    let bare = json!({ "nodes": [s["customData"]["canvas"].clone()], "edges": [] }).to_string();
    let read = crate::canvas_secret::project(&bare).into_owned();
    assert!(
        read.contains("tp-open") && read.contains("zqtp-under"),
        "{read}"
    );
}

#[test]
fn a_video_map_and_its_poster_are_withheld_by_name_fog_or_none() {
    // Item 9, "As built (a video map)": a video cannot be masked, so every
    // card naming it (and its poster) is withheld, whatever its id; and
    // with nothing hidden too (the real-app test of 2026-11-21, B1: a scene
    // with no fog sent the player the video's path) — her window asks the
    // scene's map of the server instead. Another video no scene names is
    // a card as any.
    let card = |id: &str, file: &str, x: i64| {
        json!({ "id": id, "x": x, "y": 200, "width": 100, "height": 100,
            "customData": { "canvas": { "id": id, "type": "file", "file": file } } })
    };
    let m = card("m", "Mapas/caverna.mp4", 100);
    let copy = card("copia", "Mapas/caverna.mp4", 2000);
    let poster = card("cartaz", "Mapas/caverna.poster.jpg", 2200);
    let other = card("outro", "Mapas/rio.mp4", 2400);
    let cover = item("f1", "s", 1, json!(["rect", "cover", 500, 200, 400, 600]));
    let with = |fog: bool| {
        let s = scene_el(None);
        let mut all: Vec<(&str, &Value)> = vec![
            ("s", &s),
            ("m", &m),
            ("copia", &copy),
            ("cartaz", &poster),
            ("outro", &other),
        ];
        if fog {
            all.push(("f1", &cover));
        }
        let fogs = Fogs::of(all.clone().into_iter());
        let hid: Vec<&str> = all
            .iter()
            .filter(|(id, v)| *id != "s" && *id != "f1" && fogs.hides(id, v, false))
            .map(|(id, _)| *id)
            .collect();
        hid.join(",")
    };
    assert_eq!(with(true), "m,copia,cartaz");
    assert_eq!(with(false), "m,copia,cartaz");
}
