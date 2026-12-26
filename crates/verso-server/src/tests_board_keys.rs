// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Of a board's nodes, edges and drawn elements, a player is served only
//! the keys Verso knows (ADR 0121 T0's second half, decided 2026-11-16):
//! a key of a `verso` the inventory (`verso_core::canvas_keys`) does not
//! class, and another program's key on a node or an edge outside `verso`,
//! are the game master's. Canaries planted on a card, an edge and a drawn
//! element, checked against a real server on every way a player or a
//! reader is handed the board: Ana, who edits it (her room's snapshot and
//! base, what the game master changes after, `read_text`, every command
//! of the contract), Bia, who only sees it (`read_text`, her read-only
//! room, the bytes and hash her device syncs, every command, `/f/`), a
//! reader of the folder, a read link's visitor, a reader of a share. And
//! the other way: Ana's put that brings a token or a key nobody knows is
//! refused; her honest edit of the card is taken, and what the game
//! master wrote on it stays.

use std::sync::atomic::{AtomicU64, Ordering};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::Message;

use crate::access::Level;
use crate::collab_board::{self, tests::put};
use crate::tests::{Socket, call};
use crate::tests_board_leaks::sweep;
use crate::tests_board_players::{Copy, PATH, access, exchange, hear, join, refused, seeded, send};
use crate::tests_campaign::{Mesa, mesa};
use crate::tests_secret::{every_command, reaching};

/// What only the game master is served: another program's key on a card
/// and on an edge, a key of a card's, an edge's and a drawn element's
/// `verso` that Verso does not know.
const KEYS: &[&str] = &[
    "zqout",
    "zqversokey",
    "zqedgeout",
    "zqedgeverso",
    "zqdrawnkey",
];

fn card() -> Value {
    json!({ "id": "c-open", "type": "file", "file": "Livre.md", "x": 300, "y": 0, "width": 200, "height": 100,
        "color": "4", "zqout": { "plugin": 1 }, "verso": { "zqversokey": 1, "background": "#ffeeaa" } })
}

fn text_card() -> Value {
    json!({ "id": "c-text", "type": "text", "text": "praca", "x": 600, "y": 0, "width": 200, "height": 100 })
}

fn edge() -> Value {
    json!({ "id": "e1", "fromNode": "c-open", "toNode": "c-text", "label": "liga", "zqedgeout": 1,
        "verso": { "relation": "conhece", "zqedgeverso": 1 } })
}

fn floor() -> Value {
    json!({ "id": "floor", "type": "rectangle", "x": 0, "y": 300, "width": 200, "height": 120,
        "customData": { "verso": { "traced": true, "zqdrawnkey": 1 } } })
}

fn board() -> String {
    json!({ "nodes": [card(), text_card()], "edges": [edge()],
        "verso": { "version": 1, "drawing": [floor()] } })
    .to_string()
}

fn node_element(n: &Value, index: &str) -> Value {
    json!({ "type": "embeddable", "x": n["x"], "y": n["y"], "width": n["width"], "height": n["height"],
        "index": index, "link": "https://verso.invalid/board-node", "customData": { "canvas": n } })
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
    let arrow = json!({ "type": "arrow", "x": 500, "y": 50, "width": 100, "height": 1, "index": "a2",
        "startBinding": { "elementId": "c-open" }, "endBinding": { "elementId": "c-text" },
        "customData": { "canvas": edge() } });
    let mut drawn = floor();
    drawn["index"] = json!("a3");
    let updates = [
        put(&copy.doc, "c-open", 1, 5, &node_element(&card(), "a0")),
        put(&copy.doc, "c-text", 1, 5, &node_element(&text_card(), "a1")),
        put(&copy.doc, "e1", 1, 5, &arrow),
        put(&copy.doc, "floor", 1, 5, &drawn),
        seeded(&copy.doc),
    ];
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    copy.doc
}

fn text_of(read: &Value) -> Value {
    let text = read["ok"]["text"]
        .as_str()
        .or_else(|| read["ok"].as_str())
        .unwrap_or_default();
    serde_json::from_str(text).unwrap_or(Value::Null)
}

/// What a player is served of the board keeps what Verso knows: the card,
/// its colour and background, the edge's relation and label, the drawn
/// element and its tracing mark.
fn keeps_the_known(seen: &Value, what: &str) {
    let node = seen["nodes"]
        .as_array()
        .and_then(|n| n.iter().find(|n| n["id"] == "c-open"))
        .unwrap_or_else(|| panic!("{what}: {seen}"));
    assert_eq!(node["color"], "4", "{what}: {seen}");
    assert_eq!(node["verso"]["background"], "#ffeeaa", "{what}");
    assert_eq!(seen["edges"][0]["verso"]["relation"], "conhece", "{what}");
    assert_eq!(seen["edges"][0]["label"], "liga", "{what}");
    assert_eq!(
        seen["verso"]["drawing"][0]["customData"]["verso"]["traced"], true,
        "{what}: {seen}"
    );
}

#[test]
fn a_player_who_edits_the_board_is_never_served_a_key_verso_does_not_know() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_draws(&mut m).await;
        let whole = m.owner.call("read_text", json!({ "path": PATH })).await;
        let whole = whole["ok"]["text"].as_str().unwrap().to_owned();
        for word in KEYS {
            assert!(whole.contains(word), "{word} is the game master's: {whole}");
        }
        // Her room: the snapshot at the join (every frame checked) and its base.
        let (joined, ana, _) = join(&mut m.ana, KEYS).await;
        assert_eq!(joined["ok"]["kind"], "board", "{joined}");
        let ids: Vec<String> = collab_board::elements(&ana.doc).into_keys().collect();
        assert_eq!(ids, ["c-open", "c-text", "e1", "floor"]);
        keeps_the_known(&serde_json::from_str(&ana.base()).unwrap(), "base");
        // The game master changes only what she is not served: nothing of it
        // reaches her.
        let mut changed = card();
        changed["zqout"] = json!({ "plugin": 2, "zqoutagain": true });
        let (sent, _) = send(
            &mut m.owner,
            &put(&gm, "c-open", 2, 9, &node_element(&changed, "a0")),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let heard = hear(&mut m.ana, 400, &[KEYS, &["zqoutagain"]].concat()).await;
        assert!(
            !heard.iter().any(|e| e["event"] == "collab-update"),
            "a change of what she is not served was told her: {heard:?}"
        );
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), KEYS).await;
            keeps_the_known(&text_of(&read), cmd);
        }
        let id = m.id.clone();
        sweep(&mut m.ana, &id, PATH, KEYS).await;
    });
}

/// Ana's window joined again: the room as she is shown it now.
async fn rejoined(m: &mut Mesa) -> Copy {
    let (_, copy, _) = join(&mut m.ana, KEYS).await;
    copy
}

#[test]
fn a_players_put_that_brings_a_key_is_refused_and_an_honest_one_keeps_the_game_masters() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_draws(&mut m).await;
        let gm_keys = |sent: &Value| {
            refused(sent)
                && sent["err"]["message"]
                    .as_str()
                    .is_some_and(|w| w.contains(crate::board_sight::GM_KEYS))
        };
        // A token, a teleport point, walls, a key nobody knows: refused,
        // each from the room as she is shown it.
        for key in ["token", "teleport", "walls", "zqnew"] {
            let ana = rejoined(&mut m).await;
            let mut el = ana.element("c-open").unwrap();
            el["customData"]["canvas"]["verso"][key] = json!({ "owner": "ana" });
            let (sent, _) = send(&mut m.ana, &put(&ana.doc, "c-open", 20, 20, &el), KEYS).await;
            assert!(gm_keys(&sent), "{key}: {sent}");
        }
        // A new card of hers with another program's key: refused.
        let ana = rejoined(&mut m).await;
        let mut own = node_element(&text_card(), "a5");
        own["customData"]["canvas"]["id"] = json!("c-new");
        own["customData"]["canvas"]["x"] = json!(1200);
        own["x"] = json!(1200);
        own["customData"]["canvas"]["zqplugin"] = json!(1);
        let (sent, _) = send(&mut m.ana, &put(&ana.doc, "c-new", 1, 1, &own), KEYS).await;
        assert!(gm_keys(&sent), "{sent}");
        // Her honest edit: the card moved, as she was shown it.
        let fresh = rejoined(&mut m).await;
        let mut moved = fresh.element("c-open").unwrap();
        moved["x"] = json!(350);
        moved["customData"]["canvas"]["x"] = json!(350);
        let (sent, _) = send(&mut m.ana, &put(&fresh.doc, "c-open", 40, 40, &moved), KEYS).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        // The room keeps what the game master wrote on it.
        let events = hear(&mut m.owner, 500, &[]).await;
        Copy::take_into(&gm, &events);
        let held = collab_board::elements(&gm).remove("c-open").unwrap();
        let c = &held["customData"]["canvas"];
        assert_eq!(c["x"], 350, "{held}");
        assert_eq!(c["zqout"], json!({ "plugin": 1 }), "{held}");
        assert_eq!(c["verso"]["zqversokey"], 1, "{held}");
    });
}

#[test]
fn a_player_who_only_sees_the_board_reads_follows_and_syncs_it_without_them() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        access(&m, &[]);
        master_draws(&mut m).await;
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.bia, cmd, json!({ "path": PATH }), KEYS).await;
            keeps_the_known(&text_of(&read), cmd);
        }
        let (joined, _) = exchange(&mut m.bia, "collab_join", json!({ "path": PATH }), KEYS).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        let (state, _) = exchange(&mut m.bia, "sync_state", json!({}), KEYS).await;
        let listed = state["ok"]["files"]
            .as_array()
            .unwrap()
            .iter()
            .find(|f| f["path"] == PATH)
            .cloned()
            .unwrap();
        let (piece, _) = exchange(
            &mut m.bia,
            "sync_read",
            json!({ "path": PATH, "offset": 0 }),
            KEYS,
        )
        .await;
        let bytes = STANDARD
            .decode(piece["ok"]["data"].as_str().unwrap())
            .unwrap();
        let text = String::from_utf8(bytes).unwrap();
        keeps_the_known(&serde_json::from_str(&text).unwrap(), "sync_read");
        assert_eq!(listed["hash"], crate::sync::sha256(text.as_bytes()));
        let id = m.id.clone();
        sweep(&mut m.bia, &id, PATH, KEYS).await;
        // The file route: nothing of it said.
        let bia = crate::tests::sign_in(&m.r, "bia@casa.lan", "a senha da bia").await;
        let res = reqwest::Client::new()
            .get(m.r.url(&format!("/f/{}/{PATH}", m.id)))
            .header("cookie", &bia.cookie)
            .send()
            .await
            .unwrap();
        let body = res.text().await.unwrap();
        for word in KEYS {
            assert!(!body.contains(word), "{word} through /f/: {body}");
        }
    });
}

static IDS: AtomicU64 = AtomicU64::new(70_000);

/// Every command of the contract asked by `ws` with arguments that reach
/// `path`: no frame it hears holds a canary.
async fn sweep_socket(ws: &mut Socket, id: &str, path: &str) {
    let mut args = reaching(id);
    for key in ["path", "source", "from"] {
        args[key] = json!(path);
    }
    for cmd in every_command() {
        let n = IDS.fetch_add(1, Ordering::SeqCst);
        ws.send(Message::Text(
            json!({ "id": n, "cmd": cmd, "args": args })
                .to_string()
                .into(),
        ))
        .await
        .unwrap();
        loop {
            let msg = tokio::time::timeout(std::time::Duration::from_secs(30), ws.next())
                .await
                .expect("an answer in time")
                .unwrap()
                .unwrap();
            let text = match msg {
                Message::Text(t) => t.to_string(),
                Message::Binary(b) => String::from_utf8_lossy(&b).into_owned(),
                _ => continue,
            };
            crate::tests_board_players::clean(&cmd, &text, KEYS);
            let v: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
            if v.get("id").and_then(Value::as_u64) == Some(n) {
                break;
            }
        }
    }
}

async fn made_by(owner: &mut Socket, path: &str) {
    let made = call(
        owner,
        IDS.fetch_add(1, Ordering::SeqCst),
        "create_file",
        json!({ "path": path, "base64": STANDARD.encode(board()) }),
    )
    .await;
    assert!(made.get("ok").is_some(), "{made}");
}

#[test]
fn a_reader_of_the_folder_is_never_served_them() {
    crate::tests::block_on(async {
        let (_r, mut owner, mut reader, id) = crate::tests_secret::folder_with_a_reader().await;
        made_by(&mut owner, "Mapa.canvas").await;
        let read = call(
            &mut reader,
            9,
            "read_text",
            json!({ "path": "Mapa.canvas" }),
        )
        .await;
        crate::tests_board_players::clean("read_text", &read.to_string(), KEYS);
        keeps_the_known(&text_of(&read), "a reader's read_text");
        sweep_socket(&mut reader, &id, "Mapa.canvas").await;
    });
}

#[test]
fn a_read_links_visitor_is_never_served_them() {
    crate::tests::block_on(async {
        use crate::tests_readlinks::{admin, furnish, made, on, reader, token_of};
        let r = crate::tests::start().await;
        let admin = admin(&r).await;
        let (id, mut owner) = furnish(&r, &admin).await;
        made_by(&mut owner, "Mesa/Mapa.canvas").await;
        on(&r, &admin).await;
        let link = made(&r, &admin, &id, json!({ "kind": "folder", "path": "" })).await;
        let (mut ws, _) = reader(&r, &token_of(&link)).await;
        let read = call(
            &mut ws,
            9,
            "read_text",
            json!({ "path": "Mesa/Mapa.canvas" }),
        )
        .await;
        crate::tests_board_players::clean("read_text", &read.to_string(), KEYS);
        if read.get("ok").is_some() {
            keeps_the_known(&text_of(&read), "a visitor's read_text");
        }
        sweep_socket(&mut ws, &id, "Mesa/Mapa.canvas").await;
    });
}

#[test]
fn a_reader_of_a_share_is_never_served_them() {
    crate::tests::block_on(async {
        use crate::tests_board_shares::{BOARD, REL, cast_as};
        let mut c = cast_as(false, "reader").await;
        let first = c.owner.call("read_text", json!({ "path": BOARD })).await;
        let wrote = c
            .owner
            .call(
                "write_text",
                json!({ "path": BOARD, "text": board().replace("Livre.md", "Sub/Livre.md"),
                    "revision": first["ok"]["revision"] }),
            )
            .await;
        assert!(wrote.get("ok").is_some(), "{wrote}");
        let (read, _) = exchange(&mut c.ana, "read_text", json!({ "path": REL }), KEYS).await;
        keeps_the_known(&text_of(&read), "a share reader's read_text");
    });
}
