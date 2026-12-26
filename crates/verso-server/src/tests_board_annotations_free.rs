// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! ADR 0121 step T10c (Status 17, two decisions of 2026-11-17), against a
//! real server: a table player who only sees the board annotates inside a
//! scene whose switch is on, through her read-only shadow; and the
//! players' annotations are free among the table's players who edit the
//! board — any of them changes, moves or deletes any player's annotation,
//! never the game master's items, the map, the scene's walls or a token —
//! and one who only sees the board changes or deletes only her own (the
//! maintainer, 2026-11-21). Her shadow is a
//! projection: nothing she writes carries what she is not shown, and her
//! edit never writes the cut words of a text card over the ones she is not
//! shown.

use serde_json::{Value, json};
use verso_core::board_move::PAUSED;

use crate::access::Level;
use crate::board_annotate::{NOT_AN_ANNOTATION, NOT_HER_OWN, NOT_PLAYERS};
use crate::board_sight::{INSIDE, TOKEN};
use crate::collab::players::READS_ONLY;
use crate::collab_board::tests::put;
use crate::tests_board_annotations::{
    attempt, author, drawn, gm_heard, note_card, pause, said, staged, stroke, switch,
};
use crate::tests_board_players::{Copy, access, hear, join, send};

/// What Bia, who only sees the board, is never told: whose anything is,
/// the secret block of Ana's text card.
const SECRET: &str = "zqhidden";

/// The secret block of Bia's own text card: kept whole in the room.
const HERS: &str = "zqherown";

/// An edit of `id` as the window holds it, at the version above the one it
/// was shown (a read-only shadow shows versions of its own).
fn bumped(c: &Copy, id: &str, f: impl Fn(&mut Value)) -> Vec<u8> {
    let mut e = c
        .element(id)
        .unwrap_or_else(|| panic!("{id} not in the copy"));
    let v = e["version"].as_i64().unwrap_or(1) + 1;
    f(&mut e);
    drawn(&c.doc, id, &e, v)
}

fn text_card(x: i64) -> Value {
    json!({ "type": "embeddable", "x": x, "y": 300, "width": 200, "height": 100, "index": "b2",
        "link": "https://verso.invalid/board-node",
        "customData": { "canvas": { "id": "words", "type": "text",
            "text": format!("a porta\n> [!secret] {SECRET}\n> do mestre"),
            "x": x, "y": 300, "width": 200, "height": 100 } } })
}

fn token() -> Value {
    json!({ "type": "embeddable", "x": 210, "y": 70, "width": 70, "height": 70, "index": "a2",
        "frameId": "s", "link": "https://verso.invalid/board-node",
        "customData": { "canvas": { "id": "tk", "type": "file", "file": "Aberta.md",
            "x": 210, "y": 70, "width": 70, "height": 70,
            "verso": { "token": { "size": 1, "name": "Aberta", "bar": false } } } } })
}

#[test]
fn a_player_who_only_sees_the_board_annotates_inside_a_scene_and_nothing_else() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
        access(&m, &[(&ana_id, Level::Edit), (&bia_id, Level::See)]);
        // The game master's own drawing inside the scene, one outside it,
        // and a token.
        for (id, e) in [("g1", stroke(500)), ("g2", stroke(2000))] {
            let mut e = e;
            e["id"] = json!(id);
            let (got, _) = send(&mut m.owner, &put(&gm, id, 1, 9, &e), &[]).await;
            assert!(got.get("ok").is_some(), "{got}");
        }
        let mut tk = token();
        tk["id"] = json!("tk");
        let (got, _) = send(&mut m.owner, &put(&gm, "tk", 1, 9, &tk), &[]).await;
        assert!(got.get("ok").is_some(), "{got}");
        let to_ana: &[&str] = &[&ana_id, &bia_id];
        let to_bia: &[&str] = &[&ana_id, &bia_id, SECRET];
        // Ana, who edits, adds a stroke and a text card with a secret block.
        let (_, ana, _) = join(&mut m.ana, to_ana).await;
        let (got, _) = send(&mut m.ana, &drawn(&ana.doc, "a1", &stroke(100), 1), to_ana).await;
        assert!(got.get("ok").is_some(), "{got}");
        let (got, _) = send(
            &mut m.ana,
            &drawn(&ana.doc, "words", &text_card(300), 2),
            to_ana,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");

        // Bia only sees the board: a read-only shadow, and she annotates.
        let (joined, bia, _) = join(&mut m.bia, to_bia).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        let (got, _) = send(&mut m.bia, &drawn(&bia.doc, "r1", &stroke(200), 1), to_bia).await;
        assert!(got.get("ok").is_some(), "her stroke: {got}");
        let held = gm_heard(&mut m, &gm).await;
        assert_eq!(author(&held["r1"]), Some(bia_id.as_str()));
        // A note's card of a note she reads, and a text: annotations too.
        let got = attempt(&mut m.bia, to_bia, |c| {
            drawn(&c.doc, "r2", &note_card("Aberta.md"), 1)
        })
        .await;
        assert!(got.get("ok").is_some(), "her note's card: {got}");

        // Ana's stroke, moved and then deleted by Bia: refused, she changes
        // only her own (the maintainer, 2026-11-21, ADR 0124 fork 3); Ana's
        // stays as it was.
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "a1", |e| e["x"] = json!(140))
        })
        .await;
        assert_eq!(said(&got), NOT_HER_OWN, "Ana's moved: {got}");
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "a1", |e| e["isDeleted"] = json!(true))
        })
        .await;
        assert_eq!(said(&got), NOT_HER_OWN, "Ana's deleted: {got}");
        let held = gm_heard(&mut m, &gm).await;
        assert_eq!(held["a1"]["x"], 100);
        assert_ne!(held["a1"]["isDeleted"], true);
        assert_eq!(author(&held["a1"]), Some(ana_id.as_str()));
        // Her own: moved, then deleted, then back (keeps her as its author).
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "r1", |e| e["x"] = json!(220))
        })
        .await;
        assert!(got.get("ok").is_some(), "hers moved: {got}");
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "r1", |e| e["isDeleted"] = json!(true))
        })
        .await;
        assert!(got.get("ok").is_some(), "hers deleted: {got}");
        let held = gm_heard(&mut m, &gm).await;
        assert_eq!(held["r1"]["isDeleted"], true);
        assert_eq!(author(&held["r1"]), Some(bia_id.as_str()));
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "r1", |e| e["isDeleted"] = json!(false))
        })
        .await;
        assert!(got.get("ok").is_some(), "hers back: {got}");
        // Ana, who edits, changes Bia's: free among those who edit (T10c).
        let (_, ana, _) = join(&mut m.ana, to_ana).await;
        let (got, _) = send(
            &mut m.ana,
            &bumped(&ana, "r1", |e| e["x"] = json!(240)),
            to_ana,
        )
        .await;
        assert!(got.get("ok").is_some(), "Bia's, by Ana: {got}");

        // Ana's text card: Bia is shown it without the secret block; she
        // moves it: refused, not hers; she changes its words: refused,
        // never the cut words over the whole.
        let (_, bia, _) = join(&mut m.bia, to_bia).await;
        assert!(bia.element("words").is_some());
        let (got, _) = send(
            &mut m.bia,
            &bumped(&bia, "words", |e| e["x"] = json!(320)),
            to_bia,
        )
        .await;
        assert_eq!(said(&got), NOT_HER_OWN, "Ana's card moved: {got}");
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "words", |e| {
                e["customData"]["canvas"]["text"] = json!("a porta aberta")
            })
        })
        .await;
        assert_eq!(
            said(&got),
            crate::board_annotate::HELD_WORDS,
            "its words: {got}"
        );
        // Her own text card with a secret block: she moves it, and the room
        // keeps its words whole (cut or not in her copy: they are hers).
        let mut own = text_card(300);
        own["customData"]["canvas"]["id"] = json!("hers");
        own["customData"]["canvas"]["text"] = json!(format!("a chave\n> [!secret] {HERS}\n> dela"));
        let got = attempt(&mut m.bia, to_bia, |c| drawn(&c.doc, "hers", &own, 1)).await;
        assert!(got.get("ok").is_some(), "her card: {got}");
        let (_, bia, _) = join(&mut m.bia, to_bia).await;
        let (got, _) = send(
            &mut m.bia,
            &bumped(&bia, "hers", |e| e["x"] = json!(330)),
            to_bia,
        )
        .await;
        assert!(got.get("ok").is_some(), "her card moved: {got}");
        let held = gm_heard(&mut m, &gm).await;
        assert_eq!(held["hers"]["x"], 330);
        let words = held["hers"]["customData"]["canvas"]["text"]
            .as_str()
            .unwrap();
        assert!(words.contains(HERS), "the words kept whole: {words}");

        // Nothing else of the board: the map, the game master's drawing,
        // the scene (its walls), a token; a picture's card.
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "m", |e| e["x"] = json!(5))
        })
        .await;
        assert_eq!(said(&got), NOT_PLAYERS, "the map: {got}");
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "g1", |e| e["x"] = json!(520))
        })
        .await;
        assert_eq!(said(&got), NOT_PLAYERS, "his drawing: {got}");
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "s", |e| {
                e["customData"]["canvas"]["verso"]["scene"]["walls"] =
                    json!({ "version": 1, "segments": [] });
            })
        })
        .await;
        assert!(
            said(&got).starts_with("a scene is the game master's"),
            "the walls: {got}"
        );
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "tk", |e| e["width"] = json!(140))
        })
        .await;
        assert_eq!(said(&got), TOKEN, "a token: {got}");
        let got = attempt(&mut m.bia, to_bia, |c| {
            drawn(&c.doc, "pic", &note_card("Anexos/aberto.png"), 1)
        })
        .await;
        assert_eq!(said(&got), NOT_AN_ANNOTATION, "{got}");
        // Outside every scene she changes nothing: a stroke there, his
        // drawing brought in, an annotation taken out.
        let got = attempt(&mut m.bia, to_bia, |c| {
            drawn(&c.doc, "r3", &stroke(2400), 1)
        })
        .await;
        assert_eq!(said(&got), READS_ONLY, "a stroke outside: {got}");
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "g2", |e| e["x"] = json!(300))
        })
        .await;
        assert_eq!(said(&got), READS_ONLY, "brought in: {got}");
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "r1", |e| e["x"] = json!(2400))
        })
        .await;
        assert_eq!(said(&got), READS_ONLY, "taken out: {got}");

        // The pause first, then the switch: hers refused as anyone's.
        pause(&mut m, true).await;
        let got = attempt(&mut m.bia, to_bia, |c| drawn(&c.doc, "r4", &stroke(260), 1)).await;
        assert_eq!(said(&got), PAUSED, "{got}");
        pause(&mut m, false).await;
        switch(&mut m, &gm, false, 2).await;
        let got = attempt(&mut m.bia, to_bia, |c| drawn(&c.doc, "r4", &stroke(260), 1)).await;
        assert_eq!(said(&got), INSIDE, "the switch off: {got}");
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "r1", |e| e["x"] = json!(250))
        })
        .await;
        assert_eq!(said(&got), INSIDE, "her own, the switch off: {got}");
        switch(&mut m, &gm, true, 3).await;
        let got = attempt(&mut m.bia, to_bia, |c| drawn(&c.doc, "r4", &stroke(260), 1)).await;
        assert!(got.get("ok").is_some(), "on again: {got}");
    });
}

#[test]
fn the_players_annotations_are_free_among_the_tables_players_and_the_game_masters_items_are_not() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
        let none: &[&str] = &[&ana_id, &bia_id];
        let mut g = stroke(500);
        g["id"] = json!("g1");
        let (got, _) = send(&mut m.owner, &put(&gm, "g1", 1, 9, &g), &[]).await;
        assert!(got.get("ok").is_some(), "{got}");
        let (_, ana, _) = join(&mut m.ana, none).await;
        let (got, _) = send(&mut m.ana, &drawn(&ana.doc, "a1", &stroke(100), 1), none).await;
        assert!(got.get("ok").is_some(), "{got}");
        // Bia, who edits too, changes and deletes Ana's: taken, Ana's still.
        let got = attempt(&mut m.bia, none, |c| {
            bumped(c, "a1", |e| e["y"] = json!(150))
        })
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let got = attempt(&mut m.bia, none, |c| {
            bumped(c, "a1", |e| e["isDeleted"] = json!(true))
        })
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let held = gm_heard(&mut m, &gm).await;
        assert_eq!(held["a1"]["isDeleted"], true);
        assert_eq!(author(&held["a1"]), Some(ana_id.as_str()));
        // The game master's drawing: refused to each.
        for win in [&mut m.ana, &mut m.bia] {
            let got = attempt(win, none, |c| bumped(c, "g1", |e| e["x"] = json!(520))).await;
            assert_eq!(said(&got), NOT_PLAYERS, "{got}");
            let got = attempt(win, none, |c| {
                bumped(c, "g1", |e| e["isDeleted"] = json!(true))
            })
            .await;
            assert_eq!(said(&got), NOT_PLAYERS, "{got}");
        }
        // Paused: refused, a player's annotation too.
        pause(&mut m, true).await;
        let got = attempt(&mut m.bia, none, |c| {
            bumped(c, "a1", |e| e["isDeleted"] = json!(false))
        })
        .await;
        assert_eq!(said(&got), PAUSED, "{got}");
    });
}

/// ADR 0124 fork 3 as built (the maintainer, 2026-11-21): her window knows
/// her own annotations after a reload too — her read-only shadow is told
/// the ids of the ones the server stamped with her account (`mine`), and
/// nothing of anyone else's: never another's id there, never an account nor
/// the author key in any frame she receives (the leak canary of `join`,
/// `send` and `hear`). One who edits the board is told no such fact (T10c:
/// any player's annotation is hers to change).
#[test]
fn one_who_only_sees_the_board_is_told_her_own_annotations_and_never_whose_another_is() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
        access(&m, &[(&ana_id, Level::Edit), (&bia_id, Level::See)]);
        let mut g = stroke(500);
        g["id"] = json!("g1");
        let (got, _) = send(&mut m.owner, &put(&gm, "g1", 1, 9, &g), &[]).await;
        assert!(got.get("ok").is_some(), "{got}");
        let to_ana: &[&str] = &[&ana_id, &bia_id];
        // Every account, and the author key as an element carries it.
        let to_bia: &[&str] = &[&ana_id, &bia_id, "\"by\":"];
        let (_, ana, _) = join(&mut m.ana, to_ana).await;
        assert_eq!(ana.mine(), None, "one who edits is told no such fact");
        let (got, _) = send(&mut m.ana, &drawn(&ana.doc, "a1", &stroke(100), 1), to_ana).await;
        assert!(got.get("ok").is_some(), "{got}");

        let (_, bia, _) = join(&mut m.bia, to_bia).await;
        assert_eq!(bia.mine().as_deref(), Some(""), "nothing of hers yet");
        let (got, events) = send(&mut m.bia, &drawn(&bia.doc, "r1", &stroke(200), 1), to_bia).await;
        assert!(got.get("ok").is_some(), "her stroke: {got}");
        // Told live, once the room took it.
        bia.take(&events);
        bia.take(&hear(&mut m.bia, 400, to_bia).await);
        assert_eq!(bia.mine().as_deref(), Some("r1"), "told live");
        // Another of hers, and Ana's second: after a reload, hers alone.
        let (got, _) = send(&mut m.ana, &drawn(&ana.doc, "a2", &stroke(150), 1), to_ana).await;
        assert!(got.get("ok").is_some(), "{got}");
        let got = attempt(&mut m.bia, to_bia, |c| drawn(&c.doc, "r2", &stroke(260), 1)).await;
        assert!(got.get("ok").is_some(), "{got}");
        // The read-only shadows follow at their own pace (`READERS_EVERY`).
        hear(&mut m.bia, 400, to_bia).await;
        let (_, bia, _) = join(&mut m.bia, to_bia).await;
        assert_eq!(bia.mine().as_deref(), Some("r1\nr2"), "after a reload");
        for id in ["a1", "a2", "g1"] {
            let e = bia.element(id).unwrap_or_else(|| panic!("{id} shown"));
            assert_eq!(author(&e), None, "{id} carries no author");
        }
        // Her own older stroke, deleted from the reloaded window: taken.
        let got = attempt(&mut m.bia, to_bia, |c| {
            bumped(c, "r1", |e| e["isDeleted"] = json!(true))
        })
        .await;
        assert!(
            got.get("ok").is_some(),
            "hers deleted after a reload: {got}"
        );
    });
}
