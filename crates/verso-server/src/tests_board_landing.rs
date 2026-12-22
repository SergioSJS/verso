// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Where a player's token stands after a teleport
//! (`verso_core::board_landing`), against a real server: a big one on the
//! point's own side of a wall, two on one stair side by side, a small one
//! taken from anywhere in the point's cell, and a word when there is no
//! room. What the game master hides there, or she does not see, changes
//! nothing of it (the play test of 2026-12-22).

use serde_json::{Value, json};
use verso_core::board_move::NO_ROOM;

use crate::collab_board;
use crate::tests_board_players::{Copy, edited, hear, join, refused, send};
use crate::tests_board_teleport::{
    LEAKS, answer_of, at, boxed, gm_at, moved, place, said, staged_with, step, with_tower,
};
use crate::tests_campaign::Mesa;

/// The board with her token of `cells` cells and the cellar's walls: the
/// hall's shown point (245, 105) leads to (1245, 245) there.
fn board(cells: f64, walls: &[[i64; 4]]) -> Vec<Value> {
    let mut all = with_tower();
    let token = all.last_mut().unwrap();
    token["width"] = json!(70.0 * cells);
    token["height"] = json!(70.0 * cells);
    token["verso"]["token"]["size"] = json!(cells);
    let segments: Vec<Value> = walls
        .iter()
        .enumerate()
        .map(|(i, l)| json!({ "id": format!("zqwall-c{i}"), "line": l }))
        .collect();
    all[1]["verso"]["scene"]["walls"] = json!({ "version": 1, "segments": segments });
    all
}

fn token(id: &str, file: &str, (x, y): (i64, i64), more: &Value) -> Value {
    let mut t = json!({ "id": id, "type": "file", "file": file, "x": x, "y": y, "width": 70, "height": 70,
        "verso": { "token": { "size": 1, "name": id } } });
    for (k, v) in more.as_object().into_iter().flatten() {
        t["verso"][k] = v.clone();
    }
    t
}

/// The box of `id` in the game master's room.
async fn box_of(m: &mut Mesa, gm: &yrs::Doc, id: &str) -> [i64; 4] {
    let heard = hear(&mut m.owner, 300, &[]).await;
    Copy::take_into(gm, &heard);
    boxed(&collab_board::elements(gm)[id])
}

/// Two cells wide beside the point: whichever side of it the wall stands,
/// she lands on the point's side, never across it.
#[test]
fn a_big_token_lands_on_the_points_side_of_the_wall() {
    crate::tests::block_on(async {
        for (west, east) in [(210, 350), (140, 280)] {
            let walls = [[west, 0, west, 700], [east, 0, east, 700]];
            let (mut m, gm) = staged_with(board(2.0, &walls)).await;
            let (got, c) = step(&mut m.ana, (140, 70), 2).await;
            assert!(got.get("ok").is_some(), "{got}");
            let there = box_of(&mut m, &gm, "t-ana").await;
            assert_eq!(
                (there[0], there[2], there[3]),
                (1000 + west, 140, 140),
                "{there:?}"
            );
            assert!(there[1] <= 245 && there[1] + there[3] >= 245, "{there:?}");
            let heard = hear(&mut m.ana, 300, LEAKS).await;
            c.take(&heard);
            assert_eq!(boxed(&c.element("t-ana").unwrap()), there, "her window's");
        }
    });
}

/// Shut in to one cell, a token of two has no room: the shown point says so
/// and she stays; the hidden one is an ordinary square, byte for byte.
#[test]
fn with_no_room_there_the_token_stays_and_only_a_shown_point_says_so() {
    crate::tests::block_on(async {
        let shut = [
            [210, 210, 280, 210],
            [280, 210, 280, 280],
            [280, 280, 210, 280],
            [210, 280, 210, 210],
        ];
        let mut all = board(2.0, &shut);
        all[0]["verso"]["scene"]["teleports"]
            .as_array_mut()
            .unwrap()
            .push(json!({ "id": "zqtp-niche", "at": [245, 595], "to": "zqtp-cellar2" }));
        let (mut m, gm) = staged_with(all).await;
        let (got, _) = step(&mut m.ana, (140, 70), 2).await;
        assert!(refused(&got), "{got}");
        assert_eq!(said(&got), NO_ROOM, "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(70, 140));
        let (plain, _) = step(&mut m.ana, (140, 280), 2).await;
        assert!(plain.get("ok").is_some(), "{plain}");
        let (got, _) = step(&mut m.ana, (210, 560), 3).await;
        assert_eq!(answer_of(&got), answer_of(&plain), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(210, 560));
    });
}

/// The party on one stair: the second token stands beside the first. A
/// creature she sees there is stood beside too.
#[test]
fn two_tokens_on_the_same_stair_land_side_by_side() {
    crate::tests::block_on(async {
        let mut all = board(1.0, &[]);
        all.push(token("t-two", "Livre.md", (70, 280), &json!({})));
        let (mut m, gm) = staged_with(all).await;
        let (got, _) = step(&mut m.ana, (210, 70), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210));
        let (_, c, _) = join(&mut m.ana, LEAKS).await;
        let (got, _) = send(&mut m.ana, &moved(&c, "t-two", (210, 70), 3), LEAKS).await;
        assert!(got.get("ok").is_some(), "{got}");
        let two = box_of(&mut m, &gm, "t-two").await;
        assert_ne!((two[0], two[1]), (1210, 210), "one over the other");
        assert!(
            (two[0] - 1210).abs() <= 70 && (two[1] - 210).abs() <= 70,
            "{two:?}"
        );
        assert_eq!((two[2], two[3]), (70, 70));
        assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210), "the first stays");
    });
}

/// A creature the game master hides, or one she does not see in the dark,
/// is landed on as if the cell were empty: a step aside would tell her of
/// it. Her answer is an ordinary teleport's.
#[test]
fn what_she_is_not_told_of_never_moves_her_landing() {
    crate::tests::block_on(async {
        let mut answers = Vec::new();
        for (secret, dark) in [(false, false), (true, false), (false, true)] {
            let mut all = board(1.0, &[]);
            if dark {
                all[1]["verso"]["scene"]["vision"] = json!({});
            }
            if secret || dark {
                let more = if secret {
                    json!({ "secret": true })
                } else {
                    json!({})
                };
                all.push(token("zqorc", "Aberta.md", (1210, 210), &more));
            }
            let (mut m, gm) = staged_with(all).await;
            // Until she stands there, not a word of it.
            let hidden: &[&str] = &[LEAKS, &["zqorc"]].concat();
            let (_, c, _) = join(&mut m.ana, hidden).await;
            let (got, _) = send(&mut m.ana, &moved(&c, "t-ana", (210, 70), 2), LEAKS).await;
            assert!(got.get("ok").is_some(), "{got}");
            assert_eq!(gm_at(&mut m, &gm).await, at(1210, 210), "{secret} {dark}");
            if secret {
                hear(&mut m.ana, 300, hidden).await;
            }
            answers.push(answer_of(&got));
        }
        assert!(answers.windows(2).all(|w| w[0] == w[1]), "{answers:?}");
    });
}

/// Half a cell: any quarter of the point's cell steps on it.
#[test]
fn a_small_token_steps_on_the_point_from_any_quarter_of_its_cell() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged_with(board(0.5, &[])).await;
        let mut v = 2;
        for to in [(210, 70), (245, 70), (210, 105), (245, 105)] {
            let (got, _) = step(&mut m.ana, to, v).await;
            assert!(got.get("ok").is_some(), "{to:?}: {got}");
            let b = box_of(&mut m, &gm, "t-ana").await;
            assert!(
                b[0] >= 1210 && b[0] + b[2] <= 1280 && b[1] >= 210 && b[1] + b[3] <= 280,
                "from {to:?}: {b:?}"
            );
            assert_eq!((b[2], b[3]), (35, 35));
            // The game master puts it back in the hall for the next.
            let mut e = collab_board::elements(&gm)["t-ana"].clone();
            e["x"] = json!(70);
            e["y"] = json!(280);
            let u = collab_board::tests::put(&gm, "t-ana", v + 3, 9, &e);
            let u = yrs::merge_updates_v1([u.as_slice(), edited(&gm, v + 3).as_slice()]).unwrap();
            let (sent, _) = send(&mut m.owner, &u, &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
            assert_eq!(place(&collab_board::elements(&gm)["t-ana"]), at(70, 280));
            v += 5;
        }
    });
}
