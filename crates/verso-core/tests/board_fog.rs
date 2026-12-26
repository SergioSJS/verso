// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The fog on the core's read paths (ADR 0121 item 14, steps T11a and
//! T11a′): a canary under the fog is absent from the room's projection, a
//! board file shaped for a player, a reader's projection and the index's
//! public text — and so is every fog item, the game master's strokes; a
//! player's own token, a line beside the fog and the scene's grid are not.

use serde_json::{Value, json};
use verso_core::board_sight::{
    Class, Entries, entries_of_canvas, see, see_own, shape_canvas, shape_canvas_own,
};
use verso_core::canvas_secret::{index_split, project};

/// A scene of 800 × 600 at (0, 0) whose right half is covered: a card, a
/// token and a drawn stroke there; a card, a line and a token on the clear
/// half; an edge from the clear card to the covered one; the scene's map.
fn board(fog: &[Value]) -> Value {
    let mut drawing = vec![
        json!({ "id": "pen", "type": "freedraw", "x": 520, "y": 420, "width": 40, "height": 20, "points": [[0, 0], [40, 20]], "strokeWidth": 2, "customData": { "zq": "zqpen" } }),
        json!({ "id": "near", "type": "line", "x": 100, "y": 300, "width": 280, "height": 200, "points": [[0, 0], [280, 200]], "strokeWidth": 2 }),
    ];
    drawing.extend(fog.iter().cloned());
    json!({
        "nodes": [
            { "id": "s", "type": "group", "x": 0, "y": 0, "width": 800, "height": 600, "label": "Cripta",
              "verso": { "scene": { "version": 1, "map": "m", "grid": { "type": "square", "size": 50 } } } },
            { "id": "m", "type": "file", "file": "zqmapa.png", "x": 0, "y": 0, "width": 800, "height": 600 },
            { "id": "dark", "type": "text", "text": "zqcanary", "x": 500, "y": 100, "width": 100, "height": 60 },
            { "id": "lit", "type": "text", "text": "aberto", "x": 100, "y": 100, "width": 100, "height": 60 },
            { "id": "ana", "type": "file", "file": "Ana.md", "x": 600, "y": 300, "width": 50, "height": 50, "verso": { "token": { "size": 1 } } },
            { "id": "orc", "type": "file", "file": "Orc.md", "x": 650, "y": 400, "width": 50, "height": 50, "verso": { "token": { "size": 1, "name": "zqorc" } } }
        ],
        "edges": [ { "id": "e", "fromNode": "lit", "toNode": "dark", "label": "zqedge" } ],
        "verso": { "version": 1, "drawing": drawing }
    })
}

/// A fog item of the scene "s", as the game master's window writes it.
fn item(id: &str, n: i64, op: Value) -> Value {
    json!({ "id": id, "type": "rectangle", "x": 0, "y": 0, "width": 8, "height": 8, "version": 1, "versionNonce": 3,
        "locked": true, "opacity": 0, "strokeColor": "transparent", "backgroundColor": "transparent",
        "customData": { "verso": { "fog": { "of": "s", "n": n, "op": op } } } })
}

fn right_half() -> Vec<Value> {
    vec![item(
        "zqfog1",
        1,
        json!(["rect", "cover", 400, 0, 400, 600]),
    )]
}

fn room_of(canvas: &Value) -> Entries {
    entries_of_canvas(canvas)
}

const CANARIES: [&str; 8] = [
    "zqcanary",
    "zqmapa",
    "zqorc",
    "zqedge",
    "\"pen\"",
    "zqfog",
    "\"op\"",
    "\"cover\"",
];

#[test]
fn the_room_serves_nothing_under_the_fog() {
    let room = room_of(&board(&right_half()));
    let mine = |n: &str| n == "Ana.md";
    let sight = see_own(&room, &|_| None, &mine);
    let text: String = sight.shown.values().cloned().collect();
    for word in CANARIES {
        assert!(!text.contains(word), "{word} served: {text}");
    }
    // Her own token stays hers; the clear half and its line are served.
    for id in ["ana", "lit", "near", "s"] {
        assert_eq!(sight.class.get(id), Some(&Class::Open), "{id}");
    }
    for id in ["dark", "orc", "pen", "m", "e"] {
        assert_eq!(sight.class.get(id), Some(&Class::Gone), "{id}");
        assert!(sight.fogged.contains(id), "{id}");
    }
    // The scene is served its squares, never the strokes.
    assert!(text.contains("\"bits\""), "{text}");
    assert!(
        !text.contains("\"ops\"") && !text.contains("\"cover\""),
        "{text}"
    );
    // Without her own: her token goes too (fails closed).
    let plain = see(&room, &|_| None);
    assert_eq!(plain.class.get("ana"), Some(&Class::Gone));
}

#[test]
fn a_board_file_and_a_readers_projection_serve_nothing_under_the_fog() {
    let canvas = board(&right_half());
    let shaped = shape_canvas_own(&canvas, &|_| None, &|n| n == "Ana.md").to_string();
    for word in CANARIES {
        assert!(
            !shaped.contains(word),
            "{word} in the player's file: {shaped}"
        );
    }
    assert!(
        shaped.contains("\"ana\"") && shaped.contains("aberto"),
        "{shaped}"
    );
    let plain = shape_canvas(&canvas, &|_| None).to_string();
    assert!(!plain.contains("\"ana\""), "{plain}");
    let text = serde_json::to_string_pretty(&canvas).unwrap();
    let read = project(&text).into_owned();
    for word in CANARIES {
        assert!(!read.contains(word), "{word} reached a reader: {read}");
    }
    assert!(
        read.contains("aberto") && read.contains("\"bits\""),
        "{read}"
    );
    assert!(!read.contains("\"ops\""), "{read}");
    // The projection of a projection is itself.
    assert_eq!(project(&read), read);
    // The index: a word under the fog is not found by a reader.
    let split = index_split(&text).unwrap();
    assert!(!split.public.contains("zqcanary"), "{}", split.public);
    assert!(split.secret.contains("zqcanary"));
    assert!(split.public.contains("aberto"));
}

#[test]
fn a_board_that_writes_a_key_twice_with_a_fog_is_served_empty() {
    let text = r#"{"nodes":[{"id":"s","type":"group","x":0,"y":0,"width":800,"height":600,"verso":{"scene":{}},"verso":{}},{"id":"c","type":"text","text":"zqcanary","x":10,"y":10,"width":10,"height":10}],"verso":{"drawing":[{"id":"zqfog1","type":"rectangle","customData":{"verso":{"fog":{"of":"s","n":1,"op":["all","cover"]}}}}]}}"#;
    let read = project(text).into_owned();
    assert!(
        !read.contains("zqcanary") && !read.contains("zqfog"),
        "{read}"
    );
    // An item whose key is written twice is an item to the reader's
    // projection (every value counts) and to the room's (the parse that
    // counts them), not served either way.
    let twice = r#"{"nodes":[],"verso":{"drawing":[{"id":"zqfog2","type":"rectangle","customData":{"verso":{"fog":{"of":"s","n":1,"op":["all","cover"]}}},"customData":{}}]}}"#;
    assert!(!project(twice).contains("zqfog"), "{}", project(twice));
    let mut room = Entries::new();
    let el = r#"{"id":"zqfog2","type":"rectangle","customData":{"verso":{"fog":{"of":"s","n":1,"op":["all","cover"]}}},"customData":{}}"#;
    room.insert("zqfog2\n1\n1".to_owned(), el.to_owned());
    assert_eq!(
        see(&room, &|_| None).class.get("zqfog2"),
        Some(&Class::Gone)
    );
}

#[test]
fn a_change_of_the_strokes_that_covers_the_same_squares_is_served_the_same() {
    let a = see(&room_of(&board(&right_half())), &|_| None);
    // The same right half, painted in two strokes (and a reveal of nothing).
    let two = [
        item("zqfog1", 1, json!(["rect", "cover", 400, 0, 400, 300])),
        item("zqfog2", 2, json!(["rect", "cover", 400, 300, 400, 300])),
        item("zqfog3", 3, json!(["rect", "reveal", 0, 0, 3, 3])),
    ];
    let b = see(&room_of(&board(&two)), &|_| None);
    assert_eq!(a.shown, b.shown);
}

#[test]
fn no_fog_and_a_clear_fog_change_nothing() {
    let none = board(&[]);
    let s = see(&room_of(&none), &|_| None);
    assert!(s.fogged.is_empty());
    assert_eq!(s.class.get("dark"), Some(&Class::Open));
    let clear = board(&[
        item("zqfog1", 1, json!(["all", "cover"])),
        item("zqfog2", 2, json!(["rect", "reveal", 0, 0, 800, 600])),
    ]);
    let c = see(&room_of(&clear), &|_| None);
    assert!(c.fogged.is_empty());
    assert_eq!(
        c.class.get("m"),
        Some(&Class::Open),
        "the map is served when nothing is covered"
    );
}

/// Watabou's two pictures (ADR 0121 item 9, T11b): a scene naming a
/// players' picture withholds its map node (the game master's picture, with
/// the secret rooms) from every player and reader, fog or none, and the
/// players' picture's path is never served either.
#[test]
fn a_scene_with_a_players_picture_never_serves_its_map_node() {
    let mut canvas = board(&[]);
    canvas["nodes"][0]["verso"]["scene"]["players"] = json!("zqjogadores.png");
    let room = room_of(&canvas);
    let sight = see(&room, &|_| None);
    assert_eq!(sight.class.get("m"), Some(&Class::Gone));
    assert_eq!(sight.class.get("dark"), Some(&Class::Open));
    let text: String = sight.shown.values().cloned().collect();
    for word in ["zqmapa", "zqjogadores"] {
        assert!(!text.contains(word), "{word} served: {text}");
    }
    let shaped = shape_canvas(&canvas, &|_| None).to_string();
    let read = project(&serde_json::to_string_pretty(&canvas).unwrap()).into_owned();
    for (what, out) in [("the player's file", &shaped), ("a reader", &read)] {
        for word in ["zqmapa", "zqjogadores"] {
            assert!(!out.contains(word), "{word} in {what}: {out}");
        }
        assert!(out.contains("zqcanary"), "{what}: {out}");
    }
}

/// A fog item as the game master's window writes it: an Excalidraw
/// rectangle, locked, drawn by nobody, the stroke in `customData.verso.fog`.
fn full_item(id: &str, n: i64, op: &Value) -> Value {
    json!({ "id": id, "type": "rectangle", "x": 1200.5, "y": 840.5, "width": 300, "height": 260, "angle": 0,
        "strokeColor": "transparent", "backgroundColor": "transparent", "fillStyle": "solid", "strokeWidth": 1,
        "strokeStyle": "solid", "roughness": 0, "opacity": 0, "groupIds": [], "frameId": null, "index": "b0Zz",
        "roundness": null, "seed": 1_234_567_890, "version": 2, "versionNonce": 987_654_321, "isDeleted": false,
        "boundElements": null, "updated": 1_763_400_000_000_i64, "link": null, "locked": true,
        "customData": { "verso": { "fog": { "of": "s", "n": n, "op": op } } } })
}

/// The dungeon of T11a's measurement as strokes: all covered, 300 rooms
/// revealed, 60 polygons of 20 points, 60 brush strokes of 40 points.
fn dungeon() -> Vec<Value> {
    let mut ops = vec![json!(["all", "cover"])];
    for i in 0..300 {
        let (x, y) = ((i % 20) * 400 + 20, (i / 20) * 520 + 20);
        ops.push(json!(["rect", "reveal", x, y, 300, 260]));
    }
    for i in 0..60 {
        let (cx, cy) = (
            f64::from(i % 10) * 800.0 + 300.0,
            f64::from(i / 10) * 1300.0 + 400.0,
        );
        let pts: Vec<f64> = (0..20)
            .flat_map(|k| {
                let a = f64::from(k) * std::f64::consts::TAU / 20.0;
                let r = if k % 2 == 0 { 180.0 } else { 90.0 };
                [
                    (10.0 * (cx + r * a.cos())).round() / 10.0,
                    (10.0 * (cy + r * a.sin())).round() / 10.0,
                ]
            })
            .collect();
        ops.push(json!([
            "poly",
            if i % 2 == 0 { "cover" } else { "reveal" },
            pts
        ]));
    }
    for i in 0..60 {
        let pts: Vec<f64> = (0..40)
            .flat_map(|k| {
                [
                    f64::from(i * 130 + k * 6),
                    f64::from(200 + i * 120 + (k * 7) % 50),
                ]
            })
            .collect();
        ops.push(json!(["brush", "reveal", 40, pts]));
    }
    ops
}

/// The fog's costs at the bounds (ADR 0121 item 15, T11a and T11a′): an
/// 8,192-unit scene (1,024 × 1,024 squares) prepared as a dungeon — all
/// covered, 300 rooms revealed, 60 polygons, 60 brush strokes of 40 points:
/// 421 items — painted cold and kept; a stroke more laid on the kept
/// squares, and painted again from the start; the items read on every
/// projection; the bytes of one item; the fog served; and the projection of
/// 800 elements tested against it. Run with
/// `cargo test -p verso-core --release --test board_fog measured -- --ignored --nocapture`.
#[test]
#[ignore = "a measurement for ADR 0121 T11a′: cargo test -p verso-core --release --test board_fog measured -- --ignored --nocapture"]
fn measured_fog_on_an_eight_thousand_unit_scene() {
    use std::time::Instant;
    use verso_core::board_fog::{Fogs, Item, made_of, stroke_of};
    let ops = dungeon();
    let items_of = |ops: &[Value]| -> Vec<Item> {
        ops.iter()
            .enumerate()
            .map(|(i, o)| Item {
                id: format!("f{i:04}"),
                n: i as i64,
                stroke: stroke_of(o).unwrap().0,
            })
            .collect()
    };
    let rect = [0.0, 0.0, 8192.0, 8192.0];
    let items = items_of(&ops);
    let t = Instant::now();
    let made = made_of("cold", &rect, None, items.clone()).unwrap();
    let cold = t.elapsed();
    let stroke = json!(["brush", "reveal", 40, [100, 100, 400, 300, 800, 200]]);
    let mut more = ops.clone();
    more.push(stroke.clone());
    let t = Instant::now();
    let _ = made_of("cold", &rect, None, items_of(&more)).unwrap();
    let incremental = t.elapsed();
    let t = Instant::now();
    let _ = made_of("again", &rect, None, items_of(&more)).unwrap();
    let again = t.elapsed();
    let t = Instant::now();
    let _ = made_of("one", &rect, None, items_of(std::slice::from_ref(&stroke))).unwrap();
    let one = t.elapsed();
    let served_bytes = made.served.to_string().len();
    // The board's elements: the scene, its 421 items, 800 elements.
    let scene = json!({ "id": "s", "x": 0, "y": 0, "width": 8192, "height": 8192,
        "customData": { "canvas": { "id": "s", "type": "group", "verso": { "scene": { "version": 1 } } } } });
    let els: Vec<Value> = ops
        .iter()
        .enumerate()
        .map(|(i, o)| full_item(&format!("f{i:04}"), i as i64, o))
        .collect();
    let stored: usize = els.iter().map(|e| e.to_string().len()).sum();
    let bytes = |op: &Value| full_item("f9999", 9999, op).to_string().len();
    let (rect_b, poly_b, brush_b) = (bytes(&ops[1]), bytes(&ops[301]), bytes(&ops[361]));
    let pairs: Vec<(&str, &Value)> = std::iter::once(("s", &scene))
        .chain(els.iter().map(|e| (e["id"].as_str().unwrap(), e)))
        .collect();
    let _ = Fogs::of(pairs.iter().copied());
    let runs = 20_u32;
    let t = Instant::now();
    for _ in 0..runs {
        let _ = Fogs::of(pairs.iter().copied());
    }
    let read = t.elapsed() / runs;
    let fogs = Fogs::of(pairs.iter().copied());
    let probe: Vec<Value> = (0..800)
        .map(|i| {
            let (x, y) = (f64::from(i % 40) * 200.0, f64::from(i / 40) * 400.0);
            if i % 3 == 0 {
                json!({ "id": format!("l{i}"), "type": "line", "x": x, "y": y, "width": 150, "height": 90, "strokeWidth": 2,
                    "points": [[0, 0], [70, 40], [150, 90]] })
            } else {
                json!({ "id": format!("c{i}"), "type": "embeddable", "x": x, "y": y, "width": 140, "height": 80, "angle": if i % 5 == 0 { 0.4 } else { 0.0 } })
            }
        })
        .collect();
    let t = Instant::now();
    let hidden = probe
        .iter()
        .filter(|e| fogs.hides(e["id"].as_str().unwrap(), e, false))
        .count();
    let tested = t.elapsed();
    println!(
        "MEASURE fog on an 8,192-unit scene ({}×{} squares of {}), {} items: painted cold {cold:?}, {} squares covered; a stroke more laid on the kept squares {incremental:?}, painted again from the start {again:?}; one stroke alone {one:?}; the items read and found kept on a projection {read:?}; an item is {rect_b} bytes (a rectangle), {poly_b} (a polygon of 20 points), {brush_b} (a brush of 40 points), the 421 stored {stored} bytes; served {served_bytes} bytes deflated; 800 elements tested {tested:?} ({hidden} hidden)",
        made.raster.cols,
        made.raster.rows,
        made.raster.step,
        ops.len(),
        made.bits.count()
    );
}
