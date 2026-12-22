// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! From the import to the players' screens with nothing more to do (the
//! play test of 2026-12-22), against a real server: a map imported with its
//! picture hidden, the board shown to the table, token vision turned on.
//! The players had a blank sheet, then "the map of this scene has not
//! arrived" for good. Now a scene's map reaches them as tiles whether the
//! picture is hidden or not, the game master's window is told that they
//! wait for it, and theirs that it came. The picture's name and its file
//! stay with him on every way there: every answer and event is searched.

use serde_json::{Value, json};
use yrs::Doc;

use crate::access::{Level, NodeSet};
use crate::collab_board::tests::put;
use crate::tests_board_crop::{args, asked, seeded_room, served, upload};
use crate::tests_board_fog_tiles::every_of;
use crate::tests_board_players::{Copy, PATH, access, exchange, hear, join, send};
use crate::tests_board_video_open::{get, made};
use crate::tests_campaign::{Mesa, mesa};

/// The picture's name, and what else no player may be told of it.
const CANARIES: &[&str] = &["zqimportado", "zqoutro"];
const PICTURE: &str = "Mapas/zqimportado.png";
const OTHER: &str = "Mapas/zqoutro.png";
const SIZE: (u32, u32) = (800, 600);

fn green(_: u32, _: u32) -> [u8; 3] {
    [0, 160, 40]
}

fn map_card(file: &str, secret: bool) -> Value {
    let mut n = json!({ "id": "m", "type": "file", "file": file, "x": 0, "y": 0, "width": 800, "height": 600 });
    if secret {
        n["verso"] = json!({ "secret": true });
    }
    n
}

fn scene(extra: &Value) -> Value {
    let mut s = json!({ "version": 1, "map": "m", "grid": { "type": "square", "size": 50 } });
    if let (Some(s), Some(e)) = (s.as_object_mut(), extra.as_object()) {
        s.extend(e.clone());
    }
    json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 800, "height": 600,
        "verso": { "scene": s } })
}

fn board(map: Value) -> String {
    json!({ "nodes": [
        scene(&json!({})),
        map,
        { "id": "lit", "type": "text", "text": "aberto", "x": 100, "y": 100, "width": 120, "height": 60 },
        { "id": "t-ana", "type": "file", "file": "Livre.md", "x": 200, "y": 300, "width": 50, "height": 50,
          "verso": { "token": { "size": 1, "name": "Heroína" } } },
    ], "edges": [], "verso": { "version": 1, "drawing": [] } })
    .to_string()
}

/// The access an import gives the map's folder: the game master's alone.
fn hide(m: &Mesa, path: &str) {
    let none = NodeSet {
        whole: Level::None,
        rows: std::collections::BTreeMap::default(),
    };
    m.r.server.db.access_put(&m.id, path, none).unwrap();
    crate::campaign::forget(&m.r.server, &m.id);
}

/// The table: the board shown (Ana edits it, Bia sees it), `hidden` its
/// pictures hidden as an import leaves them, his window in its room.
async fn staged(text: &str, hidden: bool) -> (Mesa, Doc) {
    let mut m = mesa().await;
    for (path, bytes) in [
        (PICTURE, b"\x89PNG one".as_slice()),
        (OTHER, b"\x89PNG another"),
        (PATH, text.as_bytes()),
    ] {
        use base64::Engine;
        let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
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
    if hidden {
        hide(&m, "Mapas");
    }
    let doc = seeded_room(&mut m, text).await;
    hear(&mut m.owner, 200, &[]).await;
    (m, doc)
}

fn told(events: &[Value]) -> Vec<Value> {
    events
        .iter()
        .filter(|e| e["event"] == "table-fog-map")
        .cloned()
        .collect()
}

/// The event as every window hears it: the table and the board, no more.
fn event() -> Value {
    json!({ "event": "table-fog-map", "payload": { "table": "", "board": PATH } })
}

/// His window, told, cuts the picture: what `useFogUpload` does.
async fn cut(m: &mut Mesa) -> Value {
    let state = made(m, "table_fog_tiles", args("s", json!({}))).await;
    assert_eq!(state["ok"]["needed"], true, "{state}");
    assert_eq!(state["ok"]["ready"], false, "{state}");
    let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
    let up = args("s", json!({ "upload": upload(&hash, SIZE, None, green) }));
    let done = made(m, "table_fog_tiles_put", up).await;
    assert_eq!(done["ok"]["ready"], true, "{done}");
    state
}

async fn map(win: &mut crate::tests_campaign::Win, canaries: &[&str]) -> Value {
    let (got, _) = exchange(win, "table_fog_map", args("s", json!({})), canaries).await;
    assert!(got.get("ok").is_some(), "{got}");
    got["ok"].clone()
}

/// Her board has the scene and what stands on it; no card of the map, open
/// or locked.
fn no_card(copy: &Copy, what: &str) {
    assert!(copy.element("s").is_some(), "{what}: the scene is hers");
    assert!(copy.element("lit").is_some(), "{what}: and its cards");
    assert!(copy.element("m").is_none(), "{what}: a card of the map");
}

#[test]
fn an_imported_map_shown_and_then_given_vision_reaches_the_players_with_nothing_more_to_do() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(&board(map_card(PICTURE, false)), true).await;
        // The board shown, no vision yet: the file she reads and the room
        // she joins hold no card of the map, and name it nowhere.
        let (text, _) = exchange(&mut m.ana, "read_text", json!({ "path": PATH }), CANARIES).await;
        let file = text["ok"]["text"].as_str().unwrap_or_default().to_owned();
        let file: Value = serde_json::from_str(&file).expect("a board");
        let ids: Vec<&str> = (file["nodes"].as_array().into_iter().flatten())
            .filter_map(|n| n["id"].as_str())
            .collect();
        assert!(ids.contains(&"s") && ids.contains(&"lit"), "{file}");
        assert!(!ids.contains(&"m"), "no card of the map: {file}");
        let (_, ana, _) = join(&mut m.ana, CANARIES).await;
        no_card(&ana, "Ana, who edits it");
        let (_, bia, _) = join(&mut m.bia, CANARIES).await;
        no_card(&bia, "Bia, who only sees it");
        // Her window asks for the map: his is told that she waits, once.
        assert_eq!(map(&mut m.ana, CANARIES).await["state"], "missing");
        assert_eq!(map(&mut m.bia, CANARIES).await["state"], "missing");
        assert_eq!(told(&hear(&mut m.owner, 300, &[]).await), [event()]);
        cut(&mut m).await;
        for win in [&mut m.ana, &mut m.bia] {
            assert_eq!(told(&hear(win, 400, CANARIES).await), [event()]);
            let now = map(win, CANARIES).await;
            assert_eq!(now["state"], "ready", "{now}");
            assert_eq!(now["w"], 800.0, "{now}");
            let ask = args("s", json!({ "tiles": asked(SIZE) }));
            let (got, _) = exchange(win, "table_fog_tiles_get", ask, CANARIES).await;
            assert_eq!(served(&got), every_of(SIZE).len(), "the whole map: {got}");
        }
        // The picture itself is still his alone.
        let ana_in = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        assert!(!get(&m, &ana_in.cookie, PICTURE).await.0, "her file route");
        for cmd in ["read_file_text", "map_open", "sync_read"] {
            let got = m
                .ana
                .call(cmd, json!({ "path": PICTURE, "offset": 0 }))
                .await;
            assert!(got.get("err").is_some(), "{cmd}: {got}");
        }
        // Vision on, in the room: the same tiles, masked by her sight. He
        // does nothing more, and nobody asks him to.
        let on = scene(&json!({ "vision": { "range": 2 } }));
        let u = put(&gm, "s", 2, 6, &crate::tests_board_fog::element(&on, "a0"));
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        for win in [&mut m.ana, &mut m.bia] {
            hear(win, 600, CANARIES).await;
            assert_eq!(map(win, CANARIES).await["state"], "ready");
            let ask = args("s", json!({ "tiles": asked(SIZE) }));
            let (got, _) = exchange(win, "table_fog_tiles_get", ask, CANARIES).await;
            assert!(served(&got) < every_of(SIZE).len(), "masked now: {got}");
        }
        assert!(told(&hear(&mut m.owner, 300, &[]).await).is_empty());
    });
}

#[test]
fn a_change_of_the_picture_reaches_the_windows_open() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(&board(map_card(PICTURE, false)), true).await;
        join(&mut m.ana, CANARIES).await;
        map(&mut m.ana, CANARIES).await;
        cut(&mut m).await;
        let first = map(&mut m.ana, CANARIES).await;
        hear(&mut m.ana, 200, CANARIES).await;
        // Another picture for the players: hers stays what it was until the
        // new one is there, and then her window is told.
        let other = scene(&json!({ "players": OTHER }));
        let u = put(
            &gm,
            "s",
            2,
            6,
            &crate::tests_board_fog::element(&other, "a0"),
        );
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        assert!(told(&hear(&mut m.ana, 400, CANARIES).await).is_empty());
        let state = cut(&mut m).await;
        assert_eq!(state["ok"]["picture"], OTHER, "{state}");
        assert_eq!(told(&hear(&mut m.ana, 400, CANARIES).await), [event()]);
        let now = map(&mut m.ana, CANARIES).await;
        assert_eq!(now["state"], "ready", "{now}");
        assert_ne!(
            now["picture"], first["picture"],
            "her tiles by another name"
        );
    });
}

#[test]
fn tiles_of_a_picture_that_is_not_the_scenes_any_more_are_asked_for_again() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(&board(map_card(PICTURE, false)), true).await;
        join(&mut m.ana, CANARIES).await;
        // Cut before anyone asked: no player's asking is noted.
        let state = made(&mut m, "table_fog_tiles", args("s", json!({}))).await;
        let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
        let up = args("s", json!({ "upload": upload(&hash, SIZE, None, green) }));
        made(&mut m, "table_fog_tiles_put", up).await;
        hear(&mut m.ana, 200, CANARIES).await;
        // The map card is another picture's, hidden too: nothing of her
        // board changes, and nothing his window sees says she needs it.
        let card = crate::tests_board_fog::element(&map_card(OTHER, false), "a1");
        let (sent, _) = send(&mut m.owner, &put(&gm, "m", 2, 6, &card), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        hear(&mut m.owner, 200, &[]).await;
        let state = made(&mut m, "table_fog_tiles", args("s", json!({}))).await;
        assert_eq!(state["ok"]["needed"], false, "{state}");
        assert_eq!(told(&hear(&mut m.ana, 400, CANARIES).await), [event()]);
        // She asks, and lacks them: he is told.
        assert_eq!(map(&mut m.ana, CANARIES).await["state"], "missing");
        assert_eq!(told(&hear(&mut m.owner, 300, &[]).await), [event()]);
        cut(&mut m).await;
        assert_eq!(map(&mut m.ana, CANARIES).await["state"], "ready");
    });
}

#[test]
fn a_secret_map_card_is_no_map_to_her_and_nobody_is_asked_for_it() {
    crate::tests::block_on(async {
        let (mut m, _) = staged(&board(map_card(PICTURE, true)), true).await;
        let (_, ana, _) = join(&mut m.ana, CANARIES).await;
        assert!(ana.element("m").is_none());
        assert_eq!(map(&mut m.ana, CANARIES).await["state"], "none");
        assert!(told(&hear(&mut m.owner, 300, &[]).await).is_empty());
        let state = made(&mut m, "table_fog_tiles", args("s", json!({}))).await;
        assert_eq!(state["ok"]["needed"], false, "{state}");
    });
}

#[test]
fn a_map_whose_picture_she_sees_is_the_card_it_was() {
    crate::tests::block_on(async {
        let (mut m, _) = staged(&board(map_card(PICTURE, false)), false).await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        assert!(ana.element("m").is_some(), "the picture's card is hers");
        assert_eq!(map(&mut m.ana, &[]).await["state"], "whole");
        assert!(told(&hear(&mut m.owner, 300, &[]).await).is_empty());
    });
}

#[test]
fn a_picture_put_on_the_board_is_hers_once_the_file_says_so() {
    crate::tests::block_on(async {
        // A scene with no picture of its access yet: the card is new in the
        // room, and the file does not show it.
        let (mut m, gm) = staged(&board(map_card(PICTURE, false)), false).await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        let card = crate::tests_board_fog::element(&map_card(OTHER, false), "a1");
        let (sent, _) = send(&mut m.owner, &put(&gm, "m", 2, 6, &card), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        ana.take(&hear(&mut m.ana, 400, &["zqoutro"]).await);
        assert!(ana.element("m").is_none(), "not hers before the file");
        // Not one to cut: hers in a moment.
        assert_eq!(map(&mut m.ana, &[]).await["state"], "whole");
        crate::tests_board_crop::written(&mut m, &gm).await;
        ana.take(&hear(&mut m.ana, 600, &[]).await);
        let hers = ana
            .element("m")
            .expect("her card, with nothing more changed");
        assert_eq!(hers["customData"]["canvas"]["file"], OTHER, "{hers}");
    });
}
