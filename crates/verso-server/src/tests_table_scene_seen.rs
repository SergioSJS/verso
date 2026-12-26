// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A scene she is not served is no scene to her (Fable 2026-11-21 server
//! B3), against a running server: a crafted `table_here` naming a secret
//! scene of a board she sees is told no ambience of it, nor its path, nor
//! its id; a join answers none of it; the paused scenes she is told name
//! no secret scene, by the answer or by the event.

use base64::Engine;
use serde_json::{Value, json};

use crate::access::{Level, NodeSet};
use crate::tests::block_on;
use crate::tests_board_players::exchange;
use crate::tests_campaign::{Mesa, mesa};
use crate::tests_table_ambience::{TAVERN, ambiences, at_table, tracks};

const BOARD: &str = "Cenas.canvas";
/// What she is never told: the secret scene's id and name.
const SECRET: &[&str] = &["zqs", "zqcofre"];

fn board() -> String {
    json!({ "nodes": [
        { "id": "s1", "type": "group", "label": "Sala", "x": 0, "y": 0, "width": 400, "height": 400,
          "verso": { "scene": { "version": 1 } } },
        { "id": "zqs", "type": "group", "label": "zqcofre", "x": 500, "y": 0, "width": 400, "height": 400,
          "verso": { "secret": true, "scene": { "version": 1 } } },
    ], "edges": [] })
    .to_string()
}

async fn staged() -> Mesa {
    let mut m = mesa().await;
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": BOARD, "base64": base64::engine::general_purpose::STANDARD.encode(board()) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let set = NodeSet {
        whole: Level::None,
        rows: [(m.ana_id.clone(), Level::See)].into_iter().collect(),
    };
    m.r.server.db.access_put(&m.id, BOARD, set).unwrap();
    crate::campaign::forget(&m.r.server, &m.id);
    tracks(&mut m).await;
    for w in [&mut m.owner, &mut m.ana] {
        at_table(w).await;
    }
    m
}

async fn play(m: &mut Mesa, scene: &str) {
    let r = m
        .owner
        .call(
            "table_play_scene",
            json!({ "at": { "board": BOARD, "scene": scene }, "path": TAVERN, "looping": true }),
        )
        .await;
    assert_eq!(r["ok"]["playback"]["scene"], scene, "{r}");
}

#[test]
fn a_player_who_claims_a_secret_scene_is_told_no_ambience_of_it() {
    block_on(async {
        let mut m = staged().await;
        play(&mut m, "zqs").await;
        // She says she plays the secret scene: one answer, as for any id.
        let (r, mut heard) = exchange(
            &mut m.ana,
            "table_here",
            json!({ "board": BOARD, "scene": "zqs" }),
            SECRET,
        )
        .await;
        assert!(r.get("ok").is_some(), "{r}");
        heard.extend(crate::tests_board_players::hear(&mut m.ana, 400, SECRET).await);
        assert!(ambiences(&heard).is_empty(), "{heard:?}");
        // Played again while she claims it: still nothing.
        play(&mut m, "zqs").await;
        let heard = crate::tests_board_players::hear(&mut m.ana, 400, SECRET).await;
        assert!(ambiences(&heard).is_empty(), "{heard:?}");
        // A join answers none of it.
        let (joined, _) = exchange(
            &mut m.ana,
            "table_join",
            json!({ "color": null, "styles": null }),
            SECRET,
        )
        .await;
        let pb = joined["ok"]["playback"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        assert!(!pb.iter().any(|p| p["channel"] == "ambience"), "{joined}");
        // The scene she is served is hers as ever.
        play(&mut m, "s1").await;
        let (_, mut heard) = exchange(
            &mut m.ana,
            "table_here",
            json!({ "board": BOARD, "scene": "s1" }),
            SECRET,
        )
        .await;
        heard.extend(crate::tests_board_players::hear(&mut m.ana, 400, SECRET).await);
        let told = ambiences(&heard);
        assert_eq!(told.len(), 1, "{heard:?}");
        assert_eq!(told[0]["scene"], "s1");
    });
}

#[test]
fn the_paused_scenes_a_player_is_told_name_no_secret_scene() {
    block_on(async {
        let mut m = staged().await;
        for scene in ["zqs", "s1"] {
            let r = m
                .owner
                .call(
                    "table_pause_set",
                    json!({ "table": null, "board": BOARD, "scene": scene, "paused": true }),
                )
                .await;
            assert!(r.get("ok").is_some(), "{r}");
        }
        // The events of the pauses, and the answer: s1 alone.
        let heard = crate::tests_board_players::hear(&mut m.ana, 400, SECRET).await;
        let told: Vec<&Value> = heard
            .iter()
            .filter(|e| e["event"] == "table-pause")
            .collect();
        assert!(!told.is_empty(), "{heard:?}");
        let (r, _) = exchange(
            &mut m.ana,
            "table_pauses",
            json!({ "table": null, "board": BOARD }),
            SECRET,
        )
        .await;
        assert_eq!(r["ok"]["scenes"], json!(["s1"]), "{r}");
        // The game master is told both.
        let r = m
            .owner
            .call("table_pauses", json!({ "table": null, "board": BOARD }))
            .await;
        let all = r["ok"]["scenes"].as_array().map_or(0, Vec::len);
        assert_eq!(all, 2, "{r}");
    });
}
