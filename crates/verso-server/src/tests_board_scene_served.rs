// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The scene as a player is served it (Fable 2026-11-22 server B1) never
//! refuses a player who is served it: the cases of the server's end-to-end
//! tests (board-video-map, board-fog-tiles, board-drawn-scene), where a
//! player who only sees the board opens it in her window. Her window makes
//! the board's room; no window of the whole board drew the file into it
//! yet, so the room holds no scene of its own — and the judge, reading the
//! room alone, served her no scene at all: no video, no fogged map, no
//! drawn one. The board is the file with the room laid over.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::tests_board_fog::fog_item;
use crate::tests_board_players::{PATH, access, exchange, join};
use crate::tests_board_video_open::{CANARIES, args, made, staged};
use crate::tests_campaign::{Mesa, mesa};

/// What only the game master is served of the fogged scenes below.
const FOGGED: &[&str] = &["zqmapa", "zqdrawdark", "\"cover\"", "\"op\""];

/// Ana's map answer for the scene "s", her window having opened the room.
async fn her_map(m: &mut Mesa) -> Value {
    let (joined, _, _) = join(&mut m.ana, FOGGED).await;
    assert!(joined.get("ok").is_some(), "{joined}");
    let a = json!({ "table": null, "board": PATH, "scene": "s" });
    exchange(&mut m.ana, "table_fog_map", a, FOGGED).await.0
}

/// A board of the scene "s" (`scene`, among `nodes`), its right half
/// covered, written by the game master; Ana and Bia only see it.
async fn fogged(scene: Value, mut nodes: Vec<Value>, mut drawing: Vec<Value>) -> Mesa {
    let mut m = mesa().await;
    let mut cover = fog_item(1, json!(["rect", "cover", 400, 0, 400, 600]));
    cover["id"] = json!("zqfog1");
    drawing.push(cover);
    nodes.insert(0, scene);
    let text =
        json!({ "nodes": nodes, "edges": [], "verso": { "version": 1, "drawing": drawing } });
    made(
        &mut m,
        "create_file",
        json!({ "path": PATH, "base64": STANDARD.encode(text.to_string()) }),
    )
    .await;
    access(&m, &[]);
    m
}

#[test]
fn a_player_who_opened_the_room_is_served_its_open_video_scene() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        access(&m, &[]);
        let (joined, _, _) = join(&mut m.ana, &[]).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args(), CANARIES).await;
        assert_eq!(map["ok"]["state"], "video", "{map}");
        assert_eq!(map["ok"]["w"], 800.0, "{map}");
    });
}

#[test]
fn a_player_who_opened_the_room_is_served_its_fogged_picture_scene() {
    crate::tests::block_on(async {
        let scene = json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 800, "height": 600,
            "verso": { "scene": { "version": 1, "map": "m", "grid": { "type": "square", "size": 50 } } } });
        let map = json!({ "id": "m", "type": "file", "file": "zqmapa.png", "x": 0, "y": 0, "width": 800, "height": 600 });
        let mut m = fogged(scene, vec![map], Vec::new()).await;
        made(
            &mut m,
            "create_file",
            json!({ "path": "zqmapa.png", "base64": STANDARD.encode(b"\x89PNG\r\n\x1a\n") }),
        )
        .await;
        // No tiles cut yet: the map is missing to her, not none.
        let map = her_map(&mut m).await;
        assert_eq!(map["ok"]["state"], "missing", "{map}");
    });
}

#[test]
fn a_player_who_opened_the_room_is_served_its_fogged_drawn_scene() {
    crate::tests::block_on(async {
        let scene = json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 800, "height": 600,
            "verso": { "scene": { "version": 1, "drawn": true, "grid": { "type": "square", "size": 50 } } } });
        let dark = json!({ "id": "zqdrawdark", "type": "rectangle", "x": 480, "y": 80, "width": 240, "height": 200,
            "strokeColor": "#e03131", "frameId": "s", "index": "b2" });
        let mut m = fogged(scene, Vec::new(), vec![dark]).await;
        let map = her_map(&mut m).await;
        assert_eq!(map["ok"]["state"], "missing", "{map}");
    });
}

#[test]
fn a_secret_scene_stays_none_in_a_room_only_players_opened() {
    crate::tests::block_on(async {
        for what in ["scene", "map"] {
            let mut scene = json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 800, "height": 600,
                "verso": { "scene": { "version": 1, "map": "m", "grid": { "type": "square", "size": 50 } } } });
            let mut map = json!({ "id": "m", "type": "file", "file": "zqmapa.png", "x": 0, "y": 0, "width": 800, "height": 600 });
            if what == "scene" {
                scene["verso"]["secret"] = json!(true);
            } else {
                map["verso"] = json!({ "secret": true });
            }
            let mut m = fogged(scene, vec![map], Vec::new()).await;
            let got = her_map(&mut m).await;
            assert_eq!(got["ok"]["state"], "none", "{what}: {got}");
            assert_eq!(got["ok"]["w"], 0.0, "{what}: {got}");
        }
    });
}
