// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What is taken off the board is off it for the sight, the light and the
//! doors too (the play test of 2026-12-22): the room keeps the last version
//! of a removed element, whole, and a player whose token the game master had
//! taken off (or a teleport to another board had) went on being served all
//! that walked into the room it had stood in. Scene and tokens of
//! `tests_board_vision`: Ana edits the board, Bia only sees it, `t-ana` is
//! the token of both.

use serde_json::{Value, json};
use yrs::Doc;

use crate::collab_board::tests::put;
use crate::tests_board_light::in_sight;
use crate::tests_board_players::{Copy, PATH, clean, exchange, hear, join, send};
use crate::tests_board_vision::{SHUT, covered_at, door, element, staged, token};
use crate::tests_campaign::Mesa;

/// The game master's window writes the element `id` as `change` makes it of
/// what it is now.
async fn gm(m: &mut Mesa, doc: &Doc, id: &str, change: impl FnOnce(&mut Value)) {
    let mut e = crate::collab_board::elements(doc)[id].clone();
    let version = e["version"].as_i64().unwrap() + 1;
    change(&mut e);
    let u = put(doc, id, version, 7, &e);
    let (sent, _) = send(&mut m.owner, &u, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
}

fn off(e: &mut Value) {
    e["isDeleted"] = json!(true);
}

fn to(x: i64, y: i64) -> impl FnOnce(&mut Value) {
    move |e| {
        for at in ["", "/customData/canvas"] {
            let v = e.pointer_mut(at).unwrap();
            v["x"] = json!(x);
            v["y"] = json!(y);
        }
    }
}

/// Both players' windows after a change, never put out of the room.
async fn both(m: &mut Mesa, (ana, bia): (&Copy, &Copy), canaries: &[&str]) {
    for (win, copy) in [(&mut m.ana, ana), (&mut m.bia, bia)] {
        let heard = hear(win, 700, canaries).await;
        assert!(
            heard.iter().all(|e| e["event"] != "collab-closed"),
            "{heard:?}"
        );
        copy.take(&heard);
    }
}

fn on_board(c: &Copy, id: &str) -> bool {
    c.element(id).is_some_and(|e| e["isDeleted"] != true)
}

#[test]
fn a_token_taken_off_the_board_sees_nothing_more() {
    crate::tests::block_on(async {
        let (mut m, doc) = staged(json!({})).await;
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        let (_, bia, _) = join(&mut m.bia, SHUT).await;
        for c in [&ana, &bia] {
            assert!(on_board(c, "lit") && !covered_at(c, 100.0, 100.0));
        }
        gm(&mut m, &doc, "t-ana", off).await;
        both(&mut m, (&ana, &bia), SHUT).await;
        for c in [&ana, &bia] {
            assert!(!on_board(c, "t-ana"), "her token is off the board");
            assert_eq!(in_sight(c), 0, "her room, explored and seen by nobody");
            assert!(!on_board(c, "lit"), "what stands in it");
        }
        // The orc walks into the room her token stood in: not a word of it.
        gm(&mut m, &doc, "t-orc", to(200, 180)).await;
        both(&mut m, (&ana, &bia), SHUT).await;
        for win in [&mut m.ana, &mut m.bia] {
            let (r, _) = exchange(win, "table_doors_seen", json!({ "board": PATH }), SHUT).await;
            assert_eq!(r["ok"]["doors"], json!([]), "{r}");
            let (_, anew, _) = join(win, SHUT).await;
            clean("her file", &anew.base(), SHUT);
        }
        // Put back (his "Desfazer"): she sees again, the orc too.
        gm(&mut m, &doc, "t-ana", |e| e["isDeleted"] = json!(false)).await;
        both(&mut m, (&ana, &bia), &["zqleste", "zqwall"]).await;
        for c in [&ana, &bia] {
            assert!(on_board(c, "t-ana") && on_board(c, "t-orc"), "back");
        }
    });
}

#[test]
fn a_torch_taken_off_the_board_lights_nothing_more() {
    crate::tests::block_on(async {
        let (mut m, doc) = staged(json!({})).await;
        gm(&mut m, &doc, "s", |e| {
            e["customData"]["canvas"]["verso"]["scene"]["light"] = json!("dark");
        })
        .await;
        // Somebody else's torch by her card.
        let mut torch = token("t-tocha", "Aberta.md", 100, 300, "Tocha");
        torch["verso"]["token"]["light"] = json!({ "bright": 40, "dim": 80 });
        let u = put(&doc, "t-tocha", 1, 7, &element(&torch, "a8"));
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        let (_, bia, _) = join(&mut m.bia, SHUT).await;
        assert!(on_board(&ana, "lit") && on_board(&bia, "lit"), "lit by it");
        gm(&mut m, &doc, "t-tocha", off).await;
        both(&mut m, (&ana, &bia), SHUT).await;
        for c in [&ana, &bia] {
            assert!(!on_board(c, "t-tocha") && !on_board(c, "lit"), "dark again");
        }
    });
}

/// A creature taken off the board where she did not see it is nothing she is
/// told of, when she comes to see the place: the room keeps it whole.
#[test]
fn a_creature_removed_behind_a_door_is_never_told_once_the_door_opens() {
    crate::tests::block_on(async {
        let (mut m, doc) = staged(json!({})).await;
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        let (_, bia, _) = join(&mut m.bia, SHUT).await;
        gm(&mut m, &doc, "t-orc", off).await;
        both(&mut m, (&ana, &bia), SHUT).await;
        assert!(door(&mut m, true).await.get("ok").is_some());
        both(&mut m, (&ana, &bia), &["zqorc", "t-orc", "zqleste"]).await;
        for (win, c) in [(&mut m.ana, &ana), (&mut m.bia, &bia)] {
            assert!(!covered_at(c, 620.0, 200.0), "she sees where it stood");
            let (_, anew, _) = join(win, &["zqorc", "t-orc", "zqleste"]).await;
            assert!(anew.element("t-orc").is_none());
        }
        // One she sees taken off goes from her board, as ever.
        gm(&mut m, &doc, "lit", off).await;
        both(&mut m, (&ana, &bia), &["zqorc", "t-orc"]).await;
        assert!(!on_board(&ana, "lit") && !on_board(&bia, "lit"));
    });
}

/// A scene taken off the board covers nothing any more, and its walls stop
/// nobody: what stands where it was is shown.
#[test]
fn a_scene_taken_off_the_board_hides_and_stops_nothing() {
    crate::tests::block_on(async {
        let (mut m, doc) = staged(json!({})).await;
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        let (_, bia, _) = join(&mut m.bia, SHUT).await;
        gm(&mut m, &doc, "s", off).await;
        both(&mut m, (&ana, &bia), &["zqwall", "\"segments\""]).await;
        for c in [&ana, &bia] {
            assert!(!on_board(c, "s"));
            assert!(on_board(c, "dark"), "it stands on the open board now");
        }
    });
}
