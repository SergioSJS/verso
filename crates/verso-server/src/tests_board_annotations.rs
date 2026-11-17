// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Players' annotations inside a scene (ADR 0121 step T10b, Status 17),
//! against a real server: Ana and Bia edit the board; Ana also reads the
//! note "Barão Zq", hidden from Bia. Each adds drawings and a note's card
//! inside the scene; the server stamps the author from the session and
//! never tells a player whose anything is; any table player changes or
//! deletes any player's annotation (T10c), the game master anything; the pause and the game master's
//! switch refuse them; a card is shown to each viewer only if that viewer
//! reads its note — title included. A canary per write path of item 5's
//! table.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use verso_core::board_move::PAUSED;
use yrs::Doc;

use crate::access::{Level, NodeSet};
use crate::board_annotate::{NOT_AN_ANNOTATION, NOT_PLAYERS};
use crate::board_sight::{GM_KEYS, INSIDE};
use crate::collab_board::{self, tests::put};
use crate::tests_board_players::{
    Copy, PATH, access, canvas_of, disk, edited, exchange, hear, join, refused, seeded, send, sv,
};
use crate::tests_campaign::{Mesa, mesa};

/// The hidden note's name and its words: never told Bia.
pub(crate) const BARAO: &str = "Barão Zq";

fn scene(annotate: Option<bool>) -> Value {
    let mut s = json!({ "version": 1, "grid": { "type": "square", "size": 70 } });
    if annotate == Some(false) {
        s["annotate"] = json!("off");
    }
    json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 700, "height": 700,
        "verso": { "scene": s } })
}

fn map_node() -> Value {
    json!({ "id": "m", "type": "file", "file": "Anexos/aberto.png", "x": 0, "y": 0, "width": 700, "height": 700,
        "verso": { "map": true } })
}

fn file() -> String {
    json!({ "nodes": [scene(None), map_node()], "edges": [], "verso": { "version": 1, "drawing": [] } })
        .to_string()
}

pub(crate) fn frame(annotate: Option<bool>) -> Value {
    json!({ "type": "frame", "x": 0, "y": 0, "width": 700, "height": 700, "name": "Cripta",
        "index": "a0", "customData": { "canvas": scene(annotate) } })
}

/// The table: Ana and Bia edit the board; Ana reads the hidden note; the
/// game master's window draws the board into its room.
pub(crate) async fn staged() -> (Mesa, Doc) {
    let mut m = mesa().await;
    let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
    access(&m, &[(&ana_id, Level::Edit), (&bia_id, Level::Edit)]);
    let barao = NodeSet {
        whole: Level::None,
        rows: [(ana_id, Level::See)].into_iter().collect(),
    };
    m.r.server
        .db
        .access_put(&m.id, &format!("{BARAO}.md"), barao)
        .unwrap();
    crate::campaign::forget(&m.r.server, &m.id);
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(file()) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let (_, copy, _) = join(&mut m.owner, &[]).await;
    let map = json!({ "type": "embeddable", "x": 0, "y": 0, "width": 700, "height": 700, "index": "a1",
        "frameId": "s", "link": "https://verso.invalid/board-node", "customData": { "canvas": map_node() } });
    let updates = [
        put(&copy.doc, "s", 1, 5, &frame(None)),
        put(&copy.doc, "m", 1, 5, &map),
        seeded(&copy.doc),
    ];
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    (m, copy.doc)
}

pub(crate) fn stroke(x: i64) -> Value {
    json!({ "type": "freedraw", "x": x, "y": 100, "width": 40, "height": 30, "index": "b0",
        "points": [[0, 0], [20, 15], [40, 30]] })
}

pub(crate) fn note_card(file: &str) -> Value {
    json!({ "type": "embeddable", "x": 100, "y": 400, "width": 200, "height": 100, "index": "b1",
        "link": "https://verso.invalid/board-node",
        "customData": { "canvas": { "id": "card", "type": "file", "file": file,
            "x": 100, "y": 400, "width": 200, "height": 100 } } })
}

/// A put of `e` as `id` at `version` in the window's copy, with its count.
pub(crate) fn drawn(doc: &Doc, id: &str, e: &Value, version: i64) -> Vec<u8> {
    let mut e = e.clone();
    e["id"] = json!(id);
    let u = put(doc, id, version, 40 + version, &e);
    yrs::merge_updates_v1([u.as_slice(), edited(doc, version).as_slice()]).unwrap()
}

/// An edit of `id`, as its window holds it, by `f`, at `version`.
pub(crate) fn changed(c: &Copy, id: &str, version: i64, f: impl Fn(&mut Value)) -> Vec<u8> {
    let mut e = c
        .element(id)
        .unwrap_or_else(|| panic!("{id} not in the copy"));
    f(&mut e);
    drawn(&c.doc, id, &e, version)
}

/// Tried as a window makes it after a refusal: the room's state anew first.
pub(crate) async fn attempt(
    win: &mut crate::tests_campaign::Win,
    canaries: &[&str],
    make: impl Fn(&Copy) -> Vec<u8>,
) -> Value {
    let (_, c, _) = join(win, canaries).await;
    send(win, &make(&c), canaries).await.0
}

pub(crate) fn said(v: &Value) -> &str {
    v["err"]["message"].as_str().unwrap_or_default()
}

/// The game master's copy of the room, after what it heard.
pub(crate) async fn gm_heard(m: &mut Mesa, gm: &Doc) -> std::collections::HashMap<String, Value> {
    let heard = hear(&mut m.owner, 300, &[]).await;
    Copy::take_into(gm, &heard);
    collab_board::elements(gm).into_iter().collect()
}

pub(crate) fn author(e: &Value) -> Option<&str> {
    crate::board_annotate::author_of(e)
}

pub(crate) async fn pause(m: &mut Mesa, paused: bool) {
    let r = m
        .owner
        .call(
            "table_pause_set",
            json!({ "board": PATH, "scene": "s", "paused": paused }),
        )
        .await;
    assert!(r.get("ok").is_some(), "{r}");
}

/// The game master's switch, written on the scene's node in his window.
pub(crate) async fn switch(m: &mut Mesa, gm: &Doc, on: bool, version: i64) {
    let (got, _) = send(
        &mut m.owner,
        &put(gm, "s", version, 70 + version, &frame(Some(on))),
        &[],
    )
    .await;
    assert!(got.get("ok").is_some(), "{got}");
}

#[test]
fn a_player_annotates_inside_a_scene_and_any_player_changes_it_but_not_the_game_masters() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
        // Neither is ever told whose anything is; Bia never the hidden note.
        let to_ana: &[&str] = &[&ana_id, &bia_id];
        let to_bia: &[&str] = &[&ana_id, &bia_id, BARAO, "zqbody"];
        let (joined, ana, _) = join(&mut m.ana, to_ana).await;
        assert_eq!(joined["ok"]["read_only"], false, "{joined}");

        // Ana draws a stroke and lays a card of the note she reads: taken,
        // the game master holds each with her account as its author.
        let (got, _) = send(&mut m.ana, &drawn(&ana.doc, "a1", &stroke(100), 1), to_ana).await;
        assert!(got.get("ok").is_some(), "{got}");
        let (got, _) = send(
            &mut m.ana,
            &drawn(&ana.doc, "card", &note_card(&format!("{BARAO}.md")), 2),
            to_ana,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let held = gm_heard(&mut m, &gm).await;
        assert_eq!(author(&held["a1"]), Some(ana_id.as_str()));
        assert_eq!(author(&held["card"]), Some(ana_id.as_str()));

        // Bia sees the stroke, and the card only as a locked marker: never
        // its note's name (her canaries fail the test if it reaches her).
        let (_, bia, _) = join(&mut m.bia, to_bia).await;
        assert!(bia.element("a1").is_some());
        let marker = bia.element("card").expect("the card's place, locked");
        assert!(!marker.to_string().contains("Barão"), "{marker}");

        // Bia moves Ana's stroke: the players' annotations are free among
        // the table's players (T10c), and it keeps its author. The map is
        // the game master's.
        let got = attempt(&mut m.bia, to_bia, |c| {
            changed(c, "a1", 2, |e| e["x"] = json!(300))
        })
        .await;
        assert!(got.get("ok").is_some(), "another's stroke: {got}");
        let held = gm_heard(&mut m, &gm).await;
        assert_eq!(held["a1"]["x"], 300);
        assert_eq!(author(&held["a1"]), Some(ana_id.as_str()));
        let got = attempt(&mut m.bia, to_bia, |c| {
            changed(c, "m", 2, |e| e["x"] = json!(5))
        })
        .await;
        assert_eq!(said(&got), NOT_PLAYERS, "the map: {got}");
        // A picture's card is no annotation.
        let got = attempt(&mut m.bia, to_bia, |c| {
            drawn(&c.doc, "pic", &note_card("Anexos/aberto.png"), 1)
        })
        .await;
        assert_eq!(said(&got), NOT_AN_ANNOTATION, "{got}");
        // Her own stroke: taken, and Bia's alone.
        let got = attempt(&mut m.bia, to_bia, |c| drawn(&c.doc, "b1", &stroke(400), 1)).await;
        assert!(got.get("ok").is_some(), "{got}");

        // Ana moves her stroke (it keeps its author, laid back), and cannot
        // write an author herself.
        let got = attempt(&mut m.ana, to_ana, |c| {
            changed(c, "a1", 3, |e| e["x"] = json!(160))
        })
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let held = gm_heard(&mut m, &gm).await;
        assert_eq!(held["a1"]["x"], 160);
        assert_eq!(author(&held["a1"]), Some(ana_id.as_str()));
        let got = attempt(&mut m.ana, to_ana, |c| {
            let mut s = stroke(200);
            s["customData"] = json!({ "verso": { "by": "zqforged" } });
            drawn(&c.doc, "a2", &s, 1)
        })
        .await;
        assert_eq!(said(&got), GM_KEYS, "{got}");
        let got = attempt(&mut m.ana, to_ana, |c| {
            changed(c, "b1", 2, |e| e["x"] = json!(410))
        })
        .await;
        assert!(got.get("ok").is_some(), "Bia's, free (T10c): {got}");

        // The pause refuses an annotation as it refuses a move.
        pause(&mut m, true).await;
        let got = attempt(&mut m.ana, to_ana, |c| drawn(&c.doc, "a3", &stroke(220), 1)).await;
        assert_eq!(said(&got), PAUSED, "{got}");
        pause(&mut m, false).await;

        // The game master's switch off: T10's refusal, her own stroke too.
        switch(&mut m, &gm, false, 2).await;
        let got = attempt(&mut m.ana, to_ana, |c| drawn(&c.doc, "a3", &stroke(220), 1)).await;
        assert_eq!(said(&got), INSIDE, "{got}");
        let got = attempt(&mut m.ana, to_ana, |c| {
            changed(c, "a1", 4, |e| e["x"] = json!(180))
        })
        .await;
        assert_eq!(said(&got), INSIDE, "{got}");
        // The switch is told her window (a scene's public key).
        let (_, ana, _) = join(&mut m.ana, to_ana).await;
        assert_eq!(
            ana.element("s").unwrap()["customData"]["canvas"]["verso"]["scene"]["annotate"],
            "off"
        );
        switch(&mut m, &gm, true, 3).await;
        let got = attempt(&mut m.ana, to_ana, |c| drawn(&c.doc, "a3", &stroke(220), 1)).await;
        assert!(got.get("ok").is_some(), "{got}");

        // The game master clears the players' annotations: his deletes are
        // not judged.
        let held = gm_heard(&mut m, &gm).await;
        for (i, id) in ["a1", "b1", "a3", "card"].iter().enumerate() {
            let mut e = held[*id].clone();
            e["isDeleted"] = json!(true);
            let v = 20 + i64::try_from(i).unwrap();
            let (got, _) = send(&mut m.owner, &put(&gm, id, v, v, &e), &[]).await;
            assert!(got.get("ok").is_some(), "{id}: {got}");
        }
    });
}

#[test]
fn a_card_is_served_each_viewer_only_if_she_reads_its_note_on_every_read_path() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
        let to_bia: &[&str] = &[&ana_id, &bia_id, BARAO, "zqbody"];
        let (_, ana, _) = join(&mut m.ana, &[&ana_id]).await;
        let (got, _) = send(
            &mut m.ana,
            &drawn(&ana.doc, "card", &note_card(&format!("{BARAO}.md")), 1),
            &[&ana_id],
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        // The game master's window writes the file of the room.
        let held = gm_heard(&mut m, &gm).await;
        assert_eq!(author(&held["card"]), Some(ana_id.as_str()));
        let mut file = canvas_of(&gm);
        file["nodes"]
            .as_array_mut()
            .unwrap()
            .sort_by_key(|n| n["id"] != "s");
        let (saved, _) = exchange(
            &mut m.owner,
            "collab_canvas",
            json!({ "path": PATH, "at": sv(&gm), "json": file.to_string() }),
            &[],
        )
        .await;
        assert!(saved.get("ok").is_some(), "{saved}");
        let mut on_disk = Value::Null;
        for _ in 0..40 {
            on_disk = disk(&mut m).await;
            if on_disk.to_string().contains("\"card\"") {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        assert!(
            on_disk.to_string().contains(&ana_id),
            "the author kept: {on_disk}"
        );

        // Bia who edits: her shadow (a locked marker) and the file she reads.
        let (_, bia, _) = join(&mut m.bia, to_bia).await;
        assert!(bia.element("card").is_some());
        let read = m.bia.call("read_text", json!({ "path": PATH })).await;
        crate::tests_board_players::clean("Bia's read_text", &read.to_string(), to_bia);
        // Bia who only sees the board: her read-only shadow, the same.
        access(&m, &[(&ana_id, Level::Edit), (&bia_id, Level::See)]);
        // Her window leaves the shadow it edited in and comes back as a reader.
        let left = m.bia.call("collab_leave", json!({ "path": PATH })).await;
        assert!(left.get("ok").is_some(), "{left}");
        let (joined, bia, _) = join(&mut m.bia, to_bia).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        assert!(!bia.has_text("Barão"));
        let read = m.bia.call("read_text", json!({ "path": PATH })).await;
        crate::tests_board_players::clean("Bia's read_text as a reader", &read.to_string(), to_bia);
        // Ana reads it: the card whole, but never its author.
        let read = m.ana.call("read_text", json!({ "path": PATH })).await;
        let text = read["ok"]["text"].as_str().unwrap();
        assert!(text.contains(BARAO), "{text}");
        assert!(!text.contains(&ana_id), "{text}");
    });
}

#[test]
fn every_write_path_of_an_annotation_ends_in_the_rooms_judge() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
        let none: &[&str] = &[&ana_id, &bia_id];
        let (_, ana, _) = join(&mut m.ana, none).await;

        // An offline device's stroke, made before the pause and sent while
        // it holds: judged at arrival, refused; made while the switch was
        // off and sent once it is on: taken.
        let late = drawn(&ana.doc, "late", &stroke(100), 1);
        pause(&mut m, true).await;
        let (got, _) = send(&mut m.ana, &late, none).await;
        assert_eq!(said(&got), PAUSED, "{got}");
        pause(&mut m, false).await;
        switch(&mut m, &gm, false, 2).await;
        let (_, ana, _) = join(&mut m.ana, none).await;
        let held = drawn(&ana.doc, "late", &stroke(100), 1);
        switch(&mut m, &gm, true, 3).await;
        let (got, _) = send(&mut m.ana, &held, none).await;
        assert!(
            got.get("ok").is_some(),
            "arriving with the switch on: {got}"
        );

        // The whole file, by her window, her device or her history: a board
        // is never written whole by a player (ADR 0113 H).
        let mut whole = disk(&mut m).await;
        whole["verso"]["drawing"] = json!([stroke(300)]);
        let text = whole.to_string();
        for cmd in ["write_text", "write_board"] {
            let w = m
                .ana
                .call(cmd, json!({ "path": PATH, "text": text, "revision": "x" }))
                .await;
            assert!(w.get("err").is_some(), "{cmd}: {w}");
        }
        let w = m
            .ana
            .call(
                "history_restore",
                json!({ "path": PATH, "id": "0", "revision": "x" }),
            )
            .await;
        assert!(w.get("err").is_some(), "history_restore: {w}");

        // Bia's stroke, in the room.
        let (_, bia, _) = join(&mut m.bia, none).await;
        let (got, _) = send(&mut m.bia, &drawn(&bia.doc, "b1", &stroke(400), 1), none).await;
        assert!(got.get("ok").is_some(), "{got}");

        // The file her window makes, the game master away: her stroke and
        // Bia's as the room has them, with their authors; a change of Bia's
        // the room never took is not written.
        let left = m.owner.call("collab_leave", json!({ "path": PATH })).await;
        assert!(left.get("ok").is_some(), "{left}");
        let (_, ana, _) = join(&mut m.ana, none).await;
        let mut theirs = canvas_of(&ana.doc);
        let drawing = theirs["verso"]["drawing"].as_array_mut().unwrap();
        let b = drawing.iter_mut().find(|d| d["id"] == "b1").unwrap();
        b["x"] = json!(600);
        let (got, _) = exchange(
            &mut m.ana,
            "collab_canvas",
            json!({ "path": PATH, "at": sv(&ana.doc), "json": theirs.to_string() }),
            none,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let mut written = Value::Null;
        for _ in 0..40 {
            written = disk(&mut m).await;
            if written["verso"]["drawing"]
                .as_array()
                .is_some_and(|d| d.len() == 2)
            {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        let by_id = |id: &str| {
            written["verso"]["drawing"]
                .as_array()
                .unwrap()
                .iter()
                .find(|d| d["id"] == id)
                .cloned()
                .unwrap_or_else(|| panic!("{id} not written: {written}"))
        };
        assert_eq!(author(&by_id("late")), Some(ana_id.as_str()));
        assert_eq!(author(&by_id("b1")), Some(bia_id.as_str()));
        assert_eq!(by_id("b1")["x"], 400, "Bia's as the room took it");

        // A change inside the scene the room never took (the map moved):
        // the file is refused whole, said to her window.
        let (_, ana, _) = join(&mut m.ana, none).await;
        let mut theirs = canvas_of(&ana.doc);
        let map = theirs["nodes"]
            .as_array_mut()
            .unwrap()
            .iter_mut()
            .find(|n| n["id"] == "m")
            .unwrap();
        map["x"] = json!(30);
        let (got, _) = exchange(
            &mut m.ana,
            "collab_canvas",
            json!({ "path": PATH, "at": sv(&ana.doc), "json": theirs.to_string() }),
            none,
        )
        .await;
        assert!(refused(&got), "{got}");

        // One who only sees the board annotates too (T10c): her stroke in
        // the room; through her file, only what the room took.
        access(&m, &[(&ana_id, Level::Edit), (&bia_id, Level::See)]);
        // Her window leaves the shadow it edited in and comes back as a reader.
        let left = m.bia.call("collab_leave", json!({ "path": PATH })).await;
        assert!(left.get("ok").is_some(), "{left}");
        let (joined, bia, _) = join(&mut m.bia, none).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        let (got, _) = send(&mut m.bia, &drawn(&bia.doc, "b2", &stroke(500), 1), none).await;
        assert!(got.get("ok").is_some(), "{got}");
        let (_, bia, _) = join(&mut m.bia, none).await;
        let mut theirs = canvas_of(&bia.doc);
        theirs["verso"]["drawing"]
            .as_array_mut()
            .unwrap()
            .push(json!({ "id": "b3", "type": "freedraw", "x": 500, "y": 100, "width": 10, "height": 10, "points": [[0,0],[10,10]] }));
        let (got, _) = exchange(
            &mut m.bia,
            "collab_canvas",
            json!({ "path": PATH, "at": sv(&bia.doc), "json": theirs.to_string() }),
            none,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let mut written = Value::Null;
        for _ in 0..40 {
            written = disk(&mut m).await;
            if written.to_string().contains("\"b2\"") {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        let b2 = written["verso"]["drawing"]
            .as_array()
            .and_then(|d| d.iter().find(|e| e["id"] == "b2"))
            .unwrap_or_else(|| panic!("her stroke, as the room took it: {written}"));
        assert_eq!(author(b2), Some(bia_id.as_str()));
        assert!(!written.to_string().contains("\"b3\""), "{written}");
    });
}
