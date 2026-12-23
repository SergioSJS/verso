// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A teleport to another board, against a real server: her move onto a
//! point of the hall (`Quadro.canvas`) that leads to the Torre
//! (`Torre.canvas`) takes her token off the hall and onto the Torre's file,
//! at its size in the Torre's cells, and her window is told where; a paused
//! far scene refuses a shown point naming it; a point to a board she is not
//! served, hidden or shown, is a plain move — and nothing of that board
//! ever reaches her (the leak canaries). Then the
//! crashes: a token on both boards loses the copy it left, one on neither is
//! given to the far board again from its row, a busy far room changes
//! nothing — never a token lost.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use verso_core::board_move::PAUSED_THERE;

use super::*;
use crate::access::{Level, NodeSet};
use crate::collab_board;
use crate::tests_board_players::{Copy, join, send};
use crate::tests_board_teleport::{moved, staged_with};
use crate::tests_campaign::{Mesa, Win};

/// Never told a player: where a point leads, the board it names (a point's
/// `board`, after its `at` as the projection sorts keys), the board she is
/// not served (its name, its scene, its point).
const LEAKS: &[&str] = &["zqtp", "zqs", "\"to\":", "],\"board\":", "Segredo", "Cofre"];

const TORRE: &str = "Torre.canvas";
const SEGREDO: &str = "Zq Segredo.canvas";

fn group(id: &str, label: &str, (x, size): (i64, i64), side: i64, points: &Value) -> Value {
    json!({ "id": id, "type": "group", "label": label, "x": x, "y": 0, "width": side, "height": side,
        "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": size },
            "teleports": points } } })
}

/// The hall, its points leading to the two other boards, and her token.
fn hall() -> Vec<Value> {
    vec![
        group(
            "s",
            "Salão",
            (0, 70),
            700,
            &json!([
                { "id": "tp-go", "at": [105, 105], "to": "tp-t1", "board": TORRE, "shown": true },
                { "id": "zqtp-hid", "at": [245, 105], "to": "tp-t1", "board": TORRE },
                { "id": "tp-pause", "at": [105, 385], "to": "tp-p1", "board": TORRE, "shown": true },
                { "id": "zqtp-sec", "at": [105, 525], "to": "zqtp-s1", "board": SEGREDO },
                { "id": "tp-sec", "at": [385, 525], "to": "zqtp-s1", "board": SEGREDO, "shown": true }
            ]),
        ),
        json!({ "id": "t-ana", "type": "file", "file": "Livre.md", "x": 70, "y": 140, "width": 70, "height": 70,
            "verso": { "token": { "size": 1, "name": "Heroína" } } }),
    ]
}

fn board_text(nodes: Vec<Value>) -> String {
    json!({ "nodes": nodes, "edges": [], "verso": { "version": 1 } }).to_string()
}

async fn make(win: &mut Win, path: &str, text: &str) {
    let made = win
        .call(
            "create_file",
            json!({ "path": path, "base64": STANDARD.encode(text) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
}

/// The table: the hall staged (Ana moves her token), the Torre (cells of
/// 210, and a Topo the game master may pause) served to the players, the
/// Segredo served to none.
async fn table() -> (Mesa, yrs::Doc) {
    table_of(|_| ()).await
}

/// The same, the Torre's cards as `change` leaves them.
async fn table_of(change: impl Fn(&mut Vec<Value>)) -> (Mesa, yrs::Doc) {
    let (mut m, gm) = staged_with(hall()).await;
    let mut torre = vec![
        group(
            "torre",
            "Torre",
            (0, 210),
            1050,
            &json!([{ "id": "tp-t1", "at": [315, 315] }]),
        ),
        group(
            "topo",
            "Topo",
            (2000, 70),
            700,
            &json!([{ "id": "tp-p1", "at": [105, 105] }]),
        ),
    ];
    change(&mut torre);
    make(&mut m.owner, TORRE, &board_text(torre)).await;
    let segredo = board_text(vec![group(
        "zqs",
        "Zq Cofre",
        (0, 70),
        700,
        &json!([{ "id": "zqtp-s1", "at": [105, 105] }]),
    )]);
    make(&mut m.owner, SEGREDO, &segredo).await;
    let seen = NodeSet {
        whole: Level::See,
        rows: std::collections::BTreeMap::new(),
    };
    m.r.server.db.access_put(&m.id, TORRE, seen).unwrap();
    crate::campaign::forget(&m.r.server, &m.id);
    (m, gm)
}

async fn read(win: &mut Win, path: &str) -> Value {
    let r = win.call("read_text", json!({ "path": path })).await;
    serde_json::from_str(r["ok"]["text"].as_str().unwrap_or("{}")).unwrap()
}

fn card<'a>(board: &'a Value, id: &str) -> Option<&'a Value> {
    board["nodes"]
        .as_array()?
        .iter()
        .find(|n| n["id"].as_str() == Some(id))
}

/// Her move of her token to (x, y), at `version`, from her copy now.
async fn go(win: &mut Win, to: (i64, i64), version: i64) -> (Value, Vec<Value>, Copy) {
    let (_, c, _) = join(win, LEAKS).await;
    let (got, events) = send(win, &moved(&c, "t-ana", to, version), LEAKS).await;
    let mut events = events;
    events.extend(crate::tests_board_players::hear(win, 300, LEAKS).await);
    c.take(&events);
    (got, events, c)
}

fn told(events: &[Value]) -> Option<&Value> {
    events
        .iter()
        .find(|e| e["event"] == "board-teleport")
        .map(|e| &e["payload"])
}

async fn gm_token(m: &mut Mesa, gm: &yrs::Doc) -> Value {
    let heard = crate::tests_board_players::hear(&mut m.owner, 300, &[]).await;
    Copy::take_into(gm, &heard);
    collab_board::elements(gm)["t-ana"].clone()
}

#[test]
fn her_token_leaves_the_hall_for_the_torre_at_its_cells_there_and_her_window_follows() {
    crate::tests::block_on(async {
        let (mut m, gm) = table().await;
        // She is served the shown points cut to id, place, shown: never
        // the board they name nor where they lead (LEAKS on every frame).
        let (_, ana, _) = join(&mut m.ana, LEAKS).await;
        let pts = &ana.element("s").unwrap()["customData"]["canvas"]["verso"]["scene"]["teleports"];
        assert_eq!(pts.as_array().map(Vec::len), Some(3), "{pts}");

        let (got, events, mine) = go(&mut m.ana, (70, 70), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        // Gone from the hall, for the game master's room and her window.
        assert_eq!(gm_token(&mut m, &gm).await["isDeleted"], true);
        assert_eq!(
            mine.element("t-ana").map(|e| e["isDeleted"].clone()),
            Some(json!(true))
        );
        // On the Torre's file, at a cell of 210 centred on the far point
        // (315, 315): 210..420, her note and size kept.
        let torre = read(&mut m.owner, TORRE).await;
        let t = card(&torre, "t-ana").expect("the token on the Torre");
        assert_eq!(
            [&t["x"], &t["y"], &t["width"], &t["height"]],
            [&json!(210), &json!(210), &json!(210), &json!(210)]
        );
        assert_eq!(t["file"], "Livre.md");
        assert_eq!(t["verso"]["token"]["size"], 1);
        // Her windows are told where it went: the Torre's scene, her box.
        let p = told(&events).expect("her window told");
        assert_eq!(p["board"], TORRE);
        assert_eq!(p["scene"], "torre");
        // `[x, y, width, height]`, as the contract documents `TableSummon.rect`.
        assert_eq!(p["rect"], json!([210.0, 210.0, 210.0, 210.0]));
        // The Torre's file is still a board Obsidian reads: one card more.
        assert_eq!(torre["nodes"].as_array().map(Vec::len), Some(3));
    });
}

/// Somebody of the party stands on the far point: she lands beside. One the
/// game master hides there is landed on, and she is told nothing of it.
#[test]
fn on_the_far_board_she_lands_beside_who_she_sees_and_over_who_is_hidden() {
    crate::tests::block_on(async {
        for hidden in [false, true] {
            let (mut m, gm) = table_of(|cards| {
                let mut t = json!({ "id": "zqtp-orc", "type": "file", "file": "Livre.md",
                    "x": 210, "y": 210, "width": 210, "height": 210,
                    "verso": { "token": { "size": 1, "name": "x" } } });
                if hidden {
                    t["verso"]["secret"] = json!(true);
                }
                cards.push(t);
            })
            .await;
            let (_, c, _) = join(&mut m.ana, LEAKS).await;
            let (got, events) = send(&mut m.ana, &moved(&c, "t-ana", (70, 70), 2), LEAKS).await;
            assert!(got.get("ok").is_some(), "{got}");
            let mut events = events;
            events.extend(crate::tests_board_players::hear(&mut m.ana, 300, LEAKS).await);
            assert_eq!(gm_token(&mut m, &gm).await["isDeleted"], true);
            let torre = read(&mut m.owner, TORRE).await;
            let t = card(&torre, "t-ana").expect("the token on the Torre");
            assert_eq!(
                (t["x"] == json!(210) && t["y"] == json!(210)),
                hidden,
                "{t}"
            );
            assert_eq!(
                told(&events).expect("told")["rect"][0].as_f64(),
                t["x"].as_f64()
            );
        }
    });
}

/// No room for her token at the far point, on another board: the shown
/// point says so, and the token stays where it was, on one board alone.
#[test]
fn with_no_room_on_the_far_board_the_token_stays_and_is_told_why() {
    crate::tests::block_on(async {
        let (mut m, gm) = table_of(|cards| {
            // A scene smaller than a cell of hers.
            cards[0]["width"] = json!(330);
            cards[0]["height"] = json!(100);
            cards[0]["verso"]["scene"]["teleports"] = json!([{ "id": "tp-t1", "at": [165, 50] }]);
        })
        .await;
        let (got, events, _) = go(&mut m.ana, (70, 70), 2).await;
        assert_eq!(
            got["err"]["message"].as_str(),
            Some(verso_core::board_move::NO_ROOM),
            "{got}"
        );
        assert!(told(&events).is_none());
        let t = gm_token(&mut m, &gm).await;
        assert_eq!((t["x"].clone(), t["y"].clone()), (json!(70), json!(140)));
        assert!(card(&read(&mut m.owner, TORRE).await, "t-ana").is_none());
        // The hidden one: an ordinary square.
        let (got, events, _) = go(&mut m.ana, (210, 70), 3).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert!(told(&events).is_none());
        let t = gm_token(&mut m, &gm).await;
        assert_eq!((t["x"].clone(), t["y"].clone()), (json!(210), json!(70)));
    });
}

#[test]
fn a_hidden_point_to_another_board_teleports_too() {
    crate::tests::block_on(async {
        let (mut m, gm) = table().await;
        let (got, events, _) = go(&mut m.ana, (210, 70), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert!(told(&events).is_some());
        assert_eq!(gm_token(&mut m, &gm).await["isDeleted"], true);
        assert!(card(&read(&mut m.owner, TORRE).await, "t-ana").is_some());
    });
}

#[test]
fn a_paused_far_scene_refuses_a_shown_point_by_its_name_and_the_token_stays() {
    crate::tests::block_on(async {
        let (mut m, gm) = table().await;
        let r = m
            .owner
            .call(
                "table_pause_set",
                json!({ "board": TORRE, "scene": "topo", "paused": true }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let (got, events, _) = go(&mut m.ana, (70, 350), 2).await;
        assert_eq!(
            got["err"]["message"].as_str(),
            Some(format!("{PAUSED_THERE}topo\nTopo").as_str()),
            "{got}"
        );
        assert!(told(&events).is_none());
        let t = gm_token(&mut m, &gm).await;
        assert_eq!((t["x"].clone(), t["y"].clone()), (json!(70), json!(140)));
        assert!(card(&read(&mut m.owner, TORRE).await, "t-ana").is_none());
    });
}

/// The leak canary of the far board (BLOCKING): a point to a board she is
/// not served, hidden or shown, is a plain move onto its square — and not a
/// byte of that board in any answer or event (`go` looks for it).
#[test]
fn a_board_she_is_not_served_is_never_reached_nor_named() {
    crate::tests::block_on(async {
        let (mut m, gm) = table().await;
        let (got, events, _) = go(&mut m.ana, (70, 490), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert!(told(&events).is_none());
        let t = gm_token(&mut m, &gm).await;
        assert_eq!((t["x"].clone(), t["y"].clone()), (json!(70), json!(490)));
        assert_ne!(t["isDeleted"], true);
        let (got, events, _) = go(&mut m.ana, (350, 490), 4).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert!(told(&events).is_none());
        let t = gm_token(&mut m, &gm).await;
        assert_eq!((t["x"].clone(), t["y"].clone()), (json!(350), json!(490)));
        assert_ne!(t["isDeleted"], true);
        let segredo = read(&mut m.owner, SEGREDO).await;
        assert!(card(&segredo, "t-ana").is_none(), "{segredo}");
    });
}

// --- Never a token lost -------------------------------------------------

fn key_of(m: &Mesa) -> String {
    verso_service::lock(&m.r.server.keys)
        .iter()
        .find(|(_, f)| **f == m.id)
        .map(|(k, _)| k.clone())
        .unwrap()
}

fn token_card(x: i64) -> Value {
    json!({ "id": "t-x", "type": "file", "file": "Livre.md", "x": x, "y": 0, "width": 70, "height": 70,
        "verso": { "token": { "size": 1 } } })
}

fn scene_b() -> Value {
    group(
        "sb",
        "B",
        (0, 70),
        700,
        &json!([{ "id": "tp-b", "at": [105, 105] }]),
    )
}

/// Two boards as files, no room open: A holding `in_a` tokens, B `in_b`.
async fn boards(in_a: bool, in_b: bool) -> (Mesa, String) {
    let mut m = crate::tests_campaign::mesa().await;
    let a = if in_a { vec![token_card(0)] } else { vec![] };
    let mut b = vec![scene_b()];
    if in_b {
        b.push(token_card(70));
    }
    make(&mut m.owner, "A.canvas", &board_text(a)).await;
    make(&mut m.owner, "B.canvas", &board_text(b)).await;
    let key = key_of(&m);
    (m, key)
}

fn row(at: i64) -> FarMove {
    FarMove {
        token: "t-x".to_owned(),
        from: "A.canvas".to_owned(),
        to: "B.canvas".to_owned(),
        node: token_card(70).to_string(),
        at,
    }
}

fn due(m: &Mesa) -> usize {
    m.r.server.db.far_moves_due(&m.id, i64::MAX).unwrap().len()
}

/// A crash after the far board was given the token and before it left:
/// on both boards. The sweep takes it from the board it left — the far
/// board's copy stays — and the row goes.
#[test]
fn a_token_on_both_boards_after_a_crash_loses_only_the_copy_it_left() {
    crate::tests::block_on(async {
        let (mut m, key) = boards(true, true).await;
        let s = &m.r.server;
        assert!(
            s.db.far_move_put(&m.id, &row(crate::db::now() - 60))
                .unwrap()
        );
        sweep(s, &key, &m.id);
        assert!(card(&read(&mut m.owner, "A.canvas").await, "t-x").is_none());
        assert!(card(&read(&mut m.owner, "B.canvas").await, "t-x").is_some());
        assert_eq!(due(&m), 0);
    });
}

/// A crash after it left and before the far board's room wrote it: on
/// neither file. The sweep gives it to the far board from its row.
#[test]
fn a_token_on_no_board_after_a_crash_is_given_to_the_far_board_again() {
    crate::tests::block_on(async {
        let (mut m, key) = boards(false, false).await;
        let s = &m.r.server;
        assert!(
            s.db.far_move_put(&m.id, &row(crate::db::now() - 60))
                .unwrap()
        );
        sweep(s, &key, &m.id);
        let b = read(&mut m.owner, "B.canvas").await;
        let t = card(&b, "t-x").expect("given again");
        assert_eq!(
            (t["x"].clone(), t["file"].clone()),
            (json!(70), json!("Livre.md"))
        );
        assert_eq!(due(&m), 0);
    });
}

/// A teleport in flight (a row younger than the sweep's wait) is left
/// alone, and one whose token is home and nowhere else is let go.
#[test]
fn the_sweep_leaves_a_teleport_in_flight_and_drops_one_that_never_happened() {
    crate::tests::block_on(async {
        let (mut m, key) = boards(true, false).await;
        let s = &m.r.server;
        assert!(s.db.far_move_put(&m.id, &row(crate::db::now())).unwrap());
        sweep(s, &key, &m.id);
        assert_eq!(due(&m), 1, "in flight: left alone");
        assert!(
            s.db.far_move_put(&m.id, &row(crate::db::now() - 60))
                .unwrap()
        );
        sweep(s, &key, &m.id);
        assert_eq!(due(&m), 0);
        assert!(card(&read(&mut m.owner, "A.canvas").await, "t-x").is_some());
        assert!(card(&read(&mut m.owner, "B.canvas").await, "t-x").is_none());
    });
}

fn going(key: &str, m: &Mesa) -> Going {
    Going {
        key: key.to_owned(),
        folder: m.id.clone(),
        root: String::new(),
        account: m.ana_id.clone(),
        from: "A.canvas".to_owned(),
        to: "B.canvas".to_owned(),
        scene: "sb".to_owned(),
        rect: [70.0, 70.0, 140.0, 140.0],
    }
}

fn element_of(card: &Value) -> Value {
    json!({ "id": "t-x", "type": "embeddable", "x": card["x"], "y": card["y"], "width": 70, "height": 70,
        "version": 3, "versionNonce": 9, "frameId": "s",
        "link": "https://verso.invalid/board-node", "customData": { "canvas": card } })
}

/// Given by its file: the card at its box there, the row kept until a
/// sweep sees it home; given into the far board's open room: an entry
/// there the room counts as an edit (its windows write it); the far room
/// busy: nothing given, nothing changed — the token stays where it was.
#[test]
fn the_far_board_is_given_the_token_by_its_file_or_its_room_and_a_busy_room_gives_nothing() {
    crate::tests::block_on(async {
        let (mut m, key) = boards(true, false).await;
        let s = std::sync::Arc::clone(&m.r.server);
        let e = element_of(&token_card(0));
        assert!(deliver(&s, &going(&key, &m), ("t-x", &e)));
        let b = read(&mut m.owner, "B.canvas").await;
        let t = card(&b, "t-x").expect("on B's file");
        assert_eq!((t["x"].clone(), t["y"].clone()), (json!(70), json!(70)));
        assert_eq!(due(&m), 1);

        // B open in the game master's window: into its room.
        let (m2, key2) = boards(true, false).await;
        let mut owner = m2.owner;
        let joined = owner
            .call("collab_join", json!({ "path": "B.canvas" }))
            .await;
        assert!(joined.get("ok").is_some(), "{joined}");
        let s2 = std::sync::Arc::clone(&m2.r.server);
        let room = s2.rooms.get(&key2, "B.canvas").expect("B's room");
        let g = Going {
            folder: m2.id.clone(),
            ..going(&key2, &m)
        };
        {
            // Busy: held here, the teleport gives nothing.
            let held = room.lock().unwrap();
            assert!(!deliver(&s2, &g, ("t-x", &e)));
            drop(held);
        }
        assert!(deliver(&s2, &g, ("t-x", &e)));
        let r = room.lock().unwrap();
        let (entries, meta) = super::super::super::read_doc(&r.doc).unwrap();
        assert!(alive(&entries, "t-x"));
        let put = latest_of(&entries, "t-x").unwrap();
        assert_eq!(put["frameId"], Value::Null, "no frame of the board it left");
        assert!(
            meta.contains_key(EDIT),
            "counted as an edit: written by its windows"
        );
        assert!(r.waiting());
    });
}

/// Fable 2026-11-21 server I2: a delivery that fails drops its row at once
/// (a later sweep never reads the row as a teleport made); a far board
/// that already holds a card of the token's id (a board made as a copy of
/// this one) is never written over, and the token stays; a row older than
/// [`REPLAY_MOST_S`] is let go, never replayed.
#[test]
fn a_failed_delivery_leaves_no_row_a_copied_card_is_never_replaced_and_an_old_row_is_not_replayed()
{
    crate::tests::block_on(async {
        // The far board's room busy: nothing given, and no row left.
        let (mut m, key) = boards(true, false).await;
        let joined = m
            .owner
            .call("collab_join", json!({ "path": "B.canvas" }))
            .await;
        assert!(joined.get("ok").is_some(), "{joined}");
        let s = std::sync::Arc::clone(&m.r.server);
        let room = s.rooms.get(&key, "B.canvas").expect("B's room");
        let e = element_of(&token_card(0));
        let g = going(&key, &m);
        {
            let held = room.lock().unwrap();
            assert!(!deliver(&s, &g, ("t-x", &e)));
            drop(held);
        }
        assert_eq!(
            s.db.far_moves_due(&m.id, i64::MAX).unwrap().len(),
            0,
            "a failed delivery's row"
        );

        // B made as a copy of A: it holds its own card of the same id.
        let (mut m, key) = boards(true, true).await;
        let s = std::sync::Arc::clone(&m.r.server);
        let mut theirs = token_card(0);
        theirs["x"] = json!(500);
        theirs["verso"]["token"]["name"] = json!("Outro");
        assert!(!deliver(
            &s,
            &going(&key, &m),
            ("t-x", &element_of(&theirs))
        ));
        let b = read(&mut m.owner, "B.canvas").await;
        assert_eq!(card(&b, "t-x").expect("B's own card")["x"], json!(70));
        assert_eq!(due(&m), 0);

        // An old row, on neither file: let go, not given again.
        let (mut m, key) = boards(false, false).await;
        let s = &m.r.server;
        assert!(
            s.db.far_move_put(&m.id, &row(crate::db::now() - REPLAY_MOST_S - 5))
                .unwrap()
        );
        sweep(s, &key, &m.id);
        assert!(card(&read(&mut m.owner, "B.canvas").await, "t-x").is_none());
        assert_eq!(due(&m), 0);
    });
}

#[path = "board_far_alone_tests.rs"]
mod alone;
