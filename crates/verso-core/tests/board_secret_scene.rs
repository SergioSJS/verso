// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A scene hidden from the players hides what stands in it, whichever way a
//! board reaches them: the room (its cards say their frame), the file read
//! by a player and the file read by a reader (a card there says only its
//! place, and was served with the scene around it gone).

use serde_json::{Value, json};
use verso_core::board_sight::shape_canvas;
use verso_core::canvas_secret::project;

/// What no player may be served while the scene is hidden.
const INSIDE: &[&str] = &[
    "zqmapa", "zqgoblin", "zqcarta", "zqtraco", "zqcena", "zqseta",
];

fn board(secret: bool) -> Value {
    let mut verso = json!({ "scene": { "version": 1, "map": "zqmapa" } });
    if secret {
        verso["secret"] = json!(true);
    }
    json!({
        "nodes": [
            { "id": "zqcena", "type": "group", "label": "zqcena", "x": 1000, "y": 0, "width": 800, "height": 600, "verso": verso },
            { "id": "zqmapa", "type": "file", "file": "zqmapa.png", "x": 1000, "y": 0, "width": 800, "height": 600 },
            { "id": "zqgoblin", "type": "file", "file": "zqgoblin.md", "x": 1100, "y": 100, "width": 50, "height": 50, "verso": { "token": { "size": 1, "name": "zqgoblin" } } },
            { "id": "zqcarta", "type": "text", "text": "zqcarta", "x": 1200, "y": 200, "width": 200, "height": 80 },
            { "id": "fora", "type": "text", "text": "fora", "x": 0, "y": 0, "width": 200, "height": 80 }
        ],
        "edges": [{ "id": "zqseta", "fromNode": "fora", "toNode": "zqcarta" }],
        "verso": { "version": 1, "drawing": [
            { "id": "zqtraco", "type": "rectangle", "x": 1300, "y": 300, "width": 40, "height": 40, "frameId": "zqcena" },
            { "id": "livre", "type": "rectangle", "x": 10, "y": 300, "width": 40, "height": 40 }
        ] }
    })
}

#[test]
fn a_hidden_scenes_cards_are_not_in_the_file_a_player_reads() {
    let served = shape_canvas(&board(true), &|_| None).to_string();
    for w in INSIDE {
        assert!(!served.contains(w), "{w}: {served}");
    }
    assert!(
        served.contains("fora") && served.contains("livre"),
        "{served}"
    );
}

#[test]
fn a_hidden_scenes_cards_are_not_in_the_file_a_reader_reads() {
    let served = project(&board(true).to_string()).into_owned();
    for w in INSIDE {
        assert!(!served.contains(w), "{w}: {served}");
    }
    assert!(
        served.contains("fora") && served.contains("livre"),
        "{served}"
    );
}

#[test]
fn a_shown_scenes_cards_are_served() {
    let served = shape_canvas(&board(false), &|_| None).to_string();
    for w in INSIDE {
        assert!(served.contains(w), "{w}: {served}");
    }
}

/// A room's element: a card (or a frame) at a place, naming `frame` or none.
fn element(
    id: &str,
    kind: &str,
    at: [i64; 4],
    frame: Option<&str>,
    node: Value,
) -> (String, String) {
    let e = json!({ "id": id, "type": kind, "x": at[0], "y": at[1], "width": at[2], "height": at[3],
        "frameId": frame, "customData": { "canvas": node } });
    (format!("{id}\n1\n1"), e.to_string())
}

#[test]
fn a_card_put_in_a_hidden_scene_of_a_room_is_hidden_before_it_names_its_frame() {
    let hidden = json!({ "id": "cena", "type": "group", "verso": { "secret": true, "scene": { "version": 1 } } });
    let group = |id: &str| json!({ "id": id, "type": "group" });
    let token = |f: &str| json!({ "id": "t", "type": "file", "file": f, "verso": { "token": { "size": 1 } } });
    let entries: verso_core::board_sight::Entries = [
        element("cena", "frame", [1000, 0, 800, 600], None, hidden),
        // A group inside it, one that holds it, a creature just put in it,
        // and her own token, which waits for its frame.
        element("sala", "frame", [1100, 100, 200, 200], None, group("sala")),
        element(
            "volta",
            "frame",
            [900, -100, 1000, 800],
            None,
            group("volta"),
        ),
        element(
            "goblin",
            "embeddable",
            [1200, 200, 50, 50],
            None,
            token("Goblin.md"),
        ),
        element(
            "ana",
            "embeddable",
            [1300, 200, 50, 50],
            None,
            token("Ana.md"),
        ),
        element(
            "fora",
            "embeddable",
            [0, 0, 50, 50],
            None,
            token("Goblin.md"),
        ),
    ]
    .into_iter()
    .collect();
    let sight = verso_core::board_sight::classes_of_own(&entries, &|_| None, &|n| n == "Ana.md");
    let gone: Vec<&str> = sight
        .class
        .iter()
        .filter(|(_, c)| **c == verso_core::board_sight::Class::Gone)
        .map(|(id, _)| id.as_str())
        .collect();
    assert_eq!(gone, ["cena", "goblin", "sala"]);
}
