// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! "Bring everyone here" (ADR 0121 item 13, step T7b) in a real room: the game
//! master's rectangle reaches a player who sees the board, as a rectangle and a
//! number and nothing else; a player's own is never relayed to anyone; a
//! player of the table who is not on that board hears nothing. The form of the
//! field is `presence.rs`'s tests.

use serde_json::json;

use crate::access::Level;
use crate::tests_board_players::{
    LEAKS, PATH, access, awareness, exchange, hear, join, master_seeds,
};
use crate::tests_campaign::mesa;

fn said(events: &[serde_json::Value]) -> String {
    events
        .iter()
        .filter(|e| e["event"] == "collab-awareness")
        .map(|e| crate::tests_secret::heard(&e.to_string()))
        .collect()
}

#[test]
fn the_game_masters_bring_reaches_a_player_as_a_rectangle_only() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_seeds(&mut m).await;
        let (_, _ana, _) = join(&mut m.ana, LEAKS).await;
        let state = json!({
            "user": { "name": "x", "color": "#aabbcc" },
            "bring": { "rect": [100, 200, 640, 360], "n": 1, "id": "zqpin", "scene": "zqpin" },
        });
        let update = awareness(gm.client_id().get(), &state);
        let (sent, _) = exchange(
            &mut m.owner,
            "collab_awareness",
            json!({ "path": PATH, "update": update }),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let told = said(&hear(&mut m.ana, 400, LEAKS).await);
        assert!(told.contains("bring") && told.contains("640"), "{told}");
        assert!(!told.contains("zqpin"), "{told}");
    });
}

#[test]
fn a_players_bring_is_relayed_to_nobody() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let _gm = master_seeds(&mut m).await;
        let (_, ana, _) = join(&mut m.ana, LEAKS).await;
        let _ = hear(&mut m.owner, 200, &[]).await;
        let state = json!({
            "user": { "name": "x", "color": "#aabbcc" },
            "bring": { "rect": [0, 0, 10, 10], "n": 1 },
        });
        let update = awareness(ana.doc.client_id().get(), &state);
        let (sent, _) = exchange(
            &mut m.ana,
            "collab_awareness",
            json!({ "path": PATH, "update": update }),
            LEAKS,
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let told = said(&hear(&mut m.owner, 400, &[]).await);
        assert!(!told.contains("bring"), "{told}");
    });
}

#[test]
fn a_player_who_is_not_on_the_board_hears_no_bring() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_seeds(&mut m).await;
        // Ana's window never joins this board's room.
        let state = json!({
            "user": { "name": "x", "color": "#aabbcc" },
            "bring": { "rect": [100, 200, 640, 360], "n": 1 },
        });
        let update = awareness(gm.client_id().get(), &state);
        let (sent, _) = exchange(
            &mut m.owner,
            "collab_awareness",
            json!({ "path": PATH, "update": update }),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let told = said(&hear(&mut m.ana, 400, LEAKS).await);
        assert!(told.is_empty(), "{told}");
    });
}
