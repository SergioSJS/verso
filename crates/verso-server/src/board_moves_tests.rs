// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A player's token moves as the room's check sees them (ADR 0121 item 5,
//! step T10), pure: a put that only moves a token is a move, anything else
//! is not; the older entries a move takes away go with it; what a window
//! that only sees the board may send; and the room's whole check measured
//! at 4,000 walls.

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
    // Anything else changed: no move.
    let mut other = token(140, 2);
    other["width"] = json!(140);
    assert!(token_move(&r, &key(&other), &other.to_string()).is_none());
    let mut renamed = token(140, 2);
    renamed["customData"]["canvas"]["file"] = json!("Outro.md");
    assert!(token_move(&r, &key(&renamed), &renamed.to_string()).is_none());
    let mut framed = token(140, 2);
    framed["frameId"] = json!("other");
    assert!(token_move(&r, &key(&framed), &framed.to_string()).is_none());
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
    let (k, j) = served_move(140, 2);
    let puts = [(k, j)];
    let dels = ["t\n1\n1".to_owned()];
    assert!(reader_edit(&puts, &dels, &["edit:7"], &r));
    assert!(!reader_edit(&puts, &dels, &["background"], &r));
    assert!(!reader_edit(&puts, &["s\n1\n1".to_owned()], &[], &r));
    assert!(!reader_edit(&[], &[], &["edit:7"], &r));
    // A put inside a scene is the annotation judge's to answer (T10c): let
    // through here, refused by the room's check (a scene is the game
    // master's); outside every scene, nothing but a move.
    let s = scene(json!({}));
    assert!(reader_edit(&[(key(&s), s.to_string())], &[], &[], &r));
    let far = json!({ "id": "far", "type": "freedraw", "x": 5000, "y": 0, "width": 10, "height": 10, "version": 1, "versionNonce": 1 });
    assert!(!reader_edit(
        &[(key(&far), far.to_string())],
        &[],
        &["edit:7"],
        &r
    ));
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

/// The fog at the bounds (ADR 0121 T11a): a 7,000-unit scene of 4,000
/// walls, prepared as a dungeon (all covered, 300 rooms revealed), 300
/// cards and 500 strokes in it. A player's projection with and without the
/// fog, the first after a fog stroke (a new text: parsed and painted once),
/// a move's whole check; the bytes of the game master's stroke and of the
/// scene a player is served. Run with
/// `cargo test -p verso-server --release measured_fog -- --ignored --nocapture`.
#[test]
#[ignore = "a measurement for ADR 0121 T11a: cargo test -p verso-server --release measured_fog -- --ignored --nocapture"]
fn measured_fog_at_four_thousand_walls() {
    let mut segs = Vec::new();
    for i in 0..4000 {
        let (cx, cy) = (f64::from(i % 63) * 110.0, 1000.0 + f64::from(i / 63) * 90.0);
        segs.push(json!({ "id": format!("w{i}"), "line": [cx, cy, cx + 60.0, cy + 30.0] }));
    }
    let rooms: Vec<Value> = (0..300)
        .map(|i| {
            json!([
                "rect",
                "reveal",
                (i % 20) * 340 + 20,
                (i / 20) * 440 + 20,
                250,
                220
            ])
        })
        .collect();
    let fog = |extra: usize| {
        let mut ops = rooms.clone();
        for k in 0..extra {
            ops.push(json!([
                "brush",
                "reveal",
                30,
                [100 + k * 10, 100, 400, 300]
            ]));
        }
        json!({ "v": 1, "base": "covered", "ops": ops })
    };
    let with_fog = |extra: usize| {
        let mut s = sized(json!({ "version": 1, "segments": segs }), 7000);
        s["customData"]["canvas"]["verso"]["scene"]["fog"] = fog(extra);
        s
    };
    let mut items = vec![with_fog(0), token(70, 1)];
    for i in 0..300 {
        items.push(json!({ "id": format!("c{i}"), "type": "embeddable", "x": (i % 30) * 230, "y": (i / 30) * 690, "width": 200, "height": 100,
            "version": 1, "versionNonce": 1,
            "customData": { "canvas": { "id": format!("c{i}"), "type": "text", "text": "x", "x": 0, "y": 0, "width": 200, "height": 100 } } }));
    }
    for i in 0..500 {
        items.push(json!({ "id": format!("p{i}"), "type": "freedraw", "x": (i % 50) * 140, "y": (i / 50) * 690 + 300, "width": 60, "height": 20,
            "version": 1, "versionNonce": 1, "strokeWidth": 2, "points": [[0, 0], [30, 10], [60, 20]] }));
    }
    let r = room(&items);
    let mut bare = items.clone();
    bare[0] = sized(json!({ "version": 1, "segments": segs }), 7000);
    let r_bare = room(&bare);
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
    // The first projection after a stroke: a new text of the scene.
    let mut cold = std::time::Duration::ZERO;
    for k in 1..=5 {
        let mut it = items.clone();
        it[0] = with_fog(k);
        let rk = room(&it);
        let t = std::time::Instant::now();
        let _ = see_own(&rk, &|_| None, &mine);
        cold += t.elapsed();
    }
    let cold = cold / 5;
    let sight = see_own(&r, &|_| None, &mine);
    let disk = BTreeMap::new();
    let lenses: crate::board_sight::Lenses<'_> = (&|_| None, &|_| true);
    let m = Moves {
        may_move: &mine,
        play: &Play::FILE,
        annotator: None,
        own: &mine,
    };
    let (k, j) = served_move(140, 2);
    let ops = [Op::Put(k, j), Op::Del("t\n1\n1".to_owned())];
    let _ = check_with(&ops, &r, &sight, &disk, lenses, Some(&m));
    let t = std::time::Instant::now();
    for _ in 0..runs {
        assert!(check_with(&ops, &r, &sight, &disk, lenses, Some(&m)).is_ok());
    }
    let check = t.elapsed() / runs;
    let scene_served = sight
        .shown
        .iter()
        .find(|(k, _)| k.starts_with("s\n"))
        .map_or(0, |(_, v)| v.len());
    println!(
        "MEASURE fog at 4,000 walls, 300 cards, 500 strokes: a player's projection {fogged:?} with the fog ({shown_fog} shown), {plain:?} without ({shown_plain} shown); the first after a stroke {cold:?}; a move's whole check {check:?}; the game master's stroke sends the scene's node, {} bytes; a player is served the scene in {scene_served} bytes",
        with_fog(1).to_string().len()
    );
}
