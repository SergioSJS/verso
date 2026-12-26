// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What the third review of 2026-12-25 opened, against a real server (ADR
//! 0113 K.2): a hidden note's words joined into an open one, its name taken
//! by another file on the same pass, its bytes in another place with nothing
//! to name, and a hidden folder copied or renamed on a computer.

use serde_json::json;

use super::tests_live_table::{Browser, browser};
use super::tests_sync::{
    Device, Running, changed, device, files, kept, on, serve, sync, text, write,
};
use super::tests_sync_came::{deleted, give, renamed};

const BARON: (&str, &str) = ("Notas/Barao.md", "# Barao\n\nele e o vampiro\n");
const OPEN: (&str, &str) = ("Notas/Aberta.md", "# Aberta\n\ntodos leem\n\nfim\n");
const EDITED: &str = "# Conde\n\nele e o vampiro da torre\n";

/// A table with `all`, its access as `sets` says, and the game master's
/// computer in step with it; no player reads the word yet.
fn table(all: &[(&str, &str)], sets: &[(&str, &str)]) -> (Running, Browser, Device) {
    let r = serve(all);
    let owner = browser(&r, &r.owner);
    owner.call("reindex", json!({})).unwrap();
    owner.call("campaign_make", json!({ "root": "" })).unwrap();
    let open = json!({ "root": "", "open": true });
    owner.call("campaign_settings", open).unwrap();
    for (path, whole) in sets {
        give(&owner, path, whole, &[]);
    }
    let gm = device(&r, &r.owner, &[]);
    sync(&gm);
    changed(&gm, &[]);
    assert!(leaks(&r).is_empty());
    (r, owner, gm)
}

fn notes() -> (Running, Browser, Device) {
    let sets = [("Notas", "see"), (BARON.0, "none")];
    table(&[BARON, OPEN], &sets)
}

/// What a player's new device is sent, with its text.
fn told(r: &Running) -> Vec<(String, String)> {
    let bia = device(r, &r.reader, &[]);
    sync(&bia);
    changed(&bia, &[]);
    let all = files(&bia).into_iter();
    all.map(|p| (text(&bia, &p).unwrap_or_default(), p))
        .map(|(text, path)| (path, text))
        .collect()
}

/// The files of it with the word that is only in the hidden ones.
fn leaks(r: &Running) -> Vec<String> {
    let word = |(path, text): (String, String)| text.contains("vampiro").then_some(path);
    told(r).into_iter().filter_map(word).collect()
}

fn edited_there(owner: &Browser, path: &str, text: &str) {
    let read = owner.call("read_note", json!({ "path": path })).unwrap();
    let args = json!({ "path": path, "text": text, "revision": read["revision"] });
    owner.call("write_note", args).unwrap();
}

/// The two were merged by block: the hidden note's words, in the open one.
#[test]
fn a_hidden_note_put_over_an_open_one_that_changed_there_is_not_merged_into_it() {
    for swapped in [false, true] {
        let (r, owner, gm) = notes();
        edited_there(&owner, OPEN.0, &OPEN.1.replace("fim", "fim, da mesa"));
        if swapped {
            renamed(&gm, OPEN.0, "Notas/Meio.md");
            renamed(&gm, BARON.0, OPEN.0);
            renamed(&gm, "Notas/Meio.md", BARON.0);
        } else {
            deleted(&gm, OPEN.0);
            renamed(&gm, BARON.0, OPEN.0);
        }
        sync(&gm);
        assert!(leaks(&r).is_empty(), "{swapped}: {:?}", leaks(&r));
        // The open one is there as the table left it, and nothing is lost.
        let there = |p: &str, t: &str| p == OPEN.0 && t.contains("fim, da mesa");
        assert!(told(&r).iter().any(|(p, t)| there(p, t)), "{swapped}");
        changed(&gm, &[]);
        let here = files(&gm);
        let word = |p: &String| text(&gm, p).is_some_and(|t| t.contains("vampiro"));
        assert_eq!(here.iter().filter(|p| word(p)).count(), 1, "{here:?}");
    }
}

/// A board too, which merges by its elements.
#[test]
fn a_hidden_board_put_over_an_open_one_that_changed_there_is_not_merged_into_it() {
    let board = |id: &str, text: &str| {
        json!({ "nodes": [{ "id": id, "type": "text", "text": text, "x": 0, "y": 0,
            "width": 100, "height": 50 }], "edges": [] })
        .to_string()
    };
    let (crypt, square) = ("Notas/Cripta.canvas", "Notas/Praca.canvas");
    let (hidden, open) = (board("h1", "ele e o vampiro"), board("o1", "praca"));
    let (r, owner, gm) = table(
        &[(crypt, &hidden), (square, &open)],
        &[("Notas", "see"), (crypt, "none")],
    );
    let read = owner.call("read_text", json!({ "path": square })).unwrap();
    let args = json!({ "path": square, "text": board("o1", "praca da fonte"),
        "revision": read["revision"] });
    owner.call("write_text", args).unwrap();
    deleted(&gm, square);
    renamed(&gm, crypt, square);
    sync(&gm);
    assert!(leaks(&r).is_empty(), "{:?}", leaks(&r));
}

/// Renamed and edited, its old name taken: by a new note for the players, or
/// by the open one renamed. No file is gone, or the wrong one.
#[test]
fn a_hidden_note_renamed_and_edited_whose_name_is_taken_is_hidden() {
    for by_the_open_one in [false, true] {
        let (r, _owner, gm) = notes();
        renamed(&gm, BARON.0, "Notas/Conde.md");
        write(&gm, "Notas/Conde.md", EDITED.as_bytes());
        if by_the_open_one {
            renamed(&gm, OPEN.0, BARON.0);
        } else {
            write(&gm, BARON.0, b"# Barao\n\num nobre simpatico\n");
        }
        sync(&gm);
        assert!(leaks(&r).is_empty(), "{by_the_open_one}: {:?}", leaks(&r));
    }
}

/// The game master writes in a hidden note, and makes one for the players,
/// in one pass: that one may have the other's words, and waits hidden, as the
/// next one does.
#[test]
fn a_new_note_made_while_a_hidden_one_is_written_waits_hidden() {
    let (r, owner, gm) = notes();
    write(&gm, BARON.0, EDITED.as_bytes());
    let fair = b"# Feira\n\nabre no domingo de manha\n";
    write(&gm, "Notas/Feira.md", fair);
    let mut link = kept(&gm);
    on(&gm, &mut link);
    write(&gm, "Notas/Fonte.md", b"# Fonte\n\nseca\n");
    on(&gm, &mut link);
    let there = |path: &str| told(&r).iter().any(|(p, _)| p == path);
    assert!(leaks(&r).is_empty());
    for path in ["Notas/Feira.md", "Notas/Fonte.md"] {
        assert!(!there(path), "{path}");
        assert!(owner.call("read_text", json!({ "path": path })).is_ok());
    }
}

/// Copied over an open one, the hidden one staying where it is; and taken
/// out of the folder, then put back unedited by another name a pass later.
#[test]
fn a_hidden_notes_bytes_in_another_place_are_hidden() {
    let (r, _owner, gm) = notes();
    write(&gm, OPEN.0, BARON.1.as_bytes());
    sync(&gm);
    assert!(leaks(&r).is_empty(), "{:?}", leaks(&r));

    let (r, _owner, gm) = notes();
    let mut link = kept(&gm);
    deleted(&gm, BARON.0);
    on(&gm, &mut link);
    write(&gm, "Notas/Conde.md", BARON.1.as_bytes());
    on(&gm, &mut link);
    assert!(leaks(&r).is_empty(), "{:?}", leaks(&r));
}

/// A hidden folder copied by the file manager; and renamed on the computer,
/// then given a new note, on the same pass and on a later one: a rename in a
/// window carried the folder's access, and a device's left it behind.
#[test]
fn a_hidden_folder_copied_or_renamed_on_a_computer_is_hidden() {
    let all = [("Segredos/Barao.md", BARON.1), OPEN];
    let sets = [("", "see"), ("Segredos", "none")];
    let (r, _owner, gm) = table(&all, &sets);
    write(&gm, "Segredos cópia/Barao.md", BARON.1.as_bytes());
    write(&gm, "Segredos cópia/Conde.md", EDITED.as_bytes());
    sync(&gm);
    assert!(leaks(&r).is_empty(), "{:?}", leaks(&r));

    for later in [false, true] {
        let (r, _owner, gm) = table(&all, &sets);
        renamed(&gm, "Segredos", "Antigos");
        if later {
            sync(&gm);
        }
        write(&gm, "Antigos/Novo.md", b"# Novo\n\noutro vampiro\n");
        sync(&gm);
        assert!(leaks(&r).is_empty(), "{later}: {:?}", leaks(&r));
    }

    // Its files put into a folder that was there, and open: that one stays so.
    let (r, _owner, gm) = table(&all, &sets);
    let server = r.server.upgrade().unwrap();
    server.db.an_hour_later_for_tests(&r.folder).unwrap();
    renamed(&gm, "Segredos/Barao.md", "Notas/Barao.md");
    sync(&gm);
    write(&gm, "Notas/Feira.png", b"PNG feira");
    sync(&gm);
    assert!(leaks(&r).is_empty(), "{:?}", leaks(&r));
    let told = told(&r);
    assert!(told.iter().any(|(p, _)| p == "Notas/Feira.png"), "{told:?}");
}

/// One note taken out of a hidden folder, its last, to a new one: neither is
/// opened by it, for what is written there later. Nor is a new folder in a
/// hidden one, by the access of a shown one beside it.
#[test]
fn the_last_note_moved_out_of_a_hidden_folder_does_not_open_it() {
    let lich = b"# Lich\n\noutro vampiro\n";
    let all = [("Segredos/Barao.md", BARON.1), OPEN];
    let sets = [("", "see"), ("Segredos", "none")];
    for later in [false, true] {
        let (r, owner, gm) = table(&all, &sets);
        renamed(&gm, "Segredos/Barao.md", "Arquivo/Barao.md");
        if later {
            sync(&gm);
        }
        write(&gm, "Segredos/Lich.md", lich);
        sync(&gm);
        assert!(leaks(&r).is_empty(), "{later}: {:?}", leaks(&r));
        let args = json!({ "name": "Segredos/Outro", "text": "# Outro\n\nvampiro\n" });
        owner.call("create_note", args).unwrap();
        assert!(leaks(&r).is_empty(), "{later}: {:?}", leaks(&r));
    }

    let all = [
        ("Cripta/Mapa.md", BARON.1),
        ("Cripta/Sala/Placa.md", OPEN.1),
    ];
    let sets = [("", "see"), ("Cripta", "none"), ("Cripta/Sala", "see")];
    let (r, _owner, gm) = table(&all, &sets);
    renamed(&gm, "Cripta/Sala/Placa.md", "Cripta/Fundo/Placa.md");
    sync(&gm);
    write(&gm, "Cripta/Fundo/Lich.md", lich);
    sync(&gm);
    assert!(leaks(&r).is_empty(), "{:?}", leaks(&r));
}

/// A hidden folder renamed on the computer, not all of it as it was; a note
/// is made in it at the table later.
#[test]
fn a_hidden_folder_renamed_on_a_computer_hides_what_is_put_in_it_later() {
    let cases = [
        ("edited", "Segredos", "Antigos"),
        ("all edited", "Segredos", "Antigos"),
        ("an empty folder in it", "Segredos", "Antigos"),
        ("one of a hidden one", "Segredos/Viloes", "Notas/Viloes"),
    ];
    for (how, from, to) in cases {
        let (baron, count) = (format!("{from}/Barao.md"), format!("{from}/Conde.md"));
        let all = [
            (baron.as_str(), BARON.1),
            (count.as_str(), "# Conde\n\nmora na torre\n"),
            OPEN,
        ];
        let sets = [("", "see"), ("Segredos", "none")];
        let (r, owner, gm) = table(&all, &sets);
        if how.starts_with("an empty") {
            let args = json!({ "path": "Segredos/Mapas" });
            owner.call("create_folder", args).unwrap();
        }
        renamed(&gm, from, to);
        if how.ends_with("edited") {
            let at = format!("{to}/Conde.md");
            write(&gm, &at, b"# Conde\n\nmora na torre alta\n");
        }
        if how == "all edited" {
            write(&gm, &format!("{to}/Barao.md"), EDITED.as_bytes());
        }
        sync(&gm);
        assert!(leaks(&r).is_empty(), "{how}: {:?}", leaks(&r));
        let name = format!("{to}/Lich");
        let args = json!({ "name": name, "text": "# Lich\n\noutro vampiro\n" });
        owner.call("create_note", args).unwrap();
        assert!(leaks(&r).is_empty(), "{how}: {:?}", leaks(&r));
    }
}

/// More notes than are named changed in one pass, a search and replace: the
/// new one is as open as its folder.
#[test]
fn a_new_note_among_many_edited_ones_is_open() {
    let names: Vec<String> = (0..201).map(|n| format!("Notas/N{n:03}.md")).collect();
    let all: Vec<(&str, &str)> = names.iter().map(|p| (p.as_str(), "texto\n")).collect();
    let (r, _owner, gm) = table(&all, &[("", "see")]);
    for path in &names {
        write(&gm, path, format!("texto de {path}\n").as_bytes());
    }
    write(&gm, "Notas/Feira.md", b"# Feira\n\nabre no domingo\n");
    sync(&gm);
    let told = told(&r);
    assert!(told.iter().any(|(p, _)| p == "Notas/Feira.md"));
}

/// The day's note, made on both sides from one template, is joined though
/// another note was deleted on the same pass.
#[test]
fn a_note_made_on_both_sides_is_joined_though_another_went() {
    let day = "Diario/2026-12-25.md";
    let template = "# 2026-12-25\n\n";
    let (_r, owner, gm) = table(&[("Notas/Velha.md", "velha\n"), OPEN], &[("", "see")]);
    write(&gm, day, format!("{template}no computador\n").as_bytes());
    let text = format!("{template}no telefone\n");
    let args = json!({ "name": "Diario/2026-12-25", "text": text });
    owner.call("create_note", args).unwrap();
    gm.s.made_from_template(day, template);
    deleted(&gm, "Notas/Velha.md");
    sync(&gm);
    let both = text_of(&gm, day);
    assert!(both.contains("no computador") && both.contains("no telefone"));
    assert_eq!(
        files(&gm)
            .iter()
            .filter(|p| p.starts_with("Diario/"))
            .count(),
        1
    );
}

fn text_of(d: &Device, path: &str) -> String {
    text(d, path).unwrap_or_default()
}
