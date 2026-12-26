// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The video rule on a player's command path (Fable 2026-11-21 server B2):
//! a withheld video map, and its poster, are kept from her by every
//! command her window asks — `read_file_text`, `list_files`,
//! `list_entries`, the folder's change events — not only by the file route
//! and her device's sync. Two cases: the video inside the table, embedded
//! by a released note (which opens it as an attachment), and the video
//! kept beside the table's root (`Mapas/` beside `Mundo Zq/`), which no
//! table's own rule ever judges.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::tests_board_fog::fog_item;
use crate::tests_board_players::{exchange, hear};
use crate::tests_campaign::{Mesa, mesa};

const CANARIES: &[&str] = &["zqvideo", "zqbytes", "zqposter"];

fn video() -> String {
    let mut b = vec![0, 0, 0, 0x18];
    b.extend_from_slice(b"ftypmp42\0\0\0\0mp42isom");
    b.extend_from_slice(b"zqbytes");
    STANDARD.encode(b)
}

/// A board whose fogged scene's map is the video at `map`.
fn board(map: &str) -> String {
    let mut cover = fog_item(1, json!(["rect", "cover", 400, 0, 400, 600]));
    cover["id"] = json!("f1");
    json!({
        "nodes": [
            { "id": "s", "type": "group", "label": "s", "x": 0, "y": 0, "width": 800, "height": 600,
              "verso": { "scene": { "version": 1, "map": "m", "grid": { "type": "square", "size": 50 } } } },
            { "id": "m", "type": "file", "file": map, "x": 0, "y": 0, "width": 800, "height": 600 },
        ],
        "edges": [],
        "verso": { "version": 1, "drawing": [cover] }
    })
    .to_string()
}

async fn made(m: &mut Mesa, cmd: &str, args: Value) {
    let got = m.owner.call(cmd, args).await;
    assert!(got.get("ok").is_some(), "{cmd}: {got}");
}

async fn create(m: &mut Mesa, path: &str, b64: String) {
    made(m, "create_file", json!({ "path": path, "base64": b64 })).await;
}

/// The folder's change of `paths` told to its windows, as a device's sync
/// (or the watcher) tells it.
fn told(m: &Mesa, paths: &[&str]) {
    let server = &m.r.server;
    let key = verso_service::lock(&server.keys)
        .iter()
        .find(|(_, f)| **f == m.id)
        .map(|(k, _)| k.clone())
        .expect("the folder's key");
    crate::campaign::forget_files(server, &m.id);
    let changed: Vec<String> = paths.iter().map(|p| (*p).to_owned()).collect();
    crate::sync::told(server, &key, &changed, &[], &[]);
}

/// What her window asks, none of it naming the video nor its poster.
async fn asks(m: &mut Mesa, dir: &str) {
    for p in [
        format!("{dir}zqvideo.mp4"),
        format!("{dir}zqvideo.poster.jpg"),
    ] {
        let (read, _) =
            exchange(&mut m.ana, "read_file_text", json!({ "path": p }), CANARIES).await;
        assert!(read.get("err").is_some(), "{p}: {read}");
    }
    for cmd in ["list_files", "list_entries", "list_folders", "sync_state"] {
        let (got, _) = exchange(&mut m.ana, cmd, json!({}), CANARIES).await;
        assert!(got.get("ok").is_some(), "{cmd}: {got}");
    }
}

#[test]
fn a_withheld_video_a_released_note_embeds_is_kept_from_every_command() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        create(
            &mut m,
            "Quadro.canvas",
            STANDARD.encode(board("zqvideo.mp4")),
        )
        .await;
        create(&mut m, "zqvideo.mp4", video()).await;
        create(&mut m, "zqvideo.poster.jpg", STANDARD.encode("zqposter")).await;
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
        hear(&mut m.ana, 400, CANARIES).await;
        asks(&mut m, "").await;
        // The game master's window writes the poster again: not told her.
        made(
            &mut m,
            "delete_entry",
            json!({ "path": "zqvideo.poster.jpg" }),
        )
        .await;
        create(&mut m, "zqvideo.poster.jpg", STANDARD.encode("zqposter2")).await;
        told(&m, &["zqvideo.poster.jpg", "zqvideo.mp4"]);
        hear(&mut m.ana, 600, CANARIES).await;
    });
}

#[test]
fn a_withheld_video_beside_the_tables_root_is_kept_from_every_command() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        m.r.server.db.campaign_drop(&m.id, "").unwrap();
        m.r.server.db.campaign_make(&m.id, "Mundo Zq").unwrap();
        crate::campaign::forget(&m.r.server, &m.id);
        create(
            &mut m,
            "Mundo Zq/Quadro.canvas",
            STANDARD.encode(board("Mapas/zqvideo.mp4")),
        )
        .await;
        made(&mut m, "reindex", json!({})).await;
        hear(&mut m.ana, 400, CANARIES).await;
        // Made while the board names it: never told her, on no path.
        create(&mut m, "Mapas/zqvideo.mp4", video()).await;
        create(
            &mut m,
            "Mapas/zqvideo.poster.jpg",
            STANDARD.encode("zqposter"),
        )
        .await;
        made(&mut m, "reindex", json!({})).await;
        told(&m, &["Mapas/zqvideo.mp4", "Mapas/zqvideo.poster.jpg"]);
        hear(&mut m.ana, 600, CANARIES).await;
        asks(&mut m, "Mapas/").await;
        // Its folder beside the table's root is no secret; another file
        // there is still hers.
        create(&mut m, "Mapas/aberto.txt", STANDARD.encode("aberto")).await;
        made(&mut m, "reindex", json!({})).await;
        told(&m, &["Mapas/aberto.txt"]);
        let heard = hear(&mut m.ana, 600, CANARIES).await;
        assert!(
            heard
                .iter()
                .any(|e| e.to_string().contains("Mapas/aberto.txt")),
            "the folder's events reach her: {heard:?}"
        );
        let (read, _) = exchange(
            &mut m.ana,
            "read_file_text",
            json!({ "path": "Mapas/aberto.txt" }),
            CANARIES,
        )
        .await;
        assert_eq!(read["ok"], "aberto", "{read}");
    });
}

/// Fable 2026-11-21 board-ui M12: a poster is named after its video's whole
/// name, so `caverna.mp4` and `caverna.webm` have one each; a poster made
/// before by the stem is still read when the new one is not there, and
/// withheld with it; no file is renamed.
#[test]
fn two_videos_of_one_stem_have_a_poster_each_and_an_old_poster_is_still_read() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let scene = |id: &str, map: &str, x: i64| {
            json!({ "id": id, "type": "group", "label": id, "x": x, "y": 0, "width": 800, "height": 600,
                "verso": { "scene": { "version": 1, "map": map, "grid": { "type": "square", "size": 50 } } } })
        };
        let card = |id: &str, file: &str, x: i64| json!({ "id": id, "type": "file", "file": file, "x": x, "y": 0, "width": 800, "height": 600 });
        let cover = |n: i64, of: &str, x: i64| {
            let mut f = fog_item(n, json!(["rect", "cover", x, 0, 800, 600]));
            f["id"] = json!(format!("f{n}"));
            f["customData"]["verso"]["fog"]["of"] = json!(of);
            f
        };
        let text = json!({ "nodes": [
                scene("a", "ma", 0), card("ma", "caverna.mp4", 0),
                scene("b", "mb", 1000), card("mb", "caverna.webm", 1000) ],
            "edges": [], "verso": { "version": 1, "drawing": [cover(1, "a", 0), cover(2, "b", 1000)] } })
        .to_string();
        create(&mut m, "Quadro.canvas", STANDARD.encode(text)).await;
        create(&mut m, "caverna.mp4", video()).await;
        create(&mut m, "caverna.webm", video()).await;
        made(&mut m, "reindex", json!({})).await;
        assert_eq!(picture(&mut m, "a").await, "caverna.mp4.poster.jpg");
        assert_eq!(picture(&mut m, "b").await, "caverna.webm.poster.jpg");
        // A poster made before, by the stem: read for the video that has no
        // new one.
        create(&mut m, "caverna.poster.jpg", STANDARD.encode("zqposter")).await;
        create(
            &mut m,
            "caverna.webm.poster.jpg",
            STANDARD.encode("zqposter"),
        )
        .await;
        made(&mut m, "reindex", json!({})).await;
        assert_eq!(picture(&mut m, "a").await, "caverna.poster.jpg");
        assert_eq!(picture(&mut m, "b").await, "caverna.webm.poster.jpg");
        // Both names withheld from her.
        for p in [
            "caverna.poster.jpg",
            "caverna.webm.poster.jpg",
            "caverna.mp4.poster.jpg",
        ] {
            let (read, _) =
                exchange(&mut m.ana, "read_file_text", json!({ "path": p }), CANARIES).await;
            assert!(read.get("err").is_some(), "{p}: {read}");
        }
    });
}

async fn picture(m: &mut Mesa, scene: &str) -> Value {
    let args = json!({ "table": null, "board": "Quadro.canvas", "scene": scene });
    m.owner.call("table_fog_tiles", args).await["ok"]["picture"].clone()
}
