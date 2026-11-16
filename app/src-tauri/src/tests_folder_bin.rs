// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A synced folder deleted from the server (ADR 0123 item 6), against a
//! real server: the device's sync turns off and keeps its files, said as
//! deleted — live, while connected, and on the next start, when the
//! server's list names it in its folder trash. Nothing turns it on again
//! from the server.

use std::time::{Duration, Instant};

use super::tests_sync::{Running, device, serve, text};
use super::*;

fn until(secs: u64, what: &str, mut done: impl FnMut() -> bool) {
    let started = Instant::now();
    while !done() {
        assert!(
            started.elapsed() < Duration::from_secs(secs),
            "not in time: {what}"
        );
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// The folder put in the server's folder trash by its owner.
fn delete_on_server(r: &Running) {
    let server = r.server.upgrade().unwrap();
    let owner = server
        .db
        .owners_of(&r.folder)
        .unwrap()
        .into_iter()
        .next()
        .unwrap();
    let by = verso_server::admin::acts::By {
        actor: Some(&owner),
        address: None,
    };
    assert!(
        verso_server::folder_bin::delete(&server.db, Some(&server), &by, &owner, &r.folder)
            .unwrap()
    );
}

fn said_deleted(d: &super::tests_sync::Device) {
    let said = sync::off_status(d.ctx.config.as_deref(), &d.key);
    assert!(!said.on);
    assert_eq!(
        said.problem.as_deref(),
        Some(verso_contract::FOLDER_DELETED)
    );
    assert!(said.revoked.is_some());
    assert_eq!(text(d, "Sessao.md").as_deref(), Some("# Sessao\n"));
}

#[test]
fn a_synced_folder_deleted_from_the_server_turns_sync_off_live_and_keeps_the_files() {
    let r = serve(&[("Sessao.md", "# Sessao\n")]);
    let d = device(&r, &r.owner, &[]);
    let task = tauri::async_runtime::spawn(sync::run(Arc::clone(&d.ctx), Arc::clone(&d.s)));
    until(30, "the first pass", || {
        d.s.status().state == "synced" && text(&d, "Sessao.md").is_some()
    });
    delete_on_server(&r);
    until(30, "sync turned off", || {
        lock(&d.shown).iter().any(|s| {
            s.state == "off" && s.problem.as_deref() == Some(verso_contract::FOLDER_DELETED)
        })
    });
    tauri::async_runtime::block_on(task).unwrap();
    said_deleted(&d);
}

#[test]
fn a_device_away_when_its_folder_was_deleted_turns_sync_off_on_its_next_start() {
    let r = serve(&[("Sessao.md", "# Sessao\n")]);
    let d = device(&r, &r.owner, &[]);
    super::tests_sync::sync(&d);
    assert_eq!(text(&d, "Sessao.md").as_deref(), Some("# Sessao\n"));
    delete_on_server(&r);
    let task = tauri::async_runtime::spawn(sync::run(Arc::clone(&d.ctx), Arc::clone(&d.s)));
    tauri::async_runtime::block_on(task).unwrap();
    said_deleted(&d);
}
