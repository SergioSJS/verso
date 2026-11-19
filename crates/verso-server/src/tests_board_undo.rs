// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A table player's undo of her own token's last move (the maintainer's
//! decision of 2026-11-19: "ctrl+z deveria desfazer movimento de token
//! também, mesmo no modo Jogar"), against a real server, on the teleport
//! table of `tests_board_teleport.rs`. Her window sends the undo as any
//! move, with the fact `back:<its client>` = `"<token id>\n<n>"` in the
//! same update (`board_undo`): the room judges it as a move back — across
//! scenes after a teleport, which only the room may do — never firing a
//! point, and refuses it with a plain move's words.

use serde_json::{Value, json};
use verso_core::board_move::{BLOCKED, PAUSED};
use yrs::{Doc, Map, Transact};

use crate::collab_board::{self, META, tests::put};
use crate::tests_board_players::{Copy, PATH, join, send};
use crate::tests_board_teleport::{
    LEAKS, answer_of, at, boxed, gm_at, moved, pause, place, said, staged, staged_with, step,
    with_tower,
};
use crate::tests_campaign::{Mesa, Win};

/// Her undo of `t-ana` to (x, y), at `version`, the `n`th of her window.
fn backed(c: &Copy, to: (i64, i64), version: i64, n: i64) -> Vec<u8> {
    let mv = moved(c, "t-ana", to, version);
    let fact = {
        let meta = c.doc.get_or_insert_map(META);
        let mut txn = c.doc.transact_mut();
        let key = format!("back:{}", c.doc.client_id());
        meta.insert(&mut txn, key, format!("t-ana\n{n}"));
        txn.encode_update_v1()
    };
    yrs::merge_updates_v1([mv.as_slice(), fact.as_slice()]).unwrap()
}

/// Her undo from her copy as the room has it now (joined anew).
async fn undo(win: &mut Win, to: (i64, i64), version: i64, n: i64) -> Value {
    undo_sized(win, to, None, version, n).await
}

/// [`undo`], her window also giving the token the side `side` (a token's
/// size in cells of the scene it goes back to, decided 2026-11-19).
async fn undo_sized(
    win: &mut Win,
    to: (i64, i64),
    side: Option<i64>,
    version: i64,
    n: i64,
) -> Value {
    let (_, c, _) = join(win, LEAKS).await;
    let mut update = backed(&c, to, version, n);
    if let Some(side) = side {
        let mut e = c.element("t-ana").expect("her token");
        e["x"] = json!(to.0);
        e["y"] = json!(to.1);
        e["width"] = json!(side);
        e["height"] = json!(side);
        let u = put(&c.doc, "t-ana", version, 40 + version, &e);
        update = yrs::merge_updates_v1([update.as_slice(), u.as_slice()]).unwrap();
    }
    let (got, _) = send(win, &update, LEAKS).await;
    for word in ["back:", "zqtp", "\"to\":"] {
        assert!(!got.to_string().contains(word), "{word}: {got}");
    }
    got
}

/// Where her window, joined anew, is served the token.
async fn served_at(win: &mut Win) -> (Value, Value) {
    let (_, c, _) = join(win, LEAKS).await;
    place(&c.element("t-ana").expect("her token"))
}

/// The game master moves the token in his own window to (x, y).
async fn gm_moves(m: &mut Mesa, gm: &Doc, to: (i64, i64), version: i64) {
    let mut e = collab_board::elements(gm)["t-ana"].clone();
    e["x"] = json!(to.0);
    e["y"] = json!(to.1);
    let (got, _) = send(&mut m.owner, &put(gm, "t-ana", version, 3, &e), &[]).await;
    assert!(got.get("ok").is_some(), "{got}");
}

async fn door(m: &mut Mesa, open: bool) {
    let r = m
        .owner
        .call(
            "table_doors_edit",
            json!({ "board": PATH, "change": { "kind": "set", "scene": "s", "wall": "zqdoor", "open": open, "locked": false } }),
        )
        .await;
    assert!(r.get("ok").is_some(), "{r}");
}

/// (a) Through the shown point into the cellar, and back by her undo: the
/// token stands on the hall's square she left, for the room and for her
/// window; a redo (a plain move onto the point) teleports again.
#[test]
fn her_undo_after_a_teleport_brings_her_back_across_scenes() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        let (got, _) = step(&mut m.ana, (210, 70), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));
        let got = undo(&mut m.ana, (70, 140), 4, 1).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(70, 140));
        assert_eq!(served_at(&mut m.ana).await, at(70, 140));
        // The redo is a plain move onto the point: the teleport again.
        let (got, _) = step(&mut m.ana, (210, 70), 5).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));
        let got = undo(&mut m.ana, (70, 140), 7, 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(70, 140));
        // A flagged move that undoes nothing of hers is a plain move: onto
        // the point, it fires.
        let got = undo(&mut m.ana, (210, 70), 8, 3).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));
    });
}

/// Her teleport into the tower of cells three times bigger, undone: the
/// token goes back to the hall's square at the hall's size (70), as her
/// window asks; an undo that would keep the tower's size there (210) is no
/// move the room takes.
#[test]
fn her_undo_from_bigger_cells_brings_her_back_at_her_size_in_cells() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged_with(with_tower()).await;
        let (got, _) = step(&mut m.ana, (210, 490), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        let _ = gm_at(&mut m, &gm).await;
        assert_eq!(
            boxed(&collab_board::elements(&gm)["t-ana"]),
            [4210, 210, 210, 210]
        );
        // At the tower's size in the hall: not a move of hers.
        let got = undo_sized(&mut m.ana, (70, 140), Some(210), 4, 1).await;
        assert!(got.get("err").is_some(), "{got}");
        let _ = gm_at(&mut m, &gm).await;
        assert_eq!(
            boxed(&collab_board::elements(&gm)["t-ana"]),
            [4210, 210, 210, 210]
        );
        // At the hall's: taken, the token back at 70 × 70.
        let got = undo_sized(&mut m.ana, (70, 140), Some(70), 5, 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        let _ = gm_at(&mut m, &gm).await;
        assert_eq!(
            boxed(&collab_board::elements(&gm)["t-ana"]),
            [70, 140, 70, 70]
        );
        let (_, c, _) = join(&mut m.ana, LEAKS).await;
        assert_eq!(boxed(&c.element("t-ana").unwrap()), [70, 140, 70, 70]);
    });
}

/// (b) Moved since by the game master — even back to the same square — or
/// by another player: her undo is a plain move, refused as a plain
/// cross-scene move is.
#[test]
fn her_undo_after_another_moved_the_token_is_a_plain_move() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        let (got, _) = step(&mut m.ana, (210, 70), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));
        // A plain move back, the answer to compare with.
        let (plain, _) = step(&mut m.ana, (70, 140), 4).await;
        assert_eq!(said(&plain), BLOCKED, "{plain}");
        // The game master moves it away and back.
        gm_moves(&mut m, &gm, (1280, 210), 10).await;
        gm_moves(&mut m, &gm, (1210, 210), 11).await;
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));
        let got = undo(&mut m.ana, (70, 140), 12, 1).await;
        assert_eq!(answer_of(&got), answer_of(&plain), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));

        // Another player (Bia moves the same token) after her teleport.
        let (mut m, gm) = staged(Value::Null).await;
        let (got, _) = step(&mut m.ana, (210, 70), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        let (got, _) = step(&mut m.bia, (1280, 210), 4).await;
        assert!(got.get("ok").is_some(), "{got}");
        let (got, _) = step(&mut m.bia, (1210, 210), 6).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));
        let got = undo(&mut m.ana, (70, 140), 9, 1).await;
        assert_eq!(answer_of(&got), answer_of(&plain), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));
    });
}

/// (c) and (e): through a HIDDEN point beyond the door, the door open;
/// shut since, her undo is refused with the plain words, byte for byte a
/// plain refused move's answer; opened again, it is taken.
#[test]
fn a_door_shut_since_refuses_her_undo_as_a_plain_move_is_refused() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        let (got, _) = step(&mut m.ana, (210, 490), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        door(&mut m, true).await;
        let (got, _) = step(&mut m.ana, (420, 70), 3).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1070, 70));
        door(&mut m, false).await;
        let (plain, _) = step(&mut m.ana, (210, 490), 5).await;
        assert_eq!(said(&plain), BLOCKED, "{plain}");
        let got = undo(&mut m.ana, (210, 490), 6, 1).await;
        assert_eq!(answer_of(&got), answer_of(&plain), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1070, 70));
        door(&mut m, true).await;
        let got = undo(&mut m.ana, (210, 490), 7, 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(210, 490));
        assert_eq!(served_at(&mut m.ana).await, at(210, 490));
    });
}

/// (d) The scene she left or the one she is in paused: refused as paused.
#[test]
fn either_scene_paused_refuses_her_undo_as_paused() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        let (got, _) = step(&mut m.ana, (210, 70), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));
        pause(&mut m, "s", true).await;
        let got = undo(&mut m.ana, (70, 140), 4, 1).await;
        assert_eq!(said(&got), PAUSED, "{got}");
        pause(&mut m, "s", false).await;
        pause(&mut m, "cellar", true).await;
        let got = undo(&mut m.ana, (70, 140), 5, 2).await;
        assert_eq!(said(&got), PAUSED, "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));
        pause(&mut m, "cellar", false).await;
        let got = undo(&mut m.ana, (70, 140), 6, 3).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(70, 140));
    });
}

/// (f) In the cellar, a step off its point (which leads back to the hall)
/// and her undo onto it: the point does not fire; the same move unflagged
/// does.
#[test]
fn her_undo_onto_a_point_never_fires_it_a_plain_move_does() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        let (got, _) = step(&mut m.ana, (70, 70), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1070, 70));
        let (got, _) = step(&mut m.ana, (1140, 70), 4).await;
        assert!(got.get("ok").is_some(), "{got}");
        let got = undo(&mut m.ana, (1070, 70), 5, 1).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1070, 70));
        let (got, _) = step(&mut m.ana, (1140, 70), 6).await;
        assert!(got.get("ok").is_some(), "{got}");
        let (got, _) = step(&mut m.ana, (1070, 70), 7).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(70, 70));
    });
}

/// (g) A flagged move the room has no record of (a fresh room, nothing
/// moved yet) is a plain move: onto the hidden point, it teleports; across
/// scenes, refused plainly.
#[test]
fn a_flagged_move_with_no_record_is_a_plain_move() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        let got = undo(&mut m.ana, (1070, 70), 2, 1).await;
        assert_eq!(said(&got), BLOCKED, "{got}");
        let got = undo(&mut m.ana, (70, 70), 3, 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1070, 70));
    });
}

/// (h) One who only sees the board undoes her teleport too.
#[test]
fn one_who_only_sees_the_board_undoes_too() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(Value::Null).await;
        let (joined, _, _) = join(&mut m.bia, LEAKS).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        let (got, _) = step(&mut m.bia, (210, 70), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));
        let got = undo(&mut m.bia, (70, 140), 4, 1).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(70, 140));
    });
}
