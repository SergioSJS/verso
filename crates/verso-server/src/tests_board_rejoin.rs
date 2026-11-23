// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A board left and joined again at once is joined (the scenario test of
//! 2026-11-22: a game master's edit, made right after he went back to a
//! board's tab, was refused with "join the note first", the board read
//! again, and the window said the connection had dropped though it had
//! not). A window's leave and its join of the same board, sent one after
//! the other, are taken in that order; and a room someone joined while the
//! last one out was writing it stays the room, never dropped under them.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use futures_util::SinkExt;
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::Message;
use yrs::updates::decoder::Decode;
use yrs::{Doc, Transact, Update};

use crate::collab_board::tests::put;
use crate::collab_board::{self, META};
use crate::tests::{Socket, block_on, call, connect, folder_id, next, sign_in, start};
use yrs::Map;

const PATH: &str = "Masmorra.canvas";
/// How many times each test leaves and joins at once: the order the
/// server's tasks run in is not the test's to choose, so it is asked often.
const ROUNDS: u64 = 25;

async fn window(r: &crate::tests::Running, b: &crate::tests::Browser, id: &str) -> Socket {
    let mut ws = connect(r, Some(&b.cookie), Some(&r.origin()), None)
        .await
        .unwrap();
    next(&mut ws).await;
    let o = call(&mut ws, 1, "open_server_folder", json!({ "id": id })).await;
    assert!(o.get("ok").is_some(), "{o}");
    ws
}

fn doc_of(joined: &Value) -> Doc {
    let doc = Doc::new();
    let state = STANDARD
        .decode(joined["ok"]["update"].as_str().unwrap())
        .unwrap();
    doc.transact_mut()
        .apply_update(Update::decode_v1(&state).unwrap())
        .unwrap();
    doc
}

/// Sent, its answer not waited for.
async fn post(ws: &mut Socket, id: u64, cmd: &str, args: Value) {
    ws.send(Message::Text(
        json!({ "id": id, "cmd": cmd, "args": args })
            .to_string()
            .into(),
    ))
    .await
    .unwrap();
}

/// The answers to `ids`, whatever order they come in.
async fn answers(ws: &mut Socket, ids: &[u64]) -> Vec<Value> {
    let mut got: Vec<Option<Value>> = vec![None; ids.len()];
    while got.iter().any(Option::is_none) {
        let v = next(ws).await;
        if let Some(i) = ids.iter().position(|id| v["id"].as_u64() == Some(*id)) {
            got[i] = Some(v);
        }
    }
    got.into_iter().flatten().collect()
}

/// A person's edit of the board in `doc`, sent, and the file of it handed
/// to the room: the room has something to write when its last one leaves.
async fn edit(ws: &mut Socket, n: u64, doc: &Doc, version: i64) {
    let mut update = put(
        doc,
        "r1",
        version,
        version,
        &json!({ "type": "rectangle", "x": version, "index": "a1" }),
    );
    {
        let meta = doc.get_or_insert_map(META);
        let mut txn = doc.transact_mut();
        meta.insert(&mut txn, "seeded", true);
        meta.insert(&mut txn, format!("edit:{}", doc.client_id()), version);
        update =
            yrs::merge_updates_v1([update.as_slice(), txn.encode_update_v1().as_slice()]).unwrap();
    }
    let sent = call(
        ws,
        n,
        "collab_update",
        json!({ "path": PATH, "update": STANDARD.encode(&update) }),
    )
    .await;
    assert!(sent.get("ok").is_some(), "round {version}: {sent}");
    let drawing: Vec<Value> = collab_board::elements(doc)
        .into_values()
        .filter(|e| e["isDeleted"] != true)
        .collect();
    let file = json!({ "nodes": [], "edges": [], "verso": { "version": 1, "drawing": drawing } });
    let given = call(
        ws,
        n + 1,
        "collab_canvas",
        json!({ "path": PATH, "at": STANDARD.encode(collab_board::state_vector(doc)), "json": file.to_string() }),
    )
    .await;
    assert!(given.get("ok").is_some(), "round {version}: {given}");
}

async fn make_board(ws: &mut Socket) {
    let made = call(
        ws,
        2,
        "create_file",
        json!({ "path": PATH, "base64": STANDARD.encode("{\n\t\"nodes\":[],\n\t\"edges\":[]\n}") }),
    )
    .await;
    assert!(made.get("ok").is_some(), "{made}");
}

/// One window leaves its board and joins it again at once — the leave and
/// the join on their way together, as a tab that reads its board anew
/// sends them — and edits it right after: the edit is taken.
#[test]
fn a_board_left_and_joined_again_at_once_takes_the_next_edit() {
    block_on(async {
        let r = start().await;
        let b = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let id = folder_id(&r, &b).await;
        let mut gm = window(&r, &b, &id).await;
        make_board(&mut gm).await;
        let joined = call(&mut gm, 3, "collab_join", json!({ "path": PATH })).await;
        let mut doc = doc_of(&joined);
        for round in 1..=ROUNDS {
            let n = 100 * round;
            edit(&mut gm, n, &doc, round as i64).await;
            post(&mut gm, n + 10, "collab_leave", json!({ "path": PATH })).await;
            post(&mut gm, n + 11, "collab_join", json!({ "path": PATH })).await;
            let got = answers(&mut gm, &[n + 10, n + 11]).await;
            assert!(got[1].get("ok").is_some(), "round {round}: {}", got[1]);
            doc = doc_of(&got[1]);
            let mark = {
                let meta = doc.get_or_insert_map(META);
                let mut txn = doc.transact_mut();
                meta.insert(
                    &mut txn,
                    format!("edit:{}", doc.client_id()),
                    1000 + round as i64,
                );
                txn.encode_update_v1()
            };
            let sent = call(
                &mut gm,
                n + 20,
                "collab_update",
                json!({ "path": PATH, "update": STANDARD.encode(&mark) }),
            )
            .await;
            assert!(sent.get("ok").is_some(), "round {round}: {sent}");
        }
    });
}

/// The last window in a board leaves while another joins it: the room the
/// one joining was given stays the board's room, and its edit is taken.
#[test]
fn a_room_joined_while_its_last_window_leaves_stays_the_room() {
    block_on(async {
        let r = start().await;
        let b = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let id = folder_id(&r, &b).await;
        let mut one = window(&r, &b, &id).await;
        let mut two = window(&r, &b, &id).await;
        make_board(&mut one).await;
        let joined = call(&mut two, 3, "collab_join", json!({ "path": PATH })).await;
        let mut doc = doc_of(&joined);
        for round in 1..=ROUNDS {
            let n = 100 * round;
            // `two` alone in the room, with something to write.
            edit(&mut two, n, &doc, 10 * round as i64).await;
            // At once: `two` leaves, `one` joins.
            post(&mut two, n + 10, "collab_leave", json!({ "path": PATH })).await;
            post(&mut one, n + 11, "collab_join", json!({ "path": PATH })).await;
            answers(&mut two, &[n + 10]).await;
            let got = answers(&mut one, &[n + 11]).await;
            assert!(got[0].get("ok").is_some(), "round {round}: {}", got[0]);
            let mine = doc_of(&got[0]);
            let mark = {
                let meta = mine.get_or_insert_map(META);
                let mut txn = mine.transact_mut();
                meta.insert(
                    &mut txn,
                    format!("edit:{}", mine.client_id()),
                    1000 + round as i64,
                );
                txn.encode_update_v1()
            };
            let sent = call(
                &mut one,
                n + 20,
                "collab_update",
                json!({ "path": PATH, "update": STANDARD.encode(&mark) }),
            )
            .await;
            assert!(sent.get("ok").is_some(), "round {round}: {sent}");
            // Back as it was: `one` out, `two` in alone.
            edit(&mut one, n + 30, &mine, 10 * round as i64 + 5).await;
            call(&mut one, n + 40, "collab_leave", json!({ "path": PATH })).await;
            let again = call(&mut two, n + 41, "collab_join", json!({ "path": PATH })).await;
            assert!(again.get("ok").is_some(), "round {round}: {again}");
            doc = doc_of(&again);
        }
    });
}
