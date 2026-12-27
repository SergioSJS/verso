// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! In doubt, hidden (ADR 0113 K.2): what the fifth review of the rule found,
//! and the shuffled actions after it (`tests_sync_hidden.rs` of the app). A
//! rule loosened so that less is hidden by mistake had opened a way out for
//! a hidden note; each is here, by a device or by hand on the server's disk.

use std::path::Path;

use serde_json::{Value, json};

use crate::tests::block_on;
use crate::tests_access_came::{
    ana_reads, b64, deleted, give, kept_from_ana, new_note, put_over, told_of,
};
use crate::tests_access_came_from::{EDITED, OTHERS, WORDS, diary, sent};
use crate::tests_access_gaps::praca;
use crate::tests_access_review::{editor, let_create};
use crate::tests_access_taken::{key_of, laid, moved, put, taken};
use crate::tests_campaign::{Mesa, PNG, Win, mesa};

/// The watcher's step for one batch of what changed by hand.
fn by_hand(m: &Mesa, changed: &[&str], removed: &[&str]) {
    let own = |l: &[&str]| -> Vec<String> { l.iter().map(|p| (*p).to_owned()).collect() };
    let all = (own(changed), own(removed));
    crate::state::changed_by_hand(&m.r.server, &key_of(m), (&all.0, &all.1));
}

fn folder(m: &Mesa, path: &str) {
    let root = verso_fs::Root::open(m.r.campanha(), Vec::new()).unwrap();
    let _made = root.create_dir(Path::new(path)).unwrap();
}

async fn rows(m: &mut Mesa, path: &str, whole: &str, rows: &[(&str, &str)]) {
    let row = |(who, level): &(&str, &str)| json!({ "account": who, "level": level });
    let rows: Vec<Value> = rows.iter().map(row).collect();
    let set = json!({ "whole": whole, "rows": rows });
    let change = json!({ "kind": "set", "secret_name": null, "set": set });
    let args = json!({ "paths": [path], "change": change });
    let done = m.owner.call("access_set", args).await;
    assert!(done.get("ok").is_some(), "{done}");
}

/// Ana in the live room of the note at `path`.
async fn live(m: &mut Mesa, path: &str) {
    give(m, path, "edit").await;
    let joined = m.ana.call("collab_join", json!({ "path": path })).await;
    assert!(joined.get("ok").is_some(), "{joined}");
    m.ana.listen(300).await;
}

/// She heard it close, and none of the words.
async fn heard_only_that_it_closed(m: &mut Mesa) {
    let heard = m.ana.listen(1500).await;
    assert!(!told_of(&heard, "vampiro"), "{heard:?}");
    let closed = |v: &Value| v.to_string().contains("collab-closed");
    assert!(heard.iter().any(closed), "{heard:?}");
}

/// A note moved from a folder of Ana's alone into a new one inside Bia's: the
/// new folder is given what both give, never what Ana's did.
#[test]
fn a_folder_inside_one_players_is_not_given_what_anothers_had() {
    block_on(async {
        for by_device in [true, false] {
            let mut m = mesa().await;
            give(&mut m, "", "see").await;
            let (ana, bia) = (m.ana_id.clone(), m.bia_id.clone());
            let from = new_note(&mut m.owner, "Da Ana/Carta", OTHERS).await;
            new_note(&mut m.owner, "Da Bia/Diário", "diário\n").await;
            rows(&mut m, "Da Ana", "none", &[(&ana, "see")]).await;
            rows(&mut m, "Da Bia", "none", &[(&bia, "see")]).await;
            let to = "Da Bia/Cartas/Carta.md";
            if by_device {
                let base = crate::sync::sha256(OTHERS.as_bytes());
                let args = json!({ "from": from, "to": to, "base": base });
                let done = m.owner.call("sync_rename", args).await;
                assert!(done.get("ok").is_some(), "{done}");
            } else {
                folder(&m, "Da Bia/Cartas");
                moved(&m, &from, to);
                by_hand(&m, &[to], &[&from]);
            }
            let new = new_note(&mut m.owner, "Da Bia/Cartas/Segredo", WORDS).await;
            kept_from_ana(&mut m, &new).await;
        }
    });
}

/// The notes of two folders, each kept from one player, put into a new one on
/// a computer: whichever arrives first, it is kept from both, until the game
/// master shows it.
#[test]
fn a_new_folder_of_notes_of_two_is_kept_from_whom_either_was() {
    block_on(async {
        for first in [0, 1] {
            let mut m = mesa().await;
            give(&mut m, "", "see").await;
            let (ana, bia) = (m.ana_id.clone(), m.bia_id.clone());
            let mut notes = Vec::new();
            for (dir, who) in [("Sem Ana", &ana), ("Sem Bia", &bia)] {
                let text = format!("{dir}\n");
                let at = format!("{dir}/Carta de {dir}");
                notes.push((new_note(&mut m.owner, &at, &text).await, text));
                rows(&mut m, dir, "see", &[(who, "none")]).await;
            }
            notes.rotate_left(first);
            for (from, text) in &notes {
                let to = from.replacen("Sem ", "Cartas/", 1);
                let base = crate::sync::sha256(text.as_bytes());
                let args = json!({ "from": from, "to": to, "base": base });
                let done = m.owner.call("sync_rename", args).await;
                assert!(done.get("ok").is_some(), "{done}");
            }
            let new = new_note(&mut m.owner, "Cartas/Nova", WORDS).await;
            kept_from_ana(&mut m, &new).await;
            let read = m.bia.call("read_note", json!({ "path": new })).await;
            assert!(read.get("err").is_some(), "{first} {read}");
            give(&mut m, "Cartas", "see").await;
            ana_reads(&mut m, &new).await;
        }
    });
}

/// One folder, its accents written together or apart: one access, and of two
/// kept apart, the lowest.
#[test]
fn a_folders_access_is_that_of_its_name_whichever_way_its_accents_are_written() {
    block_on(async {
        let (one, two) = ("Vil\u{f5}es", "Vilo\u{303}es");
        for (from, to) in [(one, two), (two, one)] {
            let mut m = mesa().await;
            give(&mut m, "", "see").await;
            let db = &m.r.server.db;
            let set = |whole| crate::access::NodeSet {
                whole,
                ..crate::access::NodeSet::default()
            };
            let seen = set(crate::access::Level::See);
            let at = |dir: &str| format!("{dir}/Bar\u{e3}o.md");
            db.access_put(&m.id, from, set(crate::access::Level::None))
                .unwrap();
            let of = |m: &Mesa, path: &str| {
                crate::campaign::forget(&m.r.server, &m.id);
                let veil = crate::campaign::veil_of(&m.r.server, &m.id).unwrap();
                veil.effective_set(path)
            };
            assert_eq!(of(&m, &at(to)).whole, crate::access::Level::None);
            // Set once more, by the other: that one alone counts.
            db.access_put(&m.id, to, seen.clone()).unwrap();
            assert_eq!(of(&m, &at(from)), seen);
        }
    });
}

/// A file a player sends gives no folder an access: what the game master puts
/// there next is the table's.
#[test]
fn a_players_file_hides_no_folder_from_the_others() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        give(&mut m, "Praça", "edit").await;
        let mut cid = editor(&m).await;
        let_create(&m);
        let id = m.r.server.db.account_by_email("cid@casa.lan");
        let id = id.unwrap().unwrap().id;
        let own = new_note(&mut m.owner, "Do Cid/Nota", OTHERS).await;
        rows(&mut m, "Do Cid", "none", &[(&id, "edit")]).await;
        let secret = new_note(&mut m.owner, "Praça/Planos/Plano", WORDS).await;
        give(&mut m, &secret, "none").await;
        let of = [(own.as_str(), OTHERS)];
        sent(&mut cid, ("Praça/Planos/Nota.md", "minha\n"), &of, &[]).await;
        let new = new_note(&mut m.owner, "Praça/Planos/Para todos", "oi\n").await;
        ana_reads(&mut m, &new).await;
        kept_from_ana(&mut m, &secret).await;
    });
}

/// Put over an open note Ana has open, the two sides in two batches of the
/// watcher; the hidden one taken elsewhere first, and put back over it.
#[test]
fn a_hidden_note_put_over_an_open_one_in_two_batches_is_hidden() {
    block_on(async {
        for (own, away) in [(false, false), (true, false), (false, true), (true, true)] {
            let mut m = mesa().await;
            praca(&mut m).await;
            let hid = new_note(&mut m.owner, "Segredos/Barão", WORDS).await;
            give(&mut m, if own { &hid } else { "Segredos" }, "none").await;
            let open = new_note(&mut m.owner, "Praça/Aviso", OTHERS).await;
            live(&mut m, &open).await;
            taken(&m, &hid);
            if !away {
                laid(&m, &open, WORDS.as_bytes());
            }
            by_hand(&m, &[], &[&hid]);
            laid(&m, &open, WORDS.as_bytes());
            by_hand(&m, &[&open], &[]);
            heard_only_that_it_closed(&mut m).await;
            kept_from_ana(&mut m, &open).await;
        }
    });
}

/// The open note changes, and changes again, into the hidden one, after the
/// first change was judged and before its room reads it: what the room reads
/// is judged too (GitHub's Windows, 2026-12-26).
#[test]
fn a_note_that_changes_again_before_its_room_reads_it_is_judged_again() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        new_note(&mut m.owner, "Segredos/Barão", WORDS).await;
        give(&mut m, "Segredos", "none").await;
        let open = new_note(&mut m.owner, "Praça/Aviso", OTHERS).await;
        live(&mut m, &open).await;
        let (dir, at) = (m.r.campanha(), m.r.campanha().join(&open));
        crate::pause::set("outside-judged", &m.id, move || {
            put(&dir, &at, WORDS.as_bytes());
        });
        laid(&m, &open, EDITED.as_bytes());
        by_hand(&m, &[&open], &[]);
        heard_only_that_it_closed(&mut m).await;
        kept_from_ana(&mut m, &open).await;
    });
}

/// Two steps at once find the hidden note put over the open one, and the
/// first has written who may see it but not yet sent anyone out: the second,
/// with nothing left to narrow, sends the room none of its words (the Mac's
/// checks, 2026-12-26). The first, the watcher's or a window's own.
#[test]
fn a_step_that_finds_it_narrowed_already_sends_its_room_nothing_of_it() {
    block_on(async {
        for watcher in [true, false] {
            let mut m = mesa().await;
            praca(&mut m).await;
            new_note(&mut m.owner, "Segredos/Barão", WORDS).await;
            give(&mut m, "Segredos", "none").await;
            let open = new_note(&mut m.owner, "Praça/Aviso", OTHERS).await;
            live(&mut m, &open).await;
            let (stopped, go) = crate::pause::hold("outside-narrowed", &m.id);
            laid(&m, &open, WORDS.as_bytes());
            let (server, key) = (std::sync::Arc::clone(&m.r.server), key_of(&m));
            let paths = [open.clone()];
            let first = std::thread::spawn(move || {
                if watcher {
                    crate::state::changed_by_hand(&server, &key, (&paths, &[]));
                } else {
                    crate::sync::reconcile_key(&server, &key, None, &paths);
                }
            });
            crate::pause::arrived(stopped).await;
            by_hand(&m, &[&open], &[]);
            heard_only_that_it_closed(&mut m).await;
            go.send(()).unwrap();
            first.join().unwrap();
            kept_from_ana(&mut m, &open).await;
        }
    });
}

/// And a window's own step finds it before the watcher does.
#[test]
fn a_live_room_hears_nothing_of_one_put_over_that_a_windows_step_found() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let hid = diary(&mut m).await;
        let open = new_note(&mut m.owner, "Praça/Aviso", OTHERS).await;
        new_note(&mut m.owner, "Praça/Qualquer", "q\n").await;
        live(&mut m, &open).await;
        laid(&m, &open, WORDS.as_bytes());
        taken(&m, &hid);
        m.owner.call("reindex", json!({})).await;
        let args = json!({ "from": "Praça/Qualquer.md", "to": "Praça/Outro" });
        let done = m.owner.call("rename_entry", args).await;
        assert!(done.get("ok").is_some(), "{done}");
        by_hand(&m, &[&open], &[&hid]);
        heard_only_that_it_closed(&mut m).await;
        kept_from_ana(&mut m, &open).await;
    });
}

/// The bytes a hidden note had leave its name for another's on one step, and
/// come to a third name on the next.
#[test]
fn what_a_hidden_note_was_is_remembered_when_another_takes_its_name() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let hid = diary(&mut m).await;
        laid(&m, &hid, OTHERS.as_bytes());
        by_hand(&m, &[&hid], &[]);
        laid(&m, "Praça/Depois.md", WORDS.as_bytes());
        by_hand(&m, &["Praça/Depois.md"], &[]);
        kept_from_ana(&mut m, "Praça/Depois.md").await;
    });
}

/// Two files of the same bytes that a folder hides, moved out together: which
/// is which nobody can say, and both were hidden.
#[test]
fn two_of_the_same_bytes_moved_out_of_a_hidden_folder_stay_hidden() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let (from, to) = ["Barão", "Conde"]
            .map(|n| (format!("Segredos/{n}.md"), format!("Praça/{n}.md")))
            .into_iter()
            .unzip::<_, _, Vec<_>, Vec<_>>();
        for name in ["Segredos/Barão", "Segredos/Conde"] {
            new_note(&mut m.owner, name, WORDS).await;
        }
        give(&mut m, "Segredos", "none").await;
        for (from, to) in from.iter().zip(&to) {
            moved(&m, from, to);
        }
        by_hand(&m, &[&to[0], &to[1]], &[&from[0], &from[1]]);
        for path in &to {
            kept_from_ana(&mut m, path).await;
        }
    });
}

/// A copy made of a hidden note, which is then renamed and written in: one
/// file gone and one new of its bytes, which is the copy.
#[test]
fn a_hidden_note_renamed_and_edited_beside_its_copy_is_hidden() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let hid = diary(&mut m).await;
        let (copy, new) = ("Praça/Reserva.md", "Praça/Conde.md");
        laid(&m, copy, WORDS.as_bytes());
        laid(&m, new, EDITED.as_bytes());
        taken(&m, &hid);
        by_hand(&m, &[copy, new], &[&hid]);
        kept_from_ana(&mut m, copy).await;
        kept_from_ana(&mut m, new).await;
    });
}

/// Taken back out of the bin's folder by hand: to its name, to another, and
/// over an open one.
#[test]
fn a_hidden_note_taken_out_of_the_bin_by_hand_is_hidden() {
    block_on(async {
        for to in [None, Some("Praça/Caderno.md"), Some("Praça/Aviso.md")] {
            let mut m = mesa().await;
            praca(&mut m).await;
            let hid = diary(&mut m).await;
            new_note(&mut m.owner, "Praça/Aviso", OTHERS).await;
            deleted(&mut m, &hid).await;
            let to = to.unwrap_or(&hid);
            laid(&m, to, WORDS.as_bytes());
            by_hand(&m, &[to], &[]);
            kept_from_ana(&mut m, to).await;
        }
    });
}

const SHEET: &str = "# Barão\n\nNobre da cidade velha, dono da torre do norte e de metade das docas.\n\nVeste negro, fala baixo e nunca come diante dos outros.\n\nPaga bem a quem lhe traz livros antigos sobre a fundação da cidade.\n\nÉ um vampiro de trezentos anos.\n";

/// A hidden note renamed and written in, the players' version of it (all but
/// the secret) put at its name: that one keeps more of the old words.
#[test]
fn a_hidden_note_whose_players_version_takes_its_name_is_hidden() {
    block_on(async {
        let theirs = SHEET.replace("É um vampiro de trezentos anos.\n", "");
        let secret = SHEET
            .replace("# Barão", "# O senhor da torre")
            .replace("Paga bem a quem lhe traz livros antigos", "Procura livros");
        let new = "Praça/Senhor da torre.md";
        for (by_device, first) in [(true, true), (true, false), (false, false)] {
            let mut m = mesa().await;
            praca(&mut m).await;
            let hid = new_note(&mut m.owner, "Praça/Barão", SHEET).await;
            give(&mut m, &hid, "none").await;
            if by_device {
                if first {
                    let base = Some(SHEET.as_bytes());
                    let done = put_over(&mut m.owner, (&hid, base), theirs.as_bytes(), &[]).await;
                    assert_eq!(done["ok"]["done"], true, "{done}");
                }
                let like = [(hid.as_str(), SHEET)];
                sent(&mut m.owner, (new, &secret), &[], &like).await;
            } else {
                laid(&m, new, secret.as_bytes());
                laid(&m, &hid, theirs.as_bytes());
                by_hand(&m, &[&hid, new], &[]);
            }
            kept_from_ana(&mut m, new).await;
        }
    });
}

/// A map changed under another name, the players' version saved at its own: a
/// picture's bytes say nothing, so it may be that one.
#[test]
fn a_hidden_picture_whose_name_another_takes_is_hidden() {
    use base64::Engine;
    block_on(async {
        let png = base64::engine::general_purpose::STANDARD.decode(PNG);
        let png = png.unwrap();
        let with = |s: &str| [&png[..], s.as_bytes()].concat();
        let (hid, new) = ("Praça/mapa.png", "Praça/mapa do mestre.png");
        for by_device in [true, false] {
            let mut m = mesa().await;
            praca(&mut m).await;
            let args = json!({ "path": hid, "base64": b64(&with("segredo")) });
            let done = m.owner.call("create_file", args).await;
            assert!(done.get("ok").is_some(), "{done}");
            give(&mut m, hid, "none").await;
            if by_device {
                let was = crate::sync::sha256(&with("segredo"));
                for (path, base, bytes, like) in [
                    (hid, json!(was), with("aberto"), json!([])),
                    (new, Value::Null, with("segredo, mais"), json!([[hid, was]])),
                ] {
                    let done = piece(&mut m.owner, path, base, &bytes, like).await;
                    assert_eq!(done["ok"]["done"], true, "{done}");
                }
            } else {
                laid(&m, new, &with("segredo, mais"));
                laid(&m, hid, &with("aberto"));
                by_hand(&m, &[hid, new], &[]);
            }
            let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
            let at = format!("/f/{}/Pra%C3%A7a/mapa%20do%20mestre.png", m.id);
            let (status, _) = crate::tests::get(&m.r, &at, Some(&ana)).await;
            assert_ne!(status, 200, "by a device: {by_device}");
        }
    });
}

/// A whole file in one piece, as a device sends it.
async fn piece(w: &mut Win, path: &str, base: Value, bytes: &[u8], like: Value) -> Value {
    let args = json!({
        "path": path, "offset": 0, "size": bytes.len(), "hash": crate::sync::sha256(bytes),
        "base": base, "data": b64(bytes), "of": [], "like": like,
    });
    w.call("sync_put", args).await
}

/// *Save this note as a template* of a short hidden note whose last words are
/// not on the disk yet: they are half of it.
#[test]
fn a_template_of_a_short_hidden_note_is_hidden() {
    block_on(async {
        for (was, now) in [
            ("# Barão Zq\n\n", "# Barão Zq\n\nele é o vampiro\n"),
            (
                "# Barão\n\nmora na torre\n",
                "# Barão\n\nmora na torre\n\nele é o vampiro\n",
            ),
        ] {
            let mut m = mesa().await;
            give(&mut m, "", "see").await;
            let hid = new_note(&mut m.owner, "Praça/Senhor", was).await;
            give(&mut m, &hid, "none").await;
            let made = new_note(&mut m.owner, "Templates/Senhor", now).await;
            kept_from_ana(&mut m, &made).await;
        }
    });
}

/// Larger than what is read to be compared: its bytes are told all the same.
#[test]
fn a_large_hidden_note_put_over_an_open_one_by_hand_is_hidden() {
    block_on(async {
        let big = "vampiro na torre ".repeat(140_000);
        let (hid, open) = ("Praça/Cripta.md", "Praça/Aviso.md");
        let mut m = mesa().await;
        praca(&mut m).await;
        laid(&m, hid, big.as_bytes());
        laid(&m, open, OTHERS.as_bytes());
        by_hand(&m, &[hid, open], &[]);
        // Listed, however slow the watcher is.
        m.owner.call("reindex", json!({})).await;
        give(&mut m, hid, "none").await;
        live(&mut m, open).await;
        laid(&m, open, big.as_bytes());
        taken(&m, hid);
        by_hand(&m, &[open], &[hid]);
        heard_only_that_it_closed(&mut m).await;
        kept_from_ana(&mut m, open).await;
    });
}
