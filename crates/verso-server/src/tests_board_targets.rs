// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Targets (ADR 0124's T, built 2026-11-21), against a real server: a
//! person's targets are a presence, never written, told to a player only
//! on the tokens she is served. The scene's right half is under the fog
//! (`tests_board_fog::staged`): Ana's own token stands there and stays
//! hers; the orc's does not reach her. The game master targets both: Ana
//! hears only her own token's id, never the orc's — the leak canary. What
//! a player targets reaches the game master whole.

use serde_json::{Value, json};

use crate::tests_board_players::{PATH, awareness, exchange, hear, join};

fn said(events: &[Value]) -> String {
    events
        .iter()
        .filter(|e| e["event"] == "collab-awareness")
        .map(|e| crate::tests_secret::heard(&e.to_string()))
        .collect()
}

fn targeting(ids: &[&str]) -> Value {
    json!({ "user": { "name": "x", "color": "#aabbcc" }, "targets": ids })
}

#[test]
fn a_player_hears_a_target_only_on_a_token_she_is_served() {
    crate::tests::block_on(async {
        let (mut m, gm) = crate::tests_board_fog::staged().await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        assert!(ana.element("t-ana").is_some() && ana.element("t-orc").is_none());
        let update = awareness(gm.client_id().get(), &targeting(&["t-orc", "t-ana"]));
        let (sent, _) = exchange(
            &mut m.owner,
            "collab_awareness",
            json!({ "path": PATH, "update": update }),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let told = said(&hear(&mut m.ana, 400, &[]).await);
        assert!(told.contains("t-ana"), "{told}");
        assert!(!told.contains("t-orc"), "a hidden token's id told: {told}");
        // Only the hidden one: no list at all.
        let update = awareness(gm.client_id().get(), &targeting(&["t-orc"]));
        let _ = exchange(
            &mut m.owner,
            "collab_awareness",
            json!({ "path": PATH, "update": update }),
            &[],
        )
        .await;
        let told = said(&hear(&mut m.ana, 400, &[]).await);
        assert!(
            !told.contains("t-orc") && !told.contains("targets"),
            "{told}"
        );
    });
}

#[test]
fn the_game_master_hears_a_players_targets_whole() {
    crate::tests::block_on(async {
        let (mut m, _gm) = crate::tests_board_fog::staged().await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        let _ = hear(&mut m.owner, 200, &[]).await;
        let update = awareness(ana.doc.client_id().get(), &targeting(&["t-ana"]));
        let (sent, _) = exchange(
            &mut m.ana,
            "collab_awareness",
            json!({ "path": PATH, "update": update }),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let told = said(&hear(&mut m.owner, 400, &[]).await);
        assert!(told.contains("\"targets\":[\"t-ana\"]"), "{told}");
    });
}
