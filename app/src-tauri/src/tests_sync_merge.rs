// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A note edited apart on two devices is merged by block (ADR 0122),
//! against a real `verso serve`: different blocks merged, the same block in
//! a `> [!conflict]` callout, properties and a base's keys merged by key,
//! the merge seen and undone, and a note past the bounds a copy whose
//! reason the log says.

use super::tests_sync::{Device, device, files, serve, sync, text, write};
use super::*;

/// The last line of the recent activity of `path` that says `what`.
fn said(d: &Device, what: &str, path: &str) -> verso_contract::SyncLogEntry {
    let log = lock(&d.shown).last().cloned().unwrap().log;
    log.iter()
        .find(|e| e.what == what && e.path == path)
        .cloned()
        .unwrap_or_else(|| panic!("no {what} of {path} in {log:?}"))
}

fn no_copy(d: &Device) {
    let names = files(d);
    assert!(
        !names.iter().any(|p| super::sync::is_conflict_copy(p)),
        "{names:?}"
    );
}

/// Two devices in step on `files`.
fn two(files: &[(&str, &str)]) -> (super::tests_sync::Running, Device, Device) {
    let r = serve(&[]);
    let a = device(&r, &r.owner, files);
    sync(&a);
    let b = device(&r, &r.owner, &[]);
    sync(&b);
    (r, a, b)
}

#[test]
fn different_paragraphs_edited_on_two_devices_are_one_note_on_both() {
    let base = "# Sessao\n\num\n\ndois\n\ntrês\n";
    let (_r, a, b) = two(&[("Sessao.md", base)]);
    write(
        &a,
        "Sessao.md",
        b"# Sessao\n\num, de A\n\ndois\n\ntr\xc3\xaas\n",
    );
    write(
        &b,
        "Sessao.md",
        "# Sessao\n\num\n\ndois\n\ntrês, de B\n".as_bytes(),
    );
    sync(&a);
    sync(&b);
    let both = "# Sessao\n\num, de A\n\ndois\n\ntrês, de B\n";
    assert_eq!(text(&b, "Sessao.md").as_deref(), Some(both));
    let line = said(&b, "merged", "Sessao.md");
    let m = line.merge.expect("a merge by block");
    assert_eq!((m.here, m.there, m.conflicts), (1, 1, 0));
    assert!(m.id.is_some());
    no_copy(&b);
    // The other device receives it; the server holds it.
    super::tests_sync::changed(&a, &[]);
    sync(&a);
    assert_eq!(text(&a, "Sessao.md").as_deref(), Some(both));
    no_copy(&a);
}

#[test]
fn one_paragraph_edited_on_both_is_a_conflict_callout_in_the_note() {
    let (_r, a, b) = two(&[("Plano.md", "# Plano\n\nfazer\n\nfim\n")]);
    write(&a, "Plano.md", b"# Plano\n\nfazer hoje\n\nfim\n");
    write(&b, "Plano.md", b"# Plano\n\nfazer amanha\n\nfim\n");
    sync(&a);
    sync(&b);
    let note = text(&b, "Plano.md").unwrap();
    assert!(
        note.starts_with("# Plano\n\n> [!conflict] Os dois lados mudaram isto ("),
        "{note}"
    );
    assert!(note.contains("> **No servidor"), "{note}");
    assert!(note.contains("> fazer hoje\n"), "{note}");
    assert!(
        note.contains("> **Neste aparelho — Mac**\n>\n> fazer amanha\n"),
        "{note}"
    );
    assert!(note.ends_with("\n\nfim\n"), "{note}");
    assert_eq!(said(&b, "merged", "Plano.md").merge.unwrap().conflicts, 1);
    no_copy(&b);
}

#[test]
fn a_property_on_each_side_and_a_base_key_on_each_side_are_both_kept() {
    let (_r, a, b) = two(&[
        ("Npc.md", "---\nstatus: vivo\ntags: [npc]\n---\n# Npc\n"),
        (
            "Tudo.base",
            "filters:\n  and: []\nviews:\n  - type: table\n",
        ),
    ]);
    write(
        &a,
        "Npc.md",
        b"---\nstatus: morto\ntags: [npc]\n---\n# Npc\n",
    );
    write(
        &b,
        "Npc.md",
        b"---\nstatus: vivo\ntags: [npc, vilao]\n---\n# Npc\n",
    );
    write(
        &a,
        "Tudo.base",
        b"filters:\n  and: [x]\nviews:\n  - type: table\n",
    );
    write(
        &b,
        "Tudo.base",
        b"filters:\n  and: []\nviews:\n  - type: cards\n",
    );
    sync(&a);
    sync(&b);
    assert_eq!(
        text(&b, "Npc.md").as_deref(),
        Some("---\nstatus: morto\ntags: [npc, vilao]\n---\n# Npc\n")
    );
    assert_eq!(
        text(&b, "Tudo.base").as_deref(),
        Some("filters:\n  and: [x]\nviews:\n  - type: cards\n")
    );
    no_copy(&b);
    // The same key changed on both sides of a base: a copy, said why.
    super::tests_sync::changed(&a, &[]);
    sync(&a);
    write(
        &a,
        "Tudo.base",
        b"filters:\n  and: [y]\nviews:\n  - type: cards\n",
    );
    write(
        &b,
        "Tudo.base",
        b"filters:\n  and: [z]\nviews:\n  - type: cards\n",
    );
    sync(&a);
    sync(&b);
    let copy = files(&b)
        .into_iter()
        .find(|p| p.starts_with("Tudo (conflito, Mac, "))
        .unwrap_or_else(|| panic!("no copy of Tudo.base in {:?}", files(&b)));
    assert_eq!(
        text(&b, &copy).as_deref(),
        Some("filters:\n  and: [z]\nviews:\n  - type: cards\n")
    );
    assert_eq!(
        said(&b, "conflict", "Tudo.base").why.as_deref(),
        Some("same_key")
    );
}

#[test]
fn a_merge_is_seen_and_undone_once_and_not_after_the_note_changed() {
    let (_r, a, b) = two(&[("Diario.md", "um\n\ndois\n"), ("Outra.md", "x\n\ny\n")]);
    write(&a, "Diario.md", b"um!\n\ndois\n");
    write(&b, "Diario.md", b"um\n\ndois?\n");
    write(&a, "Outra.md", b"x!\n\ny\n");
    write(&b, "Outra.md", b"x\n\ny?\n");
    sync(&a);
    sync(&b);
    let config = b.ctx.config.clone();
    let list = super::sync::merge::list(config.as_deref(), &b.key);
    assert_eq!(list.len(), 2, "{list:?}");
    let id = |p: &str| list.iter().find(|m| m.path == p).unwrap().id;
    let view = super::sync::merge::view(&b.ctx.service, config.as_deref(), &b.key, id("Diario.md"))
        .unwrap();
    assert!(view.current);
    assert_eq!(view.base, "um\n\ndois\n");
    let marked: Vec<(String, Option<String>)> = view
        .pieces
        .iter()
        .map(|p| (p.text.clone(), p.origin.clone()))
        .collect();
    assert_eq!(
        marked,
        [
            ("um!\n".to_owned(), Some("there".to_owned())),
            ("\n".to_owned(), None),
            ("dois?\n".to_owned(), Some("here".to_owned())),
        ]
    );
    // Undone: the server's version under the name, this device's in a copy.
    let copy = super::sync::merge::undo(
        &b.ctx.service,
        config.as_deref(),
        &b.key,
        id("Diario.md"),
        ("Mac", true),
    )
    .unwrap();
    assert_eq!(text(&b, "Diario.md").as_deref(), Some("um!\n\ndois\n"));
    assert_eq!(text(&b, &copy).as_deref(), Some("um\n\ndois?\n"));
    assert!(copy.starts_with("Diario (conflito, Mac, "), "{copy}");
    let again = super::sync::merge::undo(
        &b.ctx.service,
        config.as_deref(),
        &b.key,
        id("Diario.md"),
        ("Mac", true),
    );
    assert_eq!(again.unwrap_err().kind, ErrorKind::Refused);
    // The next pass sends both.
    super::tests_sync::changed(&b, &["Diario.md", &copy]);
    sync(&b);
    super::tests_sync::changed(&a, &[]);
    sync(&a);
    assert_eq!(text(&a, &copy).as_deref(), Some("um\n\ndois?\n"));
    // Changed since its merge: refused, pointing to the history.
    write(&b, "Outra.md", b"x!\n\ny? e mais\n");
    let changed = super::sync::merge::undo(
        &b.ctx.service,
        config.as_deref(),
        &b.key,
        id("Outra.md"),
        ("Mac", true),
    )
    .unwrap_err();
    assert_eq!(changed.kind, ErrorKind::Changed);
    assert!(changed.message.contains("history"), "{}", changed.message);
}

#[test]
fn a_note_past_the_bound_or_with_no_base_kept_is_a_copy_said_why() {
    // A base under 4 MiB, kept; both sides past it.
    let big = "linha\n".repeat(690_000);
    let more = "x".repeat(100_000);
    let (_r, a, b) = two(&[("Grande.md", &big)]);
    write(&a, "Grande.md", format!("{more}\n\n{big}").as_bytes());
    write(&b, "Grande.md", format!("{big}\n{more}\n").as_bytes());
    sync(&a);
    sync(&b);
    assert_eq!(
        said(&b, "conflict", "Grande.md").why.as_deref(),
        Some("too_large")
    );
    // No base kept: made on both sides apart, never agreed.
    let r = serve(&[]);
    let c = device(&r, &r.owner, &[("Nova.md", "de C\n\nfim\n")]);
    sync(&c);
    let d = device(&r, &r.owner, &[("Nova.md", "de D\n\nfim\n")]);
    sync(&d);
    assert!(files(&d).iter().any(|p| super::sync::is_conflict_copy(p)));
}

/// A board in Obsidian's layout with two cards, `a` at `ax` and `b` saying
/// `bt`.
fn board(ax: u32, bt: &str) -> String {
    format!(
        "{{\n\t\"nodes\":[\n\t\t{{\"id\":\"a\",\"type\":\"text\",\"text\":\"A\",\"x\":{ax},\"y\":0,\"width\":250,\"height\":60}},\n\t\t{{\"id\":\"b\",\"type\":\"text\",\"text\":\"{bt}\",\"x\":300,\"y\":0,\"width\":250,\"height\":60}}\n\t],\n\t\"edges\":[]\n}}"
    )
}

/// A board edited apart on two devices is merged by element (ADR 0122
/// B7): a card moved on one, another card's text changed on the other, one
/// board on both with both; the same card changed on both, the copy, and
/// the log says why.
#[test]
fn a_board_edited_apart_merges_by_card_and_the_same_card_on_both_is_a_copy() {
    let (_r, a, b) = two(&[("Mapa.canvas", &board(0, "B"))]);
    write(&a, "Mapa.canvas", board(40, "B").as_bytes());
    write(&b, "Mapa.canvas", board(0, "B de B").as_bytes());
    sync(&a);
    sync(&b);
    let both = board(40, "B de B");
    assert_eq!(text(&b, "Mapa.canvas").as_deref(), Some(both.as_str()));
    let m = said(&b, "merged", "Mapa.canvas")
        .merge
        .expect("merged by element");
    assert_eq!((m.here, m.there, m.conflicts), (1, 1, 0));
    no_copy(&b);
    super::tests_sync::changed(&a, &[]);
    sync(&a);
    assert_eq!(text(&a, "Mapa.canvas").as_deref(), Some(both.as_str()));

    // The same card moved apart on both: no merge, the copy beside it.
    write(&a, "Mapa.canvas", board(80, "B de B").as_bytes());
    write(&b, "Mapa.canvas", board(120, "B de B").as_bytes());
    sync(&a);
    sync(&b);
    assert_eq!(
        text(&b, "Mapa.canvas").as_deref(),
        Some(board(80, "B de B").as_str())
    );
    assert_eq!(
        said(&b, "conflict", "Mapa.canvas").why.as_deref(),
        Some("same_element")
    );
}

/// A board with Verso's own `verso` key: a drawing of two strokes, `s1`
/// coloured `c1` and `s2` coloured `c2`.
fn drawn_board(c1: &str, c2: &str) -> String {
    let stroke = |id: &str, c: &str| {
        format!("{{\"id\":\"{id}\",\"type\":\"line\",\"strokeColor\":\"{c}\"}}")
    };
    format!(
        "{{\n\t\"nodes\":[],\n\t\"edges\":[],\n\t\"verso\":{{\n\t\t\"version\":1,\n\t\t\"drawing\":[\n\t\t\t{},\n\t\t\t{}\n\t\t]\n\t}}\n}}",
        stroke("s1", c1),
        stroke("s2", c2)
    )
}

/// A board's drawing edited apart on two devices is merged stroke by
/// stroke (ADR 0122 B7, 2026-11-16): a stroke recoloured on each side is
/// one board with both; the same stroke on both is the copy.
#[test]
fn a_boards_drawing_edited_apart_merges_by_stroke() {
    let (_r, a, b) = two(&[("Mapa.canvas", &drawn_board("#000", "#000"))]);
    write(&a, "Mapa.canvas", drawn_board("#f00", "#000").as_bytes());
    write(&b, "Mapa.canvas", drawn_board("#000", "#0f0").as_bytes());
    sync(&a);
    sync(&b);
    let both = drawn_board("#f00", "#0f0");
    assert_eq!(text(&b, "Mapa.canvas").as_deref(), Some(both.as_str()));
    let m = said(&b, "merged", "Mapa.canvas")
        .merge
        .expect("merged by element");
    assert_eq!((m.here, m.there, m.conflicts), (1, 1, 0));
    no_copy(&b);

    write(&a, "Mapa.canvas", drawn_board("#111", "#0f0").as_bytes());
    write(&b, "Mapa.canvas", drawn_board("#222", "#0f0").as_bytes());
    sync(&a);
    sync(&b);
    assert_eq!(
        said(&b, "conflict", "Mapa.canvas").why.as_deref(),
        Some("same_element")
    );
}
