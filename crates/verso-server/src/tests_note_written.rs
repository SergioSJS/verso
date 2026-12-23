// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A note a window writes is told to the players who see it, by name (the
//! review of 2026-12-22: the hit points on a player's token stayed where
//! they were when she opened the board, whoever changed them, for the
//! watcher reports nothing of what the server wrote itself). A note hidden
//! from them is never named.

use serde_json::{Value, json};

use crate::tests_campaign::{Win, mesa};

/// `note` written with a line more by `win`, as a token's hit points are.
async fn written(win: &mut Win, note: &str) {
    let read = win.call("read_text", json!({ "path": note })).await;
    let text = format!("{}\nmais\n", read["ok"]["text"].as_str().unwrap());
    let w = win
        .call(
            "write_text",
            json!({ "path": note, "text": text, "revision": read["ok"]["revision"] }),
        )
        .await;
    assert!(w.get("ok").is_some(), "{w}");
}

/// The payloads of the folder's changes among `heard`.
fn changes(heard: &[Value]) -> Vec<&Value> {
    heard
        .iter()
        .filter(|e| e["event"] == "folder-changed")
        .map(|e| &e["payload"])
        .collect()
}

#[test]
fn a_player_is_told_the_note_another_wrote_and_never_a_hidden_one() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let _ = m.ana.hear(1200).await;
        written(&mut m.owner, "Livre.md").await;
        let heard = m.ana.hear(2500).await;
        let told = changes(&heard);
        assert!(
            told.iter()
                .any(|c| c["changed"] == json!(["Livre.md"]) && c["written"] == json!([])),
            "{told:?}"
        );
        // Her window reads again that note alone, and who runs the table
        // hears which it was.
        written(&mut m.owner, "Livre.md").await;
        let heard = m.owner.hear(2500).await;
        let told = changes(&heard);
        assert!(
            told.iter()
                .any(|c| c["changed"] == json!([]) && c["written"] == json!(["Livre.md"])),
            "{told:?}"
        );
        // Hidden from her: `listen` refuses every canary of it.
        let _ = m.ana.hear(600).await;
        written(&mut m.owner, "Barão Zq.md").await;
        let heard = m.ana.listen(2500).await;
        assert_eq!(changes(&heard), Vec::<&Value>::new());
    });
}
