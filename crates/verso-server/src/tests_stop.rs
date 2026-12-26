// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A server told to stop writes what its rooms hold (the review of
//! 2026-12-22: the words typed in the last seconds before an update of the
//! server were in no file).

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::json;
use yrs::{Doc, Text, Transact};

use crate::tests_campaign::mesa;

#[test]
fn what_a_room_holds_is_in_its_file_when_the_server_stops() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let joined = m
            .owner
            .call("collab_join", json!({ "path": "Livre.md" }))
            .await;
        assert!(joined.get("ok").is_some(), "{joined}");
        let doc = Doc::new();
        let text = doc.get_or_insert_text(crate::collab::TEXT);
        let update = {
            let mut txn = doc.transact_mut();
            text.insert(&mut txn, 0, "antes de parar ");
            txn.encode_update_v1()
        };
        let sent = m
            .owner
            .call(
                "collab_update",
                json!({ "path": "Livre.md", "update": STANDARD.encode(update) }),
            )
            .await;
        assert!(sent.get("ok").is_some(), "{sent}");
        // Long before the room's own pace.
        crate::collab::write_every_room(&m.r.server);
        let read = m
            .owner
            .call("read_text", json!({ "path": "Livre.md" }))
            .await;
        assert!(
            read["ok"]["text"]
                .as_str()
                .is_some_and(|t| t.contains("antes de parar ")),
            "{read}"
        );
    });
}
