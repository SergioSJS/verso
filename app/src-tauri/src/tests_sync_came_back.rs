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

/// Of the very words of a note that everybody reads, it is a new note as any
/// other: for the game master to show.
#[test]
fn a_new_note_of_words_everybody_reads_waits_as_any_other() {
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
    assert_eq!(leaks(&r), ["Mesa/Placa.md"]);
    give(&owner, "Mesa/Adega.md", "see", &[]);
    assert_eq!(leaks(&r), ["Mesa/Adega.md", "Mesa/Placa.md"]);
}

/// A note made where nobody reads and put in a folder of the table is new to
/// the table: for the game master to show, on a computer. In a window, who
/// moves it sees where it goes, and it follows the folder.
#[test]
fn a_note_brought_to_the_table_from_outside_waits_for_the_game_master() {
    let (r, owner, gm, bia) = alone();
    write(
        &gm,
        "Planos/novo.md",
        b"# Novo\n\num vampiro que todos conhecem\n",
    );
    pass(&gm);
    write(&gm, "Planos/outro.md", b"# Outro\n\nmais um vampiro\n");
    pass(&gm);
    renamed(&gm, "Planos/novo.md", "Mesa/novo.md");
    pass(&gm);
    assert_eq!(at_the_table(&r, &bia), [""; 0]);
    give(&owner, "Mesa/novo.md", "see", &[]);
    let args = json!({ "from": "Planos/outro.md", "to": "Mesa/outro" });
    owner.call("rename_entry", args).unwrap();
    assert_eq!(at_the_table(&r, &bia), ["Mesa/novo.md", "Mesa/outro.md"]);
}

/// An app from before the rule names no file touched beside a new one, and
/// cannot: at a table that hides something, what it makes is for the game
/// master to show, as it is of an app that says there was none. What it edits
/// stays as it is.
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
        let new = ["Mesa/novo.md", "Mesa/velho.md"];
        all.retain(|p| !hides || !new.contains(p));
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

/// Nobody has seen what is in a table closed to its players: taken out where
/// nobody reads it, it is hidden there still, for the day that folder is in
/// the open table (found by the shuffled orders, 2026-12-25, order 4903).
#[test]
fn a_note_of_a_closed_table_taken_out_where_nobody_reads_is_not_shown_later() {
    for way in ["a device", "a window"] {
        for back in ["its folder", "alone", "alone, by a window"] {
            let (r, owner, gm, bia) = alone();
            write(&gm, "Cofre/Barao.md", b"# Barao\n\no vampiro do cofre\n");
            write(&gm, "Cofre/b.md", b"b\n");
            pass(&gm);
            owner.call("reindex", json!({})).unwrap();
            tabled(&owner, "Cofre", false, &[("Cofre", "see")]);
            if way == "a window" {
                let args = json!({ "from": "Cofre/Barao.md", "to": "Fora/N5" });
                owner.call("rename_entry", args).unwrap();
            } else {
                renamed(&gm, "Cofre/Barao.md", "Fora/N5.md");
            }
            pass(&gm);
            assert_eq!(waits(&gm), [], "nobody reads it there");
            match back {
                "its folder" => renamed(&gm, "Fora", "Mesa/Nova"),
                "alone" => renamed(&gm, "Fora/N5.md", "Mesa/Nova/N5.md"),
                _ => {
                    let args = json!({ "from": "Fora/N5.md", "to": "Mesa/Nova/N5" });
                    owner.call("rename_entry", args).unwrap();
                }
            }
            for _ in 0..2 {
                pass(&gm);
                assert_eq!(at_the_table(&r, &bia), [""; 0], "{way} {back}");
            }
            assert!(read(&gm, "Mesa/Nova/N5.md").is_some(), "{way} {back}");
            owner.call("reindex", json!({})).unwrap();
            give(&owner, "Mesa/Nova/N5.md", "see", &[]);
            assert_eq!(at_the_table(&r, &bia), ["Mesa/Nova/N5.md"], "{way} {back}");
        }
    }
}

/// The folder of a closed table renamed on the computer: the table goes with
/// it, and opened there it shows what it would have.
#[test]
fn a_closed_table_whose_folder_was_renamed_shows_what_it_would_once_open() {
    let (r, owner, gm, bia) = alone();
    write(&gm, "Cofre/Barao.md", b"# Barao\n\no vampiro do cofre\n");
    write(
        &gm,
        "Cofre/Conde.md",
        b"# Conde\n\num vampiro de quem todos falam\n",
    );
    write(
        &gm,
        "Cofre/Cap/Duque.md",
        b"# Duque\n\noutro vampiro falado\n",
    );
    pass(&gm);
    owner.call("reindex", json!({})).unwrap();
    let sets = [("Cofre", "see"), ("Cofre/Barao.md", "none")];
    tabled(&owner, "Cofre", false, &sets);
    // One that went out of it before is not the table's any more.
    renamed(&gm, "Cofre/Cap/Duque.md", "Fora/Duque.md");
    pass(&gm);
    renamed(&gm, "Cofre", "Arca");
    pass(&gm);
    pass(&gm);
    let open = json!({ "root": "Arca", "open": true });
    owner.call("campaign_settings", open).unwrap();
    let server = r.server.upgrade().unwrap();
    server.db.grant(&r.folder, &bia, Role::Reader).unwrap();
    let (_, with) = told(&r);
    let of_it = with.iter().filter(|p| p.starts_with("Arca/"));
    assert_eq!(of_it.collect::<Vec<_>>(), ["Arca/Conde.md"]);
}

/// A hidden folder taken out of the table by a window, whose access waits on
/// the folder: a note of it put back alone takes it along (orders 3237, 4844
/// and 4861).
#[test]
fn a_note_of_a_hidden_folder_taken_out_comes_back_alone_hidden() {
    for back in ["a device", "a window", "a folder of it", "by hand"] {
        let (r, owner, gm, bia) = alone();
        write(
            &gm,
            "Mesa/Segredos/Cripta/Tumba.md",
            b"# Tumba\n\num vampiro dorme\n",
        );
        pass(&gm);
        let args = json!({ "from": "Mesa/Segredos", "to": "QR9" });
        owner.call("rename_entry", args).unwrap();
        pass(&gm);
        assert_eq!(at_the_table(&r, &bia), [""; 0]);
        let to = match back {
            "a device" => {
                renamed(&gm, "QR9/Porao.md", "Mesa/Nova/Adega.md");
                "Mesa/Nova/Adega.md"
            }
            "a window" => {
                let args = json!({ "from": "QR9/Porao.md", "to": "Mesa/Adega" });
                owner.call("rename_entry", args).unwrap();
                "Mesa/Adega.md"
            }
            "a folder of it" => {
                renamed(&gm, "QR9/Cripta", "Mesa/Nova");
                "Mesa/Nova/Tumba.md"
            }
            _ => {
                let campaign = r._dirs.1.path().join("Campanha");
                let mut d = Disk::of(campaign, &[]);
                d.rename("QR9/Porao.md", "Mesa/Nova/Adega.md");
                walked(&r, &owner);
                "Mesa/Nova/Adega.md"
            }
        };
        for _ in 0..2 {
            pass(&gm);
            assert_eq!(at_the_table(&r, &bia), [""; 0], "{back}");
        }
        assert!(read(&gm, to).is_some(), "{back}");
        give(&owner, to, "see", &[]);
        assert_eq!(at_the_table(&r, &bia), [to], "{back}");
    }
}

/// The same folder renamed on the computer into the table: what is written in
/// it from then on is hidden too (order 3326).
#[test]
fn a_hidden_folder_taken_out_hides_what_is_put_in_it_once_back() {
    let (r, owner, gm, bia) = alone();
    let args = json!({ "from": "Mesa/Segredos", "to": "QR9" });
    owner.call("rename_entry", args).unwrap();
    pass(&gm);
    renamed(&gm, "QR9", "Mesa/Nova");
    pass(&gm);
    write(&gm, "Mesa/Nova/Tumba.md", b"# Tumba\n\num vampiro dorme\n");
    pass(&gm);
    assert_eq!(at_the_table(&r, &bia), [""; 0]);
    let args = json!({ "name": "Mesa/Nova/Torre", "text": "# Torre\n\noutro vampiro\n" });
    owner.call("create_note", args).unwrap();
    assert_eq!(at_the_table(&r, &bia), [""; 0]);
}

/// A note the game master hid by itself, in a folder that hides it too, put
/// in the bin: its words are told by their bytes, with another note of them
/// there that only its folder hides (order 3320).
#[test]
fn a_note_hidden_by_itself_in_a_hidden_folder_is_known_out_of_the_bin() {
    for own in [true, false] {
        let (r, owner, gm) = mesa();
        let porao = "Mesa/Segredos/Porao.md";
        let secret = read(&gm, porao).unwrap();
        write(&gm, "Mesa/Segredos/Modelo.md", &secret);
        pass(&gm);
        if own {
            give(&owner, porao, "none", &[]);
        }
        deleted(&gm, porao);
        pass(&gm);
        pass(&gm);
        write(&gm, "fora2.md", &secret);
        pass(&gm);
        pass(&gm);
        // A template in a hidden folder makes new notes ("What stays").
        let there = if own { vec![] } else { vec!["fora2.md"] };
        assert_eq!(leaks(&r), there, "{own}");
    }
}

/// A hidden note in the bin, put back by hand at its old name and written in,
/// once the table's folder has another: the bin knows it by that name, out of
/// every table too (order 3427).
#[test]
fn a_hidden_note_put_back_where_its_table_was_waits() {
    let (r, owner, gm) = mesa();
    let porao = "Mesa/Segredos/Porao.md";
    let secret = read(&gm, porao).unwrap();
    deleted(&gm, porao);
    pass(&gm);
    renamed(&gm, "Mesa", "Taverna");
    pass(&gm);
    // The computer has heard of the new name, and of what came after.
    let args = json!({ "name": "Taverna/Placa", "text": "uma placa\n" });
    owner.call("create_note", args).unwrap();
    pass(&gm);
    let words = "# Porao\n\num dragao dorme, disse o vampiro, e nada mais resta do que havia\n";
    assert_ne!(secret, words.as_bytes());
    write(&gm, porao, words.as_bytes());
    for _ in 0..2 {
        pass(&gm);
        assert_eq!(leaks(&r), [""; 0]);
    }
    assert_eq!(waits(&gm), [(porao.to_owned(), "kept_at_table".to_owned())]);
}

/// The folder of a closed table renamed by hand on the server, soon after
/// another file took the name of its only one: the table goes with it (order
/// 3456).
#[test]
fn a_closed_table_renamed_by_hand_is_known_by_what_it_has_now() {
    let secret = "# Lorde\n\no vampiro da torre\n";
    let (r, owner) = served(&[
        ("Mesa/a.md", "a\n"),
        ("Mesa/Segredos/Lorde.md", secret),
        ("Cofre/C1.md", "# C1\n\num anel e uma corda\n"),
    ]);
    tabled(
        &owner,
        "Mesa",
        true,
        &[("Mesa", "see"), ("Mesa/Segredos", "none")],
    );
    tabled(&owner, "Cofre", false, &[("Cofre", "see")]);
    let mut d = Disk::of(r._dirs.1.path().join("Campanha"), &[]);
    d.delete("Cofre/C1.md", false);
    walked(&r, &owner);
    d.rename("Mesa/Segredos/Lorde.md", "Cofre/C1.md");
    walked(&r, &owner);
    assert_eq!(leaks(&r), [""; 0]);
    d.rename("Cofre", "Arca");
    walked(&r, &owner);
    assert_eq!(leaks(&r), [""; 0]);
}

/// A hidden folder renamed by hand, another file having taken the place of
/// its only one: what is made in it from then on is hidden (order 6074),
/// whichever of the three the watcher's steps find apart from the others.
#[test]
fn a_hidden_folder_renamed_by_hand_with_another_file_in_it_is_hidden() {
    for cut in 0..4u8 {
        let (r, owner) = served(&[
            ("Mesa/a.md", "a\n"),
            ("Mesa/Conde.md", "# Conde\n\noutro vampiro\n"),
            ("Mesa/Segredos/Lorde.md", "# Lorde\n\no vampiro da torre\n"),
        ]);
        let sets = [
            ("Mesa", "see"),
            ("Mesa/Segredos", "none"),
            ("Mesa/Conde.md", "none"),
        ];
        tabled(&owner, "Mesa", true, &sets);
        let mut d = Disk::of(r._dirs.1.path().join("Campanha"), &[]);
        d.delete("Mesa/Segredos/Lorde.md", false);
        if cut & 1 != 0 {
            walked(&r, &owner);
        }
        d.rename("Mesa/Conde.md", "Mesa/Segredos/Lorde.md");
        if cut & 2 != 0 {
            walked(&r, &owner);
        }
        d.rename("Mesa/Segredos", "Mesa/Cripta");
        walked(&r, &owner);
        assert_eq!(leaks(&r), [""; 0], "{cut}");
        let args = json!({ "name": "Mesa/Cripta/Tumba", "text": "# Tumba\n\num vampiro dorme\n" });
        owner.call("create_note", args).unwrap();
        assert_eq!(leaks(&r), [""; 0], "{cut}");
    }
}
