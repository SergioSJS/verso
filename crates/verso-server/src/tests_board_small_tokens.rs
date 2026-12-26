// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Tokens of half and a quarter of a cell (the maintainer's decision of
//! 2026-11-26), against a real server. Her token of ½ moves to a quarter of
//! its cell and a whole cell on, keeping its quarter; a wall still stops
//! it; a teleport into cells three times bigger lands it at ½ of that cell,
//! on one of the cell's quarters; its `verso.token.size` stays 0.5 in the
//! room and on the disk (never read as 1, never rewritten). And the sight:
//! a ¼ token beyond a wall is never served to her, one in her sight is.

use serde_json::{Value, json};
use verso_core::board_move::BLOCKED;

use crate::collab_board::{self, tests::put};
use crate::tests_board_players::{Copy, disk, edited, join, node, send};
use crate::tests_board_teleport::{LEAKS, boxed, said, staged_with, with_tower};

/// A move of `id` in the window's copy to `(x, y)`, at `version`.
fn moved(c: &Copy, id: &str, (x, y): (f64, f64), version: i64) -> Vec<u8> {
    let mut e = c
        .element(id)
        .unwrap_or_else(|| panic!("{id} not in the copy"));
    e["x"] = json!(x);
    e["y"] = json!(y);
    let u = put(&c.doc, id, version, 40 + version, &e);
    yrs::merge_updates_v1([u.as_slice(), edited(&c.doc, version).as_slice()]).unwrap()
}

async fn step(win: &mut crate::tests_campaign::Win, to: (f64, f64), version: i64) -> Value {
    let (_, c, _) = join(win, LEAKS).await;
    let (got, events) = send(win, &moved(&c, "t-ana", to, version), LEAKS).await;
    c.take(&events);
    got
}

/// The room's token: its box and its size in cells.
async fn rooms(m: &mut crate::tests_campaign::Mesa, gm: &yrs::Doc) -> ([i64; 4], Value) {
    let heard = crate::tests_board_players::hear(&mut m.owner, 300, &[]).await;
    Copy::take_into(gm, &heard);
    let e = collab_board::elements(gm)["t-ana"].clone();
    (
        boxed(&e),
        e["customData"]["canvas"]["verso"]["token"]["size"].clone(),
    )
}

#[test]
fn a_half_cell_token_moves_on_its_quarters_and_teleports_at_its_share_of_the_cell() {
    crate::tests::block_on(async {
        let mut all = with_tower();
        let t = all
            .iter_mut()
            .find(|n| n["id"] == "t-ana")
            .expect("her token");
        t["width"] = json!(35);
        t["height"] = json!(35);
        t["verso"]["token"]["size"] = json!(0.5);
        let (mut m, gm) = staged_with(all).await;
        // To the next quarter of its cell, then a whole cell on.
        let got = step(&mut m.ana, (105.0, 140.0), 2).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(rooms(&mut m, &gm).await, ([105, 140, 35, 35], json!(0.5)));
        let got = step(&mut m.ana, (175.0, 140.0), 4).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(rooms(&mut m, &gm).await.0, [175, 140, 35, 35]);
        // Through the wall: refused with the plain word.
        let got = step(&mut m.ana, (385.0, 140.0), 6).await;
        assert_eq!(said(&got), BLOCKED, "{got}");
        assert_eq!(rooms(&mut m, &gm).await.0, [175, 140, 35, 35]);
        // Onto the hidden point to the tower (cells of 210): half of 210,
        // on a corner of one of the far cell's quarters (4315, 315).
        let got = step(&mut m.ana, (245.0, 525.0), 8).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(
            rooms(&mut m, &gm).await,
            ([4315, 315, 105, 105], json!(0.5))
        );
        // A plain move of one of the tower's cells keeps its quarter.
        let got = step(&mut m.ana, (4525.0, 315.0), 10).await;
        assert!(got.get("ok").is_some(), "{got}");
        assert_eq!(rooms(&mut m, &gm).await.0, [4525, 315, 105, 105]);
        // The file the room writes keeps the half: never 1, never refused.
        let mut size = Value::Null;
        for _ in 0..60 {
            let d = disk(&mut m).await;
            let n = node(&d, "t-ana").expect("her token on the disk");
            size = n["verso"]["token"]["size"].clone();
            if n["x"].as_f64() == Some(4525.0) {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        assert_eq!(size, json!(0.5));
    });
}

/// The leak canary for small tokens (BLOCKING if it fails): a token of a
/// quarter of a cell just beyond a shut door is never served to her, on
/// any path a join gives; one as small in her sight is.
#[test]
fn a_quarter_cell_token_beyond_a_wall_is_never_served() {
    crate::tests::block_on(async {
        let mut all = crate::tests_board_vision::nodes(&json!({}));
        for n in &mut all {
            if n["id"] == "t-ana" {
                n["width"] = json!(20);
                n["height"] = json!(20);
                n["verso"]["token"]["size"] = json!(0.5);
            }
            if n["id"] == "t-orc" {
                // Its centre (410, 200): a hair beyond the door, at x = 400.
                n["x"] = json!(405);
                n["y"] = json!(195);
                n["width"] = json!(10);
                n["height"] = json!(10);
                n["verso"]["token"]["size"] = json!(0.25);
            }
        }
        all.push(
            json!({ "id": "t-gob", "type": "file", "file": "Aberta.md", "x": 380, "y": 195,
            "width": 10, "height": 10, "verso": { "token": { "size": 0.25, "name": "Goblin" } } }),
        );
        let (mut m, _gm) = staged_with(all).await;
        let (_, ana, _) = join(&mut m.ana, crate::tests_board_vision::SHUT).await;
        assert!(ana.element("t-ana").is_some(), "her own token");
        assert!(ana.element("t-orc").is_none(), "the ¼ orc beyond the door");
        assert!(ana.element("t-gob").is_some(), "the ¼ goblin in her sight");
        let gob = ana.element("t-gob").unwrap();
        assert_eq!(
            gob["customData"]["canvas"]["verso"]["token"]["size"],
            json!(0.25)
        );
    });
}
