// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A scene's video address against what the game master hides after he
//! gave it (Fable 2026-11-22 server B1): the canaries. "Hides nothing from
//! her" is more than no fog: a scene made secret, a map card made secret,
//! a scene or a map card deleted in the open room take the video back at
//! once, on the same address, and `table_fog_map` never answers a video
//! (nor its card's box) for a scene she is not served, secret from the
//! start included.

use serde_json::{Value, json};

use crate::collab_board::tests::put;
use crate::tests_board_players::{PATH, exchange, join, seeded, send};
use crate::tests_board_video_open::{CANARIES, VIDEO, args, get, made, staged};
use crate::tests_campaign::Mesa;

/// The board: the scene "r", its map the video, no fog; `secret` marks the
/// scene's group or the map card secret (`"scene"`, `"map"`).
fn board(secret: Option<&str>) -> String {
    let mut scene = json!({ "id": "r", "type": "group", "label": "r", "x": 0, "y": 0, "width": 800, "height": 600,
        "verso": { "scene": { "version": 1, "map": "mr", "grid": { "type": "square", "size": 50 } } } });
    let mut map = json!({ "id": "mr", "type": "file", "file": VIDEO, "x": 0, "y": 0, "width": 800, "height": 600 });
    match secret {
        Some("scene") => scene["verso"]["secret"] = json!(true),
        Some("map") => map["verso"] = json!({ "secret": true }),
        _ => {}
    }
    json!({ "nodes": [scene, map], "edges": [], "verso": { "version": 1, "drawing": [] } })
        .to_string()
}

async fn write(m: &mut Mesa, text: &str) {
    let read = made(m, "read_text", json!({ "path": PATH })).await;
    let revision = read["ok"]["revision"]
        .as_str()
        .unwrap_or_default()
        .to_owned();
    made(
        m,
        "write_text",
        json!({ "path": PATH, "text": text, "revision": revision }),
    )
    .await;
}

/// Ana's address for the open scene, served to her now.
async fn address(m: &mut Mesa, cookie: &str) -> String {
    let (map, _) = exchange(&mut m.ana, "table_fog_map", args(), CANARIES).await;
    assert_eq!(map["ok"]["state"], "video", "{map}");
    let at = map["ok"]["video"].as_str().unwrap_or_default().to_owned();
    let (ok, body) = get(m, cookie, &at).await;
    assert!(ok && body.contains("zqopen"), "the open scene's video");
    at
}

/// The address and the map's answer both refuse the video now.
async fn taken_back(m: &mut Mesa, cookie: &str, at: &str, what: &str) {
    let (ok, body) = get(m, cookie, at).await;
    assert!(!ok && !body.contains("zqopen"), "{what}: served at {at}");
    let (map, _) = exchange(&mut m.ana, "table_fog_map", args(), CANARIES).await;
    assert_ne!(map["ok"]["state"], "video", "{what}: {map}");
    assert_eq!(map["ok"]["video"], "", "{what}: {map}");
    assert_eq!(map["ok"]["w"], 0.0, "{what}: the card's box told: {map}");
}

#[test]
fn a_scene_or_map_card_made_secret_takes_the_video_back() {
    crate::tests::block_on(async {
        for what in ["scene", "map"] {
            let mut m = staged().await;
            let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
            let at = address(&mut m, &ana.cookie).await;
            write(&mut m, &board(Some(what))).await;
            taken_back(&mut m, &ana.cookie, &at, what).await;
            // Open again: served again (the judge is of now, not a ban).
            write(&mut m, &board(None)).await;
            assert!(get(&m, &ana.cookie, &at).await.0, "{what} opened again");
        }
    });
}

#[test]
fn a_scene_secret_from_the_start_is_given_no_address() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        write(&mut m, &board(Some("scene"))).await;
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args(), CANARIES).await;
        assert_eq!(map["ok"]["state"], "none", "a secret scene answered: {map}");
        assert_eq!(map["ok"]["video"], "", "{map}");
    });
}

/// The game master's window draws the board's two nodes into its room.
async fn seeded_room(m: &mut Mesa) -> yrs::Doc {
    let (_, copy, _) = join(&mut m.owner, &[]).await;
    let canvas: Value = serde_json::from_str(&board(None)).unwrap();
    let mut updates: Vec<Vec<u8>> = canvas["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .enumerate()
        .map(|(i, n)| {
            let id = n["id"].as_str().unwrap();
            put(&copy.doc, id, 1, 5, &element(n, &format!("a{i}"), false))
        })
        .collect();
    updates.push(seeded(&copy.doc));
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    copy.doc
}

fn element(n: &Value, index: &str, deleted: bool) -> Value {
    let kind = if n["type"] == "group" {
        "frame"
    } else {
        "embeddable"
    };
    json!({ "type": kind, "x": n["x"], "y": n["y"], "width": n["width"], "height": n["height"],
        "index": index, "isDeleted": deleted, "link": "https://verso.invalid/board-node",
        "customData": { "canvas": n } })
}

#[test]
fn a_scene_or_map_card_deleted_in_the_room_takes_the_video_back() {
    crate::tests::block_on(async {
        for (id, n) in [("mr", 1), ("r", 0)] {
            let mut m = staged().await;
            let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
            let doc = seeded_room(&mut m).await;
            let at = address(&mut m, &ana.cookie).await;
            let canvas: Value = serde_json::from_str(&board(None)).unwrap();
            let node = &canvas["nodes"][n];
            let gone = put(&doc, id, 2, 7, &element(node, &format!("a{n}"), true));
            let (sent, _) = send(&mut m.owner, &gone, &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
            taken_back(&mut m, &ana.cookie, &at, id).await;
        }
    });
}
