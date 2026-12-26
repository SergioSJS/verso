// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! From the import to the players' screens with nothing more to do (the
//! play test of 2026-12-22), against a real server: a map imported with its
//! picture hidden, the board shown to the table, token vision turned on.
//! The players had a blank sheet, then "the map of this scene has not
//! arrived" for good. Now a map hidden with nothing that says what of it
//! they may see is told as not shown, never served; once vision or fog says
//! so its tiles reach them, the game master's window told that they wait,
//! and theirs that it came. The picture's name and its file stay with him
//! on every way there: every answer and event is searched.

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
    board_of(&json!({}), map)
}

/// The same, its scene with token vision.
fn sighted(map: Value) -> String {
    board_of(&json!({ "vision": { "range": 2 } }), map)
}

fn board_of(extra: &Value, map: Value) -> String {
    json!({ "nodes": [
        scene(extra),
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
    cut_of(m, "s").await
}

async fn cut_of(m: &mut Mesa, scene: &str) -> Value {
    let state = made(m, "table_fog_tiles", args(scene, json!({}))).await;
    assert_eq!(state["ok"]["needed"], true, "{state}");
    assert_eq!(state["ok"]["ready"], false, "{state}");
    let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
    let up = args(scene, json!({ "upload": upload(&hash, SIZE, None, green) }));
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
        // No fog and no vision say what of the hidden picture she may see:
        // nothing of it is hers, and nobody is asked to cut it.
        for win in [&mut m.ana, &mut m.bia] {
            assert_eq!(map(win, CANARIES).await["state"], "missing");
        }
        assert!(told(&hear(&mut m.owner, 300, &[]).await).is_empty());
        let state = made(&mut m, "table_fog_tiles", args("s", json!({}))).await;
        assert_eq!(state["ok"]["needed"], false, "{state}");
        // Vision on, in the room: he does nothing more. Her window asks for
        // the map: his is told that she waits, once.
        let on = scene(&json!({ "vision": { "range": 2 } }));
        let u = put(&gm, "s", 2, 6, &crate::tests_board_fog::element(&on, "a0"));
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        hear(&mut m.owner, 300, &[]).await;
        for win in [&mut m.ana, &mut m.bia] {
            hear(win, 600, CANARIES).await;
            assert_eq!(map(win, CANARIES).await["state"], "missing");
        }
        assert_eq!(told(&hear(&mut m.owner, 300, &[]).await), [event()]);
        cut(&mut m).await;
        for win in [&mut m.ana, &mut m.bia] {
            assert_eq!(told(&hear(win, 400, CANARIES).await), [event()]);
            let now = map(win, CANARIES).await;
            assert_eq!(now["state"], "ready", "{now}");
            assert_eq!(now["w"], 800.0, "{now}");
            let ask = args("s", json!({ "tiles": asked(SIZE) }));
            let (got, _) = exchange(win, "table_fog_tiles_get", ask, CANARIES).await;
            assert!(served(&got) < every_of(SIZE).len(), "masked: {got}");
        }
        assert!(told(&hear(&mut m.owner, 300, &[]).await).is_empty());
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
    });
}

#[test]
fn a_hidden_map_is_shown_by_its_access_and_hidden_again_when_the_vision_goes() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(&sighted(map_card(PICTURE, false)), true).await;
        join(&mut m.ana, CANARIES).await;
        cut(&mut m).await;
        assert_eq!(map(&mut m.ana, CANARIES).await["state"], "ready");
        // Vision off: the whole map is not hers for that.
        let u = put(
            &gm,
            "s",
            2,
            6,
            &crate::tests_board_fog::element(&scene(&json!({})), "a0"),
        );
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        hear(&mut m.ana, 600, CANARIES).await;
        assert_eq!(map(&mut m.ana, CANARIES).await["state"], "missing");
        let ask = args("s", json!({ "tiles": asked(SIZE) }));
        let (got, _) = exchange(&mut m.ana, "table_fog_tiles_get", ask, CANARIES).await;
        assert_eq!(served(&got), 0, "{got}");
        // *Mostrar o mapa*: the picture's access, the usual way.
        let see = json!({ "paths": [PICTURE], "change": { "kind": "set",
            "set": { "whole": "see", "rows": [] }, "secret_name": null } });
        let shown = made(&mut m, "access_set", see).await;
        assert!(shown.get("ok").is_some(), "{shown}");
        hear(&mut m.ana, 600, &[]).await;
        assert_eq!(map(&mut m.ana, &[]).await["state"], "whole");
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        assert!(ana.element("m").is_some(), "its card is hers");
    });
}

#[test]
fn a_hidden_map_all_revealed_by_the_fog_is_served_whole_as_tiles() {
    crate::tests::block_on(async {
        // *Revelar tudo* on a scene never covered: he said they see it all.
        let mut v: Value = serde_json::from_str(&board_of(
            &json!({ "fogged": true }),
            map_card(PICTURE, false),
        ))
        .unwrap();
        v["verso"]["drawing"] = json!([{ "id": "f1", "type": "rectangle", "x": 0, "y": 0,
            "width": 800, "height": 600, "version": 1, "versionNonce": 1, "isDeleted": false,
            "customData": { "verso": { "fog": { "of": "s", "n": 1, "op": ["all", "reveal"] } } } }]);
        let (mut m, _) = staged(&v.to_string(), true).await;
        join(&mut m.ana, CANARIES).await;
        assert_eq!(map(&mut m.ana, CANARIES).await["state"], "missing");
        assert_eq!(told(&hear(&mut m.owner, 300, &[]).await), [event()]);
        cut(&mut m).await;
        assert_eq!(map(&mut m.ana, CANARIES).await["state"], "ready");
        let ask = args("s", json!({ "tiles": asked(SIZE) }));
        let (got, _) = exchange(&mut m.ana, "table_fog_tiles_get", ask, CANARIES).await;
        assert_eq!(served(&got), every_of(SIZE).len(), "the whole map: {got}");
    });
}

#[test]
fn a_hidden_video_map_with_no_fog_is_told_as_not_shown_and_has_no_address() {
    crate::tests::block_on(async {
        let video = "Mapas/zqimportado.webm";
        let (mut m, _) = staged(&board(map_card(video, false)), true).await;
        let (_, ana, _) = join(&mut m.ana, CANARIES).await;
        no_card(&ana, "Ana");
        let got = map(&mut m.ana, CANARIES).await;
        assert_eq!(got["state"], "missing", "{got}");
        assert_eq!(got["video"], "", "{got}");
    });
}

#[test]
fn a_change_of_the_picture_reaches_the_windows_open() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(&sighted(map_card(PICTURE, false)), true).await;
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
fn a_scene_back_to_a_picture_another_scene_has_reaches_the_windows_open() {
    crate::tests::block_on(async {
        // A scene and its copy, of one picture: the copy keeps its tiles.
        let mut v: Value = serde_json::from_str(&sighted(map_card(PICTURE, false))).unwrap();
        let (mut copy, mut card) = (scene(&json!({})), map_card(PICTURE, false));
        for n in [&mut copy, &mut card] {
            n["x"] = json!(2000);
        }
        copy["id"] = json!("s2");
        copy["verso"]["scene"]["map"] = json!("m2");
        card["id"] = json!("m2");
        if let Some(nodes) = v["nodes"].as_array_mut() {
            nodes.extend([copy, card]);
        }
        let (mut m, gm) = staged(&v.to_string(), true).await;
        join(&mut m.ana, CANARIES).await;
        map(&mut m.ana, CANARIES).await;
        cut(&mut m).await;
        let first = map(&mut m.ana, CANARIES).await;
        let two = made(&mut m, "table_fog_tiles", args("s2", json!({}))).await;
        assert_eq!(two["ok"]["ready"], true, "{two}");
        // Another picture for the players, and then none again.
        let sees = json!({ "vision": { "range": 2 } });
        let mut other = sees.clone();
        other["players"] = json!(OTHER);
        let el = crate::tests_board_fog::element(&scene(&other), "a0");
        let (sent, _) = send(&mut m.owner, &put(&gm, "s", 2, 6, &el), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        cut(&mut m).await;
        hear(&mut m.ana, 400, CANARIES).await;
        assert_ne!(
            map(&mut m.ana, CANARIES).await["picture"],
            first["picture"],
            "the other is hers now"
        );
        let el = crate::tests_board_fog::element(&scene(&sees), "a0");
        let (sent, _) = send(&mut m.owner, &put(&gm, "s", 3, 7, &el), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        // The first one's tiles are there, so nothing is cut, and nobody but
        // the room can tell her: she went on seeing the other until she
        // opened the board anew (2026-12-22).
        assert_eq!(told(&hear(&mut m.ana, 400, CANARIES).await), [event()]);
        let back = map(&mut m.ana, CANARIES).await;
        assert_eq!(back["state"], "ready", "{back}");
        assert_eq!(back["picture"], first["picture"], "{back}");
        // Something else of the scene changes: her map is the same.
        let seen = json!({ "vision": { "range": 3 } });
        let el = crate::tests_board_fog::element(&scene(&seen), "a0");
        send(&mut m.owner, &put(&gm, "s", 4, 8, &el), &[]).await;
        assert!(told(&hear(&mut m.ana, 400, CANARIES).await).is_empty());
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

/// A scene the game master prepares, hidden, on a board they look at: its
/// map is cut in his window as any other's, and nobody is told that a map
/// was made (the review of 2026-12-22: an event after which nothing had
/// changed said that something hidden had). Nor of a scene hidden by the
/// group it stands in.
#[test]
fn the_tiles_of_a_hidden_scene_are_told_to_nobody() {
    crate::tests::block_on(async {
        for by_group in [false, true] {
            let mut v: Value = serde_json::from_str(&sighted(map_card(PICTURE, false))).unwrap();
            let sees = json!({ "vision": { "range": 2 } });
            let (mut two, mut card) = (scene(&sees), map_card(OTHER, false));
            for n in [&mut two, &mut card] {
                n["x"] = json!(2000);
            }
            two["id"] = json!("s2");
            two["verso"]["scene"]["map"] = json!("m2");
            card["id"] = json!("m2");
            let mut more = vec![two, card];
            if by_group {
                more.push(
                    json!({ "id": "ato", "type": "group", "label": "Ato 2", "x": 1900, "y": -100,
                    "width": 1000, "height": 800, "verso": { "secret": true } }),
                );
            } else {
                more[0]["verso"]["secret"] = json!(true);
            }
            if let Some(nodes) = v["nodes"].as_array_mut() {
                nodes.extend(more);
            }
            let (mut m, _) = staged(&v.to_string(), true).await;
            let (_, ana, _) = join(&mut m.ana, CANARIES).await;
            assert!(ana.element("s2").is_none(), "hidden: {by_group}");
            hear(&mut m.ana, 300, CANARIES).await;
            cut_of(&mut m, "s2").await;
            let heard = told(&hear(&mut m.ana, 400, CANARIES).await);
            assert!(heard.is_empty(), "by the group: {by_group}: {heard:?}");
            // The scene she has is told, as ever.
            cut(&mut m).await;
            let heard = told(&hear(&mut m.ana, 400, CANARIES).await);
            assert_eq!(heard, [event()], "by the group: {by_group}");
        }
    });
}

#[test]
fn a_map_hidden_or_shown_while_she_looks_is_told_her_window() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(&sighted(map_card(PICTURE, false)), true).await;
        join(&mut m.ana, CANARIES).await;
        join(&mut m.bia, CANARIES).await;
        cut(&mut m).await;
        for win in [&mut m.ana, &mut m.bia] {
            hear(win, 200, CANARIES).await;
            assert_eq!(map(win, CANARIES).await["state"], "ready");
        }
        // The card hidden: no tile more, and both windows, she who edits
        // the board and she who only sees it, are told to ask.
        let card = |secret, version| {
            let on = crate::tests_board_fog::element(&map_card(PICTURE, secret), "a1");
            put(&gm, "m", version, 6, &on)
        };
        for (secret, version, state) in [(true, 2, "none"), (false, 3, "ready")] {
            let (sent, _) = send(&mut m.owner, &card(secret, version), &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
            for win in [&mut m.ana, &mut m.bia] {
                assert_eq!(told(&hear(win, 600, CANARIES).await), [event()], "{state}");
                assert_eq!(map(win, CANARIES).await["state"], state);
            }
        }
        // Another card of the board moves: the maps stand, nothing is told.
        let lit = json!({ "id": "lit", "type": "text", "text": "aberto", "x": 120, "y": 100, "width": 120, "height": 60 });
        let u = put(
            &gm,
            "lit",
            2,
            6,
            &crate::tests_board_fog::element(&lit, "a2"),
        );
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        for win in [&mut m.ana, &mut m.bia] {
            assert!(told(&hear(win, 400, CANARIES).await).is_empty());
        }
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
