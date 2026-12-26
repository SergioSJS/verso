// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A hidden file never comes out in the open under another name (ADR 0113
//! K.2, as built 2026-12-25), against a real server: the game master's
//! synced folder sends, as a new file, one the table had hidden — renamed
//! and edited before a pass, a conflict's copy, brought back by an edit
//! after it was deleted there — and the player is told nothing of it. Found
//! by the rehearsal of the jump from beta.4: the players read it.

use std::io::Write as _;
use std::path::Path;

use serde_json::{Value, json};

use super::tests_live_table::{Browser, browser};
use super::tests_sync::{Device, Running, changed, device, files, kept, on, serve, sync, write};

/// The files a served folder starts with.
pub(super) fn furnish(at: &Path, files: &[(&str, &str)]) {
    for (name, text) in files {
        let (dir, name) = name.rsplit_once('/').unwrap_or(("", name));
        // The folders first, each made once.
        let mut above = at.to_owned();
        for one in dir.split('/').filter(|d| !d.is_empty()) {
            let made = tempfile::Builder::new()
                .prefix(one)
                .rand_bytes(0)
                .tempdir_in(&above);
            if let Ok(made) = made {
                let _ = made.keep();
            }
            above.push(one);
        }
        let mut f = tempfile::Builder::new()
            .prefix(name)
            .rand_bytes(0)
            .tempfile_in(at.join(dir))
            .unwrap();
        f.write_all(text.as_bytes()).unwrap();
        f.keep().unwrap();
    }
}

pub(super) fn give(owner: &Browser, path: &str, whole: &str, rows: &[(&str, &str)]) {
    let rows: Vec<Value> = rows
        .iter()
        .map(|(a, l)| json!({ "account": a, "level": l }))
        .collect();
    let change =
        json!({ "kind": "set", "secret_name": null, "set": { "whole": whole, "rows": rows } });
    owner
        .call("access_set", json!({ "paths": [path], "change": change }))
        .unwrap();
}

/// A table whose folder the players see, with a file hidden from them in
/// it, the game master's computer in step with it.
fn table(hidden: &str, text: &str) -> (Running, Browser, Device) {
    let r = serve(&[
        (hidden, text),
        ("Notas/Aberta.md", "# Aberta\n\ntodos leem\n"),
        ("Notas/Mapa.txt", "um mapa\n"),
    ]);
    let owner = browser(&r, &r.owner);
    owner.call("reindex", json!({})).unwrap();
    owner.call("campaign_make", json!({ "root": "" })).unwrap();
    owner
        .call("campaign_settings", json!({ "root": "", "open": true }))
        .unwrap();
    give(&owner, "Notas", "see", &[]);
    give(&owner, hidden, "none", &[]);
    let gm = device(&r, &r.owner, &[]);
    sync(&gm);
    // The list as the disk has it now, after what the pass wrote.
    changed(&gm, &[]);
    assert!(files(&gm).iter().any(|p| p == hidden));
    (r, owner, gm)
}

/// The names a player's device, new to the folder, is told.
fn told(r: &Running) -> Vec<String> {
    let bia = device(r, &r.reader, &[]);
    sync(&bia);
    changed(&bia, &[]);
    files(&bia)
}

pub(super) fn renamed(d: &Device, from: &str, to: &str) {
    let (f, t) = (from.to_owned(), to.to_owned());
    d.ctx
        .service
        .with_key(&d.key, move |ws| Ok(ws.rename_entry(&f, &t).map(|_| ())?))
        .unwrap();
    changed(d, &[from, to]);
}

pub(super) fn deleted(d: &Device, path: &str) {
    let p = path.to_owned();
    d.ctx
        .service
        .with_key(&d.key, move |ws| Ok(ws.delete_entry(&p).map(|_| ())?))
        .unwrap();
    changed(d, &[path]);
}

fn held(owner: &Browser, path: &str) -> bool {
    owner.call("read_text", json!({ "path": path })).is_ok()
}

const OPEN: [&str; 2] = ["Notas/Aberta.md", "Notas/Mapa.txt"];

#[test]
fn a_hidden_note_renamed_and_edited_before_a_pass_stays_hidden() {
    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    assert_eq!(told(&r), OPEN);
    renamed(&gm, "Notas/Barao.md", "Notas/Conde.md");
    write(
        &gm,
        "Notas/Conde.md",
        b"# Conde\n\nele e o vampiro da torre\n",
    );
    sync(&gm);
    assert!(held(&owner, "Notas/Conde.md"));
    assert!(!held(&owner, "Notas/Barao.md"));
    assert_eq!(told(&r), OPEN);
}

#[test]
fn a_hidden_note_moved_and_edited_is_for_the_game_master_to_show() {
    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    let bia = r
        .server
        .upgrade()
        .unwrap()
        .db
        .account_by_email("bia@casa.lan")
        .unwrap()
        .unwrap()
        .id;
    give(&owner, "Notas/Barao.md", "none", &[(&bia, "see")]);
    renamed(&gm, "Notas/Barao.md", "Notas/Vilões/Barao.md");
    write(&gm, "Notas/Vilões/Barao.md", b"# Barao\n\nmorreu\n");
    sync(&gm);
    // Bia saw it: as it is now, a new file, it is shown to her again.
    assert_eq!(told(&r), OPEN);
    let kept = owner
        .call("access_get", json!({ "paths": ["Notas/Vilões/Barao.md"] }))
        .unwrap();
    assert_eq!(kept[0]["set"]["whole"], "none", "{kept}");
}

#[test]
fn a_conflicts_copy_of_a_hidden_file_is_hidden() {
    let (r, owner, gm) = table("Notas/Plano.txt", "o plano\n");
    // Both sides change it, a kind no merge joins: the copy goes up as new.
    let read = owner
        .call("read_text", json!({ "path": "Notas/Plano.txt" }))
        .unwrap();
    owner
        .call(
            "write_text",
            json!({ "path": "Notas/Plano.txt", "text": "o plano do servidor\n", "revision": read["revision"] }),
        )
        .unwrap();
    write(&gm, "Notas/Plano.txt", b"o plano do computador\n");
    sync(&gm);
    changed(&gm, &[]);
    let copy = files(&gm)
        .into_iter()
        .find(|p| super::sync::is_conflict_copy(p))
        .expect("a conflict's copy");
    assert!(held(&owner, &copy));
    assert_eq!(told(&r), OPEN);
}

#[test]
fn a_hidden_file_deleted_there_and_brought_back_by_an_edit_is_hidden() {
    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    owner
        .call("delete_entry", json!({ "path": "Notas/Barao.md" }))
        .unwrap();
    write(&gm, "Notas/Barao.md", b"# Barao\n\nele ainda e o vampiro\n");
    sync(&gm);
    assert!(held(&owner, "Notas/Barao.md"));
    assert_eq!(told(&r), OPEN);
}

#[test]
fn a_hidden_file_renamed_there_while_edited_here_is_hidden_under_both_names() {
    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    // Renamed and changed there: a pass that starts anew knows no rename.
    let to = owner
        .call(
            "rename_entry",
            json!({ "from": "Notas/Barao.md", "to": "Notas/Conde" }),
        )
        .unwrap();
    assert_eq!(to["path"], "Notas/Conde.md");
    let read = owner
        .call("read_note", json!({ "path": "Notas/Conde.md" }))
        .unwrap();
    owner
        .call(
            "write_note",
            json!({ "path": "Notas/Conde.md", "text": "# Conde\n\no vampiro\n", "revision": read["revision"] }),
        )
        .unwrap();
    write(&gm, "Notas/Barao.md", b"# Barao\n\neditado longe\n");
    sync(&gm);
    assert!(held(&owner, "Notas/Barao.md"));
    assert!(held(&owner, "Notas/Conde.md"));
    assert_eq!(told(&r), OPEN);
}

/// A copy made on the computer, in Verso or in its file manager.
#[test]
fn a_copy_of_a_hidden_note_made_here_is_hidden() {
    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    write(
        &gm,
        "Notas/Barao cópia.md",
        b"# Barao\n\nele e o vampiro, dois\n",
    );
    write(&gm, "Notas/Conde.md", b"# Barao\n\nele e o vampiro\n");
    sync(&gm);
    assert!(held(&owner, "Notas/Barao cópia.md"));
    assert!(held(&owner, "Notas/Conde.md"));
    assert_eq!(told(&r), OPEN);
}

/// What everyone sees stays so where it is one file still: renamed, or written
/// in. Words that come as a new file, at a table that hides something, are for
/// the game master to show, and a picture is not (the maintainer, 2026-12-25).
/// At one that hides nothing they follow the folder.
#[test]
fn what_was_open_stays_open_and_new_words_wait_for_the_game_master() {
    for hides in [true, false] {
        let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\num nobre\n");
        give(&owner, "", "see", &[]);
        if !hides {
            give(&owner, "Notas/Barao.md", "see", &[]);
        }
        renamed(&gm, "Notas/Aberta.md", "Notas/Publica.md");
        write(&gm, "Notas/Mapa.txt", b"o mapa, com a ponte\n");
        write(&gm, "Notas/Nova.md", b"# Nova\n\numa taverna\n");
        write(&gm, "Notas/Foto.png", b"uma foto");
        write(&gm, "Lugares/Cais.md", b"# Cais\n\num navio\n");
        sync(&gm);
        let mut open = told(&r);
        open.sort();
        let mut all = vec![
            "Lugares/Cais.md",
            "Notas/Barao.md",
            "Notas/Foto.png",
            "Notas/Mapa.txt",
            "Notas/Nova.md",
            "Notas/Publica.md",
        ];
        let new = ["Lugares/Cais.md", "Notas/Barao.md", "Notas/Nova.md"];
        all.retain(|p| !hides || !new.contains(p));
        assert_eq!(open, all, "{hides}");
        // Shown, it is seen.
        if hides {
            give(&owner, "Notas/Nova.md", "see", &[]);
            assert!(told(&r).iter().any(|p| p == "Notas/Nova.md"));
        }
    }
}

/// A hidden note deleted and new files made in one pass: any may be it, or
/// have its words, whatever its kind, so each is hidden, for the game master
/// to show. A picture made after that pass is open.
#[test]
fn the_new_files_of_the_pass_a_hidden_note_went_on_wait_hidden() {
    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    deleted(&gm, "Notas/Barao.md");
    write(&gm, "Notas/Nova.md", b"# Nova\n");
    write(&gm, "Notas/Foto.png", b"uma foto");
    let mut link = kept(&gm);
    on(&gm, &mut link);
    assert_eq!(told(&r), OPEN);
    assert!(held(&owner, "Notas/Nova.md"));
    // The deletion crossed too.
    assert!(!held(&owner, "Notas/Barao.md"));
    write(&gm, "Notas/Outra.png", b"outra foto");
    on(&gm, &mut link);
    let mut open = told(&r);
    open.sort();
    assert_eq!(open, [OPEN[0], OPEN[1], "Notas/Outra.png"]);
}

/// The new name was one the server refuses: the deletion crossed at once
/// and the file days later, once named well — and came out in the open (the
/// review of 2026-12-25). Windows keeps no such name.
#[cfg(not(windows))]
#[test]
fn a_hidden_note_whose_new_name_waits_is_hidden_when_it_crosses() {
    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    deleted(&gm, "Notas/Barao.md");
    // Named so by another program: Verso itself makes no such name.
    let one = [("Notas/Quem?.md", "# Quem\n\nele e o vampiro, sim\n")];
    furnish(gm._dirs.1.path(), &one);
    changed(&gm, &["Notas/Quem?.md"]);
    sync(&gm);
    assert!(!held(&owner, "Notas/Barao.md"), "the deletion crossed");
    assert!(!held(&owner, "Notas/Quem?.md"));
    // Another note goes meanwhile, seen by all: it is not that one.
    deleted(&gm, "Notas/Aberta.md");
    sync(&gm);
    renamed(&gm, "Notas/Quem?.md", "Notas/Quem.md");
    write(
        &gm,
        "Notas/Quem.md",
        b"# Quem\n\nele e o vampiro da torre\n",
    );
    sync(&gm);
    assert!(held(&owner, "Notas/Quem.md"));
    assert_eq!(told(&r), ["Notas/Mapa.txt"]);
}

#[test]
fn a_hidden_note_renamed_and_edited_here_while_deleted_there_is_hidden() {
    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    owner
        .call("delete_entry", json!({ "path": "Notas/Barao.md" }))
        .unwrap();
    renamed(&gm, "Notas/Barao.md", "Notas/Conde.md");
    write(&gm, "Notas/Conde.md", b"# Conde\n\nele e o vampiro\n");
    sync(&gm);
    assert!(held(&owner, "Notas/Conde.md"));
    assert_eq!(told(&r), OPEN);
}

/// Changed there too: the server's version comes back under the old name,
/// and the new one is still what it was.
#[test]
fn a_hidden_note_renamed_and_edited_here_while_changed_there_is_hidden() {
    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    let read = owner
        .call("read_note", json!({ "path": "Notas/Barao.md" }))
        .unwrap();
    owner
        .call(
            "write_note",
            json!({ "path": "Notas/Barao.md", "text": "# Barao\n\noutro\n", "revision": read["revision"] }),
        )
        .unwrap();
    renamed(&gm, "Notas/Barao.md", "Notas/Conde.md");
    write(&gm, "Notas/Conde.md", b"# Conde\n\nele e o vampiro\n");
    sync(&gm);
    assert!(held(&owner, "Notas/Barao.md"));
    assert!(held(&owner, "Notas/Conde.md"));
    assert_eq!(told(&r), OPEN);
}

#[test]
fn a_hidden_note_deleted_and_put_back_on_a_later_pass_is_hidden() {
    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    deleted(&gm, "Notas/Barao.md");
    sync(&gm);
    assert!(!held(&owner, "Notas/Barao.md"));
    write(
        &gm,
        "Notas/Barao.md",
        b"# Barao\n\nele e o vampiro, de novo\n",
    );
    sync(&gm);
    assert!(held(&owner, "Notas/Barao.md"));
    assert_eq!(told(&r), OPEN);
}

/// Hidden by its folder alone, and taken out of it with an edit.
#[test]
fn a_note_of_a_hidden_folder_moved_out_and_edited_is_hidden() {
    let (r, owner, gm) = table("Segredos/Barao.md", "# Barao\n\nele e o vampiro\n");
    owner
        .call(
            "access_set",
            json!({ "paths": ["Segredos/Barao.md"], "change": { "kind": "follow" } }),
        )
        .unwrap();
    give(&owner, "Segredos", "none", &[]);
    renamed(&gm, "Segredos/Barao.md", "Notas/Conde.md");
    write(&gm, "Notas/Conde.md", b"# Conde\n\nele e o vampiro\n");
    sync(&gm);
    assert!(held(&owner, "Notas/Conde.md"));
    assert_eq!(told(&r), OPEN);
}

/// The new name meets a note a player's table made meanwhile: this side's
/// goes up as a copy, whose name says only whose name it took.
#[test]
fn the_copy_of_a_hidden_note_that_met_another_under_its_new_name_is_hidden() {
    let (r, owner, gm) = table("Notas/Plano.txt", "o plano\n");
    renamed(&gm, "Notas/Plano.txt", "Notas/Aviso.txt");
    write(&gm, "Notas/Aviso.txt", b"o plano, mudado\n");
    owner
        .call(
            "create_file",
            json!({ "path": "Notas/Aviso.txt", "base64": "bGlkbyBwb3IgdG9kb3MK" }),
        )
        .unwrap();
    sync(&gm);
    changed(&gm, &[]);
    let copy = files(&gm)
        .into_iter()
        .find(|p| super::sync::is_conflict_copy(p))
        .expect("a conflict's copy");
    assert!(held(&owner, &copy));
    assert_eq!(
        told(&r),
        ["Notas/Aberta.md", "Notas/Aviso.txt", "Notas/Mapa.txt"]
    );
}

/// Put over an open one's name, as it was: to a plan it is an edit of the
/// open one, which the players' devices had.
#[test]
fn a_hidden_note_renamed_over_an_open_one_is_hidden_and_the_name_goes_from_the_players() {
    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    let bia = device(&r, &r.reader, &[]);
    let mut hers = kept(&bia);
    on(&bia, &mut hers);
    changed(&bia, &[]);
    assert_eq!(files(&bia), OPEN);
    deleted(&gm, "Notas/Aberta.md");
    renamed(&gm, "Notas/Barao.md", "Notas/Aberta.md");
    sync(&gm);
    let read = owner
        .call("read_text", json!({ "path": "Notas/Aberta.md" }))
        .unwrap();
    assert!(read["text"].as_str().unwrap().contains("vampiro"), "{read}");
    assert_eq!(told(&r), ["Notas/Mapa.txt"]);
    on(&bia, &mut hers);
    changed(&bia, &[]);
    assert_eq!(files(&bia), ["Notas/Mapa.txt"]);
}

/// Two names swapped: the hidden words are under the open one's name.
#[test]
fn a_hidden_note_that_swapped_names_with_an_open_one_is_hidden() {
    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    renamed(&gm, "Notas/Aberta.md", "Notas/Meio.md");
    renamed(&gm, "Notas/Barao.md", "Notas/Aberta.md");
    renamed(&gm, "Notas/Meio.md", "Notas/Barao.md");
    sync(&gm);
    let read = owner
        .call("read_text", json!({ "path": "Notas/Aberta.md" }))
        .unwrap();
    assert!(read["text"].as_str().unwrap().contains("vampiro"), "{read}");
    assert_eq!(told(&r), ["Notas/Mapa.txt"]);
}

/// Its extension changed; and a new note took its name while it took
/// another: a name alone does not say which of the two is it.
#[test]
fn a_hidden_note_is_hidden_as_another_kind_of_text_and_when_its_name_is_taken() {
    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    // By another program: Verso keeps a note's extension.
    deleted(&gm, "Notas/Barao.md");
    write(&gm, "Notas/Barao.txt", b"ele e o vampiro da torre\n");
    sync(&gm);
    assert!(held(&owner, "Notas/Barao.txt"));
    assert_eq!(told(&r), OPEN);

    let (r, owner, gm) = table("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
    renamed(&gm, "Notas/Barao.md", "Notas/Conde.md");
    write(&gm, "Notas/Conde.md", b"# Conde\n\nele e o vampiro\n");
    write(&gm, "Notas/Vila/Barao.md", b"# Barao\n\num outro\n");
    sync(&gm);
    assert!(held(&owner, "Notas/Conde.md"));
    assert!(held(&owner, "Notas/Vila/Barao.md"));
    assert_eq!(told(&r), OPEN);
}
