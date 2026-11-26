// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The Universal VTT import's "players do not see this picture yet" (ADR
//! 0121 item 7, step T9; Status item 14; N-I8), against a running server. A
//! new file takes its folder's access, so a map's picture put in a folder a
//! table has released would sync to every player's device before any fog
//! exists. The import makes its new folder hidden (`access_set`) BEFORE it
//! writes the picture; these tests are the server's half: with the folder
//! hidden first, a player is sent neither the picture, nor its name, nor a
//! byte of it, by any way in (the sync, the file route, the reads, the
//! events); until the game master shows it. The control (a folder not
//! hidden first) shows the instruments do see a leak. The window's half, the
//! order of the calls, is `app/ui/test/uvtt.test.mjs`.

use base64::Engine;
use serde_json::{Value, json};

use crate::tests::{block_on, get, sign_in};
use crate::tests_campaign::{Mesa, mesa, strings};

const PICTURE: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

fn level(whole: &str) -> Value {
    json!({ "kind": "set", "set": { "whole": whole, "rows": [] }, "secret_name": null })
}

async fn ok(v: Value) -> Value {
    assert!(v.get("ok").is_some(), "{v}");
    v
}

/// A folder the table has released: what a map's folder is put in.
async fn released(m: &mut Mesa, folder: &str) {
    ok(m.owner
        .call("create_folder", json!({ "path": folder }))
        .await)
    .await;
    ok(m.owner
        .call(
            "access_set",
            json!({ "paths": [folder], "change": level("see") }),
        )
        .await)
    .await;
}

/// The import's writes: its folder, hidden first or not, then the picture.
async fn import(m: &mut Mesa, folder: &str, hide: bool) -> String {
    ok(m.owner
        .call("create_folder", json!({ "path": folder }))
        .await)
    .await;
    if hide {
        ok(m.owner
            .call(
                "access_set",
                json!({ "paths": [folder], "change": level("none") }),
            )
            .await)
        .await;
    }
    let path = format!("{folder}/zqimport.png");
    ok(m.owner
        .call("create_file", json!({ "path": path, "base64": PICTURE }))
        .await)
    .await;
    ok(m.owner.call("reindex", json!({})).await).await;
    path
}

/// Every way a player's window or device can learn of `path`.
async fn player_knows(m: &mut Mesa, path: &str) -> Vec<&'static str> {
    let mut ways = Vec::new();
    let state = m.ana.ask("sync_state", json!({})).await;
    if strings_of_files(&state).contains(&path.to_owned()) {
        ways.push("sync_state");
    }
    let log = m.ana.ask("sync_changes", json!({ "since": 0 })).await;
    if log.to_string().contains("zqimport") {
        ways.push("sync_changes");
    }
    let read = m
        .ana
        .ask("sync_read", json!({ "path": path, "offset": 0 }))
        .await;
    if read.get("ok").is_some() {
        ways.push("sync_read");
    }
    let listed = strings(&m.ana.call("list_files", json!({})).await["ok"]);
    if listed.contains(&path.to_owned()) {
        ways.push("list_files");
    }
    let b = sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
    let (status, _) = get(&m.r, &format!("/f/{}/{path}", m.id), Some(&b)).await;
    if status == 200 {
        ways.push("route");
    }
    ways
}

fn strings_of_files(state: &Value) -> Vec<String> {
    state["ok"]["files"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|f| f["path"].as_str().map(str::to_owned))
        .collect()
}

#[test]
fn control_a_picture_put_in_a_released_folder_without_hiding_it_first_reaches_the_player() {
    block_on(async {
        let mut m = mesa().await;
        released(&mut m, "Mapas").await;
        m.ana.hear(300).await;
        let path = import(&mut m, "Mapas/Gruta", false).await;
        let ways = player_knows(&mut m, &path).await;
        assert!(
            ways.contains(&"sync_state") && ways.contains(&"route"),
            "the new picture took its folder's access, so the player has it: {ways:?}"
        );
    });
}

#[test]
fn a_picture_written_into_a_folder_hidden_first_reaches_no_player_until_shown() {
    block_on(async {
        let mut m = mesa().await;
        released(&mut m, "Mapas").await;
        m.ana.hear(300).await;
        let path = import(&mut m, "Mapas/Cripta", true).await;
        // No way in: the sync's state and log, its bytes, the listing, the file route.
        let ways = player_knows(&mut m, &path).await;
        assert!(
            ways.is_empty(),
            "a hidden picture reached a player: {ways:?}"
        );
        // Nothing was told to the player's window about it either.
        let heard = m.ana.hear(500).await;
        assert!(
            !heard
                .iter()
                .any(|e| e.to_string().contains("zqimport") || e.to_string().contains("Cripta")),
            "a player was told of the hidden folder: {heard:?}"
        );
        // The game master has it.
        assert!(strings(&m.owner.call("list_files", json!({})).await["ok"]).contains(&path));
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(
                m.owner
                    .ask("sync_read", json!({ "path": path, "offset": 0 }))
                    .await["ok"]["data"]
                    .as_str()
                    .unwrap_or_default(),
            )
            .unwrap_or_default();
        assert!(bytes.starts_with(b"\x89PNG"));
        // Shown (the folder to the whole table): then it is the player's.
        ok(m.owner
            .call(
                "access_set",
                json!({ "paths": ["Mapas/Cripta"], "change": level("see") }),
            )
            .await)
        .await;
        let ways = player_knows(&mut m, &path).await;
        assert!(
            ways.contains(&"sync_state") && ways.contains(&"route"),
            "{ways:?}"
        );
    });
}

// The window's own order, as the app runs it on a UniVerso (the
// maintainer's 2026-11-26 report: "Não foi possível esconder a pasta dos
// jogadores"): the import makes its folder on the device's own disk, and an
// empty folder does not sync, so the server is asked to hide a folder it has
// not seen yet. A pure hide (the whole table "none", no row, nothing else)
// may name such a path (ADR 0113 item 2); the set holds for whatever comes
// in under it later. Any other change on such a path is refused as before.

/// The device sending a new file by the sync, as the app's sync does.
async fn synced(m: &mut Mesa, path: &str) {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(PICTURE)
        .unwrap_or_default();
    ok(m.owner
        .ask(
            "sync_put",
            json!({
                "path": path, "offset": 0, "size": bytes.len(),
                "hash": crate::sync::sha256(&bytes), "base": null,
                "data": PICTURE,
            }),
        )
        .await)
    .await;
    ok(m.owner.call("reindex", json!({})).await).await;
}

fn refusal(v: &Value) -> &str {
    v["err"]["message"].as_str().unwrap_or_default()
}

#[test]
fn a_folder_the_server_has_not_seen_is_hidden_and_what_syncs_into_it_reaches_no_player() {
    block_on(async {
        let mut m = mesa().await;
        released(&mut m, "Mapas").await;
        // A row left by an earlier file of that name, shown to the table:
        // the hide covers it too.
        m.r.server
            .db
            .access_put(
                &m.id,
                "Mapas/Gruta/zqvelha.png",
                crate::access::NodeSet {
                    whole: crate::access::Level::See,
                    rows: std::collections::BTreeMap::new(),
                },
            )
            .unwrap();
        m.ana.hear(300).await;
        // "Mapas/Gruta" is on no disk of the server yet: hidden all the same.
        ok(m.owner
            .call(
                "access_set",
                json!({ "paths": ["Mapas/Gruta"], "change": level("none") }),
            )
            .await)
        .await;
        // Then the picture arrives by the device's sync, and another by the
        // window's own write.
        let path = "Mapas/Gruta/zqimport.png";
        synced(&mut m, path).await;
        ok(m.owner
            .call(
                "create_file",
                json!({ "path": "Mapas/Gruta/zqvelha.png", "base64": PICTURE }),
            )
            .await)
        .await;
        ok(m.owner.call("reindex", json!({})).await).await;
        let old = player_knows(&mut m, "Mapas/Gruta/zqvelha.png").await;
        assert!(
            old.is_empty(),
            "a row left below the hide showed a picture: {old:?}"
        );
        let ways = player_knows(&mut m, path).await;
        assert!(
            ways.is_empty(),
            "a hidden picture reached a player: {ways:?}"
        );
        let state = m.ana.ask("sync_state", json!({})).await;
        assert!(
            !strings_of_files(&state).iter().any(|p| p.contains("Gruta")),
            "a player's device was sent the hidden folder: {state}"
        );
        let heard = m.ana.hear(500).await;
        assert!(
            !heard.iter().any(|e| e.to_string().contains("Gruta")),
            "a player was told of the hidden folder: {heard:?}"
        );
        // The game master has it.
        assert!(
            strings(&m.owner.call("list_files", json!({})).await["ok"]).contains(&path.to_owned())
        );
        // The access the window reads back is the hide.
        let got = m
            .owner
            .call("access_get", json!({ "paths": ["Mapas/Gruta"] }))
            .await;
        assert_eq!(got["ok"][0]["set"]["whole"], "none", "{got}");
        // Shown: then it is the player's (the instruments do see it).
        ok(m.owner
            .call(
                "access_set",
                json!({ "paths": ["Mapas/Gruta"], "change": level("see") }),
            )
            .await)
        .await;
        let ways = player_knows(&mut m, path).await;
        assert!(
            ways.contains(&"sync_state") && ways.contains(&"route"),
            "{ways:?}"
        );
    });
}

#[test]
fn only_a_pure_hide_may_name_a_path_the_server_has_not_seen() {
    block_on(async {
        let mut m = mesa().await;
        let ana = m.ana_id.clone();
        for change in [
            level("see"),
            level("edit"),
            json!({ "kind": "set", "set": { "whole": "none", "rows": [{ "account": ana, "level": "none" }] }, "secret_name": null }),
            json!({ "kind": "set", "set": { "whole": "none", "rows": [{ "account": ana, "level": "see" }] }, "secret_name": null }),
            json!({ "kind": "set", "set": { "whole": "none", "rows": [] }, "secret_name": true }),
            json!({ "kind": "set", "set": { "whole": "none", "rows": [] }, "secret_name": false }),
            json!({ "kind": "set", "set": { "whole": "none", "rows": [] }, "secret_name": null, "keep_exceptions": true }),
            json!({ "kind": "follow" }),
        ] {
            let v = m
                .owner
                .call(
                    "access_set",
                    json!({ "paths": ["Nunca Zq/Vista"], "change": change }),
                )
                .await;
            assert_eq!(refusal(&v), "not a path of this folder", "{change}: {v}");
        }
        // Nothing was kept of any of them.
        assert!(
            !m.r.server
                .db
                .access_has_own(&m.id, "Nunca Zq/Vista")
                .unwrap()
        );
        // Not confined: refused, hide or not.
        for path in ["../Fora", "/Fora", "Mapas/../../Fora"] {
            let v = m
                .owner
                .call(
                    "access_set",
                    json!({ "paths": [path], "change": level("none") }),
                )
                .await;
            assert!(v.get("err").is_some(), "{path}: {v}");
        }
        // A player hides nothing, seen or not.
        let v = m
            .ana
            .call(
                "access_set",
                json!({ "paths": ["Nunca Zq/Vista"], "change": level("none") }),
            )
            .await;
        assert!(v.get("err").is_some(), "{v}");
    });
}

#[test]
fn a_hide_of_a_path_not_seen_outside_every_table_is_refused() {
    block_on(async {
        let mut m = mesa().await;
        ok(m.owner.call("campaign_unmake", json!({ "root": "" })).await).await;
        ok(m.owner
            .call("campaign_make", json!({ "root": "Mundo Zq" }))
            .await)
        .await;
        let v = m
            .owner
            .call(
                "access_set",
                json!({ "paths": ["Fora Zq/Nova"], "change": level("none") }),
            )
            .await;
        assert_eq!(refusal(&v), "not inside a table", "{v}");
        // Inside the table, the same hide is kept.
        ok(m.owner
            .call(
                "access_set",
                json!({ "paths": ["Mundo Zq/Nova"], "change": level("none") }),
            )
            .await)
        .await;
    });
}
