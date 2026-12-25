// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What was taken out of a table and comes back (ADR 0113 K.2; the review of
//! the rule's design, 2026-12-25): out of the computer's folder for a pass or
//! two, out of the table where nobody reads it, and by an app from before the
//! rule.

use serde_json::json;
use verso_server::db::Role;

use super::tests_live_table::Browser;
use super::tests_sync::{Device, Running, read, write};
use super::tests_sync_came::{deleted, give, renamed};
use super::tests_sync_came_ways::{in_step, leaks, mesa, more, pass, served, tabled, told, window};
use super::tests_sync_hidden_disk::{Disk, walked};

fn waits(d: &Device) -> Vec<(String, String)> {
    let all = d.s.status().refused.into_iter();
    all.map(|f| (f.path, f.reason)).collect()
}

/// A note kept back is put in the Trash or on the desktop, a pass runs, and
/// it is put back: with what it said, or written in there, at its name or in
/// another folder.
#[test]
fn a_note_kept_back_that_left_the_folder_is_kept_back_again() {
    for (edited, to) in [
        (false, "Fora/Porao.md"),
        (true, "Fora/Porao.md"),
        (true, "Porao.md"),
        (false, "Adega.md"),
    ] {
        let (r, _owner, gm) = mesa();
        renamed(&gm, "Mesa/Segredos/Porao.md", "Fora/Porao.md");
        more(&gm, "Fora/Porao.md");
        pass(&gm);
        let kept = |path: &str| vec![(path.to_owned(), "kept_at_table".to_owned())];
        assert_eq!(waits(&gm), kept("Fora/Porao.md"));
        let bytes = read(&gm, "Fora/Porao.md").unwrap();
        deleted(&gm, "Fora/Porao.md");
        pass(&gm);
        pass(&gm);
        assert_eq!(waits(&gm), []);
        write(&gm, to, &bytes);
        if edited {
            more(&gm, to);
        }
        for _ in 0..2 {
            pass(&gm);
            assert_eq!(leaks(&r), [""; 0], "{edited} {to}");
        }
        assert_eq!(waits(&gm), kept(to), "{edited} {to}");
        // At its table it is hidden, for the game master to show.
        renamed(&gm, to, "Mesa/Adega.md");
        for _ in 0..2 {
            pass(&gm);
            assert_eq!(leaks(&r), [""; 0], "{edited} {to}");
        }
        assert_eq!(waits(&gm), []);
    }
}

/// The table in a folder only its game master reads: the players are of the
/// table alone, and read the whole folder here for the test to look.
fn alone() -> (Running, Browser, Device, String) {
    let (r, owner) = served(&[
        (
            "Mesa/Segredos/Porao.md",
            "# Porao\n\num alcapao, o vampiro\n",
        ),
        ("Mesa/a.md", "a\n"),
        ("fora.md", "f\n"),
    ]);
    let sets = [("Mesa", "see"), ("Mesa/Segredos", "none")];
    tabled(&owner, "Mesa", true, &sets);
    let gm = in_step(&r);
    let server = r.server.upgrade().unwrap();
    let all = server.db.members(&r.folder).unwrap().into_iter();
    let bia = all.map(|(a, _)| a.id).find(|id| {
        let role = server.db.role(&r.folder, id).unwrap();
        role == Some(Role::Reader)
    });
    let bia = bia.unwrap();
    server.db.revoke(&r.folder, &bia).unwrap();
    (r, owner, gm, bia)
}

/// What a player is told of the table.
fn at_the_table(r: &Running, bia: &str) -> Vec<String> {
    let server = r.server.upgrade().unwrap();
    server.db.grant(&r.folder, bia, Role::Reader).unwrap();
    let (all, with) = told(r);
    server.db.revoke(&r.folder, bia).unwrap();
    assert!(all.iter().any(|p| p == "Mesa/a.md"), "{all:?}");
    let mut with = with;
    with.retain(|p| p.starts_with("Mesa/"));
    with
}

/// Taken out where nobody reads it, written in or not, and put back open:
/// under its name, written in, or as another file.
#[test]
fn a_note_taken_out_where_nobody_reads_it_comes_back_hidden() {
    for edited in [false, true] {
        for back in ["moved", "written in", "copied", "by a window"] {
            let (r, owner, gm, bia) = alone();
            renamed(&gm, "Mesa/Segredos/Porao.md", "Planos/Porao.md");
            if edited {
                more(&gm, "Planos/Porao.md");
            }
            pass(&gm);
            assert_eq!(waits(&gm), [], "it goes: nobody reads it there");
            let to = "Mesa/Adega.md";
            match back {
                "copied" => {
                    let bytes = read(&gm, "Planos/Porao.md").unwrap();
                    write(&gm, to, &bytes);
                }
                "by a window" => {
                    let args = json!({ "from": "Planos/Porao.md", "to": "Mesa/Adega" });
                    owner.call("rename_entry", args).unwrap();
                }
                _ => renamed(&gm, "Planos/Porao.md", to),
            }
            if back == "written in" {
                more(&gm, to);
            }
            for _ in 0..2 {
                pass(&gm);
                assert_eq!(at_the_table(&r, &bia), [""; 0], "{edited} {back}");
            }
            assert_eq!(waits(&gm), []);
            // Shown by the game master, it is seen.
            give(&owner, to, "see", &[]);
            assert_eq!(at_the_table(&r, &bia), [to], "{edited} {back}");
        }
    }
}

/// The words of a hidden note, which another file or other words took the
/// place of on a pass before, come back as a new file: from the desktop they
/// were put on once the note had an open one's name, or from a backup (found
/// by the shuffled orders, 2026-12-25, order 3031).
#[test]
fn the_words_a_hidden_note_had_once_come_back_hidden() {
    for swapped in [true, false] {
        for to in ["Mesa/a.md", "Mesa/Adega.md", "fora2.md"] {
            let (r, owner, gm) = mesa();
            let porao = "Mesa/Segredos/Porao.md";
            let secret = read(&gm, porao).unwrap();
            if swapped {
                renamed(&gm, porao, "Mesa/c.md");
                renamed(&gm, "Mesa/a.md", porao);
                renamed(&gm, "Mesa/c.md", "Mesa/a.md");
            } else {
                write(&gm, porao, b"# Porao\n\nso um alcapao, vazio\n");
            }
            deleted(&gm, "Mesa/a.md");
            pass(&gm);
            pass(&gm);
            write(&gm, to, &secret);
            for _ in 0..2 {
                pass(&gm);
                assert_eq!(leaks(&r), [""; 0], "{swapped} {to}");
            }
            // Where nothing hides it, it waits.
            if to == "fora2.md" {
                assert_eq!(waits(&gm), [(to.to_owned(), "kept_at_table".to_owned())]);
                continue;
            }
            assert_eq!(waits(&gm), []);
            give(&owner, to, "see", &[]);
            assert_eq!(leaks(&r), [to], "{swapped} {to}");
        }
    }
}

/// With a note there that everybody reads, of those very words, they are no
/// secret.
#[test]
fn the_words_of_a_note_everybody_reads_are_as_open_as_where_they_go() {
    let (r, owner, gm) = mesa();
    let porao = "Mesa/Segredos/Porao.md";
    let secret = read(&gm, porao).unwrap();
    write(&gm, "Mesa/Placa.md", &secret);
    pass(&gm);
    give(&owner, "Mesa/Placa.md", "see", &[]);
    write(&gm, porao, b"# Porao\n\nso um alcapao, vazio\n");
    pass(&gm);
    pass(&gm);
    write(&gm, "Mesa/Adega.md", &secret);
    pass(&gm);
    assert_eq!(leaks(&r), ["Mesa/Adega.md", "Mesa/Placa.md"]);
}

/// A note of its own, made where nobody reads, follows the folder it is put
/// in at the table.
#[test]
fn a_note_made_outside_the_table_is_as_open_as_where_it_goes() {
    let (r, _owner, gm, bia) = alone();
    write(
        &gm,
        "Planos/novo.md",
        b"# Novo\n\num vampiro que todos conhecem\n",
    );
    pass(&gm);
    renamed(&gm, "Planos/novo.md", "Mesa/novo.md");
    pass(&gm);
    assert_eq!(at_the_table(&r, &bia), ["Mesa/novo.md"]);
}

/// An app from before the rule names no file touched beside a new one, and
/// cannot: at a table that hides something, what it makes is for the game
/// master to show. What it edits stays as it is.
#[test]
fn a_new_note_of_an_app_that_says_nothing_is_hidden() {
    for hides in [true, false] {
        let (r, owner, _gm) = mesa();
        if !hides {
            give(&owner, "Mesa/Segredos", "see", &[]);
        }
        let put = |path: &str, text: &str, base: Option<&str>, like: bool| {
            use base64::Engine as _;
            let mut args = json!({
                "path": path,
                "offset": 0,
                "size": text.len(),
                "hash": verso_core::history::sha256(text.as_bytes()),
                "base": base.map(|b| verso_core::history::sha256(b.as_bytes())),
                "data": base64::engine::general_purpose::STANDARD.encode(text),
            });
            if like {
                args["like"] = json!([]);
            }
            owner.call("sync_put", args).unwrap();
        };
        put("Mesa/velho.md", "o vampiro, sem dizer\n", None, false);
        put("Mesa/novo.md", "o vampiro, e nada mudou\n", None, true);
        put(
            "Mesa/a.md",
            "a, o vampiro que todos veem\n",
            Some("a\n"),
            false,
        );
        put("fora2.md", "fora, um vampiro\n", None, false);
        let mut with = leaks(&r);
        with.retain(|p| !p.starts_with("Mesa/Segredos/"));
        let mut all = vec!["Mesa/a.md", "Mesa/novo.md", "Mesa/velho.md", "fora2.md"];
        all.retain(|p| !hides || *p != "Mesa/velho.md");
        assert_eq!(with, all, "{hides}");
    }
}

/// A secret written in a hidden folder that was taken out of its table waits;
/// the note it was beside goes back to the table, and it still waits (found
/// by the shuffled orders, 2026-12-25, order 1076).
#[test]
fn what_waits_beside_a_hidden_note_waits_once_that_one_went_back() {
    let (r, _owner, gm) = mesa();
    renamed(&gm, "Mesa/Segredos", "Planos/Guardado");
    write(
        &gm,
        "Planos/Guardado/Cripta.md",
        b"# Cripta\n\no vampiro dorme\n",
    );
    pass(&gm);
    assert_eq!(leaks(&r), [""; 0]);
    renamed(&gm, "Planos/Guardado/Porao.md", "Mesa/Adega.md");
    for _ in 0..3 {
        pass(&gm);
        assert_eq!(leaks(&r), [""; 0]);
    }
    let kept = (
        "Planos/Guardado/Cripta.md".to_owned(),
        "kept_at_table".to_owned(),
    );
    assert_eq!(waits(&gm), [kept]);
}

/// By hand, on the server's disk: a hidden note goes on one step, and on the
/// next another hidden one takes its name, while its own bytes take the
/// other's (found by the shuffled orders, 2026-12-25, order 1036).
#[test]
fn a_hidden_note_that_takes_by_hand_the_name_of_one_that_went_is_hidden() {
    for by_window in [false, true] {
        let secret = "# N2\n\nele e o vampiro\n";
        let (r, owner) = served(&[
            ("Notas/a.md", "a\n"),
            ("Notas/N2.md", "# N0\n\numa nota\n"),
            ("Da Bia/N0.md", secret),
            ("Segredos/x.md", "x\n"),
        ]);
        let sets = [
            ("", "see"),
            ("Notas/N2.md", "none"),
            ("Da Bia/N0.md", "none"),
            ("Segredos", "none"),
        ];
        tabled(&owner, "", true, &sets);
        walked(&r, &owner);
        assert_eq!(leaks(&r), [""; 0]);
        let mut dir = "Notas";
        if by_window {
            window(&owner, "Notas", "QR10");
            dir = "QR10";
        }
        let mut d = Disk::of(r._dirs.1.path().join("Campanha"), &[]);
        let one = format!("{dir}/N2.md");
        d.delete(&one, false);
        // On the step it goes a note comes there that may be one of a hidden
        // folder: that one's new name, maybe, and what was in it already is
        // given what it had.
        d.delete("Segredos/x.md", false);
        d.write(&format!("{dir}/M9.md"), b"# M9\n\numa nota nova\n");
        walked(&r, &owner);
        d.write("Notas/R12.md", b"# N0\n\numa nota\n");
        d.rename("Da Bia/N0.md", &one);
        d.rename("Notas/R12.md", "Da Bia/N0.md");
        for _ in 0..2 {
            walked(&r, &owner);
            assert_eq!(leaks(&r), [""; 0], "{by_window}");
        }
    }
}
