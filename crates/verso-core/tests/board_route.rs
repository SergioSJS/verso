// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A token's way to a place tapped (ADR 0121 item 5a): round the walls,
//! through what is seen, no corner cut, every step one the judge takes, and
//! none shorter (against a plain search that asks the judge of every step).

use std::collections::{HashMap, VecDeque};

use serde_json::{Value, json};
use verso_core::board_move::{Play, Refused, Scene, judge_move, rect_of};
use verso_core::board_route::{Ask, route};

/// A scene of `w` × `h` cells of 50 at (100, 100), its grid `grid` laid over
/// a square one of 50.
fn scene(w: i32, h: i32, grid: Value, walls: Value) -> Vec<Scene> {
    let mut g = json!({ "type": "square", "size": 50 });
    for (k, v) in grid.as_object().into_iter().flatten() {
        g[k] = v.clone();
    }
    let node = json!({ "id": "s", "type": "group", "x": 100, "y": 100, "width": w * 50, "height": h * 50,
        "verso": { "scene": { "version": 1, "grid": g, "walls": { "version": 1, "segments": walls } } } });
    Scene::of_node(&node).into_iter().collect()
}

/// The middle of the cell (column, row).
fn mid(c: i32, r: i32) -> [f64; 2] {
    [125.0 + f64::from(c) * 50.0, 125.0 + f64::from(r) * 50.0]
}

fn token(c: i32, r: i32) -> [f64; 4] {
    let m = mid(c, r);
    rect_of(m[0] - 25.0, m[1] - 25.0, 50.0, 50.0)
}

fn way(
    s: &[Scene],
    from: (i32, i32),
    to: (i32, i32),
    play: &Play<'_>,
) -> Result<Vec<(i32, i32)>, Refused> {
    way_of(
        s,
        token(from.0, from.1),
        1.0,
        mid(to.0, to.1),
        &|_| true,
        play,
    )
}

/// A way as the cells its middles lie in.
fn way_of(
    s: &[Scene],
    from: [f64; 4],
    cells: f64,
    to: [f64; 2],
    sees: &dyn Fn([f64; 2]) -> bool,
    play: &Play<'_>,
) -> Result<Vec<(i32, i32)>, Refused> {
    let ask = Ask {
        from,
        cells,
        to,
        sees,
    };
    #[allow(clippy::cast_possible_truncation)]
    let cell = |v: f64| ((v - 100.0) / 50.0).floor() as i32;
    Ok(route(s, &ask, play)?
        .into_iter()
        .map(|p| (cell(p[0]), cell(p[1])))
        .collect())
}

/// A wall between two corners of cells.
fn wall(id: &str, a: (i32, i32), b: (i32, i32)) -> Value {
    json!({ "id": id, "line": [a.0 * 50, a.1 * 50, b.0 * 50, b.1 * 50] })
}

#[test]
fn an_open_floor_is_crossed_straight_and_a_wall_gone_round() {
    let s = scene(8, 6, json!({}), json!([]));
    assert_eq!(
        way(&s, (0, 0), (3, 0), &Play::FILE),
        Ok(vec![(1, 0), (2, 0), (3, 0)])
    );
    assert_eq!(
        way(&s, (0, 0), (2, 2), &Play::FILE),
        Ok(vec![(1, 1), (2, 2)])
    );
    // Its own cell: no way to make.
    assert_eq!(way(&s, (2, 2), (2, 2), &Play::FILE), Ok(vec![]));
    // A wall from the top to the fifth row between the columns 1 and 2: down,
    // round its end — and no corner of it cut — and up again.
    let s = scene(8, 6, json!({}), json!([wall("w", (2, 0), (2, 5))]));
    let w = way(&s, (1, 4), (2, 4), &Play::FILE).unwrap();
    assert_eq!(w, vec![(1, 5), (2, 5), (2, 4)]);
    // Shut in: no way, one word.
    let s = scene(8, 6, json!({}), json!([wall("w", (2, 0), (2, 6))]));
    assert_eq!(way(&s, (1, 4), (2, 4), &Play::FILE), Err(Refused::Blocked));
    // Off the scene.
    assert_eq!(way(&s, (1, 4), (1, 9), &Play::FILE), Err(Refused::Blocked));
}

#[test]
fn a_shut_door_is_a_wall_an_open_one_is_not_and_the_pause_refuses() {
    let mut door = wall("d", (2, 2), (2, 3));
    door["door"] = json!({});
    let s = scene(
        5,
        5,
        json!({}),
        json!([wall("a", (2, 0), (2, 2)), door, wall("b", (2, 3), (2, 5))]),
    );
    assert_eq!(way(&s, (0, 2), (4, 2), &Play::FILE), Err(Refused::Blocked));
    let open = Play {
        door: &|_, w| (w == "d").then_some(true),
        paused: &|_| false,
    };
    assert_eq!(
        way(&s, (0, 2), (4, 2), &open),
        Ok(vec![(1, 2), (2, 2), (3, 2), (4, 2)])
    );
    let paused = Play {
        door: &|_, _| Some(true),
        paused: &|_| true,
    };
    assert_eq!(way(&s, (0, 2), (4, 2), &paused), Err(Refused::Paused));
}

#[test]
fn only_what_is_seen_is_walked_and_a_way_round_never_tells_of_a_wall() {
    // The way round goes by the bottom row, which she does not see.
    let s = scene(4, 4, json!({}), json!([wall("w", (2, 0), (2, 3))]));
    let sees = |p: [f64; 2]| p[1] < 250.0;
    let ask = |to| way_of(&s, token(1, 1), 1.0, to, &sees, &Play::FILE);
    assert_eq!(ask(mid(2, 1)), Err(Refused::Blocked));
    assert_eq!(ask(mid(1, 3)), Err(Refused::Blocked));
    assert_eq!(ask(mid(0, 0)), Ok(vec![(0, 0)]));
    assert_eq!(way(&s, (1, 1), (2, 1), &Play::FILE).unwrap().len(), 5);
}

#[test]
fn a_token_of_two_cells_takes_its_whole_box_along() {
    // A gap of one cell in a wall across: a token of one passes, one of two
    // does not; a gap of two lets it through.
    let big = |c: i32, r: i32| {
        let m = mid(c, r);
        rect_of(m[0] - 25.0, m[1] - 25.0, 100.0, 100.0)
    };
    let to = [200.0, 400.0];
    let one = scene(
        6,
        7,
        json!({}),
        json!([wall("a", (0, 3), (2, 3)), wall("b", (3, 3), (6, 3))]),
    );
    assert!(way(&one, (2, 0), (2, 5), &Play::FILE).is_ok());
    assert_eq!(
        way_of(&one, big(2, 0), 2.0, to, &|_| true, &Play::FILE),
        Err(Refused::Blocked)
    );
    let two = scene(
        6,
        7,
        json!({}),
        json!([wall("a", (0, 3), (2, 3)), wall("b", (4, 3), (6, 3))]),
    );
    let ask = Ask {
        from: big(2, 0),
        cells: 2.0,
        to,
        sees: &|_| true,
    };
    let w = route(&two, &ask, &Play::FILE).unwrap();
    // Its middle is a corner of cells all the way.
    assert!(
        w.iter()
            .all(|p| p.iter().all(|v| (v - 100.0) % 50.0 == 0.0)),
        "{w:?}"
    );
    assert_eq!(w.last(), Some(&to));
}

#[test]
fn a_shown_teleport_point_is_gone_round_or_gone_to_and_a_hidden_one_is_neither() {
    let with = |show: bool| {
        let mut p = json!({ "id": "p", "at": [125, 25], "to": "q" });
        if show {
            p["shown"] = json!(true);
        }
        let node = json!({ "id": "s", "type": "group", "x": 100, "y": 100, "width": 300, "height": 150,
            "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 50 },
                "teleports": [p, { "id": "q", "at": [275, 125] }] } } });
        vec![Scene::of_node(&node).unwrap()]
    };
    let straight = vec![(1, 0), (2, 0), (3, 0), (4, 0)];
    let hidden = with(false);
    assert_eq!(way(&hidden, (0, 0), (4, 0), &Play::FILE), Ok(straight));
    let shown = with(true);
    assert!(shown[0].points[0].shown, "the point is read as shown");
    let w = way(&shown, (0, 0), (4, 0), &Play::FILE).unwrap();
    assert!(!w.contains(&(2, 0)) && w.len() == 4, "{w:?}");
    assert_eq!(
        way(&shown, (0, 0), (2, 0), &Play::FILE),
        Ok(vec![(1, 0), (2, 0)])
    );
}

#[test]
fn with_no_grid_the_way_is_a_straight_line_the_judge_takes() {
    let s = scene(
        6,
        6,
        json!({ "snap": false, "shown": false }),
        json!([wall("w", (3, 0), (3, 4))]),
    );
    let go = |to| {
        route(
            &s,
            &Ask {
                from: token(0, 0),
                cells: 1.0,
                to,
                sees: &|_| true,
            },
            &Play::FILE,
        )
    };
    assert_eq!(go([210.0, 333.0]), Ok(vec![[210.0, 333.0]]));
    assert_eq!(go(mid(5, 0)), Err(Refused::Blocked));
}

#[test]
fn on_a_hex_grid_a_step_is_one_of_six() {
    for kind in ["hex-pointy", "hex-flat"] {
        for (angle, size_y) in [(0, 50), (20, 50), (0, 65)] {
            let s = scene(
                12,
                12,
                json!({ "type": kind, "angle": angle, "sizeY": size_y }),
                json!([]),
            );
            let from = rect_of(375.0, 375.0, 50.0, 50.0);
            let ask = |to| {
                route(
                    &s,
                    &Ask {
                        from,
                        cells: 1.0,
                        to,
                        sees: &|_| true,
                    },
                    &Play::FILE,
                )
                .unwrap()
            };
            let far = ask([520.0, 520.0]);
            assert!(
                (3..=6).contains(&far.len()),
                "{kind} {angle} {size_y}: {far:?}"
            );
            // Tapped where it ends: the same way (it ends on a hex's middle).
            assert_eq!(ask(*far.last().unwrap()), far);
            for w in far.windows(2) {
                let d = (w[1][0] - w[0][0]).hypot(w[1][1] - w[0][1]);
                assert!(
                    (40.0..=66.0).contains(&d),
                    "{kind} {angle} {size_y}: a step of {d}"
                );
            }
        }
    }
}

/// A small generator (xorshift): the same scenes on every run.
struct Seed(u64);
impl Seed {
    fn next(&mut self, most: i32) -> i32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        i32::try_from(self.0 % u64::from(most.unsigned_abs())).unwrap_or_default()
    }
}

/// The least cost of a way (in halves of a cell, `5-10-5`), asking the judge
/// of every step: slow and plain.
fn plain(s: &[Scene], side: i32, from: (i32, i32), to: (i32, i32)) -> Option<i32> {
    let ok = |a: (i32, i32), b: (i32, i32)| {
        let on = |c: (i32, i32)| (0..side).contains(&c.0) && (0..side).contains(&c.1);
        on(a) && on(b) && judge_move(s, &token(a.0, a.1), &token(b.0, b.1), &Play::FILE).is_ok()
    };
    let mut best: HashMap<(i32, i32), i32> = HashMap::from([(from, 0)]);
    let mut wait = VecDeque::from([from]);
    while let Some(c) = wait.pop_front() {
        let far = best[&c];
        for (dx, dy) in (-1..=1).flat_map(|x| (-1..=1).map(move |y| (x, y))) {
            let n = (c.0 + dx, c.1 + dy);
            let slant = dx != 0 && dy != 0;
            if (dx, dy) == (0, 0) || !ok(c, n) {
                continue;
            }
            let (a, b) = ((n.0, c.1), (c.0, n.1));
            if slant && !(ok(c, a) && ok(a, n) && ok(c, b) && ok(b, n)) {
                continue;
            }
            let cost = far + if slant { 3 } else { 2 };
            if best.get(&n).is_none_or(|was| cost < *was) {
                best.insert(n, cost);
                wait.push_back(n);
            }
        }
    }
    best.get(&to).copied()
}

#[test]
fn every_step_is_one_the_judge_takes_and_no_way_is_shorter() {
    let mut r = Seed(0x5eed);
    let side = 9;
    let (mut found, mut none) = (0, 0);
    for round in 0..300 {
        // Walls on the lines of the grid and across its cells alike.
        let walls: Vec<Value> = (0..14 + round % 45)
            .map(|i| {
                let (x, y) = (r.next(side * 50), r.next(side * 50));
                let line = if i % 3 == 0 {
                    [x, y, x + r.next(140) - 70, y + r.next(140) - 70]
                } else {
                    let (x, y) = (x / 50 * 50, y / 50 * 50);
                    if i % 2 == 0 {
                        [x, y, x + 100, y]
                    } else {
                        [x, y, x, y + 100]
                    }
                };
                json!({ "id": format!("w{i}"), "line": line })
            })
            .collect();
        let s = scene(side, side, json!({}), json!(walls));
        let from = (r.next(side), r.next(side));
        let to = (r.next(side), r.next(side));
        if from == to {
            continue;
        }
        let want = plain(&s, side, from, to);
        match way(&s, from, to, &Play::FILE) {
            Ok(w) => {
                let mut at = from;
                let mut cost = 0;
                for n in &w {
                    assert_eq!(
                        judge_move(&s, &token(at.0, at.1), &token(n.0, n.1), &Play::FILE),
                        Ok(()),
                        "round {round}: {at:?} to {n:?}"
                    );
                    cost += if at.0 != n.0 && at.1 != n.1 { 3 } else { 2 };
                    at = *n;
                }
                assert_eq!(at, to);
                assert_eq!(Some(cost), want, "round {round}");
                found += 1;
            }
            Err(e) => {
                assert_eq!((e, want), (Refused::Blocked, None), "round {round}");
                none += 1;
            }
        }
    }
    assert!(found > 100 && none > 20, "{found} found, {none} not");
}

/// 4,000 walls over 100 × 100 cells, corner to corner; and a place with no
/// way to it (every cell opened). Run with
/// `cargo test -p verso-core --release --test board_route -- --ignored --nocapture`.
#[test]
#[ignore = "a measurement, run by hand"]
fn measured_way_at_four_thousand_walls() {
    let mut walls: Vec<Value> = (0..4000)
        .map(|i| {
            let (x, y) = (
                f64::from(i % 63) * 79.0 + 5.0,
                f64::from(i / 63) * 78.0 + 5.0,
            );
            json!({ "id": format!("w{i}"), "line": [x, y, x + 45.0, y + 20.0] })
        })
        .collect();
    let open = scene(100, 100, json!({}), json!(walls));
    walls.push(wall("shut-a", (98, 98), (98, 100)));
    walls.push(wall("shut-b", (98, 98), (100, 98)));
    let shut = scene(100, 100, json!({}), json!(walls));
    for (name, s, cells) in [
        ("a way", &open, 1.0),
        ("no way", &shut, 1.0),
        ("a way of a token of 3", &open, 3.0),
    ] {
        let m = mid(0, 0);
        let side = 50.0 * cells;
        let from = rect_of(m[0] - 25.0, m[1] - 25.0, side, side);
        let ask = Ask {
            from,
            cells,
            to: mid(99, 99),
            sees: &|_| true,
        };
        let n = 50;
        let t = std::time::Instant::now();
        let mut steps = None;
        for _ in 0..n {
            steps = route(s, &ask, &Play::FILE).ok().map(|w| w.len());
        }
        println!("{name}: {:?} each, steps {steps:?}", t.elapsed() / n);
    }
}
