// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A video map whose scene hides nothing (the real-app test of 2026-11-21,
//! B1 and I1), against a real server: the canaries. Before, such a scene
//! sent the player the video's path in the board she was served (a card
//! "not found in the folder"), and once revealed the video appeared in her
//! tree. Now she is served neither its path nor a listing of it, on any
//! command or route; her window is told the scene's own address by
//! `table_fog_map` (`scene_video`), which serves the video while the scene
//! hides nothing and refuses it the moment anything is hidden, to anyone
//! but the account it was made for.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::access::Level;
use crate::tests_board_fog::fog_item;
use crate::tests_board_players::{PATH, access, exchange};
use crate::tests_campaign::{Mesa, mesa};

/// The video's name and its bytes: never in anything a player is sent but
/// the bytes at the scene's address.
pub(crate) const CANARIES: &[&str] = &["zqrio", "zqopen"];
pub(crate) const VIDEO: &str = "Mapas/zqrio.mp4";

pub(crate) fn video() -> String {
    let mut b = vec![0, 0, 0, 0x18];
    b.extend_from_slice(b"ftypmp42\0\0\0\0mp42isom");
    b.extend_from_slice(b"zqopen");
    STANDARD.encode(b)
}

/// The board: the scene "r", its map the video, no fog; with `covered`,
/// its right half covered.
fn board(covered: bool) -> String {
    let mut cover = fog_item(1, json!(["rect", "cover", 400, 0, 400, 600]));
    cover["id"] = json!("f1");
    cover["customData"]["verso"]["fog"]["of"] = json!("r");
    json!({
        "nodes": [
            { "id": "r", "type": "group", "label": "r", "x": 0, "y": 0, "width": 800, "height": 600,
              "verso": { "scene": { "version": 1, "map": "mr", "grid": { "type": "square", "size": 50 } } } },
            { "id": "mr", "type": "file", "file": VIDEO, "x": 0, "y": 0, "width": 800, "height": 600 },
        ],
        "edges": [],
        "verso": { "version": 1, "drawing": if covered { json!([cover]) } else { json!([]) } }
    })
    .to_string()
}

pub(crate) async fn made(m: &mut Mesa, cmd: &str, args: Value) -> Value {
    let got = m.owner.call(cmd, args).await;
    assert!(got.get("ok").is_some(), "{cmd}: {got}");
    got
}

pub(crate) async fn staged() -> Mesa {
    let mut m = mesa().await;
    for (path, b64) in [(VIDEO, video()), (PATH, STANDARD.encode(board(false)))] {
        made(
            &mut m,
            "create_file",
            json!({ "path": path, "base64": b64 }),
        )
        .await;
    }
    made(&mut m, "reindex", json!({})).await;
    let ana = m.ana_id.clone();
    access(&m, &[(&ana, Level::Edit)]);
    m
}

pub(crate) async fn get(m: &Mesa, cookie: &str, path: &str) -> (bool, String) {
    let res = reqwest::Client::new()
        .get(m.r.url(&format!("/f/{}/{path}", m.id)))
        .header("cookie", cookie)
        .send()
        .await
        .unwrap();
    let ok = res.status().is_success();
    (
        ok,
        String::from_utf8_lossy(&res.bytes().await.unwrap()).into_owned(),
    )
}

pub(crate) fn args() -> Value {
    json!({ "table": null, "board": PATH, "scene": "r" })
}

#[test]
fn an_open_video_scene_never_names_its_video_to_a_player() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        let gm = m.admin.cookie.clone();
        let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        // The game master: the file itself.
        let (ok, body) = get(&m, &gm, VIDEO).await;
        assert!(ok && body.contains("zqopen"), "the game master's video");
        // Ana: the board she is served, her listings and her device's sync
        // name it nowhere (each answer checked for the canaries).
        for (cmd, a) in [
            ("read_text", json!({ "path": PATH })),
            ("read_file_text", json!({ "path": PATH })),
            ("list_files", json!({})),
            ("list_entries", json!({})),
            ("sync_state", json!({})),
        ] {
            let (got, _) = exchange(&mut m.ana, cmd, a, CANARIES).await;
            assert!(got.get("ok").is_some(), "{cmd}: {got}");
        }
        // The file route refuses it by its path.
        let (ok, body) = get(&m, &ana.cookie, VIDEO).await;
        assert!(!ok && !body.contains("zqopen"), "{body}");
        // The map's answer: the scene's own address, in the map card's box.
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args(), CANARIES).await;
        assert_eq!(map["ok"]["state"], "video", "{map}");
        assert_eq!(map["ok"]["w"], 800.0, "{map}");
        let at = map["ok"]["video"].as_str().unwrap_or_default().to_owned();
        assert!(at.starts_with(crate::scene_video::PREFIX), "{map}");
        // Served there, with byte ranges as a `<video>` asks.
        let (ok, body) = get(&m, &ana.cookie, &at).await;
        assert!(ok && body.contains("zqopen"), "the scene's video: {body}");
        let res = reqwest::Client::new()
            .get(m.r.url(&format!("/f/{}/{at}", m.id)))
            .header("cookie", &ana.cookie)
            .header("range", "bytes=0-3")
            .send()
            .await
            .unwrap();
        assert_eq!(res.status().as_u16(), 206);
        assert_eq!(res.headers()["content-type"], "video/mp4");
        // The game master is told the scene whole: the card is his.
        let mine = made(&mut m, "table_fog_map", args()).await;
        assert_eq!(mine["ok"]["state"], "whole", "{mine}");
    });
}

#[test]
fn a_scenes_address_is_refused_once_anything_is_hidden_and_to_anyone_else() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let bia = crate::tests::sign_in(&m.r, "bia@casa.lan", "a senha da bia").await;
        let bia_id = m.bia_id.clone();
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit), (&bia_id, Level::Edit)]);
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args(), CANARIES).await;
        let at = map["ok"]["video"].as_str().unwrap_or_default().to_owned();
        assert!(get(&m, &ana.cookie, &at).await.0, "{map}");
        // Another player, with Ana's address: not hers.
        let (ok, body) = get(&m, &bia.cookie, &at).await;
        assert!(
            !ok && !body.contains("zqopen"),
            "Bia was served Ana's address"
        );
        // An address made up: nothing.
        let made_up = format!("{}nope", crate::scene_video::PREFIX);
        assert!(!get(&m, &ana.cookie, &made_up).await.0);
        // The game master covers half of the scene: the same address is
        // refused at once, and the map's answer is the poster's tiles.
        let read = made(&mut m, "read_text", json!({ "path": PATH })).await;
        let revision = read["ok"]["revision"]
            .as_str()
            .unwrap_or_default()
            .to_owned();
        made(
            &mut m,
            "write_text",
            json!({ "path": PATH, "text": board(true), "revision": revision }),
        )
        .await;
        let (ok, body) = get(&m, &ana.cookie, &at).await;
        assert!(!ok && !body.contains("zqopen"), "served under fog: {body}");
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args(), CANARIES).await;
        assert_ne!(map["ok"]["state"], "video", "{map}");
        assert_eq!(map["ok"]["video"], "", "{map}");
    });
}

/// A video map turned on the game master's board, no fog (item 4 of the
/// review of 2026-12-06): the map's answer carries the card's angle, so her
/// window draws the video turned as his card is, not upright.
#[test]
fn a_turned_video_map_is_served_with_its_angle() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args(), CANARIES).await;
        assert_eq!(map["ok"]["state"], "video", "{map}");
        assert_eq!(map["ok"]["angle"], 0.0, "{map}");
        let mut turned: Value = serde_json::from_str(&board(false)).unwrap();
        turned["nodes"][1]["verso"] = json!({ "angle": 0.5 });
        let read = made(&mut m, "read_text", json!({ "path": PATH })).await;
        let revision = read["ok"]["revision"]
            .as_str()
            .unwrap_or_default()
            .to_owned();
        made(
            &mut m,
            "write_text",
            json!({ "path": PATH, "text": turned.to_string(), "revision": revision }),
        )
        .await;
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args(), CANARIES).await;
        assert_eq!(map["ok"]["state"], "video", "{map}");
        assert_eq!(map["ok"]["angle"], 0.5, "{map}");
    });
}
