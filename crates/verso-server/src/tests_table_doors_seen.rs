// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The doors a player sees and turns (decided 2026-11-22): in the dark
//! Catacumba of `tests_board_two_players`, Bia (darkvision) sees the door
//! `d1` in the wall at x = 400 and is told where its icon goes, never a
//! wall; Ana, whose torch falls short of it, is told of none; she opens it and shuts it; locked by the game master, her turn is
//! refused with words; made secret, it is never told to her.

use serde_json::{Value, json};

use crate::collab_board::tests::put;
use crate::tests_board_players::{PATH, edited, hear, send};
use crate::tests_board_two_players::{board, staged_dark};
use crate::tests_board_vision::element;
use crate::tests_table_play::events;

async fn seen(c: &mut crate::tests_campaign::Win) -> Value {
    let r = c.call("table_doors_seen", json!({ "board": PATH })).await;
    assert!(r.get("ok").is_some(), "{r}");
    r["ok"]["doors"].clone()
}

#[test]
fn a_player_sees_a_door_she_has_in_sight_and_turns_it_unless_locked_or_secret() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged_dark().await;
        let doors = seen(&mut m.bia).await;
        assert_eq!(doors.as_array().map(Vec::len), Some(1), "{doors}");
        assert_eq!(doors[0]["wall"], "d1");
        assert_eq!(
            (doors[0]["x"].as_f64(), doors[0]["y"].as_f64()),
            (Some(400.0), Some(200.0))
        );
        assert_eq!(doors[0]["open"], false);
        // Ana, her torch's light short of it in the dark: told of none.
        assert_eq!(seen(&mut m.ana).await, json!([]), "past her light");
        let told = doors.to_string();
        assert!(
            !told.contains("zqwall") && !told.contains("line"),
            "no wall: {told}"
        );
        // She opens it, then shuts it; the game master's table keeps it.
        for open in [true, false] {
            let r = m
                .bia
                .call(
                    "table_door_turn",
                    json!({ "board": PATH, "scene": "s", "wall": "d1" }),
                )
                .await;
            assert!(r.get("ok").is_some(), "{r}");
            assert_eq!(r["ok"]["doors"][0]["open"], open, "{r}");
            let kept = m.owner.call("table_doors", json!({ "board": PATH })).await;
            assert_eq!(kept["ok"]["doors"][0]["open"], open, "{kept}");
        }
        // Locked by the game master: refused, with words, and still shut.
        let r = m
            .owner
            .call(
                "table_doors_edit",
                json!({ "board": PATH, "change": { "kind": "set", "scene": "s", "wall": "d1", "open": false, "locked": true } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        assert_eq!(seen(&mut m.bia).await[0]["locked"], true);
        let r = m
            .bia
            .call(
                "table_door_turn",
                json!({ "board": PATH, "scene": "s", "wall": "d1" }),
            )
            .await;
        assert!(
            r.to_string().contains(crate::table_doors_seen::LOCKED),
            "{r}"
        );
        // A wall is no door to turn.
        let r = m
            .bia
            .call(
                "table_door_turn",
                json!({ "board": PATH, "scene": "s", "wall": "zqwall1" }),
            )
            .await;
        assert!(r.get("err").is_some(), "{r}");
        // Made secret: never told, never turned.
        let mut sc = board().remove(0);
        sc["verso"]["scene"]["walls"]["segments"][2]["door"] = json!({ "secret": true });
        let u = put(&gm, "s", 2, 9, &element(&sc, "a0"));
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&gm, 1).as_slice()]).unwrap();
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        assert_eq!(seen(&mut m.bia).await, json!([]));
        let r = m
            .bia
            .call(
                "table_door_turn",
                json!({ "board": PATH, "scene": "s", "wall": "d1" }),
            )
            .await;
        assert!(r.get("err").is_some(), "{r}");
        // The game master sees it still, secret as it is.
        let all = m
            .owner
            .call("table_doors_seen", json!({ "board": PATH }))
            .await;
        assert_eq!(all["ok"]["doors"][0]["wall"], "d1", "{all}");
    });
}

/// The game master's change of a door reaches the icon of the player who
/// sees it, and nobody else (the review of 2026-12-22: the lock he took off
/// stayed red on her board, and she was told "trancada" of an open one).
#[test]
fn the_game_masters_lock_unlock_and_reset_are_told_to_who_sees_the_door_alone() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged_dark().await;
        assert_eq!(seen(&mut m.bia).await[0]["wall"], "d1");
        assert_eq!(seen(&mut m.ana).await, json!([]));
        let _ = (
            hear(&mut m.bia, 400, &[]).await,
            hear(&mut m.ana, 300, &[]).await,
        );
        let set = |open: bool, locked: bool| json!({ "kind": "set", "scene": "s", "wall": "d1", "open": open, "locked": locked });
        // (Locked, unlocked, and as the file has it: no square she sees
        // changes by any of the three.)
        for (change, locked) in [
            (set(false, true), true),
            (set(false, false), false),
            (json!({ "kind": "reset" }), false),
        ] {
            let r = m
                .owner
                .call(
                    "table_doors_edit",
                    json!({ "board": PATH, "change": change }),
                )
                .await;
            assert!(r.get("ok").is_some(), "{r}");
            let heard = hear(&mut m.bia, 500, &[]).await;
            let told = events(&heard, "table-doors-seen");
            assert_eq!(told.len(), 1, "{change}: {heard:?}");
            // That they changed, and nothing of which, nor how.
            assert_eq!(told[0]["payload"], json!({ "table": "", "board": PATH }));
            assert!(events(&heard, "table-doors").is_empty(), "{heard:?}");
            assert_eq!(seen(&mut m.bia).await[0]["locked"], locked);
            let ana = hear(&mut m.ana, 300, &[]).await;
            assert!(
                ana.iter().all(|e| !e["event"]
                    .as_str()
                    .unwrap_or_default()
                    .starts_with("table-doors")),
                "told of a door she does not see: {ana:?}"
            );
        }
        // A door nobody sees is told to nobody: a wall of no door.
        let r = m
            .owner
            .call(
                "table_doors_edit",
                json!({ "board": PATH, "change": { "kind": "set", "scene": "s", "wall": "zqnone", "open": true, "locked": false } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let heard = hear(&mut m.bia, 400, &["zqnone"]).await;
        assert!(events(&heard, "table-doors-seen").is_empty(), "{heard:?}");
    });
}

async fn turn(c: &mut crate::tests_campaign::Win, wall: &str) -> Value {
    c.call(
        "table_door_turn",
        json!({ "board": PATH, "scene": "s", "wall": wall }),
    )
    .await
}

/// A door on the other side of a wall is neither told her nor hers to open,
/// however small the map's cells (the play test of 2026-12-22: with cells of
/// 40 or less it lay three squares off, and "near" was all that was asked).
#[test]
fn a_door_past_a_wall_is_never_told_nor_turned_at_any_cell() {
    crate::tests::block_on(async {
        let (mut m, gm) = crate::tests_board_vision::staged(json!({})).await;
        for (i, cell) in [16, 24, 30, 35, 40, 48, 64].into_iter().enumerate() {
            // The wall whole; on its other side one that meets it, with a
            // door in its first cell; a door of her own side for measure.
            let mut sc = crate::tests_board_vision::nodes(&json!({})).remove(0);
            sc["verso"]["scene"]["grid"]["size"] = json!(cell);
            sc["verso"]["scene"]["walls"]["segments"] = json!([
                { "id": "zqwall1", "line": [400, 0, 400, 400] },
                { "id": "zqfar", "line": [400, 200, 400 + cell, 200], "door": {} },
                { "id": "zqwall2", "line": [400 + cell, 200, 800, 200] },
                { "id": "hers", "line": [300, 100, 300 + cell, 100], "door": {} },
            ]);
            let u = put(&gm, "s", 2 + i as i64, 9, &element(&sc, "a0"));
            let (sent, _) = send(&mut m.owner, &u, &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
            for win in [&mut m.ana, &mut m.bia] {
                let doors = seen(win).await;
                assert_eq!(doors.as_array().map(Vec::len), Some(1), "{cell}: {doors}");
                assert_eq!(doors[0]["wall"], "hers", "cells of {cell}");
                let r = turn(win, "zqfar").await;
                assert!(r.get("err").is_some(), "cells of {cell}: {r}");
                assert!(!r.to_string().contains("zqfar"), "{r}");
                hear(win, 50, &["zqfar"]).await;
            }
            let kept = m.owner.call("table_doors", json!({ "board": PATH })).await;
            assert!(!kept.to_string().contains("zqfar"), "opened: {kept}");
        }
    });
}
