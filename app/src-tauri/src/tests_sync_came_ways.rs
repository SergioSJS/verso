// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Each order of ordinary actions the reviews of 2026-12-25 found that
//! showed a player what is hidden from them, by itself (ADR 0113 K.2):
//! names passed from one file to the next, a hidden folder two hands change
//! at once, a file of another kind, a pass cut in the middle, and the
//! table's own folder renamed outside a window. The generator beside this
//! ([`super::tests_sync_hidden`]) looks for the next one.

use serde_json::json;
use verso_core::history::sha256;

use super::tests_live_table::{Browser, browser};
use super::tests_sync::{
    Device, Running, changed, device, files, kept, on, read, serve, sync, write,
};
use super::tests_sync_came::{deleted, give, renamed};
use super::tests_sync_hidden_disk::{Disk, walked};

const BARON: (&str, &str) = ("Segredos/Barao.md", "# Barao\n\nele e o vampiro\n");
const CELLAR: (&str, &str) = ("Segredos/Porao.md", "# Porao\n\num alcapao\n");
const COUNT: (&str, &str) = ("Notas/Conde.md", "# Conde\n\ndono das docas do porto\n");
const SECRETS: [(&str, &str); 2] = [("", "see"), ("Segredos", "none")];
const SCENES: [(&str, &str); 3] = [
    ("Cenas/Cena 1.md", "# Praca\n\na fonte seca da praca\n"),
    ("Cenas/Cena 2.md", "# Cripta\n\no vampiro dorme na cripta\n"),
    ("Cenas/Cena 3.md", "# Porto\n\nos barcos saem cedo\n"),
];

/// The table at `root`, its access as `sets` says.
pub(super) fn tabled(owner: &Browser, root: &str, open: bool, sets: &[(&str, &str)]) {
    let made = json!({ "root": root });
    owner.call("campaign_make", made).unwrap();
    let open = json!({ "root": root, "open": open });
    owner.call("campaign_settings", open).unwrap();
    for (path, whole) in sets {
        give(owner, path, whole, &[]);
    }
}

pub(super) fn served(all: &[(&str, &str)]) -> (Running, Browser) {
    let r = serve(all);
    let owner = browser(&r, &r.owner);
    owner.call("reindex", json!({})).unwrap();
    (r, owner)
}

/// The game master's computer, in step with the server; no player reads the
/// word yet.
pub(super) fn in_step(r: &Running) -> Device {
    let gm = device(r, &r.owner, &[]);
    sync(&gm);
    changed(&gm, &[]);
    assert_eq!(leaks(r), [""; 0]);
    gm
}

/// The whole folder a table, with eight open notes more: one or two missing
/// are no deletion to ask about.
pub(super) fn table(all: &[(&str, &str)], sets: &[(&str, &str)]) -> (Running, Browser, Device) {
    let more: Vec<(String, String)> = (0..8)
        .map(|n| (format!("Diario/D{n}.md"), format!("dia {n}\n")))
        .collect();
    let more = more.iter().map(|(p, t)| (p.as_str(), t.as_str()));
    let all: Vec<(&str, &str)> = all.iter().copied().chain(more).collect();
    let (r, owner) = served(&all);
    tabled(&owner, "", true, sets);
    let gm = in_step(&r);
    (r, owner, gm)
}

/// The table in a folder of its own, a hidden folder in it.
pub(super) fn mesa() -> (Running, Browser, Device) {
    let (r, owner) = served(&[
        (
            "Mesa/Segredos/Porao.md",
            "# Porao\n\num alcapao, o vampiro\n",
        ),
        ("Mesa/a.md", "a\n"),
        ("Mesa/b.md", "b\n"),
        ("fora.md", "f\n"),
    ]);
    let sets = [("Mesa", "see"), ("Mesa/Segredos", "none")];
    tabled(&owner, "Mesa", true, &sets);
    let gm = in_step(&r);
    (r, owner, gm)
}

/// A pass, the deletions it asks about being meant, and one more.
pub(super) fn pass(gm: &Device) {
    let mut link = kept(gm);
    if on(gm, &mut link).paused.is_some() {
        gm.s.confirm();
        on(gm, &mut link);
    }
    changed(gm, &[]);
    on(gm, &mut link);
}

/// The files a player's new device is sent, and those with the word.
pub(super) fn told(r: &Running) -> (Vec<String>, Vec<String>) {
    let bia = device(r, &r.reader, &[]);
    sync(&bia);
    changed(&bia, &[]);
    let all = files(&bia);
    let word = |p: &&String| {
        let bytes = read(&bia, p).unwrap_or_default();
        String::from_utf8_lossy(&bytes).contains("vampiro")
    };
    let with = all.iter().filter(word).cloned().collect();
    (all, with)
}

pub(super) fn leaks(r: &Running) -> Vec<String> {
    told(r).1
}

/// The file at `path` is written in, whatever it says.
pub(super) fn more(gm: &Device, path: &str) {
    let mut bytes = read(gm, path).unwrap();
    bytes.extend_from_slice(b"\nmais uma linha desta\n");
    write(gm, path, &bytes);
}

/// A secret a window puts in `dir` later.
fn later(owner: &Browser, dir: &str) {
    let text = "# Lich\n\noutro vampiro, mais velho\n";
    let args = json!({ "name": format!("{dir}/Lich"), "text": text });
    owner.call("create_note", args).unwrap();
}

pub(super) fn window(owner: &Browser, from: &str, to: &str) {
    let args = json!({ "from": from, "to": to });
    owner.call("rename_entry", args).unwrap();
}

#[test]
fn scenes_that_take_each_the_number_of_the_next_keep_the_hidden_one_hidden() {
    let sets = [("", "see"), ("Cenas/Cena 2.md", "none")];
    let (r, _owner, gm) = table(&SCENES, &sets);
    for n in (1..4).rev() {
        let to = format!("Capitulo 1/Cena {}.md", n + 1);
        renamed(&gm, &format!("Cenas/Cena {n}.md"), &to);
        more(&gm, &to);
    }
    write(&gm, "Capitulo 1/Cena 1.md", b"# Estrada\n\nchove muito\n");
    pass(&gm);
    assert_eq!(leaks(&r), [""; 0]);
}

#[test]
fn the_same_scenes_numbered_again_by_hand_on_the_server() {
    let (r, owner) = served(&SCENES);
    tabled(
        &owner,
        "",
        true,
        &[("", "see"), ("Cenas/Cena 2.md", "none")],
    );
    walked(&r, &owner);
    let all = SCENES.map(|(p, t)| (p.to_owned(), t.to_owned()));
    let mut disk = Disk::of(r._dirs.1.path().join("Campanha"), &all);
    for n in (1..4).rev() {
        let (from, to) = (format!("Cenas/Cena {n}.md"), n + 1);
        let mut bytes = disk.read(&from).unwrap();
        bytes.extend_from_slice(b"\nmais uma linha desta\n");
        disk.delete(&from, false);
        disk.write(&format!("Capitulo 1/Cena {to}.md"), &bytes);
    }
    disk.write("Capitulo 1/Cena 1.md", b"# Estrada\n\nchove muito\n");
    walked(&r, &owner);
    assert_eq!(leaks(&r), [""; 0]);
}

/// And the players' own version takes the name the hidden one had.
#[test]
fn a_hidden_note_with_the_name_of_an_open_one_that_moved_too_is_hidden() {
    let (r, _owner, gm) = table(&[BARON, COUNT], &SECRETS);
    renamed(&gm, COUNT.0, "Arquivo/Conde.md");
    more(&gm, "Arquivo/Conde.md");
    renamed(&gm, BARON.0, "Viloes/Conde.md");
    more(&gm, "Viloes/Conde.md");
    write(&gm, "Notas/Barao.md", b"# Barao\n\num nobre simpatico\n");
    pass(&gm);
    assert_eq!(leaks(&r), [""; 0]);
}

/// The window gave the hidden folder another name, moved or deleted it; or
/// the open one above it.
#[test]
fn a_secret_written_away_in_a_hidden_folder_a_window_changed_is_hidden() {
    for to in [Some("Viloes"), Some("Arquivo/Segredos"), None] {
        for edited in [false, true] {
            let (r, owner, gm) = table(&[CELLAR, ("Arquivo/a.md", "a\n")], &SECRETS);
            write(&gm, BARON.0, BARON.1.as_bytes());
            if edited {
                write(&gm, CELLAR.0, b"# Porao\n\num alcapao, o vampiro\n");
            }
            match to {
                Some(to) => window(&owner, "Segredos", to),
                None => {
                    let gone = json!({ "path": "Segredos" });
                    owner.call("delete_entry", gone).unwrap();
                }
            }
            pass(&gm);
            assert_eq!(leaks(&r), [""; 0], "{to:?} {edited}");
        }
    }
    let all = [("Mundo/Segredos/Porao.md", CELLAR.1), ("Mundo/a.md", "a\n")];
    let sets = [("", "see"), ("Mundo/Segredos", "none")];
    let (r, owner, gm) = table(&all, &sets);
    write(&gm, "Mundo/Segredos/Barao.md", BARON.1.as_bytes());
    window(&owner, "Mundo", "Atlas");
    pass(&gm);
    assert_eq!(leaks(&r), [""; 0]);
}

/// Or an open note was put in it to be hidden, and written in.
#[test]
fn a_note_moved_away_into_a_hidden_folder_a_window_renamed_is_hidden() {
    let (r, owner, gm) = table(&[CELLAR, COUNT], &SECRETS);
    renamed(&gm, COUNT.0, "Segredos/Conde.md");
    write(&gm, "Segredos/Conde.md", b"# Conde\n\ne o vampiro\n");
    window(&owner, "Segredos", "Viloes");
    pass(&gm);
    assert_eq!(leaks(&r), [""; 0]);
}

#[test]
fn a_secret_of_a_second_computer_in_a_folder_the_first_renamed_is_hidden() {
    let (r, _owner, gm) = table(&[CELLAR], &SECRETS);
    let two = in_step(&r);
    write(&two, BARON.0, BARON.1.as_bytes());
    renamed(&gm, "Segredos", "Planos");
    pass(&gm);
    pass(&two);
    assert_eq!(leaks(&r), [""; 0]);
}

/// Whatever of it was renamed or written in on the same pass: what is put
/// there then, and later in a window, is hidden with it.
#[test]
fn a_hidden_folder_renamed_on_a_computer_stays_hidden_whatever_went_with_it() {
    let shown = ("Segredos/Aberta.md", "# Aberta\n\na estalagem\n");
    let deep = ("Segredos/Cripta/Barao.md", BARON.1);
    // Its files, one of them shown; where each went, and whether written in.
    type Case<'a> = (&'a [(&'a str, &'a str)], &'a [(&'a str, bool)]);
    let cases: [Case<'_>; 5] = [
        (&[BARON], &[("Planos/Barao.md", false)]),
        (
            &[shown, BARON],
            &[("Planos/Aberta.md", true), ("Planos/Barao.md", true)],
        ),
        (&[BARON], &[("Planos/Planos.md", false)]),
        (&[BARON], &[("Planos/Planos.md", true)]),
        (&[deep], &[("Planos/Porao/Barao.md", false)]),
    ];
    for (all, went) in cases {
        for new in [None, Some("Abismo.md"), Some("Anexos/cripta.png")] {
            let mut sets = SECRETS.to_vec();
            sets.extend(all.iter().filter(|f| f.0 == shown.0).map(|f| (f.0, "see")));
            let (r, owner, gm) = table(all, &sets);
            for ((from, _), (to, edited)) in all.iter().zip(went) {
                let bytes = read(&gm, from).unwrap();
                deleted(&gm, from);
                write(&gm, to, &bytes);
                if *edited {
                    more(&gm, to);
                }
            }
            if let Some(new) = new {
                write(&gm, &format!("Planos/{new}"), b"\xff o vampiro\n");
            }
            pass(&gm);
            assert_eq!(leaks(&r), [""; 0], "{went:?} {new:?}");
            later(&owner, "Planos");
            assert_eq!(leaks(&r), [""; 0], "{went:?} {new:?}, later");
        }
    }
}

/// An open note moved, as it is, into the new name of the hidden folder on
/// the same pass: it stays open, and the folder is hidden all the same.
#[test]
fn an_open_note_put_in_a_hidden_folder_renamed_with_it_does_not_open_it() {
    let (r, owner, gm) = table(&[BARON, COUNT], &SECRETS);
    renamed(&gm, COUNT.0, "Planos/A.md");
    pass(&gm);
    renamed(&gm, BARON.0, "Planos/Barao.md");
    pass(&gm);
    later(&owner, "Planos");
    let (all, with) = told(&r);
    assert_eq!(with, [""; 0]);
    assert!(all.iter().any(|p| p == "Planos/A.md"), "{all:?}");
}

/// A new computer, the folder copied to it by hand.
#[test]
fn a_hidden_note_renamed_in_a_folder_linked_for_the_first_time_is_hidden() {
    let (r, _owner, _gm) = table(&[BARON], &SECRETS);
    let again = device(&r, &r.owner, &[("Notas/Lorde.md", BARON.1)]);
    more(&again, "Notas/Lorde.md");
    pass(&again);
    assert_eq!(leaks(&r), [""; 0]);
}

#[test]
fn a_note_of_a_closed_table_taken_to_an_open_one_is_hidden_there() {
    for how in ["window", "computer", "computer, written in"] {
        let (r, owner) = served(&[
            ("Mesa A/a.md", "a\n"),
            ("Mesa B/Barao.md", BARON.1),
            ("Mesa B/b.md", "b\n"),
        ]);
        tabled(&owner, "Mesa A", true, &[("Mesa A", "see")]);
        tabled(&owner, "Mesa B", false, &[("Mesa B", "see")]);
        let gm = in_step(&r);
        let (from, to) = ("Mesa B/Barao.md", "Mesa A/Conde.md");
        if how == "window" {
            window(&owner, from, to);
        } else {
            renamed(&gm, from, to);
            if how != "computer" {
                more(&gm, to);
            }
            pass(&gm);
        }
        assert_eq!(leaks(&r), [""; 0], "{how}");
    }
}

/// The hidden note's old name went, and the link with it; before the next
/// pass its new name is another file's, and it has a third one.
#[test]
fn a_hidden_note_renamed_again_after_a_pass_was_cut_is_hidden() {
    use verso_core::sync as engine;
    let (r, owner, gm) = table(&[BARON], &SECRETS);
    let config = gm.ctx.config.clone();
    renamed(&gm, BARON.0, "Notas/Conde.md");
    more(&gm, "Notas/Conde.md");
    let bytes = read(&gm, "Notas/Conde.md").unwrap();
    let mut state = engine::load(config.as_deref(), &gm.key).unwrap().unwrap();
    let was = state.base.remove(BARON.0).unwrap();
    let came = engine::Came {
        hash: sha256(&bytes),
        over: None,
        of: vec![(BARON.0.to_owned(), was)],
        like: vec![],
        waited: vec![],
        strange: false,
        renamed: None,
        beside: false,
        gone: None,
        since: None,
    };
    state.from.insert("Notas/Conde.md".to_owned(), came);
    engine::save(config.as_deref(), &gm.key, &state).unwrap();
    let gone = json!({ "path": BARON.0 });
    owner.call("delete_entry", gone).unwrap();
    renamed(&gm, "Notas/Conde.md", "Notas/Visconde.md");
    write(&gm, "Notas/Conde.md", b"# Conde\n\num nobre simpatico\n");
    pass(&gm);
    assert_eq!(leaks(&r), [""; 0]);
}

#[test]
fn a_hidden_file_made_into_another_kind_under_another_name_is_hidden() {
    let drawing = "---\nexcalidraw-plugin: parsed\n---\n\n# Text Elements\no vampiro ^a1\n";
    let node = r#"{"id":"a1","type":"text","text":"o vampiro","x":0,"y":0,"width":9,"height":9}"#;
    let board = format!(r#"{{"nodes":[{node}],"edges":[]}}"#);
    let sheet = "item,dono\ncoroa,o vampiro\n";
    for (from, was, to, now) in [
        ("Notas/m.png", "m", "Notas/cripta.webp", "\u{ff} vampiro"),
        ("Notas/M.excalidraw.md", drawing, "Notas/C.canvas", &board),
        (
            "Notas/T.csv",
            sheet,
            "Notas/R.md",
            "| coroa | o vampiro |\n",
        ),
    ] {
        let (r, _owner, gm) = table(&[(from, was)], &[("", "see"), (from, "none")]);
        deleted(&gm, from);
        write(&gm, to, now.as_bytes());
        pass(&gm);
        assert_eq!(leaks(&r), [""; 0], "{from} -> {to}");
    }
}

/// Past the size the texts are compared at.
#[test]
fn a_large_hidden_board_renamed_with_another_at_its_name_is_hidden() {
    let big = "x".repeat(3 * 1024 * 1024);
    let board = |t: &str| {
        let node = format!(r#"{{"id":"a","type":"text","text":"{t} {big}","x":0,"y":0}}"#);
        format!(r#"{{"nodes":[{node}],"edges":[]}}"#)
    };
    let (at, was) = ("Notas/Cripta.canvas", board("o vampiro"));
    let (r, _owner, gm) = table(&[(at, &was)], &[("", "see"), (at, "none")]);
    renamed(&gm, at, "Notas/Torre.canvas");
    write(
        &gm,
        "Notas/Torre.canvas",
        board("o vampiro velho").as_bytes(),
    );
    write(&gm, at, board("a praca").as_bytes());
    pass(&gm);
    assert_eq!(leaks(&r), [""; 0]);
}

/// At a table that hides nothing, whatever is new is the players' at once.
#[test]
fn work_done_away_comes_out_open_where_nothing_is_hidden() {
    let all = [COUNT, ("Notas/a.md", "a\n"), ("Notas/d.md", "d\n")];
    let (r, _owner, gm) = table(&all, &[("", "see")]);
    more(&gm, "Notas/a.md");
    renamed(&gm, COUNT.0, "Notas/Duque.md");
    more(&gm, "Notas/Duque.md");
    deleted(&gm, "Notas/d.md");
    write(&gm, "Novas/n1.md", b"um\n");
    write(&gm, "Novas/n2.canvas", br#"{"nodes":[],"edges":[]}"#);
    pass(&gm);
    let (all, _) = told(&r);
    for new in ["Notas/Duque.md", "Novas/n1.md", "Novas/n2.canvas"] {
        assert!(all.iter().any(|p| p == new), "{new} {all:?}");
    }
}

/// The table's own folder with another name: the table goes with it, on the
/// computer, there with a secret more, and by hand on the server.
#[test]
fn the_folder_of_a_table_renamed_outside_a_window_takes_the_table_along() {
    for how in ["computer", "computer, written in", "by hand"] {
        let (r, owner, gm) = mesa();
        if how == "by hand" {
            let mut disk = Disk::of(r._dirs.1.path().join("Campanha"), &[]);
            disk.rename("Mesa", "Campanha 1");
            walked(&r, &owner);
        } else {
            renamed(&gm, "Mesa", "Campanha 1");
            if how != "computer" {
                more(&gm, "Campanha 1/Segredos/Porao.md");
                write(&gm, "Campanha 1/Segredos/Novo.md", b"o vampiro\n");
            }
            pass(&gm);
        }
        let all = owner.call("campaign_status", json!({})).unwrap();
        let roots = all["tables"].as_array().unwrap().iter();
        let roots: Vec<&str> = roots.filter_map(|t| t["root"].as_str()).collect();
        assert_eq!(roots, ["Campanha 1"], "{how}");
        let (all, with) = told(&r);
        assert_eq!(with, [""; 0], "{how}");
        assert!(all.iter().any(|p| p == "Campanha 1/a.md"), "{how} {all:?}");
    }
}

/// Renamed or deleted in a window while a secret was written on the
/// computer.
#[test]
fn a_secret_written_away_at_a_table_a_window_renamed_or_deleted_is_hidden() {
    for how in ["deleted", "renamed", "renamed twice"] {
        let (r, owner, gm) = mesa();
        let new = "Mesa/Segredos/Barao.md";
        write(&gm, new, BARON.1.as_bytes());
        if how == "deleted" {
            let gone = json!({ "path": "Mesa" });
            owner.call("delete_entry", gone).unwrap();
        } else {
            window(&owner, "Mesa", "Campanha 1");
        }
        if how == "renamed twice" {
            window(&owner, "Campanha 1", "Campanha 2");
        }
        pass(&gm);
        assert_eq!(leaks(&r), [""; 0], "{how}");
        // Never lost: here, or there under the table's new name.
        let here = |p: &String| p.ends_with("Barao.md");
        assert!(files(&gm).iter().any(here), "{how}");
    }
}

/// Outside its table everyone of the folder would read it: it is refused,
/// and stays where it was there.
#[test]
fn a_hidden_note_does_not_leave_its_table_into_the_open() {
    let hidden = "Mesa/Segredos/Porao.md";
    let (r, owner, _gm) = mesa();
    let args = json!({ "from": hidden, "to": "Porao.md" });
    let said = owner.call("rename_entry", args).unwrap_err();
    let said = format!("{said:?}");
    assert!(said.contains(verso_contract::KEPT_AT_TABLE), "{said}");
    assert_eq!(leaks(&r), [""; 0]);
    for edited in [false, true] {
        let (r, _owner, gm) = mesa();
        renamed(&gm, hidden, "Porao.md");
        if edited {
            more(&gm, "Porao.md");
        }
        pass(&gm);
        assert_eq!(leaks(&r), [""; 0], "{edited}");
        // The words are where they were written, and the window says why.
        assert!(files(&gm).iter().any(|p| p == "Porao.md"), "{edited}");
        let refused = gm.s.status().refused;
        let why = |f: &verso_contract::SyncRefused| f.reason == "kept_at_table";
        assert!(refused.iter().any(why), "{edited} {refused:?}");
    }
}
