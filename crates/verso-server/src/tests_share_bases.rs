// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A base asked through a share speaks the window's paths (ADR 0081 item
//! 11): what a formula says of where a file lies never names the folders
//! above the shared one, and a filter that names a folder finds it, written
//! by the window's path (a folder's own page) or by the owner's (a base of
//! the owner's inside the share). `verso-core/src/bases/place.rs`.

use serde_json::{Value, json};

use crate::tests::{block_on, put, sign_in, start};
use crate::tests_shares::{Win, ana, furnished};

fn query(filter: &str, this: Option<&str>) -> Value {
    let text = format!(
        "filters:\n  and:\n    - {filter}\nformulas:\n  onde: file.folder\n  todo: file.path\n  dito: file.file.toString()\n  elo: file.asLink()\n  volta: file.asLink().asFile().path\n  par: link(\"Fichas/Bardo\").asFile().path\nviews:\n  - type: table\n    name: T\n    groupBy:\n      property: file.folder\n    order: [file.name, file.folder, file.path, file.file, file.links, file.backlinks, formula.onde, formula.todo, formula.dito, formula.elo, formula.volta, formula.par]\n"
    );
    json!({ "query": { "path": null, "text": text, "this": this, "view": null,
        "extra": [], "now": 0, "offset": 0, "lang": "pt" } })
}

fn rows(base: &Value) -> Vec<&str> {
    base["ok"]["groups"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|g| g["rows"].as_array().unwrap())
        .filter_map(|r| r["path"].as_str())
        .collect()
}

#[test]
fn a_shares_base_speaks_the_windows_paths() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let (id, mut owner) = furnished(&r, &admin).await;
        let (ana, _) = ana(&r).await;
        for (name, text) in [
            ("Zqparte/Mesa/Fichas/Bardo", "Canta. [[Fora]]\n"),
            ("Zqparte/Mesa/Fora", "[[Fichas/Bardo]] e [[Zqsegredo]]\n"),
            ("Zqparte/Zqsegredo", "[[Bardo]]\n"),
        ] {
            let made = owner
                .call("create_note", json!({ "name": name, "text": text }))
                .await;
            assert!(made.get("ok").is_some(), "{made}");
        }
        let walked = owner.call("reindex", json!({})).await;
        assert!(walked.get("ok").is_some(), "{walked}");
        let (_, shared) = put(
            &r,
            &format!("/api/folders/{id}/shares"),
            json!({ "path": "Zqparte/Mesa", "email": "ana@casa.lan", "role": "reader" }),
            &admin,
        )
        .await;
        let share = shared["id"].as_str().unwrap().to_owned();
        let (mut w, _) = Win::open(&r, &ana, &share).await;

        // The folder's own page, by the window's path.
        let base = w
            .call(
                "query_base",
                query("file.inFolder(\"Fichas\")", Some("Fichas")),
            )
            .await;
        assert_eq!(rows(&base), ["Fichas/Bardo.md"], "{base}");
        let said = base.to_string();
        assert!(!said.contains("Zqparte"), "{base}");
        assert!(!said.contains("Zqsegredo"), "{base}");
        // Each way to say it says the window's.
        let cells = &base["ok"]["groups"][0]["rows"][0]["cells"];
        for (i, want) in [
            (1, json!({ "kind": "text", "value": "Fichas" })),
            (2, json!({ "kind": "text", "value": "Fichas/Bardo.md" })),
            (3, json!({ "kind": "file", "value": "Fichas/Bardo.md" })),
            (6, json!({ "kind": "text", "value": "Fichas" })),
            (7, json!({ "kind": "text", "value": "Fichas/Bardo.md" })),
            (8, json!({ "kind": "text", "value": "Fichas/Bardo.md" })),
            (10, json!({ "kind": "text", "value": "Fichas/Bardo.md" })),
            (11, json!({ "kind": "text", "value": "Fichas/Bardo.md" })),
        ] {
            assert_eq!(cells[i], want, "cell {i}: {base}");
        }
        assert_eq!(cells[9]["value"]["path"], "Fichas/Bardo.md", "{base}");

        // The owner's own bases name the folder by the owner's path.
        for filter in [
            "file.inFolder(\"Zqparte/Mesa/Fichas\")",
            "file.folder == \"Zqparte/Mesa/Fichas\"",
            "file.path.startsWith(\"Zqparte/Mesa/Fichas/\")",
        ] {
            let base = w.call("query_base", query(filter, None)).await;
            assert_eq!(rows(&base), ["Fichas/Bardo.md"], "{filter}: {base}");
        }
        let root = w
            .call("query_base", query("file.folder == \"Zqparte/Mesa\"", None))
            .await;
        assert_eq!(rows(&root), ["Fora.md"], "{root}");
        let all = w
            .call("query_base", query("file.inFolder(\"Zqparte/Mesa\")", None))
            .await;
        assert_eq!(rows(&all).len(), 2, "{all}");

        // The owner reads the owner's paths, as before.
        let theirs = owner
            .call(
                "query_base",
                query("file.inFolder(\"Zqparte/Mesa/Fichas\")", None),
            )
            .await;
        assert_eq!(rows(&theirs), ["Zqparte/Mesa/Fichas/Bardo.md"], "{theirs}");
    });
}
