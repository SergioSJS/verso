// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A video map (ADR 0121 item 9, "As built (a video map)"), against a real
//! server: the canary. A video cannot be masked a tile at a time, so a
//! player of a scene whose fog hides anything is served neither the
//! video's bytes nor its path — not by the board's projection (another card
//! naming the same video outside the scene too), not by the file route,
//! not in her device's listing, not by the map's answer — even when a
//! released note links the video; her map is the poster's tiles. Where the
//! scene hides nothing her window is served the video by the scene's own
//! address, never its path (the real-app test of 2026-11-21, B1:
//! `tests_board_video_open`), and the game master always has the file.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::access::Level;
use crate::tests_board_fog::fog_item;
use crate::tests_board_players::{PATH, access, exchange};
use crate::tests_campaign::{Mesa, mesa};

/// What only the game master is served: the fogged scene's video, by its
/// name and its bytes, and its poster's.
const CANARIES: &[&str] = &["zqvideo", "zqbytes", "zqposter"];

/// A video's bytes: an MP4's first box, then the canary.
fn video(canary: &str) -> String {
    let mut b = vec![0, 0, 0, 0x18];
    b.extend_from_slice(b"ftypmp42\0\0\0\0mp42isom");
    b.extend_from_slice(canary.as_bytes());
    STANDARD.encode(b)
}

/// The board: the scene "s" covered on its right half, its map the video
/// `zqvideo.mp4`, and a card naming the same video far outside the scene;
/// the scene "r" beside it with no fog, its map the video `rio.mp4`.
fn board() -> String {
    board_lit(false)
}

/// [`board`], or with `lit`, the merged tree's case (the lighting of ADR
/// 0121 item 11, A–E): no painted fog, the scene "s" dark with a lamp over
/// it and token vision on (it hides what no token sees), the scene "r"
/// dark with a lamp and no vision (lighting visual only: it hides nothing).
fn board_lit(lit: bool) -> String {
    let card = |id: &str, file: &str, x: i64, w: i64| json!({ "id": id, "type": "file", "file": file, "x": x, "y": 0, "width": w, "height": 600 });
    let scene = |id: &str, map: &str, x: i64| {
        json!({ "id": id, "type": "group", "label": id, "x": x, "y": 0, "width": 800, "height": 600,
            "verso": { "scene": { "version": 1, "map": map, "grid": { "type": "square", "size": 50 } } } })
    };
    let mut cover = fog_item(1, json!(["rect", "cover", 400, 0, 400, 600]));
    cover["id"] = json!("f1");
    let (mut s, mut r) = (scene("s", "m", 0), scene("r", "mr", 1000));
    let drawing = if lit {
        for (n, x) in [(&mut s, 400), (&mut r, 1400)] {
            n["verso"]["scene"]["light"] = json!("dark");
            n["verso"]["scene"]["lights"] =
                json!([{ "id": "lamp", "x": x, "y": 300, "bright": 400, "dim": 800 }]);
        }
        s["verso"]["scene"]["vision"] = json!({});
        json!([])
    } else {
        json!([cover])
    };
    json!({
        "nodes": [
            s,
            card("m", "zqvideo.mp4", 0, 800),
            card("copia", "zqvideo.mp4", 5000, 100),
            r,
            card("mr", "rio.mp4", 1000, 800),
        ],
        "edges": [],
        "verso": { "version": 1, "drawing": drawing }
    })
    .to_string()
}

async fn made(m: &mut Mesa, cmd: &str, args: Value) {
    let got = m.owner.call(cmd, args).await;
    assert!(got.get("ok").is_some(), "{cmd}: {got}");
}

/// The table of `tests_campaign` with the board above, Ana editing it, a
/// released note that links the fogged scene's video, and its poster made.
async fn staged() -> Mesa {
    staged_board(board()).await
}

async fn staged_board(board: String) -> Mesa {
    let mut m = mesa().await;
    for (path, b64) in [
        ("zqvideo.mp4", video("zqbytes")),
        ("rio.mp4", video("aberto")),
        ("zqvideo.poster.jpg", STANDARD.encode("zqposter")),
        (PATH, STANDARD.encode(board)),
    ] {
        made(
            &mut m,
            "create_file",
            json!({ "path": path, "base64": b64 }),
        )
        .await;
    }
    made(
        &mut m,
        "create_note",
        json!({ "name": "Folheto", "text": "A caverna: ![[zqvideo.mp4]]\n" }),
    )
    .await;
    made(&mut m, "reindex", json!({})).await;
    made(
        &mut m,
        "campaign_release",
        json!({ "paths": ["Folheto.md"], "released": true }),
    )
    .await;
    let ana = m.ana_id.clone();
    access(&m, &[(&ana, Level::Edit)]);
    m
}

/// `path` over the file route, as `cookie`'s account: its status and bytes.
async fn file(m: &Mesa, cookie: &str, path: &str) -> (bool, String) {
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

fn args(scene: &str) -> Value {
    json!({ "table": null, "board": PATH, "scene": scene })
}

#[test]
fn a_player_in_a_fogged_scene_never_gets_its_video_nor_its_path() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        let gm = m.admin.cookie.clone();
        let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        // The game master: the video, its poster, the scene's map whole.
        for p in ["zqvideo.mp4", "zqvideo.poster.jpg", "rio.mp4"] {
            assert!(file(&m, &gm, p).await.0, "the game master's {p}");
        }
        let state = m.owner.call("table_fog_tiles", args("s")).await;
        assert_eq!(state["ok"]["picture"], "zqvideo.poster.jpg", "{state}");
        assert_eq!(state["ok"]["needed"], true, "{state}");
        // Ana: the board's projection, read and synced, names neither the
        // video nor its poster — not its map card, not the copy outside the
        // scene; nor the other scene's video, open (B1 of 2026-11-21).
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), CANARIES).await;
            assert!(!read.to_string().contains("rio.mp4"), "{cmd}: {read}");
        }
        // Her device's listing: not there.
        let (listed, _) = exchange(&mut m.ana, "sync_state", json!({}), CANARIES).await;
        assert!(listed["ok"]["files"].is_array(), "{listed}");
        // The map's answer: not the video's path, nor the poster's.
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args("s"), CANARIES).await;
        assert!(map.get("ok").is_some(), "{map}");
        // The file route: the video and its poster refused, though a
        // released note links the video; the open scene's video too, by its
        // path (served by the scene's address).
        for p in ["zqvideo.mp4", "zqvideo.poster.jpg"] {
            let (ok, body) = file(&m, &ana.cookie, p).await;
            assert!(!ok, "{p} served to a player in a fogged scene");
            assert!(
                !body.contains("zqbytes") && !body.contains("zqposter"),
                "{p}: {body}"
            );
        }
        let (ok, body) = file(&m, &ana.cookie, "rio.mp4").await;
        assert!(
            !ok && !body.contains("aberto"),
            "the open scene's video by its path: {body}"
        );
        let (open, _) = exchange(&mut m.ana, "table_fog_map", args("r"), CANARIES).await;
        assert_eq!(open["ok"]["state"], "video", "{open}");
        // The note that links it: her copy does not open it either.
        let (note, _) = exchange(
            &mut m.ana,
            "sync_read",
            json!({ "path": "Folheto.md", "offset": 0 }),
            &["zqbytes", "zqposter"],
        )
        .await;
        assert!(note.get("ok").is_some(), "{note}");
    });
}

#[test]
fn a_dark_video_scene_with_vision_never_serves_its_video_and_one_without_does() {
    // The merge of the video rule with the lighting (2026-11-21): a dark,
    // lit scene with token vision hides what no token sees, so its video is
    // withheld as under fog; a dark scene without vision hides nothing
    // (item 11, A), so its video is served — by the scene's address, never
    // its path (B1 of 2026-11-21).
    crate::tests::block_on(async {
        let mut m = staged_board(board_lit(true)).await;
        let gm = m.admin.cookie.clone();
        let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        for p in ["zqvideo.mp4", "zqvideo.poster.jpg", "rio.mp4"] {
            assert!(file(&m, &gm, p).await.0, "the game master's {p}");
        }
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), CANARIES).await;
            assert!(!read.to_string().contains("rio.mp4"), "{cmd}: {read}");
        }
        let (listed, _) = exchange(&mut m.ana, "sync_state", json!({}), CANARIES).await;
        assert!(listed["ok"]["files"].is_array(), "{listed}");
        for p in ["zqvideo.mp4", "zqvideo.poster.jpg"] {
            let (ok, body) = file(&m, &ana.cookie, p).await;
            assert!(!ok, "{p} served to a player in a dark scene with vision");
            assert!(
                !body.contains("zqbytes") && !body.contains("zqposter"),
                "{p}: {body}"
            );
        }
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args("r"), CANARIES).await;
        assert_eq!(map["ok"]["state"], "video", "{map}");
        let at = map["ok"]["video"].as_str().unwrap_or_default().to_owned();
        let (ok, body) = file(&m, &ana.cookie, &at).await;
        assert!(
            ok && body.contains("aberto"),
            "the dark scene without vision's video: {body}"
        );
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args("s"), CANARIES).await;
        assert_ne!(map["ok"]["state"], "video", "{map}");
    });
}
