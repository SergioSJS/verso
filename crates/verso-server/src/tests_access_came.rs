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

pub(crate) fn b64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

/// A device's new file at `path`, which it says may come from `of`, whose
/// bytes it does not know.
async fn put(w: &mut Win, path: &str, bytes: &[u8], of: &[&str]) -> Value {
    let of: Vec<(&str, &[u8])> = of.iter().map(|p| (*p, &b""[..])).collect();
    let done = put_over(w, (path, None), bytes, &of).await;
    assert_eq!(done["ok"]["done"], true, "{done}");
    done
}

/// A device's file at `path`, over the one there of the bytes `base`, which
/// it says may come from `of`: each a path and its bytes (none: not known).
pub(crate) async fn put_over(
    w: &mut Win,
    (path, base): (&str, Option<&[u8]>),
    bytes: &[u8],
    of: &[(&str, &[u8])],
) -> Value {
    let hash = |b: &[u8]| match b {
        [] => String::new(),
        b => crate::sync::sha256(b),
    };
    let of: Vec<_> = of.iter().map(|(p, b)| json!([p, hash(b)])).collect();
    let args = json!({
        "path": path, "offset": 0, "size": bytes.len(), "hash": hash(bytes),
        "base": base.map(hash), "data": b64(bytes), "of": of, "like": [],
    });
    w.call("sync_put", args).await
}

/// The bytes of the note at `path`.
pub(crate) async fn bytes_of(m: &mut Mesa, path: &str) -> Vec<u8> {
    let read = m.owner.call("read_text", json!({ "path": path })).await;
    let text = read["ok"]["text"].as_str();
    text.unwrap_or_else(|| panic!("{read}")).as_bytes().to_vec()
}

pub(crate) async fn ana_reads(m: &mut Mesa, path: &str) {
    let seen = m.ana.call("read_note", json!({ "path": path })).await;
    assert!(seen.get("ok").is_some(), "{path}: {seen}");
}

/// Ana is not shown the note at `path`, in the list or by its name.
pub(crate) async fn kept_from_ana(m: &mut Mesa, path: &str) {
    let no = m.ana.call("read_note", json!({ "path": path })).await;
    assert!(no.get("err").is_some(), "{path}: {no}");
    let listed = m.ana.call("list_notes", json!({})).await;
    let listed = crate::tests_campaign::strings(&listed["ok"]);
    assert!(!listed.iter().any(|p| p == path), "{path}");
}

pub(crate) async fn new_note(w: &mut Win, name: &str, text: &str) -> String {
    let args = json!({ "name": name, "text": text });
    let made = w.call("create_note", args).await;
    let path = made["ok"]["path"].as_str();
    path.unwrap_or_else(|| panic!("{made}")).to_owned()
}

pub(crate) async fn deleted(m: &mut Mesa, path: &str) -> String {
    let gone = m.owner.call("delete_entry", json!({ "path": path })).await;
    let bin = gone["ok"]["path"].as_str();
    bin.unwrap_or_else(|| panic!("{gone}")).to_owned()
}

/// Whether what a window heard has the word, in the clear or in a room's
/// update, which is base64.
pub(crate) fn told_of(heard: &[Value], word: &str) -> bool {
    use base64::Engine;
    fn strings<'a>(v: &'a Value, out: &mut Vec<&'a str>) {
        match v {
            Value::String(s) => out.push(s),
            Value::Array(all) => all.iter().for_each(|v| strings(v, out)),
            Value::Object(all) => all.values().for_each(|v| strings(v, out)),
            _ => {}
        }
    }
    let mut all = Vec::new();
    heard.iter().for_each(|v| strings(v, &mut all));
    let has = |b: Vec<u8>| b.windows(word.len()).any(|w| w == word.as_bytes());
    let decoded = |s| base64::engine::general_purpose::STANDARD.decode(s);
    all.iter()
        .any(|s| s.contains(word) || decoded(s).is_ok_and(has))
}

pub(crate) async fn give(m: &mut Mesa, path: &str, whole: &str) {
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
        // One everyone saw is a new note of a device too: at a table that
        // hides something it waits for the game master to show it.
        deleted(&mut m, "Praça/Fonte.md").await;
        put(&mut m.owner, "Praça/Fonte.md", "água\n".as_bytes(), &[]).await;
        kept_from_ana(&mut m, "Praça/Fonte.md").await;
        give(&mut m, "Praça/Fonte.md", "see").await;
        ana_reads(&mut m, "Praça/Fonte.md").await;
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

/// The past of a hidden note that was deleted, brought back by the game
/// master: in its place, or beside it, it came back open.
#[test]
fn a_version_of_a_deleted_hidden_note_comes_back_hidden() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let path = hidden_note(&mut m, "Praça/Diário Zq").await;
        deleted(&mut m, &path).await;
        let list = m.owner.call("history_list", json!({ "path": path })).await;
        let id = list["ok"]["versions"][0]["id"].clone();
        assert!(!id.is_null(), "{list}");
        let copy = json!({ "path": path, "id": id, "stamp": "2026-12-25 11h40", "lang": "pt" });
        let copy = m.owner.call("history_copy", copy).await;
        let copied = copy["ok"]["path"].as_str().unwrap().to_owned();
        still_hidden(&mut m, &copied).await;
        let back = json!({ "path": path, "id": id, "revision": null });
        let back = m.owner.call("history_restore", back).await;
        assert!(back.get("ok").is_some(), "{back}");
        still_hidden(&mut m, &path).await;
    });
}

/// A player who edits in a folder read the past of a hidden note deleted
/// there: its access had gone to the bin with it, and the name followed the
/// folder. The past of a note they saw is still theirs.
#[test]
fn the_past_of_a_deleted_hidden_note_is_no_players_to_read() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        give(&mut m, "Praça", "edit").await;
        let mut cid = editor(&m).await;
        let path = hidden_note(&mut m, "Praça/Diário Zq").await;
        let list = m.owner.call("history_list", json!({ "path": path })).await;
        let id = list["ok"]["versions"][0]["id"].clone();
        let mine = json!({ "path": "Praça/Fonte.md" });
        let seen = cid.call("history_list", mine.clone()).await;
        assert!(!seen["ok"]["versions"][0].is_null(), "{seen}");
        for gone in [false, true] {
            if gone {
                deleted(&mut m, &path).await;
                deleted(&mut m, "Praça/Fonte.md").await;
            }
            let never = json!({ "path": "Praça/Nunca Zq.md", "id": id });
            for (cmd, args) in [
                ("history_list", json!({ "path": path })),
                ("history_read", json!({ "path": path, "id": id })),
            ] {
                let no = cid.call(cmd, args).await;
                assert!(no.get("err").is_some(), "{cmd}, {gone}: {no}");
                // As of a note that never was.
                let none = cid.call(cmd, never.clone()).await;
                assert_eq!(no["err"], none["err"], "{cmd}, {gone}");
            }
        }
        let seen = cid.call("history_list", mine).await;
        assert!(!seen["ok"]["versions"][0].is_null(), "{seen}");
    });
}

/// The names Verso gives a past version's copy and a file put back beside
/// another say whose they are, whoever sends the file: an app of before too.
#[test]
fn a_copy_named_by_verso_is_as_hidden_as_what_it_is_of() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        hidden_note(&mut m, "Praça/Diário Zq").await;
        for name in [
            "Praça/Diário Zq (versão 2026-12-25 11h40).md",
            "Praça/Diário Zq (version 2026-12-25 11h40) copy.md",
            "Praça/Diário Zq (restaurado 2026-12-25).md",
            "Praça/Diário Zq (restored 2026-12-25) 2.md",
        ] {
            put(&mut m.owner, name, b"zq de antes\n", &[]).await;
            still_hidden(&mut m, name).await;
        }
    });
    // Where the table hides nothing, one of a note everyone sees and a name
    // of the reader's own are as open as any other.
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        give(&mut m, "", "see").await;
        for name in [
            "Praça/Fonte (versão 2026-12-25 11h40).md",
            "Praça/Fonte (restaurado 2026-12-25).md",
            "Praça/Ata (versão final).md",
        ] {
            put(&mut m.owner, name, b"de antes\n", &[]).await;
            ana_reads(&mut m, name).await;
        }
    });
}

/// A co-game-master sees the table whole: what they copy or save again is
/// as hidden as if the game master had, and hidden from no one else by a
/// file they do not see, for there is none.
#[test]
fn a_co_game_masters_copy_of_a_hidden_note_is_hidden() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let mut cid = editor(&m).await;
        let_create(&m);
        let id = m.r.server.db.account_by_email("cid@casa.lan");
        let id = id.unwrap().unwrap().id;
        crate::tests_co_master::mark(&mut m, &id, true).await;
        let path = hidden_note(&mut m, "Praça/Diário Zq").await;
        let copy = json!({ "path": "Praça/Diário Zq cópia.md", "base64": b64(b"zq\n") });
        let made = cid.call("create_file", copy).await;
        assert!(made.get("ok").is_some(), "{made}");
        still_hidden(&mut m, "Praça/Diário Zq cópia.md").await;
        put(&mut cid, "Praça/Mudada Zq.md", b"zq mudada\n", &[&path]).await;
        still_hidden(&mut m, "Praça/Mudada Zq.md").await;
        deleted(&mut m, &path).await;
        let again = new_note(&mut cid, "Praça/Diário Zq", "zq de novo\n").await;
        still_hidden(&mut m, &again).await;
    });
}

/// A name that was a hidden note's and is an open one's now: the bytes the
/// device last had of it say which of the two its new file may be.
#[test]
fn a_name_used_again_is_told_by_the_bytes_each_file_had() {
    block_on(async {
        for renamed in [false, true] {
            let mut m = mesa().await;
            praca(&mut m).await;
            let path = hidden_note(&mut m, "Praça/Diário Zq").await;
            let zq = bytes_of(&mut m, &path).await;
            if renamed {
                let to = json!({ "from": path, "to": "Praça/Guardado Zq" });
                let done = m.owner.call("rename_entry", to).await;
                assert!(done.get("ok").is_some(), "{done}");
            } else {
                deleted(&mut m, &path).await;
            }
            new_note(&mut m.owner, "Praça/Diário Zq", "de todos\n").await;
            give(&mut m, &path, "see").await;
            ana_reads(&mut m, &path).await;
            let open = bytes_of(&mut m, &path).await;
            // Of either, it is a new note of a device: the game master's to
            // show.
            for (n, was) in [&zq, &open].iter().enumerate() {
                let to = format!("Praça/Mudada {n}.md");
                let text = format!("mudada {n}\n");
                let of = [(path.as_str(), was.as_slice())];
                let done = put_over(&mut m.owner, (&to, None), text.as_bytes(), &of).await;
                assert_eq!(done["ok"]["done"], true, "{done}");
                kept_from_ana(&mut m, &to).await;
            }
            // Of bytes nobody knows: it may be either.
            put(&mut m.owner, "Praça/Mudada Zq.md", b"zq qual\n", &[&path]).await;
            kept_from_ana(&mut m, "Praça/Mudada Zq.md").await;
        }
    });
}

/// A hidden note of a folder that was deleted, saved again from a window
/// that still had it open: the bin holds the folder, not the note.
#[test]
fn a_hidden_note_of_a_deleted_folder_saved_again_is_hidden() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let path = hidden_note(&mut m, "Praça/Sala/Diário Zq").await;
        new_note(&mut m.owner, "Praça/Sala/Mesa", "de todos\n").await;
        ana_reads(&mut m, "Praça/Sala/Mesa.md").await;
        deleted(&mut m, "Praça/Sala").await;
        let again = new_note(&mut m.owner, "Praça/Sala/Diário Zq", "zq de novo\n").await;
        assert_eq!(again, path);
        still_hidden(&mut m, &path).await;
        let open = new_note(&mut m.owner, "Praça/Sala/Mesa", "de todos\n").await;
        ana_reads(&mut m, &open).await;
    });
}

/// A hidden note renamed over an open one's name, away from the server: an
/// edit to the sync. The name is hidden with it, and the players' devices
/// are told it went. Refused, the open one stays as it was.
#[test]
fn a_hidden_note_put_over_an_open_one_hides_the_name() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let path = hidden_note(&mut m, "Praça/Diário Zq").await;
        let (zq, open) = (
            bytes_of(&mut m, &path).await,
            bytes_of(&mut m, "Praça/Fonte.md").await,
        );
        let of = [(path.as_str(), zq.as_slice())];
        let at = "Praça/Fonte.md";
        let no = put_over(&mut m.owner, (at, Some(b"outra\n")), &zq, &of).await;
        assert_ne!(no["ok"]["done"], true, "{no}");
        ana_reads(&mut m, at).await;
        assert_eq!(m.r.server.db.access_of(&m.id, at).unwrap(), None);
        let since = m.ana.call("sync_changes", json!({ "since": 0 })).await;
        let since = since["ok"]["head"].clone();
        let done = put_over(&mut m.owner, (at, Some(&open)), &zq, &of).await;
        assert_eq!(done["ok"]["done"], true, "{done}");
        still_hidden(&mut m, at).await;
        let told = m.ana.call("sync_changes", json!({ "since": since })).await;
        let told = told["ok"]["changes"].as_array().unwrap().clone();
        let last = told.iter().rev().find(|c| c["path"] == at);
        assert!(last.is_some_and(|c| c["hash"].is_null()), "{told:?}");
        // An edit of an open note that names nothing leaves it open.
        put(&mut m.owner, "Praça/Placa.md", b"um\n", &[]).await;
        give(&mut m, "Praça/Placa.md", "see").await;
        let edit = put_over(
            &mut m.owner,
            ("Praça/Placa.md", Some(b"um\n")),
            b"dois\n",
            &[],
        );
        assert_eq!(edit.await["ok"]["done"], true);
        ana_reads(&mut m, "Praça/Placa.md").await;
    });
}

/// *Save this note as a template*: a note made of a hidden one's words. A
/// blank one, and one from a template everyone's folder shows, are new.
#[test]
fn a_note_made_of_a_hidden_notes_words_is_hidden() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let path = hidden_note(&mut m, "Praça/Diário Zq").await;
        let zq = String::from_utf8(bytes_of(&mut m, &path).await).unwrap();
        let made = new_note(&mut m.owner, "Praça/Templates/Modelo Zq", &zq).await;
        still_hidden(&mut m, &made).await;
        for (name, text) in [("Praça/Vazia", ""), ("Praça/Outra", "água\n")] {
            let made = new_note(&mut m.owner, name, text).await;
            ana_reads(&mut m, &made).await;
        }
    });
}

/// A picture sent to the table's chat is sent to be seen, though a picture
/// hidden from the players has the same bytes.
#[test]
fn a_picture_sent_to_the_chat_is_seen_whatever_has_its_bytes() {
    block_on(async {
        let mut m = mesa().await;
        let made = json!({ "path": "Anexos/zqcofre.png", "base64": PNG });
        let made = m.owner.call("create_file", made).await;
        assert!(made.get("ok").is_some(), "{made}");
        give(&mut m, "Anexos/zqcofre.png", "none").await;
        let sat = json!({ "color": "#3b82f6", "styles": null });
        let sat = m.owner.call("table_join", sat).await;
        assert!(sat.get("ok").is_some(), "{sat}");
        let sent = m.owner.call("table_send_image", json!({ "base64": PNG }));
        let sent = sent.await;
        let path = sent["ok"]["image"].as_str();
        let path = path.unwrap_or_else(|| panic!("{sent}")).to_owned();
        assert_eq!(m.r.server.db.access_of(&m.id, &path).unwrap(), None);
        let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let url = format!("/f/{}/{path}", m.id);
        let (status, _) = crate::tests::get(&m.r, &url, Some(&ana)).await;
        assert_eq!(status, 200, "{path}");
    });
}
