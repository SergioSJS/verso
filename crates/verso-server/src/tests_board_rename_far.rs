// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A board renamed by a player of the table, against a real server (Fable
//! 2026-11-22 server B2): the canary. A teleport point of another board
//! follows the rename (ADR 0121 item 21, DECIDED 2026-11-21), and that
//! board's rewrite is the server's to write, "sem contar": its whole text —
//! walls, secret pins, the game master's keys — is never in her answer,
//! whatever her rights on it (she is served a board only cut).

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::json;

use crate::access::{Level, NodeSet};
use crate::tests_board_players::{PATH, exchange};
use crate::tests_campaign::{Mesa, mesa};

/// The hall: the board with the point (the players' tests' own path).
const HALL: &str = PATH;
const TOWER: &str = "Torre.canvas";
const CANARIES: &[&str] = &["zqwall", "zqpin"];

fn hall() -> String {
    json!({
        "nodes": [
            { "id": "s", "type": "group", "label": "Salão", "x": 0, "y": 0, "width": 700, "height": 700,
              "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 70 },
                "walls": { "version": 1, "segments": [{ "id": "zqwall", "line": [350, 0, 350, 700] }] },
                "teleports": [{ "id": "tp", "at": [105, 105], "board": TOWER, "to": "tp-up" }] } } },
            { "id": "zqpin", "type": "text", "text": "zqpin do mestre", "verso": { "secret": true },
              "x": 900, "y": 0, "width": 40, "height": 40 },
        ],
        "edges": [],
    })
    .to_string()
}

fn tower() -> String {
    json!({
        "nodes": [
            { "id": "t", "type": "group", "label": "Torre", "x": 0, "y": 0, "width": 700, "height": 700,
              "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 70 },
                "teleports": [{ "id": "tp-up", "at": [105, 105] }] } } },
        ],
        "edges": [],
    })
    .to_string()
}

async fn staged() -> Mesa {
    let mut m = mesa().await;
    for (path, text) in [(HALL, hall()), (TOWER, tower())] {
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": path, "base64": STANDARD.encode(text) }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
    }
    let walked = m.owner.call("reindex", json!({})).await;
    assert!(walked.get("ok").is_some(), "{walked}");
    // Ana edits both boards (K.6: a rename of one is hers).
    for path in [HALL, TOWER] {
        let set = NodeSet {
            whole: Level::See,
            rows: [(m.ana_id.clone(), Level::Edit)].into_iter().collect(),
        };
        m.r.server.db.access_put(&m.id, path, set).unwrap();
    }
    crate::campaign::forget(&m.r.server, &m.id);
    m
}

#[test]
fn a_players_rename_of_a_far_board_never_hands_her_the_hall_whole() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        let (got, _) = exchange(
            &mut m.ana,
            "rename_entry",
            json!({ "from": TOWER, "to": "Torre2.canvas" }),
            CANARIES,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let rewrites = got["ok"]["rewrites"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        assert!(
            rewrites.iter().all(|w| w["path"] != HALL),
            "the hall's rewrite was hers: {got}"
        );
        // The server wrote the hall's point anew itself.
        let read = m.owner.call("read_text", json!({ "path": HALL })).await;
        let text = read["ok"]["text"].as_str().unwrap_or_default();
        assert!(
            text.contains("Torre2.canvas"),
            "the point kept the old path: {text}"
        );
        assert!(text.contains("zqwall"), "the hall's walls kept: {text}");
    });
}
