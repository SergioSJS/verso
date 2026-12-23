// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A drawn element the game master hides from players (ADR 0121 T5) and the
//! "new items hidden" mode (item 6, decided 2026-11-16): the game master's
//! window marks what he draws `customData.verso.secret` *in the very update
//! that draws it*, so no player is ever sent it, not even for one update;
//! showing it later (the flag taken off) sends it, hiding it again takes it
//! back. Checked on every way a player is handed the board: Ana, who edits
//! it (her room, then everything she can ask), Bia, who only sees it (her
//! read-only shadow, `read_text`, the bytes her device syncs).

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::access::Level;
use crate::collab_board::tests::put;
use crate::tests_board_players::{PATH, access, exchange, hear, join, master_seeds, send};
use crate::tests_campaign::{Mesa, mesa};

/// What only the hidden element holds.
const HIDDEN: &[&str] = &["zqhiddentext", "zqseen"];

fn born_secret(index: &str) -> Value {
    json!({ "type": "text", "x": 40, "y": 40, "width": 90, "height": 20, "index": index,
        "text": "zqhiddentext", "customData": { "verso": { "secret": true } } })
}

fn shown(index: &str) -> Value {
    json!({ "type": "text", "x": 40, "y": 40, "width": 90, "height": 20, "index": index,
        "text": "zqhiddentext" })
}

async fn sent(m: &mut Mesa, update: &[u8]) {
    let (sent, _) = send(&mut m.owner, update, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
}

#[test]
fn an_element_born_secret_reaches_no_player_not_even_in_the_first_update() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        let bia_id = m.bia_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_seeds(&mut m).await;
        // Ana is in the room, Bia follows it in a read-only shadow.
        let (joined, ana, _) = join(&mut m.ana, HIDDEN).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        let (bia, _) = exchange(&mut m.bia, "collab_join", json!({ "path": PATH }), HIDDEN).await;
        assert_eq!(bia["ok"]["read_only"], true, "{bia}");

        // The game master draws it: the first update that carries it already
        // marks it. Every frame the players hear is checked for the canary.
        let drawn = put(&gm, "zqseen", 1, 5, &born_secret("ac"));
        sent(&mut m, &drawn).await;
        let heard = hear(&mut m.ana, 400, HIDDEN).await;
        ana.take(&heard);
        assert!(ana.element("zqseen").is_none());
        hear(&mut m.bia, 300, HIDDEN).await;

        // Moved and edited while still hidden: still nothing.
        let mut moved = born_secret("ac");
        moved["x"] = json!(90);
        sent(&mut m, &put(&gm, "zqseen", 2, 6, &moved)).await;
        let heard = hear(&mut m.ana, 400, HIDDEN).await;
        ana.take(&heard);
        assert!(ana.element("zqseen").is_none());
        hear(&mut m.bia, 300, HIDDEN).await;

        // Everything either can ask, by every command and every route.
        for who in [&mut m.ana, &mut m.bia] {
            for cmd in ["read_text", "read_file_text"] {
                let (read, _) = exchange(who, cmd, json!({ "path": PATH }), HIDDEN).await;
                let text = read["ok"]["text"].as_str().or_else(|| read["ok"].as_str());
                assert!(
                    !text.unwrap_or_default().contains("zqseen"),
                    "{cmd}: {read}"
                );
            }
        }
        let (state, _) = exchange(&mut m.bia, "sync_state", json!({}), HIDDEN).await;
        assert!(state.get("ok").is_some(), "{state}");
        let (piece, _) = exchange(
            &mut m.bia,
            "sync_read",
            json!({ "path": PATH, "offset": 0 }),
            HIDDEN,
        )
        .await;
        let text = String::from_utf8(
            STANDARD
                .decode(piece["ok"]["data"].as_str().unwrap_or_default())
                .unwrap_or_default(),
        )
        .unwrap_or_default();
        assert!(!text.contains("zqhiddentext"), "{text}");
        crate::tests_board_leaks::sweep(&mut m.ana, &ana_id, PATH, HIDDEN).await;
        crate::tests_board_leaks::sweep(&mut m.bia, &bia_id, PATH, HIDDEN).await;
        // The game master's own room has it.
        assert!(crate::collab_board::elements(&gm).contains_key("zqseen"));
    });
}

/// Whether the shadow `win` is given when it joins holds the element.
async fn joined_has(win: &mut crate::tests_campaign::Win, canaries: &[&str]) -> bool {
    let (joined, copy, _) = join(win, canaries).await;
    assert!(joined.get("ok").is_some(), "{joined}");
    copy.element("zqseen").is_some()
}

#[test]
fn showing_a_hidden_element_sends_it_and_hiding_it_again_takes_it_back() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_seeds(&mut m).await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        let (bia, _) = exchange(&mut m.bia, "collab_join", json!({ "path": PATH }), HIDDEN).await;
        assert_eq!(bia["ok"]["read_only"], true, "{bia}");

        sent(&mut m, &put(&gm, "zqseen", 1, 5, &born_secret("ac"))).await;
        let heard = hear(&mut m.ana, 400, HIDDEN).await;
        ana.take(&heard);
        hear(&mut m.bia, 300, HIDDEN).await;
        assert!(ana.element("zqseen").is_none());

        // Shown: it comes in the room each of them is in, never closed for it
        // (the review of 2026-12-22), and a window that joins later has it.
        sent(&mut m, &put(&gm, "zqseen", 2, 6, &shown("ac"))).await;
        let heard = hear(&mut m.ana, 600, &[]).await;
        assert!(
            heard.iter().all(|e| e["event"] != "collab-closed"),
            "{heard:?}"
        );
        ana.take(&heard);
        assert!(ana.element("zqseen").is_some(), "Ana was told: {heard:?}");
        assert!(joined_has(&mut m.ana, &[]).await, "shown, Ana has it");
        let heard = hear(&mut m.bia, 300, &[]).await;
        assert!(heard.iter().any(|e| e["event"] == "collab-update"));
        let (again, _) = exchange(&mut m.bia, "collab_join", json!({ "path": PATH }), &[]).await;
        assert!(again.to_string().contains("update"), "{again}");

        // Hidden again: it goes from what they are given, at once. (A window
        // of hers that joins later reads that an element of the id she had
        // was taken away, and nothing else of it.)
        sent(&mut m, &put(&gm, "zqseen", 3, 7, &born_secret("ac"))).await;
        hear(&mut m.ana, 600, &["zqhiddentext"]).await;
        assert!(
            !joined_has(&mut m.ana, &["zqhiddentext"]).await,
            "hidden again, Ana lost it"
        );
        let (read, _) = exchange(&mut m.ana, "read_text", json!({ "path": PATH }), HIDDEN).await;
        assert!(!read.to_string().contains("zqhiddentext"), "{read}");
    });
}

/// What a window does with what it hears: a closed room is joined again.
async fn follows(
    win: &mut crate::tests_campaign::Win,
    copy: crate::tests_board_players::Copy,
) -> crate::tests_board_players::Copy {
    let heard = hear(win, 600, &[]).await;
    if heard.iter().any(|e| e["event"] == "collab-closed") {
        let (joined, again, _) = join(win, &[]).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        return again;
    }
    copy.take(&heard);
    copy
}

/// The real-Mac review of 2026-11-23: a goblin hidden, moved while hidden,
/// then shown came to the player where she last saw it. Shown, it comes
/// where it stands now — to the one who edits the board and to the one who
/// only sees it, each following the room as a window does.
#[test]
fn a_hidden_element_moved_then_shown_comes_where_it_stands_now() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_seeds(&mut m).await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        let (bia_joined, bia, _) = join(&mut m.bia, &[]).await;
        assert_eq!(bia_joined["ok"]["read_only"], true, "{bia_joined}");
        let x = |c: &crate::tests_board_players::Copy| {
            c.element("zqseen")
                .filter(|e| e.get("isDeleted") != Some(&json!(true)))
                .map(|e| e["x"].clone())
        };
        // Shown at x 40: both have it there.
        sent(&mut m, &put(&gm, "zqseen", 1, 5, &shown("ac"))).await;
        let ana = follows(&mut m.ana, ana).await;
        let bia = follows(&mut m.bia, bia).await;
        assert_eq!((x(&ana), x(&bia)), (Some(json!(40)), Some(json!(40))));
        // Hidden: gone from both.
        sent(&mut m, &put(&gm, "zqseen", 2, 6, &born_secret("ac"))).await;
        let ana = follows(&mut m.ana, ana).await;
        let bia = follows(&mut m.bia, bia).await;
        assert_eq!((x(&ana), x(&bia)), (None, None), "hidden");
        // Moved to x 300 while hidden, then shown there.
        let mut moved = born_secret("ac");
        moved["x"] = json!(300);
        sent(&mut m, &put(&gm, "zqseen", 3, 7, &moved)).await;
        let ana = follows(&mut m.ana, ana).await;
        let bia = follows(&mut m.bia, bia).await;
        let mut there = shown("ac");
        there["x"] = json!(300);
        sent(&mut m, &put(&gm, "zqseen", 4, 8, &there)).await;
        let ana = follows(&mut m.ana, ana).await;
        let bia = follows(&mut m.bia, bia).await;
        assert_eq!(x(&ana), Some(json!(300)), "Ana: where it stands now");
        assert_eq!(x(&bia), Some(json!(300)), "Bia: where it stands now");
    });
}
