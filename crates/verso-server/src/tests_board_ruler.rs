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

/// The game master's ruler as his window sends it on the fog scene `s`.
async fn gm_measures(
    m: &mut crate::tests_campaign::Mesa,
    gm: &yrs::Doc,
    points: serde_json::Value,
) {
    let state = json!({
        "user": { "name": "x", "color": "#aabbcc" },
        "ruler": { "scene": "s", "points": points },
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
}

fn ruler_told(events: &[serde_json::Value]) -> String {
    events
        .iter()
        .filter(|e| e["event"] == "collab-awareness")
        .map(|e| crate::tests_secret::heard(&e.to_string()))
        .collect()
}

/// The leak canary of the ruler under the fog (Atlas bug hunt 2026-12-03):
/// a ruler the game master draws from a goblin under painted fog never
/// reaches a player — not its start, not its other points, not the field —
/// whether *Show my cursor to players* is on or off; one wholly where she
/// sees does, whatever the switch. A ruler is a deliberate act, not a
/// cursor (the maintainer's decision of 2026-12-06): the switch keeps only
/// his cursor from her.
#[test]
fn a_ruler_starting_under_the_fog_never_reaches_a_player() {
    crate::tests::block_on(async {
        // The scene's right half (x 400 to 800) covered.
        let (mut m, gm) = crate::tests_board_fog::staged().await;
        let (_, _ana, _) = join(&mut m.ana, &[]).await;
        let _ = crate::tests_board_players::hear(&mut m.ana, 200, &[]).await;
        // The switch off (the default), from the goblin under the fog to
        // the fighter in the open: nothing.
        gm_measures(&mut m, &gm, json!([[612.25, 300.5], [112.75, 100.5]])).await;
        let told = ruler_told(&hear(&mut m.ana, 400, &["612.25", "112.75"]).await);
        assert!(
            !told.contains("ruler"),
            "the switch off, under the fog: {told}"
        );
        // The switch off, wholly where she sees: told all the same.
        gm_measures(&mut m, &gm, json!([[112.25, 100.5], [162.25, 100.5]])).await;
        let told = ruler_told(&hear(&mut m.ana, 400, &[]).await);
        assert!(
            told.contains("ruler") && told.contains("162.25"),
            "the switch off, in the open: {told}"
        );
        // The switch on.
        let mut scene = crate::tests_board_fog::scene();
        scene["verso"]["scene"]["cursor"] = json!(true);
        let e = crate::tests_board_fog::element(&scene, "a0");
        let (sent, _) = crate::tests_board_players::send(
            &mut m.owner,
            &crate::collab_board::tests::put(&gm, "s", 2, 92, &e),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let _ = hear(&mut m.ana, 600, &[]).await;
        // From the goblin under the fog to the fighter in the open: nothing.
        gm_measures(&mut m, &gm, json!([[612.125, 300.5], [112.875, 100.5]])).await;
        let told = ruler_told(&hear(&mut m.ana, 400, &["612.125", "112.875"]).await);
        assert!(
            !told.contains("ruler"),
            "the switch on, under the fog: {told}"
        );
        // Wholly where she sees: told.
        gm_measures(&mut m, &gm, json!([[113.25, 100.5], [163.25, 100.5]])).await;
        let told = ruler_told(&hear(&mut m.ana, 400, &[]).await);
        assert!(
            told.contains("ruler") && told.contains("163.25"),
            "the switch on, in the open: {told}"
        );
    });
}
