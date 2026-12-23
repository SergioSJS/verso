// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What is kept of what a player saw (ADR 0121 T12), and whose it is (the
//! play test of 2026-12-22). A player made a co-game-master has no memory
//! of her own meanwhile: what the creatures walk and see is not written as
//! hers, and unmarked she is served what she had. And a token she is served,
//! or moves, is never a ghost over itself.

use serde_json::{Value, json};
use yrs::Doc;

use crate::collab_board::{elements, tests::put};
use crate::tests_board_players::{PATH, hear, join, send};
use crate::tests_board_vision::{SHUT, covered_at, served_fog, staged};
use crate::tests_campaign::Mesa;
use crate::tests_co_master::mark;

/// The game master's window writes `id` as `change` leaves it.
async fn gm(m: &mut Mesa, doc: &Doc, id: &str, version: i64, change: impl Fn(&mut Value)) {
    let mut e = elements(doc)[id].clone();
    change(&mut e);
    let (sent, _) = send(&mut m.owner, &put(doc, id, version, 60, &e), &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
}

fn to(e: &mut Value, x: i64, y: i64) {
    for at in ["", "/customData/canvas"] {
        let o = e.pointer_mut(at).unwrap();
        o["x"] = json!(x);
        o["y"] = json!(y);
    }
}

/// What the table's database keeps of a player's sight: its explored
/// squares and its ghosts' ids.
fn kept(m: &Mesa, account: &str) -> (usize, Vec<String>) {
    let spot = (PATH, "s", &*format!("p:{account}"));
    let db = &m.r.server.db;
    let n = db.explored_of(&m.id, "", spot).unwrap();
    let ghosts = db.ghosts_of(&m.id, "", spot).unwrap();
    (
        n.map_or(0, |b| b.count()),
        ghosts.into_iter().map(|g| g.id).collect(),
    )
}

#[test]
fn a_co_game_master_made_a_player_again_keeps_nothing_the_creatures_saw() {
    crate::tests::block_on(async {
        for scope in ["player", "token", "party"] {
            let (mut m, doc) = staged(json!({ "scope": scope })).await;
            let ana = m.ana_id.clone();
            let (_, before, _) = join(&mut m.ana, SHUT).await;
            hear(&mut m.ana, 200, SHUT).await;
            assert!(covered_at(&before, 600.0, 200.0), "beyond the wall");
            let had = kept(&m, &ana);
            // Marked with the board open, then for a while: the orc walks
            // about its room and the board changes.
            mark(&mut m, &ana, true).await;
            for (i, x) in [560, 520, 480, 640].into_iter().enumerate() {
                gm(&mut m, &doc, "t-orc", 2 + i as i64, |e| to(e, x, 100)).await;
                hear(&mut m.ana, 100, &[]).await;
            }
            // And with the board opened as a co-game-master.
            let (joined, _, _) = join(&mut m.ana, &[]).await;
            assert!(joined.get("ok").is_some(), "{joined}");
            gm(&mut m, &doc, "t-orc", 9, |e| to(e, 600, 180)).await;
            hear(&mut m.ana, 200, &[]).await;
            // The scope changed meanwhile hands her nothing either.
            for to in ["token", "player", scope] {
                let set = json!({ "board": PATH, "scene": "s", "to": to });
                let r = m.owner.call("table_sight_scope", set).await;
                assert!(r.get("ok").is_some(), "{r}");
            }
            mark(&mut m, &ana, false).await;
            hear(&mut m.ana, 400, &[]).await;
            if scope == "player" {
                assert_eq!(kept(&m, &ana), had, "her memory");
            }
            let (_, after, _) = join(&mut m.ana, SHUT).await;
            hear(&mut m.ana, 300, SHUT).await;
            assert!(covered_at(&after, 600.0, 200.0), "{scope}: the orc's room");
            assert!(!covered_at(&after, 100.0, 100.0), "{scope}: her own");
            let fog = served_fog(&after);
            assert!(!fog.to_string().contains("t-orc"), "{scope}: {fog}");
        }
    });
}

/// Her torch out, or her token set to give no sight: she still has it, and
/// it is not "seen last" over itself, for her or in the game master's view
/// through it. A creature she saw go into the dark still is.
#[test]
fn her_own_token_in_the_dark_is_never_its_own_ghost() {
    crate::tests::block_on(async {
        for scope in ["player", "token", "party"] {
            let (mut m, doc) = staged(json!({ "scope": scope })).await;
            let words = &["zqleste", "zqmapa", "Barão", "zqwall", "\"segments\""];
            let ana = m.ana_id.clone();
            gm(&mut m, &doc, "t-orc", 2, |e| to(e, 200, 100)).await;
            let (_, hers, _) = join(&mut m.ana, words).await;
            hears(&mut m, &hers, words).await;
            assert!(hers.element("t-orc").is_some(), "{scope}: in her sight");
            // Per player, the game master's view has the memory of the first
            // player, by account id, who sees through the token, and Bia
            // edits the note too: Ana alone sees through it.
            let vision = if scope == "player" {
                json!({ "range": 0, "who": [ana.clone()] })
            } else {
                json!({ "range": 0 })
            };
            gm(&mut m, &doc, "t-ana", 2, |e| {
                e["customData"]["canvas"]["verso"]["token"]["vision"] = vision.clone();
            })
            .await;
            hears(&mut m, &hers, words).await;
            assert!(hers.element("t-ana").is_some(), "{scope}: she has it");
            assert!(hers.element("t-orc").is_none(), "{scope}: out of sight");
            let ghosts = served_fog(&hers)["ghosts"].clone();
            let ids: Vec<&str> = ghosts
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|g| g["id"].as_str())
                .collect();
            assert_eq!(ids, ["t-orc"], "{scope}: {ghosts}");
            if scope == "player" {
                assert_eq!(kept(&m, &ana).1, ["t-orc"]);
            }
            let view = json!({ "board": PATH, "scene": "s", "token": "t-ana" });
            let r = m.owner.call("table_sight_view", view).await;
            let ghosts = r["ok"]["ghosts"].as_array().cloned().unwrap_or_default();
            assert_eq!(ghosts.len(), 1, "{scope}: {r}");
            assert!(!ghosts[0].to_string().contains("t-ana"), "{r}");
        }
    });
}

async fn hears(m: &mut Mesa, copy: &crate::tests_board_players::Copy, canaries: &[&str]) {
    let heard = hear(&mut m.ana, 500, canaries).await;
    copy.take(&heard);
}
