// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A display name is one person's at a table (Atlas bug hunt 2026-12-03):
//! a player who took the game master's name wrote in the table's log as
//! him, and two players named "Ana" could not be told apart. A name
//! another member of a folder the account is in already has — case and
//! accents aside — is refused; the same name at another table is not.

use serde_json::{Value, json};

use crate::db::Role;
use crate::tests::{Browser, Running, block_on, folder_id, get, sign_in, start};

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
