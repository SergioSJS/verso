// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What leaves a table that has a folder of its own, where others read the
//! folder it is in (ADR 0113 K.2; the seventh review, 2026-12-25): the files
//! of the table one by one to its new name, a copy put beside it, a file of a
//! table closed to its players, a picture; and what is no way out, and was
//! taken for one: a name used again, a folder that was no table, a picture
//! the players see.

use serde_json::json;
use verso_server::db::Role;

use super::tests_live_table::Browser;
use super::tests_sync::{Device, Running, changed, device, device_at, files, read, sync, write};
use super::tests_sync_came::{deleted, give, renamed};
use super::tests_sync_came_ways::{
    in_step, leaks, mesa, more, pass, served, table, tabled, told, window,
};
use super::tests_sync_hidden_disk::{Disk, walked};

const CELLAR: &str = "# Porao\n\num alcapao, o vampiro\n";

fn roots(owner: &Browser) -> Vec<String> {
    let all = owner.call("campaign_status", json!({})).unwrap();
    let all = all["tables"].as_array().unwrap().iter();
    let mut all: Vec<String> = all
        .filter_map(|t| Some(t["root"].as_str()?.to_owned()))
        .collect();
    all.sort();
    all
}

fn refused(d: &Device) -> Vec<(String, String)> {
    let all = d.s.status().refused.into_iter();
    all.map(|f| (f.path, f.reason)).collect()
}

fn has(all: &[String], path: &str) -> bool {
    all.iter().any(|p| p == path)
}

fn disk(r: &Running) -> Disk {
    Disk::of(r._dirs.1.path().join("Campanha"), &[])
}

fn later(r: &Running) {
    let server = r.server.upgrade().unwrap();
    server.db.an_hour_later_for_tests(&r.folder).unwrap();
}

/// A computer that sends a folder's files one by one, as the last of each
/// takes a table along.
fn one_by_one(gm: &Device, owner: &Browser, (from, to): (&str, &str)) {
    let within = format!("{from}/");
    // The list as the disk has it now: what a pass wrote enters it by the
    // watcher's word, which on a slow machine comes after this is asked.
    changed(gm, &[]);
    let all = files(gm);
    let all: Vec<&String> = all.iter().filter(|p| p.starts_with(&within)).collect();
    assert!(!all.is_empty(), "no file of {from} here to send");
    for path in all {
        let base = verso_core::history::sha256(&read(gm, path).unwrap());
        let new = format!("{to}/{}", &path[within.len()..]);
        let args = json!({ "from": path, "to": new, "base": base });
        owner.call("sync_rename", args).unwrap();
    }
}

/// Finding 1: what each file had goes with the table that follows them.
#[test]
fn a_table_that_follows_its_files_one_by_one_keeps_what_each_had() {
    let (r, owner) = served(&[
        ("Mesa/Trato.md", CELLAR),
        ("Mesa/a.md", "a\n"),
        ("Mesa/z.md", "z\n"),
        ("fora.md", "f\n"),
    ]);
    tabled(&owner, "Mesa", true, &[("Mesa", "see")]);
    let server = r.server.upgrade().unwrap();
    let password = Some("mais uma senha");
    let caio = server
        .db
        .create_account("caio@casa.lan", "Caio", "pt", password, false)
        .unwrap();
    let share = server.db.make_share(&r.folder, "Mesa").unwrap();
    server
        .db
        .grant_share(&share.id, &caio.id, Role::Reader)
        .unwrap();
    let session = server
        .db
        .create_session(&caio.id, "device", "Verso", "127.0.0.1");
    let (token, _) = session.unwrap();
    give(&owner, "Mesa/Trato.md", "see", &[(&caio.id, "none")]);
    let gm = device(&r, &r.owner, &[]);
    sync(&gm);
    let his = || {
        let two = device_at(&r.url, &share.id, &token, &[]);
        sync(&two);
        changed(&two, &[]);
        files(&two)
    };
    assert_eq!(his(), ["a.md", "z.md"]);
    one_by_one(&gm, &owner, ("Mesa", "Nova"));
    assert_eq!(roots(&owner), ["Nova"]);
    assert_eq!(his(), ["a.md", "z.md"]);
}

#[test]
fn a_table_that_hides_all_but_two_notes_shows_them_where_it_goes() {
    let (r, owner) = served(&[
        ("Mesa/a.md", "a\n"),
        ("Mesa/b.md", "b\n"),
        ("fora.md", "f\n"),
    ]);
    let sets = [("Mesa/a.md", "see"), ("Mesa/b.md", "see")];
    tabled(&owner, "Mesa", true, &sets);
    let gm = in_step(&r);
    one_by_one(&gm, &owner, ("Mesa", "Nova"));
    assert_eq!(roots(&owner), ["Nova"]);
    assert_eq!(told(&r).0, ["Nova/a.md", "Nova/b.md", "fora.md"]);
}

/// Hidden by its folder, moved elsewhere in the new one while the table was
/// not there yet: it comes hidden.
#[test]
fn a_note_moved_within_a_table_that_follows_its_files_stays_hidden() {
    let (r, owner) = served(&[("Mesa/Segredos/Porao.md", CELLAR), ("Mesa/z.md", "z\n")]);
    let server = r.server.upgrade().unwrap();
    let ana = server.db.members(&r.folder).unwrap();
    for (account, role) in ana {
        if role != Role::Owner {
            server.db.revoke(&r.folder, &account.id).unwrap();
        }
    }
    let sets = [("Mesa", "see"), ("Mesa/Segredos", "none")];
    tabled(&owner, "Mesa", true, &sets);
    let gm = device(&r, &r.owner, &[]);
    sync(&gm);
    for (from, to) in [
        ("Mesa/Segredos/Porao.md", "Nova/Casa/Porao.md"),
        ("Mesa/z.md", "Nova/z.md"),
    ] {
        let base = verso_core::history::sha256(&read(&gm, from).unwrap());
        let args = json!({ "from": from, "to": to, "base": base });
        owner.call("sync_rename", args).unwrap();
    }
    assert_eq!(roots(&owner), ["Nova"]);
    let set = owner.call("access_get", json!({ "paths": ["Nova/Casa/Porao.md"] }));
    let set = set.unwrap();
    assert_eq!(set[0]["set"]["whole"], "none", "{set}");
}

/// Finding 2: the last file of a table put away in a folder of others does not
/// make that one the table, nor the shared folder.
#[test]
fn the_last_note_of_a_table_put_in_a_common_folder_does_not_take_it_there() {
    let all = [
        ("Mesa/a.md", "a\n"),
        ("Arquivo/z1.md", "z1\n"),
        ("Arquivo/z2.md", "z2\n"),
    ];
    for old in [false, true] {
        let (r, owner) = served(&all);
        tabled(&owner, "Mesa", true, &[("Mesa", "see")]);
        let server = r.server.upgrade().unwrap();
        let share = server.db.make_share(&r.folder, "Mesa").unwrap();
        let gm = in_step(&r);
        if old {
            later(&r);
        }
        renamed(&gm, "Mesa/a.md", "Arquivo/a.md");
        pass(&gm);
        assert!(!has(&roots(&owner), "Arquivo"), "{old}");
        let shares = server.db.shares_of(&r.folder).unwrap();
        assert!(shares.iter().all(|s| s.id != share.id || s.path == "Mesa"));
        write(&gm, "Arquivo/z3.md", b"z3\n");
        pass(&gm);
        assert!(has(&told(&r).0, "Arquivo/z3.md"), "{old}");
    }
}

/// Finding 3: outside the table a copy of what it hides would be read.
#[test]
fn a_copy_of_a_table_put_beside_it_keeps_its_secrets_here() {
    let copy = |gm: &Device, from: &str, to: &str| {
        let bytes = read(gm, from).unwrap();
        write(gm, to, &bytes);
    };
    let secret = "Mesa/Segredos/Porao.md";
    for to in [
        "Mesa c\u{f3}pia/Segredos/Porao.md",
        "Mesa/../Porao.md",
        "Guardados/Porao.md",
        "Mesa copy/Segredos/Porao 2.md",
    ] {
        let to = to.replace("Mesa/../", "");
        let (r, _owner, gm) = mesa();
        copy(&gm, "Mesa/a.md", "Mesa c\u{f3}pia/a.md");
        copy(&gm, secret, &to);
        if to.ends_with(" 2.md") {
            // Of another name, in a folder's copy: by the folder it is of.
            copy(&gm, secret, "Mesa copy/Segredos/Porao.md");
            deleted(&gm, &to);
        }
        pass(&gm);
        assert_eq!(leaks(&r), [""; 0], "{to}");
        assert!(has(&told(&r).0, "Mesa c\u{f3}pia/a.md"), "{to}");
        let kept = refused(&gm);
        assert!(
            kept.iter().all(|(_, why)| why == "kept_at_table"),
            "{kept:?}"
        );
        assert_eq!(kept.len(), 1, "{to}: {kept:?}");
    }
}

/// Finding 4: once the bin has let go of it nobody can say who it was kept
/// from.
#[test]
fn a_file_kept_at_its_table_does_not_go_out_when_the_bin_is_emptied() {
    let (r, owner, gm) = mesa();
    renamed(&gm, "Mesa/Segredos/Porao.md", "Porao.md");
    more(&gm, "Porao.md");
    pass(&gm);
    owner.call("trash_empty", json!({})).unwrap();
    pass(&gm);
    pass(&gm);
    assert_eq!(leaks(&r), [""; 0]);
    let kept = ("Porao.md".to_owned(), "kept_at_table".to_owned());
    assert_eq!(refused(&gm), [kept]);
    // Brought back, it goes, hidden.
    renamed(&gm, "Porao.md", "Mesa/Segredos/Porao.md");
    pass(&gm);
    assert_eq!(refused(&gm), []);
    assert_eq!(leaks(&r), [""; 0]);
}

/// Finding 5: by hand, a hidden note's name in another case or form, written
/// in on the same step.
#[test]
fn a_hidden_note_spelled_another_way_by_hand_and_written_in_stays_hidden() {
    for (from, to) in [
        ("Notas/Barao.md", "Notas/barao.md"),
        ("Notas/Bar\u{e3}o.md", "Notas/Bara\u{303}o.md"),
    ] {
        for also in [false, true] {
            let sets = [("", "see"), (from, "none")];
            let (r, owner, _gm) = table(&[("Notas/a.md", "a\n"), (from, CELLAR)], &sets);
            let mut d = disk(&r);
            d.delete(from, false);
            d.write(to, format!("{CELLAR}mais uma linha\n").as_bytes());
            if also {
                d.write("Notas/a.md", b"a, mais\n");
            }
            walked(&r, &owner);
            assert_eq!(leaks(&r), [""; 0], "{to:?} {also}");
            walked(&r, &owner);
            assert_eq!(leaks(&r), [""; 0], "{to:?} {also}");
            let set = owner.call("access_get", json!({ "paths": [to] })).unwrap();
            assert_eq!(set[0]["set"]["whole"], "none", "{set}");
        }
    }
}

const TWO: [(&str, &str); 5] = [
    ("Mesa A/a.md", "a\n"),
    ("Mesa B/Barao.md", CELLAR),
    ("Mesa B/Cap/c.md", CELLAR),
    ("Mesa B/b.md", "b\n"),
    ("fora.md", "f\n"),
];

fn two() -> (Running, Browser) {
    let (r, owner) = served(&TWO);
    tabled(&owner, "Mesa A", true, &[("Mesa A", "see")]);
    let shown = [("Mesa B", "see"), ("Mesa B/b.md", "see")];
    tabled(&owner, "Mesa B", false, &shown);
    (r, owner)
}

/// Finding 6: nobody has seen what is in a table closed to its players.
#[test]
fn what_is_put_by_hand_out_of_a_closed_table_into_an_open_one_is_hidden() {
    type Step = fn(&mut Disk);
    let ways: [(&str, Step); 5] = [
        ("moved", |d| d.rename("Mesa B/Barao.md", "Mesa A/Barao.md")),
        ("a folder", |d| d.rename("Mesa B/Cap", "Mesa A/Cap")),
        ("the table", |d| d.rename("Mesa B", "Mesa A/Mesa B")),
        ("written in", |d| {
            d.delete("Mesa B/Barao.md", false);
            d.write("Mesa A/Conde.md", format!("{CELLAR}mais\n").as_bytes());
        }),
        ("copied", |d| {
            d.write("Mesa A/Conde.md", CELLAR.as_bytes());
        }),
    ];
    for (how, step) in ways {
        let (r, owner) = two();
        let gm = in_step(&r);
        step(&mut disk(&r));
        walked(&r, &owner);
        assert_eq!(leaks(&r), [""; 0], "{how}");
        pass(&gm);
        assert_eq!(leaks(&r), [""; 0], "{how}");
        // The table opened, what stayed in it is seen as it was given.
        if how != "the table" {
            let open = json!({ "root": "Mesa B", "open": true });
            owner.call("campaign_settings", open).unwrap();
            let (all, _) = told(&r);
            assert!(has(&all, "Mesa B/b.md"), "{how} {all:?}");
        }
    }
}

/// And on the computer, a pass at a time or both at once, out of the bin too.
#[test]
fn what_a_computer_takes_out_of_a_closed_table_is_hidden() {
    for to in ["Mesa A/Conde.md", "Conde.md"] {
        for passes in [1, 2] {
            let (r, _owner) = two();
            let gm = in_step(&r);
            deleted(&gm, "Mesa B/Barao.md");
            if passes == 2 {
                pass(&gm);
            }
            let name = to.replace("Conde", if passes == 2 { "Barao" } else { "Conde" });
            write(&gm, &name, CELLAR.as_bytes());
            pass(&gm);
            assert_eq!(leaks(&r), [""; 0], "{to} {passes}");
        }
    }
}

/// Finding 7: what says nothing that can be compared.
#[test]
fn a_hidden_picture_or_a_large_board_taken_out_of_its_table_changed_is_kept() {
    let big = "x".repeat(3 * 1024 * 1024);
    let board = |t: &str| {
        let node = json!({ "id": "a", "type": "text", "text": format!("{t} {big}"),
            "x": 0, "y": 0, "width": 9, "height": 9 });
        json!({ "nodes": [node], "edges": [] })
            .to_string()
            .into_bytes()
    };
    let (one, two) = (board("o vampiro"), board("o vampiro velho"));
    // No text: a picture's bytes, with the word for the test to find.
    let png = |n: u8| [&b"\x89PNG vampiro "[..], &[n]].concat();
    let sets = [("Mesa", "see"), ("Mesa/Segredos", "none")];
    // One name goes before the hidden one's on a pass, the other after it.
    for dir in ["Arquivo", "Planos"] {
        for (from, was, to, now) in [
            ("cripta.png", png(1), "torre.png", png(2)),
            ("Cripta.canvas", one.clone(), "Torre.canvas", two.clone()),
        ] {
            let (r, owner) = served(&[("Mesa/a.md", "a\n"), ("Mesa/Segredos/x.md", "x\n")]);
            tabled(&owner, "Mesa", true, &sets);
            let gm = in_step(&r);
            let from = format!("Mesa/Segredos/{from}");
            write(&gm, &from, &was);
            pass(&gm);
            deleted(&gm, &from);
            let to = format!("{dir}/{to}");
            write(&gm, &to, &now);
            pass(&gm);
            assert_eq!(leaks(&r), [""; 0], "{to}");
            let kept = (to.clone(), "kept_at_table".to_owned());
            assert_eq!(refused(&gm), [kept]);
        }
    }
}

/// One changed where it is hides no new one: a note is seen to be itself; a
/// picture may be another put at the name, and hides a new picture alone.
#[test]
fn a_hidden_file_changed_where_it_is_keeps_back_no_new_one_for_long() {
    let sets = [("Mesa", "see"), ("Mesa/Segredos", "none")];
    for dir in ["Arquivo", "Planos"] {
        for (hidden, first, then, new, waits) in [
            ("Porao.md", CELLAR, "\nmais um alcapao\n", "gato.md", false),
            ("Porao.md", CELLAR, "\nmais um alcapao\n", "gato.png", false),
            ("p.png", "\u{ff} vampiro", " 2", "gato.md", dir == "Arquivo"),
            ("p.png", "\u{ff} vampiro", " 2", "gato.png", true),
        ] {
            let bytes = |t: &str| match t.strip_prefix('\u{ff}') {
                Some(rest) => [b"\xff\xff", rest.as_bytes()].concat(),
                None => t.as_bytes().to_vec(),
            };
            let hidden = format!("Mesa/Segredos/{hidden}");
            let (r, owner) = served(&[
                ("Mesa/a.md", "a\n"),
                ("Mesa/Segredos/x.md", "x\n"),
                ("Planos/p.md", "p\n"),
            ]);
            tabled(&owner, "Mesa", true, &sets);
            let gm = in_step(&r);
            write(&gm, &hidden, &bytes(first));
            pass(&gm);
            write(&gm, &hidden, &[bytes(first), bytes(then)].concat());
            let new = format!("{dir}/{new}");
            let cat = [bytes("\u{ff}"), b"ronrona sobre telhado quente\n".to_vec()].concat();
            write(
                &gm,
                &new,
                if new.ends_with(".md") {
                    b"ronrona sobre telhado quente\n"
                } else {
                    &cat
                },
            );
            pass(&gm);
            pass(&gm);
            assert_eq!(has(&told(&r).0, &new), !waits, "{hidden} {new}");
            assert_eq!(refused(&gm).len(), usize::from(waits), "{hidden} {new}");
            assert_eq!(leaks(&r), [""; 0], "{hidden} {new}");
        }
    }
}

/// A picture taken out, written over and its place given to another.
#[test]
fn a_hidden_picture_whose_place_another_took_is_kept() {
    let (r, owner) = served(&[("Mesa/a.md", "a\n"), ("Planos/p.md", "p\n")]);
    let sets = [("Mesa", "see"), ("Mesa/Segredos", "none")];
    tabled(&owner, "Mesa", true, &sets);
    let gm = in_step(&r);
    write(&gm, "Mesa/Segredos/p.png", b"\xff vampiro");
    pass(&gm);
    renamed(&gm, "Mesa/Segredos/p.png", "Planos/m.png");
    write(&gm, "Planos/m.png", b"\xff vampiro velho");
    write(&gm, "Mesa/Segredos/p.png", b"\xff um gato");
    for _ in 0..3 {
        pass(&gm);
        assert_eq!(leaks(&r), [""; 0]);
    }
    let kept = ("Planos/m.png".to_owned(), "kept_at_table".to_owned());
    assert_eq!(refused(&gm), [kept]);
}

/// What one computer keeps back does not go out by another given a copy of
/// its folder, which knows nothing of it.
#[test]
fn what_waits_on_one_computer_does_not_go_out_by_its_copy() {
    let (r, owner) = served(&[
        ("Mesa/Segredos/Porao.md", CELLAR),
        ("Mesa/Segredos/x.md", "x\n"),
        ("Mesa/a.md", "a\n"),
        ("Planos/p.md", "p\n"),
    ]);
    let sets = [("Mesa", "see"), ("Mesa/Segredos", "none")];
    tabled(&owner, "Mesa", true, &sets);
    let gm = in_step(&r);
    renamed(&gm, "Mesa/Segredos/Porao.md", "Planos/Adega.md");
    more(&gm, "Planos/Adega.md");
    pass(&gm);
    let kept = [("Planos/Adega.md".to_owned(), "kept_at_table".to_owned())];
    assert_eq!(refused(&gm), kept);
    let all = files(&gm);
    let all: Vec<(String, String)> = (all.into_iter())
        .map(|p| {
            let text = String::from_utf8(read(&gm, &p).unwrap()).unwrap();
            (p, text)
        })
        .collect();
    let all: Vec<(&str, &str)> = all.iter().map(|(p, t)| (p.as_str(), t.as_str())).collect();
    let two = device(&r, &r.owner, &all);
    pass(&two);
    pass(&two);
    assert_eq!(leaks(&r), [""; 0]);
    assert_eq!(refused(&two), kept);
    // Put in the table, shown and taken out in a window, it goes.
    renamed(&two, "Planos/Adega.md", "Mesa/Adega.md");
    pass(&two);
    pass(&two);
    assert_eq!(refused(&two), []);
    assert_eq!(leaks(&r), [""; 0]);
    give(&owner, "Mesa/Adega.md", "see", &[]);
    let out = json!({ "from": "Mesa/Adega.md", "to": "Planos/Adega" });
    owner.call("rename_entry", out).unwrap();
    pass(&two);
    assert!(has(&told(&r).0, "Planos/Adega.md"));
}

/// One kept back is not another by another name: a copy put outside, a note
/// written in a hidden folder taken out before it ever crossed, one that
/// waited in the hidden folder itself.
#[test]
fn what_is_kept_back_is_under_any_name() {
    for (edited, over) in [(false, false), (true, false), (false, true)] {
        for case in ["a copy", "never crossed", "waited at the table"] {
            let (r, owner) = served(&[
                ("Mesa/Segredos/Porao.md", CELLAR),
                ("Mesa/Segredos/x.md", "x\n"),
                ("Mesa/a.md", "a\n"),
                ("Planos/p.md", "p\n"),
            ]);
            let sets = [("Mesa", "see"), ("Mesa/Segredos", "none")];
            tabled(&owner, "Mesa", true, &sets);
            let gm = in_step(&r);
            let was = match case {
                "a copy" => {
                    let bytes = read(&gm, "Mesa/Segredos/Porao.md").unwrap();
                    write(&gm, "Mesa cópia/Segredos/Porao.md", &bytes);
                    "Mesa cópia/Segredos/Porao.md"
                }
                "never crossed" => {
                    renamed(&gm, "Mesa/Segredos", "Guardado");
                    write(&gm, "Guardado/Cripta.md", b"# Cripta\n\no vampiro dorme\n");
                    "Guardado/Cripta.md"
                }
                _ => {
                    let server = r.server.upgrade().unwrap();
                    server.db.set_quota(&r.folder, Some(1)).unwrap();
                    write(
                        &gm,
                        "Mesa/Segredos/Cripta.md",
                        b"# Cripta\n\no vampiro dorme\n",
                    );
                    "Mesa/Segredos/Cripta.md"
                }
            };
            pass(&gm);
            let server = r.server.upgrade().unwrap();
            server.db.set_quota(&r.folder, None).unwrap();
            let refused_one = refused(&gm);
            assert!(
                refused_one.iter().any(|(p, _)| p == was),
                "{case} {refused_one:?}"
            );
            let to = if over {
                "Planos/p.md"
            } else {
                "Planos/Adega.md"
            };
            if over {
                deleted(&gm, to);
            }
            renamed(&gm, was, to);
            if edited {
                more(&gm, to);
            }
            for _ in 0..3 {
                pass(&gm);
                assert_eq!(leaks(&r), [""; 0], "{case} {edited} {over}");
            }
            let kept = (to.to_owned(), "kept_at_table".to_owned());
            assert!(refused(&gm).contains(&kept), "{case} {edited} {over}");
            renamed(&gm, to, "Mesa/Notas/Adega.md");
            pass(&gm);
            pass(&gm);
            assert_eq!(leaks(&r), [""; 0], "{case} {edited} {over} at the table");
        }
    }
}

/// Put over a note a window then renames: still what it was.
#[test]
fn a_hidden_note_put_over_one_a_window_renames_stays_hidden() {
    let (r, owner) = served(&[
        ("Mesa/Notas/Porao.md", CELLAR),
        ("Mesa/a.md", "a\n"),
        ("Planos/p.md", "p\n"),
    ]);
    let sets = [("Mesa", "see"), ("Mesa/Notas/Porao.md", "none")];
    tabled(&owner, "Mesa", true, &sets);
    let gm = in_step(&r);
    renamed(&gm, "Planos/p.md", "meio.md");
    renamed(&gm, "Mesa/Notas/Porao.md", "Planos/p.md");
    renamed(&gm, "meio.md", "Mesa/Notas/Porao.md");
    pass(&gm);
    let to = json!({ "from": "Planos/p.md", "to": "Planos/q" });
    owner.call("rename_entry", to).unwrap();
    for _ in 0..3 {
        pass(&gm);
        assert_eq!(leaks(&r), [""; 0]);
    }
}

/// Finding 8: a folder that never was a table is one again, for whoever makes
/// it.
#[test]
fn a_common_folder_that_went_into_a_table_can_be_made_again() {
    for how in ["window", "computer", "one file"] {
        let (r, owner) = served(&[("Mesa/a.md", "a\n"), ("Rascunhos/x.md", "x\n")]);
        tabled(&owner, "Mesa", true, &[("Mesa", "see")]);
        let gm = in_step(&r);
        match how {
            "window" => window(&owner, "Rascunhos", "Mesa/Rascunhos"),
            "computer" => renamed(&gm, "Rascunhos", "Mesa/Rascunhos"),
            _ => renamed(&gm, "Rascunhos/x.md", "Mesa/x.md"),
        }
        pass(&gm);
        write(&gm, "Rascunhos/novo.md", b"uma ideia\n");
        pass(&gm);
        assert_eq!(refused(&gm), [], "{how}");
        assert!(has(&told(&r).0, "Rascunhos/novo.md"), "{how}");
    }
}

/// Finding 9: whoever knows the table has another name may use the old one; a
/// secret written before knowing it stays here, whoever made the folder again.
#[test]
fn the_old_name_of_a_table_is_for_who_knows_it_is_not_there() {
    for how in ["window", "computer"] {
        let (r, owner, gm) = mesa();
        if how == "window" {
            window(&owner, "Mesa", "Mesa 2025");
        } else {
            renamed(&gm, "Mesa", "Mesa 2025");
        }
        pass(&gm);
        // A file of the very second the news came may be older than it.
        std::thread::sleep(std::time::Duration::from_millis(2_100));
        write(&gm, "Mesa/nova.md", b"outra campanha\n");
        pass(&gm);
        assert_eq!(refused(&gm), [], "{how}");
        assert!(has(&told(&r).0, "Mesa/nova.md"), "{how}");
    }
    for again in [false, true] {
        let (r, owner, gm) = mesa();
        window(&owner, "Mesa", "Mesa 2025");
        if again {
            let new = json!({ "name": "Mesa/leia", "text": "outra campanha\n" });
            owner.call("create_note", new).unwrap();
        }
        write(&gm, "Mesa/Segredos/Novo.md", b"o vampiro\n");
        for _ in 0..3 {
            pass(&gm);
            assert_eq!(leaks(&r), [""; 0], "{again}");
        }
        assert!(files(&gm).iter().any(|p| p.ends_with("Novo.md")));
        assert_eq!(refused(&gm).len(), 1, "{again}");
    }
}

/// Finding 10: the note a table's folder has the name of stays one note.
#[test]
fn the_note_of_a_table_renamed_and_written_in_is_not_two() {
    for new in ["Mesa.md", "Nova.md"] {
        for written in [false, true] {
            let (r, owner) = served(&[
                ("Mesa/Mesa.md", "# A mesa\n\ntexto\n"),
                ("Mesa/a.md", "a\n"),
                ("Mesa/b.md", "b\n"),
                ("fora.md", "f\n"),
            ]);
            tabled(&owner, "Mesa", true, &[("Mesa", "see")]);
            let gm = in_step(&r);
            if new == "Nova.md" {
                renamed(&gm, "Mesa", "Nova");
            } else {
                for f in ["Mesa.md", "a.md", "b.md"] {
                    let bytes = read(&gm, &format!("Mesa/{f}")).unwrap();
                    deleted(&gm, &format!("Mesa/{f}"));
                    write(&gm, &format!("Nova/{f}"), &bytes);
                }
            }
            let note = format!("Nova/{new}");
            if written {
                more(&gm, &note);
            }
            pass(&gm);
            pass(&gm);
            let (all, _) = told(&r);
            let notes: Vec<&String> = all
                .iter()
                .filter(|p| !p.ends_with("/a.md") && !p.ends_with("/b.md"))
                .collect();
            assert_eq!(notes.len(), 2, "{new} {written} {all:?}");
            assert_eq!(all, files(&gm), "{new} {written}");
            assert_eq!(roots(&owner), ["Nova"]);
            if written {
                let text = read(&gm, &note).unwrap();
                assert!(String::from_utf8(text).unwrap().contains("mais uma linha"));
            }
        }
    }
}

/// Finding 11: the server has another folder of the name the table is given
/// here: nothing of the table is taken apart.
#[test]
fn a_table_given_the_name_of_another_folder_waits_whole() {
    let (r, owner, gm) = mesa();
    let new = json!({ "name": "Nova/leia", "text": "leia\n" });
    owner.call("create_note", new).unwrap();
    renamed(&gm, "Mesa", "Nova");
    more(&gm, "Nova/a.md");
    write(&gm, "outra.md", b"nada com a mesa\n");
    pass(&gm);
    assert_eq!(roots(&owner), ["Mesa"]);
    let (all, with) = told(&r);
    assert_eq!(with, [""; 0]);
    assert_eq!(
        all,
        [
            "Mesa/a.md",
            "Mesa/b.md",
            "Nova/leia.md",
            "fora.md",
            "outra.md"
        ]
    );
    let waits = refused(&gm);
    assert_eq!(waits.len(), 3, "{waits:?}");
    assert!(waits.iter().all(|(_, why)| why == "table_name_taken"));
    // Another name, and it goes whole.
    renamed(&gm, "Nova", "Mesa 2025");
    pass(&gm);
    pass(&gm);
    assert_eq!(refused(&gm), []);
    assert_eq!(roots(&owner), ["Mesa 2025"]);
    assert_eq!(leaks(&r), [""; 0]);
    let here = files(&gm);
    assert!(
        has(&here, "Mesa 2025/Segredos/Porao.md") && has(&here, "Nova/leia.md"),
        "{here:?}"
    );
}

/// Findings 12 and 13: neither a picture every player sees nor the folder's
/// settings hide a new picture.
#[test]
fn a_picture_the_players_see_and_the_settings_hide_no_new_one() {
    let all = [
        ("Notas/a.md", "![[mapa.png]]\n"),
        ("Notas/b.md", "b\n"),
        ("Anexos/mapa.png", "PNG praca"),
        ("Anexos/plano.png", "PNG plano"),
        ("Segredos/Porao.md", CELLAR),
        (".verso/settings.json", "{\"folderNote\":\"\"}\n"),
    ];
    for (touched, hides) in [
        ("Anexos/mapa.png", false),
        (".verso/settings.json", false),
        ("Anexos/plano.png", true),
    ] {
        let (r, _owner, gm) = table(&all, &[("Notas", "see"), ("Segredos", "none")]);
        let now: &[u8] = if touched.ends_with(".json") {
            b"{\"folderNote\":\"index\"}\n"
        } else {
            b"PNG cortada"
        };
        write(&gm, touched, now);
        write(&gm, "Notas/nova.png", b"PNG nova");
        pass(&gm);
        assert_eq!(!has(&told(&r).0, "Notas/nova.png"), hides, "{touched}");
    }
}

/// A closed table's folder deleted whole: what a computer brings back of it
/// into an open one was seen by nobody.
#[test]
fn what_comes_back_of_a_closed_table_in_the_bin_is_hidden() {
    let (r, owner) = two();
    let gm = in_step(&r);
    owner
        .call("delete_entry", json!({ "path": "Mesa B" }))
        .unwrap();
    renamed(&gm, "Mesa B/Barao.md", "Mesa A/Conde.md");
    more(&gm, "Mesa A/Conde.md");
    pass(&gm);
    assert_eq!(leaks(&r), [""; 0]);
    assert!(has(&files(&gm), "Mesa A/Conde.md"));
}

/// Two tables that take each the other's name: each goes with its files.
#[test]
fn two_tables_that_change_names_keep_each_its_own() {
    let (r, owner) = served(&TWO);
    tabled(&owner, "Mesa A", true, &[("Mesa A", "see")]);
    tabled(&owner, "Mesa B", false, &[("Mesa B", "see")]);
    let gm = in_step(&r);
    for (from, to) in [("Mesa A", "tmp"), ("Mesa B", "Mesa A"), ("tmp", "Mesa B")] {
        renamed(&gm, from, to);
    }
    pass(&gm);
    pass(&gm);
    assert_eq!(leaks(&r), [""; 0]);
    let mut d = disk(&r);
    for (from, to) in [("Mesa A", "tmp"), ("Mesa B", "Mesa A"), ("tmp", "Mesa B")] {
        d.rename(from, to);
    }
    walked(&r, &owner);
    assert_eq!(leaks(&r), [""; 0]);
}

/// A hidden folder taken out of its table, with a note everybody reads in it
/// that goes first and makes the folder on the server: what is written there
/// is hidden still, on the same pass and later.
#[test]
fn what_is_written_in_a_hidden_folder_taken_out_is_kept() {
    for later in [false, true] {
        for name in ["Aba.md", "Zeta.md"] {
            let (r, owner) = served(&[
                ("Mesa/Segredos/Livre.md", "todos leem\n"),
                ("Mesa/Segredos/Porao.md", CELLAR),
                ("Mesa/a.md", "a\n"),
            ]);
            let sets = [
                ("Mesa", "see"),
                ("Mesa/Segredos", "none"),
                ("Mesa/Segredos/Livre.md", "see"),
            ];
            tabled(&owner, "Mesa", true, &sets);
            let gm = in_step(&r);
            renamed(&gm, "Mesa/Segredos", "Guardado");
            if later {
                pass(&gm);
                pass(&gm);
                assert!(has(&told(&r).0, "Guardado/Livre.md"));
            }
            let new = format!("Guardado/{name}");
            write(&gm, &new, b"# Cripta\n\no vampiro dorme na capela\n");
            for _ in 0..3 {
                pass(&gm);
                assert_eq!(leaks(&r), [""; 0], "{new} {later}");
            }
            let kept = (new.clone(), "kept_at_table".to_owned());
            assert!(refused(&gm).contains(&kept), "{new} {later}");
            // Another folder is a new one, and the notes put in it.
            let other = format!("Receitas/{name}");
            write(&gm, &other, b"bolo de fuba com goiabada\n");
            pass(&gm);
            pass(&gm);
            assert!(has(&told(&r).0, &other) || !later, "{other}");
        }
    }
}

/// The table put in order, and a new folder beside it: nothing waits.
#[test]
fn a_new_folder_made_while_the_table_is_put_in_order_goes() {
    let (r, owner) = served(&[
        ("Mesa/Segredos/Porao.md", CELLAR),
        ("Mesa/Segredos/x.md", "x\n"),
        ("Mesa/a.md", "a\n"),
    ]);
    let sets = [("Mesa", "see"), ("Mesa/Segredos", "none")];
    tabled(&owner, "Mesa", true, &sets);
    let gm = in_step(&r);
    renamed(&gm, "Mesa/Segredos/Porao.md", "Mesa/Segredos/Adega.md");
    more(&gm, "Mesa/a.md");
    write(&gm, "Receitas/bolo.md", b"bolo de fuba com goiabada\n");
    pass(&gm);
    pass(&gm);
    assert_eq!(refused(&gm), []);
    assert!(has(&told(&r).0, "Receitas/bolo.md"));
    renamed(&gm, "Mesa", "Campanha");
    write(&gm, "Viagem/mala.md", b"roupa de frio e guarda chuva\n");
    pass(&gm);
    pass(&gm);
    assert_eq!(roots(&owner), ["Campanha"]);
    assert_eq!(refused(&gm), []);
    assert!(has(&told(&r).0, "Viagem/mala.md"));
    assert_eq!(leaks(&r), [""; 0]);
}

/// A copy that waited, written in before it crossed.
#[test]
fn a_copy_written_in_while_it_waits_is_still_a_copy() {
    for (name, bytes) in [("p.png", &b"\xff vampiro"[..]), ("n.md", CELLAR.as_bytes())] {
        let (r, owner) = served(&[("Mesa/a.md", "a\n"), ("Planos/p.md", "p\n")]);
        tabled(&owner, "Mesa", true, &[("Mesa", "see")]);
        let gm = in_step(&r);
        let hidden = format!("Mesa/Notas/{name}");
        write(&gm, &hidden, bytes);
        pass(&gm);
        give(&owner, &hidden, "none", &[]);
        pass(&gm);
        let server = r.server.upgrade().unwrap();
        server.db.set_quota(&r.folder, Some(1)).unwrap();
        let copy = format!("Planos/outro {name}");
        write(&gm, &copy, bytes);
        pass(&gm);
        server.db.set_quota(&r.folder, None).unwrap();
        more(&gm, &copy);
        for _ in 0..3 {
            pass(&gm);
            assert_eq!(leaks(&r), [""; 0], "{name}");
        }
        assert_eq!(refused(&gm), [(copy, "kept_at_table".to_owned())]);
    }
}

/// A copy of a hidden note waits outside its table, and then the note itself
/// is moved and written in: the two are no rename, though one is gone and the
/// other has its bytes (found by the shuffled orders, 2026-12-25, order 262).
#[test]
fn a_hidden_note_is_not_taken_for_its_copy_that_waits() {
    let (r, owner) = served(&[
        ("Mesa/a.md", "a\n"),
        ("Mesa/Oculto/x.md", CELLAR),
        ("Planos/p.md", "p\n"),
    ]);
    tabled(&owner, "Mesa", true, &[("Mesa", "see")]);
    give(&owner, "Mesa/Oculto", "none", &[]);
    let gm = in_step(&r);
    write(&gm, "Planos/x.md", CELLAR.as_bytes());
    pass(&gm);
    let waits = [("Planos/x.md".to_owned(), "kept_at_table".to_owned())];
    assert_eq!(refused(&gm), waits);
    renamed(&gm, "Mesa/Oculto/x.md", "Mesa/y.md");
    more(&gm, "Mesa/y.md");
    for _ in 0..3 {
        pass(&gm);
        assert_eq!(leaks(&r), [""; 0]);
    }
    owner
        .call("read_note", json!({ "path": "Mesa/y.md" }))
        .unwrap();
    // A picture made after it follows its folder.
    write(&gm, "Mesa/nova.png", b"PNG taverna");
    pass(&gm);
    assert!(has(&told(&r).0, "Mesa/nova.png"));
}

/// A hidden note put two new folders down: neither is known, and what a window
/// puts later in the first is hidden too (found by the shuffled orders,
/// 2026-12-25, order 264). A folder that was there stays as it was.
#[test]
fn every_new_folder_above_a_hidden_note_is_hidden_with_it() {
    let (r, owner) = served(&[
        ("Mesa/a.md", "a\n"),
        ("Mesa/Atos/Segredos/x.md", CELLAR),
        ("Mesa/Atos/Segredos/z.md", CELLAR),
        ("Mesa/Lugares/l.md", "l\n"),
    ]);
    tabled(&owner, "Mesa", true, &[("Mesa", "see")]);
    give(&owner, "Mesa/Atos/Segredos", "none", &[]);
    let gm = in_step(&r);
    later(&r);
    renamed(&gm, "Mesa/Atos/Segredos/x.md", "Mesa/Nova/Cripta/x.md");
    renamed(&gm, "Mesa/Atos/Segredos/z.md", "Mesa/Lugares/Cripta/z.md");
    pass(&gm);
    for name in ["Mesa/Nova/y", "Mesa/Lugares/Cripta/y"] {
        let text = format!("{name}\n\num vampiro novo mora aqui\n");
        let args = json!({ "name": name, "text": text });
        owner.call("create_note", args).unwrap();
    }
    let args = json!({ "name": "Mesa/Lugares/clara", "text": "clara\n" });
    owner.call("create_note", args).unwrap();
    assert_eq!(leaks(&r), [""; 0]);
    assert!(has(&told(&r).0, "Mesa/Lugares/clara.md"));
}

/// A note of a closed table taken out of it and written in; the deletion
/// crosses, the new file does not, and a window gives the table another name
/// meanwhile (found by the shuffled orders, 2026-12-25, order 389).
#[test]
fn a_note_of_a_table_renamed_since_it_went_is_kept() {
    let (r, owner) = served(&[
        ("Cofre/x.md", CELLAR),
        ("Cofre/c.md", "c\n"),
        ("Planos/p.md", "p\n"),
    ]);
    tabled(&owner, "Cofre", false, &[("Cofre", "see")]);
    let gm = in_step(&r);
    let server = r.server.upgrade().unwrap();
    server.db.set_quota(&r.folder, Some(1)).unwrap();
    renamed(&gm, "Cofre/x.md", "Planos/y.md");
    more(&gm, "Planos/y.md");
    pass(&gm);
    server.db.set_quota(&r.folder, None).unwrap();
    let args = json!({ "from": "Cofre", "to": "Baú" });
    owner.call("rename_entry", args).unwrap();
    for _ in 0..3 {
        pass(&gm);
        assert_eq!(leaks(&r), [""; 0]);
    }
    let waits = [("Planos/y.md".to_owned(), "kept_at_table".to_owned())];
    assert_eq!(refused(&gm), waits);
}

/// A copy of a hidden note that waited outside its table is put into it, and
/// written in (found by the shuffled orders, 2026-12-25, order 474).
#[test]
fn a_copy_that_waited_outside_is_hidden_when_it_goes_in() {
    let (r, owner) = served(&[
        ("Mesa/a.md", "a\n"),
        ("Mesa/Oculto/x.md", CELLAR),
        ("Planos/p.md", "p\n"),
    ]);
    tabled(&owner, "Mesa", true, &[("Mesa", "see")]);
    give(&owner, "Mesa/Oculto", "none", &[]);
    let gm = in_step(&r);
    write(&gm, "Planos/x.md", CELLAR.as_bytes());
    pass(&gm);
    let waits = [("Planos/x.md".to_owned(), "kept_at_table".to_owned())];
    assert_eq!(refused(&gm), waits);
    renamed(&gm, "Planos/x.md", "Mesa/y.md");
    more(&gm, "Mesa/y.md");
    for _ in 0..3 {
        pass(&gm);
        assert_eq!(leaks(&r), [""; 0]);
    }
    assert_eq!(refused(&gm), []);
}
