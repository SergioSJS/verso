// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A folder in the folder trash is reached by no door (ADR 0123 item 3; a
//! leak is BLOCKING): a table's folder, its players at the table, a lens
//! open on a player's eyes (ADR 0110 item 13) and a read link, deleted by
//! its owner — then every way in tried by everyone who had one: the
//! windows already open (notes, rooms, the table, the campaign, sync), a
//! window opened again, the lens's page and socket, the read link, the
//! files' route, the lists, the owner's shares and members. Nothing of the
//! folder's notes reaches anyone, and a restore gives the doors back.

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::Message;

use crate::tests::{call, connect, get, next};
use crate::tests_board_players::clean;
use crate::tests_campaign::{Win, mesa};
use crate::tests_folder_bin::delete_own;
use crate::tests_table_play::lens;

/// The words of the table's notes, which nothing may carry once the folder
/// is deleted.
const CANARIES: &[&str] = &["Aberta", "Livre", "Barão Zq", "Cripta Zq", "Mapa Zq", "zq"];

/// The commands a window on the folder could still try, with what they ask.
fn doors() -> Vec<(&'static str, Value)> {
    vec![
        ("read_note", json!({ "path": "Aberta.md" })),
        ("list_files", json!({})),
        ("search", json!({ "query": "Aberta" })),
        ("history_list", json!({ "path": "Aberta.md" })),
        ("collab_join", json!({ "path": "Aberta.md" })),
        ("table_join", json!({})),
        ("table_history", json!({})),
        ("table_dashboard", json!({})),
        ("table_pins", json!({ "path": "Tabuleiro.canvas" })),
        ("campaign_status", json!({})),
        ("sync_state", json!({})),
        ("sync_changes", json!({ "since": 0 })),
        ("sync_read", json!({ "path": "Aberta.md" })),
    ]
}

/// Each door asked over `win`: an error every time, its frames clean.
async fn all_shut(win: &mut Win, who: &str) {
    for (cmd, args) in doors() {
        let answer = win.call(cmd, args).await;
        clean(&format!("{who}: {cmd}"), &answer.to_string(), CANARIES);
        assert!(
            answer.get("err").is_some(),
            "{who}: {cmd} answered {answer}"
        );
    }
    for frame in win.listen(300).await {
        clean(&format!("{who}: an event"), &frame.to_string(), CANARIES);
    }
}

#[test]
fn a_deleted_table_folder_is_reached_by_no_door_and_a_restore_opens_them_again() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let made = m
            .owner
            .call("table_lens", json!({ "account": m.ana_id }))
            .await;
        let link = made["ok"]["link"].as_str().unwrap().to_owned();
        let mut lens_ws = lens(&m.r, &link).await.unwrap();
        m.r.server.db.set_read_links_on(true).unwrap();
        let (token, _) =
            m.r.server
                .db
                .make_read_link(&crate::db::NewReadLink {
                    folder: &m.id,
                    kind: "folder",
                    path: "",
                    made_by: &m
                        .r
                        .server
                        .db
                        .account_by_email("admin@casa.lan")
                        .unwrap()
                        .unwrap()
                        .id,
                    expires: None,
                    password: None,
                })
                .unwrap();
        let (status, _) = get(&m.r, &format!("/r/{token}/state"), None).await;
        assert_eq!(status, 200);
        let ana_b = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let (status, _) = get(&m.r, &format!("{link}/state"), None).await;
        assert_eq!(status, 200, "the lens opens before");
        // Before: the doors a player has answer her (the test asks real
        // questions, not ones refused for their arguments).
        let mut open_before = Vec::new();
        for (cmd, args) in doors() {
            if m.ana.call(cmd, args).await.get("ok").is_some() {
                open_before.push(cmd);
            }
        }
        for cmd in [
            "read_note",
            "list_files",
            "collab_join",
            "table_dashboard",
            "campaign_status",
        ] {
            assert!(
                open_before.contains(&cmd),
                "{cmd} is not open before: {open_before:?}"
            );
        }
        let _ = m.ana.listen(300).await;

        let (status, said) = delete_own(&m.r, &m.admin, &m.id, "Campanha").await;
        assert_eq!(status, 200, "{said}");

        // The windows already open, the game master's and the players':
        // every door shut, nothing of the notes said.
        all_shut(&mut m.ana, "ana").await;
        all_shut(&mut m.bia, "bia").await;
        all_shut(&mut m.owner, "owner").await;
        // The lens's socket was let go or answers nothing; its page and a
        // new socket are gone.
        let asked = json!({ "id": 90, "cmd": "read_note", "args": { "path": "Aberta.md" } });
        let _ = lens_ws.send(Message::Text(asked.to_string().into())).await;
        let until = tokio::time::Instant::now() + std::time::Duration::from_millis(800);
        while let Ok(Some(Ok(frame))) = tokio::time::timeout_at(until, lens_ws.next()).await {
            if let Message::Text(t) = frame {
                clean("the lens's socket", &t, CANARIES);
                let v: Value = serde_json::from_str(&t).unwrap_or(Value::Null);
                assert!(!(v["id"] == 90 && v.get("ok").is_some()), "{v}");
            }
        }
        let (status, page) = get(&m.r, &format!("{link}/state"), None).await;
        clean("the lens's page", &page.to_string(), CANARIES);
        assert_eq!(status, 404, "{page}");
        assert_eq!(lens(&m.r, &link).await.err(), Some(404));
        let (status, _) = get(&m.r, &format!("{link}/f/Aberta.md"), None).await;
        assert_eq!(status, 404);
        // The read link's page and files.
        for path in [
            format!("/r/{token}/state"),
            format!("/r/{token}/f/Aberta.md"),
        ] {
            let (status, body) = get(&m.r, &path, None).await;
            clean(&path, &body.to_string(), CANARIES);
            assert_eq!(status, 404, "{path}: {body}");
        }
        // A window opened again, by a player and by the owner.
        for b in [&ana_b, &m.admin] {
            let mut ws = connect(&m.r, Some(&b.cookie), Some(&m.r.origin()), None)
                .await
                .unwrap();
            next(&mut ws).await;
            let o = call(&mut ws, 2, "open_server_folder", json!({ "id": m.id })).await;
            clean("an opening", &o.to_string(), CANARIES);
            assert!(o.get("err").is_some(), "{o}");
            for (n, (cmd, args)) in doors().into_iter().enumerate() {
                let a = call(&mut ws, 10 + n as u64, cmd, args).await;
                clean(cmd, &a.to_string(), CANARIES);
                assert!(a.get("err").is_some(), "{cmd} on a refused opening: {a}");
            }
        }
        // The files' route, the lists, the owner's routes.
        let (status, _) = get(&m.r, &format!("/f/{}/Aberta.md", m.id), Some(&ana_b)).await;
        assert_eq!(status, 404);
        for (b, who) in [(&ana_b, "ana"), (&m.admin, "owner")] {
            let (_, mine) = get(&m.r, "/api/folders", Some(b)).await;
            assert!(
                mine["folders"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .all(|f| f["id"] != m.id.as_str()),
                "{who}: {mine}"
            );
        }
        for route in ["members", "shares", "audit"] {
            let (status, body) = get(
                &m.r,
                &format!("/api/folders/{}/{route}", m.id),
                Some(&m.admin),
            )
            .await;
            assert_eq!(status, 404, "{route}: {body}");
        }

        // Restored, the doors open again as they were.
        let res = crate::tests_folder_bin::send(
            &m.r,
            reqwest::Method::POST,
            &format!("/api/folders/{}/restore", m.id),
            json!({}),
            &m.admin,
        )
        .await;
        assert_eq!(res.0, 200, "{}", res.1);
        let (mut ana, o) = Win::open(&m.r, &ana_b, &m.id).await;
        assert!(o.get("ok").is_some(), "{o}");
        let read = ana.call("read_note", json!({ "path": "Aberta.md" })).await;
        assert!(read.get("ok").is_some(), "{read}");
    });
}
