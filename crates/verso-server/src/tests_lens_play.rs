// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The player window (ADR 0121 item 13, step T7b'): the page of *See as
//! player* opened for a screen (`/v/<token>/ws?play=1`) follows the boards'
//! rooms, and what it is served is exactly what the chosen player is — a
//! visibility leak is BLOCKING, since this window is shown on a TV the
//! players look at. Canaries: a hidden note's token (its note's name, colour,
//! bar), a token with no face, a hidden card, a secret pin, a scene's fog,
//! walls, map and alignment never reach the window, on its join, on what the
//! game master changes after, and through any command. The window writes
//! nothing, rolls nothing, saves nothing and is no one at the board; a plain
//! lens (no `play`) joins no room at all.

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

/// A lens's page socket as the player window opens it (`play`), its hello read.
async fn lens(r: &Running, link: &str, play: bool) -> Socket {
    let query = if play { "?play=1" } else { "" };
    let mut req = format!("ws://localhost:{}{link}/ws{query}", r.addr.port())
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
async fn window(m: &mut Mesa, play: bool) -> Win {
    let made = m
        .owner
        .call("table_lens", json!({ "account": m.ana_id }))
        .await;
    let link = made["ok"]["link"].as_str().unwrap().to_owned();
    let mut win = Win::from_socket(lens(&m.r, &link, play).await);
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
        let mut win = window(&mut m, true).await;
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
        let mut win = window(&mut m, true).await;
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

#[test]
fn a_plain_lens_joins_no_room() {
    block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let _gm = master_draws(&mut m).await;
        let mut win = window(&mut m, false).await;
        let caps = win.call("capabilities", json!({})).await;
        assert!(
            !caps["ok"]["can"]
                .as_array()
                .unwrap()
                .iter()
                .any(|c| c == "collab"),
            "{caps}"
        );
        let (joined, _) = exchange(&mut win, "collab_join", json!({ "path": PATH }), LEAKS).await;
        assert!(refused(&joined), "{joined}");
    });
}

#[test]
fn the_player_window_hears_no_canary_over_every_command() {
    block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let _gm = master_draws(&mut m).await;
        let mut win = window(&mut m, true).await;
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
