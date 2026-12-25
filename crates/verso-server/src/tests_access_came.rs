// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a new file is given when it may be one the table had hidden (ADR
//! 0113 K.2, `campaign_came`): made by a window or sent by a device, a
//! note or a picture, by the game master or by a player — to whom nothing
//! of it may say that a file hidden from them exists. A file seen outside
//! its audience is BLOCKING (the review of 2026-12-25).
//!
//! The cast is the table of `tests_campaign::mesa`, with `praca`'s folder,
//! which every player sees.

use base64::Engine;
use serde_json::{Value, json};

use crate::tests::block_on;
use crate::tests_access_gaps::{hidden_note, praca, set, still_hidden};
use crate::tests_access_review::{editor, let_create, open_root_hide_baron};
use crate::tests_campaign::{Mesa, PNG, Win, mesa};

fn b64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

/// A device's new file at `path`, which it says may come from `of`.
async fn put(w: &mut Win, path: &str, bytes: &[u8], of: &[&str]) -> Value {
    let args = json!({
        "path": path, "offset": 0, "size": bytes.len(), "hash": crate::sync::sha256(bytes),
        "base": null, "data": b64(bytes), "of": of,
    });
    let done = w.call("sync_put", args).await;
    assert_eq!(done["ok"]["done"], true, "{done}");
    done
}

async fn deleted(m: &mut Mesa, path: &str) -> String {
    let gone = m.owner.call("delete_entry", json!({ "path": path })).await;
    let bin = gone["ok"]["path"].as_str();
    bin.unwrap_or_else(|| panic!("{gone}")).to_owned()
}

async fn give(m: &mut Mesa, path: &str, whole: &str) {
    let args = json!({ "paths": [path], "change": set(whole) });
    let done = m.owner.call("access_set", args).await;
    assert!(done.get("ok").is_some(), "{done}");
}

/// What the file a player made at `path` is said to be, its name apart.
async fn said_of(w: &mut Win, path: &str) -> Value {
    let got = w.call("access_get", json!({ "paths": [path] })).await;
    let mut one = got["ok"][0].clone();
    assert!(one.is_object(), "{got}");
    one["path"] = Value::Null;
    one
}

/// *Keep both* and *Save again*, of a note edited while it changed or went:
/// a window makes them as notes, and the copy of a hidden one was open.
#[test]
fn a_windows_copy_of_a_hidden_note_and_the_note_saved_again_are_hidden() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let path = hidden_note(&mut m, "Praça/Diário Zq").await;
        for name in [
            "Praça/Diário Zq (conflito, Chrome, 2026-12-25 10.30)",
            "Praça/Diário Zq (conflict, Chrome, 2026-12-25 10.31).md",
            // One of a note nobody knows any more: it cannot be told whose.
            "Praça/Sumida Zq (conflict, Chrome, 2026-12-25 10.32)",
            "Praça/Diário Zq cópia",
        ] {
            let made = m
                .owner
                .call("create_note", json!({ "name": name, "text": "zq outra\n" }))
                .await;
            let at = made["ok"]["path"].as_str().unwrap().to_owned();
            still_hidden(&mut m, &at).await;
        }
        deleted(&mut m, &path).await;
        let again = m
            .owner
            .call(
                "create_note",
                json!({ "name": path, "text": "zq de novo\n" }),
            )
            .await;
        assert_eq!(again["ok"]["path"], path, "{again}");
        still_hidden(&mut m, &path).await;
        // A name that is taken, or no name at all, leaves nothing behind.
        for name in ["Praça/Fonte", "../fora"] {
            let no = m
                .owner
                .call("create_note", json!({ "name": name, "text": "x\n" }))
                .await;
            assert!(no.get("err").is_some(), "{no}");
        }
        let seen = m
            .ana
            .call("read_note", json!({ "path": "Praça/Fonte.md" }))
            .await;
        assert!(seen.get("ok").is_some(), "{seen}");
    });
}

/// A write that did not happen leaves no access and no secret name at the
/// path, for the next file there.
#[test]
fn a_new_file_refused_leaves_nothing_at_its_path() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let path = hidden_note(&mut m, "Praça/Diário Zq").await;
        let db = &m.r.server.db;
        db.campaign_secret_name(&m.id, &path, true).unwrap();
        // On the disk, and not in the folder's record yet.
        let at = "Praça/Diário Zq cópia.md";
        let key = verso_service::lock(&m.r.server.keys)
            .iter()
            .find(|(_, f)| **f == m.id)
            .map(|(k, _)| k.clone())
            .unwrap();
        let made = m.r.server.service.with_key(&key, |ws| {
            verso_service::ops::dispatch(
                ws,
                "create_note",
                json!({ "name": at, "text": "ali já\n" }),
            )
            .unwrap()
        });
        assert!(made.is_ok(), "{made:?}");
        let no = m
            .owner
            .call(
                "create_file",
                json!({ "path": at, "base64": b64(b"outra\n") }),
            )
            .await;
        assert_eq!(no["err"]["kind"], "exists", "{no}");
        let db = &m.r.server.db;
        assert_eq!(db.access_of(&m.id, at).unwrap(), None);
        assert!(!db.name_is_secret(&m.id, at).unwrap());
    });
}

/// A device puts back a file it had deleted, on a later pass, and says
/// nothing of it: the bin knows what it was.
#[test]
fn a_file_put_back_where_a_hidden_one_was_deleted_is_hidden() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let path = hidden_note(&mut m, "Praça/Diário Zq").await;
        deleted(&mut m, &path).await;
        put(&mut m.owner, &path, b"zq de volta\n", &[]).await;
        still_hidden(&mut m, &path).await;
        // One everyone saw comes back as its folder shows it.
        deleted(&mut m, "Praça/Fonte.md").await;
        put(&mut m.owner, "Praça/Fonte.md", "água\n".as_bytes(), &[]).await;
        let seen = m
            .ana
            .call("read_note", json!({ "path": "Praça/Fonte.md" }))
            .await;
        assert!(seen.get("ok").is_some(), "{seen}");
    });
}

/// Where Ana is shown a picture: a note she sees embeds it.
async fn sees_picture(m: &mut Mesa, name: &str) -> bool {
    let ask = json!({ "source": "Aberta.md", "target": name });
    let found = m.ana.call("resolve_attachment", ask).await;
    assert!(found.get("ok").is_some(), "{found}");
    !found["ok"].is_null()
}

/// Two more pictures, shown by a note everyone sees; "zqfechado.png" is
/// hidden by a set of its own.
async fn pictures(m: &mut Mesa) {
    let read = m
        .owner
        .call("read_note", json!({ "path": "Aberta.md" }))
        .await;
    let text = format!(
        "{}\n![[novo.png]] ![[outro.png]] ![[zqfechado.png]]\n",
        read["ok"]["text"].as_str().unwrap()
    );
    let done = m
        .owner
        .call(
            "write_note",
            json!({ "path": "Aberta.md", "text": text, "revision": read["ok"]["revision"] }),
        )
        .await;
    assert!(done.get("ok").is_some(), "{done}");
    give(m, "Anexos/zqfechado.png", "none").await;
    assert!(!sees_picture(m, "zqfechado.png").await);
    assert!(sees_picture(m, "aberto.png").await);
}

/// A picture hidden by itself, in a folder with no access of its own, came
/// back through the note that shows it once renamed and edited; one that
/// was seen so still is.
#[test]
fn a_hidden_picture_renamed_and_edited_stays_hidden_and_a_seen_one_seen() {
    block_on(async {
        for first_deleted in [false, true] {
            let mut m = mesa().await;
            pictures(&mut m).await;
            if first_deleted {
                deleted(&mut m, "Anexos/zqfechado.png").await;
                deleted(&mut m, "Anexos/aberto.png").await;
            }
            let (hidden, seen) = ("Anexos/zqfechado.png", "Anexos/aberto.png");
            put(&mut m.owner, "Anexos/novo.png", b"\x89PNG 1", &[hidden]).await;
            put(&mut m.owner, "Anexos/outro.png", b"\x89PNG 2", &[seen]).await;
            assert!(!sees_picture(&mut m, "novo.png").await, "{first_deleted}");
            assert!(sees_picture(&mut m, "outro.png").await, "{first_deleted}");
            // It may be either: hidden.
            put(
                &mut m.owner,
                "Anexos/dois.png",
                b"\x89PNG 3",
                &[seen, hidden],
            )
            .await;
            let kept = m.r.server.db.access_of(&m.id, "Anexos/dois.png").unwrap();
            assert_eq!(kept, Some(crate::access::NodeSet::default()));
        }
    });
}

/// A picture seen through a note, deleted and restored, is seen again: the
/// bin wrote down a hiding nobody had asked for.
#[test]
fn a_picture_seen_through_a_note_is_seen_again_once_restored() {
    block_on(async {
        let mut m = mesa().await;
        pictures(&mut m).await;
        let restore = |bin: &str| json!({ "path": bin, "today": "2026-12-25", "lang": "pt" });
        for path in ["Anexos/aberto.png", "Anexos/zqfechado.png"] {
            let bin = deleted(&mut m, path).await;
            let back = m.owner.call("trash_restore", restore(&bin)).await;
            assert_eq!(back["ok"]["path"], path, "{back}");
        }
        assert!(sees_picture(&mut m, "aberto.png").await);
        assert!(!sees_picture(&mut m, "zqfechado.png").await);
        // Its folder shown to the table since: still seen only in notes.
        let bin = deleted(&mut m, "Anexos/aberto.png").await;
        give(&mut m, "Anexos", "see").await;
        let back = m.owner.call("trash_restore", restore(&bin)).await;
        assert!(back.get("ok").is_some(), "{back}");
        assert!(!sees_picture(&mut m, "aberto.png").await);
    });
}

/// A player who may make notes makes one that could be the copy of a hidden
/// note, and one of a name nobody holds: what they are told of the two is
/// the same, however they ask.
#[test]
fn nothing_of_a_players_new_file_says_that_a_hidden_one_exists() {
    block_on(async {
        let mut m = mesa().await;
        open_root_hide_baron(&mut m).await;
        let bin = hidden_in_the_bin(&mut m).await;
        let mut cid = editor(&m).await;
        let_create(&m);
        let mut pairs: Vec<(String, String)> = Vec::new();
        for end in [
            " cópia",
            " - Copy (2)",
            " (conflict, Celular, 2026-12-25 10.30)",
            " (conflito, Celular, 2026-12-25 10.30)",
        ] {
            let mut two = Vec::new();
            for of in ["Barão Zq", "Ninguém", "Sumida Zq"] {
                let made = cid
                    .call(
                        "create_note",
                        json!({ "name": format!("{of}{end}"), "text": "meu\n" }),
                    )
                    .await;
                two.push(made["ok"]["path"].as_str().unwrap().to_owned());
            }
            pairs.push((two[0].clone(), two[1].clone()));
            pairs.push((two[2].clone(), two[1].clone()));
        }
        // At the very name of one in the bin.
        let made = cid
            .call(
                "create_note",
                json!({ "name": "Sumida Zq", "text": "meu\n" }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let made = cid
            .call(
                "create_note",
                json!({ "name": "Livre Nova", "text": "meu\n" }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        pairs.push(("Sumida Zq.md".to_owned(), "Livre Nova.md".to_owned()));
        // A device's, by what it says it comes from.
        for (n, of) in ["Barão Zq.md", "Sumida Zq 9.md", &bin].iter().enumerate() {
            let a = format!("Sincronizada {n}.md");
            let b = format!("Outra {n}.md");
            put(&mut cid, &a, format!("meu {n}\n").as_bytes(), &[of]).await;
            put(
                &mut cid,
                &b,
                format!("teu {n}\n").as_bytes(),
                &["Ninguém.md"],
            )
            .await;
            pairs.push((a, b));
        }
        // And by the bytes of the hidden note, which the player guessed.
        let read = m
            .owner
            .call("read_text", json!({ "path": "Barão Zq.md" }))
            .await;
        let same = read["ok"]["text"].as_str().unwrap().to_owned();
        put(&mut cid, "Palpite.md", same.as_bytes(), &[]).await;
        put(&mut cid, "Erro.md", b"outro palpite\n", &[]).await;
        pairs.push(("Palpite.md".to_owned(), "Erro.md".to_owned()));
        for (a, b) in &pairs {
            let (x, y) = (said_of(&mut cid, a).await, said_of(&mut cid, b).await);
            assert_eq!(x, y, "{a} / {b}");
            // Their own file is theirs to read, whatever it may be.
            let read = cid.call("read_note", json!({ "path": a })).await;
            assert!(read.get("ok").is_some(), "{a}: {read}");
        }
        // What may be the hidden note's words reaches no other player.
        for (a, _) in pairs.iter().filter(|(a, _)| a.contains("(conf")) {
            let read = m.ana.call("read_note", json!({ "path": a })).await;
            assert!(read.get("ok").is_none(), "{a}: {read}");
        }
    });
}

/// A note hidden from everyone, deleted: where it is in the bin.
async fn hidden_in_the_bin(m: &mut Mesa) -> String {
    let made = m
        .owner
        .call(
            "create_note",
            json!({ "name": "Sumida Zq", "text": "zqbody\n" }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    give(m, "Sumida Zq.md", "none").await;
    deleted(m, "Sumida Zq.md").await
}

/// A player's rename and edit of a note only some see: the others are not
/// shown it, and the player keeps it. A picture of theirs, shown by a note,
/// is not hidden from the rest by a name nobody knows.
#[test]
fn a_players_file_renamed_and_edited_keeps_who_saw_it() {
    block_on(async {
        let mut m = mesa().await;
        open_root_hide_baron(&mut m).await;
        let mut cid = editor(&m).await;
        let_create(&m);
        let id = m.r.server.db.account_by_email("cid@casa.lan");
        let id = id.unwrap().unwrap().id;
        let rows = json!([{ "account": id, "level": "edit" }]);
        let done = m
            .owner
            .call(
                "access_set",
                json!({ "paths": ["Livre.md"], "change": { "kind": "set", "set": { "whole": "none", "rows": rows }, "secret_name": null } }),
            )
            .await;
        assert!(done.get("ok").is_some(), "{done}");
        put(&mut cid, "Solta.md", b"mudada\n", &["Livre.md"]).await;
        let mine = cid.call("read_note", json!({ "path": "Solta.md" })).await;
        assert!(mine.get("ok").is_some(), "{mine}");
        let not = m.ana.call("read_note", json!({ "path": "Solta.md" })).await;
        assert!(not.get("ok").is_none(), "{not}");
    });
}

/// The bytes the pictures of the table's cast have are one another's: a
/// copy of a picture hidden by itself is hidden, where nothing covers it.
#[test]
fn a_copy_of_a_hidden_picture_is_hidden() {
    block_on(async {
        let mut m = mesa().await;
        pictures(&mut m).await;
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": "Anexos/novo.png", "base64": PNG }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        assert!(!sees_picture(&mut m, "novo.png").await);
    });
}
