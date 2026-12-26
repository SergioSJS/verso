// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The label of a block a table player lists is cut from the line as she
//! is served it (review of 2026-12-06, finding 2): a link to a hidden note
//! is drawn as `read_note` draws it, and a link the cut leaves open names
//! nothing.

use serde_json::{Value, json};

use crate::tests::block_on;
use crate::tests_campaign::mesa;

const CONDE: &str = "O conde zqconde.\n";
const TAVERNA: &str = "- Encontro com [[Segredos Zq/Conde Zq]] à meia-noite ^enc\n\nUma linha longa sobre a viagem até a fronteira norte onde por fim viram [[Segredos Zq/Conde Zq]] ^longa\n\nVeja [[Livre]] agora. ^livre\n\n## O plano de [[Mapa Zq]]\n\nTexto do plano. ^plano\n";

fn label<'a>(blocks: &'a Value, id: &str) -> &'a str {
    blocks["ok"]["blocks"]
        .as_array()
        .unwrap()
        .iter()
        .find(|b| b["id"] == id)
        .and_then(|b| b["label"].as_str())
        .unwrap_or_else(|| panic!("{id} in {blocks}"))
}

#[test]
fn a_block_label_a_player_lists_is_cut_from_the_veiled_line() {
    block_on(async {
        let mut m = mesa().await;
        for (name, text) in [("Segredos Zq/Conde Zq", CONDE), ("Taverna", TAVERNA)] {
            let made = m
                .owner
                .call("create_note", json!({ "name": name, "text": text }))
                .await;
            assert!(made.get("ok").is_some(), "{made}");
        }
        let released = m
            .owner
            .call(
                "campaign_release",
                json!({ "paths": ["Taverna.md"], "released": true }),
            )
            .await;
        assert!(released.get("ok").is_some(), "{released}");
        let blocks = m.ana.ask("list_block_ids", json!({ "kinds": [] })).await;
        let all = crate::tests_secret::heard(&blocks.to_string());
        for s in ["Segredos Zq", "Segre", "zqconde"] {
            assert!(!all.contains(s), "{s:?} reached a player: {blocks}");
        }
        assert_eq!(
            label(&blocks, "enc"),
            "Encontro com Conde Zq 🔒 à meia-noite",
            "{blocks}"
        );
        assert_eq!(label(&blocks, "plano"), "O plano de ▒▒▒▒", "{blocks}");
        assert_eq!(
            label(&blocks, "longa"),
            "Uma linha longa sobre a viagem até a fronteira norte onde por fim viram…",
            "{blocks}"
        );
        assert_eq!(label(&blocks, "livre"), "Veja [[Livre]] agora.", "{blocks}");
        // The game master's labels are the file's.
        let theirs = m.owner.call("list_block_ids", json!({ "kinds": [] })).await;
        assert_eq!(
            label(&theirs, "enc"),
            "Encontro com [[Segredos Zq/Conde Zq]] à meia-noite",
            "{theirs}"
        );
    });
}
