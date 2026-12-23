// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A player's token moves as the room's check sees them (ADR 0121 item 5,
//! step T10), pure: a put that only moves a token is a move, anything else
//! is not; the older entries a move takes away go with it; what a window
//! that only sees the board may send; and the room's whole check measured
//! at 4,000 walls (a measured size, not a bound: ADR 0121 Q19).

use std::collections::BTreeMap;

use serde_json::{Value, json};
use verso_core::board_move::{BLOCKED, PAUSED, Play};

use super::*;
use crate::board_sight::{Entries, Op, TOKEN, check_with, see, see_own};

fn scene(walls: Value) -> Value {
    sized(walls, 700)
}

fn sized(walls: Value, side: i64) -> Value {
    json!({ "id": "s", "type": "frame", "x": 0, "y": 0, "width": side, "height": side, "version": 1, "versionNonce": 1,
        "customData": { "canvas": { "id": "s", "type": "group", "x": 0, "y": 0, "width": side, "height": side,
            "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 70 }, "walls": walls } } } } })
}

fn token(x: i64, version: i64) -> Value {
    json!({ "id": "t", "type": "embeddable", "x": x, "y": 280, "width": 70, "height": 70, "version": version,
        "versionNonce": version, "frameId": "s",
        "customData": { "canvas": { "id": "t", "type": "file", "file": "Livre.md", "x": 70, "y": 280,
            "width": 70, "height": 70, "verso": { "token": { "size": 1, "light": { "zqlight": 3 } } } } } })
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

fn wall() -> Value {
    json!({ "version": 1, "segments": [{ "id": "w", "line": [350, 0, 350, 700] }] })
}

/// The player's put of the token as she was served it (its keys cut), moved.
fn served_move(x: i64, version: i64) -> (String, String) {
    let mut t = token(x, version);
    t["customData"]["canvas"]["verso"]["token"]
        .as_object_mut()
        .unwrap()
        .remove("light");
    (key(&t), t.to_string())
}

#[test]
fn a_put_that_only_moves_a_token_is_a_move_whatever_keys_she_was_not_served() {
    let r = room(&[scene(wall()), token(70, 1)]);
    let (k, j) = served_move(140, 2);
    let (note, from, to) = token_move(&r, &k, &j).unwrap();
    assert_eq!(note, "Livre.md");
    assert_eq!((from[0], to[0]), (70.0, 140.0));
    // Its size changed: a move whose size the check asks of its scene once
    // judged (`sized_right`): one cell of 70 here, never 140.
    let mut other = token(140, 2);
    other["width"] = json!(140);
    let (_, from, to) = token_move(&r, &key(&other), &other.to_string()).unwrap();
    let scenes = scenes_of_room(&r);
    assert!(!sized_right(&scenes, &r, "t", (&from, &to)));
    assert!(sized_right(&scenes, &r, "t", (&from, &from)));
    let mut big = token(140, 2);
    big["customData"]["canvas"]["verso"]["token"]["size"] = json!(2);
    let r2 = room(&[scene(wall()), big.clone()]);
    big["version"] = json!(3);
    big["versionNonce"] = json!(3);
    big["width"] = json!(140);
    big["height"] = json!(140);
    let (_, from, to) = token_move(&r2, &key(&big), &big.to_string()).unwrap();
    assert!(
        sized_right(&scenes, &r2, "t", (&from, &to)),
        "two cells of 70"
    );
    // Anything else changed: no move.
    let mut renamed = token(140, 2);
    renamed["customData"]["canvas"]["file"] = json!("Outro.md");
    assert!(token_move(&r, &key(&renamed), &renamed.to_string()).is_none());
    let mut framed = token(140, 2);
    framed["frameId"] = json!("other");
    assert!(token_move(&r, &key(&framed), &framed.to_string()).is_none());
}

/// Her own token's torch (the maintainer, 2026-12-23): lit or put out as a
/// put of hers, moved or not, never while the scene is paused, never on
/// another's token, and written in the file as the room has it.
#[test]
fn her_torch_is_lit_and_put_out_by_her_and_not_while_paused() {
    let carried = |x: i64, version: i64, light: Value| {
        let mut t = token(x, version);
        t["customData"]["canvas"]["verso"]["token"]["light"] = light;
        t
    };
    let lit = json!({ "bright": 4, "dim": 8, "color": "#d00d00" });
    let mut out = lit.clone();
    out["off"] = json!(true);
    let hers = |x: i64, version: i64, word: &str| {
        let mut t = token(x, version);
        let cut = t["customData"]["canvas"]["verso"]["token"]
            .as_object_mut()
            .unwrap();
        cut.remove("light");
        cut.insert("torch".to_owned(), json!(word));
        (key(&t), t.to_string())
    };
    let door = |_: &str, _: &str| None;
    let no_scene = |_: &str| false;
    let this_scene = |s: &str| s == "s";
    let lock = |_: &str| None;
    for (was, word, want) in [(&lit, "out", &out), (&out, "lit", &lit)] {
        let r = room(&[scene(wall()), carried(70, 1, was.clone())]);
        let sight = see(&r, &lock);
        for x in [70, 140] {
            let (k, j) = hers(x, 2, word);
            let (note, from, to) = token_move(&r, &k, &j).unwrap();
            assert_eq!(note, "Livre.md");
            assert_eq!((from[0], to[0]), (70.0, x as f64));
            // Turned where it stands; a step says nothing of the light: one
            // made before she heard the game master put it out lit it again.
            let turned = x == 70;
            assert_eq!(torch_turned(&r, &k, &j), turned);
            // As the room keeps it: the light whole.
            let kept: Value =
                serde_json::from_str(&crate::board_sight::lay_back_put(&k, &j, &r)).unwrap();
            assert_eq!(
                &kept["customData"]["canvas"]["verso"]["token"]["light"],
                if turned { want } else { was }
            );
            assert!(!kept.to_string().contains("torch"));
            let judged = |mine: bool, paused: &dyn Fn(&str) -> bool| {
                let may = |_: &str| mine;
                let own = |_: &str| mine;
                let play = Play {
                    door: &door,
                    paused,
                };
                check_with(
                    &[Op::Put(k.clone(), j.clone())],
                    &r,
                    &sight,
                    &BTreeMap::new(),
                    (&lock, &|_| true),
                    Some(&Moves {
                        may_move: &may,
                        play: &play,
                        annotator: None,
                        own: &own,
                        undos: None,
                    }),
                )
            };
            assert_eq!(judged(true, &no_scene), Ok(()), "{word} at {x}");
            assert_eq!(judged(true, &this_scene), Err(PAUSED), "{word} at {x}");
            assert_eq!(judged(false, &no_scene), Err(TOKEN), "{word} at {x}");
        }
        // The file as the room has it, nothing else of the light touched.
        let now = room(&[scene(wall()), carried(70, 2, want.clone())]);
        let file =
            json!({ "nodes": [carried(70, 1, was.clone())["customData"]["canvas"].clone()] });
        let laid = lay_room(&file, &now);
        assert_eq!(&laid["nodes"][0]["verso"]["token"]["light"], want);
    }
    // A step of hers that leaves it as it is turns nothing.
    let r = room(&[scene(wall()), carried(70, 1, lit)]);
    let (k, j) = hers(140, 2, "lit");
    assert!(token_move(&r, &k, &j).is_some() && !torch_turned(&r, &k, &j));
}

/// An arrow the game master drew from her token to what she does not see:
/// her token is served without it, and still moves, the arrow kept (the
/// review of 2026-12-22: refused every move, for ever).
#[test]
fn a_token_tied_to_what_she_does_not_see_still_moves() {
    let tied =
        json!([{ "id": "arrow-seen", "type": "arrow" }, { "id": "arrow-hidden", "type": "arrow" }]);
    let mut held = token(70, 1);
    held["boundElements"] = tied.clone();
    let r = room(&[scene(wall()), held]);
    let mut hers = token(140, 2);
    for (served, taken) in [
        (json!([{ "id": "arrow-seen", "type": "arrow" }]), true),
        (json!([]), true),
        (Value::Null, true),
        // One the room knows nothing of is no move.
        (json!([{ "id": "arrow-new", "type": "arrow" }]), false),
    ] {
        hers["boundElements"] = served.clone();
        let (k, j) = (key(&hers), hers.to_string());
        assert_eq!(token_move(&r, &k, &j).is_some(), taken, "{served}");
        if taken {
            let kept: Value =
                serde_json::from_str(&crate::board_sight::lay_back_put(&k, &j, &r)).unwrap();
            assert_eq!(kept["boundElements"], tied, "{served}");
        }
    }
}

#[test]
fn the_room_judges_a_move_and_says_blocked_or_paused() {
    let r = room(&[scene(wall()), token(70, 1)]);
    let sight = see(&r, &|_| None);
    let disk = BTreeMap::new();
    let lenses: crate::board_sight::Lenses<'_> = (&|_| None, &|_| true);
    let mine = |n: &str| n == "Livre.md";
    let paused_too = |_: &str| true;
    let ops = |x: i64| {
        let (k, j) = served_move(x, 2);
        vec![Op::Put(k, j), Op::Del("t\n1\n1".to_owned())]
    };
    let judge = |ops: &[Op], may: &dyn Fn(&str) -> bool, play: &Play<'_>| {
        let m = Moves {
            may_move: may,
            play,
            annotator: None,
            own: &|_| false,
            undos: None,
        };
        check_with(ops, &r, &sight, &disk, lenses, Some(&m))
    };
    assert_eq!(judge(&ops(140), &mine, &Play::FILE), Ok(()));
    assert_eq!(judge(&ops(420), &mine, &Play::FILE), Err(BLOCKED));
    let paused = Play {
        door: &|_, _| None,
        paused: &paused_too,
    };
    assert_eq!(judge(&ops(140), &mine, &paused), Err(PAUSED));
    assert_eq!(judge(&ops(140), &|_| false, &Play::FILE), Err(TOKEN));
    // With no moves at all (a share's window, an old caller): the game master's.
    assert_eq!(
        check_with(&ops(140), &r, &sight, &disk, lenses, None),
        Err(TOKEN)
    );
    // A deletion of the token alone is no move.
    let del = [Op::Del("t\n1\n1".to_owned())];
    assert_eq!(judge(&del, &mine, &Play::FILE), Err(TOKEN));
}

#[test]
fn a_window_that_only_sees_sends_moves_and_their_counts_only() {
    let r = room(&[scene(wall()), token(70, 1)]);
    let shown = |_: &str| false;
    let (k, j) = served_move(140, 2);
    let puts = [(k, j)];
    let dels = ["t\n1\n1".to_owned()];
    assert!(reader_edit(&puts, &dels, &["edit:7"], &r, &shown));
    assert!(!reader_edit(&puts, &dels, &["background"], &r, &shown));
    assert!(!reader_edit(
        &puts,
        &["s\n1\n1".to_owned()],
        &[],
        &r,
        &shown
    ));
    assert!(!reader_edit(&[], &[], &["edit:7"], &r, &shown));
    // A put inside a scene is the annotation judge's to answer (T10c): let
    // through here, refused by the room's check (a scene is the game
    // master's); outside every scene, nothing but a move.
    let s = scene(json!({}));
    assert!(reader_edit(
        &[(key(&s), s.to_string())],
        &[],
        &[],
        &r,
        &shown
    ));
    let far = json!({ "id": "far", "type": "freedraw", "x": 5000, "y": 0, "width": 10, "height": 10, "version": 1, "versionNonce": 1 });
    assert!(!reader_edit(
        &[(key(&far), far.to_string())],
        &[],
        &["edit:7"],
        &r,
        &shown
    ));
    // Nor inside a scene kept from her: as over the empty board, or the
    // answer draws the scene's outline (the review of 2026-12-23).
    let near = json!({ "id": "near", "type": "freedraw", "x": 100, "y": 100, "width": 10, "height": 10, "version": 1, "versionNonce": 1 });
    let put = [(key(&near), near.to_string())];
    assert!(reader_edit(&put, &[], &["edit:7"], &r, &shown));
    assert!(!reader_edit(&put, &[], &["edit:7"], &r, &|id| id == "s"));
    // A delete of an entry a put does not outrank is not a move's.
    let (k, j) = served_move(140, 2);
    assert!(!outranked(&[Op::Put(k.clone(), j.clone())], "t\n3\n3"));
    assert!(outranked(&[Op::Put(k, j)], "t\n1\n1"));
}

/// The room's whole check of one move, at the scene's bound of 4,000
/// walls and 300 other elements, as `collab_players::update` runs it (the
/// room's entries parsed, the scene's walls read, the judge, the sight).
/// Run with `cargo test -p verso-server --release measured_move -- --ignored --nocapture`.
#[test]
#[ignore = "a measurement for ADR 0121 T10: cargo test -p verso-server --release measured_move -- --ignored --nocapture"]
fn measured_move_at_four_thousand_walls() {
    let mut segs = Vec::new();
    for i in 0..4000 {
        let (cx, cy) = (f64::from(i % 63) * 110.0, 1000.0 + f64::from(i / 63) * 90.0);
        segs.push(json!({ "id": format!("w{i}"), "line": [cx, cy, cx + 60.0, cy + 30.0] }));
    }
    let mut items = vec![
        sized(json!({ "version": 1, "segments": segs }), 7000),
        token(70, 1),
    ];
    for i in 0..300 {
        items.push(json!({ "id": format!("c{i}"), "type": "embeddable", "x": 2100 + i * 10, "y": 0, "width": 200, "height": 100,
            "version": 1, "versionNonce": 1,
            "customData": { "canvas": { "id": format!("c{i}"), "type": "text", "text": "x", "x": 2100, "y": 0, "width": 200, "height": 100 } } }));
    }
    let r = room(&items);
    let sight = see(&r, &|_| None);
    let disk = BTreeMap::new();
    let lenses: crate::board_sight::Lenses<'_> = (&|_| None, &|_| true);
    let mine = |_: &str| true;
    let m = Moves {
        may_move: &mine,
        play: &Play::FILE,
        annotator: None,
        own: &|_| false,
        undos: None,
    };
    let (k, j) = served_move(140, 2);
    let ops = [Op::Put(k, j), Op::Del("t\n1\n1".to_owned())];
    let runs = 50_u32;
    let t = std::time::Instant::now();
    for _ in 0..runs {
        assert!(check_with(&ops, &r, &sight, &disk, lenses, Some(&m)).is_ok());
    }
    let whole = t.elapsed() / runs;
    let t = std::time::Instant::now();
    let mut n = 0;
    for _ in 0..runs {
        n += scenes_of_room(&r).len();
    }
    let scenes = t.elapsed() / runs;
    let t = std::time::Instant::now();
    for _ in 0..runs {
        let (k, j) = served_move(140, 2);
        assert!(check_with(&[Op::Put(k, j)], &r, &sight, &disk, lenses, None).is_err());
    }
    let refused = t.elapsed() / runs;
    println!(
        "MEASURE a move at 4,000 walls and 300 cards: the room's whole check {whole:?}, of it the scenes' walls read {scenes:?} ({n} scenes); a token's put refused before the judge {refused:?}"
    );
}

/// A fog item of the scene "s" as the game master's window writes it: an
/// Excalidraw rectangle, locked, drawn by nobody (ADR 0121 T11a′).
fn fog_item(i: usize, op: &Value) -> Value {
    json!({ "id": format!("f{i:04}"), "type": "rectangle", "x": 1200.5, "y": 840.5, "width": 300, "height": 260, "angle": 0,
        "strokeColor": "transparent", "backgroundColor": "transparent", "fillStyle": "solid", "strokeWidth": 1,
        "strokeStyle": "solid", "roughness": 0, "opacity": 0, "groupIds": [], "frameId": null, "index": "b0Zz",
        "roundness": null, "seed": 1_234_567_890, "version": 1, "versionNonce": 1, "isDeleted": false,
        "boundElements": null, "updated": 1_763_400_000_000_i64, "link": null, "locked": true,
        "customData": { "verso": { "fog": { "of": "s", "n": i, "op": op } } } })
}

/// The dungeon of T11a's measure as 421 strokes on a 7,000-unit scene: all
/// covered, 300 rooms revealed, 60 polygons of 20 points, 60 brush strokes
/// of 40 points.
fn dungeon() -> Vec<Value> {
    let mut ops = vec![json!(["all", "cover"])];
    for i in 0..300 {
        ops.push(json!([
            "rect",
            "reveal",
            (i % 20) * 340 + 20,
            (i / 20) * 440 + 20,
            250,
            220
        ]));
    }
    for i in 0..60 {
        let (cx, cy) = (
            f64::from(i % 10) * 680.0 + 300.0,
            f64::from(i / 10) * 1100.0 + 400.0,
        );
        let pts: Vec<f64> = (0..20)
            .flat_map(|k| {
                let a = f64::from(k) * std::f64::consts::TAU / 20.0;
                let r = if k % 2 == 0 { 180.0 } else { 90.0 };
                [(cx + r * a.cos()).round(), (cy + r * a.sin()).round()]
            })
            .collect();
        ops.push(json!([
            "poly",
            if i % 2 == 0 { "cover" } else { "reveal" },
            pts
        ]));
    }
    for i in 0..60 {
        let pts: Vec<i64> = (0..40)
            .flat_map(|k| [i * 110 + k * 6, 200 + i * 100 + (k * 7) % 50])
            .collect();
        ops.push(json!(["brush", "reveal", 40, pts]));
    }
    ops
}

/// The fog at the bounds (ADR 0121 T11a, T11a′): a 7,000-unit scene of
/// 4,000 walls, prepared as a dungeon of 421 fog items, 300 cards and 500
/// strokes in it. A player's projection with and without the fog, the first
/// after a fog stroke (one item more: laid on the kept squares), the first
/// after a rectangle that drops the strokes it covers (painted again), a
/// move's whole check; the bytes the game master's stroke sends (the room's
/// update of its one item) and of the scene a player is served. Run with
/// `cargo test -p verso-server --release measured_fog -- --ignored --nocapture`.
#[test]
#[ignore = "a measurement for ADR 0121 T11a′: cargo test -p verso-server --release measured_fog -- --ignored --nocapture"]
fn measured_fog_at_four_thousand_walls() {
    let mut segs = Vec::new();
    for i in 0..4000 {
        let (cx, cy) = (f64::from(i % 63) * 110.0, 1000.0 + f64::from(i / 63) * 90.0);
        segs.push(json!({ "id": format!("w{i}"), "line": [cx, cy, cx + 60.0, cy + 30.0] }));
    }
    let ops = dungeon();
    let fog: Vec<Value> = ops
        .iter()
        .enumerate()
        .map(|(i, o)| fog_item(i, o))
        .collect();
    let mut items = vec![
        sized(json!({ "version": 1, "segments": segs }), 7000),
        token(70, 1),
    ];
    for i in 0..300 {
        items.push(json!({ "id": format!("c{i}"), "type": "embeddable", "x": (i % 30) * 230, "y": (i / 30) * 690, "width": 200, "height": 100,
            "version": 1, "versionNonce": 1,
            "customData": { "canvas": { "id": format!("c{i}"), "type": "text", "text": "x", "x": 0, "y": 0, "width": 200, "height": 100 } } }));
    }
    for i in 0..500 {
        items.push(json!({ "id": format!("p{i}"), "type": "freedraw", "x": (i % 50) * 140, "y": (i / 50) * 690 + 300, "width": 60, "height": 20,
            "version": 1, "versionNonce": 1, "strokeWidth": 2, "points": [[0, 0], [30, 10], [60, 20]] }));
    }
    let r_bare = room(&items);
    let mut with: Vec<Value> = items.clone();
    with.extend(fog.iter().cloned());
    let r = room(&with);
    let mine = |n: &str| n == "Livre.md";
    let runs = 20_u32;
    let time = |room: &Entries| {
        let _ = see_own(room, &|_| None, &mine);
        let t = std::time::Instant::now();
        let mut shown = 0;
        for _ in 0..runs {
            shown = see_own(room, &|_| None, &mine).shown.len();
        }
        (t.elapsed() / runs, shown)
    };
    let (fogged, shown_fog) = time(&r);
    let (plain, shown_plain) = time(&r_bare);
    // The first projection after a stroke: one item more.
    let mut cold = std::time::Duration::ZERO;
    let mut grown = with.clone();
    for k in 0..5 {
        grown.push(fog_item(
            421 + k,
            &json!(["brush", "reveal", 30, [100 + k * 10, 100, 400, 300]]),
        ));
        let rk = room(&grown);
        let t = std::time::Instant::now();
        let _ = see_own(&rk, &|_| None, &mine);
        cold += t.elapsed();
    }
    let cold = cold / 5;
    // A rectangle that drops the strokes it covers: painted again.
    let mut dropped = with.clone();
    dropped[items.len() + 1]["isDeleted"] = json!(true);
    dropped[items.len() + 1]["version"] = json!(2);
    dropped.push(fog_item(500, &json!(["rect", "reveal", 0, 0, 400, 300])));
    let rd = room(&dropped);
    let t = std::time::Instant::now();
    let _ = see_own(&rd, &|_| None, &mine);
    let repaint = t.elapsed();
    let sight = see_own(&r, &|_| None, &mine);
    let disk = BTreeMap::new();
    let lenses: crate::board_sight::Lenses<'_> = (&|_| None, &|_| true);
    let m = Moves {
        may_move: &mine,
        play: &Play::FILE,
        annotator: None,
        own: &mine,
        undos: None,
    };
    let (k, j) = served_move(140, 2);
    let ops_move = [Op::Put(k, j), Op::Del("t\n1\n1".to_owned())];
    let _ = check_with(&ops_move, &r, &sight, &disk, lenses, Some(&m));
    let t = std::time::Instant::now();
    for _ in 0..runs {
        assert!(check_with(&ops_move, &r, &sight, &disk, lenses, Some(&m)).is_ok());
    }
    let check = t.elapsed() / runs;
    let scene_served = sight
        .shown
        .iter()
        .find(|(k, _)| k.starts_with("s\n"))
        .map_or(0, |(_, v)| v.len());
    assert!(
        sight.shown.keys().all(|k| !k.starts_with('f')),
        "no fog item served"
    );
    // The room's update of one stroke, as the game master's window sends it.
    let doc = yrs::Doc::new();
    let sent = |op: Value| {
        crate::collab_board::tests::put(&doc, "f9999", 1, 1, &fog_item(9999, &op)).len()
    };
    let (rect_b, poly_b, brush_b) = (
        sent(ops[1].clone()),
        sent(ops[301].clone()),
        sent(ops[361].clone()),
    );
    println!(
        "MEASURE fog at 4,000 walls, 300 cards, 500 strokes, 421 fog items: a player's projection {fogged:?} with the fog ({shown_fog} shown), {plain:?} without ({shown_plain} shown); the first after a stroke {cold:?}, after a rectangle that drops a stroke {repaint:?}; a move's whole check {check:?}; the game master's stroke sends {rect_b} bytes (a rectangle), {poly_b} (a polygon of 20 points), {brush_b} (a brush of 40 points), where the scene's node was {} bytes; a player is served the scene in {scene_served} bytes",
        items[0].to_string().len()
    );
}

/// A token of side `side` at `(x, y)` in the scene "s" (70 a cell) or "u"
/// (50 a cell), as the room holds it.
fn sized_token(x: i64, y: i64, side: i64, version: i64) -> Value {
    json!({ "id": "t", "type": "embeddable", "x": x, "y": y, "width": side, "height": side, "version": version,
        "versionNonce": version,
        "customData": { "canvas": { "id": "t", "type": "file", "file": "Livre.md", "x": 70, "y": 280,
            "width": 70, "height": 70, "verso": { "token": { "size": 1 } } } } })
}

/// A second scene "u" at (1000, 0), 50 a cell.
fn cellar() -> Value {
    json!({ "id": "u", "type": "frame", "x": 1000, "y": 0, "width": 700, "height": 700, "version": 1, "versionNonce": 1,
        "customData": { "canvas": { "id": "u", "type": "group", "x": 1000, "y": 0, "width": 700, "height": 700,
            "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 50 } } } } } })
}

fn judged(
    r: &Entries,
    ops: &[Op],
    undos: Option<&BTreeMap<String, crate::board_undo::Last>>,
) -> Result<(), &'static str> {
    let sight = see(r, &|_| None);
    let disk = BTreeMap::new();
    let lenses: crate::board_sight::Lenses<'_> = (&|_| None, &|_| true);
    let mine = |n: &str| n == "Livre.md";
    let m = Moves {
        may_move: &mine,
        play: &Play::FILE,
        annotator: None,
        own: &|_| false,
        undos,
    };
    check_with(ops, r, &sight, &disk, lenses, Some(&m))
}

fn put_of(v: &Value, was: &Value) -> Vec<Op> {
    vec![Op::Put(key(v), v.to_string()), Op::Del(key(was))]
}

/// The gate of 2026-11-19 (I2): a token whose box is not its cells of its
/// scene's cell (teleported before the size in cells, or its grid resized
/// since) is set down by her window at its size in cells on a plain move
/// (`tokenFit.ts`). Taken: judged as a move (walls, bounds), its size the
/// scene's own; any other size, or through a wall, refused with the plain
/// word.
#[test]
fn her_plain_move_of_a_token_of_the_wrong_size_takes_its_size_in_cells() {
    let was = sized_token(70, 280, 100, 1);
    let r = room(&[scene(wall()), was.clone()]);
    let right = sized_token(140, 280, 70, 2);
    assert_eq!(
        judged(&r, &put_of(&right, &was), None),
        Ok(()),
        "70, one cell of 70"
    );
    let same = sized_token(140, 280, 100, 2);
    assert_eq!(
        judged(&r, &put_of(&same, &was), None),
        Ok(()),
        "its own size kept"
    );
    let wrong = sized_token(140, 280, 140, 2);
    assert_eq!(
        judged(&r, &put_of(&wrong, &was), None),
        Err(BLOCKED),
        "140, no cell's"
    );
    let walled = sized_token(420, 280, 70, 2);
    assert_eq!(
        judged(&r, &put_of(&walled, &was), None),
        Err(BLOCKED),
        "through the wall"
    );
    let out = sized_token(680, 280, 70, 2);
    assert_eq!(
        judged(&r, &put_of(&out, &was), None),
        Err(BLOCKED),
        "out of its scene"
    );
}

/// The gate of 2026-11-19 (minor): the undo of a teleport of a token of a
/// free size (100 in a scene of 70) puts it back at the very box it left,
/// its own size, from the far end's 50: her record says it was there.
#[test]
fn her_undo_of_a_teleport_puts_a_free_sized_token_back_at_its_own_size() {
    let now = sized_token(1100, 280, 50, 4);
    let r = room(&[scene(json!({})), cellar(), now.clone()]);
    let rect = |x: f64, y: f64, s: f64| verso_core::board_move::rect_of(x, y, s, s);
    let last = crate::board_undo::Last {
        account: "ana".to_owned(),
        from: rect(70.0, 280.0, 100.0),
        to: rect(1100.0, 280.0, 50.0),
        via: Some(rect(280.0, 280.0, 100.0)),
        key: key(&now),
    };
    let undos: BTreeMap<String, crate::board_undo::Last> =
        [("t".to_owned(), last)].into_iter().collect();
    let back = sized_token(70, 280, 100, 5);
    assert_eq!(
        judged(&r, &put_of(&back, &now), Some(&undos)),
        Ok(()),
        "back at its own 100"
    );
    // Anything but the record's box is no undo: a plain move across scenes.
    let elsewhere = sized_token(140, 280, 100, 5);
    assert_eq!(
        judged(&r, &put_of(&elsewhere, &now), Some(&undos)),
        Err(BLOCKED)
    );
}

/// A token of `side` × `high` at `(x, y)` of `size` cells, as the room holds it.
fn small(x: f64, y: f64, (side, high): (f64, f64), size: f64, version: i64) -> Value {
    let mut t = sized_token(0, 0, 70, version);
    t["x"] = json!(x);
    t["y"] = json!(y);
    t["width"] = json!(side);
    t["height"] = json!(high);
    t["customData"]["canvas"]["verso"]["token"]["size"] = json!(size);
    t
}

/// A token of half or a quarter of a cell (the maintainer's decision of
/// 2026-11-26): her move to one of its cell's quarters or sixteenths is a
/// move as any other — taken in the open, refused through a wall — and its
/// size is its share of the scene's cell, never a whole one.
#[test]
fn a_small_tokens_moves_inside_a_cell_are_judged_as_any_move() {
    for (size, side) in [(0.5, 35.0), (0.25, 17.5)] {
        let was = small(70.0, 280.0, (side, side), size, 1);
        let r = room(&[scene(wall()), was.clone()]);
        let to = |x: f64, y: f64, s: f64| small(x, y, (s, s), size, 2);
        let step = 70.0 * size;
        assert_eq!(
            judged(&r, &put_of(&to(70.0 + step, 280.0, side), &was), None),
            Ok(()),
            "{size}: to the next part of its cell"
        );
        assert_eq!(
            judged(&r, &put_of(&to(140.0, 350.0 + step, side), &was), None),
            Ok(()),
            "{size}: a cell on, its part kept"
        );
        assert_eq!(
            judged(&r, &put_of(&to(385.0, 280.0, side), &was), None),
            Err(BLOCKED),
            "{size}: through the wall"
        );
        assert_eq!(
            judged(&r, &put_of(&to(70.0 + step, 280.0, 70.0), &was), None),
            Err(BLOCKED),
            "{size}: a whole cell is not its size"
        );
        // Set down in a cell of 70 from a box of another size (teleported
        // before, or its grid resized): its share of 70, never 1 cell.
        let scenes = scenes_of_room(&r);
        let wide = [70.0, 280.0, 140.0, 350.0];
        let right = [70.0, 280.0, 70.0 + side, 280.0 + side];
        assert!(sized_right(&scenes, &r, "t", (&wide, &right)), "{size}");
        assert!(!sized_right(&scenes, &r, "t", (&right, &wide)), "{size}");
    }
    // A stretched cell (70 across, 50 down): half of each.
    let mut st = scene(json!({}));
    st["customData"]["canvas"]["verso"]["scene"]["grid"]["sizeY"] = json!(50);
    let r = room(&[st, small(70.0, 280.0, (70.0, 70.0), 0.5, 1)]);
    let scenes = scenes_of_room(&r);
    let from = [70.0, 280.0, 140.0, 350.0];
    assert!(sized_right(
        &scenes,
        &r,
        "t",
        (&from, &[70.0, 280.0, 105.0, 305.0])
    ));
    assert!(!sized_right(
        &scenes,
        &r,
        "t",
        (&from, &[70.0, 280.0, 105.0, 315.0])
    ));
}
