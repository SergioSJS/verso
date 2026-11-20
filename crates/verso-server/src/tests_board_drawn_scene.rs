// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A drawn frame made a scene, with fog (the maintainer's decision of
//! 2026-11-19), against a real server — the leak canary. The scene names no
//! map picture: its map is the drawing inside its frame, a text in the lit
//! left half and a room in the covered right half. A player is never served
//! a stroke of that drawing on any path — lit or not — only the tiles the
//! game master's window cut of it, masked by the fog; and tiles of an older
//! drawing are never served: an edit inside the frame makes them stale at
//! once, until his window cuts the new one.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use yrs::Doc;

use crate::access::Level;
use crate::collab_board::tests::put;
use crate::tests_board_fog::{element, fog_item};
use crate::tests_board_fog_tiles::{args, asked, colour, cut, every, pixels};
use crate::tests_board_players::{PATH, access, exchange, join, seeded, send};
use crate::tests_campaign::{Mesa, mesa};

/// What only the game master is served while the scene has fog: its
/// drawing (the lit text and the dark room) and his fog strokes.
const CANARIES: &[&str] = &["zqdrawlit", "zqdrawdark", "zqfog", "\"cover\"", "\"op\""];

fn scene() -> Value {
    json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 800, "height": 600,
        "verso": { "scene": { "version": 1, "drawn": true, "grid": { "type": "square", "size": 50 } } } })
}

fn nodes() -> Vec<Value> {
    vec![
        scene(),
        json!({ "id": "lit", "type": "text", "text": "aberto", "x": 100, "y": 400, "width": 120, "height": 60 }),
    ]
}

/// The drawing: a text in the lit half, a room in the covered half.
fn drawing() -> Vec<(&'static str, Value)> {
    vec![
        (
            "zqdrawlit",
            json!({ "type": "text", "x": 60, "y": 60, "width": 200, "height": 40, "text": "zqdrawlit",
                "originalText": "zqdrawlit", "fontSize": 28, "fontFamily": 5, "frameId": "s", "index": "b1" }),
        ),
        (
            "zqdrawdark",
            json!({ "type": "rectangle", "x": 480, "y": 80, "width": 240, "height": 200, "strokeColor": "#e03131",
                "frameId": "s", "index": "b2" }),
        ),
    ]
}

fn file() -> String {
    let mut drawn: Vec<Value> = drawing()
        .into_iter()
        .map(|(id, mut e)| {
            e["id"] = json!(id);
            e
        })
        .collect();
    let mut f = fog_item(1, json!(["rect", "cover", 400, 0, 400, 600]));
    f["id"] = json!("zqfog1");
    drawn.push(f);
    json!({ "nodes": nodes(), "edges": [], "verso": { "version": 1, "drawing": drawn } })
        .to_string()
}

/// The table: Ana edits the board, Bia only sees it; the game master draws
/// the board into its room.
async fn staged() -> (Mesa, Doc) {
    let mut m = mesa().await;
    let ana_id = m.ana_id.clone();
    access(&m, &[(&ana_id, Level::Edit)]);
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(file()) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let (_, copy, _) = join(&mut m.owner, &[]).await;
    let mut updates: Vec<Vec<u8>> = nodes()
        .iter()
        .enumerate()
        .map(|(i, n)| {
            let id = n["id"].as_str().unwrap_or_default();
            put(&copy.doc, id, 1, 5, &element(n, &format!("a{i}")))
        })
        .collect();
    for (id, e) in drawing() {
        updates.push(put(&copy.doc, id, 1, 5, &e));
    }
    updates.push(put(
        &copy.doc,
        "zqfog1",
        1,
        5,
        &fog_item(1, json!(["rect", "cover", 400, 0, 400, 600])),
    ));
    updates.push(seeded(&copy.doc));
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap_or_default();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    (m, copy.doc)
}

fn text_of(read: &Value) -> String {
    read["ok"]["text"]
        .as_str()
        .or_else(|| read["ok"].as_str())
        .unwrap_or_default()
        .to_owned()
}

/// The game master's window uploads the drawing's tiles (`paint` the
/// picture it made of it) by the stamp the server gives; the answer.
async fn upload(m: &mut Mesa, hash: &str, paint: fn(u32, u32) -> [u8; 3]) -> Value {
    let tiles: Vec<Value> = every()
        .into_iter()
        .map(|(l, x, y)| {
            json!({ "level": l, "x": x, "y": y, "data": STANDARD.encode(cut(l, x, y, paint).unwrap_or_default()) })
        })
        .collect();
    let up = json!({ "hash": hash, "width": 800, "height": 600, "tiles": tiles, "last": true });
    m.owner
        .call("table_fog_tiles_put", args(json!({ "upload": up })))
        .await
}

#[test]
fn no_stroke_of_a_fogged_drawn_scene_reaches_a_player_on_any_path() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let whole = m.owner.call("read_text", json!({ "path": PATH })).await;
        assert!(text_of(&whole).contains("zqdrawdark"), "the game master's");
        // Ana, who edits the board: her shadow (the join, every frame), its
        // base, the file read.
        let (_, ana, _) = join(&mut m.ana, CANARIES).await;
        assert!(ana.element("s").is_some(), "the scene");
        assert!(ana.element("lit").is_some(), "a lit card stays");
        assert!(
            ana.element("zqdrawlit").is_none(),
            "a lit stroke of the drawing"
        );
        crate::tests_board_players::clean("her base", &ana.base(), CANARIES);
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), CANARIES).await;
            assert!(text_of(&read).contains("aberto"), "{cmd}: {read}");
        }
        // Bia, who only sees it: her shadow, the file, its sync.
        let (_, bia, _) = join(&mut m.bia, CANARIES).await;
        assert!(bia.element("lit").is_some() && bia.element("zqdrawlit").is_none());
        let (piece, _) = exchange(
            &mut m.bia,
            "sync_read",
            json!({ "path": PATH, "offset": 0 }),
            CANARIES,
        )
        .await;
        let bytes = STANDARD
            .decode(piece["ok"]["data"].as_str().unwrap_or_default())
            .unwrap_or_default();
        assert!(!bytes.is_empty(), "{piece}");
        crate::tests_board_players::clean("sync", &String::from_utf8_lossy(&bytes), CANARIES);
    });
}

#[test]
fn a_player_is_served_the_drawing_only_as_masked_tiles_of_it_as_it_is_now() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (_, _ana, _) = join(&mut m.ana, CANARIES).await;
        // Before the tiles: missing for her (the scene drawn covered).
        let before = m.ana.call("table_fog_map", args(json!({}))).await;
        assert_eq!(before["ok"]["state"], "missing", "{before}");
        // The game master's state: no picture (his window cuts the
        // drawing), needed, the drawing's stamp; his own map whole.
        let state = m.owner.call("table_fog_tiles", args(json!({}))).await;
        assert_eq!(state["ok"]["picture"], "", "{state}");
        assert_eq!(state["ok"]["needed"], true, "{state}");
        let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
        assert_eq!(hash.len(), 64, "{state}");
        let his = m.owner.call("table_fog_map", args(json!({}))).await;
        assert_eq!(his["ok"]["state"], "whole", "{his}");
        // A player never uploads.
        for cmd in ["table_fog_tiles", "table_fog_tiles_put"] {
            let got = m.ana.call(cmd, args(json!({ "upload": {} }))).await;
            assert!(got.get("err").is_some(), "{cmd}: {got}");
        }
        // His window's picture of the drawing: the right half red.
        let done = upload(&mut m, &hash, colour).await;
        assert_eq!(done["ok"]["ready"], true, "{done}");
        let map = m.ana.call("table_fog_map", args(json!({}))).await;
        assert_eq!(map["ok"]["state"], "ready", "{map}");
        assert_eq!(map["ok"]["drawn"], true, "{map}");
        assert_eq!(
            (
                map["ok"]["x"].as_f64(),
                map["ok"]["w"].as_f64(),
                map["ok"]["h"].as_f64()
            ),
            (Some(0.0), Some(800.0), Some(600.0)),
            "the frame's box: {map}"
        );
        for (who, win) in [("ana", &mut m.ana), ("bia", &mut m.bia)] {
            let got = win
                .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
                .await;
            let (red, green, _) = pixels(&got);
            assert_eq!(red, 0, "{who}: a red pixel of a covered square served");
            assert!(green > 100_000, "{who}: the lit half served ({green})");
        }
        // He moves the lit text in the room: the stamp is another at once,
        // and the tiles of the drawing as it was are not served (fails
        // closed) until his window cuts it again.
        let mut moved = drawing()[0].1.clone();
        moved["x"] = json!(90);
        let edit = put(&gm, "zqdrawlit", 2, 9, &moved);
        let (sent, _) = send(&mut m.owner, &edit, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let stale = m.ana.call("table_fog_map", args(json!({}))).await;
        assert_eq!(stale["ok"]["state"], "missing", "{stale}");
        let none = m
            .ana
            .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
            .await;
        assert_eq!(pixels(&none).2, 0, "a stale tile served: {none}");
        let now = m.owner.call("table_fog_tiles", args(json!({}))).await;
        let fresh = now["ok"]["hash"].as_str().unwrap_or_default().to_owned();
        assert_ne!(fresh, hash, "{now}");
        assert_eq!(now["ok"]["ready"], false, "{now}");
        // Tiles cut of the older drawing are refused.
        let old = upload(&mut m, &hash, colour).await;
        assert!(old.get("err").is_some(), "{old}");
        let again = upload(&mut m, &fresh, colour).await;
        assert_eq!(again["ok"]["ready"], true, "{again}");
        let back = m.ana.call("table_fog_map", args(json!({}))).await;
        assert_eq!(back["ok"]["state"], "ready", "{back}");
        // Her own fog strokes or a far stroke do not make it stale: a stroke
        // outside the frame (and its margin) leaves the stamp as it was.
        let far = json!({ "type": "rectangle", "x": 2000, "y": 0, "width": 50, "height": 50, "index": "b9" });
        let (sent, _) = send(&mut m.owner, &put(&gm, "far", 1, 3, &far), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let kept = m.ana.call("table_fog_map", args(json!({}))).await;
        assert_eq!(kept["ok"]["state"], "ready", "{kept}");
    });
}

#[test]
fn a_drawn_scene_with_nothing_covered_serves_its_drawing_as_it_is() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let reveal = put(&gm, "zqfog2", 1, 9, &fog_item(2, json!(["all", "reveal"])));
        let (sent, _) = send(&mut m.owner, &reveal, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        assert!(ana.element("zqdrawlit").is_some() && ana.element("zqdrawdark").is_some());
        let map = m.ana.call("table_fog_map", args(json!({}))).await;
        assert_eq!(map["ok"]["state"], "whole", "{map}");
    });
}

#[test]
fn a_player_annotates_where_she_sees_in_a_drawn_scene_and_it_stays_hers_to_see() {
    use crate::tests_board_annotations::{drawn, said, stroke};
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let (_, ana, _) = join(&mut m.ana, CANARIES).await;
        // In the lit half: taken, and served back to her (an annotation,
        // not the drawing), though no `by` came with her put.
        let (got, _) = send(
            &mut m.ana,
            &drawn(&ana.doc, "a1", &stroke(100), 1),
            CANARIES,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let (_, again, _) = join(&mut m.ana, CANARIES).await;
        assert!(again.element("a1").is_some(), "her own annotation");
        let (_, bia, _) = join(&mut m.bia, CANARIES).await;
        assert!(bia.element("a1").is_some(), "another player sees it");
        // Reaching into the dark half: refused as outside her sight.
        let (got, _) = send(
            &mut m.ana,
            &drawn(&again.doc, "a2", &stroke(380), 2),
            CANARIES,
        )
        .await;
        assert!(said(&got).contains("outside your sight"), "{got}");
    });
}
