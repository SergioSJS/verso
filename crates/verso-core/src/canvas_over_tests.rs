// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use super::*;
use crate::board_sight::{Class, entries_of_canvas, see};

/// A hidden group, a hidden scene under fog, and a card of the game
/// master's in each.
fn hidden() -> Vec<Value> {
    vec![
        json!({ "id": "g", "type": "group", "label": "zqgrupo", "x": 0, "y": 0, "width": 400, "height": 400,
            "verso": { "secret": true } }),
        json!({ "id": "in", "type": "text", "text": "zqplano", "x": 40, "y": 40, "width": 100, "height": 40 }),
        json!({ "id": "s", "type": "group", "label": "zqcripta", "x": 1000, "y": 0, "width": 400, "height": 400,
            "verso": { "secret": true, "scene": { "version": 1, "fogged": true,
                "grid": { "size": 40 } } } }),
        json!({ "id": "chest", "type": "text", "text": "zqtesouro", "x": 1040, "y": 40, "width": 100, "height": 40 }),
    ]
}

fn card(x: i64, words: &str) -> Value {
    json!({ "id": "hers", "type": "text", "text": words, "x": x, "y": 200, "width": 100, "height": 40 })
}

fn room(card: &Value) -> Entries {
    let mut nodes = hidden();
    nodes.push(card.clone());
    entries_of_canvas(&json!({ "nodes": nodes, "edges": [] }))
}

/// `card` as the server keeps it when she sets it down.
fn set_down(card: &Value) -> Value {
    let mut el = json!({ "customData": { "canvas": card } });
    let boxes = hidden_boxes(&room(card));
    assert!(stamp(&mut el, &boxes), "{card} lies over something hidden");
    el["customData"]["canvas"].take()
}

fn class(card: &Value) -> Class {
    see(&room(card), &|_| None).class["hers"]
}

#[test]
fn a_card_she_set_down_over_something_hidden_is_hers_to_see() {
    for x in [150, 1150] {
        // One of the game master's, at the very place, is hidden with it.
        assert_eq!(class(&card(x, "dela")), Class::Gone, "{x}");
        let hers = set_down(&card(x, "dela"));
        assert_eq!(class(&hers), Class::Open, "{x}");
        let shown = see(&room(&hers), &|_| None);
        let told: String = shown.shown.values().cloned().collect();
        assert!(told.contains("dela"), "{told}");
        for leak in ["zq", OVER, "\"verso\"", "\"g\"", "\"s\""] {
            assert!(!told.contains(leak), "{leak}: {told}");
        }
    }
}

#[test]
fn moved_or_reworded_by_another_it_is_hidden_with_the_rest() {
    let hers = set_down(&card(150, "dela"));
    let mut moved = hers.clone();
    moved["x"] = json!(180);
    assert_eq!(class(&moved), Class::Gone, "moved");
    let mut said = hers.clone();
    said["text"] = json!("o lich dorme aqui");
    assert_eq!(class(&said), Class::Gone, "reworded");
    let mut secret = hers.clone();
    secret["verso"]["secret"] = json!(true);
    assert_eq!(class(&secret), Class::Gone, "marked secret");
    // A colour, or the whole numbers of a file, change nothing.
    let mut same = hers;
    same["color"] = json!("4");
    same["x"] = json!(150.4);
    assert_eq!(class(&same), Class::Open, "coloured");
}

#[test]
fn a_window_that_gave_it_the_hidden_frame_hides_it_not_nor_tells_the_frame() {
    let hers = set_down(&card(150, "dela"));
    let mut all = room(&hers);
    let el = json!({ "id": "hers", "type": "embeddable", "x": 150, "y": 200, "width": 100, "height": 40,
        "frameId": "g", "customData": { "canvas": hers } });
    all.insert("hers\n3\n1".to_owned(), el.to_string());
    let shown = see(&all, &|_| None);
    assert_eq!(shown.class["hers"], Class::Open);
    let told: Value = serde_json::from_str(&shown.shown["hers\n3\n1"]).unwrap();
    assert_eq!(told["frameId"], Value::Null, "{told}");
    // One of the game master's in the same frame stays hidden.
    assert_eq!(shown.class["in"], Class::Gone);
}

#[test]
fn a_reader_of_the_file_is_served_it_without_the_stamp() {
    for x in [150, 1150] {
        let mut nodes = hidden();
        nodes.push(set_down(&card(x, "dela")));
        let text = json!({ "nodes": nodes, "edges": [] }).to_string();
        let served = crate::canvas_secret::project(&text).into_owned();
        assert!(served.contains("dela"), "{served}");
        for leak in ["zq", OVER, "\"verso\""] {
            assert!(!served.contains(leak), "{leak}: {served}");
        }
    }
}

#[test]
fn only_what_lies_over_something_hidden_is_stamped() {
    let mut away = json!({ "customData": { "canvas": card(600, "dela") } });
    let boxes = hidden_boxes(&room(&card(600, "dela")));
    assert!(!stamp(&mut away, &boxes));
    let mut token = json!({ "customData": { "canvas": {
        "id": "t", "type": "file", "file": "Ana.md", "x": 150, "y": 200, "width": 40, "height": 40,
        "verso": { "token": {} } } } });
    assert!(!stamp(&mut token, &boxes), "a token goes by its scene");
    // A stroke carries it on itself.
    let mut pen =
        json!({ "id": "pen", "type": "freedraw", "x": 1100, "y": 90, "width": 9, "height": 9 });
    assert!(stamp(&mut pen, &boxes) && stands(&pen));
    unstamp(&mut pen);
    assert!(pen.get("customData").is_none(), "{pen}");
    // Shown again, there is nothing hidden to lie over.
    let mut nodes = hidden();
    nodes[0]["verso"]["secret"] = json!(false);
    let open = entries_of_canvas(&json!({ "nodes": [nodes[0]], "edges": [] }));
    assert!(hidden_boxes(&open).is_empty());
}
