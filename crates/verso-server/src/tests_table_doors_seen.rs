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
use crate::tests_board_players::{PATH, edited, send};
use crate::tests_board_two_players::{board, staged_dark};
use crate::tests_board_vision::element;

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
