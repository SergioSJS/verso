// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Players' annotations inside a scene as the room's check and the file
//! laid over see them (ADR 0121 T10b), pure; and the check of one
//! annotation measured at 4,000 walls (a measured size, not a bound: ADR 0121 Q19).

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};
use verso_core::board_move::{PAUSED, Play};

use super::*;
use crate::board_moves::Moves;
use crate::board_sight::{GM_KEYS, INSIDE, OUTSIDE_SIGHT, Op, check_with, see};

const ANA: &str = "acc-ana";
const BIA: &str = "acc-bia";

/// The name the server knows each account by (an area's `who`).
fn name_of(account: &str) -> &'static str {
    if account == ANA { "Ana" } else { "Bia" }
}

fn scene_with(walls: Value, side: i64, annotate: Option<bool>) -> Value {
    let mut sc = json!({ "version": 1, "grid": { "type": "square", "size": 70 }, "walls": walls });
    if annotate == Some(false) {
        sc["annotate"] = json!("off");
    }
    json!({ "id": "s", "type": "frame", "x": 0, "y": 0, "width": side, "height": side, "version": 1, "versionNonce": 1,
        "customData": { "canvas": { "id": "s", "type": "group", "x": 0, "y": 0, "width": side, "height": side,
            "verso": { "scene": sc } } } })
}

fn scene(annotate: Option<bool>) -> Value {
    scene_with(json!({ "version": 1, "segments": [] }), 700, annotate)
}

fn map() -> Value {
    json!({ "id": "m", "type": "embeddable", "x": 0, "y": 0, "width": 700, "height": 700, "version": 1, "versionNonce": 1,
        "frameId": "s", "customData": { "canvas": { "id": "m", "type": "file", "file": "Cripta.png",
            "x": 0, "y": 0, "width": 700, "height": 700, "verso": { "map": true } } } })
}

fn stroke(id: &str, x: i64, version: i64, by: Option<&str>) -> Value {
    let mut v = json!({ "id": id, "type": "freedraw", "x": x, "y": 100, "width": 40, "height": 30,
        "points": [[0, 0], [20, 15], [40, 30]], "version": version, "versionNonce": version });
    if let Some(a) = by {
        v["customData"] = json!({ "verso": { "by": a } });
    }
    v
}

fn card(id: &str, kind: &str, file: Option<&str>, version: i64) -> Value {
    let mut n = json!({ "id": id, "type": kind, "x": 100, "y": 400, "width": 200, "height": 100 });
    match file {
        Some(f) => n["file"] = json!(f),
        None => n["text"] = json!("lembrar da porta"),
    }
    json!({ "id": id, "type": "embeddable", "x": 100, "y": 400, "width": 200, "height": 100,
        "version": version, "versionNonce": version, "link": "https://verso.invalid/board-node",
        "customData": { "canvas": n } })
}

fn key(v: &Value) -> String {
    format!(
        "{}\n{}\n{}",
        v["id"].as_str().unwrap(),
        v["version"],
        v["versionNonce"]
    )
}

fn room(items: &[Value]) -> Entries {
    items.iter().map(|v| (key(v), v.to_string())).collect()
}

/// A player's edit judged by the room's check: `annotator` the account
/// whose annotations are judged (`None`: none, T10's refusal), `play` the
/// pause.
fn checked(
    r: &Entries,
    ops: &[Op],
    annotator: Option<&str>,
    play: &Play<'_>,
) -> Result<(), &'static str> {
    checked_as(r, ops, (annotator, false), play)
}

/// [`checked`], `own_only` saying whether the annotator only sees the board.
fn checked_as(
    r: &Entries,
    ops: &[Op],
    (annotator, own_only): (Option<&str>, bool),
    play: &Play<'_>,
) -> Result<(), &'static str> {
    let sight = see(r, &|f| (f == "Barão Zq.md").then(|| "locked".to_owned()));
    let disk = BTreeMap::new();
    let lenses: crate::board_sight::Lenses<'_> = (
        &|f| (f == "Barão Zq.md").then(|| "locked".to_owned()),
        &|f| f != "Barão Zq.md",
    );
    let taken = std::cell::RefCell::default();
    let a = annotator.map(|account| Annotator {
        account,
        name: Some(name_of(account)),
        own_only,
        taken: &taken,
    });
    let m = Moves {
        may_move: &|_| false,
        play,
        annotator: a.as_ref(),
        own: &|_| false,
        undos: None,
    };
    check_with(ops, r, &sight, &disk, lenses, Some(&m))
}

fn put(v: &Value) -> Op {
    Op::Put(key(v), v.to_string())
}

#[test]
fn a_player_adds_a_drawing_a_text_and_a_notes_card_and_nothing_else() {
    let r = room(&[scene(None), map()]);
    let f = Play::FILE;
    assert_eq!(
        checked(&r, &[put(&stroke("d", 100, 1, None))], Some(ANA), &f),
        Ok(())
    );
    let mut text = stroke("tx", 100, 1, None);
    text["type"] = json!("text");
    text["text"] = json!("porta trancada");
    assert_eq!(checked(&r, &[put(&text)], Some(ANA), &f), Ok(()));
    assert_eq!(
        checked(&r, &[put(&card("c", "text", None, 1))], Some(ANA), &f),
        Ok(())
    );
    assert_eq!(
        checked(
            &r,
            &[put(&card("c", "file", Some("Livre.md"), 1))],
            Some(ANA),
            &f
        ),
        Ok(())
    );
    // Not an annotation: a picture, a link, an image drawn, a group.
    for (what, v) in [
        (
            "a picture's card",
            card("c", "file", Some("Anexos/aberto.png"), 1),
        ),
        ("a link", {
            let mut l = card("c", "link", None, 1);
            l["customData"]["canvas"]["url"] = json!("https://example.org");
            l
        }),
        ("an image", {
            let mut i = stroke("i", 100, 1, None);
            i["type"] = json!("image");
            i
        }),
        ("a frame", {
            let mut i = stroke("i", 100, 1, None);
            i["type"] = json!("frame");
            i
        }),
    ] {
        assert_eq!(
            checked(&r, &[put(&v)], Some(ANA), &f),
            Err(NOT_AN_ANNOTATION),
            "{what}"
        );
    }
    // A card of a note she does not see: refused as anywhere on the board.
    assert_eq!(
        checked(
            &r,
            &[put(&card("c", "file", Some("Barão Zq.md"), 1))],
            Some(ANA),
            &f
        ),
        Err("a card of a file you do not see")
    );
    // Her author written by her window: a key only the server writes.
    assert_eq!(
        checked(&r, &[put(&stroke("d", 100, 1, Some(ANA)))], Some(ANA), &f),
        Err(GM_KEYS)
    );
    // No annotator (a share's window, one who only sees): T10's refusal.
    assert_eq!(
        checked(&r, &[put(&stroke("d", 100, 1, None))], None, &f),
        Err(INSIDE)
    );
    // The map, the game master's: not hers.
    let mut moved = map();
    moved["x"] = json!(5);
    moved["version"] = json!(2);
    moved["versionNonce"] = json!(2);
    assert_eq!(checked(&r, &[put(&moved)], Some(ANA), &f), Err(NOT_PLAYERS));
}

#[test]
fn any_player_changes_or_deletes_any_players_annotation_and_never_the_game_masters() {
    let r = room(&[
        scene(None),
        stroke("mine", 100, 1, Some(ANA)),
        stroke("hers", 300, 1, Some(BIA)),
        stroke("gm", 500, 1, None),
    ]);
    let f = Play::FILE;
    // Her own and Bia's, moved and deleted (served without their author:
    // laid back), by Ana: the players' annotations are free (T10c).
    for id in ["mine", "hers"] {
        let mut v = stroke(id, 160, 2, None);
        let del = Op::Del(format!("{id}\n1\n1"));
        assert_eq!(
            checked(&r, &[put(&v), del.clone()], Some(ANA), &f),
            Ok(()),
            "{id}"
        );
        v["isDeleted"] = json!(true);
        assert_eq!(checked(&r, &[put(&v), del], Some(ANA), &f), Ok(()), "{id}");
        assert_eq!(
            checked(&r, &[Op::Del(format!("{id}\n1\n1"))], Some(ANA), &f),
            Ok(()),
            "{id}"
        );
    }
    // The game master's: refused, moved, changed or deleted.
    let mut gm = stroke("gm", 200, 2, None);
    assert_eq!(checked(&r, &[put(&gm)], Some(ANA), &f), Err(NOT_PLAYERS));
    gm["isDeleted"] = json!(true);
    assert_eq!(checked(&r, &[put(&gm)], Some(BIA), &f), Err(NOT_PLAYERS));
    assert_eq!(
        checked(&r, &[Op::Del("gm\n1\n1".to_owned())], Some(ANA), &f),
        Err(NOT_PLAYERS)
    );
    // Ana's, by Bia: it keeps Ana as its author (laid back, never
    // re-stamped).
    let moved = stroke("mine", 330, 2, Some(ANA));
    let out = stamp_puts(
        vec![(key(&moved), moved.to_string())],
        &BTreeSet::from(["mine".to_owned()]),
        BIA,
    );
    let v: Value = serde_json::from_str(&out[0].1).unwrap();
    assert_eq!(author_of(&v), Some(ANA));
}

/// The maintainer, 2026-11-21 (ADR 0124 fork 3, on the server): one who
/// only sees the board changes or deletes only her own annotations; one who
/// edits it, any player's, as before (T10c).
#[test]
fn one_who_only_sees_the_board_changes_or_deletes_only_her_own() {
    let r = room(&[
        scene(None),
        stroke("anas", 100, 1, Some(ANA)),
        stroke("bias", 300, 1, Some(BIA)),
        stroke("gm", 500, 1, None),
    ]);
    let f = Play::FILE;
    let reader = |ops: &[Op]| checked_as(&r, ops, (Some(BIA), true), &f);
    // Ana's, moved, deleted, its entry taken away: refused.
    let mut v = stroke("anas", 160, 2, None);
    let del = Op::Del("anas\n1\n1".to_owned());
    assert_eq!(reader(&[put(&v), del.clone()]), Err(NOT_HER_OWN));
    v["isDeleted"] = json!(true);
    assert_eq!(reader(&[put(&v), del.clone()]), Err(NOT_HER_OWN));
    assert_eq!(reader(&[del]), Err(NOT_HER_OWN));
    // Her own, moved and deleted; a new one.
    let mut v = stroke("bias", 360, 2, None);
    let del = Op::Del("bias\n1\n1".to_owned());
    assert_eq!(reader(&[put(&v), del.clone()]), Ok(()));
    v["isDeleted"] = json!(true);
    assert_eq!(reader(&[put(&v), del]), Ok(()));
    assert_eq!(reader(&[put(&stroke("new", 200, 1, None))]), Ok(()));
    // The game master's, as before.
    assert_eq!(
        reader(&[put(&stroke("gm", 520, 2, None))]),
        Err(NOT_PLAYERS)
    );
    // Bia editing the board: Ana's is hers to change (T10c).
    assert_eq!(
        checked(&r, &[put(&stroke("anas", 160, 2, None))], Some(BIA), &f),
        Ok(())
    );
}

#[test]
fn the_pause_and_the_switch_refuse_every_annotation() {
    let paused = |_: &str| true;
    let play = Play {
        door: &|_, _| None,
        paused: &paused,
    };
    let r = room(&[scene(None), stroke("mine", 100, 1, Some(ANA))]);
    assert_eq!(
        checked(&r, &[put(&stroke("d", 100, 1, None))], Some(ANA), &play),
        Err(PAUSED)
    );
    assert_eq!(
        checked(&r, &[put(&stroke("mine", 120, 2, None))], Some(ANA), &play),
        Err(PAUSED)
    );
    // Off: T10's refusal, her own included; on again (no key): taken.
    let off = room(&[scene(Some(false)), stroke("mine", 100, 1, Some(ANA))]);
    let f = Play::FILE;
    for v in [stroke("d", 100, 1, None), stroke("mine", 120, 2, None)] {
        assert_eq!(checked(&off, &[put(&v)], Some(ANA), &f), Err(INSIDE));
    }
    let on = room(&[scene(Some(true))]);
    assert_eq!(
        checked(&on, &[put(&stroke("d", 100, 1, None))], Some(ANA), &f),
        Ok(())
    );
    // Outside every scene the switch says nothing: K.6 as before.
    assert_eq!(
        checked(&off, &[put(&stroke("far", 2000, 1, None))], Some(ANA), &f),
        Ok(())
    );
}

/// An item of the scene's painted fog: `op` over the scene `s`.
fn fog(id: &str, n: i64, op: Value) -> Value {
    json!({ "id": id, "type": "rectangle", "x": 0, "y": 0, "width": 8, "height": 8, "index": format!("c{n}"),
        "locked": true, "opacity": 0, "version": 1, "versionNonce": 1,
        "customData": { "verso": { "fog": { "of": "s", "n": n, "op": op } } } })
}

#[test]
fn an_annotation_reaching_into_the_fog_is_refused_as_outside_her_sight() {
    // The right half covered (the maintainer's test of 2026-11-18: her
    // stroke into the dark was refused with the room's generic words).
    let r = room(&[
        scene(None),
        map(),
        fog("zqfog", 1, json!(["rect", "cover", 400, 0, 300, 700])),
    ]);
    let f = Play::FILE;
    assert_eq!(
        checked(&r, &[put(&stroke("lit", 100, 1, None))], Some(ANA), &f),
        Ok(())
    );
    // Wholly in the fog, or reaching into it from where she sees.
    for x in [500, 380] {
        assert_eq!(
            checked(&r, &[put(&stroke("dark", x, 1, None))], Some(ANA), &f),
            Err(OUTSIDE_SIGHT)
        );
    }
    // The reason says nothing of where, nor of what lies there.
    assert!(!OUTSIDE_SIGHT.contains(char::is_numeric));
}

#[test]
fn what_the_check_took_as_hers_is_stamped_with_her_account_and_nothing_else_is() {
    let r = room(&[scene(None), stroke("mine", 100, 1, Some(ANA))]);
    let mine = stroke("mine", 130, 2, Some(ANA));
    let ops: Vec<Op> = [
        stroke("d", 100, 1, None),
        card("c", "file", Some("Livre.md"), 1),
        stroke("far", 2000, 1, None),
    ]
    .iter()
    .map(put)
    .collect();
    // The check, as Bia: what it took inside the scene.
    let taken = std::cell::RefCell::default();
    let a = Annotator {
        account: BIA,
        name: Some("Bia"),
        own_only: false,
        taken: &taken,
    };
    let m = Moves {
        may_move: &|_| false,
        play: &Play::FILE,
        annotator: Some(&a),
        own: &|_| false,
        undos: None,
    };
    let sight = see(&r, &|_| None);
    let lenses: crate::board_sight::Lenses<'_> = (&|_| None, &|_| true);
    assert_eq!(
        check_with(&ops, &r, &sight, &BTreeMap::new(), lenses, Some(&m)),
        Ok(())
    );
    let ids = taken.take();
    assert_eq!(ids, BTreeSet::from(["c".to_owned(), "d".to_owned()]));
    let mut puts: Vec<(String, String)> = ops
        .iter()
        .map(|o| match o {
            Op::Put(k, j) => (k.clone(), j.clone()),
            Op::Del(_) => unreachable!(),
        })
        .collect();
    // One already hers (her author laid back by the room) keeps it.
    puts.push((key(&mine), mine.to_string()));
    let mut ids = ids;
    ids.insert("mine".to_owned());
    let out = stamp_puts(puts, &ids, BIA);
    let by: BTreeMap<String, Option<String>> = out
        .iter()
        .map(|(k, j)| {
            let v: Value = serde_json::from_str(j).unwrap();
            (
                k.split('\n').next().unwrap().to_owned(),
                author_of(&v).map(str::to_owned),
            )
        })
        .collect();
    assert_eq!(by["d"].as_deref(), Some(BIA));
    assert_eq!(by["c"].as_deref(), Some(BIA));
    assert_eq!(by["far"], None, "outside every scene");
    assert_eq!(by["mine"].as_deref(), Some(ANA), "already hers");
    // A card's author is under its node's `verso`.
    let c: Value = serde_json::from_str(&out[1].1).unwrap();
    assert_eq!(c["customData"]["canvas"]["verso"]["by"], BIA);
    // Nothing taken: nothing read, nothing stamped.
    let p = stamp_puts(
        vec![(key(&stroke("d", 1, 1, None)), "{}".to_owned())],
        &BTreeSet::new(),
        ANA,
    );
    assert_eq!(p[0].1, "{}");
}

fn file_of(nodes: Vec<Value>, drawing: Vec<Value>) -> Value {
    json!({ "nodes": nodes, "edges": [], "verso": { "version": 1, "drawing": drawing } })
}

fn scene_node() -> Value {
    scene(None)["customData"]["canvas"].clone()
}

#[test]
fn the_file_takes_inside_a_scene_only_what_the_room_took_as_the_room_has_it() {
    let disk = file_of(vec![scene_node()], vec![stroke("gm", 500, 1, None)]);
    let r = room(&[
        scene(None),
        stroke("gm", 500, 1, None),
        stroke("ana", 100, 3, Some(ANA)),
    ]);
    // Her window's file: her stroke as she was served it (no author), and a
    // version of it the room never took (moved further).
    let mut theirs = file_of(
        vec![scene_node()],
        vec![stroke("gm", 500, 1, None), stroke("ana", 160, 4, None)],
    );
    let taken = file_annotations(&disk, &mut theirs, &r);
    assert_eq!(taken, BTreeSet::from(["ana".to_owned()]));
    let laid = &theirs["verso"]["drawing"][1];
    assert_eq!(laid["x"], 100, "the room's version, not the window's");
    assert_eq!(author_of(laid), Some(ANA), "with its author");
    assert!(!crate::board_scene::changes_inside_but(
        &disk,
        &theirs,
        &BTreeSet::new(),
        &taken,
        &|_| false
    ));
    // A change the room never took (the game master's stroke moved): not
    // taken, and refused by the scene's rule.
    let mut theirs = file_of(vec![scene_node()], vec![stroke("gm", 520, 2, None)]);
    let taken = file_annotations(&disk, &mut theirs, &r);
    assert!(taken.is_empty());
    assert!(crate::board_scene::changes_inside_but(
        &disk,
        &theirs,
        &BTreeSet::new(),
        &taken,
        &|_| false
    ));
    // A stroke the room holds deleted: it leaves the file.
    let mut gone = stroke("ana", 100, 5, Some(ANA));
    gone["isDeleted"] = json!(true);
    let disk2 = file_of(vec![scene_node()], vec![stroke("ana", 100, 3, Some(ANA))]);
    let r2 = room(&[scene(None), gone]);
    let mut theirs = file_of(vec![scene_node()], vec![stroke("ana", 100, 3, None)]);
    let taken = file_annotations(&disk2, &mut theirs, &r2);
    assert_eq!(taken.len(), 1);
    assert_eq!(theirs["verso"]["drawing"], json!([]));
}

#[test]
fn a_put_of_one_who_only_sees_is_the_judges_only_inside_a_scene() {
    let r = room(&[
        scene(None),
        stroke("in", 100, 1, Some(ANA)),
        stroke("far", 2000, 1, None),
    ]);
    let boxes = crate::board_scene::scenes_of_room(&r);
    let asks = |v: &Value| reader_annotates(&r, &key(v), &v.to_string(), &boxes);
    assert!(asks(&stroke("new", 100, 1, None)), "new inside");
    assert!(asks(&stroke("in", 300, 2, None)), "moved inside");
    assert!(!asks(&stroke("new", 2000, 1, None)), "new outside");
    assert!(!asks(&stroke("far", 300, 2, None)), "brought in");
    assert!(!asks(&stroke("in", 2000, 2, None)), "taken out");
    assert!(!reader_annotates(&r, "no key", "{}", &boxes));
    // No scene: nothing is.
    let bare = room(&[stroke("in", 100, 1, Some(ANA))]);
    let v = stroke("new", 100, 1, None);
    assert!(!reader_annotates(&bare, &key(&v), &v.to_string(), &[]));
}

#[test]
fn the_file_of_one_who_only_sees_takes_the_annotations_the_room_took_and_nothing_else() {
    let disk = file_of(
        vec![scene_node()],
        vec![stroke("gm", 500, 1, None), stroke("ana", 100, 1, Some(ANA))],
    );
    let r = room(&[
        scene(None),
        stroke("gm", 500, 1, None),
        stroke("ana", 130, 3, Some(ANA)),
        stroke("bia", 300, 1, Some(BIA)),
    ]);
    // Her file (her projection: no authors): Ana's moved further than the
    // room took, Bia's new, the game master's moved, one the room never had.
    let theirs = file_of(
        vec![scene_node()],
        vec![
            stroke("gm", 520, 2, None),
            stroke("ana", 160, 4, None),
            stroke("bia", 300, 1, None),
            stroke("zz", 200, 1, None),
        ],
    );
    let mut out = disk.clone();
    let taken = lay_annotations(&disk, &theirs, &mut out, &r);
    assert_eq!(taken, BTreeSet::from(["ana".to_owned(), "bia".to_owned()]));
    let d = out["verso"]["drawing"].as_array().unwrap();
    let by_id = |id: &str| d.iter().find(|e| e["id"] == id).cloned();
    assert_eq!(by_id("ana").unwrap()["x"], 130, "the room's");
    assert_eq!(author_of(&by_id("bia").unwrap()), Some(BIA));
    assert_eq!(by_id("gm").unwrap()["x"], 500, "the disk's");
    assert!(by_id("zz").is_none());
}

/// The room's whole check of one annotation, at the scene's bound of 4,000
/// walls, 300 cards outside it and 500 players' strokes inside it, as
/// `collab_players::update` runs it, and its stamp; and the size of a
/// stroke's message. Run with
/// `cargo test -p verso-server --release measured_annotation -- --ignored --nocapture`.
#[test]
#[ignore = "a measurement for ADR 0121 T10b: cargo test -p verso-server --release measured_annotation -- --ignored --nocapture"]
fn measured_annotation_at_four_thousand_walls() {
    let mut segs = Vec::new();
    for i in 0..4000 {
        let (cx, cy) = (f64::from(i % 63) * 110.0, 1000.0 + f64::from(i / 63) * 90.0);
        segs.push(json!({ "id": format!("w{i}"), "line": [cx, cy, cx + 60.0, cy + 30.0] }));
    }
    let mut items = vec![scene_with(
        json!({ "version": 1, "segments": segs }),
        7000,
        None,
    )];
    for i in 0..300 {
        items.push(json!({ "id": format!("c{i}"), "type": "embeddable", "x": 8000 + i * 10, "y": 0, "width": 200, "height": 100,
            "version": 1, "versionNonce": 1,
            "customData": { "canvas": { "id": format!("c{i}"), "type": "text", "text": "x", "x": 8000, "y": 0, "width": 200, "height": 100 } } }));
    }
    for i in 0..500 {
        let by = if i % 2 == 0 { ANA } else { BIA };
        items.push(stroke(&format!("a{i}"), 100 + i, 1, Some(by)));
    }
    let r = room(&items);
    // A stroke of 60 points, as a pen draws it.
    let mut d = stroke("new", 200, 1, None);
    d["points"] = json!((0..60).map(|i| [i * 2, (i * 7) % 30]).collect::<Vec<_>>());
    let ops = [put(&d)];
    let runs = 50_u32;
    let t = std::time::Instant::now();
    for _ in 0..runs {
        assert!(checked(&r, &ops, Some(ANA), &Play::FILE).is_ok());
    }
    let whole = t.elapsed() / runs;
    let boxes = crate::board_scene::scenes_of_room(&r);
    let t = std::time::Instant::now();
    for _ in 0..runs {
        let taken = std::cell::RefCell::default();
        let a = Annotator {
            account: ANA,
            name: Some("Ana"),
            own_only: false,
            taken: &taken,
        };
        assert!(judge(&r, "new", Some(&d), (&["s"], &boxes), &a).is_ok());
    }
    let judged = t.elapsed() / runs;
    let ids = BTreeSet::from(["new".to_owned()]);
    let t = std::time::Instant::now();
    let mut stamped = Vec::new();
    for _ in 0..runs {
        stamped = stamp_puts(vec![(key(&d), d.to_string())], &ids, ANA);
    }
    let stamp = t.elapsed() / runs;
    // The same check of a stroke outside every scene: what any player's
    // edit cost before T10b.
    let far = put(&stroke("far", 9000, 1, None));
    let t = std::time::Instant::now();
    for _ in 0..runs {
        assert!(checked(&r, std::slice::from_ref(&far), Some(ANA), &Play::FILE).is_ok());
    }
    let outside = t.elapsed() / runs;
    // One who only sees the board: the shape of her edit first (T10c,
    // `board_moves::reader_edit`), then the same check.
    let puts = [(key(&d), d.to_string())];
    let t = std::time::Instant::now();
    for _ in 0..runs {
        assert!(crate::board_moves::reader_edit(
            &puts,
            &[],
            &["edit:1"],
            &r,
            &|_| false
        ));
    }
    let reader = t.elapsed() / runs;
    let account = "0f8c2a3e-6b1d-4e7a-9c55-2d1e8b7f4a10";
    let with = stamp_puts(vec![(key(&d), d.to_string())], &ids, account);
    println!(
        "MEASURE an annotation at 4,000 walls, 300 cards and 500 strokes: the room's whole check {whole:?} (a stroke outside every scene {outside:?}; the reader's shape before it {reader:?}), of it the annotation's judge {judged:?}; the stamp {stamp:?}; a 60-point stroke {} bytes as sent, {} with its author ({} with a 36-character id); {} stamped",
        d.to_string().len(),
        stamped[0].1.len(),
        with[0].1.len(),
        stamped.len()
    );
}

/// An area (ADR 0121 item 3, amended 2026-11-20) of the scene `s`: a
/// rectangle no one sees (its own outline drawn by the windows), at `x`,
/// in `who`'s name, stamped `by` (none: a new one, or the game master's).
fn area(id: &str, x: i64, version: i64, who: &str, by: Option<&str>) -> Value {
    let mut verso = json!({ "area": { "of": "s", "shape": "cone", "at": [x + 10, 110], "size": 3,
        "dir": 0, "angle": 53.13, "from": "corner", "color": "#e8590c", "who": who } });
    if let Some(a) = by {
        verso["by"] = json!(a);
    }
    json!({ "id": id, "type": "rectangle", "x": x, "y": 100, "width": 150, "height": 80,
        "opacity": 0, "locked": true, "frameId": "s", "version": version, "versionNonce": version,
        "customData": { "verso": verso } })
}

#[test]
fn a_player_places_an_area_in_her_name_and_changes_only_her_own() {
    let r = room(&[
        scene(None),
        area("ana", 100, 1, "Ana", Some(ANA)),
        area("gm", 300, 1, "Mestre", None),
    ]);
    let f = Play::FILE;
    // Placed, by Ana and by Bia, each in her own name.
    assert_eq!(
        checked(&r, &[put(&area("new", 100, 1, "Ana", None))], Some(ANA), &f),
        Ok(())
    );
    assert_eq!(
        checked(&r, &[put(&area("new", 100, 1, "Bia", None))], Some(BIA), &f),
        Ok(())
    );
    // In another's name: refused.
    assert_eq!(
        checked(&r, &[put(&area("new", 100, 1, "Bia", None))], Some(ANA), &f),
        Err(NOT_YOUR_NAME)
    );
    // Her own moved, turned, deleted; and as a deletion of its entry.
    let mut turned = area("ana", 120, 2, "Ana", None);
    turned["customData"]["verso"]["area"]["dir"] = json!(90);
    assert_eq!(checked(&r, &[put(&turned)], Some(ANA), &f), Ok(()));
    let mut gone = area("ana", 100, 2, "Ana", None);
    gone["isDeleted"] = json!(true);
    assert_eq!(checked(&r, &[put(&gone)], Some(ANA), &f), Ok(()));
    let entry = key(&area("ana", 100, 1, "Ana", Some(ANA)));
    assert_eq!(
        checked(&r, &[Op::Del(entry.clone())], Some(ANA), &f),
        Ok(())
    );
    // Another's — a player's or the game master's — never.
    for v in [turned.clone(), gone.clone()] {
        assert_eq!(checked(&r, &[put(&v)], Some(BIA), &f), Err(NOT_YOUR_AREA));
    }
    assert_eq!(
        checked(&r, &[Op::Del(entry)], Some(BIA), &f),
        Err(NOT_YOUR_AREA)
    );
    let mut his = area("gm", 300, 2, "Ana", None);
    his["customData"]["verso"]["area"]["size"] = json!(6);
    assert_eq!(checked(&r, &[put(&his)], Some(ANA), &f), Err(NOT_YOUR_AREA));
    // An area made of another's annotation, or a drawing of her area: no.
    let r2 = room(&[scene(None), stroke("hers", 100, 1, Some(BIA))]);
    let mut over = area("hers", 100, 2, "Ana", None);
    over["type"] = json!("rectangle");
    assert_eq!(
        checked(&r2, &[put(&over)], Some(ANA), &f),
        Err(NOT_YOUR_AREA)
    );
    let r3 = room(&[scene(None), area("ana", 100, 1, "Ana", Some(ANA))]);
    assert_eq!(
        checked(&r3, &[put(&stroke("ana", 100, 2, None))], Some(ANA), &f),
        Err(verso_core::board_area::NOT_AN_AREA)
    );
}

#[test]
fn an_area_out_of_its_bounds_or_of_another_scene_is_refused() {
    let r = room(&[scene(None)]);
    let f = Play::FILE;
    let with = |k: &str, v: Value| {
        let mut a = area("new", 100, 1, "Ana", None);
        a["customData"]["verso"]["area"][k] = v;
        a
    };
    for bad in [
        with("size", json!(61)),
        with("shape", json!("star")),
        with("of", json!("zqother")),
        with("zqkey", json!(1)),
        {
            let mut t = area("new", 100, 1, "Ana", None);
            t["type"] = json!("image");
            t
        },
    ] {
        assert_eq!(
            checked(&r, &[put(&bad)], Some(ANA), &f),
            Err(verso_core::board_area::NOT_AN_AREA),
            "{bad}"
        );
    }
    // Her author forged: a key she is not served (the room's own words).
    let mut forged = area("new", 100, 1, "Ana", None);
    forged["customData"]["verso"]["by"] = json!(BIA);
    assert_eq!(checked(&r, &[put(&forged)], Some(ANA), &f), Err(GM_KEYS));
}

#[test]
fn only_the_pause_stops_an_area_never_the_switch_nor_the_fog() {
    let paused = |_: &str| true;
    let play = Play {
        door: &|_, _| None,
        paused: &paused,
    };
    let f = Play::FILE;
    let r = room(&[scene(None), area("ana", 100, 1, "Ana", Some(ANA))]);
    assert_eq!(
        checked(
            &r,
            &[put(&area("new", 100, 1, "Ana", None))],
            Some(ANA),
            &play
        ),
        Err(PAUSED)
    );
    assert_eq!(
        checked(
            &r,
            &[put(&area("ana", 120, 2, "Ana", None))],
            Some(ANA),
            &play
        ),
        Err(PAUSED)
    );
    // The switch "Players may annotate here" off (answer 6): taken.
    let off = room(&[scene(Some(false)), area("ana", 100, 1, "Ana", Some(ANA))]);
    assert_eq!(
        checked(
            &off,
            &[put(&area("new", 100, 1, "Ana", None))],
            Some(ANA),
            &f
        ),
        Ok(())
    );
    assert_eq!(
        checked(
            &off,
            &[put(&area("ana", 120, 2, "Ana", None))],
            Some(ANA),
            &f
        ),
        Ok(())
    );
    // Wholly in the fog (answer 5: it only marks, drawn over it): taken.
    let dark = room(&[scene(None), map(), fog("zqfog", 1, json!(["all", "cover"]))]);
    assert_eq!(
        checked(
            &dark,
            &[put(&area("new", 100, 1, "Ana", None))],
            Some(ANA),
            &f
        ),
        Ok(())
    );
    // No annotator (a share's window, T10's refusal): never.
    assert_eq!(
        checked(&r, &[put(&area("new", 100, 1, "Ana", None))], None, &f),
        Err(INSIDE)
    );
}

#[test]
fn an_area_taken_is_stamped_with_her_account_and_keeps_its_author() {
    let r = room(&[scene(None)]);
    let sight = see(&r, &|_| None);
    let taken = std::cell::RefCell::default();
    let a = Annotator {
        account: ANA,
        name: Some("Ana"),
        own_only: false,
        taken: &taken,
    };
    let m = Moves {
        may_move: &|_| false,
        play: &Play::FILE,
        annotator: Some(&a),
        own: &|_| false,
        undos: None,
    };
    let v = area("new", 100, 1, "Ana", None);
    let lenses: crate::board_sight::Lenses<'_> = (&|_| None, &|_| true);
    assert_eq!(
        check_with(&[put(&v)], &r, &sight, &BTreeMap::new(), lenses, Some(&m)),
        Ok(())
    );
    let stamped = stamp_puts(vec![(key(&v), v.to_string())], &taken.borrow(), ANA);
    let s: Value = serde_json::from_str(&stamped[0].1).unwrap();
    assert_eq!(author_of(&s), Some(ANA));
    assert_eq!(s["customData"]["verso"]["area"]["who"], "Ana");
    // Without her name known, no area of hers is taken.
    let unknown = Annotator {
        account: ANA,
        name: None,
        own_only: false,
        taken: &taken,
    };
    let m2 = Moves {
        annotator: Some(&unknown),
        ..m
    };
    assert_eq!(
        check_with(&[put(&v)], &r, &sight, &BTreeMap::new(), lenses, Some(&m2)),
        Err(NOT_YOUR_NAME)
    );
}

/// An area's put at 4,000 walls (a measured size, not a bound; Q19), 500 strokes and 200
/// areas (ADR 0121 item 3, the standing rule: measured): the room's whole
/// check and, of it, the area's own judge, and the bytes an area sends.
/// `cargo test -p verso-server --release measured_area -- --ignored --nocapture`.
#[test]
#[ignore = "a measurement for ADR 0121 item 3: cargo test -p verso-server --release measured_area -- --ignored --nocapture"]
fn measured_area_at_four_thousand_walls() {
    let mut segs = Vec::new();
    for i in 0..4000 {
        let (cx, cy) = (f64::from(i % 63) * 110.0, 1000.0 + f64::from(i / 63) * 90.0);
        segs.push(json!({ "id": format!("w{i}"), "line": [cx, cy, cx + 60.0, cy + 30.0] }));
    }
    let mut items = vec![scene_with(
        json!({ "version": 1, "segments": segs }),
        7000,
        None,
    )];
    for i in 0..500 {
        items.push(stroke(&format!("s{i}"), 100 + i, 1, Some(ANA)));
    }
    for i in 0..200 {
        let by = if i % 2 == 0 { ANA } else { BIA };
        items.push(area(&format!("ar{i}"), 100 + i, 1, name_of(by), Some(by)));
    }
    let r = room(&items);
    let new = area("new", 300, 1, "Ana", None);
    let mut moved = area("ar0", 140, 2, "Ana", None);
    moved["customData"]["verso"]["area"]["dir"] = json!(90);
    let runs = 50_u32;
    for (what, v) in [("a new area", &new), ("her area moved", &moved)] {
        let ops = [put(v)];
        let t = std::time::Instant::now();
        for _ in 0..runs {
            assert!(checked(&r, &ops, Some(ANA), &Play::FILE).is_ok());
        }
        let whole = t.elapsed() / runs;
        let boxes = crate::board_scene::scenes_of_room(&r);
        let taken = std::cell::RefCell::default();
        let a = Annotator {
            account: ANA,
            name: Some("Ana"),
            own_only: false,
            taken: &taken,
        };
        let id = v["id"].as_str().unwrap_or_default();
        let t = std::time::Instant::now();
        for _ in 0..runs {
            assert!(judge(&r, id, Some(v), (&["s"], &boxes), &a).is_ok());
        }
        let judged = t.elapsed() / runs;
        println!(
            "MEASURE {what} at 4,000 walls, 500 strokes and 200 areas: the room's whole check {whole:?}, of it the area's judge {judged:?}; {} bytes as sent",
            v.to_string().len()
        );
    }
}

/// The file the server makes by itself of what the players changed
/// (`board_moves::lay_room`, 2026-12-22): every player's annotation, the
/// room's, whoever's window asks; the game master's drawings as the disk
/// has them; nothing changed, the same file.
#[test]
fn the_servers_own_file_has_every_players_annotation_and_every_token() {
    let mut moved = card("t-ana", "file", Some("Ana.md"), 4);
    moved["customData"]["canvas"]["verso"] = json!({ "token": { "size": 1 } });
    moved["x"] = json!(170);
    let on_disk = moved["customData"]["canvas"].clone();
    let mut come = card("t-bia", "file", Some("Bia.md"), 1);
    come["customData"]["canvas"]["verso"] = json!({ "token": { "size": 1 } });
    let mut left = card("t-gone", "file", Some("Rui.md"), 2);
    left["customData"]["canvas"]["verso"] = json!({ "token": { "size": 1 } });
    let gone_on_disk = left["customData"]["canvas"].clone();
    left["isDeleted"] = json!(true);
    let disk = file_of(
        vec![scene_node(), on_disk, gone_on_disk],
        vec![stroke("gm", 500, 1, None), stroke("ana", 100, 1, Some(ANA))],
    );
    let mut rubbed = stroke("old", 100, 9, Some(BIA));
    rubbed["isDeleted"] = json!(true);
    // An older place of Ana's token still among the entries: outranked.
    let mut before = moved.clone();
    before["version"] = json!(3);
    before["x"] = json!(110);
    let r = room(&[
        scene(None),
        stroke("gm", 520, 2, None),
        stroke("ana", 130, 3, Some(ANA)),
        stroke("bia", 300, 1, Some(BIA)),
        card("note", "text", None, 1),
        rubbed,
        before,
        moved,
        come,
        left,
    ]);
    let out = crate::board_moves::lay_room(&disk, &r);
    let find = |list: &Value, id: &str| {
        list.as_array()
            .unwrap()
            .iter()
            .find(|e| e["id"] == id)
            .cloned()
    };
    let (nodes, drawn) = (&out["nodes"], &out["verso"]["drawing"]);
    assert_eq!(find(nodes, "t-ana").unwrap()["x"], 170);
    assert_eq!(find(nodes, "t-bia").unwrap()["file"], "Bia.md");
    assert!(find(nodes, "t-gone").is_none());
    assert!(find(nodes, "note").is_none(), "no author: not a player's");
    assert_eq!(find(drawn, "ana").unwrap()["x"], 130);
    assert_eq!(author_of(&find(drawn, "bia").unwrap()), Some(BIA));
    assert_eq!(find(drawn, "gm").unwrap()["x"], 500, "the disk's");
    assert!(find(drawn, "old").is_none());
    assert_eq!(
        crate::board_moves::lay_room(&out, &r),
        out,
        "written once, nothing more to write"
    );
}
