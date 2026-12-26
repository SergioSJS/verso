// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The board end to end (ADR 0057): a canvas is indexed as a link source,
//! saved over the file it was read from keeping what the window does not
//! know, and followed by a rename like a note's links are. Typed relations
//! in the frontmatter are followed too.

use std::io::Write;
use std::path::Path;

use tempfile::{Builder, NamedTempFile};
use verso_core::{CoreError, Workspace};

#[cfg(test)]
mod support {
    use super::*;

    pub fn file(dir: &Path, name: &str, content: &str) -> NamedTempFile {
        let mut f = Builder::new()
            .prefix(name)
            .rand_bytes(0)
            .tempfile_in(dir)
            .unwrap();
        f.write_all(content.as_bytes()).unwrap();
        f.flush().unwrap();
        f
    }

    pub fn on_disk(vault: &Path, relative: &str) -> String {
        let mut root = verso_fs::Root::open(vault, vec![]).unwrap();
        let h = root.handle(Path::new(relative)).unwrap();
        String::from_utf8(root.read(h).unwrap().0).unwrap()
    }

    /// A hall whose scene holds a teleport point to another board (ADR 0121
    /// item 21, *across boards*), as Obsidian lays a canvas out.
    pub fn hall(far: &str) -> String {
        verso_core::canvas::Canvas::parse(&format!(
            "{{\n\t\"nodes\":[\n\t\t{{\"id\":\"s\",\"type\":\"group\",\"x\":0,\"y\":0,\"width\":700,\"height\":700,\"verso\":{{\"scene\":{{\"version\":1,\"teleports\":[{{\"id\":\"p1\",\"at\":[105,105],\"to\":\"q1\",\"board\":\"{far}\"}},{{\"id\":\"p2\",\"at\":[35,35],\"to\":\"p3\"}}]}}}}}},\n\t\t{{\"id\":\"n\",\"type\":\"text\",\"text\":\"ver [[Liga]]\",\"x\":0,\"y\":800,\"width\":200,\"height\":60}}\n\t],\n\t\"edges\":[]\n}}"
        ))
        .unwrap()
        .write()
    }

    /// A cellar whose scene plays `ambience` and has a positional source
    /// playing `source`, as Obsidian lays a canvas out.
    pub fn cellar(ambience: &str, source: &str) -> String {
        verso_core::canvas::Canvas::parse(&format!(
            "{{\n\t\"nodes\":[\n\t\t{{\"id\":\"s\",\"type\":\"group\",\"x\":0,\"y\":0,\"width\":700,\"height\":700,\"verso\":{{\"scene\":{{\"version\":1,\"sound\":{{\"src\":\"{ambience}\",\"loop\":true,\"volume\":70}},\"sounds\":[{{\"id\":\"f\",\"x\":10,\"y\":20,\"radius\":30,\"src\":\"{source}\",\"volume\":90}},{{\"id\":\"g\",\"x\":40,\"y\":20,\"radius\":30,\"src\":\"Sons/vento.mp3\"}}]}}}}}}\n\t],\n\t\"edges\":[]\n}}"
        ))
        .unwrap()
        .write()
    }
}
use support::*;

/// As Obsidian 1.13.7 writes a canvas: tabs, one node per line, no final
/// newline.
const BOARD: &str = "{\n\t\"nodes\":[\n\t\t{\"id\":\"a\",\"x\":0,\"y\":0,\"width\":400,\"height\":400,\"type\":\"file\",\"file\":\"Barão.md\",\"verso-extra\":1},\n\t\t{\"id\":\"b\",\"x\":500,\"y\":0,\"width\":250,\"height\":60,\"type\":\"text\",\"text\":\"ver [[Barão]] no porão\"}\n\t],\n\t\"edges\":[\n\t\t{\"id\":\"e\",\"fromNode\":\"a\",\"toNode\":\"b\"}\n\t],\n\t\"verso\":{\n\t\t\"version\":1,\n\t\t\"drawing\":[]\n\t}\n}";

#[test]
fn a_canvas_is_indexed_and_opening_it_writes_nothing() {
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let _n = file(vault.path(), "Barão.md", "# Barão\n");
    let _b = file(vault.path(), "Quadro.canvas", BOARD);
    let mut ws = Workspace::open(vault.path(), Some(config.path())).unwrap();
    ws.index().unwrap();
    let back = ws.backlinks("Barão").unwrap().unwrap();
    assert_eq!(back.len(), 2);
    assert!(back.iter().all(|b| b.from == "Quadro.canvas"));
    assert_eq!(ws.notes().unwrap(), vec!["Barão.md"]);
    assert_eq!(ws.search("porão", 10).unwrap().len(), 1);
    let read = ws.read_text("Quadro.canvas").unwrap();
    assert_eq!(read.text, BOARD);
    assert_eq!(on_disk(vault.path(), "Quadro.canvas"), BOARD);
    // A second run finds the canvas unchanged.
    let again = ws.index().unwrap();
    assert!(again.changed.is_empty());
}

#[test]
fn a_save_changes_only_what_changed() {
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let _n = file(vault.path(), "Barão.md", "# Barão\n");
    let _b = file(vault.path(), "Quadro.canvas", BOARD);
    let mut ws = Workspace::open(vault.path(), Some(config.path())).unwrap();
    ws.index().unwrap();
    let read = ws.read_text("Quadro.canvas").unwrap();
    // What the window sends: node b moved (and not rounded), keys in its
    // own order, the unknown field carried over, a stroke drawn.
    let json = r#"{"nodes":[{"id":"a","type":"file","file":"Barão.md","verso-extra":1,"x":0,"y":0,"width":400,"height":400},{"id":"b","type":"text","text":"ver [[Barão]] no porão","x":520.6,"y":0,"width":250,"height":60}],"edges":[{"id":"e","fromNode":"a","toNode":"b"}],"verso":{"version":1,"drawing":[{"id":"s","type":"freedraw","points":[[0,0],[3,4]]}]}}"#;
    let saved = ws
        .write_board("Quadro.canvas", json, &read.revision)
        .unwrap();
    let expected = BOARD
        .replace("\"x\":500", "\"x\":521")
        .replace(
            "\"drawing\":[]",
            "\"drawing\":[\n\t\t\t{\n\t\t\t\t\"id\":\"s\",\n\t\t\t\t\"type\":\"freedraw\",\n\t\t\t\t\"points\":[\n\t\t\t\t\t[0,0],\n\t\t\t\t\t[3,4]\n\t\t\t\t]\n\t\t\t}\n\t\t]",
        );
    assert_eq!(saved.text, expected);
    assert_eq!(on_disk(vault.path(), "Quadro.canvas"), expected);
    // The revision read before the save is spent: invariant 11.
    let stale = ws.write_board("Quadro.canvas", json, &read.revision);
    assert!(matches!(stale, Err(CoreError::Write(_))));
    let edited = json.replace("520.6", "900");
    assert!(matches!(
        ws.write_board("Quadro.canvas", &edited, &read.revision),
        Err(CoreError::Write(_))
    ));
    // Not JSON: refused, the text view is where it gets fixed.
    assert!(matches!(
        ws.write_board("Quadro.canvas", "{", &saved.revision),
        Err(CoreError::NotCanvas)
    ));
}

#[test]
fn a_rename_points_the_canvas_at_the_new_path() {
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let _n = file(vault.path(), "Barão.md", "# Barão\n");
    let _b = file(vault.path(), "Quadro.canvas", BOARD);
    let mut ws = Workspace::open(vault.path(), Some(config.path())).unwrap();
    ws.index().unwrap();
    let renamed = ws.rename_note("Barão", "npcs/Barão Vermelho").unwrap();
    assert_eq!(renamed.rewrites.len(), 1);
    let w = &renamed.rewrites[0];
    assert_eq!(w.path, "Quadro.canvas");
    assert_eq!(
        w.after,
        BOARD
            .replace(
                "\"file\":\"Barão.md\"",
                "\"file\":\"npcs/Barão Vermelho.md\""
            )
            .replace("[[Barão]]", "[[Barão Vermelho]]")
    );
    ws.write_text(&w.path, &w.after, &w.revision).unwrap();
    let back = ws.backlinks("npcs/Barão Vermelho").unwrap().unwrap();
    assert_eq!(back.len(), 2);
    // By its name too, as a link names it: the command line's `backlinks`.
    assert_eq!(ws.backlinks("Barão Vermelho").unwrap().unwrap().len(), 2);
    assert_eq!(ws.backlinks("barão vermelho.md").unwrap().unwrap().len(), 2);
    assert_eq!(ws.backlinks("Ninguém").unwrap(), None);
}

#[test]
fn a_move_under_the_same_name_points_the_card_at_the_new_path() {
    // A card's `file` is a path from the root (ADR 0057, decided on
    // 2026-10-01): moved into a folder under the same name, the note is no
    // longer where the card says, so the card is pointed at it. The text
    // card's `[[Barão]]` still reaches it by name and stays as written.
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let _n = file(vault.path(), "Barão.md", "# Barão\n");
    let _b = file(vault.path(), "Quadro.canvas", BOARD);
    let mut ws = Workspace::open(vault.path(), Some(config.path())).unwrap();
    ws.index().unwrap();
    let moved = ws.rename_note("Barão", "npcs/Barão").unwrap();
    assert_eq!(moved.rewrites.len(), 1);
    let w = &moved.rewrites[0];
    assert_eq!(
        w.after,
        BOARD.replace("\"file\":\"Barão.md\"", "\"file\":\"npcs/Barão.md\"")
    );
    ws.write_text(&w.path, &w.after, &w.revision).unwrap();
    assert_eq!(ws.backlinks("npcs/Barão").unwrap().unwrap().len(), 2);
}

#[test]
fn a_card_whose_path_is_gone_links_to_nothing() {
    // The card says `Barão.md`, at the root; the only Barão is in `npcs/`.
    // The text card's `[[Barão]]` reaches it by name; the card does not.
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let npcs = Builder::new()
        .prefix("npcs")
        .rand_bytes(0)
        .tempdir_in(vault.path())
        .unwrap();
    let _n = file(npcs.path(), "Barão.md", "# Barão\n");
    let _b = file(vault.path(), "Quadro.canvas", BOARD);
    let mut ws = Workspace::open(vault.path(), Some(config.path())).unwrap();
    ws.index().unwrap();
    let back = ws.backlinks("npcs/Barão").unwrap().unwrap();
    assert_eq!(back.len(), 1);
    assert!(!back[0].embed);
}

#[test]
fn a_note_named_like_a_board_is_found_without_its_md() {
    // `Plano.canvas.md` is a note; with no board `Plano.canvas`, a reader
    // asking for `Plano.canvas` means the note.
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let _n = file(vault.path(), "Plano.canvas.md", "# Plano\n[[Barão]]\n");
    let _b = file(vault.path(), "Barão.md", "# Barão\n");
    let mut ws = Workspace::open(vault.path(), Some(config.path())).unwrap();
    ws.index().unwrap();
    assert_eq!(ws.source_key("Plano.canvas").unwrap(), "Plano.canvas.md");
    assert_eq!(ws.links("Plano.canvas").unwrap().unwrap().len(), 1);
    // A board of that path wins.
    let _c = file(vault.path(), "Quadro.canvas", BOARD);
    ws.index().unwrap();
    assert_eq!(ws.source_key("Quadro.canvas").unwrap(), "Quadro.canvas");
}

#[test]
fn moving_the_canvas_keeps_links_to_it() {
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let _n = file(vault.path(), "Liga.md", "Ver ![[Quadro.canvas]]\n");
    let _b = file(vault.path(), "Quadro.canvas", BOARD);
    let mut ws = Workspace::open(vault.path(), Some(config.path())).unwrap();
    ws.index().unwrap();
    let renamed = ws.rename_entry("Quadro.canvas", "Mesa.canvas").unwrap();
    assert_eq!(renamed.rewrites.len(), 1);
    assert_eq!(renamed.rewrites[0].after, "Ver ![[Mesa.canvas]]\n");
}

#[test]
fn a_typed_relation_follows_a_rename() {
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let _n = file(vault.path(), "Barão.md", "# Barão\n");
    let _a = file(
        vault.path(),
        "Aliada.md",
        "---\naliado: \"[[Barão]]\"\ninimigos:\n  - \"[[Barão]]\"\n---\n# Aliada\n",
    );
    let mut ws = Workspace::open(vault.path(), Some(config.path())).unwrap();
    ws.index().unwrap();
    assert_eq!(ws.backlinks("Barão").unwrap().unwrap().len(), 2);
    let renamed = ws.rename_note("Barão", "Conde").unwrap();
    assert_eq!(
        renamed.rewrites[0].after,
        "---\naliado: \"[[Conde]]\"\ninimigos:\n  - \"[[Conde]]\"\n---\n# Aliada\n"
    );
}

#[test]
fn a_new_board_is_indexed_when_created() {
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let _n = file(vault.path(), "Barão.md", "# Barão\n");
    let mut ws = Workspace::open(vault.path(), Some(config.path())).unwrap();
    ws.index().unwrap();
    ws.create_file("Novo.canvas", BOARD.as_bytes()).unwrap();
    assert_eq!(ws.backlinks("Barão").unwrap().unwrap().len(), 2);
}

#[test]
fn a_teleport_point_follows_its_far_board_renamed_or_moved() {
    // DECIDED 2026-11-21 by the maintainer: a point leading to another
    // board follows that board's rename or move like every link; only the
    // point's `board` changes, the rest of the file keeps its bytes.
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let _h = file(vault.path(), "Salão.canvas", &hall("Torre.canvas"));
    let _t = file(vault.path(), "Torre.canvas", "{\"nodes\":[],\"edges\":[]}");
    let mut ws = Workspace::open(vault.path(), Some(config.path())).unwrap();
    ws.index().unwrap();
    let renamed = ws
        .rename_entry("Torre.canvas", "Torre alta.canvas")
        .unwrap();
    assert_eq!(renamed.rewrites.len(), 1, "{:?}", renamed.rewrites);
    let w = &renamed.rewrites[0];
    assert_eq!(w.path, "Salão.canvas");
    assert_eq!(w.after, hall("Torre alta.canvas"));
    ws.write_text(&w.path, &w.after, &w.revision).unwrap();
    // Moved into a folder: the whole path from the root.
    ws.create_folder("andares").unwrap();
    let moved = ws
        .rename_entry("Torre alta.canvas", "andares/Torre alta.canvas")
        .unwrap();
    assert_eq!(moved.rewrites.len(), 1);
    assert_eq!(moved.rewrites[0].after, hall("andares/Torre alta.canvas"));
    ws.write_text(
        &moved.rewrites[0].path,
        &moved.rewrites[0].after,
        &moved.rewrites[0].revision,
    )
    .unwrap();
    // The folder that holds it renamed: the point follows again.
    let folder = ws.rename_entry("andares", "pisos").unwrap();
    assert_eq!(folder.rewrites.len(), 1, "{:?}", folder.rewrites);
    assert_eq!(folder.rewrites[0].after, hall("pisos/Torre alta.canvas"));
}

#[test]
fn a_teleport_point_to_another_board_is_left_alone_by_other_moves() {
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let _h = file(vault.path(), "Salão.canvas", &hall("Torre.canvas"));
    let _t = file(vault.path(), "Torre.canvas", "{\"nodes\":[],\"edges\":[]}");
    let _o = file(vault.path(), "Outro.canvas", "{\"nodes\":[],\"edges\":[]}");
    let _n = file(vault.path(), "Liga.md", "# Liga\n");
    // A broken board with no point: nothing of any move (Fable 2026-11-22
    // server M5), never parsed nor listed as skipped.
    let _q = file(vault.path(), "Quebrado.canvas", "{ não é json");
    let mut ws = Workspace::open(vault.path(), Some(config.path())).unwrap();
    ws.index().unwrap();
    // Another board renamed: nothing of the hall changes.
    let other = ws.rename_entry("Outro.canvas", "Mais.canvas").unwrap();
    assert!(other.rewrites.is_empty(), "{:?}", other.rewrites);
    assert!(other.skipped.is_empty(), "{:?}", other.skipped);
    assert!(other.warnings.is_empty(), "{:?}", other.warnings);
    // The far board itself renamed: the hall follows, the broken board
    // still says nothing.
    let far = ws.rename_entry("Torre.canvas", "Torre2.canvas").unwrap();
    assert_eq!(far.rewrites.len(), 1, "{:?}", far.rewrites);
    assert!(far.skipped.is_empty() && far.warnings.is_empty(), "{far:?}");
    // (Not written: the hall still names Torre.canvas, which comes back.)
    ws.rename_entry("Torre2.canvas", "Torre.canvas").unwrap();
    // A note renamed: only its own link in the hall's text card.
    let note = ws.rename_note("Liga", "Aliança").unwrap();
    assert_eq!(note.rewrites.len(), 1);
    assert_eq!(
        note.rewrites[0].after,
        hall("Torre.canvas").replace("[[Liga]]", "[[Aliança]]")
    );
    // Opening the hall rewrote nothing (invariant 7).
    assert_eq!(on_disk(vault.path(), "Salão.canvas"), hall("Torre.canvas"));
}

/// A scene's ambience and its positional sources follow their file renamed
/// or moved, or the folder that holds it (Atlas bug hunt 2026-12-03: they
/// kept the old path and played nothing), and a playlist note renamed: only
/// those `src` change, the rest of the board keeps its bytes.
#[test]
fn a_scenes_sounds_follow_their_files_renamed_or_moved() {
    let vault = tempfile::tempdir().unwrap();
    let config = tempfile::tempdir().unwrap();
    let mut ws = Workspace::open(vault.path(), Some(config.path())).unwrap();
    ws.create_folder("Sons").unwrap();
    for f in ["dragao.mp3", "rugido.mp3", "vento.mp3"] {
        let _ = file(&vault.path().join("Sons"), f, "ID3").keep().unwrap();
    }
    let _l = file(vault.path(), "Lista.md", "![[Sons/vento.mp3]]\n");
    let _c = file(
        vault.path(),
        "Porão.canvas",
        &cellar("Sons/dragao.mp3", "Sons/rugido.mp3"),
    );
    ws.index().unwrap();
    // The ambience's file renamed.
    let r = ws
        .rename_entry("Sons/dragao.mp3", "Sons/dragão.mp3")
        .unwrap();
    assert_eq!(r.rewrites.len(), 1, "{:?}", r.rewrites);
    assert_eq!(
        r.rewrites[0].after,
        cellar("Sons/dragão.mp3", "Sons/rugido.mp3")
    );
    ws.write_text(
        &r.rewrites[0].path,
        &r.rewrites[0].after,
        &r.rewrites[0].revision,
    )
    .unwrap();
    // The folder that holds them all: every `src`.
    let r = ws.rename_entry("Sons", "Áudio").unwrap();
    for w in r.rewrites.iter().filter(|w| w.path != "Porão.canvas") {
        ws.write_text(&w.path, &w.after, &w.revision).unwrap();
    }
    let board = r
        .rewrites
        .iter()
        .find(|w| w.path == "Porão.canvas")
        .unwrap_or_else(|| panic!("{:?}", r.rewrites));
    assert_eq!(
        board.after,
        cellar("Áudio/dragão.mp3", "Áudio/rugido.mp3").replace("Sons/vento.mp3", "Áudio/vento.mp3")
    );
    ws.write_text(&board.path, &board.after, &board.revision)
        .unwrap();
    // A playlist note as the ambience, renamed.
    let text = on_disk(vault.path(), "Porão.canvas");
    let revision = ws.read_text("Porão.canvas").unwrap().revision;
    ws.write_text(
        "Porão.canvas",
        &text.replace("Áudio/dragão.mp3", "Lista.md"),
        &revision,
    )
    .unwrap();
    ws.index().unwrap();
    let r = ws.rename_note("Lista", "Trilha").unwrap();
    let board = r
        .rewrites
        .iter()
        .find(|w| w.path == "Porão.canvas")
        .unwrap_or_else(|| panic!("{:?}", r.rewrites));
    assert!(
        board.after.contains("\"src\":\"Trilha.md\""),
        "{}",
        board.after
    );
    assert!(!board.after.contains("Lista.md"), "{}", board.after);
}
