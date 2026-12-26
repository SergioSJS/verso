// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Which file a new one is, where a name was more than one's, its bytes are
//! somewhere else, or only its words say (ADR 0113 K.2, `campaign_came`):
//! what the third review of 2026-12-25 opened, each case by itself. Beside
//! each, what must stay open does.

use base64::Engine;
use serde_json::{Value, json};

use crate::tests::block_on;
use crate::tests_access_came::{
    ana_reads, b64, bytes_of, deleted, give, kept_from_ana, new_note, put_over,
};
use crate::tests_access_gaps::{hidden_note, praca, set};
use crate::tests_access_review::{editor, let_create};
use crate::tests_campaign::{Mesa, PNG, Win, mesa, strings};

const DIARY: &str = "Praça/Diário Zq";
pub(crate) const WORDS: &str = "zq o barão é o vampiro que manda na torre\n";
pub(crate) const EDITED: &str = "zq o conde é o vampiro que manda na torre e na cripta\n";
pub(crate) const OTHERS: &str = "a fonte da praça está seca há dez anos\n";

/// The hidden note, with words to tell it by.
pub(crate) async fn diary(m: &mut Mesa) -> String {
    let path = new_note(&mut m.owner, DIARY, WORDS).await;
    give(m, &path, "none").await;
    kept_from_ana(m, &path).await;
    path
}

/// A device's new file at `path`, one of `of`, or one of `like` if it reads
/// like it.
pub(crate) async fn sent(
    w: &mut Win,
    (path, text): (&str, &str),
    of: &[(&str, &str)],
    like: &[(&str, &str)],
) {
    let sha = |t: &str| crate::sync::sha256(t.as_bytes());
    let named = |all: &[(&str, &str)]| -> Vec<Value> {
        all.iter().map(|(p, t)| json!([p, sha(t)])).collect()
    };
    let args = json!({
        "path": path, "offset": 0, "size": text.len(), "hash": sha(text), "base": null,
        "data": b64(text.as_bytes()), "of": named(of), "like": named(like),
    });
    let done = w.call("sync_put", args).await;
    assert_eq!(done["ok"]["done"], true, "{done}");
}

async fn emptied(m: &mut Mesa, bin: &str) {
    let gone = m
        .owner
        .call("trash_delete", json!({ "paths": [bin] }))
        .await;
    assert!(gone.get("ok").is_some(), "{gone}");
}

/// Deleted by hand on the server's disk; one step of the watcher's.
fn trashed_by_hand(m: &Mesa, path: &str) {
    let mut root = verso_fs::Root::open(m.r.campanha(), Vec::new()).unwrap();
    let _report = root.trash(std::path::Path::new(path)).unwrap();
}
fn made_by_hand(m: &Mesa, path: &str, text: &str) {
    let mut root = verso_fs::Root::open(m.r.campanha(), Vec::new()).unwrap();
    assert!(
        root.create(std::path::Path::new(path), text.as_bytes())
            .is_ok()
    );
}
pub(crate) fn step(m: &Mesa, paths: &[&str]) {
    let paths: Vec<String> = paths.iter().map(|p| (*p).to_owned()).collect();
    let keys = verso_service::lock(&m.r.server.keys).clone();
    let key = keys.iter().find(|(_, f)| **f == m.id).unwrap().0;
    crate::sync::reconcile(&m.r.server, &m.id, key, None, &paths).unwrap();
}

/// The very file the device names is in no bin: another that took its name,
/// open, says nothing of it.
#[test]
fn a_hidden_note_nowhere_to_be_found_is_not_another_of_its_name() {
    block_on(async {
        for how in ["emptied", "put back beside", "by hand", "both deleted"] {
            let mut m = mesa().await;
            praca(&mut m).await;
            let path = diary(&mut m).await;
            if how == "by hand" {
                trashed_by_hand(&m, &path);
                step(&m, &[&path]);
                new_note(&mut m.owner, DIARY, OTHERS).await;
            } else {
                let bin = deleted(&mut m, &path).await;
                new_note(&mut m.owner, DIARY, OTHERS).await;
                give(&mut m, &path, "see").await;
                match how {
                    "put back beside" => {
                        let args = json!({ "path": bin, "today": "2026-12-25", "lang": "pt" });
                        let back = m.owner.call("trash_restore", args).await;
                        let at = back["ok"]["path"].as_str().unwrap().to_owned();
                        kept_from_ana(&mut m, &at).await;
                    }
                    "both deleted" => {
                        emptied(&mut m, &bin).await;
                        deleted(&mut m, &path).await;
                    }
                    _ => emptied(&mut m, &bin).await,
                }
            }
            let at = "Praça/Caderno.md";
            sent(&mut m.owner, (at, "zq mudado\n"), &[(&path, WORDS)], &[]).await;
            kept_from_ana(&mut m, at).await;
        }
    });
}

/// Its bytes come back under another name on a later pass, nothing named:
/// the bin has it still. A file that was open to all waits hidden with it.
#[test]
fn a_hidden_notes_bytes_back_under_another_name_are_hidden() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let path = diary(&mut m).await;
        let open = new_note(&mut m.owner, "Praça/Aviso", OTHERS).await;
        deleted(&mut m, &path).await;
        deleted(&mut m, &open).await;
        sent(&mut m.owner, ("Praça/Caderno.md", WORDS), &[], &[]).await;
        sent(&mut m.owner, ("Praça/Recado.md", OTHERS), &[], &[]).await;
        kept_from_ana(&mut m, "Praça/Caderno.md").await;
        kept_from_ana(&mut m, "Praça/Recado.md").await;
        // Shown now, it stays shown when another of its bytes comes, which
        // waits for the game master as every new note of a device.
        give(&mut m, "Praça/Caderno.md", "see").await;
        sent(&mut m.owner, ("Praça/Caderno 2.md", WORDS), &[], &[]).await;
        ana_reads(&mut m, "Praça/Caderno.md").await;
        kept_from_ana(&mut m, "Praça/Caderno 2.md").await;
    });
}

/// Renamed and edited, its old name taken by another file on the same pass:
/// the device can name it only as a file touched there. Nothing said of the
/// new ones tells which has its words, so every one is hidden.
#[test]
fn a_new_file_of_a_pass_that_touched_a_hidden_one_is_hidden() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let path = diary(&mut m).await;
        let like = [(path.as_str(), WORDS)];
        sent(&mut m.owner, ("Praça/Conde.md", EDITED), &[], &like).await;
        kept_from_ana(&mut m, "Praça/Conde.md").await;
        // The game master writes in a hidden note, and makes one for all.
        sent(&mut m.owner, ("Praça/Aviso.md", OTHERS), &[], &like).await;
        kept_from_ana(&mut m, "Praça/Aviso.md").await;
        // Where only open ones were touched too: the table hides something.
        let open = bytes_of(&mut m, "Praça/Fonte.md").await;
        let open = String::from_utf8(open).unwrap();
        let open = [("Praça/Fonte.md", open.as_str())];
        sent(
            &mut m.owner,
            ("Praça/Aberto.md", "a feira abre cedo\n"),
            &[],
            &open,
        )
        .await;
        kept_from_ana(&mut m, "Praça/Aberto.md").await;
        // Its other bytes on the server already: the history has them.
        let was = bytes_of(&mut m, &path).await;
        let over = put_over(&mut m.owner, (&path, Some(&was)), OTHERS.as_bytes(), &[]).await;
        assert_eq!(over["ok"]["done"], true, "{over}");
        sent(&mut m.owner, ("Praça/Duque.md", EDITED), &[], &like).await;
        kept_from_ana(&mut m, "Praça/Duque.md").await;
        // One the server knows nothing of.
        let none = [("Praça/Nunca.md", OTHERS)];
        sent(&mut m.owner, ("Praça/Muitos.md", "um\n"), &[], &none).await;
        kept_from_ana(&mut m, "Praça/Muitos.md").await;
    });
}

/// *Save again* in a window that missed the rename. Another note at the old
/// name is a new note.
#[test]
fn a_hidden_note_saved_again_at_the_name_it_had_is_hidden() {
    block_on(async {
        for (text, hidden) in [(EDITED, true), (OTHERS, false)] {
            let mut m = mesa().await;
            praca(&mut m).await;
            let path = diary(&mut m).await;
            let args = json!({ "from": path, "to": "Praça/Guardado Zq" });
            let done = m.owner.call("rename_entry", args).await;
            assert!(done.get("ok").is_some(), "{done}");
            let made = new_note(&mut m.owner, DIARY, text).await;
            if hidden {
                kept_from_ana(&mut m, &made).await;
            } else {
                ana_reads(&mut m, &made).await;
            }
        }
    });
}

/// *Save this note as a template* before its last words are on the disk: the
/// hidden note's name, and most of its words. A note of its name alone, or
/// with a text of its own, is a new note.
#[test]
fn a_note_of_a_hidden_ones_name_is_hidden_when_it_reads_like_it() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        diary(&mut m).await;
        let text = format!("{WORDS}e mais\n");
        let made = new_note(&mut m.owner, "Praça/Templates/Diário Zq", &text).await;
        kept_from_ana(&mut m, &made).await;
        for (name, text) in [
            ("Praça/A/Diário Zq", "# Diário Zq\n\n"),
            ("Praça/B/Diário Zq", OTHERS),
        ] {
            let made = new_note(&mut m.owner, name, text).await;
            ana_reads(&mut m, &made).await;
        }
        // Two born with their name alone, the first hidden.
        let first = new_note(&mut m.owner, "Praça/C/Torre", "# Torre\n\n").await;
        give(&mut m, &first, "none").await;
        let made = new_note(&mut m.owner, "Praça/D/Torre", "# Torre\n\n").await;
        ana_reads(&mut m, &made).await;
    });
}

/// Copied over an open note, the hidden one still there or in the bin, with
/// nothing named: a device of beta.4 names nothing, and no device names a
/// file that is where it was.
#[test]
fn a_hidden_notes_bytes_put_over_an_open_one_hide_it() {
    block_on(async {
        for binned in [false, true] {
            let mut m = mesa().await;
            praca(&mut m).await;
            let path = diary(&mut m).await;
            if binned {
                deleted(&mut m, &path).await;
            }
            let at = "Praça/Fonte.md";
            let open = bytes_of(&mut m, at).await;
            // An edit like any other first.
            let done = put_over(&mut m.owner, (at, Some(&open)), OTHERS.as_bytes(), &[]).await;
            assert_eq!(done["ok"]["done"], true, "{done}");
            ana_reads(&mut m, at).await;
            let over = Some(OTHERS.as_bytes());
            let done = put_over(&mut m.owner, (at, over), WORDS.as_bytes(), &[]).await;
            assert_eq!(done["ok"]["done"], true, "{done}");
            kept_from_ana(&mut m, at).await;
        }
    });
}

/// A folder hidden, its files with nothing of their own, copied: by the file
/// manager beside itself, or a file of it elsewhere by its own name. A note
/// made of a template kept in one is a new note.
#[test]
fn a_copy_of_what_a_hidden_folder_holds_is_hidden() {
    block_on(async {
        let mut m = mesa().await;
        give(&mut m, "", "see").await;
        new_note(&mut m.owner, "Vilões/Barão", WORDS).await;
        new_note(&mut m.owner, "Vilões/Modelo", "modelo de sessão\n").await;
        give(&mut m, "Vilões", "none").await;
        for (at, text) in [
            ("Vilões cópia/Barão.md", WORDS),
            ("Praça/Barão.md", WORDS),
            // A new note put into the copy.
            ("Vilões cópia/Conde.md", "outro\n"),
        ] {
            sent(&mut m.owner, (at, text), &[], &[]).await;
            kept_from_ana(&mut m, at).await;
        }
        // By a window, a note made of a hidden template is a new note.
        new_note(&mut m.owner, "Sessões/Sessão 3", "modelo de sessão\n").await;
        ana_reads(&mut m, "Sessões/Sessão 3.md").await;
    });
}

/// Hidden by itself, moved into a folder hidden too, which is shown later:
/// a rename in a window keeps it hidden, and so does a device's.
#[test]
fn a_notes_own_hiding_is_kept_in_a_hidden_folder() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let sign = new_note(&mut m.owner, "Cripta/Placa", "placa\n").await;
        give(&mut m, "Cripta", "none").await;
        let path = diary(&mut m).await;
        deleted(&mut m, &path).await;
        sent(
            &mut m.owner,
            ("Cripta/Conde.md", EDITED),
            &[(&path, WORDS)],
            &[],
        )
        .await;
        // One hidden by the folder alone, edited and renamed in it.
        deleted(&mut m, &sign).await;
        let args = ("Cripta/Letreiro.md", "placa nova\n");
        sent(&mut m.owner, args, &[(&sign, "placa\n")], &[]).await;
        let mut change = set("see");
        change["keep_exceptions"] = json!(true);
        let args = json!({ "paths": ["Cripta"], "change": change });
        let done = m.owner.call("access_set", args).await;
        assert!(done.get("ok").is_some(), "{done}");
        ana_reads(&mut m, "Cripta/Letreiro.md").await;
        kept_from_ana(&mut m, "Cripta/Conde.md").await;
    });
}

/// Every new board has the same bytes, and says nothing.
#[test]
fn a_new_board_is_no_copy_of_a_hidden_blank_one() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let blank = b64(b"{\"nodes\":[],\"edges\":[]}\n");
        let mut whole = Vec::new();
        for (path, hide) in [("Praça/Segredo.canvas", true), ("Praça/Novo.canvas", false)] {
            let args = json!({ "path": path, "base64": blank });
            let made = m.owner.call("create_file", args).await;
            assert!(made.get("ok").is_some(), "{made}");
            let args = json!({ "paths": [path] });
            let got = m.owner.call("access_get", args).await;
            whole.push(got["ok"][0]["set"]["whole"].clone());
            if hide {
                give(&mut m, path, "none").await;
            }
        }
        assert_eq!(whole[0], whole[1]);
    });
}

/// A picture a player puts into a note they edit is given the same whether a
/// hidden one has its bytes or not: said otherwise, it told there was one.
#[test]
fn a_players_attached_picture_says_nothing_of_a_hidden_one() {
    block_on(async {
        let mut told = Vec::new();
        for twin in [false, true] {
            let mut m = mesa().await;
            praca(&mut m).await;
            give(&mut m, "Praça", "edit").await;
            if twin {
                give(&mut m, "Anexos/zqfechado.png", "none").await;
            }
            let args = json!({ "base64": PNG, "into": "Praça/Fonte.md", "sub": "assets" });
            let done = m.ana.call("table_attach", args).await;
            let path = done["ok"]
                .as_str()
                .unwrap_or_else(|| panic!("{done}"))
                .to_owned();
            let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
            let at = format!("/f/{}/{path}", m.id);
            let (status, _) = crate::tests::get(&m.r, &at, Some(&ana)).await;
            let listed = m.ana.call("list_files", json!({})).await;
            told.push((status, strings(&listed["ok"]).contains(&path)));
        }
        assert_eq!(told[0], told[1], "without and with a hidden one");
    });
}

/// By hand on the server's disk: a note of a hidden folder taken out in two
/// steps; and a hidden note renamed and edited, its name taken, in one.
#[test]
fn a_hidden_note_moved_by_hand_on_the_servers_disk_stays_hidden() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        new_note(&mut m.owner, "Cripta/Carta Zq", WORDS).await;
        give(&mut m, "Cripta", "none").await;
        trashed_by_hand(&m, "Cripta/Carta Zq.md");
        step(&m, &["Cripta/Carta Zq.md"]);
        made_by_hand(&m, "Praça/Carta Zq.md", WORDS);
        step(&m, &["Praça/Carta Zq.md"]);
        kept_from_ana(&mut m, "Praça/Carta Zq.md").await;

        let mut m = mesa().await;
        praca(&mut m).await;
        let path = diary(&mut m).await;
        trashed_by_hand(&m, &path);
        made_by_hand(&m, "Praça/Conde.md", EDITED);
        made_by_hand(&m, "Praça/Aviso.md", OTHERS);
        made_by_hand(&m, &path, "o que todos sabem\n");
        step(&m, &[&path, "Praça/Conde.md", "Praça/Aviso.md"]);
        // Which has its words, nothing says.
        kept_from_ana(&mut m, "Praça/Conde.md").await;
        kept_from_ana(&mut m, "Praça/Aviso.md").await;
    });
}

/// What a player who writes in the folder is told of the past of `path`.
async fn past(w: &mut Win, path: &str) -> Vec<String> {
    let list = w.call("history_list", json!({ "path": path })).await;
    let mut out = Vec::new();
    for v in list["ok"]["versions"].as_array().into_iter().flatten() {
        let args = json!({ "path": path, "id": v["id"] });
        let read = w.call("history_read", args).await;
        out.push(read["ok"]["text"].as_str().unwrap_or("?").to_owned());
    }
    out
}

async fn cid_writes(m: &mut Mesa) -> Win {
    praca(m).await;
    give(m, "Praça", "edit").await;
    let cid = editor(m).await;
    let_create(m);
    cid
}

/// The past of a hidden note that went is told by nothing a player puts at
/// its name: a folder, a note in another case, a file too large for a past.
#[test]
fn a_file_put_at_a_hidden_notes_name_does_not_open_its_past() {
    block_on(async {
        for how in ["folder", "case", "large"] {
            let mut m = mesa().await;
            let mut cid = cid_writes(&mut m).await;
            let path = hidden_note(&mut m, DIARY).await;
            deleted(&mut m, &path).await;
            assert!(past(&mut cid, &path).await.is_empty());
            match how {
                "folder" => {
                    let made = cid.call("create_folder", json!({ "path": path })).await;
                    assert!(made.get("ok").is_some(), "{made}");
                }
                "case" => {
                    new_note(&mut cid, "Praça/diário zq", "meu\n").await;
                }
                _ => {
                    let big = vec![b'a'; 17 * 1024 * 1024];
                    let hash = crate::sync::sha256(&big);
                    for (n, piece) in big.chunks(1 << 20).enumerate() {
                        let data = base64::engine::general_purpose::STANDARD.encode(piece);
                        let args = json!({ "path": path, "offset": n << 20, "size": big.len(),
                            "hash": hash, "base": null, "data": data });
                        let done = cid.call("sync_put", args).await;
                        assert!(done.get("ok").is_some(), "{done}");
                    }
                }
            }
            assert!(past(&mut cid, &path).await.is_empty(), "{how}");
        }
    });
}

/// Nor does a note of its very last bytes, which a player kept from when it
/// was shown: the hidden one's past is not theirs for that.
#[test]
fn a_players_note_of_a_hidden_ones_bytes_does_not_open_its_past() {
    block_on(async {
        let mut m = mesa().await;
        let mut cid = cid_writes(&mut m).await;
        let path = diary(&mut m).await;
        let was = bytes_of(&mut m, &path).await;
        let done = put_over(&mut m.owner, (&path, Some(&was)), EDITED.as_bytes(), &[]).await;
        assert_eq!(done["ok"]["done"], true, "{done}");
        deleted(&mut m, &path).await;
        new_note(&mut cid, DIARY, EDITED).await;
        assert_eq!(past(&mut cid, &path).await, [EDITED]);
        let all = m.owner.call("history_list", json!({ "path": path })).await;
        assert_eq!(all["ok"]["versions"].as_array().unwrap().len(), 1, "{all}");
    });
}

/// A player's file that names one they know nothing of comes out the same
/// whether the folder has a file of the bytes it guesses or not.
#[test]
fn a_players_guess_at_a_hidden_notes_bytes_is_not_answered() {
    block_on(async {
        let mut told = Vec::new();
        for guess in [WORDS, "nada disso\n"] {
            let mut m = mesa().await;
            let mut cid = cid_writes(&mut m).await;
            let path = diary(&mut m).await;
            let at = "Praça/Meu.md";
            sent(&mut cid, (at, OTHERS), &[], &[(&path, guess)]).await;
            let seen = m.ana.call("read_note", json!({ "path": at })).await;
            told.push(seen.get("ok").is_some());
        }
        assert_eq!(told[0], told[1], "the right bytes and wrong ones");
    });
}

/// Two notes had the name, one open and one hidden: the bin with the open
/// one alone does not tell the other's past.
#[test]
fn the_past_told_is_of_the_very_file_the_bin_keeps() {
    block_on(async {
        for by_hand in [false, true] {
            let mut m = mesa().await;
            let mut cid = cid_writes(&mut m).await;
            let path = new_note(&mut m.owner, "Praça/Aviso", OTHERS).await;
            deleted(&mut m, &path).await;
            assert_eq!(past(&mut cid, &path).await, [OTHERS]);
            new_note(&mut m.owner, "Praça/Aviso", WORDS).await;
            give(&mut m, &path, "none").await;
            if by_hand {
                trashed_by_hand(&m, &path);
                step(&m, &[&path]);
            } else {
                let bin = deleted(&mut m, &path).await;
                assert!(past(&mut cid, &path).await.is_empty());
                emptied(&mut m, &bin).await;
            }
            assert!(past(&mut cid, &path).await.is_empty(), "by hand {by_hand}");
        }
    });
}

/// An open note put back to a version of its own, at a name a hidden one in
/// the bin had: it is not that one.
#[test]
fn an_open_note_put_back_to_its_own_past_stays_open() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let path = diary(&mut m).await;
        deleted(&mut m, &path).await;
        let other = new_note(&mut m.owner, "Praça/Conde", OTHERS).await;
        let read = m.owner.call("read_note", json!({ "path": other })).await;
        let args = json!({ "path": other, "text": "dois\n", "revision": read["ok"]["revision"] });
        assert!(m.owner.call("write_note", args).await.get("ok").is_some());
        let args = json!({ "from": other, "to": path });
        let done = m.owner.call("rename_entry", args).await;
        assert!(done.get("ok").is_some(), "{done}");
        ana_reads(&mut m, &path).await;
        let list = m.owner.call("history_list", json!({ "path": path })).await;
        let first = list["ok"]["versions"].as_array().unwrap().last().unwrap()["id"].clone();
        let read = m.owner.call("read_note", json!({ "path": path })).await;
        let args = json!({ "path": path, "id": first, "revision": read["ok"]["revision"] });
        let back = m.owner.call("history_restore", args).await;
        assert!(back.get("ok").is_some(), "{back}");
        ana_reads(&mut m, &path).await;
    });
}
