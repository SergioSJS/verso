// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use std::collections::BTreeSet;

use serde_json::json;
use verso_core::board_move::{BLOCKED, PAUSED, Play, Rect, Scene, rect_of};

use super::{Last, Undos, fact_ok, flagged, judge};
use crate::board_sight::Entries;

fn cell(x: f64, y: f64) -> Rect {
    rect_of(x, y, 70.0, 70.0)
}

/// A hall with a door down its middle (shut unless `open`), and a cellar.
fn scenes(open: bool) -> Vec<Scene> {
    let walls = json!({ "walls": { "version": 1, "segments": [
        { "id": "w", "line": [350, 0, 350, 280] },
        { "id": "d", "line": [350, 280, 350, 350], "door": { "open": open } },
        { "id": "w2", "line": [350, 350, 350, 700] } ] } });
    vec![
        Scene::of("s", (0.0, 0.0, 700.0, 700.0), Some(&walls)),
        Scene::of("cellar", (1000.0, 0.0, 700.0, 700.0), None),
    ]
}

fn room(keys: &[&str]) -> Entries {
    keys.iter()
        .map(|k| ((*k).to_owned(), "{}".to_owned()))
        .collect()
}

fn teleport() -> Last {
    Last {
        account: "ana".to_owned(),
        from: cell(210.0, 490.0),
        to: cell(1070.0, 70.0),
        via: Some(cell(420.0, 70.0)),
        key: "t\n4\n9".to_owned(),
    }
}

#[test]
fn only_the_fact_of_an_undo_is_taken_and_names_its_token() {
    let s = |v: &str| yrs::Any::String(v.into());
    assert!(fact_ok("back:12", &s("t\n1")));
    assert!(!fact_ok("back:12", &yrs::Any::Bool(true)));
    assert!(!fact_ok("edit:12", &s("t\n1")));
    assert!(!fact_ok("back:12", &s(&"x".repeat(600))));
    let facts = [
        ("back:1".to_owned(), s("t\n3")),
        ("back:2".to_owned(), s("u")),
        ("edit:1".to_owned(), s("v\n1")),
    ];
    let got = flagged(facts.iter().map(|(k, v)| (k.as_str(), v)));
    assert_eq!(got, ["t", "u"].map(str::to_owned).into_iter().collect());
}

#[test]
fn an_undo_is_the_exact_reverse_of_her_last_move_not_moved_since() {
    let mut u = Undos::default();
    u.moved("t", teleport());
    let want: BTreeSet<String> = ["t".to_owned()].into();
    let now = room(&["t\n1\n5", "t\n4\n9", "u\n7\n1"]);
    assert_eq!(u.candidates("ana", &want, &now).len(), 1);
    // Another's account, a token not flagged, a later entry of it.
    assert!(u.candidates("bia", &want, &now).is_empty());
    assert!(u.candidates("ana", &BTreeSet::new(), &now).is_empty());
    for later in ["t\n5\n1", "t\n4\n2"] {
        let moved = room(&["t\n4\n9", later]);
        assert!(u.candidates("ana", &want, &moved).is_empty(), "{later}");
    }
    // The room made again: its entry gone.
    assert!(u.candidates("ana", &want, &room(&["t\n1\n5"])).is_empty());
    // Only the exact reverse.
    let l = teleport();
    assert_eq!(
        l.undone_by(&cell(1070.0, 70.0), &cell(210.0, 490.0)),
        Some(Some(cell(420.0, 70.0)))
    );
    assert_eq!(l.undone_by(&cell(1070.0, 70.0), &cell(210.0, 420.0)), None);
    assert_eq!(l.undone_by(&cell(1140.0, 70.0), &cell(210.0, 490.0)), None);
    // Put again where it stands: her record follows the entry.
    u.stood("t", "bia", ("t\n4\n9", "t\n5\n1"));
    assert_eq!(u.get("t").map(|l| l.key.as_str()), Some("t\n4\n9"));
    u.stood("t", "ana", ("t\n4\n9", "t\n5\n1"));
    assert_eq!(u.get("t").map(|l| l.key.as_str()), Some("t\n5\n1"));
}

#[test]
fn a_teleports_undo_crosses_back_judged_from_the_point() {
    let paused_none = |_: &str| false;
    let no_door = |_: &str, _: &str| None;
    let play = Play {
        door: &no_door,
        paused: &paused_none,
    };
    let l = teleport();
    let back = (&l.to, &l.from);
    // The door open: back across; shut: blocked, a plain move's words.
    assert_eq!(judge(&scenes(true), back, l.via, &play, &|_| false), Ok(()));
    assert_eq!(
        judge(&scenes(false), back, l.via, &play, &|_| false),
        Err(BLOCKED)
    );
    // The scene she left unseen: blocked; either scene paused: paused.
    assert_eq!(
        judge(&scenes(true), back, l.via, &play, &|s| s == "s"),
        Err(BLOCKED)
    );
    for p in ["s", "cellar"] {
        let paused = |s: &str| s == p;
        let play = Play {
            door: &no_door,
            paused: &paused,
        };
        assert_eq!(
            judge(&scenes(true), back, l.via, &play, &|_| false),
            Err(PAUSED),
            "{p}"
        );
    }
    // A plain move's undo is a plain move: across scenes, blocked.
    assert_eq!(
        judge(&scenes(true), back, None, &play, &|_| false),
        Err(BLOCKED)
    );
    assert_eq!(
        judge(
            &scenes(true),
            (&cell(70.0, 70.0), &cell(140.0, 70.0)),
            None,
            &play,
            &|_| false
        ),
        Ok(())
    );
}
