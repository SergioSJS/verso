// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The initiative list of a table (ADR 0121 item 12, step T6; Q9, Q15),
//! against a running server: the game master's list and what a player is
//! told of it. A hidden entry's name, check, position and count never
//! reach a player (a visibility leak is BLOCKING): a canary per way in.

use base64::Engine;
use serde_json::{Value, json};

use crate::tests::block_on;
use crate::tests_board_players::hear;
use crate::tests_campaign::{Mesa, mesa};
use crate::tests_table_play::events;

/// What no player of these tests may hear.
const CANARIES: &[&str] = &[
    "Barão Zq",
    "Cripta Zq",
    "zqhiddenname",
    "zqbody",
    "zqcripta",
];

/// Four tokens: a sentinel of a note the players see (public face
/// "Sentinela"), a note they do not see with a public face ("Vulto"), the
/// same hidden folder's note with no face, and one with a face that is
/// told to nobody (`zqhiddenname`).
const TOKENS: &str = r##"{"nodes":[
{"id":"a","type":"file","file":"Aberta.md","x":0,"y":0,"width":70,"height":70,"verso":{"token":{"size":1,"name":"Sentinela"}}},
{"id":"b","type":"file","file":"Barão Zq.md","x":80,"y":0,"width":70,"height":70,"verso":{"token":{"size":1,"name":"Vulto"}}},
{"id":"c","type":"file","file":"Mundo Zq/Cripta Zq.md","x":160,"y":0,"width":70,"height":70,"verso":{"token":{"size":1}}},
{"id":"d","type":"file","file":"Mundo Zq/Cripta Zq.md","x":240,"y":0,"width":70,"height":70,"verso":{"token":{"size":1,"name":"zqhiddenname"}}}
],"edges":[]}"##;

async fn staged() -> Mesa {
    let mut m = mesa().await;
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": "Fichas.canvas", "base64": base64::engine::general_purpose::STANDARD.encode(TOKENS) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let _ = m.owner.call("reindex", json!({})).await;
    let r = m
        .owner
        .call(
            "campaign_release",
            json!({ "paths": ["Fichas.canvas"], "released": true }),
        )
        .await;
    assert!(r.get("ok").is_some(), "{r}");
    let _ = hear(&mut m.ana, 400, &[]).await;
    let _ = hear(&mut m.bia, 400, &[]).await;
    m
}

async fn edit(m: &mut Mesa, change: Value) -> Value {
    m.owner
        .call("table_initiative_edit", json!({ "change": change }))
        .await
}

async fn add_token(m: &mut Mesa, token: &str) -> Value {
    let r = edit(
        m,
        json!({ "kind": "add", "note": null, "board": "Fichas.canvas", "token": token }),
    )
    .await;
    assert!(r.get("ok").is_some(), "{token}: {r}");
    r
}

fn names(list: &Value) -> Vec<String> {
    list["ok"]["entries"]
        .as_array()
        .unwrap_or(&Vec::new())
        .iter()
        .map(|e| e["name"].as_str().unwrap_or_default().to_owned())
        .collect()
}

#[test]
fn the_game_master_orders_ticks_and_clears_and_nothing_goes_to_the_log() {
    block_on(async {
        let mut m = staged().await;
        let log = m
            .owner
            .call("table_history", json!({ "before": null, "limit": 50 }))
            .await;
        for t in ["a", "b", "c"] {
            add_token(&mut m, t).await;
        }
        // The same token twice is refused.
        let again = edit(
            &mut m,
            json!({ "kind": "add", "note": null, "board": "Fichas.canvas", "token": "a" }),
        )
        .await;
        assert!(again.get("err").is_some(), "{again}");
        // A note with no token.
        let r = edit(
            &mut m,
            json!({ "kind": "add", "note": "Livre.md", "board": null, "token": null }),
        )
        .await;
        // Cripta Zq's token is one of two of its note on the board: its
        // number there, as the board labels it.
        assert_eq!(
            names(&r),
            ["Aberta", "Barão Zq", "Cripta Zq 1", "Livre"],
            "{r}"
        );
        // Nothing shown by default: not a player's own character.
        assert!(
            r["ok"]["entries"]
                .as_array()
                .unwrap()
                .iter()
                .all(|e| e["shown"] == false),
            "{r}"
        );
        assert_eq!(r["ok"]["entries"][1]["seen_as"], "Vulto", "{r}");
        assert!(r["ok"]["entries"][2]["seen_as"].is_null(), "{r}");
        // Order: the last first.
        let id = r["ok"]["entries"][3]["id"].clone();
        let r = edit(&mut m, json!({ "kind": "move", "id": id, "to": 0 })).await;
        assert_eq!(
            names(&r),
            ["Livre", "Aberta", "Barão Zq", "Cripta Zq 1"],
            "{r}"
        );
        // Ticks, then clear.
        let id = r["ok"]["entries"][1]["id"].clone();
        let r = edit(&mut m, json!({ "kind": "check", "id": id, "acted": true })).await;
        assert_eq!(r["ok"]["entries"][1]["acted"], true, "{r}");
        let r = edit(&mut m, json!({ "kind": "clear" })).await;
        assert!(
            r["ok"]["entries"]
                .as_array()
                .unwrap()
                .iter()
                .all(|e| e["acted"] == false),
            "{r}"
        );
        // A missing entry, a token that is none, a note outside the table.
        for change in [
            json!({ "kind": "check", "id": 999, "acted": true }),
            json!({ "kind": "remove", "id": 999 }),
            json!({ "kind": "add", "note": null, "board": "Fichas.canvas", "token": "zz" }),
            json!({ "kind": "add", "note": "../x.md", "board": null, "token": null }),
        ] {
            let bad = edit(&mut m, change.clone()).await;
            assert!(bad.get("err").is_some(), "{change}: {bad}");
        }
        let id = r["ok"]["entries"][0]["id"].clone();
        let r = edit(&mut m, json!({ "kind": "remove", "id": id })).await;
        assert_eq!(names(&r), ["Aberta", "Barão Zq", "Cripta Zq 1"], "{r}");
        // Ticking, ordering and clearing wrote nothing to the table's log.
        let after = m
            .owner
            .call("table_history", json!({ "before": null, "limit": 50 }))
            .await;
        assert_eq!(log["ok"], after["ok"]);
    });
}

#[test]
fn a_players_own_character_is_shown_by_default() {
    block_on(async {
        let mut m = staged().await;
        let r = m
            .owner
            .call(
                "campaign_grant",
                json!({ "path": "Livre.md", "grant": { "kind": "player", "account": m.ana_id } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let r = edit(
            &mut m,
            json!({ "kind": "add", "note": "Livre.md", "board": null, "token": null }),
        )
        .await;
        assert_eq!(r["ok"]["entries"][0]["shown"], true, "{r}");
        let r = edit(
            &mut m,
            json!({ "kind": "add", "note": "Aberta.md", "board": null, "token": null }),
        )
        .await;
        assert_eq!(r["ok"]["entries"][1]["shown"], false, "{r}");
        let ana = m.ana.ask("table_initiative", json!({})).await;
        assert_eq!(names(&ana), ["Livre"], "{ana}");
    });
}

#[test]
fn a_player_is_told_only_the_shown_entries_by_their_public_face() {
    block_on(async {
        let mut m = staged().await;
        for t in ["a", "b", "c", "d"] {
            add_token(&mut m, t).await;
        }
        // Everything hidden: nothing, and no count.
        let ana = m.ana.ask("table_initiative", json!({})).await;
        assert_eq!(ana["ok"]["viewer"], "player", "{ana}");
        assert_eq!(ana["ok"]["entries"], json!([]), "{ana}");
        let list = edit(&mut m, json!({ "kind": "clear" })).await;
        let id = |n: usize| list["ok"]["entries"][n]["id"].clone();
        // Show the sentinel, the hidden note's face, the hidden note with
        // no face: the last stays hidden.
        for n in [0, 1, 2] {
            edit(
                &mut m,
                json!({ "kind": "show", "id": id(n), "shown": true }),
            )
            .await;
        }
        let ana = m.ana.ask("table_initiative", json!({})).await;
        assert_eq!(names(&ana), ["Sentinela", "Vulto"], "{ana}");
        // The hidden entry's check, name, position and count: the ticks of
        // hidden entries and of shown ones; the players' numbers are theirs.
        edit(
            &mut m,
            json!({ "kind": "check", "id": id(3), "acted": true }),
        )
        .await;
        edit(
            &mut m,
            json!({ "kind": "check", "id": id(2), "acted": true }),
        )
        .await;
        edit(
            &mut m,
            json!({ "kind": "check", "id": id(1), "acted": true }),
        )
        .await;
        edit(&mut m, json!({ "kind": "move", "id": id(3), "to": 0 })).await;
        let ana = m.ana.ask("table_initiative", json!({})).await;
        assert_eq!(
            ana["ok"]["entries"],
            json!([
                { "id": 1, "name": "Sentinela", "acted": false, "shown": true, "note": null, "seen_as": null },
                { "id": 2, "name": "Vulto", "acted": true, "shown": true, "note": null, "seen_as": null },
            ]),
            "{ana}"
        );
        // Another player is told the same list.
        let bia = m.bia.ask("table_initiative", json!({})).await;
        assert_eq!(bia["ok"]["entries"], ana["ok"]["entries"]);
        // A hidden entry shown stays hidden while its note is hidden and it
        // has no public face; the game master is told which they are.
        let gm = m.owner.call("table_initiative", json!({})).await;
        assert_eq!(gm["ok"]["entries"][0]["seen_as"], "zqhiddenname", "{gm}");
        // The same list, as a text, holds no canary.
        let text = ana.to_string();
        for c in CANARIES {
            assert!(!text.contains(c), "{c}: {text}");
        }
    });
}

/// The game master's `seen_as` is what a player of the table would be told
/// of the entry, as the contract says: the token's public face, else the
/// note's name when a player sees the note, `None` when nobody would see
/// anything. A note added by its name has no token, and was told to nobody.
#[test]
fn the_game_masters_seen_as_is_what_a_player_would_be_told() {
    block_on(async {
        let mut m = staged().await;
        add_token(&mut m, "a").await;
        for note in ["Aberta.md", "Livre.md", "Barão Zq.md"] {
            let r = edit(
                &mut m,
                json!({ "kind": "add", "note": note, "board": null, "token": null }),
            )
            .await;
            assert!(r.get("ok").is_some(), "{note}: {r}");
        }
        let seen = |list: &Value| -> Vec<Value> {
            list["ok"]["entries"]
                .as_array()
                .unwrap()
                .iter()
                .map(|e| e["seen_as"].clone())
                .collect()
        };
        // The sentinel's token: its face. Aberta and Livre, released notes
        // with no token: their names. The hidden note: nothing.
        let list = m.owner.call("table_initiative", json!({})).await;
        assert_eq!(
            names(&list),
            ["Aberta 1", "Aberta 2", "Livre", "Barão Zq"],
            "{list}"
        );
        let want = [
            json!("Sentinela"),
            json!("Aberta"),
            json!("Livre"),
            Value::Null,
        ];
        assert_eq!(seen(&list), want, "{list}");
        // A co-game-master sees the whole table and is no player: the note
        // she sees and the players do not is still told to nobody.
        let ana = m.ana_id.clone();
        let marked = m
            .owner
            .call(
                "table_rights_set",
                json!({ "root": "", "accounts": [ana], "right": "co_master", "on": true }),
            )
            .await;
        assert!(marked.get("ok").is_some(), "{marked}");
        let list = m.owner.call("table_initiative", json!({})).await;
        assert_eq!(seen(&list), want, "{list}");
    });
}

#[test]
fn a_hidden_change_pings_no_player_and_a_shown_one_pings_only_what_it_changes() {
    block_on(async {
        let mut m = staged().await;
        for t in ["a", "b", "c", "d"] {
            add_token(&mut m, t).await;
        }
        let heard = hear(&mut m.ana, 500, CANARIES).await;
        assert!(events(&heard, "table-initiative").is_empty(), "{heard:?}");
        let list = edit(&mut m, json!({ "kind": "clear" })).await;
        let id = |n: usize| list["ok"]["entries"][n]["id"].clone();
        // Hidden entries ticked, moved, removed, shown with no name: no ping.
        edit(
            &mut m,
            json!({ "kind": "check", "id": id(3), "acted": true }),
        )
        .await;
        edit(&mut m, json!({ "kind": "move", "id": id(3), "to": 0 })).await;
        edit(
            &mut m,
            json!({ "kind": "show", "id": id(2), "shown": true }),
        )
        .await;
        let heard = hear(&mut m.ana, 500, CANARIES).await;
        assert!(events(&heard, "table-initiative").is_empty(), "{heard:?}");
        // A shown one: a ping, with the table and nothing else.
        edit(
            &mut m,
            json!({ "kind": "show", "id": id(1), "shown": true }),
        )
        .await;
        let heard = hear(&mut m.ana, 500, CANARIES).await;
        let pings = events(&heard, "table-initiative");
        assert_eq!(pings.len(), 1, "{heard:?}");
        assert_eq!(pings[0]["payload"], json!({ "table": "" }), "{pings:?}");
        // A tick of a shown entry: a ping again; the clear too.
        edit(
            &mut m,
            json!({ "kind": "check", "id": id(1), "acted": true }),
        )
        .await;
        let heard = hear(&mut m.ana, 500, CANARIES).await;
        assert_eq!(events(&heard, "table-initiative").len(), 1, "{heard:?}");
        edit(&mut m, json!({ "kind": "clear" })).await;
        let heard = hear(&mut m.ana, 500, CANARIES).await;
        assert_eq!(events(&heard, "table-initiative").len(), 1, "{heard:?}");
    });
}

#[test]
fn only_the_game_master_changes_the_list() {
    block_on(async {
        let mut m = staged().await;
        add_token(&mut m, "a").await;
        for change in [
            json!({ "kind": "add", "note": null, "board": "Fichas.canvas", "token": "b" }),
            json!({ "kind": "show", "id": 1, "shown": true }),
            json!({ "kind": "check", "id": 1, "acted": true }),
            json!({ "kind": "move", "id": 1, "to": 0 }),
            json!({ "kind": "remove", "id": 1 }),
            json!({ "kind": "clear" }),
        ] {
            let r = m
                .ana
                .ask("table_initiative_edit", json!({ "change": change }))
                .await;
            assert!(r.get("err").is_some(), "{change}: {r}");
        }
        let gm = m.owner.call("table_initiative", json!({})).await;
        assert_eq!(names(&gm), ["Aberta"], "{gm}");
        assert_eq!(gm["ok"]["entries"][0]["shown"], false, "{gm}");
        assert_eq!(gm["ok"]["entries"][0]["acted"], false, "{gm}");
    });
}

#[test]
fn a_table_keeps_its_own_list_and_a_player_of_another_gets_nothing() {
    block_on(async {
        let mut m = staged().await;
        m.r.server.db.campaign_make(&m.id, "Mundo Zq").unwrap();
        let _ = m.owner.call("campaign_status", json!({})).await;
        // The folder's table holds the sentinel, shown.
        let list = add_token(&mut m, "a").await;
        let id = list["ok"]["entries"][0]["id"].clone();
        edit(&mut m, json!({ "kind": "show", "id": id, "shown": true })).await;
        // The other table is asked for by its root: its list is its own.
        let other = m
            .owner
            .call("table_initiative", json!({ "table": "Mundo Zq" }))
            .await;
        if other.get("ok").is_some() {
            assert_eq!(other["ok"]["entries"], json!([]), "{other}");
        }
        // A player not at that table is told nothing of it, nor of the
        // folder's list by naming it.
        let ana = m
            .ana
            .ask("table_initiative", json!({ "table": "Mundo Zq" }))
            .await;
        if ana.get("ok").is_some() {
            assert_eq!(ana["ok"]["entries"], json!([]), "{ana}");
        }
        let ana = m.ana.ask("table_initiative", json!({})).await;
        assert_eq!(names(&ana), ["Sentinela"], "{ana}");
    });
}

/// Not added, and which of the two it was (the review of 2026-12-22): one
/// already on the list is there to be found, a full list has to be cut.
#[test]
fn a_refused_addition_says_whether_it_is_there_already_or_the_list_is_full() {
    block_on(async {
        let mut m = staged().await;
        let add = |note: &str| json!({ "change": { "kind": "add", "note": note, "board": null, "token": null } });
        let r = m.owner.call("table_initiative_edit", add("Livre.md")).await;
        assert!(r.get("ok").is_some(), "{r}");
        let r = m.owner.call("table_initiative_edit", add("Livre.md")).await;
        assert_eq!(r["err"]["message"], "already on the list", "{r}");
        for n in 0..crate::db::INITIATIVE_MOST {
            let token = format!("t{n}");
            m.r.server
                .db
                .initiative_add(&m.id, "", ("Aberta.md", "Fichas.canvas", &token), false)
                .unwrap();
        }
        let r = m
            .owner
            .call("table_initiative_edit", add("Aberta.md"))
            .await;
        assert_eq!(r["err"]["message"], "the list is full", "{r}");
        let r = m.owner.call("table_initiative_edit", add("Livre.md")).await;
        assert_eq!(r["err"]["message"], "already on the list", "{r}");
    });
}

#[test]
fn the_list_goes_with_a_renamed_note_and_a_deleted_one() {
    block_on(async {
        let m = staged().await;
        let db = &m.r.server.db;
        db.initiative_add(&m.id, "", ("Aberta.md", "Fichas.canvas", "a"), true)
            .unwrap();
        db.initiative_add(&m.id, "", ("Livre.md", "", ""), false)
            .unwrap();
        db.campaign_move(&m.id, "Livre.md", "Livre 2.md").unwrap();
        let rows = db.initiative_of(&m.id, "").unwrap();
        assert_eq!(rows[1].path, "Livre 2.md");
        db.campaign_deleted(&m.id, "Livre 2.md").unwrap();
        let rows = db.initiative_of(&m.id, "").unwrap();
        assert_eq!(rows.len(), 1);
    });
}

/// Three goblins of one note on a board, in the board's order g1, g2, g3.
const GOBLINS: &str = r##"{"nodes":[
{"id":"g1","type":"file","file":"Aberta.md","x":0,"y":0,"width":70,"height":70,"verso":{"token":{"size":1,"name":"Goblin"}}},
{"id":"g2","type":"file","file":"Aberta.md","x":80,"y":0,"width":70,"height":70,"verso":{"token":{"size":1,"name":"Goblin"}}},
{"id":"g3","type":"file","file":"Aberta.md","x":160,"y":0,"width":70,"height":70,"verso":{"token":{"size":1,"name":"Goblin"}}}
],"edges":[]}"##;

/// Entries that share a name are numbered as the board numbers its tokens
/// ("Goblin 1", "Goblin 2"; Atlas bug hunt 2026-12-03: two goblins read
/// "Goblin", "Goblin" and nobody could tell which was which), in the
/// board's order whatever the list's, and one number for everyone (decided
/// 2026-12-06): a player reads the token's number on the board, so a hidden
/// goblin leaves a gap ("Goblin 1", "Goblin 3") and one left keeps its
/// number ("Goblin 3" alone).
#[test]
fn entries_of_one_name_are_numbered_over_what_each_viewer_is_told() {
    block_on(async {
        let mut m = staged().await;
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": "Goblins.canvas", "base64": base64::engine::general_purpose::STANDARD.encode(GOBLINS) }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let r = m
            .owner
            .call(
                "campaign_release",
                json!({ "paths": ["Goblins.canvas"], "released": true }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let mut list = Value::Null;
        // Added out of the board's order.
        for t in ["g3", "g1", "g2"] {
            list = edit(
                &mut m,
                json!({ "kind": "add", "note": null, "board": "Goblins.canvas", "token": t }),
            )
            .await;
            assert!(list.get("ok").is_some(), "{t}: {list}");
        }
        assert_eq!(names(&list), ["Aberta 3", "Aberta 1", "Aberta 2"], "{list}");
        let id = |n: usize| list["ok"]["entries"][n]["id"].clone();
        // The board's g3 and g1 shown, g2 hidden: she reads two goblins, by
        // their numbers on the board.
        for n in [0, 1] {
            edit(
                &mut m,
                json!({ "kind": "show", "id": id(n), "shown": true }),
            )
            .await;
        }
        let ana = m.ana.ask("table_initiative", json!({})).await;
        assert_eq!(names(&ana), ["Goblin 3", "Goblin 1"], "{ana}");
        // What the game master is told players see.
        let gm = m.owner.call("table_initiative", json!({})).await;
        let seen: Vec<Value> = gm["ok"]["entries"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e["seen_as"].clone())
            .collect();
        assert_eq!(
            seen,
            [json!("Goblin 3"), json!("Goblin 1"), json!("Goblin 2")],
            "{gm}"
        );
        // One left shown: its number all the same.
        edit(
            &mut m,
            json!({ "kind": "show", "id": id(1), "shown": false }),
        )
        .await;
        let ana = m.ana.ask("table_initiative", json!({})).await;
        assert_eq!(names(&ana), ["Goblin 3"], "{ana}");
        // Moving an entry renumbers nobody.
        edit(&mut m, json!({ "kind": "move", "id": id(2), "to": 0 })).await;
        let gm = m.owner.call("table_initiative", json!({})).await;
        assert_eq!(names(&gm), ["Aberta 2", "Aberta 3", "Aberta 1"], "{gm}");
    });
}

/// Goblins whose numbers the game master's board stored on them (decided
/// 2026-12-06: a token's number is kept on the token, so the board, every
/// window, a reload and this list say the same): in the board's order g3,
/// g1, g2, g4, numbered 3, 1 and 2 by their tokens, g4 an older token with
/// none stored.
const NUMBERED: &str = r##"{"nodes":[
{"id":"g3","type":"file","file":"Aberta.md","x":0,"y":0,"width":70,"height":70,"verso":{"token":{"size":1,"name":"Goblin","number":3}}},
{"id":"g1","type":"file","file":"Aberta.md","x":80,"y":0,"width":70,"height":70,"verso":{"token":{"size":1,"name":"Goblin","number":1}}},
{"id":"g2","type":"file","file":"Aberta.md","x":160,"y":0,"width":70,"height":70,"verso":{"token":{"size":1,"name":"Goblin","number":2}}},
{"id":"g4","type":"file","file":"Aberta.md","x":240,"y":0,"width":70,"height":70,"verso":{"token":{"size":1,"name":"Goblin"}}}
],"edges":[]}"##;

/// The game master's list reads the number stored on each token, whatever
/// the list holds and in whatever order: goblins 2 and 3 alone engaged are
/// "Aberta 2" and "Aberta 3", as the board labels them (the review of the
/// fix round, 2026-12-06: the list numbered itself, "Aberta 1, Aberta 2").
/// A token with none stored falls back to the board's order, past every
/// number its board's tokens of that name hold. A player reads the same
/// numbers (decided 2026-12-06), on her list and on the board she is served.
#[test]
fn the_game_masters_list_reads_the_number_stored_on_each_token() {
    block_on(async {
        let mut m = staged().await;
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": "Numerados.canvas", "base64": base64::engine::general_purpose::STANDARD.encode(NUMBERED) }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let r = m
            .owner
            .call(
                "campaign_release",
                json!({ "paths": ["Numerados.canvas"], "released": true }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let mut list = Value::Null;
        for t in ["g2", "g3"] {
            list = edit(
                &mut m,
                json!({ "kind": "add", "note": null, "board": "Numerados.canvas", "token": t }),
            )
            .await;
            assert!(list.get("ok").is_some(), "{t}: {list}");
        }
        assert_eq!(names(&list), ["Aberta 2", "Aberta 3"], "{list}");
        // An older token with none: past 1, 2 and 3, as a window numbers it.
        let list = edit(
            &mut m,
            json!({ "kind": "add", "note": null, "board": "Numerados.canvas", "token": "g4" }),
        )
        .await;
        assert_eq!(names(&list), ["Aberta 2", "Aberta 3", "Aberta 4"], "{list}");
        // Hers: the same numbers, the gap of the goblin she is not told.
        let id = |n: usize| list["ok"]["entries"][n]["id"].clone();
        for n in [0, 1] {
            edit(
                &mut m,
                json!({ "kind": "show", "id": id(n), "shown": true }),
            )
            .await;
        }
        let ana = m.ana.ask("table_initiative", json!({})).await;
        assert_eq!(names(&ana), ["Goblin 2", "Goblin 3"], "{ana}");
        // The board as she is served it carries each token's number, the
        // older one's as the game master's window counts it.
        let read = m
            .ana
            .call("read_text", json!({ "path": "Numerados.canvas" }))
            .await;
        let text = read["ok"]["text"].as_str().unwrap_or_default();
        let v: Value = serde_json::from_str(text).unwrap();
        let served: Vec<(String, Value)> = v["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .map(|n| {
                (
                    n["id"].as_str().unwrap().to_owned(),
                    n["verso"]["token"]["number"].clone(),
                )
            })
            .collect();
        let want: Vec<(String, Value)> = [("g3", 3), ("g1", 1), ("g2", 2), ("g4", 4)]
            .into_iter()
            .map(|(i, n)| (i.to_owned(), json!(n)))
            .collect();
        assert_eq!(served, want, "{text}");
    });
}

/// The board written with a token of the list given another number: his
/// windows are told the list changed, a player's none (the ping would tell
/// her of a change she may not see); written again with nothing new for the
/// list — the older token given the number it was already counted, as the
/// game master's window stores it when he adds it to the list —, nobody
/// is told.
#[test]
fn a_board_written_with_a_new_number_tells_the_game_masters_windows() {
    block_on(async {
        let mut m = staged().await;
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": "Numerados.canvas", "base64": base64::engine::general_purpose::STANDARD.encode(NUMBERED) }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        edit(
            &mut m,
            json!({ "kind": "add", "note": null, "board": "Numerados.canvas", "token": "g4" }),
        )
        .await;
        let key = {
            let keys = verso_service::lock(&m.r.server.keys);
            keys.iter()
                .find(|(_, f)| **f == m.id)
                .map(|(k, _)| k.clone())
                .unwrap_or_default()
        };
        assert!(!key.is_empty());
        let _ = hear(&mut m.owner, 300, &[]).await;
        let _ = hear(&mut m.ana, 300, &[]).await;
        // First heard: told (nothing was known of it).
        crate::table_initiative::board_saved(&m.r.server, &key, "Numerados.canvas", &|| None);
        let heard = hear(&mut m.owner, 400, &[]).await;
        assert_eq!(events(&heard, "table-initiative").len(), 1, "{heard:?}");
        // The same numbers again: nobody.
        crate::table_initiative::board_saved(&m.r.server, &key, "Numerados.canvas", &|| None);
        let heard = hear(&mut m.owner, 400, &[]).await;
        assert!(events(&heard, "table-initiative").is_empty(), "{heard:?}");
        // g4 given the number 4 it was counted: nobody told.
        let same = NUMBERED.replace(
            r#""name":"Goblin"}}}
],"#,
            r#""name":"Goblin","number":4}}}
],"#,
        );
        let read = m
            .owner
            .call("read_text", json!({ "path": "Numerados.canvas" }))
            .await;
        let wrote = m
            .owner
            .call(
                "write_text",
                json!({ "path": "Numerados.canvas", "text": same, "revision": read["ok"]["revision"] }),
            )
            .await;
        assert!(wrote.get("ok").is_some(), "{wrote}");
        let _ = hear(&mut m.owner, 300, &[]).await;
        crate::table_initiative::board_saved(&m.r.server, &key, "Numerados.canvas", &|| None);
        let heard = hear(&mut m.owner, 400, &[]).await;
        assert!(events(&heard, "table-initiative").is_empty(), "{heard:?}");
        // g4 given another number, 7: told to him, not to her.
        let stored = NUMBERED.replace(
            r#""name":"Goblin"}}}
],"#,
            r#""name":"Goblin","number":7}}}
],"#,
        );
        assert_ne!(stored, NUMBERED);
        let read = m
            .owner
            .call("read_text", json!({ "path": "Numerados.canvas" }))
            .await;
        let wrote = m
            .owner
            .call(
                "write_text",
                json!({ "path": "Numerados.canvas", "text": stored, "revision": read["ok"]["revision"] }),
            )
            .await;
        assert!(wrote.get("ok").is_some(), "{wrote}");
        let _ = hear(&mut m.owner, 300, &[]).await;
        let _ = hear(&mut m.ana, 300, &[]).await;
        crate::table_initiative::board_saved(&m.r.server, &key, "Numerados.canvas", &|| None);
        let heard = hear(&mut m.owner, 400, &[]).await;
        assert_eq!(events(&heard, "table-initiative").len(), 1, "{heard:?}");
        let heard = hear(&mut m.ana, 400, &[]).await;
        assert!(events(&heard, "table-initiative").is_empty(), "{heard:?}");
        let gm = m.owner.call("table_initiative", json!({})).await;
        assert_eq!(names(&gm), ["Aberta 7"], "{gm}");
        // A board no entry names: one query, nobody told.
        crate::table_initiative::board_saved(&m.r.server, &key, "Fichas.canvas", &|| None);
        let heard = hear(&mut m.owner, 400, &[]).await;
        assert!(events(&heard, "table-initiative").is_empty(), "{heard:?}");
    });
}

/// Longer than the quiet a room waits for before it saves (`collab::QUIET`),
/// in milliseconds.
const SAVED: u64 = 1600;

/// The game master's window writes `id` as `change` leaves it, then the
/// board's file, as it does a moment after, and the room saves it.
async fn board(m: &mut Mesa, gm: &yrs::Doc, id: &str, version: i64, change: impl Fn(&mut Value)) {
    use crate::tests_board_players::{Copy, PATH, canvas_of, edited, hear, send, sv};
    let mut e = crate::collab_board::elements(gm)[id].clone();
    change(&mut e["customData"]["canvas"]["verso"]);
    let put = crate::collab_board::tests::put(gm, id, version, 60, &e);
    let counted = edited(gm, version);
    let both = yrs::merge_updates_v1([put.as_slice(), counted.as_slice()]).unwrap();
    let (sent, _) = send(&mut m.owner, &both, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    let file = json!({ "path": PATH, "at": sv(gm), "json": canvas_of(gm).to_string() });
    let r = m.owner.call("collab_canvas", file).await;
    assert!(r.get("ok").is_some(), "{r}");
    // The room saves, and says so in the document: his window has it too.
    Copy::take_into(gm, &hear(&mut m.owner, SAVED, &[]).await);
}

/// The play test of 2026-12-22: a goblin hidden with the eye left the
/// players' board and stayed in their list. Its line goes with it, and comes
/// back with it, each time told to who had it on her screen and to nobody
/// else; so with the scene it stands in. Her own character's line stays.
#[test]
fn a_token_hidden_from_the_players_takes_its_line_with_it() {
    block_on(async {
        use crate::tests_board_players::PATH;
        let token = |id: &str, file: &str, x: i64, name: &str| {
            json!({ "id": id, "type": "file", "file": file, "x": x, "y": 70, "width": 70, "height": 70,
                "verso": { "token": { "size": 1, "name": name } } })
        };
        let scene = json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 700, "height": 700,
            "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 70 } } } });
        let (mut m, gm) = crate::tests_board_teleport::staged_with(vec![
            scene,
            token("orc", "Aberta.md", 70, "zqorc"),
            token("vulto", "Barão Zq.md", 210, "zqvulto"),
            token("t-ana", "Livre.md", 350, "Heroína"),
        ])
        .await;
        for t in ["orc", "vulto", "t-ana"] {
            let add = json!({ "kind": "add", "note": null, "board": PATH, "token": t });
            let r = edit(&mut m, add).await;
            let all = r["ok"]["entries"].as_array().unwrap();
            let id = all.last().unwrap()["id"].clone();
            edit(&mut m, json!({ "kind": "show", "id": id, "shown": true })).await;
        }
        let whole = ["zqorc", "zqvulto", "Heroína"];
        for win in [&mut m.ana, &mut m.bia] {
            assert_eq!(names(&win.call("table_initiative", json!({})).await), whole);
            hear(win, 300, &[]).await;
        }
        let secret = |v: &mut Value| v["secret"] = json!(true);
        let open = |v: &mut Value| {
            v.as_object_mut().unwrap().remove("secret");
        };
        // The eye on one the players know by its note, on one they know by
        // its face, and on the scene.
        let steps: [(&str, &[&str], &[&str]); 3] = [
            ("orc", &["zqorc"], &["zqvulto", "Heroína"]),
            ("vulto", &["zqvulto"], &["zqorc", "Heroína"]),
            ("s", &["zqorc", "zqvulto"], &["Heroína"]),
        ];
        for (n, (id, gone, left)) in steps.into_iter().enumerate() {
            let v = 2 + 10 * n as i64;
            board(&mut m, &gm, id, v, secret).await;
            for win in [&mut m.ana, &mut m.bia] {
                let heard = hear(win, 300, gone).await;
                let pings = events(&heard, "table-initiative");
                assert_eq!(pings.len(), 1, "{id}: {heard:?}");
                assert_eq!(pings[0]["payload"], json!({ "table": "" }));
                let list = win.call("table_initiative", json!({})).await;
                assert_eq!(names(&list), left, "{id}: {list}");
            }
            // The game master keeps the line, and reads that they do not.
            let his = m.owner.call("table_initiative", json!({})).await;
            let of = |e: &&Value| e["shown"] == true && e["seen_as"].is_null();
            let all = his["ok"]["entries"].as_array().unwrap();
            assert_eq!(all.len(), 3, "{his}");
            assert_eq!(all.iter().filter(of).count(), gone.len(), "{his}");
            // Ticked or moved while hidden: silence.
            let i = whole.iter().position(|w| gone.contains(w)).unwrap();
            let tick = json!({ "kind": "check", "id": all[i]["id"], "acted": true });
            edit(&mut m, tick).await;
            for win in [&mut m.ana, &mut m.bia] {
                let heard = hear(win, 300, gone).await;
                assert!(events(&heard, "table-initiative").is_empty(), "{heard:?}");
            }
            board(&mut m, &gm, id, v + 1, open).await;
            for win in [&mut m.ana, &mut m.bia] {
                let heard = hear(win, 300, &[]).await;
                assert_eq!(events(&heard, "table-initiative").len(), 1, "{heard:?}");
                let list = win.call("table_initiative", json!({})).await;
                assert_eq!(names(&list), whole, "{id}");
            }
        }
        // Her own character hidden: her line stays hers.
        board(&mut m, &gm, "t-ana", 40, secret).await;
        let list = m.ana.call("table_initiative", json!({})).await;
        assert_eq!(names(&list), whole);
    });
}
