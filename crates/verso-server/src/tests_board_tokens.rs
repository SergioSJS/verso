// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Tokens never tell a player more than their public face (ADR 0121 item 4,
//! Q12; step T4). A token of a note the player does not see is served only
//! as its face — no note path, no name, no picture of the note, no colour,
//! no bar's state while the bar is off, no key a later step writes — and a
//! token with no face is not served at all, nor its edges. Checked against
//! a real server on every way a player or a reader is handed the board:
//! Ana, who edits it (her room's snapshot and base, what the game master
//! changes after, his selection, `read_text`, every command), Bia, who only
//! sees it (`read_text`, her read-only room, the bytes and hash her device
//! syncs, `/f/`, the history, every command), a reader of the folder, a
//! read link's visitor, a reader of a share. The game master releases the
//! note: the token is hers whole. And the other way: her put that moves,
//! changes or makes a token is refused.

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
use crate::tests_board_players::{
    PATH, access, awareness, exchange, hear, join, refused, seeded, send,
};
use crate::tests_campaign::{Mesa, mesa};
use crate::tests_secret::{every_command, reaching};

/// What only the game master is served: the hidden note's name and path,
/// the hidden token's colour, the faceless token and its edge, a key of a
/// token no step serves, the bar's state while the bar is off.
const LEAKS: &[&str] = &[
    "Barão Zq",
    "zqhidcolor",
    "zqnoface",
    "zqedge",
    "zqlight",
    "badly",
];

/// What a reader outside a table is not served (every note is theirs to
/// see there): a token's keys beyond its face.
const KEYS: &[&str] = &["zqlight", "badly"];

fn face() -> Value {
    json!({ "id": "t-face", "type": "file", "file": "Barão Zq.md", "x": 70, "y": 0, "width": 70, "height": 70,
        "color": "zqhidcolor",
        "verso": { "token": { "size": 1, "name": "Vulto", "image": "Anexos/aberto.png", "bar": false,
            "state": "badly", "light": { "zqlight": 6 } } } })
}

fn faceless() -> Value {
    json!({ "id": "zqnoface", "type": "file", "file": "Barão Zq.md", "x": 140, "y": 0, "width": 70, "height": 70,
        "verso": { "token": { "size": 1 } } })
}

fn open_token() -> Value {
    json!({ "id": "t-open", "type": "file", "file": "Livre.md", "x": 0, "y": 0, "width": 70, "height": 70,
        "verso": { "token": { "size": 1, "name": "Heroína", "light": { "zqlight": 2 } } } })
}

fn edge() -> Value {
    json!({ "id": "zqedge", "fromNode": "zqnoface", "toNode": "t-open" })
}

fn board() -> String {
    json!({ "nodes": [face(), faceless(), open_token()], "edges": [edge()] }).to_string()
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
    let arrow = json!({ "type": "arrow", "x": 140, "y": 35, "width": 100, "height": 1, "index": "a3",
        "startBinding": { "elementId": "zqnoface" }, "endBinding": { "elementId": "t-open" },
        "customData": { "canvas": edge() } });
    let updates = [
        put(&copy.doc, "t-face", 1, 5, &node_element(&face(), "a0")),
        put(
            &copy.doc,
            "zqnoface",
            1,
            5,
            &node_element(&faceless(), "a1"),
        ),
        put(
            &copy.doc,
            "t-open",
            1,
            5,
            &node_element(&open_token(), "a2"),
        ),
        put(&copy.doc, "zqedge", 1, 5, &arrow),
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

/// What a player who does not see the note is served of the board: the
/// face, as a locked text card with the token's id; her own token whole.
fn the_face_alone(seen: &Value, what: &str) {
    let nodes = seen["nodes"]
        .as_array()
        .unwrap_or_else(|| panic!("{what}: {seen}"));
    let ids: Vec<&str> = nodes.iter().filter_map(|n| n["id"].as_str()).collect();
    assert_eq!(ids, ["t-face", "t-open"], "{what}: {seen}");
    let f = &nodes[0];
    assert_eq!(f["type"], "text", "{what}");
    // Its face's name (renamed "Sombra" in the room, once the room saved).
    let named = |v: &Value| v == "Vulto" || v == "Sombra";
    assert!(named(&f["text"]), "{what}: {f}");
    assert!(f.get("file").is_none(), "{what}: {f}");
    assert!(named(&f["verso"]["token"]["name"]), "{what}: {f}");
    assert_eq!(f["verso"]["token"]["image"], "Anexos/aberto.png", "{what}");
    assert_eq!(nodes[1]["file"], "Livre.md", "{what}");
    assert_eq!(nodes[1]["verso"]["token"]["name"], "Heroína", "{what}");
    assert_eq!(seen["edges"], json!([]), "{what}");
}

#[test]
fn a_player_who_edits_the_board_is_served_a_hidden_notes_token_only_as_its_face() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_draws(&mut m).await;
        let whole = m.owner.call("read_text", json!({ "path": PATH })).await;
        let whole = whole["ok"]["text"].as_str().unwrap().to_owned();
        for word in LEAKS {
            assert!(whole.contains(word), "{word} is the game master's: {whole}");
        }
        // Her room: the snapshot at the join (every frame checked) and its base.
        let (joined, ana, _) = join(&mut m.ana, LEAKS).await;
        assert_eq!(joined["ok"]["kind"], "board", "{joined}");
        let ids: Vec<String> = collab_board::elements(&ana.doc).into_keys().collect();
        assert_eq!(ids, ["t-face", "t-open"]);
        the_face_alone(&serde_json::from_str(&ana.base()).unwrap(), "base");
        let held = ana.element("t-face").unwrap();
        assert_eq!(held["customData"]["canvas"]["text"], "Vulto");
        // The game master moves the faceless token and lights the face one:
        // nothing of it reaches her.
        let mut moved = faceless();
        moved["x"] = json!(210);
        let mut lit = face();
        lit["verso"]["token"]["light"] = json!({ "zqlight": 9 });
        let (sent, _) = send(
            &mut m.owner,
            &yrs::merge_updates_v1(
                [
                    put(&gm, "zqnoface", 2, 9, &node_element(&moved, "a1")),
                    put(&gm, "t-face", 2, 9, &node_element(&lit, "a0")),
                ]
                .iter()
                .map(Vec::as_slice),
            )
            .unwrap(),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let heard = hear(&mut m.ana, 400, LEAKS).await;
        assert!(
            !heard.iter().any(|e| e["event"] == "collab-update"),
            "a change of what she is not served was told her: {heard:?}"
        );
        // He renames the face: told, and nothing else with it.
        let mut renamed = lit.clone();
        renamed["verso"]["token"]["name"] = json!("Sombra");
        let (sent, _) = send(
            &mut m.owner,
            &put(&gm, "t-face", 3, 11, &node_element(&renamed, "a0")),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let heard = hear(&mut m.ana, 400, LEAKS).await;
        assert!(
            heard.iter().any(|e| e["event"] == "collab-update"),
            "{heard:?}"
        );
        // His selection: the face's id is named, the faceless one's is not.
        let state = json!({ "user": { "name": "x", "color": "#aabbcc" },
            "selected": ["zqnoface", "t-face", "zqedge"] });
        let (sent, _) = exchange(
            &mut m.owner,
            "collab_awareness",
            json!({ "path": PATH, "update": awareness(gm.client_id().get(), &state) }),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let told = hear(&mut m.ana, 400, LEAKS).await;
        let text: String = told
            .iter()
            .filter(|e| e["event"] == "collab-awareness")
            .map(|e| crate::tests_secret::heard(&e.to_string()))
            .collect();
        assert!(text.contains("t-face"), "{text}");
        // The file as she reads it.
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), LEAKS).await;
            // The file as saved: the face as it was drawn (the rename lives
            // in the room until the room writes it).
            the_face_alone(&text_of(&read), cmd);
        }
        // No history of a board for a player.
        for cmd in ["history_list", "history_read", "history_copy"] {
            let (got, _) = exchange(
                &mut m.ana,
                cmd,
                json!({ "path": PATH, "id": "x", "stamp": "s", "lang": "pt" }),
                LEAKS,
            )
            .await;
            assert!(got.get("err").is_some(), "{cmd}: {got}");
        }
        let id = m.id.clone();
        sweep(&mut m.ana, &id, PATH, LEAKS).await;
    });
}

#[test]
fn a_player_who_only_sees_the_board_reads_follows_and_syncs_only_the_face() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        access(&m, &[]);
        master_draws(&mut m).await;
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.bia, cmd, json!({ "path": PATH }), LEAKS).await;
            the_face_alone(&text_of(&read), cmd);
        }
        let (joined, _) = exchange(&mut m.bia, "collab_join", json!({ "path": PATH }), LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        let (state, _) = exchange(&mut m.bia, "sync_state", json!({}), LEAKS).await;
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
            LEAKS,
        )
        .await;
        let bytes = STANDARD
            .decode(piece["ok"]["data"].as_str().unwrap())
            .unwrap();
        let text = String::from_utf8(bytes).unwrap();
        the_face_alone(&serde_json::from_str(&text).unwrap(), "sync_read");
        assert_eq!(listed["hash"], crate::sync::sha256(text.as_bytes()));
        let (got, _) = exchange(&mut m.bia, "history_list", json!({ "path": PATH }), LEAKS).await;
        assert!(got.get("err").is_some(), "{got}");
        let id = m.id.clone();
        sweep(&mut m.bia, &id, PATH, LEAKS).await;
        // The file route: nothing of it said.
        let bia = crate::tests::sign_in(&m.r, "bia@casa.lan", "a senha da bia").await;
        let res = reqwest::Client::new()
            .get(m.r.url(&format!("/f/{}/{PATH}", m.id)))
            .header("cookie", &bia.cookie)
            .send()
            .await
            .unwrap();
        let body = res.text().await.unwrap();
        for word in LEAKS {
            assert!(!body.contains(word), "{word} through /f/: {body}");
        }
    });
}

#[test]
fn the_note_released_the_token_is_hers_whole() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        access(&m, &[]);
        master_draws(&mut m).await;
        let released = m
            .owner
            .call(
                "campaign_release",
                json!({ "paths": ["Barão Zq.md"], "released": true }),
            )
            .await;
        assert!(released.get("ok").is_some(), "{released}");
        let (read, _) = exchange(
            &mut m.bia,
            "read_text",
            json!({ "path": PATH }),
            &["zqlight", "badly"],
        )
        .await;
        let seen = text_of(&read);
        let ids: Vec<&str> = seen["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|n| n["id"].as_str())
            .collect();
        assert_eq!(ids, ["t-face", "zqnoface", "t-open"], "{seen}");
        assert_eq!(seen["nodes"][0]["file"], "Barão Zq.md");
        assert_eq!(seen["nodes"][0]["verso"]["token"]["name"], "Vulto");
        assert_eq!(seen["edges"][0]["id"], "zqedge");
    });
}

#[test]
fn a_players_put_that_moves_changes_or_makes_a_token_is_refused() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        master_draws(&mut m).await;
        let (_, ana, _) = join(&mut m.ana, LEAKS).await;
        let mut moved = ana.element("t-open").unwrap();
        moved["x"] = json!(350);
        moved["customData"]["canvas"]["x"] = json!(350);
        let (sent, _) = send(&mut m.ana, &put(&ana.doc, "t-open", 20, 20, &moved), LEAKS).await;
        assert!(refused(&sent), "{sent}");
        let mut face = ana.element("t-face").unwrap();
        face["x"] = json!(350);
        let (sent, _) = send(&mut m.ana, &put(&ana.doc, "t-face", 20, 20, &face), LEAKS).await;
        assert!(refused(&sent), "{sent}");
        let mut own = node_element(
            &json!({ "id": "c-new", "type": "file", "file": "Livre.md", "x": 900, "y": 0, "width": 70, "height": 70,
                "verso": { "token": { "size": 1 } } }),
            "a9",
        );
        own["x"] = json!(900);
        let (sent, _) = send(&mut m.ana, &put(&ana.doc, "c-new", 1, 1, &own), LEAKS).await;
        assert!(refused(&sent), "{sent}");
    });
}

static IDS: AtomicU64 = AtomicU64::new(90_000);

/// Every command asked by `ws` with arguments that reach `path`: no frame
/// it hears holds a token's key beyond its face.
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
fn a_reader_of_the_folder_and_a_read_links_visitor_are_served_only_the_face() {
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
        assert_eq!(
            text_of(&read)["nodes"][0]["verso"]["token"]["name"],
            "Vulto"
        );
        sweep_socket(&mut reader, &id, "Mapa.canvas").await;
    });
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
        sweep_socket(&mut ws, &id, "Mesa/Mapa.canvas").await;
    });
}

#[test]
fn a_reader_of_a_share_is_served_a_token_beside_it_only_as_its_face() {
    crate::tests::block_on(async {
        use crate::tests_board_shares::{BOARD, OUTSIDE, REL, cast_as};
        let mut c = cast_as(false, "reader").await;
        let first = c.owner.call("read_text", json!({ "path": BOARD })).await;
        let text = board()
            .replace("Barão Zq.md", "Fora/Y.md")
            .replace("Livre.md", "Sub/Livre.md")
            .replace("Anexos/aberto.png", "Fora/rosto.png");
        let wrote = c
            .owner
            .call(
                "write_text",
                json!({ "path": BOARD, "text": text, "revision": first["ok"]["revision"] }),
            )
            .await;
        assert!(wrote.get("ok").is_some(), "{wrote}");
        let canaries: Vec<&str> = OUTSIDE
            .iter()
            .chain(&["zqnoface", "zqedge", "zqlight", "badly"])
            .copied()
            .collect();
        for cmd in ["read_text", "read_file_text", "history_list"] {
            let (read, _) = exchange(&mut c.ana, cmd, json!({ "path": REL }), &canaries).await;
            if cmd == "history_list" {
                continue;
            }
            let seen = text_of(&read);
            let ids: Vec<&str> = seen["nodes"]
                .as_array()
                .unwrap()
                .iter()
                .filter_map(|n| n["id"].as_str())
                .collect();
            assert_eq!(ids, ["t-face", "t-open"], "{cmd}: {seen}");
            assert_eq!(seen["nodes"][0]["text"], "Vulto", "{cmd}");
            assert_eq!(seen["nodes"][1]["file"], "Livre.md", "{cmd}");
        }
    });
}

/// The picture a token wears for the players is served by its address to
/// whom the board is released, and named in no list she is told; the
/// picture of a token the game master hid, and one no token wears, are not
/// found (the review of 2026-12-22: the face reached her, its picture did
/// not, and she saw an initial).
#[test]
fn the_picture_a_token_wears_for_the_players_reaches_them_and_is_listed_nowhere() {
    use crate::tests::get;
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana = m.ana_id.clone();
        access(&m, &[(&ana, Level::See)]);
        let png = STANDARD.encode(b"\x89PNG\r\n\x1a\n");
        for name in ["zqrosto.png", "zqoculto.png", "zqsolto.png"] {
            let made = m
                .owner
                .call(
                    "create_file",
                    json!({ "path": format!("Anexos/{name}"), "base64": png }),
                )
                .await;
            assert!(made.get("ok").is_some(), "{made}");
        }
        let mut worn = face();
        worn["verso"]["token"]["image"] = json!("Anexos/zqrosto.png");
        let mut hid = face();
        hid["id"] = json!("t-hid");
        hid["verso"]["secret"] = json!(true);
        hid["verso"]["token"]["image"] = json!("Anexos/zqoculto.png");
        let text = json!({ "nodes": [worn, hid], "edges": [] }).to_string();
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": PATH, "base64": STANDARD.encode(text) }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let b = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        // By the name she is told it by (`tests_faces.rs`); by its path, no
        // more than any file she does not see.
        let read = m.ana.call("read_text", json!({ "path": PATH })).await;
        let named = text_of(&read)["nodes"][0]["verso"]["token"]["image"]
            .as_str()
            .unwrap()
            .to_owned();
        let (status, _) = get(&m.r, &format!("/f/{}/{named}", m.id), Some(&b)).await;
        assert_eq!(status, 200, "{named}");
        for name in ["zqrosto", "zqoculto", "zqsolto"] {
            let (status, _) = get(&m.r, &format!("/f/{}/Anexos/{name}.png", m.id), Some(&b)).await;
            assert_eq!(status, 404, "{name}");
        }
        for cmd in ["list_files", "list_notes", "list_folders"] {
            let r = m.ana.call(cmd, json!({})).await;
            assert!(!r.to_string().contains("zq"), "{cmd}: {r}");
        }
    });
}
