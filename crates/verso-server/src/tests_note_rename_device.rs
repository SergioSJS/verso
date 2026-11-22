// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A note renamed by a table player's device (`sync_rename`), against a
//! real server: the canary. The links of a note with secret blocks follow
//! the rename whoever is to write them — her device when it is told that
//! note whole and may put it back (ADR 0113 S8), the server otherwise,
//! "sem contar" — and she is never handed the secret text of a note she
//! does not edit. The server never leaves to her device a rewrite its put
//! would be refused (`Door::puts_back`): a folder's editor, the table on a
//! subfolder, is told a note outside it cut, and its rewrite is the
//! server's.

use base64::Engine as _;
use serde_json::{Value, json};

use crate::access::{Level, NodeSet};
use crate::tests::{folder_id, sign_in, start};
use crate::tests_board_players::exchange;
use crate::tests_campaign::{Mesa, Win, mesa};
use crate::tests_secret::{PORTO, SECRET, TAVERNA};

const NOTE: &str = "Taverna.md";
const FAR: &str = "Porto.md";
const MOVED: &str = "Porto2.md";

fn hash_of(files: &Value, path: &str) -> Option<String> {
    files["ok"]["files"]
        .as_array()?
        .iter()
        .find(|f| f["path"] == path)
        .and_then(|f| f["hash"].as_str().map(str::to_owned))
}

fn put(path: &str, text: &str, base: &str) -> Value {
    let bytes = text.as_bytes();
    json!({
        "path": path, "offset": 0, "size": bytes.len(),
        "hash": crate::sync::sha256(bytes), "base": base,
        "data": base64::engine::general_purpose::STANDARD.encode(bytes),
    })
}

/// Taverna (secret blocks, a link to Porto) and Porto in the table; Ana
/// edits Porto, and Taverna too when `edits` says so; the whole table
/// sees both.
async fn staged(edits: bool) -> Mesa {
    let mut m = mesa().await;
    for (name, text) in [("Taverna", TAVERNA), ("Porto", PORTO)] {
        let made = m
            .owner
            .call("create_note", json!({ "name": name, "text": text }))
            .await;
        assert!(made.get("ok").is_some(), "{made}");
    }
    let walked = m.owner.call("reindex", json!({})).await;
    assert!(walked.get("ok").is_some(), "{walked}");
    for (path, hers) in [(FAR, true), (NOTE, edits)] {
        let rows = if hers {
            [(m.ana_id.clone(), Level::Edit)].into_iter().collect()
        } else {
            Default::default()
        };
        let set = NodeSet {
            whole: Level::See,
            rows,
        };
        m.r.server.db.access_put(&m.id, path, set).unwrap();
    }
    crate::campaign::forget(&m.r.server, &m.id);
    m
}

async fn rename_by_her_device(ana: &mut Win, canaries: &[&str]) {
    let (state, _) = exchange(ana, "sync_state", json!({}), canaries).await;
    let base = hash_of(&state, FAR).expect("Porto is listed");
    let (got, _) = exchange(
        ana,
        "sync_rename",
        json!({ "from": FAR, "to": MOVED, "base": base }),
        canaries,
    )
    .await;
    assert!(got.get("ok").is_some(), "{got}");
}

/// What her device does after its own rename, as the desktop's sync does:
/// it rewrites the links in the notes it holds whole, then puts them back.
/// `None` when her device is told Taverna cut (its rewrite is not hers).
async fn her_device_rewrites(ana: &mut Win, canaries: &[&str]) -> Option<Value> {
    let (state, _) = exchange(ana, "sync_state", json!({}), canaries).await;
    let base = hash_of(&state, NOTE).expect("Taverna is listed");
    let (read, _) = exchange(
        ana,
        "sync_read",
        json!({ "path": NOTE, "offset": 0 }),
        canaries,
    )
    .await;
    let data = read["ok"]["data"].as_str().unwrap_or_default();
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data)
        .unwrap_or_default();
    let held = String::from_utf8_lossy(&bytes).into_owned();
    if !held.contains("zqbody") {
        return None;
    }
    let after = held.replace("[[Porto]]", "[[Porto2]]");
    let (done, _) = exchange(ana, "sync_put", put(NOTE, &after, &base), canaries).await;
    Some(done)
}

async fn taverna_follows(owner: &mut Win) {
    let read = owner.call("read_note", json!({ "path": NOTE })).await;
    let text = read["ok"]["text"].as_str().unwrap_or_default();
    assert!(
        text.contains("[[Porto2]]") && !text.contains("[[Porto]]"),
        "the link kept the old name: {text}"
    );
    for s in SECRET {
        assert!(text.contains(s), "the secret block lost {s:?}: {text}");
    }
}

/// She edits Taverna: her device holds it whole and puts its rewrite back.
#[test]
fn a_players_device_rename_follows_into_a_secret_note_she_edits() {
    crate::tests::block_on(async {
        let mut m = staged(true).await;
        rename_by_her_device(&mut m.ana, &[]).await;
        let done = her_device_rewrites(&mut m.ana, &[])
            .await
            .expect("she edits Taverna: told whole");
        assert!(done.get("ok").is_some(), "her put was refused: {done}");
        taverna_follows(&mut m.owner).await;
    });
}

/// She only sees Taverna: the server writes its rewrite, and nothing she
/// hears on the way carries a word of its secret blocks.
#[test]
fn a_players_device_rename_follows_into_a_secret_note_she_only_sees() {
    crate::tests::block_on(async {
        let mut m = staged(false).await;
        rename_by_her_device(&mut m.ana, SECRET).await;
        assert!(
            her_device_rewrites(&mut m.ana, SECRET).await.is_none(),
            "she was told Taverna whole"
        );
        let (changes, _) =
            exchange(&mut m.ana, "sync_changes", json!({ "since": 0 }), SECRET).await;
        assert!(changes.get("ok").is_some(), "{changes}");
        taverna_follows(&mut m.owner).await;
    });
}

/// A folder's editor, the table on a subfolder, Taverna and Porto outside
/// it: she edits Taverna in the window, yet her device is told it cut and
/// its put refused (`Veil::serves_whole` asks the table). Its rewrite is
/// then the server's, and the link follows.
#[test]
fn an_editors_device_rename_follows_into_a_secret_note_outside_the_table() {
    crate::tests::block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let id = folder_id(&r, &admin).await;
        let (mut owner, _) = Win::open(&r, &admin, &id).await;
        for (name, text) in [
            ("Mesa/Aberta", "aberta\n"),
            ("Taverna", TAVERNA),
            ("Porto", PORTO),
        ] {
            let made = owner
                .call("create_note", json!({ "name": name, "text": text }))
                .await;
            assert!(made.get("ok").is_some(), "{made}");
        }
        let walked = owner.call("reindex", json!({})).await;
        assert!(walked.get("ok").is_some(), "{walked}");
        let made = owner.call("campaign_make", json!({ "root": "Mesa" })).await;
        assert!(made.get("ok").is_some(), "{made}");
        let a = r
            .server
            .db
            .create_account("ana@casa.lan", "Ana", "pt", Some("a senha da ana"), false)
            .unwrap();
        r.server
            .db
            .grant(&id, &a.id, crate::db::Role::Editor)
            .unwrap();
        let b = sign_in(&r, "ana@casa.lan", "a senha da ana").await;
        let (mut ana, o) = Win::open(&r, &b, &id).await;
        assert!(o.get("ok").is_some(), "{o}");
        rename_by_her_device(&mut ana, &[]).await;
        if let Some(done) = her_device_rewrites(&mut ana, &[]).await {
            assert!(done.get("ok").is_some(), "her put was refused: {done}");
        }
        taverna_follows(&mut owner).await;
    });
}
