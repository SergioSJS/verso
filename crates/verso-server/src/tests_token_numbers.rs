// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A token's number is the same for everyone at the table (ADR 0121 Q12,
//! as the maintainer decided on 2026-12-06): the game master's board, the
//! board a player is served (her file and her room) and the initiative
//! list read one number per token — the one stored on it, or for a token
//! with none (an older board) the one his window derives, counted over
//! every token of its name, a hidden one too. A gap is accepted; the
//! hidden token itself — its id, its place, its face — never reaches a
//! player, and a number is never attached to a name she is not served (a
//! face named other than its hidden note). A canary per way in.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::access::Level;
use crate::collab_board::tests::put;
use crate::tests::block_on;
use crate::tests_board_players::{PATH, access, hear, join, seeded, send};
use crate::tests_campaign::{Mesa, mesa};

/// What only the hidden tokens hold: their ids, their places, a face, and
/// the hidden note's file name.
const CANARIES: &[&str] = &["zqgob", "zqhiddenface", "7717", "7727", "Barão Zq"];

/// In the board's order: three tokens of Aberta (the players see it) — the
/// first stored 1, the second hidden from the players and stored 2, the
/// third an older token with none —; three of Goblin (a note the players do
/// not see, its face named as it is), none stored, the second hidden; two of
/// Barão Zq, whose face says another name ("Vulto").
fn board() -> String {
    json!({ "nodes": [
        { "id": "a1", "type": "file", "file": "Aberta.md", "x": 0, "y": 0, "width": 70, "height": 70,
          "verso": { "token": { "size": 1, "number": 1 } } },
        { "id": "zqgob", "type": "file", "file": "Aberta.md", "x": 7717, "y": 0, "width": 70, "height": 70,
          "verso": { "secret": true, "token": { "size": 1, "name": "zqhiddenface", "number": 2 } } },
        { "id": "a3", "type": "file", "file": "Aberta.md", "x": 160, "y": 0, "width": 70, "height": 70,
          "verso": { "token": { "size": 1 } } },
        { "id": "f1", "type": "file", "file": "Goblin.md", "x": 0, "y": 100, "width": 70, "height": 70,
          "verso": { "token": { "size": 1, "name": "Goblin" } } },
        { "id": "zqgobf", "type": "file", "file": "Goblin.md", "x": 7727, "y": 100, "width": 70, "height": 70,
          "verso": { "secret": true, "token": { "size": 1, "name": "Goblin" } } },
        { "id": "f3", "type": "file", "file": "Goblin.md", "x": 160, "y": 100, "width": 70, "height": 70,
          "verso": { "token": { "size": 1, "name": "Goblin" } } },
        { "id": "v1", "type": "file", "file": "Barão Zq.md", "x": 0, "y": 200, "width": 70, "height": 70,
          "verso": { "token": { "size": 1, "name": "Vulto" } } },
        { "id": "v2", "type": "file", "file": "Barão Zq.md", "x": 80, "y": 200, "width": 70, "height": 70,
          "verso": { "token": { "size": 1, "name": "Vulto" } } },
    ], "edges": [] })
    .to_string()
}

/// The numbers the game master's window shows (`board/token.ts`
/// `numbersOf` on a board opened afresh; the core's `token_number` is
/// checked against it by `token_number_vectors.json`).
const GM: &[(&str, u64)] = &[
    ("a1", 1),
    ("zqgob", 2),
    ("a3", 3),
    ("f1", 1),
    ("zqgobf", 2),
    ("f3", 3),
    ("v1", 1),
    ("v2", 2),
];

/// The tokens a player is served and the number each carries: the game
/// master's, but none on the faces of Barão Zq (their number counts a name
/// she is not served).
const HERS: &[(&str, Option<u64>)] = &[
    ("a1", Some(1)),
    ("a3", Some(3)),
    ("f1", Some(1)),
    ("f3", Some(3)),
    ("v1", None),
    ("v2", None),
];

fn gm_number(id: &str) -> u64 {
    GM.iter().find(|(i, _)| *i == id).map(|(_, n)| *n).unwrap()
}

async fn staged() -> Mesa {
    let mut m = mesa().await;
    let made = m
        .owner
        .call(
            "create_note",
            json!({ "name": "Goblin", "text": "# Goblin\n" }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(board()) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let _ = m.owner.call("reindex", json!({})).await;
    let r = m
        .owner
        .call(
            "campaign_release",
            json!({ "paths": [PATH], "released": true }),
        )
        .await;
    assert!(r.get("ok").is_some(), "{r}");
    // Ana edits the board (the room's projection, `board_sight`); Bia
    // only reads it (the reader's projection, `canvas_secret`, then the
    // veil).
    let ana_id = m.ana_id.clone();
    access(&m, &[(&ana_id, Level::Edit)]);
    let _ = hear(&mut m.ana, 400, CANARIES).await;
    let _ = hear(&mut m.bia, 400, CANARIES).await;
    m
}

/// The served tokens of a board's nodes, by id, and the number each carries.
fn served(nodes: &[Value]) -> Vec<(String, Option<u64>)> {
    let mut out: Vec<(String, Option<u64>)> = nodes
        .iter()
        .filter(|n| n.pointer("/verso/token").is_some())
        .map(|n| {
            (
                n["id"].as_str().unwrap_or_default().to_owned(),
                n.pointer("/verso/token/number").and_then(Value::as_u64),
            )
        })
        .collect();
    out.sort();
    out
}

fn want() -> Vec<(String, Option<u64>)> {
    let mut w: Vec<(String, Option<u64>)> =
        HERS.iter().map(|(i, n)| ((*i).to_owned(), *n)).collect();
    w.sort();
    w
}

#[test]
fn a_players_board_file_carries_the_game_masters_number_of_each_token() {
    block_on(async {
        let mut m = staged().await;
        for who in [&mut m.ana, &mut m.bia] {
            let read = who.ask("read_text", json!({ "path": PATH })).await;
            let text = read["ok"]["text"].as_str().unwrap_or_default().to_owned();
            for c in CANARIES {
                assert!(!text.contains(c), "{c} served: {text}");
            }
            let v: Value = serde_json::from_str(&text).unwrap();
            let nodes = v["nodes"].as_array().unwrap();
            assert_eq!(served(nodes), want(), "{text}");
            for (id, n) in served(nodes) {
                if let Some(n) = n {
                    assert_eq!(n, gm_number(&id), "{id}");
                }
            }
        }
        // The game master's own reading of the file is untouched: the
        // numbers stored, and none written on the older token by a read.
        let gm = m.owner.call("read_text", json!({ "path": PATH })).await;
        let gm: Value = serde_json::from_str(gm["ok"]["text"].as_str().unwrap()).unwrap();
        assert!(gm["nodes"][2].pointer("/verso/token/number").is_none());
    });
}

#[test]
fn a_players_room_carries_the_game_masters_number_of_each_token() {
    block_on(async {
        let mut m = staged().await;
        // The game master's window draws the file into the room.
        let (_, copy, _) = join(&mut m.owner, &[]).await;
        let nodes: Vec<Value> = serde_json::from_str::<Value>(&board()).unwrap()["nodes"]
            .as_array()
            .unwrap()
            .clone();
        let mut updates: Vec<Vec<u8>> = nodes
            .iter()
            .enumerate()
            .map(|(i, n)| {
                let id = n["id"].as_str().unwrap();
                let e = json!({ "id": id, "type": "embeddable", "x": n["x"], "y": n["y"],
                    "width": n["width"], "height": n["height"], "index": format!("a{i}"),
                    "link": "https://verso.invalid/board-node", "customData": { "canvas": n } });
                put(&copy.doc, id, 1, 5, &e)
            })
            .collect();
        updates.push(seeded(&copy.doc));
        let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
        let (sent, _) = send(&mut m.owner, &seed, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        // Ana's shadow (she edits), Bia's read-only one.
        for who in [&mut m.ana, &mut m.bia] {
            let (joined, copy, _) = join(who, CANARIES).await;
            assert!(joined.get("ok").is_some(), "{joined}");
            let els = crate::collab_board::elements(&copy.doc);
            let canvas: Vec<Value> = els
                .values()
                .filter_map(|e| e.pointer("/customData/canvas").cloned())
                .collect();
            assert_eq!(served(&canvas), want(), "{els:?}");
            for c in CANARIES {
                assert!(!copy.has_text(c), "{c} served");
            }
        }
    });
}

#[test]
fn the_initiative_list_reads_the_same_number_for_everyone() {
    block_on(async {
        let mut m = staged().await;
        let mut list = Value::Null;
        for t in ["a1", "zqgob", "a3", "f1", "zqgobf", "f3"] {
            list = m
                .owner
                .call(
                    "table_initiative_edit",
                    json!({ "change": { "kind": "add", "note": null, "board": PATH, "token": t } }),
                )
                .await;
            assert!(list.get("ok").is_some(), "{t}: {list}");
        }
        let names = |l: &Value| -> Vec<String> {
            l["ok"]["entries"]
                .as_array()
                .unwrap()
                .iter()
                .map(|e| e["name"].as_str().unwrap_or_default().to_owned())
                .collect()
        };
        assert_eq!(
            names(&list),
            [
                "Aberta 1", "Aberta 2", "Aberta 3", "Goblin 1", "Goblin 2", "Goblin 3"
            ],
            "{list}"
        );
        // The visible tokens shown; the hidden ones left hidden.
        for n in [0, 2, 3, 5] {
            let id = list["ok"]["entries"][n]["id"].clone();
            let r = m
                .owner
                .call(
                    "table_initiative_edit",
                    json!({ "change": { "kind": "show", "id": id, "shown": true } }),
                )
                .await;
            assert!(r.get("ok").is_some(), "{r}");
        }
        let ana = m.ana.ask("table_initiative", json!({})).await;
        assert_eq!(
            names(&ana),
            ["Aberta 1", "Aberta 3", "Goblin 1", "Goblin 3"],
            "{ana}"
        );
        // What the game master is told a player reads: the same numbers, and
        // nothing of the two he hides (2026-12-22: shown or not, a hidden
        // token's line is in no player's list).
        let gm = m.owner.call("table_initiative", json!({})).await;
        let seen: Vec<Value> = gm["ok"]["entries"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e["seen_as"].clone())
            .collect();
        assert_eq!(
            seen,
            [
                json!("Aberta 1"),
                Value::Null,
                json!("Aberta 3"),
                json!("Goblin 1"),
                Value::Null,
                json!("Goblin 3")
            ],
            "{gm}"
        );
    });
}
