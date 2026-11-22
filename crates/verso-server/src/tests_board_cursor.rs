// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Another person's cursor where a player cannot see (the maintainer's
//! decision of 2026-11-20, F2), against a real server: the game master's
//! live cursor went to every player in each presence frame and was drawn
//! over her fog, so she could follow his hand through hidden rooms. Now its
//! point never reaches her frames where she does not see — under painted
//! fog, or outside her sight in a scene with vision — and still does where
//! she sees, and off every scene. The game master still hears every
//! player's cursor. A ping is not a cursor (`tests_board_bring.rs`).
//!
//! And a scene's switch *Show my cursor to players* (ADR 0124 I6, DECIDED
//! 2026-11-21 by the maintainer: his named cursor over a hidden goblin gave
//! his intent away): off, the default, his cursor never reaches a player
//! inside the scene, even where she sees; the players still hear each
//! other's. The F2 rule above holds with the switch on.

use serde_json::{Value, json};
use yrs::Doc;

use crate::collab_board::tests::put;
use crate::tests_board_players::{PATH, awareness, exchange, hear, join, send};
use crate::tests_campaign::Mesa;

fn said(events: &[Value]) -> String {
    events
        .iter()
        .filter(|e| e["event"] == "collab-awareness")
        .map(|e| crate::tests_secret::heard(&e.to_string()))
        .collect()
}

/// The game master's cursor at (x, y), as his window sends it.
fn cursor(x: f64, y: f64) -> Value {
    json!({ "user": { "name": "x", "color": "#aabbcc" }, "pointer": { "x": x, "y": y, "tool": "pointer" }, "button": "up" })
}

async fn gm_moves(m: &mut Mesa, gm: &Doc, x: f64, y: f64) {
    moves(&mut m.owner, gm, x, y).await;
}

/// The cursor of the window `win` (its document `doc`) at (x, y).
async fn moves(win: &mut crate::tests_campaign::Win, doc: &Doc, x: f64, y: f64) {
    let update = awareness(doc.client_id().get(), &cursor(x, y));
    let (sent, _) = exchange(
        win,
        "collab_awareness",
        json!({ "path": PATH, "update": update }),
        &[],
    )
    .await;
    assert!(sent.get("ok").is_some(), "{sent}");
}

/// The game master's scene `s` (as staged, `scene`) written again with its
/// switch *Show my cursor to players* on or off, as version `version`.
async fn shows_cursor(m: &mut Mesa, gm: &Doc, mut scene: Value, version: i64, on: bool) {
    if on {
        scene["verso"]["scene"]["cursor"] = json!(true);
    }
    let e = crate::tests_board_fog::element(&scene, "a0");
    let (sent, _) = send(&mut m.owner, &put(gm, "s", version, 90 + version, &e), &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
}

#[test]
fn under_painted_fog_the_game_masters_cursor_never_reaches_a_player() {
    crate::tests::block_on(async {
        // The scene's right half (x 400 to 800) covered.
        let (mut m, gm) = crate::tests_board_fog::staged().await;
        shows_cursor(&mut m, &gm, crate::tests_board_fog::scene(), 2, true).await;
        let (_, _ana, _) = join(&mut m.ana, &[]).await;
        gm_moves(&mut m, &gm, 612.25, 300.5).await;
        let told = said(&hear(&mut m.ana, 400, &["612.25"]).await);
        assert!(!told.contains("pointer"), "{told}");
        // Where she sees, and off the scene: told.
        gm_moves(&mut m, &gm, 112.75, 100.5).await;
        let told = said(&hear(&mut m.ana, 400, &[]).await);
        assert!(
            told.contains("pointer") && told.contains("112.75"),
            "{told}"
        );
        gm_moves(&mut m, &gm, 1900.5, 50.0).await;
        let told = said(&hear(&mut m.ana, 400, &[]).await);
        assert!(told.contains("1900.5"), "{told}");
    });
}

#[test]
fn the_game_master_hears_a_players_cursor_under_the_fog() {
    crate::tests::block_on(async {
        let (mut m, _gm) = crate::tests_board_fog::staged().await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        let _ = hear(&mut m.owner, 200, &[]).await;
        let update = awareness(ana.doc.client_id().get(), &cursor(633.5, 320.0));
        let (sent, _) = exchange(
            &mut m.ana,
            "collab_awareness",
            json!({ "path": PATH, "update": update }),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let told = said(&hear(&mut m.owner, 400, &[]).await);
        assert!(told.contains("633.5"), "{told}");
    });
}

#[test]
fn in_a_scene_with_vision_only_a_cursor_in_her_sight_reaches_her() {
    crate::tests::block_on(async {
        // A wall with a shut door at x = 400: her token west, the east unseen.
        let (mut m, gm) = crate::tests_board_vision::staged(json!({})).await;
        let scene = crate::tests_board_vision::scene(&json!({}));
        shows_cursor(&mut m, &gm, scene, 2, true).await;
        let (_, _ana, _) = join(&mut m.ana, &[]).await;
        gm_moves(&mut m, &gm, 601.25, 200.5).await;
        let told = said(&hear(&mut m.ana, 400, &["601.25"]).await);
        assert!(!told.contains("pointer"), "{told}");
        gm_moves(&mut m, &gm, 181.25, 200.5).await;
        let told = said(&hear(&mut m.ana, 400, &[]).await);
        assert!(told.contains("181.25"), "{told}");
    });
}

/// The leak canary of ADR 0124 I6 (DECIDED 2026-11-21): with the scene's
/// switch off — the default — the game master's cursor never reaches a
/// player's socket inside the scene, not even where she sees (the west half
/// of the fog scene, open to her); off every scene it still does. Another
/// player's cursor there still reaches her. On, it is told where she sees
/// again; off again, never. The switch itself never reaches her.
#[test]
fn with_the_scenes_switch_off_the_game_masters_cursor_never_reaches_a_player() {
    crate::tests::block_on(async {
        let (mut m, gm) = crate::tests_board_fog::staged().await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        let (_, bia, _) = join(&mut m.bia, &[]).await;
        gm_moves(&mut m, &gm, 112.75, 100.5).await;
        let told = said(&hear(&mut m.ana, 400, &["112.75"]).await);
        assert!(!told.contains("pointer"), "the switch off: {told}");
        // Off every scene: today's rule.
        gm_moves(&mut m, &gm, 1900.5, 50.0).await;
        let told = said(&hear(&mut m.ana, 400, &[]).await);
        assert!(told.contains("1900.5"), "{told}");
        // The players still hear each other's cursors in the scene.
        let _ = hear(&mut m.ana, 200, &[]).await;
        moves(&mut m.bia, &bia.doc, 121.25, 110.5).await;
        let told = said(&hear(&mut m.ana, 400, &[]).await);
        assert!(told.contains("121.25"), "another player's: {told}");
        // On: told where she sees.
        shows_cursor(&mut m, &gm, crate::tests_board_fog::scene(), 2, true).await;
        let h = hear(&mut m.ana, 600, &[]).await;
        ana.take(&h);
        assert!(!ana.has_text("\"cursor\""), "the switch is his alone");
        gm_moves(&mut m, &gm, 113.75, 100.5).await;
        let told = said(&hear(&mut m.ana, 400, &[]).await);
        assert!(told.contains("113.75"), "the switch on: {told}");
        // Off again: never.
        shows_cursor(&mut m, &gm, crate::tests_board_fog::scene(), 3, false).await;
        let _ = hear(&mut m.ana, 600, &[]).await;
        gm_moves(&mut m, &gm, 114.75, 100.5).await;
        let told = said(&hear(&mut m.ana, 400, &["114.75"]).await);
        assert!(!told.contains("pointer"), "off again: {told}");
    });
}

/// The presence frames `events` hold.
fn frames(events: &[Value]) -> usize {
    events
        .iter()
        .filter(|e| e["event"] == "collab-awareness")
        .count()
}

/// Verso must be light (seen in the real app, 2026-11-22): with the scene's
/// switch off, every move of the game master's mouse reached each player as
/// a frame with nothing new in it, his pointer cut out. Now the first tells
/// her he is there, and the moves after it send her nothing; a window that
/// joins later still hears him at his next move.
#[test]
fn with_the_switch_off_his_moves_send_a_player_nothing_new() {
    crate::tests::block_on(async {
        let (mut m, gm) = crate::tests_board_fog::staged().await;
        let (_, _ana, _) = join(&mut m.ana, &[]).await;
        let _ = hear(&mut m.ana, 200, &[]).await;
        for i in 0..12_u8 {
            gm_moves(&mut m, &gm, 100.25 + f64::from(i), 100.5).await;
        }
        let heard = hear(&mut m.ana, 400, &["100.25", "pointer"]).await;
        assert_eq!(frames(&heard), 1, "{}", said(&heard));
        // A late joiner hears him at his next move, and only that once.
        let (_, _bia, _) = join(&mut m.bia, &[]).await;
        let _ = hear(&mut m.bia, 200, &[]).await;
        for i in 0..5_u8 {
            gm_moves(&mut m, &gm, 120.25 + f64::from(i), 100.5).await;
        }
        let heard = hear(&mut m.bia, 400, &["120.25", "pointer"]).await;
        assert_eq!(frames(&heard), 1, "the late joiner: {}", said(&heard));
        let heard = hear(&mut m.ana, 400, &["120.25", "pointer"]).await;
        assert_eq!(frames(&heard), 0, "nothing new to her: {}", said(&heard));
    });
}

/// What does change still reaches her after moves cut to nothing new: his
/// colour, his pointer once the switch is on, and his leaving.
#[test]
fn with_the_switch_off_a_real_change_of_his_still_reaches_a_player() {
    crate::tests::block_on(async {
        let (mut m, gm) = crate::tests_board_fog::staged().await;
        let (_, _ana, _) = join(&mut m.ana, &[]).await;
        let _ = hear(&mut m.ana, 200, &[]).await;
        gm_moves(&mut m, &gm, 112.75, 100.5).await;
        gm_moves(&mut m, &gm, 113.75, 100.5).await;
        let heard = hear(&mut m.ana, 400, &["pointer"]).await;
        assert_eq!(frames(&heard), 1, "{}", said(&heard));
        // Another colour.
        let mut state = cursor(114.75, 100.5);
        state["user"]["color"] = json!("#112233");
        let update = awareness(gm.client_id().get(), &state);
        let (sent, _) = exchange(
            &mut m.owner,
            "collab_awareness",
            json!({ "path": PATH, "update": update }),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let told = said(&hear(&mut m.ana, 400, &["pointer"]).await);
        assert!(told.contains("#112233"), "the colour: {told}");
        // The switch on: his pointer, where she sees.
        shows_cursor(&mut m, &gm, crate::tests_board_fog::scene(), 2, true).await;
        let _ = hear(&mut m.ana, 600, &[]).await;
        gm_moves(&mut m, &gm, 115.75, 100.5).await;
        let told = said(&hear(&mut m.ana, 400, &[]).await);
        assert!(told.contains("115.75"), "the switch on: {told}");
        // His window gone.
        let update = awareness(gm.client_id().get(), &Value::Null);
        let (sent, _) = exchange(
            &mut m.owner,
            "collab_awareness",
            json!({ "path": PATH, "update": update }),
            &[],
        )
        .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let heard = hear(&mut m.ana, 400, &[]).await;
        assert_eq!(frames(&heard), 1, "his leaving: {}", said(&heard));
    });
}
