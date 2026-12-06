// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! An oracle draw made at the table from no note's room — the palette, a
//! board (decided 2026-12-06) — goes to the table's log as a room's draw
//! does: the server draws, everyone at the table is told it, and the Secret
//! mode keeps it to the folder's owners as it keeps a roll. The draw's words
//! are the game master's act of drawing in public (as reading them aloud);
//! the name of the oracle table they came from is not told to a player who
//! does not see the note it lives in (ADR 0110 item 7, as a roll's source,
//! `table_source.rs`). A built-in table has no note and is named.

use serde_json::{Value, json};

use crate::tests::block_on;
use crate::tests_campaign::{Win, mesa};

const ODDS: [u32; 6] = [10, 30, 10, 10, 30, 10];
const HIDDEN: &str = "Segredos Zq/Oraculo Zq.md";

async fn ok(w: &mut Win, cmd: &str, args: Value) -> Value {
    let v = w.call(cmd, args).await;
    assert!(v.get("ok").is_some(), "{cmd}: {v}");
    v["ok"].clone()
}

fn draw(ask: Value, source: Option<&str>, name: Option<&str>, secret: bool) -> Value {
    json!({ "ask": ask, "source": source, "name": name, "path": null, "secret": secret, "table": null })
}

/// The table's entries `heard`.
fn entries(heard: &[Value]) -> Vec<Value> {
    heard
        .iter()
        .filter(|e| e["event"] == "table-entry")
        .map(|e| e["payload"].clone())
        .collect()
}

#[test]
fn a_draw_from_no_room_goes_to_the_table_and_names_no_hidden_table() {
    block_on(async {
        let mut m = mesa().await;
        ok(
            &mut m.owner,
            "create_note",
            json!({ "name": "Segredos Zq/Oraculo Zq", "text": "- zqfala\n\n^falas\n" }),
        )
        .await;
        ok(&mut m.owner, "reindex", json!({})).await;
        let look = json!({ "color": "#3b82f6", "styles": null });
        ok(&mut m.owner, "table_join", look.clone()).await;
        ok(&mut m.ana, "table_join", look.clone()).await;
        m.ana.hear(300).await;
        let table = json!({ "kind": "table", "entries": ["zqfala", "zqfala"] });
        // A table of a note she does not see: the words, not the name.
        let mine = ok(
            &mut m.owner,
            "table_oracle",
            draw(table.clone(), Some(HIDDEN), Some("Oraculo Zq"), false),
        )
        .await;
        assert_eq!(mine["kind"], "oracle", "{mine}");
        assert_eq!(mine["draw"]["words"], json!(["zqfala"]), "{mine}");
        assert_eq!(mine["draw"]["table_name"], "Oraculo Zq", "{mine}");
        // A question, a built-in table, a table of a note she sees: named.
        ok(
            &mut m.owner,
            "table_oracle",
            draw(
                json!({ "kind": "question", "odds": ODDS }),
                None,
                None,
                false,
            ),
        )
        .await;
        ok(
            &mut m.owner,
            "table_oracle",
            draw(
                json!({ "kind": "table", "entries": ["a"] }),
                None,
                Some("Reviravoltas"),
                false,
            ),
        )
        .await;
        ok(
            &mut m.owner,
            "table_oracle",
            draw(
                json!({ "kind": "table", "entries": ["b"] }),
                Some("Livre.md"),
                Some("Livre"),
                false,
            ),
        )
        .await;
        // Secret: to the owners only, as a roll.
        ok(
            &mut m.owner,
            "table_oracle",
            draw(
                json!({ "kind": "table", "entries": ["zqsegredo"] }),
                None,
                Some("Zq"),
                true,
            ),
        )
        .await;
        let heard = entries(&m.ana.hear(600).await);
        assert_eq!(heard.len(), 5, "{heard:?}");
        let text = json!(heard).to_string();
        for leak in ["Oraculo Zq", "Segredos Zq", "zqsegredo"] {
            assert!(!text.contains(leak), "{leak} reached her: {text}");
        }
        assert_eq!(heard[0]["draw"]["words"], json!(["zqfala"]), "{text}");
        assert_eq!(heard[0]["draw"]["table_name"], Value::Null, "{text}");
        assert_eq!(heard[1]["draw"]["kind"], "question", "{text}");
        assert_eq!(heard[2]["draw"]["table_name"], "Reviravoltas", "{text}");
        assert_eq!(heard[3]["draw"]["table_name"], "Livre", "{text}");
        assert_eq!(heard[4]["kind"], "secret", "{text}");
        // Paged and handed at a join, the same.
        let page = ok(
            &mut m.ana,
            "table_history",
            json!({ "before": null, "limit": 20 }),
        )
        .await;
        let joined = ok(&mut m.ana, "table_join", look.clone()).await;
        for (what, v) in [("page", &page), ("join", &joined)] {
            let t = v.to_string();
            assert!(t.contains("zqfala") && t.contains("Livre"), "{what}: {t}");
            for leak in ["Oraculo Zq", "Segredos Zq", "zqsegredo"] {
                assert!(!t.contains(leak), "{what}: {leak} reached her: {t}");
            }
        }
        // The game master reads it all.
        let his = ok(
            &mut m.owner,
            "table_history",
            json!({ "before": null, "limit": 20 }),
        )
        .await
        .to_string();
        for seen in ["Oraculo Zq", "zqsegredo"] {
            assert!(his.contains(seen), "{seen}: {his}");
        }
        // A player draws too; what is not a table's name or a note's path is refused.
        let hers = ok(
            &mut m.ana,
            "table_oracle",
            draw(
                json!({ "kind": "question", "odds": ODDS }),
                None,
                None,
                false,
            ),
        )
        .await;
        assert_eq!(hers["by"], "Ana", "{hers}");
        for bad in [
            draw(table.clone(), Some("../fora.md"), Some("x"), false),
            draw(table.clone(), None, Some("a\nb"), false),
            draw(table.clone(), None, Some(&"x".repeat(201)), false),
            draw(json!({ "kind": "table", "entries": [] }), None, None, false),
        ] {
            let r = m.owner.call("table_oracle", bad.clone()).await;
            assert_eq!(r["err"]["kind"], "refused", "{bad}: {r}");
        }
    });
}
