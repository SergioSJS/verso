// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The scene's walls and doors (ADR 0121 item 7, step T8).

use serde_json::{Value, json};

use crate::board_sight::{self};
use crate::collab_board::tests::put;

/// `n` wall segments in the shape the editor writes (`verso.scene.walls`):
/// every tenth a door, every fortieth a secret one.
fn walls_of(n: usize) -> Value {
    let mut segments = Vec::with_capacity(n);
    for i in 0..n {
        let x = (i % 80) as f64 * 25.0 + 12.5;
        let y = (i / 80) as f64 * 25.0 + 0.5;
        let mut s = json!({ "id": format!("w{i:05}"), "line": [x, y, x + 25.0, y] });
        if i % 10 == 0 {
            s["door"] = if i % 40 == 0 {
                json!({ "secret": true })
            } else {
                json!({ "open": true })
            };
        }
        segments.push(s);
    }
    json!({ "version": 1, "segments": segments })
}

fn frame_with(walls: Value) -> Value {
    json!({ "type": "frame", "x": 0, "y": 0, "width": 2000, "height": 1300, "index": "a0", "name": "Cripta",
        "customData": { "canvas": { "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 2000, "height": 1300,
            "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 50, "origin": [0, 0], "unit": "ft", "distance": 5, "snap": true }, "walls": walls } } } } })
}

#[test]
#[ignore = "a measurement for ADR 0121 item 7 (N-I10): cargo test -p verso-server measured_walls -- --ignored --nocapture"]
fn measured_walls_four_thousand_segments() {
    let frame = frame_with(walls_of(4000));
    let node_json = frame["customData"]["canvas"].to_string();
    println!("MEASURE node json bytes: {}", node_json.len());
    println!("MEASURE frame element bytes: {}", frame.to_string().len());
    let doc = yrs::Doc::new();
    let first = put(&doc, "s", 1, 1, &frame);
    // A door toggled: the same frame, another version.
    let mut toggled = frame.clone();
    toggled["customData"]["canvas"]["verso"]["scene"]["walls"]["segments"][10]["door"] = json!({});
    let toggle = put(&doc, "s", 2, 2, &toggled);
    println!("MEASURE first put update bytes: {}", first.len());
    println!(
        "MEASURE toggle update bytes: {} (base64 {})",
        toggle.len(),
        toggle.len().div_ceil(3) * 4
    );
    // A room: the scene and 300 other elements, the projection per shadow.
    let mut room = board_sight::Entries::new();
    let mut add = |id: &str, v: &Value| {
        let mut v = v.clone();
        v["id"] = json!(id);
        v["version"] = json!(1);
        v["versionNonce"] = json!(1);
        room.insert(format!("{id}\n1\n1"), v.to_string());
    };
    add("s", &toggled);
    for i in 0..300 {
        add(
            &format!("c{i}"),
            &json!({ "type": "embeddable", "x": 2100 + i * 10, "y": 0, "width": 200, "height": 100,
            "customData": { "canvas": { "id": format!("c{i}"), "type": "text", "text": "x", "x": 2100, "y": 0, "width": 200, "height": 100 } } }),
        );
    }
    let lock = |_: &str| None;
    let t = std::time::Instant::now();
    let runs = 20;
    let mut served = 0;
    for _ in 0..runs {
        let sight = board_sight::see(&room, &lock);
        served = sight.shown.values().map(String::len).sum::<usize>();
    }
    println!(
        "MEASURE projection per shadow: {:?} each (mean of {runs}); the room served {served} bytes",
        t.elapsed() / runs
    );
    let shown = board_sight::see(&room, &lock).shown;
    let scene = shown
        .iter()
        .find(|(k, _)| k.starts_with("s\n"))
        .map(|(_, v)| v.len());
    println!("MEASURE the scene as a player is served it: {scene:?} bytes");
}
