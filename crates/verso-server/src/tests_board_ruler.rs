// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The ruler's presence (ADR 0121 item 3, step T3; Q14) in a real room: the
//! game master's ruler reaches a player only on a scene that player is
//! served. The form of the field and every refusal are `presence.rs`'s tests.

use serde_json::json;

use crate::access::Level;
use crate::tests_board_players::{
    LEAKS, PATH, access, awareness, exchange, hear, join, master_seeds,
};
use crate::tests_campaign::mesa;

#[test]
fn a_ruler_of_the_game_master_reaches_her_only_on_a_scene_she_sees() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_seeds(&mut m).await;
        let (_, _ana, _) = join(&mut m.ana, LEAKS).await;
        let mut told_with = Vec::new();
        for scene in ["zqpin", "c-open"] {
            let state = json!({
                "user": { "name": "x", "color": "#aabbcc" },
                "ruler": { "scene": scene, "points": [[10, 20], [60, 20]] },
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
            let told = hear(&mut m.ana, 400, LEAKS).await;
            told_with.push(
                told.iter()
                    .filter(|e| e["event"] == "collab-awareness")
                    .map(|e| crate::tests_secret::heard(&e.to_string()))
                    .collect::<String>(),
            );
        }
        // Not on the hidden pin's scene: nothing of it, not even its id.
        assert!(
            !told_with[0].contains("zqpin") && !told_with[0].contains("ruler"),
            "{}",
            told_with[0]
        );
        // On a scene she sees: told.
        assert!(
            told_with[1].contains("ruler") && told_with[1].contains("c-open"),
            "{}",
            told_with[1]
        );
    });
}
