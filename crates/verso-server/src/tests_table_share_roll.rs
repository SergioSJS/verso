// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A roll a window on a share makes at its table names the note as the
//! share's window knows it, from the share's root (review of 2026-12-06):
//! the table keeps it as the folder's path, and what the roll's random
//! table reaches is read from that note. The share's path read as the
//! folder's put a wrong note in everyone's log and resolved the source from
//! the folder's root: a bare `[[Encontros Zq#^ruinas]]` written in
//! `Cripta/Ata.md` reaches `Cripta/Encontros Zq.md` (the source's folder
//! first), hidden from the other players, but read from `Ata.md` it reached
//! `Aberta/Encontros Zq.md` (a bare name from the root: the first by byte
//! order), which they see, so they were told the hidden table's name and
//! block id.

use serde_json::{Value, json};

use crate::db::Role;
use crate::tests::{
    Running, Socket, block_on, call, connect, event_named, folder_id, next, sign_in, start,
};

const CRIPTA: &str = "Cripta";
const SOURCE: &str = "[[Encontros Zq#^ruinas]]";
const TABLE: &str = "| d6 | encontro |\n|---|---|\n| 1 | zqruina |\n\n^ruinas\n";

async fn open(r: &Running, email: &str, password: &str, id: &str) -> Socket {
    let b = sign_in(r, email, password).await;
    let mut ws = connect(r, Some(&b.cookie), Some(&r.origin()), None)
        .await
        .unwrap();
    next(&mut ws).await;
    let opened = call(&mut ws, 1, "open_server_folder", json!({ "id": id })).await;
    assert!(opened.get("ok").is_some(), "{opened}");
    ws
}

async fn ok(ws: &mut Socket, id: u64, cmd: &str, args: Value) -> Value {
    let v = call(ws, id, cmd, args).await;
    assert!(v.get("ok").is_some(), "{cmd}: {v}");
    v["ok"].clone()
}

/// The next entry of the table `ws` hears that is a roll.
async fn rolled(ws: &mut Socket) -> Value {
    loop {
        let e = event_named(ws, "table-entry").await;
        if e["kind"] == "roll" {
            return e;
        }
    }
}

#[test]
fn a_share_windows_roll_is_kept_and_judged_as_the_folders_note() {
    block_on(async {
        let r = start().await;
        let admin = sign_in(&r, "admin@casa.lan", "senha muito longa").await;
        let folder = folder_id(&r, &admin).await;
        let mut ids = Vec::new();
        for (email, name, password) in [
            ("bia@casa.lan", "Bia", "a senha da bia"),
            ("ana@casa.lan", "Ana", "a senha da ana"),
        ] {
            let a = r
                .server
                .db
                .create_account(email, name, "pt", Some(password), false)
                .unwrap();
            ids.push(a.id);
        }
        // Bia plays at the folder; Ana through a share rooted at the table.
        r.server.db.grant(&folder, &ids[0], Role::Reader).unwrap();
        r.server.db.campaign_make(&folder, CRIPTA).unwrap();
        crate::campaign::forget(&r.server, &folder);
        let share = r.server.db.make_share(&folder, CRIPTA).unwrap();
        r.server
            .db
            .grant_share(&share.id, &ids[1], Role::Reader)
            .unwrap();
        let mut owner = open(&r, "admin@casa.lan", "senha muito longa", &folder).await;
        for (name, text) in [
            ("Cripta/Ata", "Rolem `dice: [[Encontros Zq#^ruinas]]`.\n"),
            ("Cripta/Encontros Zq", TABLE),
            ("Aberta/Encontros Zq", TABLE),
        ] {
            ok(
                &mut owner,
                2,
                "create_note",
                json!({ "name": name, "text": text }),
            )
            .await;
        }
        ok(&mut owner, 3, "reindex", json!({})).await;
        ok(
            &mut owner,
            4,
            "campaign_release",
            json!({ "paths": ["Cripta/Ata.md", "Aberta/Encontros Zq.md"], "released": true }),
        )
        .await;
        let mut bia = open(&r, "bia@casa.lan", "a senha da bia", &folder).await;
        let mut ana = open(&r, "ana@casa.lan", "a senha da ana", &share.id).await;
        for (ws, table) in [
            (&mut owner, json!(CRIPTA)),
            (&mut bia, json!(CRIPTA)),
            (&mut ana, Value::Null),
        ] {
            ok(
                ws,
                5,
                "table_join",
                json!({ "color": null, "styles": null, "table": table }),
            )
            .await;
        }
        // Ana rolls from the note as her window knows it.
        let mine = ok(
            &mut ana,
            6,
            "table_roll",
            json!({ "notation": "1d6", "source": SOURCE, "path": "Ata.md", "secret": null, "styles": null, "table": null }),
        )
        .await;
        let theirs = rolled(&mut bia).await;
        let text = theirs.to_string();
        assert!(
            !text.contains("ruinas") && !text.contains("Encontros"),
            "the hidden table reached Bia: {text}"
        );
        assert_eq!(theirs["path"], "Cripta/Ata.md", "{theirs}");
        let told = rolled(&mut owner).await;
        assert_eq!(told["path"], "Cripta/Ata.md", "{told}");
        assert_eq!(told["roll"]["source"], SOURCE, "{told}");
        // Her own entry, as her window knows the note.
        assert_eq!(mine["path"], "Ata.md", "{mine}");
        assert_eq!(mine["roll"]["source"], SOURCE, "{mine}");
        // A path out of the share is refused, never read as the folder's.
        let out = call(
            &mut ana,
            7,
            "table_roll",
            json!({ "notation": "1d6", "source": null, "path": "../Aberta/Encontros Zq.md", "secret": null, "styles": null, "table": null }),
        )
        .await;
        assert_eq!(out["err"]["kind"], "refused", "{out}");
    });
}
