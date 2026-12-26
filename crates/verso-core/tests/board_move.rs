// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The judge of a token's move (ADR 0121 item 5, step T10): walls and shut
//! doors block, open doors do not, the scene's bounds block, the pause
//! refuses, tokens never block tokens, and a refusal never says where.

use serde_json::{Value, json};
use verso_core::board_move::{Play, Refused, Scene, judge_move, rect_of};

/// A scene of 700 × 700 at (100, 100), a 70-unit grid, with a wall down the
/// middle (x = 450 on the board) from the top to y = 380, a door below it
/// (380 to 450, shut), and the rest of the line open: a gap from 450 down.
fn crypt() -> Value {
    json!({ "id": "s", "type": "group", "x": 100, "y": 100, "width": 700, "height": 700,
        "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 70 },
            "walls": { "version": 1, "segments": [
                { "id": "w1", "line": [350, 0, 350, 280] },
                { "id": "d1", "line": [350, 280, 350, 350], "door": {} },
                { "id": "w2", "line": [350, 350, 350, 420], "blocks": "move" },
                { "id": "zq", "line": [350, 420, 350, 490], "blocks": "zqfuture" }
            ] } } } })
}

fn scenes() -> Vec<Scene> {
    Scene::of_node(&crypt()).into_iter().collect()
}

/// A one-cell token whose box's corner is at (x, y).
fn at(x: f64, y: f64) -> [f64; 4] {
    rect_of(x, y, 70.0, 70.0)
}

#[test]
fn a_move_in_the_open_is_taken_and_a_wall_blocks_it() {
    let s = scenes();
    // Left of the wall, one cell down: nothing in the way.
    assert_eq!(
        judge_move(&s, &at(310.0, 170.0), &at(310.0, 240.0), &Play::FILE),
        Ok(())
    );
    // Through the wall: blocked, whatever its kind (a move-only wall, a
    // kind this build does not know).
    for y in [170.0, 450.0, 520.0] {
        assert_eq!(
            judge_move(&s, &at(380.0, y), &at(450.0, y), &Play::FILE),
            Err(Refused::Blocked),
            "y {y}"
        );
    }
    // Below the wall's end (y = 590 on the board), the gap: taken.
    assert_eq!(
        judge_move(&s, &at(380.0, 660.0), &at(450.0, 660.0), &Play::FILE),
        Ok(())
    );
    // No move at all is no move, even paused.
    let paused = Play {
        door: &|_, _| None,
        paused: &|_| true,
    };
    assert_eq!(
        judge_move(&s, &at(380.0, 170.0), &at(380.0, 170.0), &paused),
        Ok(())
    );
}

#[test]
fn a_shut_door_blocks_and_an_open_one_does_not_as_the_table_keeps_it() {
    let s = scenes();
    let (from, to) = (at(380.0, 380.0), at(450.0, 380.0));
    // The file starts it shut.
    assert_eq!(
        judge_move(&s, &from, &to, &Play::FILE),
        Err(Refused::Blocked)
    );
    // The table keeps it open: taken.
    let open = Play {
        door: &|sc, w| (sc == "s" && w == "d1").then_some(true),
        paused: &|_| false,
    };
    assert_eq!(judge_move(&s, &from, &to, &open), Ok(()));
    // A file that starts it open, the table shut: blocked.
    let mut node = crypt();
    node["verso"]["scene"]["walls"]["segments"][1]["door"] = json!({ "open": true });
    let s2 = vec![Scene::of_node(&node).unwrap()];
    assert_eq!(judge_move(&s2, &from, &to, &Play::FILE), Ok(()));
    let shut = Play {
        door: &|_, _| Some(false),
        paused: &|_| false,
    };
    assert_eq!(judge_move(&s2, &from, &to, &shut), Err(Refused::Blocked));
}

#[test]
fn a_wall_end_and_a_joint_leave_no_gap() {
    let s = scenes();
    // Through the joint of the wall and the door (y = 380 on the board),
    // the door open: the joint is a wall's end, it blocks.
    let open = Play {
        door: &|_, _| Some(true),
        paused: &|_| false,
    };
    assert_eq!(
        judge_move(
            &s,
            &rect_of(380.0, 345.0, 70.0, 70.0),
            &rect_of(450.0, 345.0, 70.0, 70.0),
            &open
        ),
        Err(Refused::Blocked)
    );
    // Along the wall's own line: blocked.
    assert_eq!(
        judge_move(
            &s,
            &rect_of(415.0, 135.0, 70.0, 70.0),
            &rect_of(415.0, 205.0, 70.0, 70.0),
            &Play::FILE
        ),
        Err(Refused::Blocked)
    );
    // Standing on the line (the game master left it there), a step off it
    // to either side is taken.
    for x in [345.0, 485.0] {
        assert_eq!(
            judge_move(
                &s,
                &rect_of(415.0, 135.0, 70.0, 70.0),
                &rect_of(x, 135.0, 70.0, 70.0),
                &Play::FILE
            ),
            Ok(()),
            "to {x}"
        );
    }
}

#[test]
fn the_scenes_bounds_block_and_a_token_in_no_scene_does_not_move() {
    let s = scenes();
    // Out of the scene's box, partly or whole.
    for to in [at(100.0 - 35.0, 170.0), at(900.0, 170.0), at(170.0, 790.0)] {
        assert_eq!(
            judge_move(&s, &at(170.0, 170.0), &to, &Play::FILE),
            Err(Refused::Blocked)
        );
    }
    // To the scene's very edge: taken.
    assert_eq!(
        judge_move(&s, &at(170.0, 170.0), &at(100.0, 170.0), &Play::FILE),
        Ok(())
    );
    // A token outside every scene: no move is its player's.
    assert_eq!(
        judge_move(&s, &at(1000.0, 1000.0), &at(1070.0, 1000.0), &Play::FILE),
        Err(Refused::Blocked)
    );
    // Into another scene: only the server moves between scenes (item 21).
    let mut other = crypt();
    other["id"] = json!("s2");
    other["x"] = json!(800);
    let two = vec![
        Scene::of_node(&crypt()).unwrap(),
        Scene::of_node(&other).unwrap(),
    ];
    assert_eq!(
        judge_move(&two, &at(730.0, 170.0), &at(800.0, 170.0), &Play::FILE),
        Err(Refused::Blocked)
    );
    // A box that grows is no move.
    assert_eq!(
        judge_move(
            &s,
            &at(170.0, 170.0),
            &rect_of(170.0, 240.0, 140.0, 140.0),
            &Play::FILE
        ),
        Err(Refused::Blocked)
    );
    // Not a number: blocked.
    assert_eq!(
        judge_move(
            &s,
            &at(170.0, 170.0),
            &rect_of(f64::NAN, 170.0, 70.0, 70.0),
            &Play::FILE
        ),
        Err(Refused::Blocked)
    );
}

#[test]
fn the_pause_refuses_with_its_own_answer_and_only_in_its_scene() {
    let s = scenes();
    let paused = Play {
        door: &|_, _| None,
        paused: &|sc| sc == "s",
    };
    // Paused: refused as paused, even where a wall would also block.
    assert_eq!(
        judge_move(&s, &at(170.0, 170.0), &at(240.0, 170.0), &paused),
        Err(Refused::Paused)
    );
    assert_eq!(
        judge_move(&s, &at(380.0, 170.0), &at(450.0, 170.0), &paused),
        Err(Refused::Paused)
    );
    let elsewhere = Play {
        door: &|_, _| None,
        paused: &|sc| sc == "other",
    };
    assert_eq!(
        judge_move(&s, &at(170.0, 170.0), &at(240.0, 170.0), &elsewhere),
        Ok(())
    );
    // The words say nothing of where.
    for r in [Refused::Blocked, Refused::Paused] {
        assert!(
            !r.words().chars().any(|c| c.is_ascii_digit()),
            "{}",
            r.words()
        );
    }
}

#[test]
fn tokens_never_block_tokens() {
    // The judge is not told of tokens at all: a move onto a cell another
    // token holds is a move like any other (N-M6).
    let s = scenes();
    assert_eq!(
        judge_move(&s, &at(170.0, 170.0), &at(240.0, 170.0), &Play::FILE),
        Ok(())
    );
}

#[test]
fn walls_with_no_line_are_left_out_and_odd_scenes_have_no_walls() {
    let mut node = crypt();
    node["verso"]["scene"]["walls"]["segments"] =
        json!([{ "id": "x" }, { "line": [1, 2, 3] }, { "line": ["a", 1, 2, 3] }]);
    assert!(Scene::of_node(&node).unwrap().walls.is_empty());
    node["verso"]["scene"]["walls"] = json!("zq");
    assert!(Scene::of_node(&node).unwrap().walls.is_empty());
    assert!(Scene::of_node(&json!({ "id": "n", "x": 0, "y": 0 })).is_none());
}

/// 4,000 walls, a measured size and not a bound (item 7, Q19: no limit), in a lattice of short
/// segments over a 7,000-unit scene, as an imported dungeon has them; a
/// one-cell key move and a long drop judged. Run with
/// `cargo test -p verso-core --release --test board_move -- --ignored --nocapture`.
#[test]
#[ignore = "a measurement, run by hand"]
fn measured_judge_at_four_thousand_walls() {
    let mut segs = Vec::new();
    for i in 0..4000 {
        let (cx, cy) = (
            f64::from(i % 63) * 110.0 + 5.0,
            f64::from(i / 63) * 110.0 + 5.0,
        );
        segs.push(
            json!({ "id": format!("w{i}"), "line": [cx, cy, cx + 60.0, cy + 30.0],
            "door": if i % 10 == 0 { json!({}) } else { Value::Null } }),
        );
    }
    for s in &mut segs {
        if s["door"].is_null() {
            s.as_object_mut().unwrap().remove("door");
        }
    }
    let node = json!({ "id": "s", "x": 0, "y": 0, "width": 7000, "height": 7000,
        "verso": { "scene": { "version": 1, "walls": { "version": 1, "segments": segs } } } });
    let text = node.to_string();
    let n = 2000;
    let t = std::time::Instant::now();
    let mut scene = None;
    for _ in 0..n {
        let v: Value = serde_json::from_str(&text).unwrap();
        scene = Scene::of_node(&v);
    }
    let parse = t.elapsed() / n;
    let t = std::time::Instant::now();
    for _ in 0..n {
        scene = Scene::of_node(&node);
    }
    let read = t.elapsed() / n;
    let s = vec![scene.unwrap()];
    assert_eq!(s[0].walls.len(), 4000);
    let reps = 20_000_u32;
    let t = std::time::Instant::now();
    let mut ok = 0;
    for i in 0..reps {
        let x = f64::from(i % 50) * 110.0 + 70.0;
        if judge_move(
            &s,
            &rect_of(x, 3000.0, 70.0, 70.0),
            &rect_of(x + 70.0, 3000.0, 70.0, 70.0),
            &Play::FILE,
        )
        .is_ok()
        {
            ok += 1;
        }
    }
    let key = t.elapsed() / reps;
    let t = std::time::Instant::now();
    for _ in 0..reps {
        let _ = judge_move(
            &s,
            &rect_of(70.0, 70.0, 70.0, 70.0),
            &rect_of(6800.0, 6800.0, 70.0, 70.0),
            &Play::FILE,
        );
    }
    let long = t.elapsed() / reps;
    println!(
        "4,000 walls ({} bytes of scene JSON): parse {parse:?}, read into the judge's walls {read:?}; \
         a one-cell move {key:?} ({ok} of {reps} taken); a drop across the scene {long:?}",
        text.len()
    );
}
