// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a player who reads a board is served of the pin of a note hidden
//! from her: a pin, where it is, and nothing of the note.

use base64::Engine as _;
use serde_json::{Value, json};

use crate::tests::block_on;
use crate::tests_board_players::{PATH, access, join};
use crate::tests_campaign::mesa;

/// The pin of a hidden note is served as a pin, so that her window draws a
/// pin with a lock (it was a card with its words cut, 2026-12-22): that, its
/// place, and nothing else of it — not its room's key, its colour, its name.
#[test]
fn the_pin_of_a_hidden_note_is_served_as_a_locked_pin_and_nothing_else_of_it() {
    block_on(async {
        let mut m = mesa().await;
        let board = json!({ "nodes": [
            { "id": "p-hid", "type": "file", "file": "Barão Zq.md", "subpath": "#Zqtrecho", "color": "#zqcor1", "x": 1, "y": 2, "width": 32, "height": 32, "verso": { "pin": true, "key": "Zq7" } },
            { "id": "p-gone", "type": "file", "file": "Nada Zq.md", "x": 1, "y": 2, "width": 32, "height": 32, "verso": { "pin": true } },
            { "id": "k-hid", "type": "file", "file": "Barão Zq.md", "x": 1, "y": 2, "width": 200, "height": 100 },
        ], "edges": [] })
        .to_string();
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": "Pinos.canvas", "base64": base64::engine::general_purpose::STANDARD.encode(board) }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        m.owner
            .call(
                "campaign_release",
                json!({ "paths": ["Pinos.canvas"], "released": true }),
            )
            .await;
        let read = m
            .ana
            .ask("read_text", json!({ "path": "Pinos.canvas" }))
            .await;
        let text = read["ok"]["text"].as_str().unwrap();
        for leak in ["Zq", "zq", "Nada", "file"] {
            assert!(!text.contains(leak), "{leak}: {text}");
        }
        let json: Value = serde_json::from_str(text).unwrap();
        let nodes = json["nodes"].as_array().unwrap();
        assert_eq!(nodes[0]["verso"], json!({ "locked": true, "pin": true }));
        assert_eq!(nodes[0]["type"], "text");
        assert_eq!(nodes[1]["verso"], nodes[0]["verso"], "hidden vs not there");
        assert!(nodes[2]["verso"].get("pin").is_none(), "{text}");
    });
}

/// A player who opens the board before the game master's window drew it in
/// is told the file by the room, not by `read_text`: the same locked pin.
#[test]
fn the_room_nobody_drew_in_tells_a_reader_the_same_locked_pin() {
    block_on(async {
        let mut m = mesa().await;
        let board = json!({ "nodes": [
            { "id": "p-hid", "type": "file", "file": "Barão Zq.md", "color": "#zqcor1", "x": 1, "y": 2, "width": 32, "height": 32, "verso": { "pin": true, "key": "Zq7" } },
        ], "edges": [] })
        .to_string();
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": PATH, "base64": base64::engine::general_purpose::STANDARD.encode(board) }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        access(&m, &[]);
        let (joined, bia, _) = join(&mut m.bia, &["zq", "Zq"]).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        let base: Value = serde_json::from_str(&bia.base()).unwrap();
        let read = m.bia.call("read_text", json!({ "path": PATH })).await;
        let theirs: Value = serde_json::from_str(read["ok"]["text"].as_str().unwrap()).unwrap();
        assert_eq!(base["nodes"], theirs["nodes"], "{base}");
        assert_eq!(
            base["nodes"][0]["verso"],
            json!({ "locked": true, "pin": true })
        );
    });
}
