// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The doors of a table's scenes as they are played (ADR 0121 item 7, step
//! T8; Status item 18 (b)), against a running server: a door's open and
//! locked state is the game master's alone, kept in the server's database,
//! never written to the board's file, never told to a player (a visibility
//! leak is BLOCKING): a canary per way in. The wall ids below are the
//! canaries, so a door named in any frame a player hears fails the test.

use base64::Engine;
use serde_json::{Value, json};

use crate::tests::block_on;
use crate::tests_board_players::{access, exchange, hear};
use crate::tests_campaign::{Mesa, Win, mesa};
use crate::tests_table_play::events;

/// What no player of these tests may hear: a locked door's wall, a secret
/// door's, and a wall only the game master's scene names.
pub(crate) const CANARIES: &[&str] = &["zqlockedwall", "zqsecretdoor", "zqplainwall"];

/// A board with one scene and its walls: a door the file starts shut, a
/// locked one and a secret one (their ids the canaries).
pub(crate) const BOARD: &str = r##"{"nodes":[
{"id":"s","type":"group","label":"Cripta","x":0,"y":0,"width":2000,"height":1300,
 "verso":{"scene":{"version":1,"grid":{"type":"square","size":50,"origin":[0,0],"unit":"ft","distance":5,"snap":true},
  "walls":{"version":1,"segments":[
   {"id":"zqplainwall","line":[0,0,100,0]},
   {"id":"zqlockedwall","line":[100,0,200,0],"door":{"locked":true}},
   {"id":"zqsecretdoor","line":[200,0,300,0],"door":{"secret":true}}]}}}}
],"edges":[],"verso":{"version":1}}"##;

pub(crate) const DOORS: &str = "Portas.canvas";

pub(crate) async fn staged() -> Mesa {
    let mut m = mesa().await;
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": DOORS, "base64": base64::engine::general_purpose::STANDARD.encode(BOARD) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let _ = m.owner.call("reindex", json!({})).await;
    let r = m
        .owner
        .call(
            "campaign_release",
            json!({ "paths": [DOORS], "released": true }),
        )
        .await;
    assert!(r.get("ok").is_some(), "{r}");
    let _ = hear(&mut m.ana, 300, &[]).await;
    let _ = hear(&mut m.bia, 300, &[]).await;
    m
}

pub(crate) fn set(wall: &str, open: bool, locked: bool) -> Value {
    json!({ "kind": "set", "scene": "s", "wall": wall, "open": open, "locked": locked })
}

pub(crate) async fn edit(win: &mut Win, change: Value) -> Value {
    win.call(
        "table_doors_edit",
        json!({ "board": DOORS, "change": change }),
    )
    .await
}

async fn kept(win: &mut Win) -> Vec<Value> {
    let r = win.call("table_doors", json!({ "board": DOORS })).await;
    assert!(r.get("ok").is_some(), "{r}");
    r["ok"]["doors"].as_array().cloned().unwrap_or_default()
}

#[test]
fn the_game_master_keeps_a_doors_state_and_the_boards_file_is_not_written() {
    block_on(async {
        let mut m = staged().await;
        let before = m.owner.call("read_text", json!({ "path": DOORS })).await;
        assert!(kept(&mut m.owner).await.is_empty());
        let r = edit(&mut m.owner, set("zqlockedwall", true, false)).await;
        assert!(r.get("ok").is_some(), "{r}");
        edit(&mut m.owner, set("zqsecretdoor", false, true)).await;
        let doors = kept(&mut m.owner).await;
        assert_eq!(
            doors,
            [
                json!({ "scene": "s", "wall": "zqlockedwall", "open": true, "locked": false }),
                json!({ "scene": "s", "wall": "zqsecretdoor", "open": false, "locked": true }),
            ]
        );
        // A door set again is the same row; a forgotten one starts as its file has it.
        edit(&mut m.owner, set("zqlockedwall", false, true)).await;
        assert_eq!(kept(&mut m.owner).await.len(), 2);
        edit(
            &mut m.owner,
            json!({ "kind": "forget", "scene": "s", "wall": "zqsecretdoor" }),
        )
        .await;
        let doors = kept(&mut m.owner).await;
        assert_eq!(doors.len(), 1);
        assert_eq!(doors[0]["locked"], true);
        let r = edit(&mut m.owner, json!({ "kind": "reset" })).await;
        assert_eq!(r["ok"]["doors"], json!([]), "{r}");
        // The file never changed: a door's state is play state.
        let after = m.owner.call("read_text", json!({ "path": DOORS })).await;
        assert_eq!(before["ok"], after["ok"]);
    });
}

#[test]
fn a_door_of_something_that_is_not_a_board_or_has_no_name_is_refused() {
    block_on(async {
        let mut m = staged().await;
        for (board, change) in [
            ("Aberta.md", set("a", true, false)),
            ("", set("a", true, false)),
            ("../fora.canvas", set("a", true, false)),
            (DOORS, set("", true, false)),
            (DOORS, set(&"x".repeat(65), true, false)),
            (DOORS, set("a\nb", true, false)),
        ] {
            let r = m
                .owner
                .call(
                    "table_doors_edit",
                    json!({ "board": board, "change": change }),
                )
                .await;
            assert!(r.get("err").is_some(), "{board:?} {change}: {r}");
        }
        assert!(kept(&mut m.owner).await.is_empty());
    });
}

#[test]
fn only_the_game_master_reads_or_changes_the_doors() {
    block_on(async {
        let mut m = staged().await;
        edit(&mut m.owner, set("zqlockedwall", false, true)).await;
        for win in [&mut m.ana, &mut m.bia] {
            let r = win.ask("table_doors", json!({ "board": DOORS })).await;
            assert!(r.get("err").is_some(), "a player read the doors: {r}");
            for change in [
                set("zqlockedwall", true, false),
                set("zqplainwall", true, false),
                json!({ "kind": "forget", "scene": "s", "wall": "zqlockedwall" }),
                json!({ "kind": "reset" }),
            ] {
                let r = win
                    .ask(
                        "table_doors_edit",
                        json!({ "board": DOORS, "change": change }),
                    )
                    .await;
                assert!(r.get("err").is_some(), "{change}: {r}");
            }
        }
        // Nothing of theirs was kept, and the master's state stands.
        let doors = kept(&mut m.owner).await;
        assert_eq!(doors.len(), 1, "{doors:?}");
        assert_eq!(doors[0]["locked"], true);
    });
}

#[test]
fn fifty_toggles_tell_the_other_master_window_each_and_a_player_none() {
    block_on(async {
        let mut m = staged().await;
        let (mut second, _) = Win::open(&m.r, &m.admin, &m.id).await;
        let _ = hear(&mut second, 300, &[]).await;
        for n in 0..50 {
            let r = edit(&mut m.owner, set("zqlockedwall", n % 2 == 0, n % 5 == 0)).await;
            assert!(r.get("ok").is_some(), "{r}");
        }
        // The other window of the game master hears each change, and it is the change itself.
        let heard = hear(&mut second, 600, &[]).await;
        let told = events(&heard, "table-doors");
        assert_eq!(told.len(), 50, "{}", heard.len());
        assert_eq!(told[49]["payload"]["board"], DOORS);
        assert_eq!(told[49]["payload"]["change"]["kind"], "set");
        assert_eq!(told[49]["payload"]["change"]["wall"], "zqlockedwall");
        // The window that asked is not told its own change again.
        let own = hear(&mut m.owner, 200, &[]).await;
        assert!(events(&own, "table-doors").is_empty());
        // A player is told no change and no canary: that the board's doors
        // are others now, alone (the scene has no fog and no vision, so she
        // sees this one: `table_doors_seen`), and of the secret door nothing.
        let bare = json!({ "table": "", "board": DOORS });
        for win in [&mut m.ana, &mut m.bia] {
            let heard = hear(win, 400, CANARIES).await;
            assert!(
                events(&heard, "table-doors").is_empty(),
                "a player heard the doors: {heard:?}"
            );
            // (The server's own indexing says its progress to every window; not the doors'.)
            let told: Vec<&Value> = heard
                .iter()
                .filter(|e| e["event"] != "index-progress")
                .filter(|e| !(e["event"] == "table-doors-seen" && e["payload"] == bare))
                .collect();
            assert!(told.is_empty(), "a player was told something: {told:?}");
        }
        edit(&mut m.owner, set("zqsecretdoor", true, false)).await;
        for win in [&mut m.ana, &mut m.bia] {
            let heard = hear(win, 400, CANARIES).await;
            assert!(events(&heard, "table-doors-seen").is_empty(), "{heard:?}");
        }
    });
}

#[test]
fn a_locked_or_secret_door_is_in_no_answer_a_player_gets() {
    block_on(async {
        let mut m = staged().await;
        access(&m, &[]);
        edit(&mut m.owner, set("zqlockedwall", false, true)).await;
        edit(&mut m.owner, set("zqsecretdoor", false, true)).await;
        for win in [&mut m.ana, &mut m.bia] {
            for (cmd, args) in [
                ("table_dashboard", json!({})),
                ("table_initiative", json!({})),
                ("table_pins", json!({ "path": DOORS })),
                ("table_history", json!({ "before": null, "limit": 50 })),
                ("read_text", json!({ "path": DOORS })),
                ("read_file_text", json!({ "path": DOORS })),
                ("sync_read", json!({ "path": DOORS, "offset": 0 })),
                ("table_doors", json!({ "board": DOORS })),
            ] {
                let (answer, _) = exchange(win, cmd, args, CANARIES).await;
                let _ = answer;
            }
        }
        // What a player reads of the board holds the grid and no wall.
        let (read, _) = exchange(&mut m.ana, "read_text", json!({ "path": DOORS }), CANARIES).await;
        let text = read["ok"]["text"].as_str().unwrap_or_default();
        assert!(text.contains("grid"), "the board was not served: {read}");
        assert!(!text.contains("walls"), "{text}");
    });
}

#[test]
fn the_state_goes_with_a_renamed_board_and_a_deleted_one() {
    block_on(async {
        let m = staged().await;
        let db = &m.r.server.db;
        let row = |wall: &str| crate::db::DoorRow {
            scene: "s".into(),
            wall: wall.into(),
            open: true,
            locked: false,
        };
        assert!(db.door_set(&m.id, "", DOORS, &row("a")).unwrap());
        assert!(db.door_set(&m.id, "", DOORS, &row("b")).unwrap());
        db.campaign_move(&m.id, DOORS, "Novas.canvas").unwrap();
        assert!(db.doors_of(&m.id, "", DOORS).unwrap().is_empty());
        assert_eq!(db.doors_of(&m.id, "", "Novas.canvas").unwrap().len(), 2);
        db.campaign_deleted(&m.id, "Novas.canvas").unwrap();
        assert!(db.doors_of(&m.id, "", "Novas.canvas").unwrap().is_empty());
    });
}

#[test]
fn a_table_keeps_the_state_of_so_many_doors_and_no_more() {
    block_on(async {
        let m = staged().await;
        let db = &m.r.server.db;
        db.doors_fill(&m.id, "", DOORS, crate::db::DOORS_MOST);
        let row = crate::db::DoorRow {
            scene: "s".into(),
            wall: "one-more".into(),
            open: true,
            locked: false,
        };
        assert!(!db.door_set(&m.id, "", DOORS, &row).unwrap());
        // One already kept is still changed.
        let kept = crate::db::DoorRow {
            wall: "w7".into(),
            ..row
        };
        assert!(db.door_set(&m.id, "", DOORS, &kept).unwrap());
    });
}
