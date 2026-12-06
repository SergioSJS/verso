// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A display name is one person's at a table (Atlas bug hunt 2026-12-03):
//! a player who took the game master's name wrote in the table's log as
//! him, and two players named "Ana" could not be told apart. A name
//! another member of a folder the account is in already has — case and
//! accents aside — is refused; the same name at another table is not.
//! Every way in asks it (decided 2026-12-06): an invited sign-up, an
//! account that exists joining by a link, a share's member; the people of
//! a folder are its members, its game master included, and the members of
//! its shares. Nobody is turned away for good: the page asks another name.

use serde_json::{Value, json};

use crate::db::Role;
use crate::tests::{Browser, Running, block_on, folder_id, get, post, sign_in, start};

/// An invitation link of the admin's: its token.
async fn link(r: &Running, admin: &Browser, body: Value) -> String {
    let (status, inv) = post(r, "/api/admin/invitations", body, Some(admin)).await;
    assert_eq!(status, 200, "{inv}");
    inv["link"]
        .as_str()
        .unwrap()
        .rsplit('/')
        .next()
        .unwrap()
        .to_owned()
}

/// A new account made through the invitation `token`.
async fn sign_up(r: &Running, token: &str, email: &str, name: &str) -> (u16, Value) {
    post(
        r,
        &format!("/api/invite/{token}"),
        json!({ "email": email, "name": name, "password": "uma senha longa da mesa", "lang": "pt" }),
        None,
    )
    .await
}

fn taken(status: u16, said: &Value) {
    assert_eq!(status, 409, "{said}");
    assert_eq!(said["error"], "name_taken", "{said}");
}

async fn rename(r: &Running, b: &Browser, name: &str) -> (u16, Value) {
    let res = reqwest::Client::new()
        .patch(r.url("/api/me"))
        .header("origin", r.origin())
        .header("cookie", &b.cookie)
        .header("x-verso-csrf", &b.csrf)
        .json(&json!({ "name": name, "lang": "pt" }))
        .send()
        .await
        .unwrap();
    let status = res.status().as_u16();
    (status, res.json().await.unwrap_or(Value::Null))
}

#[test]
fn a_name_another_member_of_the_table_has_is_refused() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let id = folder_id(&r, &admin).await;
        let (_, me) = get(&r, "/api/me", Some(&admin)).await;
        let gm = me["account"]["name"].as_str().unwrap().to_owned();
        for (email, name, password) in [
            ("ana@casa.lan", "Ana", "a senha da ana"),
            ("bia@casa.lan", "Bia", "a senha da bia"),
            ("caio@casa.lan", "Caio", "a senha do caio"),
        ] {
            let a = r
                .server
                .db
                .create_account(email, name, "pt", Some(password), false)
                .unwrap();
            if name != "Caio" {
                r.server.db.grant(&id, &a.id, Role::Reader).unwrap();
            }
        }
        let ana = sign_in(&r, "ana@casa.lan", "a senha da ana").await;
        // The game master's name, as written, in capitals, with an accent.
        let accented: String = gm.chars().map(|c| if c == 'a' { 'á' } else { c }).collect();
        for taken in [gm.clone(), gm.to_uppercase(), accented, " bia ".to_owned()] {
            let (status, said) = rename(&r, &ana, &taken).await;
            assert_eq!(status, 409, "{taken}: {said}");
            assert_eq!(said["error"], "name_taken", "{said}");
        }
        let (_, me) = get(&r, "/api/me", Some(&ana)).await;
        assert_eq!(me["account"]["name"], "Ana", "{me}");
        // Her own name in other letters, and a name nobody there has: kept.
        assert_eq!(rename(&r, &ana, "ANA").await.0, 200);
        assert_eq!(rename(&r, &ana, "Ana Clara").await.0, 200);
        // Caio sits at no table of theirs: the game master's name is his to take.
        let caio = sign_in(&r, "caio@casa.lan", "a senha do caio").await;
        assert_eq!(rename(&r, &caio, &gm).await.0, 200);
    });
}

#[test]
fn an_invited_sign_up_under_a_name_at_the_table_is_asked_another() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let id = folder_id(&r, &admin).await;
        let share = r.server.db.make_share(&id, "Mesa").unwrap().id;
        let bia = r
            .server
            .db
            .create_account("bia@casa.lan", "Bia", "pt", Some("a senha da bia"), false)
            .unwrap();
        r.server
            .db
            .grant_share(&share, &bia.id, Role::Reader)
            .unwrap();
        for body in [
            json!({ "folder": id, "role": "reader" }),
            json!({ "share": share, "role": "reader" }),
        ] {
            let token = link(&r, &admin, body).await;
            // The game master's name, in other letters; a share's member's.
            for name in ["ÁDMIN", " bia "] {
                let (status, said) = sign_up(&r, &token, "ana@casa.lan", name).await;
                taken(status, &said);
            }
            // Nobody made, the link still there to try again.
            assert!(
                r.server
                    .db
                    .account_by_email("ana@casa.lan")
                    .unwrap()
                    .is_none()
            );
            let (status, _) = get(&r, &format!("/api/invite/{token}"), None).await;
            assert_eq!(status, 200);
            let (status, said) = sign_up(&r, &token, "ana@casa.lan", "Ana").await;
            assert_eq!(status, 200, "{said}");
            let ana = r
                .server
                .db
                .account_by_email("ana@casa.lan")
                .unwrap()
                .unwrap();
            r.server.db.delete_account(&ana.id).unwrap();
        }
        // An invitation into no folder: no table, no one's name to keep.
        let token = link(&r, &admin, json!({})).await;
        let (status, said) = sign_up(&r, &token, "caio@casa.lan", "Admin").await;
        assert_eq!(status, 200, "{said}");
    });
}

#[test]
fn an_account_joining_by_a_link_under_a_taken_name_renames_to_join() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let id = folder_id(&r, &admin).await;
        let share = r.server.db.make_share(&id, "Mesa").unwrap().id;
        let mut ids = Vec::new();
        for (email, name, password) in [
            ("bia@casa.lan", "Bia", "a senha da bia"),
            ("ana@casa.lan", "admin", "a senha da ana"),
            ("ze@casa.lan", "Zé", "a senha do ze"),
        ] {
            let a = r
                .server
                .db
                .create_account(email, name, "pt", Some(password), false)
                .unwrap();
            ids.push(a.id);
        }
        r.server
            .db
            .grant_share(&share, &ids[0], Role::Reader)
            .unwrap();
        // Ana sits at Zé's other table, as "admin".
        let other = r.server.db.create_folder("Outra", &ids[2]).unwrap();
        r.server.db.grant(&other.id, &ids[1], Role::Reader).unwrap();
        let ana = sign_in(&r, "ana@casa.lan", "a senha da ana").await;
        for body in [
            json!({ "folder": id, "role": "reader" }),
            json!({ "share": share, "role": "reader" }),
        ] {
            let token = link(&r, &admin, body).await;
            let join = format!("/api/invite/{token}/join");
            // Her name is the game master's: asked another, nothing given.
            let (status, said) = post(&r, &join, json!({}), Some(&ana)).await;
            taken(status, &said);
            // A new name a member there has, or one at her other table.
            for name in ["BIA", "ze"] {
                let (status, said) = post(&r, &join, json!({ "name": name }), Some(&ana)).await;
                taken(status, &said);
            }
            assert_eq!(r.server.db.role(&id, &ids[1]).unwrap(), None);
            assert_eq!(r.server.db.share_role(&share, &ids[1]).unwrap(), None);
            let (_, me) = get(&r, "/api/me", Some(&ana)).await;
            assert_eq!(me["account"]["name"], "admin", "{me}");
            // A name free at both: the account's, and she is in.
            let (status, said) = post(&r, &join, json!({ "name": "Ana" }), Some(&ana)).await;
            assert_eq!(status, 200, "{said}");
            let (_, me) = get(&r, "/api/me", Some(&ana)).await;
            assert_eq!(me["account"]["name"], "Ana", "{me}");
            // Back to the clash for the next link.
            r.server.db.set_profile(&ids[1], "admin", "pt").unwrap();
            r.server.db.revoke_share(&share, &ids[1]).unwrap();
            let _ = r.server.db.revoke(&id, &ids[1]);
        }
    });
}

#[test]
fn a_share_member_may_not_take_the_name_of_someone_at_the_folder() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let id = folder_id(&r, &admin).await;
        let share = r.server.db.make_share(&id, "Mesa").unwrap().id;
        for (email, name, password) in [
            ("ana@casa.lan", "Ana", "a senha da ana"),
            ("bia@casa.lan", "Bia", "a senha da bia"),
        ] {
            let a = r
                .server
                .db
                .create_account(email, name, "pt", Some(password), false)
                .unwrap();
            r.server
                .db
                .grant_share(&share, &a.id, Role::Reader)
                .unwrap();
        }
        // In a share only, in no folder whole: the game master's name and
        // the other member's are still taken.
        let ana = sign_in(&r, "ana@casa.lan", "a senha da ana").await;
        for name in ["Admin", "bía"] {
            let (status, said) = rename(&r, &ana, name).await;
            taken(status, &said);
        }
        assert_eq!(rename(&r, &ana, "Ana Clara").await.0, 200);
    });
}
