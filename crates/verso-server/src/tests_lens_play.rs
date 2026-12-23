// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! *See as player* and the player window (ADR 0110 item 13; ADR 0121 item
//! 13, step T7b'): the page at `/v/<token>` follows the boards' rooms, and
//! what it is served is exactly what the chosen player is — a visibility
//! leak is BLOCKING, since this window is shown on a TV the players look at.
//! Canaries: a hidden note's token (its note's name, colour, bar), a token
//! with no face, a hidden card, a secret pin, a scene's fog, walls, map and
//! alignment never reach the window, on its join, on what the game master
//! changes after, and through any command. The window writes nothing, rolls
//! nothing, saves nothing, turns no door and is no one at the board; it
//! joins no note's room.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;

use crate::access::Level;
use crate::collab_board::{self, tests::put};
use crate::tests::{Running, Socket, block_on, next};
use crate::tests_board_players::{
    PATH, access, awareness, exchange, hear, join, refused, seeded, send,
};
use crate::tests_campaign::{Mesa, Win, mesa};
use verso_core::fog_tiles::{TILE, tile_size, webp};

/// What only the game master is served.
const LEAKS: &[&str] = &[
    "Barão Zq",
    "zqhidcolor",
    "zqnoface",
    "zqedge",
    "zqlight",
    "badly",
    "zqhidtext",
    "zqpin",
    "zqfog",
    "zqwall",
    "zqgridkey",
    "zqanchorhash",
    "zqsecretmap",
    "zqunderfog",
];

fn scene() -> Value {
    json!({ "version": 1,
        "grid": { "type": "square", "size": 70, "origin": [0, 0], "unit": "ft", "distance": 5, "snap": true, "zqgridkey": 1 },
        "map": "zqsecretmap",
        "anchor": { "size": [800, 600], "box": [0, 0, 800, 600], "hash": "zqanchorhash" },
        "walls": [["zqwall"]] })
}

fn nodes() -> Vec<Value> {
    vec![
        json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 800, "height": 600, "verso": { "scene": scene() } }),
        json!({ "id": "zqsecretmap", "type": "file", "file": "Mapa.png", "x": 0, "y": 0, "width": 800, "height": 600, "verso": { "map": true, "secret": true } }),
        json!({ "id": "t-open", "type": "file", "file": "Livre.md", "x": 0, "y": 0, "width": 70, "height": 70,
            "verso": { "token": { "size": 1, "name": "Heroína", "light": { "zqlight": 2 } } } }),
        json!({ "id": "t-face", "type": "file", "file": "Barão Zq.md", "x": 70, "y": 0, "width": 70, "height": 70, "color": "zqhidcolor",
            "verso": { "token": { "size": 1, "name": "Vulto", "image": "Anexos/aberto.png", "bar": false, "state": "badly", "light": { "zqlight": 6 } } } }),
        json!({ "id": "zqnoface", "type": "file", "file": "Barão Zq.md", "x": 140, "y": 0, "width": 70, "height": 70,
            "verso": { "token": { "size": 1 } } }),
        json!({ "id": "c-hid", "type": "text", "text": "zqhidtext", "x": 300, "y": 0, "width": 100, "height": 60, "verso": { "secret": true } }),
        json!({ "id": "zqpin", "type": "text", "text": "zqpinboard", "x": 500, "y": 0, "width": 40, "height": 40, "verso": { "secret": true } }),
        json!({ "id": "zqunder", "type": "text", "text": "zqunderfog", "x": 650, "y": 450, "width": 60, "height": 40 }),
    ]
}

/// The scene's lower right corner covered (ADR 0121 T11a′: a fog item of
/// the scene): a card there never reaches the window, nor the item.
fn fog_item() -> Value {
    json!({ "type": "rectangle", "x": 600, "y": 400, "width": 200, "height": 200, "index": "b0", "locked": true, "opacity": 0,
        "customData": { "verso": { "fog": { "of": "s", "n": 1, "op": ["rect", "cover", 600, 400, 200, 200] } } } })
}

fn board() -> String {
    let mut item = fog_item();
    item["id"] = json!("zqfogitem");
    json!({ "nodes": nodes(), "edges": [], "verso": { "version": 1, "drawing": [item] } })
        .to_string()
}

fn element(n: &Value, index: usize) -> Value {
    if n["type"] == "group" {
        return json!({ "type": "frame", "x": n["x"], "y": n["y"], "width": n["width"], "height": n["height"],
            "index": format!("a{index}"), "name": "Cripta", "customData": { "canvas": n } });
    }
    json!({ "type": "embeddable", "x": n["x"], "y": n["y"], "width": n["width"], "height": n["height"],
        "index": format!("a{index}"), "link": "https://verso.invalid/board-node", "customData": { "canvas": n } })
}

/// The game master makes the board and draws it into the room.
async fn master_draws(m: &mut Mesa) -> yrs::Doc {
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(board()) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let (_, copy, _) = join(&mut m.owner, &[]).await;
    let mut updates: Vec<Vec<u8>> = nodes()
        .iter()
        .enumerate()
        .map(|(i, n)| {
            let id = n["id"].as_str().unwrap();
            put(&copy.doc, id, 1, 5, &element(n, i))
        })
        .collect();
    updates.push(put(&copy.doc, "zqfogitem", 1, 5, &fog_item()));
    updates.push(seeded(&copy.doc));
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    copy.doc
}

/// A lens's page socket, its hello read.
async fn lens(r: &Running, link: &str) -> Socket {
    let mut req = format!("ws://localhost:{}{link}/ws", r.addr.port())
        .into_client_request()
        .unwrap();
    req.headers_mut()
        .insert("origin", r.origin().parse().unwrap());
    let (mut ws, _) = tokio_tungstenite::connect_async(req).await.unwrap();
    let hello = next(&mut ws).await;
    assert_eq!(hello["hello"]["lens"], true, "{hello}");
    ws
}

/// The game master's lens for Ana, opened onto the folder.
async fn window(m: &mut Mesa) -> Win {
    let made = m
        .owner
        .call("table_lens", json!({ "account": m.ana_id }))
        .await;
    let link = made["ok"]["link"].as_str().unwrap().to_owned();
    let mut win = Win::from_socket(lens(&m.r, &link).await);
    let opened = win.call("open_server_folder", json!({ "id": "x" })).await;
    assert!(opened.get("ok").is_some(), "{opened}");
    win
}

fn ids(doc: &yrs::Doc) -> Vec<String> {
    let mut ids: Vec<String> = collab_board::elements(doc).keys().cloned().collect();
    ids.sort();
    ids
}

fn said(events: &[Value]) -> String {
    events
        .iter()
        .filter(|e| e["event"] == "collab-awareness")
        .map(|e| crate::tests_secret::heard(&e.to_string()))
        .collect()
}

#[test]
fn the_player_window_is_served_the_board_exactly_as_the_player_is() {
    block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_draws(&mut m).await;
        let (hers, ana, _) = join(&mut m.ana, LEAKS).await;
        assert!(hers.get("ok").is_some(), "{hers}");
        let mut win = window(&mut m).await;
        let caps = win.call("capabilities", json!({})).await;
        assert!(
            caps["ok"]["can"]
                .as_array()
                .unwrap()
                .iter()
                .any(|c| c == "collab"),
            "{caps}"
        );
        let (joined, copy, _) = join(&mut win, LEAKS).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        assert_eq!(joined["ok"]["kind"], "board", "{joined}");
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        // What the window holds is what Ana is served, element by element.
        assert_eq!(ids(&copy.doc), ids(&ana.doc));
        // (each shadow stamps its own `versionNonce`.)
        let bare = |doc: &yrs::Doc, id: &str| {
            let mut e = collab_board::elements(doc)[id].clone();
            e.as_object_mut().unwrap().remove("versionNonce");
            e.to_string()
        };
        for id in ids(&copy.doc) {
            assert_eq!(bare(&copy.doc, &id), bare(&ana.doc, &id), "{id}");
        }
        for hidden in ["c-hid", "zqpin", "zqnoface", "zqsecretmap"] {
            assert!(!ids(&copy.doc).iter().any(|i| i == hidden), "{hidden}");
        }
        // What the game master changes after, a hidden token's move too.
        let moved = put(
            &gm,
            "t-face",
            2,
            6,
            &json!({ "type": "embeddable", "x": 700, "y": 100, "width": 70, "height": 70, "index": "a3",
                "link": "https://verso.invalid/board-node",
                "customData": { "canvas": nodes()[3].clone() } }),
        );
        let (sent, _) = send(&mut m.owner, &moved, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let heard = hear(&mut win, 400, LEAKS).await;
        copy.take(&heard);
        // Bring everyone here reaches it as a rectangle and a number.
        let state = json!({
            "user": { "name": "x", "color": "#aabbcc" },
            "bring": { "rect": [100, 200, 640, 360], "n": 1, "id": "zqpin", "scene": "zqpin" },
        });
        let update = awareness(gm.client_id().get(), &state);
        let (sent, _) = exchange(
            &mut m.owner,
            "collab_awareness",
            json!({ "path": PATH, "update": update }),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let told = said(&hear(&mut win, 400, LEAKS).await);
        assert!(told.contains("bring") && told.contains("640"), "{told}");
        assert!(!told.contains("zqpin"), "{told}");
    });
}

#[test]
fn the_player_window_writes_rolls_saves_and_is_no_one_at_the_board() {
    block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let _gm = master_draws(&mut m).await;
        let mut win = window(&mut m).await;
        let (joined, copy, _) = join(&mut win, LEAKS).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        let before = crate::tests_board_players::disk(&mut m).await.to_string();
        // A write of its own: refused, whatever it carries.
        let edit = crate::tests_board_players::edited(&copy.doc, 1);
        let (sent, _) = send(&mut win, &edit, LEAKS).await;
        assert!(sent.get("err").is_some(), "{sent}");
        for (cmd, args) in [
            (
                "collab_awareness",
                json!({ "path": PATH, "update": "AA==" }),
            ),
            ("collab_roll", json!({ "path": PATH, "notation": "1d20" })),
            ("collab_save", json!({ "path": PATH })),
            ("collab_resolve", json!({ "path": PATH, "keep": "room" })),
            (
                "collab_canvas",
                json!({ "path": PATH, "at": "", "json": "{}" }),
            ),
            ("collab_present", json!({ "path": PATH })),
            // A note's room is not for it.
            ("collab_join", json!({ "path": "Livre.md" })),
            ("table_join", json!({})),
        ] {
            let (answer, _) = exchange(&mut win, cmd, args, LEAKS).await;
            assert!(refused(&answer), "{cmd}: {answer}");
        }
        // Nothing in the file changed; the game master's window was told of no one.
        let after = crate::tests_board_players::disk(&mut m).await.to_string();
        assert_eq!(before, after);
        let heard = hear(&mut m.owner, 300, &[]).await;
        assert!(
            heard.iter().all(|e| e["event"] != "collab-awareness"),
            "{heard:?}"
        );
        let (left, _) = exchange(&mut win, "collab_leave", json!({ "path": PATH }), LEAKS).await;
        assert!(left.get("ok").is_some(), "{left}");
    });
}

/// The play test of 2026-12-22: the page read the board from its file alone,
/// where a scene with vision is all covered, and told the game master that
/// the player saw nothing.
#[test]
fn a_lens_shows_what_its_player_sees_in_a_scene_with_vision_and_no_more() {
    use crate::tests_board_vision::{NEVER, SHUT, door, served_fog, staged};
    block_on(async {
        let (mut m, _gm) = staged(json!({})).await;
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        let mut win = window(&mut m).await;
        let (joined, copy, _) = join(&mut win, SHUT).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        // Her token, her sight and what she explored; nothing past the wall.
        assert_eq!(ids(&copy.doc), ids(&ana.doc));
        assert!(copy.element("t-ana").is_some(), "her token");
        assert_eq!(served_fog(&copy), served_fog(&ana), "her sight");
        assert!(served_fog(&copy)["sight"].is_string());
        // The door's icon, where she sees it; it turns nothing.
        let ask = json!({ "table": null, "board": PATH });
        let hers = m.ana.call("table_doors_seen", ask.clone()).await;
        let (its, _) = exchange(&mut win, "table_doors_seen", ask, SHUT).await;
        assert_eq!(its["ok"], hers["ok"], "{its}");
        let turn = json!({ "table": null, "board": PATH, "scene": "s", "wall": "d1" });
        let (turned, _) = exchange(&mut win, "table_door_turn", turn, SHUT).await;
        assert!(refused(&turned), "{turned}");
        // It follows live: the door opened shows the orc, to both alike.
        let r = door(&mut m, true).await;
        assert!(r.get("ok").is_some(), "{r}");
        ana.take(&hear(&mut m.ana, 900, NEVER).await);
        copy.take(&hear(&mut win, 900, NEVER).await);
        assert!(copy.element("t-orc").is_some(), "the orc in sight");
        assert_eq!(ids(&copy.doc), ids(&ana.doc));
        // Her token is not its to move, though it is hers.
        let mut moved = copy.element("t-ana").unwrap();
        moved["x"] = json!(120);
        let update = put(&copy.doc, "t-ana", 9, 9, &moved);
        let (sent, _) = send(&mut win, &update, NEVER).await;
        assert!(sent.get("err").is_some(), "{sent}");
        let heard = hear(&mut m.ana, 300, NEVER).await;
        assert!(
            heard.iter().all(|e| e["event"] != "collab-update"),
            "nothing moved: {heard:?}"
        );
    });
}

/// Whose eyes the page is told, and by which account her sheets are found;
/// one who sees no board of the table is served none.
#[test]
fn a_lens_joins_no_board_its_player_does_not_see() {
    block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        let _gm = master_draws(&mut m).await;
        let hide = crate::access::NodeSet {
            whole: Level::None,
            ..Default::default()
        };
        m.r.server.db.access_put(&m.id, PATH, hide).unwrap();
        crate::campaign::forget(&m.r.server, &m.id);
        let made = m
            .owner
            .call("table_lens", json!({ "account": ana_id }))
            .await;
        let link = made["ok"]["link"].as_str().unwrap().to_owned();
        let state: Value = reqwest::get(m.r.url(&format!("{link}/state")))
            .await
            .unwrap()
            .json()
            .await
            .unwrap();
        assert_eq!(state["account"], json!(ana_id), "{state}");
        let mut win = window(&mut m).await;
        let (joined, _) = exchange(&mut win, "collab_join", json!({ "path": PATH }), LEAKS).await;
        assert!(joined.get("ok").is_none(), "{joined}");
    });
}

#[test]
fn the_player_window_hears_no_canary_over_every_command() {
    block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let _gm = master_draws(&mut m).await;
        let mut win = window(&mut m).await;
        let (joined, _, _) = join(&mut win, LEAKS).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        let mut args = crate::tests_secret::reaching(&m.id);
        for path in [PATH, "Barão Zq.md", "Mapa.png"] {
            for key in ["path", "source", "from"] {
                args[key] = json!(path);
            }
            args["json"] = json!("{\"nodes\":[],\"edges\":[]}");
            for cmd in crate::tests_secret::every_command() {
                let _ = exchange(&mut win, &cmd, args.clone(), LEAKS).await;
            }
        }
    });
}

/// The canary: the right half (x >= 400) is red, the left half green.
fn paint(x: u32) -> [u8; 3] {
    if x >= 400 { [255, 0, 0] } else { [0, 160, 40] }
}

/// A tile of the 800 x 600 picture as a device cuts it, lossless WebP.
fn cut(level: u32, tx: u32, ty: u32) -> Vec<u8> {
    let (w, h) = tile_size(800, 600, (level, tx, ty)).unwrap_or((1, 1));
    let mut data = Vec::new();
    for _ in 0..h {
        for i in 0..w {
            let [r, g, b] = paint((tx * TILE + i) << level);
            data.extend_from_slice(&[r, g, b, 255]);
        }
    }
    webp(w, h, &data).unwrap_or_default()
}

fn every() -> Vec<(u32, u32, u32)> {
    let mut out = Vec::new();
    for level in 0..3 {
        for y in 0..3 {
            for x in 0..4 {
                if tile_size(800, 600, (level, x, y)).is_some() {
                    out.push((level, x, y));
                }
            }
        }
    }
    out
}

fn fog_args(extra: Value) -> Value {
    let mut a = json!({ "table": null, "board": PATH, "scene": "s" });
    if let (Some(a), Some(e)) = (a.as_object_mut(), extra.as_object()) {
        a.extend(e.clone());
    }
    a
}

/// The game master's device cuts the map `zqmapa.png` and uploads its tiles.
async fn prepared(m: &mut Mesa) {
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": "zqmapa.png", "base64": STANDARD.encode(cut(0, 0, 0)) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let state = m.owner.call("table_fog_tiles", fog_args(json!({}))).await;
    let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
    assert!(!hash.is_empty(), "{state}");
    let tiles: Vec<Value> = every()
        .into_iter()
        .map(|(l, x, y)| json!({ "level": l, "x": x, "y": y, "data": STANDARD.encode(cut(l, x, y)) }))
        .collect();
    let up = json!({ "hash": hash, "width": 800, "height": 600, "tiles": tiles, "last": true });
    let done = m
        .owner
        .call("table_fog_tiles_put", fog_args(json!({ "upload": up })))
        .await;
    assert_eq!(done["ok"]["ready"], true, "{done}");
}

#[test]
fn the_player_window_is_served_the_map_as_the_player_and_may_not_cut_it() {
    block_on(async {
        let (mut m, _gm) = crate::tests_board_fog::staged().await;
        prepared(&mut m).await;
        let (_, _ana, _) = join(&mut m.ana, &[]).await;
        let mut win = window(&mut m).await;
        let asked = json!(
            every()
                .into_iter()
                .map(|(l, x, y)| json!({ "level": l, "x": x, "y": y }))
                .collect::<Vec<_>>()
        );
        // The map stands as it does for Ana (ready, never the game master's
        // "whole"), and the tiles are hers, byte for byte.
        let hers = m.ana.call("table_fog_map", fog_args(json!({}))).await;
        let its = win.call("table_fog_map", fog_args(json!({}))).await;
        assert_eq!(hers["ok"]["state"], "ready", "{hers}");
        assert_eq!(its["ok"], hers["ok"], "the window's map is Ana's: {its}");
        let ask = fog_args(json!({ "tiles": asked }));
        let hers = m.ana.call("table_fog_tiles_get", ask.clone()).await;
        let its = win.call("table_fog_tiles_get", ask).await;
        assert!(
            hers["ok"].as_array().is_some_and(|t| !t.is_empty()),
            "{hers}"
        );
        assert_eq!(its["ok"], hers["ok"], "the window's tiles are Ana's");
        // Masked as hers: a tile wholly under the fog is not served.
        let covered = its["ok"]
            .as_array()
            .into_iter()
            .flatten()
            .any(|t| t["level"] == 0 && t["x"] == 3 && t["y"] == 0 && t["data"].is_null());
        assert!(covered, "{its}");
        // Whether a scene is paused, as Ana is told, and her initiative.
        for cmd in ["table_pauses", "table_initiative"] {
            let args = json!({ "table": null, "board": PATH });
            let hers = m.ana.call(cmd, args.clone()).await;
            let its = win.call(cmd, args).await;
            assert!(hers.get("ok").is_some(), "{cmd}: {hers}");
            assert_eq!(its["ok"], hers["ok"], "{cmd}: {its}");
        }
        // The cutting, the upload and every write stay out of its reach.
        for (cmd, args) in [
            ("table_fog_tiles", fog_args(json!({}))),
            ("table_fog_tiles_put", fog_args(json!({ "upload": {} }))),
            ("table_pause_set", fog_args(json!({ "paused": true }))),
            ("table_fog_reset", fog_args(json!({}))),
            ("table_here", json!({ "board": PATH, "scene": "s" })),
            ("table_sight_view", fog_args(json!({ "token": "t-open" }))),
            ("table_doors", json!({ "table": null, "board": PATH })),
        ] {
            let (answer, _) = exchange(&mut win, cmd, args, &[]).await;
            assert!(refused(&answer), "{cmd}: {answer}");
        }
    });
}
