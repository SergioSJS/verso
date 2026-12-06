// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A table player's search counts only what she sees (review of
//! 2026-12-06, sweep of `campaign_serve`): the hits of hidden notes do not
//! take the places her `limit` asks for, so that a short page that comes
//! back empty never says a hidden note holds the words.

use serde_json::json;

use crate::tests::block_on;
use crate::tests_campaign::mesa;

const SEGREDO: &str = "zqoculto palavrachave palavrachave palavrachave palavrachave\n";

#[test]
fn a_hidden_notes_hits_do_not_take_the_places_of_a_players_page() {
    block_on(async {
        let mut m = mesa().await;
        for i in 0..3 {
            let made = m
                .owner
                .call(
                    "create_note",
                    json!({ "name": format!("Oculto {i}"), "text": SEGREDO }),
                )
                .await;
            assert!(made.get("ok").is_some(), "{made}");
        }
        let walked = m.owner.call("reindex", json!({})).await;
        assert!(walked.get("ok").is_some(), "{walked}");
        // The game master's page: hidden notes first.
        let theirs = m
            .owner
            .call("search", json!({ "words": "palavrachave", "limit": 1 }))
            .await;
        assert!(
            theirs.to_string().contains("Oculto"),
            "the hidden notes rank first: {theirs}"
        );
        for limit in [1, 2, 20] {
            let found = m
                .ana
                .ask("search", json!({ "words": "palavrachave", "limit": limit }))
                .await;
            assert_eq!(found["ok"][0]["path"], "Livre.md", "limit {limit}: {found}");
            assert!(!found.to_string().contains("Oculto"), "{found}");
        }
    });
}
