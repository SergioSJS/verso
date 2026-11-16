// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Deleting a folder from the server (ADR 0123), against a running server:
//! the owner deletes it, its name typed and a fresh proof given; every
//! door to it closes for everyone — the open window and the device, a
//! share's person, a read link — while its files stay on the disk; nobody
//! else deletes it, whatever the role or the credential; the admin deletes
//! any folder; a restore brings back its people as they were; the trash's
//! days over, the sweep purges its rows, its history and its directory;
//! and an account that is the only owner of folders is removed once they
//! are deleted or given away.

use reqwest::Method;
use serde_json::{Value, json};

use crate::db::Role;
use crate::tests::{
    Browser, Running, Socket, block_on, call, connect, folder_id, get, next, post, sign_in, start,
};

const PASSWORD: &str = "senha muito longa";

pub(crate) async fn send(
    r: &Running,
    method: Method,
    path: &str,
    body: Value,
    b: &Browser,
) -> (u16, Value) {
    let res = reqwest::Client::new()
        .request(method, r.url(path))
        .header("origin", r.origin())
        .header("cookie", &b.cookie)
        .header("x-verso-csrf", &b.csrf)
        .json(&body)
        .send()
        .await
        .unwrap();
    let status = res.status().as_u16();
    (status, res.json().await.unwrap_or(Value::Null))
}

/// An account with `role` at folder `id` (none: no role), signed in, and
/// its id.
async fn member(r: &Running, id: &str, email: &str, role: Option<Role>) -> (Browser, String) {
    let a = r
        .server
        .db
        .create_account(email, email, "pt", Some(PASSWORD), false)
        .unwrap();
    if let Some(role) = role {
        r.server.db.grant(id, &a.id, role).unwrap();
    }
    (sign_in(r, email, PASSWORD).await, a.id)
}

/// A window on `id`, opened.
async fn window(r: &Running, b: &Browser, id: &str) -> Socket {
    let mut ws = connect(r, Some(&b.cookie), Some(&r.origin()), None)
        .await
        .unwrap();
    next(&mut ws).await;
    let o = call(&mut ws, 1, "open_server_folder", json!({ "id": id })).await;
    assert!(o.get("ok").is_some(), "{o}");
    ws
}

/// The next `gone` a socket is told.
async fn gone(ws: &mut Socket) -> Value {
    loop {
        let m = next(ws).await;
        if m.get("gone").is_some() {
            return m;
        }
    }
}

pub(crate) async fn delete_own(r: &Running, b: &Browser, id: &str, name: &str) -> (u16, Value) {
    send(
        r,
        Method::DELETE,
        &format!("/api/folders/{id}"),
        json!({ "name": name }),
        b,
    )
    .await
}

fn admin_id(r: &Running) -> String {
    r.server
        .db
        .account_by_email("admin@casa.lan")
        .unwrap()
        .unwrap()
        .id
}

fn folder_dir(r: &Running) -> std::path::PathBuf {
    r.server.config.folders_dir.join("Campanha")
}

/// Whether the folder's directory is on the disk (asked of `verso-fs`).
fn on_disk(r: &Running) -> bool {
    verso_fs::server::folders_under(&r.server.config.folders_dir)
        .unwrap()
        .iter()
        .any(|d| d == "Campanha")
}

#[test]
fn the_owner_deletes_and_every_door_closes_while_the_files_stay() {
    block_on(async {
        let r = start().await;
        let owner = sign_in(&r, "admin@casa.lan", PASSWORD).await;
        let id = folder_id(&r, &owner).await;
        let (ed, _) = member(&r, &id, "ed@casa.lan", Some(Role::Editor)).await;
        // A share of a folder inside, given to someone who is no member.
        verso_fs::server::make_folder(&folder_dir(&r), "notas").unwrap();
        let share = r.server.db.make_share(&id, "notas").unwrap();
        let (guest, guest_id) = member(&r, &id, "guest@casa.lan", None).await;
        r.server
            .db
            .grant_share(&share.id, &guest_id, Role::Editor)
            .unwrap();
        // A read link.
        r.server.db.set_read_links_on(true).unwrap();
        let (token, _) = r
            .server
            .db
            .make_read_link(&crate::db::NewReadLink {
                folder: &id,
                kind: "folder",
                path: "",
                made_by: &admin_id(&r),
                expires: None,
                password: None,
            })
            .unwrap();
        assert!(crate::readlinks::live(&r.server, &token).unwrap().is_some());

        // What the dialog is told before it asks.
        let (status, said) = get(&r, &format!("/api/folders/{id}/deletion"), Some(&owner)).await;
        assert_eq!(status, 200, "{said}");
        assert_eq!(said["name"], "Campanha");
        assert_eq!(said["members"], 1, "{said}");
        assert_eq!(said["sharePeople"], 1, "{said}");
        assert_eq!(said["people"], 2, "{said}");
        assert_eq!(said["readLinks"], 1, "{said}");
        assert_eq!(said["days"], r.server.config.trash_days);

        let mut ed_ws = window(&r, &ed, &id).await;
        let mut guest_ws = window(&r, &guest, &share.id).await;
        // The name typed wrong deletes nothing.
        let (status, said) = delete_own(&r, &owner, &id, "campanha").await;
        assert_eq!(status, 400, "{said}");
        assert_eq!(said["error"], "name_mismatch", "{said}");
        assert!(r.server.db.folder(&id).unwrap().is_some());
        // Typed right: into the folder trash.
        let (status, said) = delete_own(&r, &owner, &id, "Campanha").await;
        assert_eq!(status, 200, "{said}");
        assert!(said["purge"].is_i64(), "{said}");

        // The open windows — the member's and the share's — are told and let go.
        for ws in [&mut ed_ws, &mut guest_ws] {
            let g = gone(ws).await;
            assert_eq!(g["gone"], "folder", "{g}");
            assert_eq!(g["reason"], verso_contract::FOLDER_DELETED, "{g}");
            let after = call(ws, 50, "read_note", json!({ "path": "Sessao.md" })).await;
            assert!(after.get("err").is_some(), "{after}");
        }
        // Opened again, by anyone who had a place: said as deleted.
        for (b, what) in [
            (&ed, id.as_str()),
            (&guest, share.id.as_str()),
            (&owner, id.as_str()),
        ] {
            let mut ws = connect(&r, Some(&b.cookie), Some(&r.origin()), None)
                .await
                .unwrap();
            next(&mut ws).await;
            let o = call(&mut ws, 2, "open_server_folder", json!({ "id": what })).await;
            assert_eq!(o["err"]["kind"], "not_found", "{o}");
            assert!(
                o["err"]["message"]
                    .as_str()
                    .unwrap()
                    .contains(verso_contract::FOLDER_DELETED),
                "{o}"
            );
        }
        // A stranger is told nothing of it.
        let (stranger, _) = member(&r, &id, "x@casa.lan", None).await;
        let mut ws = connect(&r, Some(&stranger.cookie), Some(&r.origin()), None)
            .await
            .unwrap();
        next(&mut ws).await;
        let o = call(&mut ws, 2, "open_server_folder", json!({ "id": id })).await;
        assert_eq!(o["err"]["message"], "not found", "{o}");
        // The lists: in no one's folders; in the trash of those who had a place.
        for b in [&owner, &ed, &guest] {
            let (_, mine) = get(&r, "/api/folders", Some(b)).await;
            assert!(
                mine["folders"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .all(|f| f["id"] != id.as_str() && f["id"] != share.id.as_str()),
                "{mine}"
            );
            assert_eq!(mine["deleted"][0]["id"], id.as_str(), "{mine}");
        }
        let (_, mine) = get(&r, "/api/folders", Some(&owner)).await;
        assert_eq!(mine["deleted"][0]["owner"], true, "{mine}");
        let (_, theirs) = get(&r, "/api/folders", Some(&ed)).await;
        assert_eq!(theirs["deleted"][0]["owner"], false, "{theirs}");
        // The read link opens nothing; its files' route neither.
        assert!(crate::readlinks::live(&r.server, &token).unwrap().is_none());
        let (status, _) = get(&r, &format!("/f/{id}/Sessao.md"), Some(&ed)).await;
        assert_eq!(status, 404);
        // The members' and shares' routes of the owner answer nothing.
        let (status, _) = get(&r, &format!("/api/folders/{id}/members"), Some(&owner)).await;
        assert_eq!(status, 404);
        // The files stay on the disk, and the name stays taken.
        assert!(on_disk(&r));
        let (status, said) = post(
            &r,
            "/api/folders",
            json!({ "name": "Campanha" }),
            Some(&owner),
        )
        .await;
        assert_eq!(status, 409, "{said}");
        assert_eq!(said["error"], "folder_in_trash", "{said}");
        // Not "unregistered" for the admin to adopt.
        let (_, loose) = get(&r, "/api/admin/folders/unregistered", Some(&owner)).await;
        assert_eq!(loose, json!([]), "{loose}");
        // In the audit.
        let actions: Vec<String> = r
            .server
            .db
            .audit_log(Some(&id), 50)
            .unwrap()
            .iter()
            .map(|a| a.action.clone())
            .collect();
        assert!(actions.iter().any(|a| a == "folder_deleted"), "{actions:?}");
    });
}

#[test]
fn nobody_but_the_owner_deletes_and_a_fresh_proof_is_asked() {
    block_on(async {
        let r = start().await;
        let owner = sign_in(&r, "admin@casa.lan", PASSWORD).await;
        let id = folder_id(&r, &owner).await;
        let (ed, _) = member(&r, &id, "ed@casa.lan", Some(Role::Editor)).await;
        let (rd, _) = member(&r, &id, "rd@casa.lan", Some(Role::Reader)).await;
        verso_fs::server::make_folder(&folder_dir(&r), "notas").unwrap();
        let share = r.server.db.make_share(&id, "notas").unwrap();
        let (guest, guest_id) = member(&r, &id, "guest@casa.lan", None).await;
        r.server
            .db
            .grant_share(&share.id, &guest_id, Role::Editor)
            .unwrap();
        for (b, want) in [(&ed, 403), (&rd, 403), (&guest, 404)] {
            let (status, said) = delete_own(&r, b, &id, "Campanha").await;
            assert_eq!(status, want, "{said}");
            let (status, _) = get(&r, &format!("/api/folders/{id}/deletion"), Some(b)).await;
            assert_eq!(status, want);
        }
        // A share's id names no folder to delete.
        let (status, _) = delete_own(&r, &guest, &share.id, "notas").await;
        assert_eq!(status, 404);
        // The owner's proof grown old: asked again, nothing deleted.
        crate::tests_prove::stale(&r, &admin_id(&r));
        let (status, said) = delete_own(&r, &owner, &id, "Campanha").await;
        assert_eq!(status, 403, "{said}");
        assert_eq!(said["error"], "prove_first", "{said}");
        assert!(r.server.db.folder(&id).unwrap().is_some());
        assert!(r.server.db.deleted_folder(&id).unwrap().is_none());
    });
}

#[test]
fn the_one_answer_gives_deleting_a_folder_to_its_owner_alone() {
    use crate::access::{AccessFacts, Action, Asker, Cap, Kind, Target, Verdict, may};
    let ask = |role: Option<Role>, cap: Cap, phone: bool, link: bool| {
        let who = Asker {
            account: "ana".to_owned(),
            role,
            cap,
            phone,
            link,
            admin: true,
            may_create: true,
            owns_folder: role == Some(Role::Owner),
        };
        may(
            &AccessFacts::default(),
            &who,
            Action::DeleteFolder,
            &Target::new("", Kind::Folder),
        ) == Verdict::Allow
    };
    assert!(ask(Some(Role::Owner), Cap::Write, false, false));
    // A read-only credential, a paired phone, a read link: never.
    assert!(!ask(Some(Role::Owner), Cap::Read, false, false));
    assert!(!ask(Some(Role::Owner), Cap::Write, true, false));
    assert!(!ask(None, Cap::Read, false, true));
    // A member, a player, a stranger — the admin's powers do not count here.
    for role in [Some(Role::Editor), Some(Role::Reader), None] {
        assert!(!ask(role, Cap::Write, false, false), "{role:?}");
    }
}

#[test]
fn the_admin_deletes_any_folder_and_restores_it_as_it_was() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", PASSWORD).await;
        let id = folder_id(&r, &admin).await;
        // The folder given to another owner; the admin keeps no role in it.
        let (gm, gm_id) = member(&r, &id, "gm@casa.lan", Some(Role::Owner)).await;
        r.server.db.revoke(&id, &admin_id(&r)).unwrap();
        let (ed, _) = member(&r, &id, "ed@casa.lan", Some(Role::Editor)).await;
        let (status, said) = send(
            &r,
            Method::DELETE,
            &format!("/api/admin/folders/{id}"),
            json!({ "name": "Campanha" }),
            &admin,
        )
        .await;
        assert_eq!(status, 200, "{said}");
        let (_, listed) = get(&r, "/api/admin/folders/deleted", Some(&admin)).await;
        assert_eq!(listed[0]["id"], id.as_str(), "{listed}");
        assert_eq!(listed[0]["owners"], json!(["gm@casa.lan"]), "{listed}");
        assert_eq!(listed[0]["by"], "Admin", "{listed}");
        // Not the editor's to restore.
        let (status, _) = post(
            &r,
            &format!("/api/folders/{id}/restore"),
            json!({}),
            Some(&ed),
        )
        .await;
        assert_eq!(status, 403);
        // Its owner restores it: everyone is back, at the same role.
        let (status, said) = post(
            &r,
            &format!("/api/folders/{id}/restore"),
            json!({}),
            Some(&gm),
        )
        .await;
        assert_eq!(status, 200, "{said}");
        let mut ws = window(&r, &ed, &id).await;
        let read = call(&mut ws, 9, "read_note", json!({ "path": "Sessao.md" })).await;
        assert!(read["ok"]["text"].is_string(), "{read}");
        assert_eq!(r.server.db.role(&id, &gm_id).unwrap(), Some(Role::Owner));
        // Deleted again and restored by the admin, in the console.
        let (status, _) = send(
            &r,
            Method::DELETE,
            &format!("/api/admin/folders/{id}"),
            json!({ "name": "Campanha" }),
            &admin,
        )
        .await;
        assert_eq!(status, 200);
        let (status, said) = post(
            &r,
            &format!("/api/admin/folders/{id}/restore"),
            json!({}),
            Some(&admin),
        )
        .await;
        assert_eq!(status, 200, "{said}");
        assert!(r.server.db.folder(&id).unwrap().is_some());
    });
}

#[test]
fn past_its_days_the_folder_is_purged_rows_history_and_files() {
    block_on(async {
        let r = start().await;
        let owner = sign_in(&r, "admin@casa.lan", PASSWORD).await;
        let id = folder_id(&r, &owner).await;
        let (_, ed_id) = member(&r, &id, "ed@casa.lan", Some(Role::Editor)).await;
        // A version in the history: a write through a window.
        let mut ws = window(&r, &owner, &id).await;
        let read = call(&mut ws, 3, "read_note", json!({ "path": "Sessao.md" })).await;
        let rev = read["ok"]["revision"].clone();
        let w = call(
            &mut ws,
            4,
            "write_note",
            json!({ "path": "Sessao.md", "text": "# Sessao\nmais\n", "revision": rev }),
        )
        .await;
        assert!(w.get("ok").is_some(), "{w}");
        drop(ws);
        let (versions, _) = r.server.history.with(|s| s.size(&id)).unwrap();
        assert!(versions > 0, "the write is in the history");
        let days = i64::from(r.server.config.trash_days);
        assert!(days > 0, "the tests' server keeps its trash some days");
        let now = crate::db::now();
        let deleted = now - days * 24 * 3600 + 60;
        assert!(
            r.server
                .db
                .delete_folder_at(&id, &admin_id(&r), deleted)
                .unwrap()
        );
        crate::folder_bin::cut(&r.server, &id);
        // Not yet: a minute is left.
        assert_eq!(crate::folder_bin::sweep(&r.server, now), 0);
        assert!(on_disk(&r));
        // Its time over: gone, the directory, the rows and the history.
        assert_eq!(crate::folder_bin::sweep(&r.server, now + 61), 1);
        assert!(!on_disk(&r));
        assert!(r.server.db.deleted_folder(&id).unwrap().is_none());
        assert!(r.server.db.folder_dirs().unwrap().is_empty());
        assert!(!r.server.db.had_place(&id, &ed_id).unwrap());
        let (count, _) = r.server.history.with(|s| s.size(&id)).unwrap();
        assert_eq!(count, 0);
        // The name is free again.
        let (status, said) = post(
            &r,
            "/api/folders",
            json!({ "name": "Campanha" }),
            Some(&owner),
        )
        .await;
        assert_eq!(status, 200, "{said}");
    });
}

#[test]
fn delete_now_purges_at_once_its_name_typed() {
    block_on(async {
        let r = start().await;
        let owner = sign_in(&r, "admin@casa.lan", PASSWORD).await;
        let id = folder_id(&r, &owner).await;
        let (status, _) = delete_own(&r, &owner, &id, "Campanha").await;
        assert_eq!(status, 200);
        let (status, said) = post(
            &r,
            &format!("/api/folders/{id}/purge"),
            json!({ "name": "x" }),
            Some(&owner),
        )
        .await;
        assert_eq!(status, 400, "{said}");
        assert!(on_disk(&r));
        let (status, said) = post(
            &r,
            &format!("/api/folders/{id}/purge"),
            json!({ "name": "Campanha" }),
            Some(&owner),
        )
        .await;
        assert_eq!(status, 200, "{said}");
        assert!(!on_disk(&r));
        let (_, mine) = get(&r, "/api/folders", Some(&owner)).await;
        assert_eq!(mine["deleted"], json!([]), "{mine}");
    });
}

#[test]
fn an_only_owner_is_removed_once_its_folders_are_deleted_or_given() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", PASSWORD).await;
        let id = folder_id(&r, &admin).await;
        let (_, gm_id) = member(&r, &id, "gm@casa.lan", Some(Role::Owner)).await;
        r.server.db.revoke(&id, &admin_id(&r)).unwrap();
        let (_, heir_id) = member(&r, &id, "heir@casa.lan", Some(Role::Reader)).await;
        // The account page names what it alone owns.
        let (_, page) = get(&r, &format!("/api/admin/accounts/{gm_id}"), Some(&admin)).await;
        assert_eq!(page["onlyOwner"][0]["name"], "Campanha", "{page}");
        // Refused as before when nothing is said.
        let (status, said) = send(
            &r,
            Method::DELETE,
            &format!("/api/admin/accounts/{gm_id}"),
            json!(null),
            &admin,
        )
        .await;
        assert_eq!(status, 400, "{said}");
        assert_eq!(said["error"], "last_owner", "{said}");
        // Given to another account: it owns the folder, the account goes.
        let (status, said) = send(
            &r,
            Method::DELETE,
            &format!("/api/admin/accounts/{gm_id}?folders=give&to=heir@casa.lan"),
            json!(null),
            &admin,
        )
        .await;
        assert_eq!(status, 200, "{said}");
        assert!(r.server.db.account(&gm_id).unwrap().is_none());
        assert_eq!(r.server.db.role(&id, &heir_id).unwrap(), Some(Role::Owner));
        // Into the folder trash: the account goes, the folder waits for the
        // admin, who names its new owner to restore it.
        let (status, said) = send(
            &r,
            Method::DELETE,
            &format!("/api/admin/accounts/{heir_id}?folders=trash"),
            json!(null),
            &admin,
        )
        .await;
        assert_eq!(status, 200, "{said}");
        assert!(r.server.db.account(&heir_id).unwrap().is_none());
        assert!(r.server.db.deleted_folder(&id).unwrap().is_some());
        let (status, said) = post(
            &r,
            &format!("/api/admin/folders/{id}/restore"),
            json!({}),
            Some(&admin),
        )
        .await;
        assert_eq!(status, 400, "{said}");
        assert_eq!(said["error"], "no_owner", "{said}");
        let (status, said) = post(
            &r,
            &format!("/api/admin/folders/{id}/restore"),
            json!({ "owner": "admin@casa.lan" }),
            Some(&admin),
        )
        .await;
        assert_eq!(status, 200, "{said}");
        assert_eq!(
            r.server.db.role(&id, &admin_id(&r)).unwrap(),
            Some(Role::Owner)
        );
    });
}
