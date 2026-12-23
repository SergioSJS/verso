// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The co-game-master (ADR 0121 item 22, step T9c), against a running
//! server: a player the game master marks at a table is served what the
//! game master is served there and runs its play; nobody else is served
//! anything more (a visibility leak is BLOCKING), and what is the game
//! master's alone stays so. The mark is a row of the table's rights
//! (`Right::CoMaster`) and is asked through the one `may()`.

use serde_json::{Value, json};

use crate::access::Level;
use crate::collab_board;
use crate::tests::block_on;
use crate::tests_board_players::{
    LEAKS, PATH, access, awareness, exchange, hear, join, master_seeds, send,
};
use crate::tests_campaign::{Mesa, mesa, strings};
use crate::tests_table_doors::{CANARIES, DOORS, edit as door_edit, set as door_set};
use crate::tests_table_play::events;

/// A secret block only the game master (and whoever edits the note) reads.
const SECRET_NOTE: &str = "público\n> [!secret] zqsegredo\n> do mestre\n";

/// The game master marks (or unmarks) `who` a co-game-master of the table.
pub(crate) async fn mark(m: &mut Mesa, who: &str, on: bool) -> Value {
    let r = m
        .owner
        .call(
            "table_rights_set",
            json!({ "root": "", "accounts": [who], "right": "co_master", "on": on }),
        )
        .await;
    assert!(r.get("ok").is_some(), "{r}");
    r
}

fn refused_as_not_the_owner(r: &Value) -> bool {
    r["err"]["kind"] == "refused" && r["err"]["message"] == "only the folder's owner runs its table"
}

#[test]
fn only_the_game_master_marks_and_a_co_game_master_manages_nothing() {
    block_on(async {
        let mut m = mesa().await;
        let (ana, bia) = (m.ana_id.clone(), m.bia_id.clone());
        let marks =
            |who: &str| json!({ "root": "", "accounts": [who], "right": "co_master", "on": true });
        // A player marks no one.
        let r = m.ana.call("table_rights_set", marks(&bia)).await;
        assert!(refused_as_not_the_owner(&r), "{r}");
        // The game master marks Ana; the answer lists her, and she is told
        // her role while Bia is not.
        let r = mark(&mut m, &ana, true).await;
        assert_eq!(r["ok"]["tables"][0]["co_master_players"], json!([ana]));
        let _ = hear(&mut m.ana, 300, &[]).await;
        let mine = m.ana.call("campaign_status", json!({})).await;
        assert_eq!(mine["ok"]["viewer"], "player", "{mine}");
        assert_eq!(mine["ok"]["tables"][0]["co_master"], true, "{mine}");
        assert_eq!(mine["ok"]["tables"][0]["co_master_players"], json!([]));
        let hers = m.bia.call("campaign_status", json!({})).await;
        assert_eq!(hers["ok"]["tables"][0]["co_master"], false, "{hers}");
        // She changes no role, access or table: every door of the game
        // master's table answers as it answers a player.
        for (cmd, args) in [
            ("table_rights_set", marks(&bia)),
            (
                "table_rights_set",
                json!({ "root": "", "accounts": [ana], "right": "images", "on": true }),
            ),
            ("campaign_settings", json!({ "root": "", "open": false })),
            ("campaign_unmake", json!({ "root": "" })),
            (
                "campaign_release",
                json!({ "paths": ["Barão Zq.md"], "released": true }),
            ),
            (
                "campaign_audience",
                json!({ "paths": ["Barão Zq.md"], "audience": { "kind": "table" } }),
            ),
        ] {
            let r = m.ana.call(cmd, args).await;
            assert!(refused_as_not_the_owner(&r), "{cmd}: {r}");
        }
        let r = m
            .ana
            .call(
                "access_set",
                json!({ "paths": ["Livre.md"], "change": { "kind": "set",
                    "set": { "whole": "none", "rows": [] }, "secret_name": null } }),
            )
            .await;
        assert!(r.get("err").is_some(), "she changed an access: {r}");
        // Nor the game master's own: the session, the lens, the music, the
        // deletion of a note.
        for (cmd, args) in [
            ("table_session_open", json!({ "path": "Livre.md" })),
            ("table_lens", json!({ "account": bia })),
            ("delete_note", json!({ "path": "Livre.md" })),
            ("delete_entry", json!({ "path": "Aberta.md" })),
        ] {
            let r = m.ana.call(cmd, args).await;
            assert!(
                r.get("err").is_some(),
                "{cmd}: she did what only the game master does: {r}"
            );
        }
        // Nothing of it happened: the table is open, the notes are there.
        let status = m.owner.call("campaign_status", json!({})).await;
        assert_eq!(status["ok"]["tables"][0]["open"], true, "{status}");
        let notes = m.owner.call("list_notes", json!({})).await;
        let notes = strings(&notes["ok"]);
        assert!(notes.contains(&"Livre.md".to_owned()), "{notes:?}");
        assert!(notes.contains(&"Aberta.md".to_owned()), "{notes:?}");
        // Unmarked, the mark is gone from every answer.
        let r = mark(&mut m, &ana, false).await;
        assert_eq!(r["ok"]["tables"][0]["co_master_players"], json!([]));
        let _ = hear(&mut m.ana, 300, &[]).await;
        let mine = m.ana.call("campaign_status", json!({})).await;
        assert_eq!(mine["ok"]["tables"][0]["co_master"], false, "{mine}");
        // A person who is no player of the table is not marked.
        let r = m
            .owner
            .call(
                "table_rights_set",
                json!({ "root": "", "accounts": ["ninguem"], "right": "co_master", "on": true }),
            )
            .await;
        assert!(r.get("err").is_some(), "{r}");
    });
}

#[test]
fn a_co_game_master_is_served_what_the_game_master_is_served_and_a_player_nothing_more() {
    block_on(async {
        let mut m = mesa().await;
        let ana = m.ana_id.clone();
        let made = m
            .owner
            .call(
                "create_note",
                json!({ "name": "Segredo", "text": SECRET_NOTE }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let r = m
            .owner
            .call(
                "campaign_release",
                json!({ "paths": ["Segredo.md"], "released": true }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let _ = hear(&mut m.ana, 300, &[]).await;
        let _ = hear(&mut m.bia, 300, &[]).await;
        let read = |path: &'static str| json!({ "path": path });
        // Before the mark Ana is a player: the hidden note is not there, the
        // released one has no secret block.
        let hidden = m.ana.ask("read_note", read("Barão Zq.md")).await;
        assert!(hidden.get("err").is_some(), "{hidden}");
        let seen = m.ana.ask("read_note", read("Segredo.md")).await;
        assert!(!seen.to_string().contains("zqsegredo"), "{seen}");
        let before_bia = (
            strings(&m.bia.ask("list_notes", json!({})).await["ok"]),
            m.bia.ask("read_note", read("Segredo.md")).await["ok"].to_string(),
        );

        mark(&mut m, &ana, true).await;
        let _ = hear(&mut m.ana, 300, &[]).await;
        // The notes: the game master's list, the hidden note whole, the
        // secret block.
        let gm_list = strings(&m.owner.call("list_notes", json!({})).await["ok"]);
        let co_list = strings(&m.ana.call("list_notes", json!({})).await["ok"]);
        assert_eq!(co_list, gm_list);
        assert!(co_list.contains(&"Barão Zq.md".to_owned()), "{co_list:?}");
        for path in ["Barão Zq.md", "Mundo Zq/Cripta Zq.md", "Segredo.md"] {
            let mine = m.ana.call("read_note", json!({ "path": path })).await;
            let his = m.owner.call("read_note", json!({ "path": path })).await;
            assert_eq!(mine["ok"]["text"], his["ok"]["text"], "{path}");
        }
        let seen = m.ana.call("read_note", read("Segredo.md")).await;
        assert!(seen.to_string().contains("zqsegredo"), "{seen}");

        // The board, whole: a secret pin, a hidden file's card, the room the
        // game master is in; typing in it reaches the game master's window.
        access(&m, &[]);
        let gm = master_seeds(&mut m).await;
        let (joined, mine, _) = join(&mut m.ana, &[]).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        assert_eq!(joined["ok"]["read_only"], false, "{joined}");
        let (his_join, _, _) = join(&mut m.owner, &[]).await;
        assert_eq!(
            joined["ok"]["epoch"], his_join["ok"]["epoch"],
            "her room is the game master's"
        );
        let all = collab_board::elements(&mine.doc);
        assert_eq!(
            all.keys().collect::<Vec<_>>(),
            collab_board::elements(&gm).keys().collect::<Vec<_>>()
        );
        assert!(
            all.contains_key("zqpin")
                && all["c-hid"]["customData"]["canvas"]["file"] == "Barão Zq.md"
        );
        let before = collab_board::elements(&gm)["zqpin"].clone();
        let _ = hear(&mut m.owner, 200, &[]).await;
        let moved = crate::collab_board::tests::put(&mine.doc, "zqpin", 2, 9, &{
            let mut e = before;
            e["x"] = json!(777);
            e
        });
        let (sent, _) = send(&mut m.ana, &moved, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let heard = hear(&mut m.owner, 400, &[]).await;
        assert!(!events(&heard, "collab-update").is_empty(), "{heard:?}");
        // The board's file is read whole too (a player's is cut).
        let text = m.ana.call("read_text", read(PATH)).await;
        for leak in ["zqpin", "zqhidcolor"] {
            assert!(text.to_string().contains(leak), "{leak}: {text}");
        }

        // The canary: marking one person changes nothing for the others.
        let after_bia = (
            strings(&m.bia.ask("list_notes", json!({})).await["ok"]),
            m.bia.ask("read_note", read("Segredo.md")).await["ok"].to_string(),
        );
        assert_eq!(before_bia, after_bia);
        let hid = m.bia.ask("read_note", read("Barão Zq.md")).await;
        assert!(hid.get("err").is_some(), "{hid}");
        let (joined, theirs, _) = join(&mut m.bia, LEAKS).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        let base = theirs.base();
        for leak in LEAKS {
            assert!(!base.contains(leak), "{leak} reached Bia: {base}");
        }
        assert!(!collab_board::elements(&theirs.doc).contains_key("zqpin"));
        // What Bia heard on the way, the joining's frames, held no canary
        // (`join` checked each).
    });
}

#[test]
fn unmarking_takes_effect_on_the_live_session_at_once() {
    block_on(async {
        let mut m = mesa().await;
        let ana = m.ana_id.clone();
        access(&m, &[]);
        let _gm = master_seeds(&mut m).await;
        mark(&mut m, &ana, true).await;
        let _ = hear(&mut m.ana, 300, &[]).await;
        let (joined, mine, _) = join(&mut m.ana, &[]).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        assert!(collab_board::elements(&mine.doc).contains_key("zqpin"));
        let hid = m
            .ana
            .call("read_note", json!({ "path": "Barão Zq.md" }))
            .await;
        assert!(hid.get("ok").is_some(), "{hid}");

        mark(&mut m, &ana, false).await;
        // Her window in the board's whole room is told it closed; her next
        // read is a player's.
        let heard = hear(&mut m.ana, 500, &[]).await;
        assert!(
            events(&heard, "collab-closed")
                .iter()
                .any(|e| e["payload"]["path"] == PATH),
            "her room was not closed: {heard:?}"
        );
        let hid = m
            .ana
            .ask("read_note", json!({ "path": "Barão Zq.md" }))
            .await;
        assert!(hid.get("err").is_some(), "{hid}");
        let gm_only = m.ana.ask("list_notes", json!({})).await;
        assert!(!strings(&gm_only["ok"]).contains(&"Barão Zq.md".to_owned()));
        // She joins again as a player: a shadow with no pin, no hidden file.
        let (joined, theirs, _) = join(&mut m.ana, LEAKS).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        let base = theirs.base();
        for leak in LEAKS {
            assert!(
                !base.contains(leak),
                "{leak} stayed after the unmark: {base}"
            );
        }
        assert!(!collab_board::elements(&theirs.doc).contains_key("zqpin"));
        // And what she writes is a player's: the pin is not hers to move.
        let moved = crate::collab_board::tests::put(
            &mine.doc,
            "zqpin",
            3,
            9,
            &json!({
                "type": "embeddable", "x": 5, "index": "b9",
                "customData": { "canvas": { "id": "zqpin", "type": "text", "text": "zqpinboard", "verso": { "secret": true } } }
            }),
        );
        let (sent, _) = send(&mut m.ana, &moved, LEAKS).await;
        assert!(
            sent.get("err").is_some(),
            "she moved a pin after the unmark: {sent}"
        );
    });
}

#[test]
fn a_co_game_master_runs_the_doors_and_the_initiative_and_a_player_is_told_nothing_of_it() {
    block_on(async {
        let mut m = crate::tests_table_doors::staged().await;
        let ana = m.ana_id.clone();
        // An unmarked player runs nothing.
        for win in [&mut m.ana, &mut m.bia] {
            let r = win.ask("table_doors", json!({ "board": DOORS })).await;
            assert!(r.get("err").is_some(), "{r}");
        }
        mark(&mut m, &ana, true).await;
        let _ = hear(&mut m.ana, 300, &[]).await;
        // The doors: read and toggled; the game master's window hears it.
        let kept = m.ana.call("table_doors", json!({ "board": DOORS })).await;
        assert!(kept.get("ok").is_some(), "{kept}");
        let _ = hear(&mut m.owner, 200, &[]).await;
        let r = door_edit(&mut m.ana, door_set("zqlockedwall", true, false)).await;
        assert!(r.get("ok").is_some(), "{r}");
        let heard = hear(&mut m.owner, 400, &[]).await;
        assert_eq!(events(&heard, "table-doors").len(), 1, "{heard:?}");
        // And she hears the game master's toggles (the other master window).
        let _ = hear(&mut m.ana, 200, &[]).await;
        let r = door_edit(&mut m.owner, door_set("zqlockedwall", false, true)).await;
        assert!(r.get("ok").is_some(), "{r}");
        let heard = hear(&mut m.ana, 400, &[]).await;
        assert_eq!(events(&heard, "table-doors").len(), 1, "{heard:?}");
        // Bia is told no door and no canary; she changes none. (The refresh
        // any change of the table gives its players, with no path in it, and
        // the server's own indexing, are not the doors'; a scene with no fog
        // and no vision shows her its doors, whoever has the board open, so
        // she is told that they changed, and not which.)
        let heard = hear(&mut m.bia, 400, CANARIES).await;
        let changed = json!({ "table": "", "board": DOORS });
        assert!(
            heard
                .iter()
                .filter(|e| e["event"] != "index-progress")
                .filter(|e| !(e["event"] == "table-doors-seen" && e["payload"] == changed))
                .all(|e| matches!(
                    e["event"].as_str(),
                    Some("campaign-changed" | "access-changed")
                ) && e["payload"]["paths"] == json!([])),
            "a player was told something: {heard:?}"
        );
        let r = m
            .bia
            .ask(
                "table_doors_edit",
                json!({ "board": DOORS, "change": door_set("zqplainwall", true, false) }),
            )
            .await;
        assert!(r.get("err").is_some(), "{r}");

        // The initiative: a hidden entry is hers to see and order; Bia's list
        // has none of it.
        let add = |note: &str| json!({ "change": { "kind": "add", "note": note, "board": null, "token": null } });
        for note in ["Livre.md", "Barão Zq.md"] {
            let r = m.owner.call("table_initiative_edit", add(note)).await;
            assert!(r.get("ok").is_some(), "{r}");
        }
        let names = |r: &Value| -> Vec<String> {
            r["ok"]["entries"]
                .as_array()
                .unwrap()
                .iter()
                .map(|e| e["name"].as_str().unwrap_or_default().to_owned())
                .collect()
        };
        let hers = m.ana.call("table_initiative", json!({})).await;
        assert_eq!(hers["ok"]["viewer"], "owner", "{hers}");
        assert_eq!(names(&hers), ["Livre", "Barão Zq"], "{hers}");
        let id = hers["ok"]["entries"][1]["id"].clone();
        let _ = hear(&mut m.ana, 200, &[]).await;
        // The game master's hidden change reaches her window as it reaches
        // his other window, not only a player's when a player's view moved.
        let r = m
            .owner
            .call(
                "table_initiative_edit",
                json!({ "change": { "kind": "check", "id": id, "acted": true } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let heard = hear(&mut m.ana, 400, &[]).await;
        assert_eq!(events(&heard, "table-initiative").len(), 1, "{heard:?}");
        let r = m
            .ana
            .call(
                "table_initiative_edit",
                json!({ "change": { "kind": "check", "id": id, "acted": false } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let bias = m.bia.ask("table_initiative", json!({})).await;
        assert_eq!(names(&bias), Vec::<String>::new(), "{bias}");
        let r = m
            .bia
            .ask(
                "table_initiative_edit",
                json!({ "change": { "kind": "clear" } }),
            )
            .await;
        assert!(r.get("err").is_some(), "{r}");
        // Unmarked she is told what a player is told, and changes nothing.
        mark(&mut m, &ana, false).await;
        let _ = hear(&mut m.ana, 300, &[]).await;
        let r = m
            .ana
            .ask(
                "table_initiative_edit",
                json!({ "change": { "kind": "clear" } }),
            )
            .await;
        assert!(r.get("err").is_some(), "{r}");
        let r = m.ana.ask("table_doors", json!({ "board": DOORS })).await;
        assert!(r.get("err").is_some(), "{r}");
        let again = m.ana.ask("table_initiative", json!({})).await;
        assert_eq!(names(&again), Vec::<String>::new(), "{again}");
    });
}

#[test]
fn a_co_game_masters_bring_reaches_the_players_who_see_the_board() {
    block_on(async {
        let mut m = mesa().await;
        let (ana, bia) = (m.ana_id.clone(), m.bia_id.clone());
        access(&m, &[(&bia, Level::Edit)]);
        let _gm = master_seeds(&mut m).await;
        mark(&mut m, &ana, true).await;
        let _ = hear(&mut m.ana, 300, &[]).await;
        let (_, her, _) = join(&mut m.ana, &[]).await;
        let (_, _bia, _) = join(&mut m.bia, LEAKS).await;
        let state = json!({
            "user": { "name": "x", "color": "#aabbcc" },
            "bring": { "rect": [100, 200, 640, 360], "n": 1 },
        });
        let update = awareness(her.doc.client_id().get(), &state);
        let (sent, _) = exchange(
            &mut m.ana,
            "collab_awareness",
            json!({ "path": PATH, "update": update }),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let told: String = hear(&mut m.bia, 400, LEAKS)
            .await
            .iter()
            .filter(|e| e["event"] == "collab-awareness")
            .map(|e| crate::tests_secret::heard(&e.to_string()))
            .collect();
        assert!(told.contains("bring") && told.contains("640"), "{told}");
    });
}
