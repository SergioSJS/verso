// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Where everyone is and the game master's call (ADR 0121 item 13), against
//! a running server: only who runs the play reads the list and hears it
//! change, and calls; a call reaches only the named player, only when she
//! sees the board, and carries no name (a visibility leak is BLOCKING).

use base64::Engine;
use serde_json::{Value, json};

use crate::access::{Level, NodeSet};
use crate::tests::block_on;
use crate::tests_campaign::{Mesa, mesa};
use crate::tests_table_play::events;

const BOARD: &str = "Tabuleiro.canvas";

/// The table, with its board seen by Ana and not by Bia.
async fn staged() -> Mesa {
    let mut m = mesa().await;
    crate::tests_table_ambience::scenes_on(&mut m, BOARD, &["s"]).await;
    let set = NodeSet {
        whole: Level::None,
        rows: [(m.ana_id.clone(), Level::See)].into_iter().collect(),
    };
    m.r.server.db.access_put(&m.id, BOARD, set).unwrap();
    crate::campaign::forget(&m.r.server, &m.id);
    m
}

async fn mark(m: &mut Mesa, who: &str, on: bool) {
    let r = m
        .owner
        .call(
            "table_rights_set",
            json!({ "root": "", "accounts": [who], "right": "co_master", "on": on }),
        )
        .await;
    assert!(r.get("ok").is_some(), "{r}");
}

fn refused(r: &Value) -> bool {
    r["err"]["kind"] == "refused"
}

/// The last `table-where` among `heard`.
fn last_where(heard: &[Value]) -> Value {
    events(heard, "table-where")
        .last()
        .map(|e| e["payload"].clone())
        .unwrap_or(Value::Null)
}

fn summon(who: Option<&str>) -> Value {
    json!({ "board": BOARD, "scene": "s", "who": who, "rect": [10.0, 20.0, 300.0, 200.0] })
}

#[test]
fn a_player_neither_lists_nor_calls_and_a_co_game_master_does() {
    block_on(async {
        let mut m = staged().await;
        let (ana, bia) = (m.ana_id.clone(), m.bia_id.clone());
        let r = m.ana.call("table_where", json!({})).await;
        assert!(refused(&r), "{r}");
        let r = m.ana.call("table_summon", summon(Some(&bia))).await;
        assert!(refused(&r), "{r}");
        let r = m.owner.call("table_where", json!({})).await;
        assert_eq!(r["ok"]["people"], json!([]), "{r}");
        mark(&mut m, &bia, true).await;
        let _ = m.bia.hear(300).await;
        let r = m.bia.call("table_where", json!({})).await;
        assert!(r.get("ok").is_some(), "{r}");
        let r = m.bia.call("table_summon", summon(Some(&ana))).await;
        assert_eq!(r["ok"]["reached"], 1, "{r}");
        // A co-game-master is not called: she is not a player.
        let r = m.owner.call("table_summon", summon(Some(&bia))).await;
        assert!(refused(&r), "{r}");
        // Nor anyone who is not a player of the table.
        let r = m.owner.call("table_summon", summon(Some("ninguem"))).await;
        assert!(refused(&r), "{r}");
    });
}

#[test]
fn where_everyone_is_reaches_only_who_runs_the_play_and_goes_with_the_window() {
    block_on(async {
        let mut m = staged().await;
        let (ana, bia) = (m.ana_id.clone(), m.bia_id.clone());
        // A board she does not see is not there to her.
        let r = m
            .bia
            .call("table_here", json!({ "board": BOARD, "scene": "s" }))
            .await;
        assert!(refused(&r), "{r}");
        let r = m
            .ana
            .call("table_here", json!({ "board": "Nada.canvas" }))
            .await;
        assert!(refused(&r), "{r}");
        // A scene with no board, or a scene id that is not one.
        let r = m.ana.call("table_here", json!({ "scene": "s" })).await;
        assert!(refused(&r), "{r}");
        let r = m
            .ana
            .call("table_here", json!({ "board": BOARD, "scene": "a\nb" }))
            .await;
        assert!(refused(&r), "{r}");
        // At the table and said nothing: listed out of any scene.
        let r = m
            .bia
            .call("table_join", json!({ "color": null, "styles": null }))
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let heard = m.owner.hear(500).await;
        let w = last_where(&heard);
        assert_eq!(
            w["people"],
            json!([{ "by_id": bia, "name": "Bia", "board": null, "scene": null }]),
            "{w}"
        );
        // Ana plays the board's scene: the game master hears it, Bia not.
        let r = m
            .ana
            .call("table_here", json!({ "board": BOARD, "scene": "s" }))
            .await;
        assert_eq!(r["ok"], Value::Null, "{r}");
        let heard = m.owner.hear(500).await;
        let w = last_where(&heard);
        assert_eq!(
            w["people"],
            json!([
                { "by_id": ana, "name": "Ana", "board": BOARD, "scene": "s" },
                { "by_id": bia, "name": "Bia", "board": null, "scene": null },
            ]),
            "{w}"
        );
        assert!(events(&m.bia.hear(300).await, "table-where").is_empty());
        // The same place again is not told again.
        let r = m
            .ana
            .call("table_here", json!({ "board": BOARD, "scene": "s" }))
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        assert!(events(&m.owner.hear(300).await, "table-where").is_empty());
        // Bia marked a co-game-master: she hears it, and is not listed.
        mark(&mut m, &bia, true).await;
        let _ = m.bia.hear(300).await;
        let _ = m.owner.hear(300).await;
        let r = m.ana.call("table_here", json!({ "board": BOARD })).await;
        assert!(r.get("ok").is_some(), "{r}");
        let want = json!([{ "by_id": ana, "name": "Ana", "board": BOARD, "scene": null }]);
        for win in [&mut m.owner, &mut m.bia] {
            let w = last_where(&win.hear(500).await);
            assert_eq!(w["people"], want, "{w}");
        }
        assert!(events(&m.ana.hear(300).await, "table-where").is_empty());
        // Her window goes: so does her place.
        m.ana.ws.close(None).await.unwrap();
        let w = last_where(&m.owner.hear(1500).await);
        assert_eq!(w["people"], json!([]), "{w}");
        let r = m.owner.call("table_where", json!({})).await;
        assert_eq!(r["ok"]["people"], json!([]), "{r}");
    });
}

/// A window whose connection answers nothing (`rpc.rs`, a ping missed) is
/// not said to be there, and is again once heard; its place is kept.
#[test]
fn a_window_that_answers_nothing_is_not_listed_until_it_is_heard_again() {
    block_on(async {
        let mut m = staged().await;
        let server = m.r.server.clone();
        for win in [&mut m.ana, &mut m.bia] {
            let r = win
                .call("table_join", json!({ "color": null, "styles": null }))
                .await;
            assert!(r.get("ok").is_some(), "{r}");
        }
        let r = m
            .ana
            .call("table_here", json!({ "board": BOARD, "scene": "s" }))
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let _ = (m.owner.hear(500).await, m.bia.hear(300).await);
        let ana = verso_service::lock(&server.clients)
            .iter()
            .find(|(_, c)| c.account == m.ana_id)
            .map(|(id, _)| id.clone())
            .unwrap();
        let named = |v: &Value| -> Vec<String> {
            let list = v.as_array().cloned().unwrap_or_default();
            let mut all: Vec<String> = list
                .iter()
                .filter_map(|p| p["name"].as_str().map(str::to_owned))
                .collect();
            all.sort();
            all
        };
        crate::table::silent(&server, &ana, true);
        // Said once, however many pings go unanswered.
        crate::table::silent(&server, &ana, true);
        let heard = m.owner.hear(500).await;
        assert_eq!(named(&last_where(&heard)["people"]), ["Bia"]);
        let heard = m.bia.hear(300).await;
        let told = events(&heard, "table-roster");
        assert_eq!(told.len(), 1, "{told:?}");
        assert!(!named(&told[0]["payload"]["members"]).contains(&"Ana".to_owned()));
        crate::table::silent(&server, &ana, false);
        let w = last_where(&m.owner.hear(500).await);
        let back = w["people"].as_array().unwrap();
        let hers = back.iter().find(|p| p["name"] == "Ana").expect("Ana again");
        assert_eq!(hers["scene"], "s", "her place kept: {w}");
        let heard = m.bia.hear(300).await;
        let told = events(&heard, "table-roster");
        assert!(named(&told[0]["payload"]["members"]).contains(&"Ana".to_owned()));
    });
}

#[test]
fn a_call_reaches_only_the_named_player_who_sees_the_board_and_carries_no_name() {
    block_on(async {
        let mut m = staged().await;
        let (ana, bia) = (m.ana_id.clone(), m.bia_id.clone());
        let r = m.owner.call("table_summon", summon(Some(&ana))).await;
        assert_eq!(
            r["ok"],
            json!({ "reached": 1, "unseen": [], "scene_hidden": [] }),
            "{r}"
        );
        let heard = m.ana.hear(500).await;
        let calls = events(&heard, "table-summon");
        assert_eq!(calls.len(), 1, "{heard:?}");
        let p = &calls[0]["payload"];
        let n = p["n"].as_u64().unwrap();
        assert_eq!(
            *p,
            json!({ "table": "", "board": BOARD, "scene": "s", "rect": [10.0, 20.0, 300.0, 200.0], "n": n })
        );
        let text = calls[0].to_string();
        for name in ["Ana", "Bia", "Sérgio", "admin"] {
            assert!(!text.contains(name), "{name} in {text}");
        }
        assert!(events(&m.bia.hear(300).await, "table-summon").is_empty());
        // Bia does not see the board: not told, named back.
        let r = m.owner.call("table_summon", summon(Some(&bia))).await;
        assert_eq!(
            r["ok"],
            json!({ "reached": 0, "unseen": ["Bia"], "scene_hidden": [] }),
            "{r}"
        );
        assert!(events(&m.bia.hear(300).await, "table-summon").is_empty());
        // Everyone: Ana's window alone, Bia named back; the game master's
        // own window is not called.
        let r = m.owner.call("table_summon", summon(None)).await;
        assert_eq!(
            r["ok"],
            json!({ "reached": 1, "unseen": ["Bia"], "scene_hidden": [] }),
            "{r}"
        );
        let calls = m.ana.hear(500).await;
        let calls = events(&calls, "table-summon");
        assert_eq!(calls.len(), 1);
        assert!(calls[0]["payload"]["n"].as_u64().unwrap() > n);
        assert!(events(&m.bia.hear(300).await, "table-summon").is_empty());
        assert!(events(&m.owner.hear(300).await, "table-summon").is_empty());
        // A rectangle that is not one, a board not of the table, a scene
        // that is not one: refused.
        for args in [
            json!({ "board": BOARD, "scene": "s", "who": ana, "rect": [0.0, 0.0, 0.0, 10.0] }),
            json!({ "board": BOARD, "scene": "s", "who": ana, "rect": [0.0, 0.0, 10.0] }),
            json!({ "board": "../x.canvas", "scene": "s", "who": ana, "rect": null }),
            json!({ "board": BOARD, "scene": "", "who": ana, "rect": null }),
        ] {
            let r = m.owner.call("table_summon", args.clone()).await;
            assert!(refused(&r), "{args}: {r}");
        }
        // A board nobody sees (none there): nobody is told.
        let r = m
            .owner
            .call(
                "table_summon",
                json!({ "board": "Nada.canvas", "scene": "s", "who": ana, "rect": null }),
            )
            .await;
        assert_eq!(r["ok"]["reached"], 0, "{r}");
        assert!(events(&m.ana.hear(300).await, "table-summon").is_empty());
    });
}

/// The board's scene `zqcripta`, kept secret (decided 2026-12-06).
async fn secret_scene(m: &mut Mesa) {
    let read = m.owner.call("read_text", json!({ "path": BOARD })).await;
    let mut v: Value = serde_json::from_str(read["ok"]["text"].as_str().unwrap()).unwrap();
    v["nodes"].as_array_mut().unwrap().push(json!({
        "id": "zqcripta", "type": "group", "label": "zqnome", "x": 7000, "y": 2000,
        "width": 400, "height": 400,
        "verso": { "secret": true, "scene": { "version": 1 } } }));
    let w = m
        .owner
        .call(
            "write_text",
            json!({ "path": BOARD, "text": v.to_string(), "revision": read["ok"]["revision"] }),
        )
        .await;
    assert!(w.get("ok").is_some(), "{w}");
}

/// A call to a scene a player is not served — secret, or not a scene of
/// the board — is refused for her (decided 2026-12-06): she is told
/// nothing, neither the scene's id nor the place, and the game master is
/// answered her name, to release the scene to her first.
#[test]
fn a_call_to_a_scene_she_is_not_served_tells_her_nothing() {
    block_on(async {
        let mut m = staged().await;
        secret_scene(&mut m).await;
        let ana = m.ana_id.clone();
        let _ = m.ana.hear(300).await;
        for who in [Some(ana.as_str()), None] {
            let r = m
                .owner
                .call(
                    "table_summon",
                    json!({ "board": BOARD, "scene": "zqcripta", "who": who,
                            "rect": [7123.0, 2077.0, 333.0, 211.0] }),
                )
                .await;
            assert_eq!(r["ok"]["reached"], 0, "{r}");
            assert_eq!(r["ok"]["scene_hidden"], json!(["Ana"]), "{r}");
            let heard = m.ana.hear(500).await;
            let text = serde_json::to_string(&heard).unwrap();
            for leak in ["zqcripta", "zqnome", "7123", "2077"] {
                assert!(!text.contains(leak), "{leak} reached her: {text}");
            }
        }
        // A scene she is served is still called.
        let r = m.owner.call("table_summon", summon(Some(&ana))).await;
        assert_eq!(r["ok"]["reached"], 1, "{r}");
        assert_eq!(r["ok"]["scene_hidden"], json!([]), "{r}");
    });
}

/// Where the table plays, as `who`'s dashboard says it.
async fn now_of(who: &mut crate::tests_campaign::Win) -> Value {
    let r = who.call("table_dashboard", json!({})).await;
    assert!(r.get("ok").is_some(), "{r}");
    r["ok"]["now"].clone()
}

/// A window with no tab lands where the table is playing (the VTT review of
/// 2026-12-22): the last board its play was run on that she sees — never one
/// hidden from her, nor the id of a scene she is not served.
#[test]
fn where_the_table_plays_is_told_only_as_the_asker_sees_it() {
    block_on(async {
        let mut m = staged().await;
        secret_scene(&mut m).await;
        // Nobody ran the play yet; a player's own place is not the table's.
        let r = m
            .ana
            .call("table_here", json!({ "board": BOARD, "scene": "s" }))
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        assert_eq!(now_of(&mut m.ana).await, Value::Null);
        // The game master on the board's scene: Ana is told both, Bia, from
        // whom the board is hidden, nothing.
        let on = |scene: &str| json!({ "board": BOARD, "scene": scene });
        let r = m.owner.call("table_here", on("s")).await;
        assert!(r.get("ok").is_some(), "{r}");
        assert_eq!(now_of(&mut m.ana).await, on("s"));
        assert_eq!(now_of(&mut m.bia).await, Value::Null);
        // On a secret scene of it: the board alone, not a word of the scene.
        let r = m.owner.call("table_here", on("zqcripta")).await;
        assert!(r.get("ok").is_some(), "{r}");
        let r = m.ana.call("table_dashboard", json!({})).await;
        assert_eq!(
            r["ok"]["now"],
            json!({ "board": BOARD, "scene": null }),
            "{r}"
        );
        assert!(!r.to_string().contains("zqcripta"), "{r}");
        // On a board hidden from everyone: she lands on the one before it,
        // and nothing says there is another.
        let read = m.owner.call("read_text", json!({ "path": BOARD })).await;
        let r = m
            .owner
            .call(
                "create_file",
                json!({ "path": "Zqplano.canvas", "base64": base64::engine::general_purpose::STANDARD.encode(read["ok"]["text"].as_str().unwrap()) }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let r = m
            .owner
            .call(
                "table_here",
                json!({ "board": "Zqplano.canvas", "scene": "s" }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        assert_eq!(now_of(&mut m.owner).await["board"], "Zqplano.canvas");
        let r = m.ana.call("table_dashboard", json!({})).await;
        assert_eq!(r["ok"]["now"]["board"], BOARD, "{r}");
        assert!(!r.to_string().contains("Zqplano"), "{r}");
        // The board closed: the table still plays where it was.
        let r = m.owner.call("table_here", json!({})).await;
        assert!(r.get("ok").is_some(), "{r}");
        assert_eq!(now_of(&mut m.ana).await["board"], BOARD);
        // Hidden from her now: she is told nothing.
        let hidden = NodeSet {
            whole: Level::None,
            rows: [].into_iter().collect(),
        };
        m.r.server.db.access_put(&m.id, BOARD, hidden).unwrap();
        crate::campaign::forget(&m.r.server, &m.id);
        assert_eq!(now_of(&mut m.ana).await, Value::Null);
    });
}
