// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The fog on the core's read paths (ADR 0121 item 14, step T11a): a canary
//! under the fog is absent from the room's projection, a board file shaped
//! for a player, a reader's projection and the index's public text; a
//! player's own token, a line beside the fog and the scene's grid are not.

use serde_json::{Value, json};
use verso_core::board_sight::{
    Class, Entries, entries_of_canvas, see, see_own, shape_canvas, shape_canvas_own,
};
use verso_core::canvas_secret::{index_split, project};

/// A scene of 800 × 600 at (0, 0) whose right half is covered: a card, a
/// token and a drawn stroke there; a card, a line and a token on the clear
/// half; an edge from the clear card to the covered one; the scene's map.
fn board(fog: &Value) -> Value {
    json!({
        "nodes": [
            { "id": "s", "type": "group", "x": 0, "y": 0, "width": 800, "height": 600, "label": "Cripta",
              "verso": { "scene": { "version": 1, "map": "m", "grid": { "type": "square", "size": 50 }, "fog": fog } } },
            { "id": "m", "type": "file", "file": "zqmapa.png", "x": 0, "y": 0, "width": 800, "height": 600 },
            { "id": "dark", "type": "text", "text": "zqcanary", "x": 500, "y": 100, "width": 100, "height": 60 },
            { "id": "lit", "type": "text", "text": "aberto", "x": 100, "y": 100, "width": 100, "height": 60 },
            { "id": "ana", "type": "file", "file": "Ana.md", "x": 600, "y": 300, "width": 50, "height": 50, "verso": { "token": { "size": 1 } } },
            { "id": "orc", "type": "file", "file": "Orc.md", "x": 650, "y": 400, "width": 50, "height": 50, "verso": { "token": { "size": 1, "name": "zqorc" } } }
        ],
        "edges": [ { "id": "e", "fromNode": "lit", "toNode": "dark", "label": "zqedge" } ],
        "verso": { "version": 1, "drawing": [
            { "id": "pen", "type": "freedraw", "x": 520, "y": 420, "width": 40, "height": 20, "points": [[0, 0], [40, 20]], "strokeWidth": 2, "customData": { "zq": "zqpen" } },
            { "id": "near", "type": "line", "x": 100, "y": 300, "width": 280, "height": 200, "points": [[0, 0], [280, 200]], "strokeWidth": 2 }
        ] }
    })
}

fn right_half() -> Value {
    json!({ "v": 1, "ops": [["rect", "cover", 400, 0, 400, 600]] })
}

fn room_of(canvas: &Value) -> Entries {
    entries_of_canvas(canvas)
}

const CANARIES: [&str; 5] = ["zqcanary", "zqmapa", "zqorc", "zqedge", "\"pen\""];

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
    assert!(text.contains("\"runs\""), "{text}");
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
        read.contains("aberto") && read.contains("\"runs\""),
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
    let text = r#"{"nodes":[{"id":"s","type":"group","x":0,"y":0,"width":800,"height":600,"verso":{"scene":{"fog":{"v":1,"base":"covered"}}},"verso":{}},{"id":"c","type":"text","text":"zqcanary","x":10,"y":10,"width":10,"height":10}]}"#;
    let read = project(text).into_owned();
    assert!(!read.contains("zqcanary"), "{read}");
}

#[test]
fn a_change_of_the_strokes_that_covers_the_same_squares_is_served_the_same() {
    let a = see(&room_of(&board(&right_half())), &|_| None);
    // The same right half, painted in two strokes (and a reveal of nothing).
    let two = json!({ "v": 1, "ops": [["rect", "cover", 400, 0, 400, 300], ["rect", "cover", 400, 300, 400, 300], ["rect", "reveal", 0, 0, 3, 3]] });
    let b = see(&room_of(&board(&two)), &|_| None);
    assert_eq!(a.shown, b.shown);
}

#[test]
fn no_fog_and_a_clear_fog_change_nothing() {
    let none = board(&Value::Null);
    let mut none = none;
    none["nodes"][0]["verso"]["scene"]
        .as_object_mut()
        .unwrap()
        .remove("fog");
    let s = see(&room_of(&none), &|_| None);
    assert!(s.fogged.is_empty());
    assert_eq!(s.class.get("dark"), Some(&Class::Open));
    let clear =
        board(&json!({ "v": 1, "base": "covered", "ops": [["rect", "reveal", 0, 0, 800, 600]] }));
    let c = see(&room_of(&clear), &|_| None);
    assert!(c.fogged.is_empty());
    assert_eq!(
        c.class.get("m"),
        Some(&Class::Open),
        "the map is served when nothing is covered"
    );
}
