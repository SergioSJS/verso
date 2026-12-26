// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Playing at a table (ADR 0110 phase 2, roadmap V.43), against a running
//! server: the dashboard, the sessions and their recap, the line about the
//! next one, *Show to the table*, the *new* notices, *See as player* and a
//! secret pin revealed to chosen players. What a player must never learn by
//! any of them is `tests_table_play_leaks.rs`.

use base64::Engine;
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;

use crate::tests::{Running, Socket, block_on, call, next};
use crate::tests_campaign::{Mesa, mesa};

/// The events named `name` among `heard`.
pub(crate) fn events<'a>(heard: &'a [Value], name: &str) -> Vec<&'a Value> {
    heard.iter().filter(|m| m["event"] == name).collect()
}

/// A lens's page socket, its hello read.
pub(crate) async fn lens(r: &Running, link: &str) -> Result<Socket, u16> {
    let mut req = format!("ws://localhost:{}{link}/ws", r.addr.port())
        .into_client_request()
        .unwrap();
    req.headers_mut()
        .insert("origin", r.origin().parse().unwrap());
    match tokio_tungstenite::connect_async(req).await {
        Ok((mut ws, _)) => {
            let hello = next(&mut ws).await;
            assert_eq!(hello["hello"]["lens"], true, "{hello}");
            Ok(ws)
        }
        Err(tokio_tungstenite::tungstenite::Error::Http(res)) => Err(res.status().as_u16()),
        Err(e) => panic!("{e}"),
    }
}

/// A board with a secret pin `zqpin` on Barão Zq and an open one.
pub(crate) const PINS: &str = r##"{"nodes":[{"id":"mapa","type":"file","file":"Anexos/aberto.png","x":0,"y":0,"width":400,"height":300,"verso":{"map":true}},{"id":"zqpin","type":"file","file":"Barão Zq.md","x":120,"y":80,"width":32,"height":32,"color":"#cc3333","verso":{"pin":true,"secret":true,"key":"7"}},{"id":"aberto","type":"file","file":"Aberta.md","x":10,"y":10,"width":32,"height":32,"verso":{"pin":true}}],"edges":[]}"##;

/// The board above made and released to the whole table.
pub(crate) async fn with_pins(m: &mut Mesa) {
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": "Mapa.canvas", "base64": base64::engine::general_purpose::STANDARD.encode(PINS) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let _ = m.owner.call("reindex", json!({})).await;
    let r = m
        .owner
        .call(
            "campaign_release",
            json!({ "paths": ["Mapa.canvas"], "released": true }),
        )
        .await;
    assert!(r.get("ok").is_some(), "{r}");
}

#[test]
fn the_dashboard_is_cut_for_each_player() {
    block_on(async {
        let mut m = mesa().await;
        // Livre is Ana's sheet; Aberta the group's.
        let r = m
            .owner
            .call(
                "campaign_grant",
                json!({ "path": "Livre.md", "grant": { "kind": "player", "account": m.ana_id } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let r = m
            .owner
            .call(
                "campaign_grant",
                json!({ "path": "Aberta.md", "grant": { "kind": "group" } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let gm = m.owner.call("table_dashboard", json!({})).await;
        assert_eq!(gm["ok"]["viewer"], "owner", "{gm}");
        assert_eq!(gm["ok"]["open"], true);
        assert_eq!(gm["ok"]["group"], json!(["Aberta.md"]), "{gm}");
        assert_eq!(gm["ok"]["sheets"][0]["path"], "Livre.md", "{gm}");
        assert_eq!(gm["ok"]["sheets"][0]["name"], "Ana");
        let ana = m.ana.ask("table_dashboard", json!({})).await;
        assert_eq!(ana["ok"]["viewer"], "player", "{ana}");
        assert_eq!(ana["ok"]["sheets"][0]["path"], "Livre.md", "{ana}");
        // Livre is released to the whole table: Bia sees Ana's sheet too.
        let bia = m.bia.ask("table_dashboard", json!({})).await;
        assert_eq!(bia["ok"]["sheets"][0]["path"], "Livre.md", "{bia}");
        assert_eq!(bia["ok"]["group"], json!(["Aberta.md"]), "{bia}");
        // A sheet only Ana sees (Barão, granted to her alone) is no line of
        // Bia's.
        let r = m
            .owner
            .call(
                "campaign_grant",
                json!({ "path": "Barão Zq.md", "grant": { "kind": "player", "account": m.ana_id } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let ana = m.ana.call("table_dashboard", json!({})).await;
        assert_eq!(ana["ok"]["sheets"].as_array().unwrap().len(), 2, "{ana}");
        let bia = m.bia.ask("table_dashboard", json!({})).await;
        assert_eq!(bia["ok"]["sheets"].as_array().unwrap().len(), 1, "{bia}");
        let r = m
            .owner
            .call(
                "campaign_grant",
                json!({ "path": "Barão Zq.md", "grant": { "kind": "none" } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let r = m
            .owner
            .call(
                "campaign_release",
                json!({ "paths": ["Barão Zq.md"], "released": false }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        // What Ana was told of Barão while it was hers is behind her.
        let _ = m.ana.hear(800).await;
        let _ = m.bia.hear(300).await;
        // A release to Bia alone is her news, never Ana's.
        let r = m
            .owner
            .call(
                "campaign_audience",
                json!({ "paths": ["Barão Zq.md"], "audience": { "kind": "players", "accounts": [m.bia_id] } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let bia = m.bia.call("table_dashboard", json!({})).await;
        let news: Vec<&str> = bia["ok"]["news"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|n| n["path"].as_str())
            .collect();
        assert_eq!(news.first(), Some(&"Barão Zq.md"), "{bia}");
        let ana = m.ana.ask("table_dashboard", json!({})).await;
        assert!(!ana.to_string().contains("Barão"), "{ana}");
    });
}

#[test]
fn a_session_opens_marks_the_log_and_closes_with_its_recap() {
    block_on(async {
        let mut m = mesa().await;
        let made = m
            .owner
            .call(
                "create_note",
                json!({ "name": "Sessões/Sessão 1 — 2026-11-15", "text": "# Sessão 1\n" }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let _ = m.owner.call("reindex", json!({})).await;
        // Only the game master opens one.
        let refused = m
            .ana
            .ask(
                "table_session_open",
                json!({ "path": "Sessões/Sessão 1 — 2026-11-15.md" }),
            )
            .await;
        assert!(refused.get("err").is_some(), "{refused}");
        let joined = m.ana.call("table_join", json!({})).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        let opened = m
            .owner
            .call(
                "table_session_open",
                json!({ "path": "Sessões/Sessão 1 — 2026-11-15.md" }),
            )
            .await;
        assert_eq!(opened["ok"]["n"], 1, "{opened}");
        assert!(opened["ok"]["closed"].is_null());
        // Twice is refused while it is open.
        let again = m
            .owner
            .call(
                "table_session_open",
                json!({ "path": "Sessões/Sessão 1 — 2026-11-15.md" }),
            )
            .await;
        assert!(again.get("err").is_some(), "{again}");
        let heard = m.ana.hear(800).await;
        let marks: Vec<&Value> = events(&heard, "table-entry")
            .into_iter()
            .filter(|e| e["payload"]["kind"] == "session")
            .collect();
        assert_eq!(marks.len(), 1, "{heard:?}");
        assert_eq!(marks[0]["payload"]["text"], "1");
        assert_eq!(events(&heard, "table-play").len(), 1, "{heard:?}");
        let said = m
            .ana
            .call("table_say", json!({ "text": "a porta range" }))
            .await;
        assert!(said.get("ok").is_some(), "{said}");
        // A player's dashboard says a session is open, but not the hidden
        // note's name.
        let ana = m.ana.call("table_dashboard", json!({})).await;
        assert_eq!(ana["ok"]["in_session"], true, "{ana}");
        assert_eq!(ana["ok"]["last"]["n"], 1);
        assert!(ana["ok"]["last"]["path"].is_null(), "{ana}");
        let recap = m.owner.call("table_session_close", json!({})).await;
        assert_eq!(recap["ok"]["session"]["n"], 1, "{recap}");
        assert!(recap["ok"]["session"]["closed"].is_string());
        let texts: Vec<&str> = recap["ok"]["entries"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|e| e["text"].as_str())
            .collect();
        assert_eq!(texts, vec!["a porta range"], "{recap}");
        let gm = m.owner.call("table_dashboard", json!({})).await;
        assert_eq!(gm["ok"]["in_session"], false);
        assert_eq!(gm["ok"]["last"]["path"], "Sessões/Sessão 1 — 2026-11-15.md");
        // The next one is number 2; a path outside the table, or no note,
        // is refused.
        let bad = m
            .owner
            .call("table_session_open", json!({ "path": "../fora.md" }))
            .await;
        assert!(bad.get("err").is_some(), "{bad}");
        let missing = m
            .owner
            .call("table_session_open", json!({ "path": "Sessões/Nada.md" }))
            .await;
        assert!(missing.get("err").is_some(), "{missing}");
    });
}

#[test]
fn the_line_about_the_next_session_is_the_masters_and_read_by_all() {
    block_on(async {
        let mut m = mesa().await;
        let refused = m
            .ana
            .ask("table_next_set", json!({ "text": "eu decido" }))
            .await;
        assert!(refused.get("err").is_some(), "{refused}");
        let long = format!("próxima: sábado\n{}", "x".repeat(400));
        let set = m
            .owner
            .call("table_next_set", json!({ "text": long }))
            .await;
        let next = set["ok"]["next"].as_str().unwrap();
        assert!(next.starts_with("próxima: sábado x"), "{set}");
        assert_eq!(next.chars().count(), crate::table_play::NEXT_MOST);
        let ana = m.ana.call("table_dashboard", json!({})).await;
        assert_eq!(ana["ok"]["next"], next);
        let cleared = m
            .owner
            .call("table_next_set", json!({ "text": "  " }))
            .await;
        assert_eq!(cleared["ok"]["next"], "", "{cleared}");
    });
}

#[test]
fn showing_reaches_only_those_who_see_the_file() {
    block_on(async {
        let mut m = mesa().await;
        let r = m
            .owner
            .call(
                "campaign_audience",
                json!({ "paths": ["Barão Zq.md"], "audience": { "kind": "players", "accounts": [m.ana_id] } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let _ = m.ana.hear(500).await;
        let _ = m.bia.hear(500).await;
        let shown = m
            .owner
            .call("table_show", json!({ "path": "Barão Zq.md" }))
            .await;
        assert_eq!(shown["ok"]["people"], 1, "{shown}");
        let ana = m.ana.hear(800).await;
        let cards = events(&ana, "table-shown");
        assert_eq!(cards.len(), 1, "{ana:?}");
        assert_eq!(cards[0]["payload"]["path"], "Barão Zq.md");
        assert_eq!(cards[0]["payload"]["by"], "Admin", "{ana:?}");
        let bia = m.bia.listen(800).await;
        assert!(events(&bia, "table-shown").is_empty(), "{bia:?}");
        // A note no player sees is shown to no one.
        let none = m
            .owner
            .call("table_show", json!({ "path": "Mapa Zq.md" }))
            .await;
        assert_eq!(none["ok"]["people"], 0, "{none}");
        // Only the game master shows; a path outside the table is refused.
        let refused = m
            .ana
            .ask("table_show", json!({ "path": "Aberta.md" }))
            .await;
        assert!(refused.get("err").is_some(), "{refused}");
        let bad = m
            .owner
            .call("table_show", json!({ "path": "../x.md" }))
            .await;
        assert!(bad.get("err").is_some(), "{bad}");
    });
}

#[test]
fn many_notes_released_at_once_are_one_notice() {
    block_on(async {
        let mut m = mesa().await;
        let _ = m.ana.hear(300).await;
        let r = m
            .owner
            .call("campaign_release_all", json!({ "root": "" }))
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let heard = m.ana.hear(1000).await;
        let news = events(&heard, "table-news");
        assert_eq!(news.len(), 1, "{heard:?}");
        let paths: Vec<&str> = news[0]["payload"]["paths"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(Value::as_str)
            .collect();
        // Aberta and Livre were hers already: only what she gained.
        assert!(paths.contains(&"Barão Zq.md"), "{paths:?}");
        assert!(!paths.contains(&"Aberta.md"), "{paths:?}");
        assert!(paths.len() >= 3, "{paths:?}");
        // One note is one notice too, and a release that gives her
        // nothing tells her nothing.
        let r = m
            .owner
            .call(
                "campaign_release",
                json!({ "paths": ["Aberta.md"], "released": true }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let heard = m.ana.hear(600).await;
        assert!(events(&heard, "table-news").is_empty(), "{heard:?}");
    });
}

#[test]
fn a_lens_sees_as_the_player_and_writes_nothing() {
    block_on(async {
        let mut m = mesa().await;
        let r = m
            .owner
            .call(
                "campaign_audience",
                json!({ "paths": ["Barão Zq.md"], "audience": { "kind": "players", "accounts": [m.bia_id] } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        // Only the game master makes one, for a player of the table.
        let refused = m
            .ana
            .ask("table_lens", json!({ "account": m.bia_id }))
            .await;
        assert!(refused.get("err").is_some(), "{refused}");
        let stranger = m
            .owner
            .call("table_lens", json!({ "account": "nobody" }))
            .await;
        assert!(stranger.get("err").is_some(), "{stranger}");
        let made = m
            .owner
            .call("table_lens", json!({ "account": m.ana_id }))
            .await;
        let link = made["ok"]["link"].as_str().unwrap().to_owned();
        assert!(link.starts_with("/v/"), "{made}");
        assert_eq!(made["ok"]["name"], "Ana");
        let mut ws = lens(&m.r, &link).await.unwrap();
        let opened = call(&mut ws, 1, "open_server_folder", json!({ "id": "x" })).await;
        assert!(opened.get("ok").is_some(), "{opened}");
        let listed = call(&mut ws, 2, "list_notes", json!({})).await;
        let text = listed.to_string();
        assert!(text.contains("Aberta"), "{listed}");
        assert!(!text.contains("Barão"), "Ana does not see Barão: {listed}");
        let read = call(&mut ws, 3, "read_note", json!({ "path": "Aberta.md" })).await;
        assert!(
            read["ok"]["text"].as_str().unwrap().contains("Barão Zq 🔒"),
            "{read}"
        );
        let dash = call(&mut ws, 4, "table_dashboard", json!({})).await;
        assert_eq!(dash["ok"]["viewer"], "player", "{dash}");
        // View only: nothing writes, rolls or joins.
        for (i, (cmd, args)) in [
            (
                "write_note",
                json!({ "path": "Aberta.md", "text": "x", "revision": "" }),
            ),
            ("create_note", json!({ "name": "Nova", "text": "x" })),
            ("table_join", json!({})),
            ("table_say", json!({ "text": "oi" })),
            ("collab_join", json!({ "path": "Aberta.md" })),
            ("campaign_release_all", json!({ "root": "" })),
        ]
        .into_iter()
        .enumerate()
        {
            let r = call(&mut ws, 10 + i as u64, cmd, args).await;
            assert!(r.get("err").is_some(), "{cmd}: {r}");
        }
        let file = reqwest::get(m.r.url(&format!("{link}/f/Anexos/aberto.png")))
            .await
            .unwrap();
        assert_eq!(file.status().as_u16(), 200);
        let hidden = reqwest::get(m.r.url(&format!("{link}/f/Barão Zq.md")))
            .await
            .unwrap();
        assert_eq!(hidden.status().as_u16(), 404);
        // Bia's lens sees Barão.
        let made = m
            .owner
            .call("table_lens", json!({ "account": m.bia_id }))
            .await;
        let mut ws = lens(&m.r, made["ok"]["link"].as_str().unwrap())
            .await
            .unwrap();
        let _ = call(&mut ws, 1, "open_server_folder", json!({ "id": "x" })).await;
        let listed = call(&mut ws, 2, "list_notes", json!({})).await;
        assert!(listed.to_string().contains("Barão"), "{listed}");
        // A lens that does not open is the same 404.
        assert_eq!(lens(&m.r, "/v/nada").await.err(), Some(404));
        let (status, _) = crate::tests::get(&m.r, "/v/nada/state", None).await;
        assert_eq!(status, 404);
    });
}

#[test]
fn a_lens_ends_when_its_player_leaves_the_table() {
    block_on(async {
        let mut m = mesa().await;
        let made = m
            .owner
            .call("table_lens", json!({ "account": m.ana_id }))
            .await;
        let link = made["ok"]["link"].as_str().unwrap().to_owned();
        let mut ws = lens(&m.r, &link).await.unwrap();
        let _ = call(&mut ws, 1, "open_server_folder", json!({ "id": "x" })).await;
        m.r.server.db.revoke(&m.id, &m.ana_id).unwrap();
        let after = call(&mut ws, 2, "list_notes", json!({})).await;
        assert!(after.get("err").is_some(), "{after}");
        assert!(lens(&m.r, &link).await.is_err());
    });
}

#[test]
fn a_secret_pin_is_revealed_to_chosen_players_only() {
    block_on(async {
        let mut m = mesa().await;
        with_pins(&mut m).await;
        // Barão is Bia's, so her pin opens it; Ana's pin would not.
        let r = m
            .owner
            .call(
                "campaign_audience",
                json!({ "paths": ["Barão Zq.md"], "audience": { "kind": "players", "accounts": [m.bia_id] } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let refused = m
            .ana
            .ask(
                "table_pin_reveal",
                json!({ "path": "Mapa.canvas", "pin": "zqpin", "accounts": [m.ana_id] }),
            )
            .await;
        assert!(refused.get("err").is_some(), "{refused}");
        let open_pin = m
            .owner
            .call(
                "table_pin_reveal",
                json!({ "path": "Mapa.canvas", "pin": "aberto", "accounts": [m.bia_id] }),
            )
            .await;
        assert!(
            open_pin.get("err").is_some(),
            "not a secret pin: {open_pin}"
        );
        let _ = m.bia.hear(300).await;
        let done = m
            .owner
            .call(
                "table_pin_reveal",
                json!({ "path": "Mapa.canvas", "pin": "zqpin", "accounts": [m.bia_id] }),
            )
            .await;
        assert_eq!(
            done["ok"]["audiences"],
            json!([{ "pin": "zqpin", "accounts": [m.bia_id] }]),
            "{done}"
        );
        let heard = m.bia.hear(800).await;
        assert_eq!(events(&heard, "table-pins").len(), 1, "{heard:?}");
        let bia = m
            .bia
            .call("table_pins", json!({ "path": "Mapa.canvas" }))
            .await;
        let pin = &bia["ok"]["pins"][0];
        assert_eq!(pin["id"], "zqpin", "{bia}");
        assert_eq!(pin["file"], "Barão Zq.md");
        assert_eq!(pin["key"], "7");
        assert_eq!(pin["x"], 120.0);
        let ana = m
            .ana
            .ask("table_pins", json!({ "path": "Mapa.canvas" }))
            .await;
        assert_eq!(ana["ok"]["pins"], json!([]), "{ana}");
        // The file itself still keeps the pin secret from both.
        let board = m
            .bia
            .call("read_text", json!({ "path": "Mapa.canvas" }))
            .await;
        assert!(!board.to_string().contains("zqpin"), "{board}");
        // None takes it back.
        let back = m
            .owner
            .call(
                "table_pin_reveal",
                json!({ "path": "Mapa.canvas", "pin": "zqpin", "accounts": [] }),
            )
            .await;
        assert_eq!(back["ok"]["audiences"], json!([]), "{back}");
        let bia = m
            .bia
            .call("table_pins", json!({ "path": "Mapa.canvas" }))
            .await;
        assert_eq!(bia["ok"]["pins"], json!([]), "{bia}");
    });
}
