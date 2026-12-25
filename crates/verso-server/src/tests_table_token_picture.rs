// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A token's picture served to its player (the QA server's finding of
//! 2026-11-18: `/f/<folder>/Personagens/Ana%20token.png` answered 404 after
//! she signed in again, 200 before, and her token showed a letter). Her
//! sheet, a note she edits, names its picture in `token-image`; the board's
//! token is the sheet's card.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::json;

use crate::access::{Level, NodeSet};
use crate::tests::{get, sign_in};
use crate::tests_campaign::{PNG, mesa};

const SHEET: &str = "---\ntype: personagem\ntoken-image: \"[[Ana token.png]]\"\n---\n\n# Ana\n";
const PICTURE: &str = "Personagens/Ana%20token.png";

#[test]
fn her_sheets_token_picture_is_served_to_her_before_and_after_she_signs_in_again() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let made = m
            .owner
            .call(
                "create_note",
                json!({ "name": "Personagens/Ana", "text": SHEET }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": "Personagens/Ana token.png", "base64": PNG }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let board = json!({ "nodes": [
            { "id": "t-ana", "type": "file", "file": "Personagens/Ana.md", "x": 0, "y": 0, "width": 64, "height": 64,
              "verso": { "token": { "size": 1 } } } ], "edges": [] });
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": "Cripta.canvas", "base64": STANDARD.encode(board.to_string()) }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let walked = m.owner.call("reindex", json!({})).await;
        assert!(walked.get("ok").is_some(), "{walked}");
        let sheet = NodeSet {
            whole: Level::None,
            rows: [(m.ana_id.clone(), Level::Edit)].into_iter().collect(),
        };
        m.r.server
            .db
            .access_put(&m.id, "Personagens/Ana.md", sheet)
            .unwrap();
        crate::campaign::forget(&m.r.server, &m.id);
        let url = format!("/f/{}/{PICTURE}", m.id);
        let ana = sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let (first, _) = get(&m.r, &url, Some(&ana)).await;
        let bia = sign_in(&m.r, "bia@casa.lan", "a senha da bia").await;
        let (hers_not, _) = get(&m.r, &url, Some(&bia)).await;
        // She signs in again.
        let again = sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let (second, _) = get(&m.r, &url, Some(&again)).await;
        let (old, _) = get(&m.r, &url, Some(&ana)).await;
        assert_eq!(
            (first, second, old, hers_not),
            (200, 200, 200, 404),
            "Ana first, Ana again, her first session, Bia"
        );
        // The sheet moved out of its folder and back: by a window, then by
        // the game master's device (his folder synced to the server).
        for (out, back) in [(
            json!({ "paths": ["Personagens/Ana.md"], "folder": "" }),
            json!({ "paths": ["Ana.md"], "folder": "Personagens" }),
        )] {
            let r = m.owner.call("move_entries", out).await;
            assert!(r.get("ok").is_some(), "{r}");
            let r = m.owner.call("move_entries", back).await;
            assert!(r.get("ok").is_some(), "{r}");
        }
        let again = sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let (moved_window, _) = get(&m.r, &url, Some(&again)).await;
        let hash = |state: &serde_json::Value, p: &str| {
            state["ok"]["files"]
                .as_array()
                .and_then(|f| f.iter().find(|f| f["path"] == p))
                .map(|f| f["hash"].clone())
                .unwrap_or_default()
        };
        for (from, to) in [
            ("Personagens/Ana.md", "Ana.md"),
            ("Ana.md", "Personagens/Ana.md"),
        ] {
            let state = m.owner.call("sync_state", json!({})).await;
            let r = m
                .owner
                .call(
                    "sync_rename",
                    json!({ "from": from, "to": to, "base": hash(&state, from) }),
                )
                .await;
            assert!(r.get("ok").is_some(), "{r}");
        }
        let again = sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let (moved_device, _) = get(&m.r, &url, Some(&again)).await;
        let sheet = m
            .ana
            .call("read_note", json!({ "path": "Personagens/Ana.md" }))
            .await;
        assert_eq!(
            (moved_window, moved_device),
            (200, 200),
            "moved by a window, by a device; her sheet: {sheet}"
        );
    });
}

/// The picture made after the sheet named it (the token maker on the game
/// master's device, his folder synced to the server): served once it
/// arrives, the player's earlier ask not kept.
#[test]
fn a_picture_that_arrives_by_sync_after_she_asked_is_served() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let made = m
            .owner
            .call(
                "create_note",
                json!({ "name": "Personagens/Ana", "text": SHEET }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let walked = m.owner.call("reindex", json!({})).await;
        assert!(walked.get("ok").is_some(), "{walked}");
        let sheet = NodeSet {
            whole: Level::None,
            rows: [(m.ana_id.clone(), Level::Edit)].into_iter().collect(),
        };
        m.r.server
            .db
            .access_put(&m.id, "Personagens/Ana.md", sheet)
            .unwrap();
        crate::campaign::forget(&m.r.server, &m.id);
        let url = format!("/f/{}/{PICTURE}", m.id);
        let ana = sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let (before, _) = get(&m.r, &url, Some(&ana)).await;
        let bytes = STANDARD.decode(PNG).unwrap();
        let put = m
            .owner
            .call(
                "sync_put",
                json!({ "path": "Personagens/Ana token.png", "offset": 0, "size": bytes.len(),
                    "hash": crate::sync::sha256(&bytes), "base": null, "data": PNG, "like": [] }),
            )
            .await;
        assert_eq!(put["ok"]["done"], true, "{put}");
        let (after, _) = get(&m.r, &url, Some(&ana)).await;
        let again = sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let (signed_again, _) = get(&m.r, &url, Some(&again)).await;
        assert_eq!((before, after, signed_again), (404, 200, 200));
    });
}
