// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A folder no longer served **rests** (ADR 0117 D2, decided 2026-11-13:
//! "the table, its chat and rolls are kept"): its registration, its table,
//! its players and their grants stay in the database, and no one reaches
//! it until it is served again, under the same id. Until 2026-11-13 an
//! untick deleted the registration at the next start, and the database's
//! cascade took the table, the chat, the rolls, the shares, the read links
//! and the bin with it.
//!
//! And a served folder's name is **its own for good**: it was given by the
//! order of the folders ticked (`Campanha`, `Campanha (2)`), so unticking
//! the first handed its name — and the registration under it, players and
//! all — to the second (a visibility leak: Ana, invited to one folder,
//! read the other).

use serde_json::json;

use super::tests::{Lab, call, run};
use super::tests_accounts::accept;
use super::tests_seat::{ask, seated, server_of};

/// The lab, its folders watched by a scan instead of the operating
/// system's watcher: these tests are about names and registrations, and
/// on macOS each folder opened registers with `fseventsd`, which under the
/// release battery's load took more than the 30 seconds a message is
/// waited for (2026-11-22; `verso_fs::scan_instead_for_tests`).
fn lab() -> Lab {
    let lab = super::tests::lab();
    verso_fs::scan_instead_for_tests(lab.notes.path());
    lab
}

/// A directory elsewhere for a second folder, watched by a scan as the lab's.
fn elsewhere() -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    verso_fs::scan_instead_for_tests(dir.path());
    dir
}

/// The owner's window sits at `folder`, makes the whole of it a table,
/// releases every note and invites one player: the invitation's link.
async fn table_with_invite(lab: &Lab, folder: &std::path::Path) -> String {
    let seat = lab.local.sit(folder).expect("the owner's window sits");
    let mut gm = seated(&seat).await;
    let made = ask(&mut gm, 1, "campaign_make", json!({ "root": "" })).await;
    assert!(made.get("ok").is_some(), "{made}");
    let all = ask(&mut gm, 2, "campaign_release_all", json!({ "root": "" })).await;
    assert!(all.get("ok").is_some(), "{all}");
    seat.acted("campaign_invite").unwrap();
    let invited = ask(&mut gm, 3, "campaign_invite", json!({ "root": "" })).await;
    invited["ok"]["link"]
        .as_str()
        .unwrap_or_default()
        .to_owned()
}

fn serve_only(lab: &mut Lab, folders: &[&std::path::Path]) {
    lab.local.stop();
    let mut s = lab.local.settings().unwrap();
    s.folders = folders
        .iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect();
    lab.local.set_settings(&s).unwrap();
    lab.serve();
}

/// What `cookie`'s window reads of note `note` in folder `id`: the text,
/// or `None` when the folder or the note is refused.
async fn reads(lab: &Lab, cookie: &str, id: &str, note: &str) -> Option<String> {
    let mut ws = lab.connect(cookie).await.ok()?;
    let opened = call(&mut ws, 1, "open_server_folder", json!({ "id": id })).await;
    opened.get("ok")?;
    let read = call(&mut ws, 2, "read_note", json!({ "path": note })).await;
    read.get("ok").map(|r| r.to_string())
}

/// [`reads`] for a note that is there: tried again, for at most 30 seconds,
/// while it is refused. A player is shown a note only once the folder's log
/// keeps it (`Veil::unlogged`, 2026-11-06: what has not been judged is not
/// shown), and the log learns the folder's notes in the background, after
/// an opening answers (`rpc_open::open`, `sync::reconcile_key`): a read
/// sent right behind the opening, under load, is answered "not found" and
/// the next one is not. A note that must stay hidden is asked with
/// [`reads`], once: waiting could only hide a leak, never show one.
async fn reads_once_judged(lab: &Lab, cookie: &str, id: &str, note: &str) -> Option<String> {
    let until = std::time::Instant::now() + std::time::Duration::from_secs(30);
    loop {
        let read = reads(lab, cookie, id, note).await;
        if read.is_some() || std::time::Instant::now() >= until {
            return read;
        }
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }
}

async fn listed(lab: &Lab, cookie: &str) -> Vec<String> {
    let (_, mine) = lab.get("/api/folders", Some(cookie)).await;
    mine["folders"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|f| f["id"].as_str().map(str::to_owned))
                .collect()
        })
        .unwrap_or_default()
}

#[test]
fn a_folder_no_longer_served_keeps_its_table_and_players() {
    run(async {
        let mut lab = lab();
        let campanha = lab.notes.path().join("Campanha");
        let outra = lab.notes.path().join("Outra");
        crate::data::ensure_dir(&outra).unwrap();
        crate::data::write_for_tests(&outra.join("o.md"), "# O\n");
        lab.serve();
        let link = table_with_invite(&lab, &campanha).await;
        let ana = accept(&lab, &link, "ana@example.org", "Ana").await;
        let id = server_of(&lab)
            .db
            .folder_by_dir("Campanha")
            .unwrap()
            .unwrap()
            .id;
        assert!(
            reads_once_judged(&lab, &ana, &id, "Sessao.md")
                .await
                .is_some()
        );

        // Unticked: nothing of it reaches Ana, by the list or by its id.
        serve_only(&mut lab, &[&outra]);
        assert!(!listed(&lab, &ana).await.contains(&id));
        assert!(reads(&lab, &ana, &id, "Sessao.md").await.is_none());
        // …but the registration, the table and Ana's place are kept.
        let server = server_of(&lab);
        assert!(
            server.db.folder(&id).unwrap().is_some(),
            "the folder's row was deleted"
        );
        assert!(
            crate::access::has_table(&server, &id),
            "the table went with the untick"
        );

        // Served again: the same id, the same table, Ana back at it.
        serve_only(&mut lab, &[&campanha, &outra]);
        let again = server_of(&lab)
            .db
            .folder_by_dir("Campanha")
            .unwrap()
            .unwrap()
            .id;
        assert_eq!(again, id, "served again under a new id");
        assert!(listed(&lab, &ana).await.contains(&id));
        assert!(
            reads_once_judged(&lab, &ana, &id, "Sessao.md")
                .await
                .is_some()
        );
    });
}

#[test]
fn a_name_is_never_handed_to_another_folder() {
    run(async {
        let mut lab = lab();
        let first = lab.notes.path().join("Campanha");
        let elsewhere = elsewhere();
        let second = elsewhere.path().join("Campanha");
        crate::data::ensure_dir(&second).unwrap();
        crate::data::write_for_tests(&second.join("Outro.md"), "# Outro\nsó da segunda\n");
        serve_only(&mut lab, &[&first, &second]);
        assert_eq!(
            lab.local.served_name_for_tests(&second).as_deref(),
            Some("Campanha (2)")
        );
        // Ana is a player at the first folder's table only.
        let link = table_with_invite(&lab, &first).await;
        let ana = accept(&lab, &link, "ana@example.org", "Ana").await;

        // The first unticked: the second keeps its own name and its own
        // registration; Ana reaches nothing of it.
        serve_only(&mut lab, &[&second]);
        assert_eq!(
            lab.local.served_name_for_tests(&second).as_deref(),
            Some("Campanha (2)"),
            "the second folder took the first one's name"
        );
        for id in listed(&lab, &ana).await {
            assert!(
                reads(&lab, &ana, &id, "Outro.md").await.is_none(),
                "Ana read the second folder through the first one's table"
            );
        }
        let server = server_of(&lab);
        let first_row = server.db.folder_by_dir("Campanha").unwrap().unwrap();
        assert!(reads(&lab, &ana, &first_row.id, "Outro.md").await.is_none());

        // The first ticked again: its name and its table come back.
        serve_only(&mut lab, &[&first, &second]);
        assert_eq!(
            lab.local.served_name_for_tests(&first).as_deref(),
            Some("Campanha")
        );
        assert!(
            reads_once_judged(&lab, &ana, &first_row.id, "Sessao.md")
                .await
                .is_some()
        );
    });
}

/// While serving (ADR 0117 R4): a folder unticked rests at once — its
/// player's open window is told the folder is gone, the server keeps
/// serving on the same port — and ticked again it is served at once.
#[test]
fn what_is_served_changes_while_serving() {
    run(async {
        let mut lab = lab();
        let campanha = lab.notes.path().join("Campanha");
        let outra = lab.notes.path().join("Outra");
        crate::data::ensure_dir(&outra).unwrap();
        serve_only(&mut lab, &[&campanha, &outra]);
        let port = lab.port;
        let link = table_with_invite(&lab, &campanha).await;
        let ana = accept(&lab, &link, "ana@example.org", "Ana").await;
        let id = server_of(&lab)
            .db
            .folder_by_dir("Campanha")
            .unwrap()
            .unwrap()
            .id;
        let mut ws = lab.connect(&ana).await.unwrap();
        let opened = call(&mut ws, 1, "open_server_folder", json!({ "id": id })).await;
        assert!(opened.get("ok").is_some(), "{opened}");

        lab.local
            .change_served(|s| {
                s.folders.retain(|f| !f.ends_with("Campanha"));
                Ok(())
            })
            .unwrap();
        let status = lab.local.status().unwrap();
        assert!(status.serving, "serving stopped");
        assert_eq!(status.port, Some(port));
        let mut told = false;
        for _ in 0..20 {
            let m = super::tests::next(&mut ws).await;
            if m["gone"] == "folder" {
                told = true;
                break;
            }
        }
        assert!(told, "the open window was not told");
        assert!(reads(&lab, &ana, &id, "Sessao.md").await.is_none());
        assert!(server_of(&lab).db.folder(&id).unwrap().is_some());

        let path = campanha.to_string_lossy().into_owned();
        lab.local
            .change_served(|s| {
                s.folders.push(path);
                Ok(())
            })
            .unwrap();
        assert!(
            reads_once_judged(&lab, &ana, &id, "Sessao.md")
                .await
                .is_some()
        );
    });
}

/// Settings written before names were kept (review of 2026-11-14, B2): a
/// registration that holds a table and a player is never taken by a
/// folder whose name the order gives — it may have been another folder's
/// — while one that holds only the owner's own (a phone's parts) is.
#[test]
fn settings_from_before_names_never_hand_a_table_to_another_folder() {
    run(async {
        let mut lab = lab();
        let first = lab.notes.path().join("Campanha");
        serve_only(&mut lab, &[&first]);
        let link = table_with_invite(&lab, &first).await;
        let ana = accept(&lab, &link, "ana@example.org", "Ana").await;
        let old = server_of(&lab)
            .db
            .folder_by_dir("Campanha")
            .unwrap()
            .unwrap()
            .id;
        // As an older build left it: no names; the first folder unticked
        // and another of the same name ticked, with serving off.
        lab.local.stop();
        let elsewhere = elsewhere();
        let other = elsewhere.path().join("Campanha");
        crate::data::ensure_dir(&other).unwrap();
        crate::data::write_for_tests(&other.join("Outro.md"), "# Outro\nsó da outra\n");
        lab.local
            .with_db(|db| {
                let mut s = super::read_settings(db);
                s.names.clear();
                s.folders = vec![other.to_string_lossy().into_owned()];
                let text = serde_json::to_string(&s).unwrap();
                db.set_setting(super::SETTINGS, &text)
            })
            .unwrap();
        lab.serve();
        assert_ne!(
            lab.local.served_name_for_tests(&other).as_deref(),
            Some("Campanha"),
            "the other folder took the table's registration"
        );
        assert!(reads(&lab, &ana, &old, "Outro.md").await.is_none());
        for id in listed(&lab, &ana).await {
            assert!(reads(&lab, &ana, &id, "Outro.md").await.is_none());
        }
    });
}

#[test]
fn settings_from_before_names_keep_a_registration_of_the_owner_alone() {
    run(async {
        let mut lab = lab();
        let first = lab.notes.path().join("Campanha");
        serve_only(&mut lab, &[&first]);
        let old = server_of(&lab)
            .db
            .folder_by_dir("Campanha")
            .unwrap()
            .unwrap()
            .id;
        lab.local.stop();
        lab.local
            .with_db(|db| {
                let mut s = super::read_settings(db);
                s.names.clear();
                let text = serde_json::to_string(&s).unwrap();
                db.set_setting(super::SETTINGS, &text)
            })
            .unwrap();
        lab.serve();
        let again = server_of(&lab)
            .db
            .folder_by_dir("Campanha")
            .unwrap()
            .unwrap()
            .id;
        assert_eq!(again, old);
        assert_eq!(
            lab.local.served_name_for_tests(&first).as_deref(),
            Some("Campanha")
        );
    });
}
