// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A base a table player asks sees only what that player sees (review of
//! 2026-12-06, finding 1): the files, the notes' properties, tags and
//! links, the backlinks, what a formula's `link(..)` reaches, the property
//! names offered and the count — as a share's base sees only the share
//! (`tests_shares`). The answer's own filter stays behind it.

use serde_json::{Value, json};

use crate::tests::block_on;
use crate::tests_campaign::{Win, mesa};

/// Words only the hidden notes of this test hold, beside `LEAKS`.
const HIDDEN: &[&str] = &[
    "Segredos Zq",
    "Conde Zq",
    "Sombra Zq",
    "Barão Zq",
    "Cripta Zq",
    "zqtrair",
    "zqchave",
    "zqsombra",
    "zqvalor",
    "zqtag",
];

const CONDE: &str =
    "---\nmotivo: zqtrair o rei\nzqchave: 45\ntags: [zqtagconde]\n---\nO conde. [[Aberta]]\n";
const SOMBRA: &str = "---\nzqsombra: zqvalor\n---\nA sombra. [[Livre]]\n";
const TAVERNA: &str = "---\naliado: \"[[Sombra Zq]]\"\noutro: \"veja [[Segredos Zq/Conde Zq|o nobre]]\"\npontos: 3\n---\nA taverna, [[Segredos Zq/Conde Zq]] e [[Livre]].\n";

fn query(text: &str) -> Value {
    json!({ "query": { "path": null, "text": text, "this": null, "view": null,
        "extra": [], "now": 0, "offset": 0, "lang": "pt" } })
}

fn clean(base: &Value) {
    let all = crate::tests_secret::heard(&base.to_string());
    for s in HIDDEN {
        assert!(!all.contains(s), "{s:?} reached a player: {base}");
    }
}

async fn made(owner: &mut Win, name: &str, text: &str) {
    let made = owner
        .call("create_note", json!({ "name": name, "text": text }))
        .await;
    assert!(made.get("ok").is_some(), "{made}");
}

#[test]
fn a_players_base_sees_only_the_notes_the_player_sees() {
    block_on(async {
        let mut m = mesa().await;
        made(&mut m.owner, "Segredos Zq/Conde Zq", CONDE).await;
        made(&mut m.owner, "Sombra Zq", SOMBRA).await;
        made(&mut m.owner, "Taverna", TAVERNA).await;
        let walked = m.owner.call("reindex", json!({})).await;
        assert!(walked.get("ok").is_some(), "{walked}");
        let released = m
            .owner
            .call(
                "campaign_release",
                json!({ "paths": ["Taverna.md"], "released": true }),
            )
            .await;
        assert!(released.get("ok").is_some(), "{released}");
        let secret = m
            .owner
            .call(
                "campaign_secret_name",
                json!({ "path": "Sombra Zq.md", "on": true }),
            )
            .await;
        assert!(secret.get("ok").is_some(), "{secret}");
        // Every way a formula reaches another note.
        let text = "filters: 'file.ext == \"md\"'\nformulas:\n  spy: 'link(\"Conde Zq\").asFile().properties'\n  spy2: 'link(\"Sombra Zq\").asFile().properties'\n  spytags: 'link(\"Conde Zq\").asFile().tags'\n  spylinks: 'link(\"Conde Zq\").asFile().links'\n  who: 'file.backlinks.map(value.toString()).join(\", \")'\n  out: 'file.links.map(value.toString()).join(\", \")'\n  tags: 'file.tags'\n  props: 'file.properties'\nviews:\n  - type: table\n    name: T\n    order: [file.name, formula.spy, formula.spy2, formula.spytags, formula.spylinks, formula.who, formula.out, formula.tags, formula.props, aliado, outro]\n";
        let base = m.ana.ask("query_base", query(text)).await;
        let result = &base["ok"];
        assert!(result.is_object(), "{base}");
        clean(&base);
        let rows: Vec<&str> = result["groups"][0]["rows"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|r| r["path"].as_str())
            .collect();
        let mut rows = rows;
        rows.sort_unstable();
        assert_eq!(rows, ["Aberta.md", "Livre.md", "Taverna.md"], "{base}");
        assert_eq!(result["total"], 3, "{base}");
        // A property's link to a hidden note is drawn as the note is.
        assert!(base.to_string().contains("veja o nobre 🔒"), "{base}");
        let names = result["properties"].as_array().unwrap();
        assert!(names.contains(&json!("pontos")), "{base}");
        for key in ["motivo", "zqchave", "zqsombra"] {
            assert!(!names.contains(&json!(key)), "{key}: {base}");
        }
        // The count past the view's limit counts the visible matches only.
        let limited = format!("{text}    limit: 1\n");
        let base = m.ana.ask("query_base", query(&limited)).await;
        clean(&base);
        assert_eq!(base["ok"]["total"], 3, "{base}");
        // The game master's base sees the whole folder.
        let theirs = m.owner.call("query_base", query(text)).await;
        assert!(
            theirs.to_string().contains("zqtrair"),
            "the owner reads every note: {theirs}"
        );
    });
}
