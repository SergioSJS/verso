// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What the fourth review of 2026-12-25 opened (ADR 0113 K.2): a hidden file
//! put over an open one by hand on the server's disk, a hidden folder renamed
//! outside a window and used again, what the window makes of a hidden file,
//! and what a player's device puts over a note. Beside each, the ordinary
//! work at a table that was hidden with it.

use serde_json::{Value, json};

use crate::tests::block_on;
use crate::tests_access_came::{
    ana_reads, b64, bytes_of, deleted, give, kept_from_ana, new_note, put_over, told_of,
};
use crate::tests_access_came_from::{EDITED, OTHERS, WORDS, diary, sent, step};
use crate::tests_access_gaps::{praca, set};
use crate::tests_access_review::{editor, let_create};
use crate::tests_campaign::{Mesa, PNG, Win, mesa};

/// `bytes` laid at `path` by another program on the server's disk, over
/// whatever is there.
pub(crate) fn laid(m: &Mesa, path: &str, bytes: &[u8]) {
    let dir = m.r.campanha();
    put(&dir, &dir.join(path), bytes);
}

/// The file `at`, in `dir`, replaced whole, as another program saves.
pub(crate) fn put(dir: &std::path::Path, at: &std::path::Path, bytes: &[u8]) {
    use std::io::Write;
    let mut f = tempfile::NamedTempFile::new_in(dir).unwrap();
    f.write_all(bytes).unwrap();
    f.persist(at).unwrap();
}

/// Taken from `path` by another program.
pub(crate) fn taken(m: &Mesa, path: &str) {
    let mut root = verso_fs::Root::open(m.r.campanha(), Vec::new()).unwrap();
    let _report = root.trash(std::path::Path::new(path)).unwrap();
}

pub(crate) fn moved(m: &Mesa, from: &str, to: &str) {
    let mut root = verso_fs::Root::open(m.r.campanha(), Vec::new()).unwrap();
    let _report = root
        .rename(std::path::Path::new(from), std::path::Path::new(to))
        .unwrap();
}

async fn made(w: &mut Win, path: &str, bytes: &[u8]) {
    let args = json!({ "path": path, "base64": b64(bytes) });
    let done = w.call("create_file", args).await;
    assert!(done.get("ok").is_some(), "{done}");
}

pub(crate) fn key_of(m: &Mesa) -> String {
    let keys = verso_service::lock(&m.r.server.keys).clone();
    keys.into_iter().find(|(_, f)| *f == m.id).unwrap().0
}

/// The file hidden, or open, to Ana by its access.
async fn hidden(m: &mut Mesa, path: &str) -> bool {
    let got = m.owner.call("access_get", json!({ "paths": [path] })).await;
    let set = &got["ok"][0]["set"];
    assert!(set.is_object(), "{got}");
    set["whole"] == "none"
}

/// Moved over it, two names swapped, and copied over it. A note everybody
/// sees put over another hides nothing.
#[test]
fn a_hidden_note_put_over_an_open_one_by_hand_is_hidden() {
    block_on(async {
        for how in ["moved", "swapped", "copied", "open"] {
            let mut m = mesa().await;
            praca(&mut m).await;
            let path = diary(&mut m).await;
            if how == "open" {
                give(&mut m, &path, "see").await;
            }
            let open = new_note(&mut m.owner, "Praça/Aviso", OTHERS).await;
            ana_reads(&mut m, &open).await;
            laid(&m, &open, WORDS.as_bytes());
            match how {
                "swapped" => laid(&m, &path, OTHERS.as_bytes()),
                "copied" => {}
                _ => taken(&m, &path),
            }
            step(&m, &[&path, &open]);
            if how == "open" {
                ana_reads(&mut m, &open).await;
            } else {
                kept_from_ana(&mut m, &open).await;
            }
        }
    });
}

/// Ana has the open note open as the hidden one is moved over it: she is out
/// of its room before the room hears of the words, and hears it went.
#[test]
fn who_is_in_the_room_of_a_note_another_is_put_over_never_hears_it() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let path = diary(&mut m).await;
        let open = new_note(&mut m.owner, "Praça/Aviso", OTHERS).await;
        give(&mut m, &open, "edit").await;
        let joined = m.ana.call("collab_join", json!({ "path": open })).await;
        assert!(joined.get("ok").is_some(), "{joined}");
        m.ana.listen(300).await;
        laid(&m, &open, WORDS.as_bytes());
        taken(&m, &path);
        let both = (&[open.clone()][..], &[path][..]);
        crate::state::changed_by_hand(&m.r.server, &key_of(&m), both);
        let heard = m.ana.listen(1500).await;
        assert!(!told_of(&heard, "vampiro"), "{heard:?}");
        let heard = serde_json::to_string(&heard).unwrap();
        assert!(heard.contains("collab-closed"), "{heard}");
        kept_from_ana(&mut m, &open).await;
    });
}

#[test]
fn a_hidden_picture_put_over_an_open_one_by_hand_is_hidden() {
    use base64::Engine;
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let open = base64::engine::general_purpose::STANDARD
            .decode(PNG)
            .unwrap();
        let mut map = open.clone();
        map.extend(b"zq");
        for (path, bytes, whole) in [
            ("Praça/aberta.png", &open, "see"),
            ("Praça/mapa.png", &map, "none"),
        ] {
            made(&mut m.owner, path, bytes).await;
            give(&mut m, path, whole).await;
        }
        let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let at = format!("/f/{}/Pra%C3%A7a/aberta.png", m.id);
        let (status, _) = crate::tests::get(&m.r, &at, Some(&ana)).await;
        assert_eq!(status, 200);
        laid(&m, "Praça/aberta.png", &map);
        taken(&m, "Praça/mapa.png");
        step(&m, &["Praça/aberta.png", "Praça/mapa.png"]);
        let (status, _) = crate::tests::get(&m.r, &at, Some(&ana)).await;
        assert_ne!(status, 200);
    });
}

/// Renamed by hand on the server's disk, one of its notes edited or not: a
/// note made in it in a window is hidden with the others.
#[test]
fn a_hidden_folder_renamed_by_hand_is_hidden_for_what_is_put_in_it_later() {
    block_on(async {
        for edited in [false, true] {
            let mut m = mesa().await;
            give(&mut m, "", "see").await;
            let path = new_note(&mut m.owner, "Vilões/Barão", WORDS).await;
            give(&mut m, "Vilões", "none").await;
            if edited {
                taken(&m, &path);
                let mut root = verso_fs::Root::open(m.r.campanha(), Vec::new()).unwrap();
                let to = std::path::Path::new("Antigos/Barão.md");
                assert!(root.create(to, EDITED.as_bytes()).is_ok());
            } else {
                moved(&m, "Vilões", "Antigos");
            }
            step(&m, &[&path, "Antigos/Barão.md"]);
            kept_from_ana(&mut m, "Antigos/Barão.md").await;
            let new = new_note(&mut m.owner, "Antigos/Novo", OTHERS).await;
            kept_from_ana(&mut m, &new).await;
        }
    });
}

/// What the window makes of a hidden file, by the name it gives it: a board
/// of a drawing, the notes of a PDF. Beside an open one, or a note that is no
/// drawing, a new file.
#[test]
fn what_the_window_makes_of_a_hidden_file_is_hidden() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        let drawing = "---\n\nexcalidraw-plugin: parsed\n---\n# Text Elements\nzq\n";
        let board = |text: &str| {
            json!({ "nodes": [{ "id": "a", "type": "text", "text": text, "x": 0, "y": 0,
                "width": 9, "height": 9 }], "edges": [] })
            .to_string()
        };
        for (name, text, whole, is) in [
            ("Cripta.excalidraw", drawing, "none", true),
            ("Mapa", drawing, "none", true),
            ("Conde", WORDS, "none", false),
            ("Fonte nova.excalidraw", drawing, "see", false),
        ] {
            let of = new_note(&mut m.owner, &format!("Praça/{name}"), text).await;
            give(&mut m, &of, whole).await;
            let stem = name.trim_end_matches(".excalidraw");
            let at = format!("Praça/{stem}.canvas");
            made(&mut m.owner, &at, board(name).as_bytes()).await;
            assert_eq!(hidden(&mut m, &at).await, is, "{name}");
        }
        for (pdf, whole) in [("Aventura", "none"), ("Regras", "see")] {
            let at = format!("Praça/{pdf}.pdf");
            made(&mut m.owner, &at, format!("%PDF-1.4\n%{pdf}\n").as_bytes()).await;
            give(&mut m, &at, whole).await;
            for notes in ["Anotações", "Notes"] {
                let name = format!("Praça/{pdf} — {notes}");
                let text = format!("![[{pdf}.pdf]]\n\n> o vampiro\n");
                let made = new_note(&mut m.owner, &name, &text).await;
                if whole == "none" {
                    kept_from_ana(&mut m, &made).await;
                } else {
                    ana_reads(&mut m, &made).await;
                }
            }
        }
    });
}

/// Two notes of one template, the hidden one written in on the pass the open
/// one is made on: nothing tells that from the hidden one renamed, with the
/// players' version of it at its name. The new one waits, hidden.
#[test]
fn a_note_of_the_template_of_a_hidden_one_edited_waits_hidden() {
    block_on(async {
        let sheet = |who: &str, what: &str| {
            format!(
                "# {who}\n\n## Aparência\n\n{what}\n\n## Atributos\n\n- Força: 10\n- Destreza: 12\n- Pontos de vida: 8\n\n## Segredo\n\n## Ganchos\n"
            )
        };
        let was = sheet("Barão", "Alto e pálido, veste negro e manda na torre");
        let open = sheet("Taverneira", "Baixa e risonha, de avental manchado");
        let more = was.replace("na torre", "na torre e na cripta");
        for taken in [false, true] {
            let mut m = mesa().await;
            praca(&mut m).await;
            let path = new_note(&mut m.owner, "Praça/Ficha", &was).await;
            give(&mut m, &path, "none").await;
            let now = if taken { &open } else { &more };
            let base = Some(was.as_bytes());
            let done = put_over(&mut m.owner, (&path, base), now.as_bytes(), &[]).await;
            assert_eq!(done["ok"]["done"], true, "{done}");
            let new = if taken { &more } else { &open };
            let like = [(path.as_str(), was.as_str())];
            sent(&mut m.owner, ("Praça/Outra.md", new), &[], &like).await;
            kept_from_ana(&mut m, "Praça/Outra.md").await;
        }
    });
}

/// Two diaries of the day, one of the game master's alone and written in.
#[test]
fn a_note_of_the_name_of_a_hidden_one_with_a_text_of_its_own_is_open() {
    block_on(async {
        let mut m = mesa().await;
        give(&mut m, "", "see").await;
        let day = "# 2026-12-26\n\n## Presentes\n\n## O que aconteceu\n\n## Próxima sessão\n";
        let written = day.replace(
            "## O que aconteceu\n",
            "## O que aconteceu\n\nO barão traiu todos na torre, e ninguém soube\n",
        );
        new_note(&mut m.owner, "Mestre/2026-12-26", &written).await;
        give(&mut m, "Mestre", "none").await;
        let made = new_note(&mut m.owner, "Sessões/2026-12-26", day).await;
        ana_reads(&mut m, &made).await;
        // Its text but for the last words: *Save this note as a template*.
        let more = format!("{written}\nE mais.\n");
        let made = new_note(&mut m.owner, "Templates/2026-12-26", &more).await;
        kept_from_ana(&mut m, &made).await;
    });
}

/// Cid sees a note Ana does not, and puts it on their device over one she
/// sees: the words are kept from her, and Cid still has the file. One Cid
/// knows nothing of says nothing.
#[test]
fn a_players_device_does_not_open_to_another_what_is_kept_from_that_one() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        give(&mut m, "Praça", "edit").await;
        let mut cid = editor(&m).await;
        let_create(&m);
        let id = m.r.server.db.account_by_email("cid@casa.lan");
        let id = id.unwrap().unwrap().id;
        let path = diary(&mut m).await;
        let open = new_note(&mut m.owner, "Praça/Aviso", OTHERS).await;
        let over = |text: &str, base: &str| (text.to_owned(), base.to_owned());
        let named = [(path.as_str(), WORDS.as_bytes())];
        let (text, base) = over("outro aviso\n", OTHERS);
        let base = Some(base.as_bytes());
        let done = put_over(&mut cid, (&open, base), text.as_bytes(), &named).await;
        assert_eq!(done["ok"]["done"], true, "{done}");
        ana_reads(&mut m, &open).await;

        let mut change = set("none");
        change["set"]["rows"] = json!([{ "account": id, "level": "edit" }]);
        let args = json!({ "paths": [path], "change": change });
        let done = m.owner.call("access_set", args).await;
        assert!(done.get("ok").is_some(), "{done}");
        kept_from_ana(&mut m, &path).await;
        let base = Some(text.as_bytes());
        let done = put_over(&mut cid, (&open, base), WORDS.as_bytes(), &named).await;
        assert_eq!(done["ok"]["done"], true, "{done}");
        kept_from_ana(&mut m, &open).await;
        let read = cid.call("read_note", json!({ "path": open })).await;
        assert!(read.get("ok").is_some(), "{read}");
    });
}

/// A player's note deleted by the game master, sent back the same by the
/// player's device: it is that note, with its past. The hidden one's past is
/// not (`tests_access_came_from.rs`).
#[test]
fn a_players_own_note_comes_back_with_its_past() {
    block_on(async {
        let mut m = mesa().await;
        praca(&mut m).await;
        give(&mut m, "Praça", "edit").await;
        let mut cid = editor(&m).await;
        let_create(&m);
        let path = new_note(&mut cid, "Praça/Meu", "um\n").await;
        let base = Some(&b"um\n"[..]);
        let done = put_over(&mut cid, (&path, base), b"dois\n", &[]).await;
        assert_eq!(done["ok"]["done"], true, "{done}");
        let count = |v: &Value| v["ok"]["versions"].as_array().map(Vec::len);
        let past = m.owner.call("history_list", json!({ "path": path })).await;
        let before = count(&past);
        assert!(before > Some(1), "{past}");
        deleted(&mut m, &path).await;
        let was = [(path.as_str(), "dois\n")];
        sent(&mut cid, (&path, "dois\n"), &was, &[]).await;
        assert_eq!(bytes_of(&mut m, &path).await, b"dois\n");
        for w in [&mut cid, &mut m.owner] {
            let past = w.call("history_list", json!({ "path": path })).await;
            assert_eq!(count(&past), before, "{past}");
        }
    });
}
