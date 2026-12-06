// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A roll on a random table that lives in a note a player does not see
//! never names that note to her (review of 2026-12-06, finding 3): not in
//! the entry the table tells, nor in its pages, nor in what a join hands
//! her, nor in the roll a room relays or keeps — though the note the roll
//! was made in is one she sees. A table she sees is still named.

use serde_json::{Value, json};

use crate::tests::block_on;
use crate::tests_campaign::{Win, mesa};

const ENCONTROS: &str = "| d6 | encontro |\n|---|---|\n| 1 | zqruina |\n\n^ruinas\n";
const SESSAO: &str = "Rolem `dice: [[Segredos Zq/Encontros Zq#^ruinas]]` agora.\n";
const HIDDEN: &str = "[[Segredos Zq/Encontros Zq#^ruinas]]";
const OPEN: &str = "[[Livre#^t]]";

fn clean(what: &str, v: &Value) {
    let all = crate::tests_secret::heard(&v.to_string());
    for s in ["Segredos Zq", "Encontros Zq", "ruinas", "zqruina"] {
        assert!(!all.contains(s), "{what}: {s:?} reached a player: {v}");
    }
}

async fn ok(w: &mut Win, cmd: &str, args: Value) -> Value {
    let v = w.call(cmd, args).await;
    assert!(v.get("ok").is_some(), "{cmd}: {v}");
    v
}

#[test]
fn a_roll_on_a_hidden_notes_table_never_names_it_to_a_player() {
    block_on(async {
        let mut m = mesa().await;
        for (name, text) in [("Segredos Zq/Encontros Zq", ENCONTROS), ("Sessão", SESSAO)] {
            ok(
                &mut m.owner,
                "create_note",
                json!({ "name": name, "text": text }),
            )
            .await;
        }
        ok(&mut m.owner, "reindex", json!({})).await;
        ok(
            &mut m.owner,
            "campaign_release",
            json!({ "paths": ["Sessão.md", "Tabuleiro.canvas"], "released": true }),
        )
        .await;
        let look = json!({ "color": "#3b82f6", "styles": null });
        ok(&mut m.owner, "table_join", look.clone()).await;
        ok(&mut m.ana, "table_join", look.clone()).await;
        m.ana.hear(300).await;
        // Told: the entry of a roll made from a note she sees.
        for source in [HIDDEN, OPEN] {
            ok(
                &mut m.owner,
                "table_roll",
                json!({ "notation": "1d6", "source": source, "path": "Sessão.md", "secret": false, "styles": null }),
            )
            .await;
        }
        let heard = m.ana.hear(500).await;
        let entries: Vec<&Value> = heard
            .iter()
            .filter(|e| e["event"] == "table-entry")
            .collect();
        assert_eq!(entries.len(), 2, "{heard:?}");
        clean("table-entry", &json!(heard));
        assert_eq!(entries[0]["payload"]["path"], "Sessão.md", "{heard:?}");
        assert_eq!(entries[1]["payload"]["roll"]["source"], OPEN, "{heard:?}");
        // Paged.
        let page = ok(
            &mut m.ana,
            "table_history",
            json!({ "before": null, "limit": 20 }),
        )
        .await;
        clean("table_history", &page);
        assert!(page.to_string().contains(OPEN), "{page}");
        // Handed at a join.
        ok(&mut m.ana, "table_leave", json!({})).await;
        let joined = ok(&mut m.ana, "table_join", look.clone()).await;
        clean("table_join", &joined);
        assert!(joined.to_string().contains(OPEN), "{joined}");
        // The game master is told it.
        let mine = ok(
            &mut m.owner,
            "table_history",
            json!({ "before": null, "limit": 20 }),
        )
        .await;
        assert!(mine.to_string().contains(HIDDEN), "{mine}");
        // In a room: the roll relayed, and kept for whoever joins.
        let board = "Tabuleiro.canvas";
        ok(&mut m.owner, "collab_join", json!({ "path": board })).await;
        ok(&mut m.ana, "collab_join", json!({ "path": board })).await;
        m.ana.hear(300).await;
        ok(
            &mut m.owner,
            "collab_roll",
            json!({ "path": board, "notation": "1d6", "source": HIDDEN }),
        )
        .await;
        let heard = m.ana.hear(500).await;
        assert!(
            heard.iter().any(|e| e["event"] == "collab-roll"),
            "the room hears the roll: {heard:?}"
        );
        clean("collab-roll", &json!(heard));
        let again = ok(&mut m.ana, "collab_join", json!({ "path": board })).await;
        assert_eq!(
            again["ok"]["rolls"].as_array().map(Vec::len),
            Some(1),
            "{again}"
        );
        clean("collab_join", &again);
        // The game master's own window keeps the source.
        let theirs = ok(&mut m.owner, "collab_join", json!({ "path": board })).await;
        assert_eq!(theirs["ok"]["rolls"][0]["source"], HIDDEN, "{theirs}");
    });
}
