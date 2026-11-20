// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use serde_json::json;

use super::*;
use crate::board_fog::Fogs;

/// A scene's frame at (0, 0), 800 × 600, as the room holds its node;
/// `map`: the map picture it names.
fn frame(map: Option<&str>, w: f64) -> Value {
    let mut scene = json!({ "grid": { "type": "square", "size": 50 }, "drawn": true });
    if let Some(m) = map {
        scene["map"] = json!(m);
    }
    json!({ "id": "s", "type": "frame", "x": 0, "y": 0, "width": w, "height": 600,
        "customData": { "canvas": { "id": "s", "type": "group", "x": 0, "y": 0, "width": w, "height": 600,
            "verso": { "scene": scene } } } })
}

fn rect(id: &str, x: f64, y: f64) -> Value {
    json!({ "id": id, "type": "rectangle", "x": x, "y": y, "width": 100, "height": 80,
        "strokeColor": "#e03131", "version": 3, "versionNonce": 7, "index": "a1" })
}

/// The right half covered, as the game master's window writes it.
fn cover_right() -> Value {
    json!({ "id": "f1", "type": "rectangle", "x": 0, "y": 0, "width": 1, "height": 1, "locked": true, "opacity": 0,
        "customData": { "verso": { "fog": { "of": "s", "n": 1, "op": ["rect", "cover", 400, 0, 400, 600] } } } })
}

fn fogs_of(els: &[Value]) -> Fogs {
    Fogs::of(els.iter().map(|e| (e["id"].as_str().unwrap_or(""), e)))
}

#[test]
fn a_scene_marked_drawn_with_no_map_is_drawn() {
    assert!(is_drawn(&json!({ "drawn": true, "grid": {} })));
    assert!(is_drawn(&json!({ "drawn": true, "map": "" })));
    assert!(is_drawn(&json!({ "drawn": true, "map": null })));
    // A map picture named: a picture scene, whatever the mark.
    assert!(!is_drawn(&json!({ "drawn": true, "map": "m" })));
    // No mark (a player's projection cuts it, and `map` with it; an older
    // scene): judged element by element, as before.
    assert!(!is_drawn(&json!({ "grid": {} })));
    assert!(!is_drawn(&json!({ "drawn": "yes" })));
}

#[test]
fn only_the_drawing_is_withheld() {
    let r: Rect = [0.0, 0.0, 800.0, 600.0];
    assert!(withheld(&rect("a", 100.0, 100.0), &r), "a shape inside");
    assert!(
        withheld(&rect("a", 760.0, 100.0), &r),
        "crossing the border"
    );
    assert!(!withheld(&rect("a", 900.0, 100.0), &r), "outside");
    let mut gone = rect("a", 100.0, 100.0);
    gone["isDeleted"] = json!(true);
    assert!(!withheld(&gone, &r), "deleted");
    let text = json!({ "id": "t", "type": "text", "x": 10, "y": 10, "width": 50, "height": 20, "text": "x", "fontSize": 20 });
    assert!(withheld(&text, &r), "a drawn text");
    let line = json!({ "id": "l", "type": "line", "x": 10, "y": 10, "width": 300, "height": 0, "points": [[0, 0], [300, 0]] });
    assert!(withheld(&line, &r), "a wall drawn as a line");
    let unknown = json!({ "id": "u", "type": "later-kind", "x": 10, "y": 10 });
    assert!(withheld(&unknown, &r), "an unknown kind fails closed");
    // Not the drawing: a card (wrapped or as the file has it), a token, a
    // fog item, an area, a player's annotation.
    let card = json!({ "id": "c", "type": "embeddable", "x": 10, "y": 10, "width": 50, "height": 50,
        "customData": { "canvas": { "id": "c", "type": "text", "text": "x" } } });
    assert!(!withheld(&card, &r));
    let raw_card = json!({ "id": "c", "type": "text", "text": "x", "x": 10, "y": 10, "width": 50, "height": 50 });
    assert!(!withheld(&raw_card, &r));
    let raw_token = json!({ "id": "t", "type": "file", "file": "Ana.md", "x": 10, "y": 10, "width": 50, "height": 50,
        "verso": { "token": { "size": 1 } } });
    assert!(!withheld(&raw_token, &r));
    assert!(!withheld(&cover_right(), &r));
    let area = json!({ "id": "ar", "type": "ellipse", "x": 10, "y": 10, "width": 50, "height": 50,
        "customData": { "verso": { "area": { "of": "s", "kind": "circle" } } } });
    assert!(!withheld(&area, &r));
    let mut note = rect("n", 100.0, 100.0);
    note["customData"] = json!({ "verso": { "by": "ana" } });
    assert!(!withheld(&note, &r));
}

#[test]
fn a_fogged_drawn_scene_withholds_its_lit_drawing_and_a_picture_scene_does_not() {
    let lit = rect("lit", 100.0, 100.0);
    let dark = rect("dark", 500.0, 100.0);
    let outside = rect("out", 1000.0, 100.0);
    let drawn = fogs_of(&[frame(None, 800.0), cover_right(), lit.clone(), dark.clone()]);
    assert_eq!(drawn.scenes.len(), 1);
    assert!(
        drawn.hides("lit", &lit, false),
        "lit, but the drawing is served as tiles"
    );
    assert!(drawn.hides("dark", &dark, false));
    assert!(
        !drawn.hides("out", &outside, false),
        "outside the scene: the board's rules"
    );
    let mut note = rect("n", 100.0, 100.0);
    note["customData"] = json!({ "verso": { "by": "ana" } });
    assert!(
        !drawn.hides("n", &note, false),
        "her annotation, wholly lit"
    );
    // The scene's own node is never withheld.
    assert!(!drawn.hides("s", &frame(None, 800.0), false));
    // A picture scene: the drawing over it is judged one by one (Q13).
    let m = json!({ "id": "m", "type": "embeddable", "x": 0, "y": 0, "width": 800, "height": 600,
        "customData": { "canvas": { "id": "m", "type": "file", "file": "mapa.png" } } });
    let picture = fogs_of(&[
        frame(Some("m"), 800.0),
        m,
        cover_right(),
        lit.clone(),
        dark.clone(),
    ]);
    assert!(!picture.hides("lit", &lit, false));
    assert!(picture.hides("dark", &dark, false));
    // A drawn scene with nothing covered: the drawing served as vectors.
    let open = fogs_of(&[frame(None, 800.0), lit.clone()]);
    assert!(!open.hides("lit", &lit, false));
}

#[test]
fn the_stamp_changes_with_the_drawing_and_the_frame_only() {
    let at = |els: &[Value]| stamp(els.iter().map(|e| (e["id"].as_str().unwrap_or(""), e)), "s");
    let base = [
        frame(None, 800.0),
        rect("a", 100.0, 100.0),
        rect("b", 500.0, 300.0),
    ];
    let first = at(&base).unwrap_or_default();
    assert_eq!(first.len(), 64);
    // Its order, a new version with the same look, the noise: the same.
    let mut again = base.clone();
    again.swap(1, 2);
    again[1]["version"] = json!(9);
    again[1]["versionNonce"] = json!(123);
    again[1]["updated"] = json!(17);
    again[1]["index"] = json!("b7");
    assert_eq!(at(&again).unwrap_or_default(), first);
    // A moved shape, a recoloured one, a new one, one deleted, the frame
    // resized: another.
    let mut moved = base.clone();
    moved[1]["x"] = json!(140);
    assert_ne!(at(&moved).unwrap_or_default(), first);
    let mut red = base.clone();
    red[2]["strokeColor"] = json!("#1971c2");
    assert_ne!(at(&red).unwrap_or_default(), first);
    let mut more = base.to_vec();
    more.push(rect("c", 300.0, 300.0));
    assert_ne!(at(&more).unwrap_or_default(), first);
    let mut gone = base.clone();
    gone[2]["isDeleted"] = json!(true);
    assert_ne!(at(&gone).unwrap_or_default(), first);
    let mut wide = base.clone();
    wide[0] = frame(None, 900.0);
    assert_ne!(at(&wide).unwrap_or_default(), first);
    // Just outside the frame, within the margin: counted.
    let mut near = base.to_vec();
    near.push(rect("n", 820.0, 100.0));
    assert_ne!(at(&near).unwrap_or_default(), first);
    // Not the drawing, or far: the same.
    let mut beside = base.to_vec();
    beside.push(cover_right());
    beside.push(rect("far", 2000.0, 100.0));
    let mut note = rect("an", 100.0, 100.0);
    note["customData"] = json!({ "verso": { "by": "ana" } });
    beside.push(note);
    assert_eq!(at(&beside).unwrap_or_default(), first);
    // No such scene: no stamp.
    assert!(
        stamp(
            base.iter().map(|e| (e["id"].as_str().unwrap_or(""), e)),
            "x"
        )
        .is_none()
    );
}

#[test]
fn the_file_and_the_room_read_the_same_drawing_alike() {
    // A file's group node beside its drawing, as `table_fog_tiles` reads a
    // board whose room is not open.
    let node = json!({ "id": "s", "type": "group", "x": 0, "y": 0, "width": 800, "height": 600,
        "verso": { "scene": { "grid": {} } } });
    let a = rect("a", 100.0, 100.0);
    let mut file_a = a.clone();
    for k in ["version", "versionNonce", "index"] {
        if let Some(o) = file_a.as_object_mut() {
            o.remove(k);
        }
    }
    let from_file = stamp([("s", &node), ("a", &file_a)].into_iter(), "s");
    let from_room = stamp([("s", &frame(None, 800.0)), ("a", &a)].into_iter(), "s");
    assert!(from_file.is_some());
    assert_eq!(from_file, from_room);
}

#[test]
fn a_players_projection_of_a_drawn_scene_projected_again_is_itself() {
    let node = json!({ "id": "s", "type": "group", "x": 0, "y": 0, "width": 800, "height": 600,
        "verso": { "scene": { "version": 1, "drawn": true, "grid": { "type": "square", "size": 50 } } } });
    let lit = json!({ "id": "lit", "type": "text", "text": "aberto", "x": 100, "y": 400, "width": 120, "height": 60 });
    let mut fog = cover_right();
    fog["id"] = json!("f1");
    let mut mine = rect("mine", 100.0, 100.0);
    mine["customData"] = json!({ "verso": { "by": "acc-ana" } });
    let canvas = json!({ "nodes": [node, lit], "edges": [],
        "verso": { "version": 1, "drawing": [rect("zqwall", 50.0, 50.0), mine, fog] } });
    let text = serde_json::to_string_pretty(&canvas).unwrap_or_default();
    let read = crate::canvas_secret::project(&text).into_owned();
    assert!(
        !read.contains("zqwall"),
        "the drawing reached a reader: {read}"
    );
    assert!(
        !read.contains("\"drawn\""),
        "the mark is the game master's: {read}"
    );
    assert!(
        read.contains("aberto") && read.contains("\"mine\""),
        "{read}"
    );
    assert_eq!(crate::canvas_secret::project(&read), read);
}

/// The cost of the stamp and of the projection's rule on a large drawn
/// dungeon: 4,000 walls drawn as lines and 400 rooms, in a 2,000 × 1,500
/// frame (`cargo test --release -p verso-core --lib -- --ignored measured_drawn`).
#[test]
#[ignore = "a measurement: run in release"]
fn measured_drawn_scene() {
    use std::time::Instant;
    let mut els: Vec<Value> = vec![frame(None, 2000.0)];
    els[0]["height"] = json!(1500);
    els[0]["customData"]["canvas"]["height"] = json!(1500);
    for i in 0..4000_u32 {
        let (x, y) = (f64::from(i % 80) * 25.0, f64::from(i / 80) * 30.0);
        els.push(json!({ "id": format!("w{i}"), "type": "line", "x": x, "y": y, "width": 25, "height": 0,
            "points": [[0, 0], [25, 0]], "strokeColor": "#1e1e1e", "strokeWidth": 2, "version": 3, "versionNonce": i, "seed": i }));
    }
    for i in 0..400_u32 {
        els.push(rect(
            &format!("r{i}"),
            f64::from(i % 20) * 100.0,
            f64::from(i / 20) * 75.0,
        ));
    }
    let mut fog = cover_right();
    fog["customData"]["verso"]["fog"]["op"] = json!(["rect", "cover", 1000, 0, 1000, 1500]);
    els.push(fog);
    let pairs: Vec<(&str, &Value)> = els
        .iter()
        .map(|e| (e["id"].as_str().unwrap_or(""), e))
        .collect();
    let t = Instant::now();
    let rounds = 20;
    let mut s = String::new();
    for _ in 0..rounds {
        s = stamp(pairs.iter().copied(), "s").unwrap_or_default();
    }
    let stamped = t.elapsed() / rounds;
    let fogs = Fogs::of(pairs.iter().copied());
    let t = Instant::now();
    let hidden = pairs
        .iter()
        .filter(|(id, v)| fogs.hides(id, v, false))
        .count();
    let judged = t.elapsed();
    println!(
        "MEASURE drawn scene 2,000 × 1,500, {} elements: the stamp {stamped:?} ({}…), every element judged {judged:?} ({hidden} withheld)",
        els.len(),
        &s[..8]
    );
    assert_eq!(hidden, 4400);
}

#[test]
fn the_drawing_is_read_as_the_fog_the_areas_and_the_annotations_read_it() {
    let cases = [
        rect("plain", 0.0, 0.0),
        cover_right(),
        json!({ "id": "f", "type": "rectangle", "x": 0, "y": 0, "verso": { "fog": {} } }),
        json!({ "id": "a", "type": "ellipse", "x": 0, "y": 0, "customData": { "verso": { "area": { "of": "s" } } } }),
        json!({ "id": "n", "type": "freedraw", "x": 0, "y": 0, "customData": { "verso": { "by": "ana" } } }),
        json!({ "id": "o", "type": "freedraw", "x": 0, "y": 0, "verso": { "by": "ana" } }),
        json!({ "id": "z", "type": "freedraw", "x": 0, "y": 0, "customData": { "verso": { "by": null } } }),
    ];
    for v in &cases {
        let slow = !crate::board_fog::is_item(v)
            && !crate::board_area::is_area(v)
            && !crate::board_vision::is_annotation(v);
        assert_eq!(is_drawing(v), slow, "{v}");
    }
}
