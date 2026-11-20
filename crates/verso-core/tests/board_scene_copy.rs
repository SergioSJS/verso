// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A scene copied whole (ADR 0121, scene copy and paste, 2026-11-19): what a
//! player is served of the copy. Excalidraw copies a scene's frame and its
//! children with new ids and its record verbatim; the fog items, drawn
//! elements of their own that name the scene (`of`), stay behind. A copy of
//! a fogged scene must never be served more than its original: its record
//! says it was painted (`verso.scene.fogged`), and with no item of its own
//! it is covered whole (fails closed). The window brings the items along
//! and points them at the copy (`app/ui/src/board/sceneCopy.ts`); then the
//! copy is served as the original is.

use serde_json::{Value, json};
use verso_core::board_sight::{
    Class, entries_of_canvas, see, see_own, shape_canvas, shape_canvas_own,
};
use verso_core::canvas_secret::project;

/// A scene's record, as the original's and the copy's.
fn record(fogged: bool) -> Value {
    let mut s = json!({ "version": 1, "map": "m", "grid": { "type": "square", "size": 50 },
        "walls": { "version": 1, "list": [{ "id": "w1", "line": [0, 300, 800, 300] }] } });
    if fogged {
        s["fogged"] = json!(true);
    }
    s
}

/// A fog item of `of`.
fn item(id: &str, of: &str, n: i64, op: Value) -> Value {
    json!({ "id": id, "type": "rectangle", "x": 0, "y": 0, "width": 8, "height": 8, "version": 1, "versionNonce": 3,
        "locked": true, "opacity": 0, "strokeColor": "transparent", "backgroundColor": "transparent",
        "customData": { "verso": { "fog": { "of": of, "n": n, "op": op } } } })
}

/// The original "s" at (0, 0), covered whole by its fog; its copy "c" at
/// (1000, 0) with its own map card, a card and a token, as a paste leaves
/// them (the copy's map still named as the original's: the record is
/// verbatim); `fog` the drawn elements.
fn board(fogged: bool, fog: &[Value]) -> Value {
    let mut copy = record(fogged);
    copy["map"] = json!("m");
    json!({
        "nodes": [
            { "id": "s", "type": "group", "x": 0, "y": 0, "width": 800, "height": 600, "label": "Cripta", "verso": { "scene": record(fogged) } },
            { "id": "m", "type": "file", "file": "zqmapa.png", "x": 0, "y": 0, "width": 800, "height": 600 },
            { "id": "card", "type": "text", "text": "zqcard", "x": 100, "y": 100, "width": 100, "height": 60 },
            { "id": "orc", "type": "file", "file": "Orc.md", "x": 650, "y": 400, "width": 50, "height": 50, "verso": { "token": { "size": 1, "name": "zqorc" } } },
            { "id": "c", "type": "group", "x": 1000, "y": 0, "width": 800, "height": 600, "label": "Cripta", "verso": { "scene": copy } },
            { "id": "mc", "type": "file", "file": "zqcopymap.png", "x": 1000, "y": 0, "width": 800, "height": 600 },
            { "id": "cardc", "type": "text", "text": "zqcopycard", "x": 1100, "y": 100, "width": 100, "height": 60 },
            { "id": "orcc", "type": "file", "file": "Orc.md", "x": 1650, "y": 400, "width": 50, "height": 50, "verso": { "token": { "size": 1, "name": "zqcopyorc" } } }
        ],
        "edges": [],
        "verso": { "version": 1, "drawing": fog }
    })
}

const COPY: [&str; 3] = ["zqcopymap", "zqcopycard", "zqcopyorc"];
const ORIGINAL: [&str; 3] = ["zqmapa", "zqcard", "zqorc"];

/// Every read a player or a reader has of the board: the room, the
/// player's file, the plain projection, a reader's projection.
fn reads(canvas: &Value) -> Vec<(&'static str, String)> {
    let room = entries_of_canvas(canvas);
    let mine = |n: &str| n == "Ana.md";
    let own = see_own(&room, &|_| None, &mine);
    let plain = see(&room, &|_| None);
    vec![
        ("the room, her eyes", own.shown.values().cloned().collect()),
        ("the room, no eyes", plain.shown.values().cloned().collect()),
        (
            "her file",
            shape_canvas_own(canvas, &|_| None, &mine).to_string(),
        ),
        (
            "the plain file",
            shape_canvas(canvas, &|_| None).to_string(),
        ),
        (
            "a reader",
            project(&serde_json::to_string(canvas).unwrap_or_default()).into_owned(),
        ),
    ]
}

/// The canary of the leak (BLOCKING, the audit of 2026-11-19 §2.1): a copy
/// of a covered scene, its items left behind, serves nothing of its own.
#[test]
fn a_copy_of_a_covered_scene_without_its_fog_serves_nothing() {
    let canvas = board(true, &[item("zqfog1", "s", 1, json!(["all", "cover"]))]);
    for (what, out) in reads(&canvas) {
        for word in COPY.iter().chain(ORIGINAL.iter()) {
            assert!(!out.contains(word), "{word} in {what}: {out}");
        }
    }
    let sight = see(&entries_of_canvas(&canvas), &|_| None);
    for id in ["mc", "cardc", "orcc"] {
        assert_eq!(sight.class.get(id), Some(&Class::Gone), "{id}");
    }
}

/// Fails closed even when the original was revealed whole: the copy cannot
/// know what its items were, so it is covered until the window brings them
/// or the game master paints it.
#[test]
fn a_copy_of_a_revealed_scene_without_its_fog_is_covered_too() {
    let canvas = board(
        true,
        &[
            item("zqfog1", "s", 1, json!(["all", "cover"])),
            item("zqfog2", "s", 2, json!(["all", "reveal"])),
        ],
    );
    for (what, out) in reads(&canvas) {
        for word in COPY {
            assert!(!out.contains(word), "{word} in {what}: {out}");
        }
        assert!(
            out.contains("zqcard"),
            "the revealed original in {what}: {out}"
        );
    }
}

/// The window's fix: the items brought along and pointed at the copy. The
/// copy is then served exactly as its original is.
#[test]
fn a_copy_with_its_fog_brought_along_is_served_as_the_original() {
    let half = json!(["rect", "cover", 400, 0, 400, 600]);
    let canvas = board(
        true,
        &[
            item("zqfog1", "s", 1, half.clone()),
            item("zqfog9", "c", 1, half),
        ],
    );
    let sight = see(&entries_of_canvas(&canvas), &|_| None);
    for (a, b) in [("card", "cardc"), ("orc", "orcc"), ("m", "mc")] {
        assert_eq!(sight.class.get(a), sight.class.get(b), "{a} and {b}");
    }
    assert_eq!(sight.class.get("cardc"), Some(&Class::Open));
    assert_eq!(sight.class.get("orcc"), Some(&Class::Gone));
}

/// A scene that was never painted (no mark, no item) is a plain scene: its
/// copy is served as it is, as before.
#[test]
fn a_copy_of_a_scene_never_painted_is_served_as_before() {
    let canvas = board(false, &[]);
    for (what, out) in reads(&canvas) {
        for word in ["zqcopycard", "zqcard"] {
            assert!(out.contains(word), "{word} missing in {what}: {out}");
        }
    }
}

/// The mark with a deleted item only (an undo, a rectangle that dropped
/// it): no live item, so covered whole.
#[test]
fn a_painted_scene_whose_items_are_all_deleted_is_covered() {
    let mut gone = item("zqfog1", "c", 1, json!(["all", "reveal"]));
    gone["isDeleted"] = json!(true);
    let canvas = board(
        true,
        &[item("zqfog0", "s", 1, json!(["all", "reveal"])), gone],
    );
    for (what, out) in reads(&canvas) {
        assert!(!out.contains("zqcopycard"), "in {what}: {out}");
        assert!(out.contains("zqcard"), "in {what}: {out}");
    }
}

/// The gate of 2026-11-19 (B2), a scene painted before its record said so:
/// its fog items name it, but its record has no mark (`fogged`), and a copy
/// of its node made outside the window (Obsidian, an older client) has
/// neither the mark nor an item. The copy's record is verbatim, so it still
/// names its original's map: a scene with no item of its own that names
/// the map of a scene with fog items is covered whole (fails closed), with
/// no change to the file.
#[test]
fn a_copy_of_a_scene_painted_before_its_mark_serves_nothing() {
    let canvas = board(false, &[item("zqfog1", "s", 1, json!(["all", "cover"]))]);
    for (what, out) in reads(&canvas) {
        for word in COPY.iter().chain(ORIGINAL.iter()) {
            assert!(!out.contains(word), "{word} in {what}: {out}");
        }
    }
    let sight = see(&entries_of_canvas(&canvas), &|_| None);
    for id in ["mc", "cardc", "orcc"] {
        assert_eq!(sight.class.get(id), Some(&Class::Gone), "{id}");
    }
}

/// The same, its original revealed whole: the copy cannot know what its
/// items were, so it is covered; the original is served as it is.
#[test]
fn a_copy_of_a_revealed_scene_painted_before_its_mark_is_covered_too() {
    let canvas = board(
        false,
        &[
            item("zqfog1", "s", 1, json!(["all", "cover"])),
            item("zqfog2", "s", 2, json!(["all", "reveal"])),
        ],
    );
    for (what, out) in reads(&canvas) {
        for word in COPY {
            assert!(!out.contains(word), "{word} in {what}: {out}");
        }
        assert!(
            out.contains("zqcard"),
            "the revealed original in {what}: {out}"
        );
    }
}

/// Two scenes of their own maps, one painted before its mark and one never
/// painted: the plain one is served as before (the rule is the map named
/// twice, never "some scene of the board is painted").
#[test]
fn a_plain_scene_beside_one_painted_before_its_mark_is_served_as_before() {
    let mut canvas = board(false, &[item("zqfog1", "s", 1, json!(["all", "cover"]))]);
    canvas["nodes"][4]["verso"]["scene"]["map"] = json!("mc");
    for (what, out) in reads(&canvas) {
        assert!(
            out.contains("zqcopycard"),
            "the plain scene in {what}: {out}"
        );
        assert!(
            !out.contains("zqcard\""),
            "the covered one in {what}: {out}"
        );
    }
}

/// The copy alone, as a board of its own or with its original cut away:
/// its record verbatim (unmarked, naming the original's map "m", which is
/// not on the board), its own map card "mc", a card and a token; `fog` the
/// drawn elements; `map` false for a scene with no map.
fn copy_alone(map: bool, fog: &[Value]) -> Value {
    let mut copy = record(false);
    if !map {
        copy.as_object_mut().map(|o| o.remove("map"));
    }
    let mut nodes = vec![
        json!({ "id": "c", "type": "group", "x": 1000, "y": 0, "width": 800, "height": 600, "label": "Cripta", "verso": { "scene": copy } }),
        json!({ "id": "cardc", "type": "text", "text": "zqcopycard", "x": 1100, "y": 100, "width": 100, "height": 60 }),
        json!({ "id": "orcc", "type": "file", "file": "Orc.md", "x": 1650, "y": 400, "width": 50, "height": 50, "verso": { "token": { "size": 1, "name": "zqcopyorc" } } }),
    ];
    if map {
        nodes.insert(1, json!({ "id": "mc", "type": "file", "file": "zqcopymap.png", "x": 1000, "y": 0, "width": 800, "height": 600 }));
    }
    json!({ "nodes": nodes, "edges": [], "verso": { "version": 1, "drawing": fog } })
}

fn serves_nothing_of_the_copy(canvas: &Value, words: &[&str]) {
    for (what, out) in reads(canvas) {
        for word in words {
            assert!(!out.contains(word), "{word} in {what}: {out}");
        }
    }
}

/// The gate of 2026-11-19 (c), B2 a: a scene painted before its mark,
/// copied in Obsidian and pasted into ANOTHER board. That board has no item
/// at all; the copy's record still names its original's map, which is not
/// there (Obsidian gives a pasted node a new id): covered whole.
#[test]
fn a_copy_pasted_into_another_board_serves_nothing() {
    serves_nothing_of_the_copy(&copy_alone(true, &[]), &COPY);
}

/// The same, cut and pasted in Obsidian in its own board: the original's
/// node is gone, its items stay, naming it; the copy names the map that
/// went with the cut.
#[test]
fn a_scene_cut_and_pasted_outside_the_window_serves_nothing() {
    let canvas = copy_alone(true, &[item("zqfog1", "s", 1, json!(["all", "reveal"]))]);
    serves_nothing_of_the_copy(&canvas, &COPY);
}

/// A scene with no map, cut and pasted in Obsidian: its items stay behind
/// naming a scene that is not on the board; a scene with no map and no
/// item of its own is covered whole while such items are there.
#[test]
fn a_mapless_scene_cut_and_pasted_outside_the_window_serves_nothing() {
    let canvas = copy_alone(false, &[item("zqfog1", "s", 1, json!(["all", "reveal"]))]);
    serves_nothing_of_the_copy(&canvas, &["zqcopycard", "zqcopyorc"]);
}

/// A scene with no map, copied in Obsidian in its own board, the original
/// there: no map to name, but its record is the original's, verbatim.
#[test]
fn a_mapless_copy_beside_its_painted_original_serves_nothing() {
    let mut canvas = board(false, &[item("zqfog1", "s", 1, json!(["all", "reveal"]))]);
    for i in [0, 4] {
        canvas["nodes"][i]["verso"]["scene"]
            .as_object_mut()
            .map(|o| o.remove("map"));
    }
    // The original was marked by the window's next write since; the copy
    // was made before.
    canvas["nodes"][0]["verso"]["scene"]["fogged"] = json!(true);
    for (what, out) in reads(&canvas) {
        for word in ["zqcopycard", "zqcopyorc"] {
            assert!(!out.contains(word), "{word} in {what}: {out}");
        }
        assert!(
            out.contains("zqcard"),
            "the revealed original in {what}: {out}"
        );
    }
}

/// The rules stay narrow: beside stray items, a scene with its own map on
/// the board, never painted, is served as before; and so is a mapless
/// scene whose record is not a painted one's.
#[test]
fn plain_scenes_beside_stray_items_or_a_mapless_painted_one_are_served() {
    let mut canvas = board(false, &[item("zqfog1", "gone", 1, json!(["all", "cover"]))]);
    canvas["nodes"][0]["verso"]["scene"]["map"] = json!("m");
    canvas["nodes"][4]["verso"]["scene"]["map"] = json!("mc");
    for (what, out) in reads(&canvas) {
        assert!(
            out.contains("zqcopycard"),
            "the plain scene in {what}: {out}"
        );
        assert!(out.contains("zqcard\""), "the plain scene in {what}: {out}");
    }
    let mut canvas = board(false, &[item("zqfog1", "s", 1, json!(["all", "reveal"]))]);
    canvas["nodes"][0]["verso"]["scene"]
        .as_object_mut()
        .map(|o| o.remove("map"));
    canvas["nodes"][4]["verso"]["scene"] =
        json!({ "version": 1, "grid": { "type": "square", "size": 70 } });
    for (what, out) in reads(&canvas) {
        assert!(
            out.contains("zqcopycard"),
            "the plain scene in {what}: {out}"
        );
    }
}

/// Watabou's two pictures (item 9), the gate of 2026-11-19 (c), B2 b: the
/// scene names a players' picture, so its map (the game master's picture,
/// with the secret rooms) is never served a player, fog or none. A copy of
/// the scene made outside the window names the original's map; its own map
/// card has a new id and names the same picture file: withheld by the
/// file, not by the node's id.
#[test]
fn a_copy_of_a_scene_with_a_players_picture_never_serves_the_game_masters() {
    let mut canvas = board(false, &[]);
    for i in [0, 4] {
        canvas["nodes"][i]["verso"]["scene"]["players"] = json!("zqjogadores.png");
    }
    canvas["nodes"][1]["file"] = json!("zqsegredo.png");
    canvas["nodes"][5]["file"] = json!("zqsegredo.png");
    for (what, out) in reads(&canvas) {
        assert!(
            !out.contains("zqsegredo"),
            "the game master's picture in {what}: {out}"
        );
        assert!(
            out.contains("zqcopycard"),
            "the copy's card is no secret, in {what}: {out}"
        );
    }
    let sight = see(&entries_of_canvas(&canvas), &|_| None);
    for id in ["m", "mc"] {
        assert_eq!(sight.class.get(id), Some(&Class::Gone), "{id}");
    }
}

/// The same pasted into another board: its record names a players'
/// picture and a map that is not there; covered whole, its map card too.
#[test]
fn a_copy_with_a_players_picture_in_another_board_serves_nothing() {
    let mut canvas = copy_alone(true, &[]);
    canvas["nodes"][0]["verso"]["scene"]["players"] = json!("zqjogadores.png");
    canvas["nodes"][1]["file"] = json!("zqsegredo.png");
    serves_nothing_of_the_copy(&canvas, &["zqsegredo", "zqcopycard", "zqcopyorc"]);
}
