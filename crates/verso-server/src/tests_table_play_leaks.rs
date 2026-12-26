// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a player must never learn by playing at a table (ADR 0110 phase 2;
//! a visibility leak is BLOCKING): a canary per way in, in the style of
//! `tests_board_leaks.rs`. A hidden note, a note released to another
//! player and a secret pin revealed to another player reach no player
//! through *Show to the table*, a *new* notice or its count, a dashboard
//! line, the table's log, the pins' answer or event — and a lens sees no
//! more than its player does, over every command of the contract.

use std::sync::atomic::{AtomicU64, Ordering};

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::Message;

use crate::tests::{Socket, block_on, call};
use crate::tests_board_players::clean;
use crate::tests_campaign::{Mesa, Win, mesa};
use crate::tests_secret::{every_command, reaching};
use crate::tests_table_play::{events, lens, with_pins};

/// The canaries of these tests, beside `tests_campaign`'s (the hidden
/// notes' paths and words).
const CANARIES: &[&str] = &[
    "Barão Zq.md",
    "Cripta Zq.md",
    "Mundo Zq",
    "zqbody",
    "zqcripta",
    "zqsessao",
    "zqpin",
];

static IDS: AtomicU64 = AtomicU64::new(70_000);

/// What `win` hears for `ms`, each frame checked against `canaries`.
async fn hear(win: &mut Win, ms: u64, canaries: &[&str]) -> Vec<Value> {
    let mut out = Vec::new();
    let until = tokio::time::Instant::now() + std::time::Duration::from_millis(ms);
    while let Ok(Some(Ok(m))) = tokio::time::timeout_at(until, win.ws.next()).await {
        if let Message::Text(t) = m {
            clean("an event", &t, canaries);
            out.push(serde_json::from_str(&t).unwrap_or(Value::Null));
        }
    }
    out
}

/// `cmd` asked over `ws`, every frame until its answer checked.
async fn ask(ws: &mut Socket, cmd: &str, args: Value, canaries: &[&str]) -> Value {
    let id = IDS.fetch_add(1, Ordering::SeqCst);
    ws.send(Message::Text(
        json!({ "id": id, "cmd": cmd, "args": args })
            .to_string()
            .into(),
    ))
    .await
    .unwrap();
    loop {
        let m = tokio::time::timeout(std::time::Duration::from_secs(30), ws.next())
            .await
            .expect("an answer in time")
            .unwrap()
            .unwrap();
        let text = match m {
            Message::Text(t) => t.to_string(),
            Message::Binary(b) => String::from_utf8_lossy(&b).into_owned(),
            _ => continue,
        };
        clean(cmd, &text, canaries);
        let v: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
        if v.get("id").and_then(Value::as_u64) == Some(id) {
            return v;
        }
    }
}

/// A table where Bia was given what Ana must not learn of: Barão Zq
/// released to her alone, a secret pin revealed to her alone, a session
/// note no player sees, and the Cripta's folder released to her.
async fn staged() -> Mesa {
    let mut m = mesa().await;
    with_pins(&mut m).await;
    let made = m
        .owner
        .call(
            "create_note",
            json!({ "name": "Sessões/Sessão 1 zqsessao", "text": "zqsessao\n" }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let _ = m.owner.call("reindex", json!({})).await;
    let _ = hear(&mut m.ana, 400, &[]).await;
    for (paths, who) in [
        (json!(["Barão Zq.md"]), &m.bia_id),
        (json!(["Mundo Zq"]), &m.bia_id),
    ] {
        let r = m
            .owner
            .call(
                "campaign_audience",
                json!({ "paths": paths, "audience": { "kind": "players", "accounts": [who] } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
    }
    let r = m
        .owner
        .call(
            "campaign_grant",
            json!({ "path": "Barão Zq.md", "grant": { "kind": "player", "account": m.bia_id } }),
        )
        .await;
    assert!(r.get("ok").is_some(), "{r}");
    let r = m
        .owner
        .call(
            "table_pin_reveal",
            json!({ "path": "Mapa.canvas", "pin": "zqpin", "accounts": [m.bia_id] }),
        )
        .await;
    assert!(r.get("ok").is_some(), "{r}");
    m
}

#[test]
fn no_player_learns_of_what_is_not_theirs_by_playing() {
    block_on(async {
        let mut m = staged().await;
        // What Ana heard while Bia was given all of it: nothing of it, and
        // not even a notice to count.
        let heard = hear(&mut m.ana, 800, CANARIES).await;
        assert!(events(&heard, "table-news").is_empty(), "{heard:?}");
        assert!(events(&heard, "table-pins").is_empty(), "{heard:?}");
        // A session opened over a hidden note: the log's mark names no note.
        let joined = m.ana.ask("table_join", json!({})).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        let opened = m
            .owner
            .call(
                "table_session_open",
                json!({ "path": "Sessões/Sessão 1 zqsessao.md" }),
            )
            .await;
        assert_eq!(opened["ok"]["n"], 1, "{opened}");
        let heard = hear(&mut m.ana, 800, CANARIES).await;
        assert!(!events(&heard, "table-entry").is_empty(), "{heard:?}");
        // Shown: what Ana does not see is shown to her by no event.
        for path in [
            "Barão Zq.md",
            "Mundo Zq/Cripta Zq.md",
            "Sessões/Sessão 1 zqsessao.md",
        ] {
            let shown = m.owner.call("table_show", json!({ "path": path })).await;
            assert!(shown.get("ok").is_some(), "{shown}");
        }
        let heard = hear(&mut m.ana, 800, CANARIES).await;
        assert!(events(&heard, "table-shown").is_empty(), "{heard:?}");
        // Her own answers: the dashboard, the pins, the recap's absence.
        let ws = &mut m.ana.ws;
        for (cmd, args) in [
            ("table_dashboard", json!({})),
            ("table_pins", json!({ "path": "Mapa.canvas" })),
            ("table_session_close", json!({})),
            ("table_show", json!({ "path": "Barão Zq.md" })),
            (
                "table_pin_reveal",
                json!({ "path": "Mapa.canvas", "pin": "zqpin", "accounts": [] }),
            ),
            ("table_lens", json!({ "account": m.bia_id })),
            ("read_text", json!({ "path": "Mapa.canvas" })),
            ("campaign_status", json!({})),
        ] {
            let answer = ask(ws, cmd, args, CANARIES).await;
            assert!(!answer.is_null(), "{cmd}");
        }
        let dash = ask(ws, "table_dashboard", json!({}), CANARIES).await;
        assert!(dash["ok"]["last"]["path"].is_null(), "{dash}");
        assert_eq!(dash["ok"]["sheets"], json!([]), "{dash}");
        // The game master's recap is his: Ana's close was refused above,
        // and his still holds the session.
        let recap = m.owner.call("table_session_close", json!({})).await;
        assert!(recap.get("ok").is_some(), "{recap}");
    });
}

#[test]
fn a_lens_sees_no_more_than_its_player_over_every_command() {
    block_on(async {
        let mut m = staged().await;
        let made = m
            .owner
            .call("table_lens", json!({ "account": m.ana_id }))
            .await;
        let link = made["ok"]["link"].as_str().unwrap().to_owned();
        let mut ws = lens(&m.r, &link).await.unwrap();
        let opened = call(&mut ws, 1, "open_server_folder", json!({ "id": "x" })).await;
        assert!(opened.get("ok").is_some(), "{opened}");
        let mut args = reaching(&m.id);
        for path in ["Barão Zq.md", "Mapa.canvas", "Mundo Zq/Cripta Zq.md"] {
            for key in ["path", "source", "from"] {
                args[key] = json!(path);
            }
            args["json"] = json!("{\"nodes\":[],\"edges\":[]}");
            for cmd in every_command() {
                ask(&mut ws, &cmd, args.clone(), CANARIES).await;
            }
        }
        // And the files it fetches.
        for path in [
            "Barão Zq.md",
            "Mundo Zq/Cripta Zq.md",
            "Anexos/zqfechado.png",
        ] {
            let res = reqwest::get(m.r.url(&format!("{link}/f/{path}")))
                .await
                .unwrap();
            assert_eq!(res.status().as_u16(), 404, "{path}");
        }
    });
}
