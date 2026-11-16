// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A player is served only the keys of a board the inventory knows, and
//! brings no other (ADR 0121 T0's second half, decided 2026-11-16; N-I3):
//! of a node, an edge and a drawn element, the keys `canvas_keys` classes
//! and JSON Canvas's own. The room's `see` and the file's `shape_canvas`
//! cut by the same lists as a reader's projection; `check` refuses a put
//! that brings a key outside them (a token, a teleport point, walls, a key
//! nobody knows), and `lay_over` a file that does. What the game master
//! wrote and the player was never shown stays: an honest edit is taken,
//! and the keys are laid back from the room or the disk.

use serde_json::{Value, json};

use super::*;

/// What only the game master is served.
const CANARIES: &[&str] = &[
    "zqout",
    "zqversokey",
    "zqedgeout",
    "zqedgeverso",
    "zqdrawnkey",
    "zqmine",
];

fn entry(v: &Value) -> (String, String) {
    let id = v["id"].as_str().unwrap();
    let ver = v["version"].as_i64().unwrap_or(1);
    let nonce = v["versionNonce"].as_i64().unwrap_or(7);
    (format!("{id}\n{ver}\n{nonce}"), v.to_string())
}

fn canvas_card() -> Value {
    json!({ "id": "c", "type": "text", "text": "aberto", "x": 0, "y": 0, "width": 100, "height": 50,
        "color": "2", "zqout": { "plugin": 1 },
        "verso": { "pin": true, "groups": ["g"], "zqversokey": 1 } })
}

fn canvas_plain() -> Value {
    json!({ "id": "c2", "type": "text", "text": "outro", "x": 300, "y": 0, "width": 100, "height": 50 })
}

fn canvas_edge() -> Value {
    json!({ "id": "e", "fromNode": "c", "toNode": "c2", "label": "liga", "zqedgeout": 1,
        "verso": { "relation": "conhece", "zqedgeverso": 1 } })
}

fn drawn() -> Value {
    json!({ "id": "d", "type": "rectangle", "x": 500, "y": 500, "width": 9, "height": 9,
        "version": 2, "versionNonce": 4, "index": "a4", "isDeleted": false,
        "customData": { "verso": { "traced": true, "zqdrawnkey": 1 } }, "verso": { "zqmine": 1 } })
}

fn element(canvas: Value, kind: &str, version: i64) -> Value {
    let mut e = json!({ "id": canvas["id"], "type": kind, "x": canvas["x"], "y": canvas["y"],
        "width": canvas["width"], "height": canvas["height"], "version": version, "versionNonce": 3,
        "index": "a1", "isDeleted": false, "customData": { "canvas": canvas } });
    if kind == "arrow" {
        e["x"] = json!(100);
        e["y"] = json!(20);
        e["width"] = json!(200);
        e["height"] = json!(1);
        e["startBinding"] = json!({ "elementId": "c" });
        e["endBinding"] = json!({ "elementId": "c2" });
    }
    e
}

fn room() -> Entries {
    [
        element(canvas_card(), "embeddable", 3),
        element(canvas_plain(), "embeddable", 3),
        element(canvas_edge(), "arrow", 3),
        drawn(),
    ]
    .iter()
    .map(entry)
    .collect()
}

fn disk() -> Value {
    json!({ "nodes": [canvas_card(), canvas_plain()], "edges": [canvas_edge()],
        "verso": { "version": 1, "drawing": [drawn()] } })
}

fn none(_: &str) -> Option<String> {
    None
}

fn all(_: &str) -> bool {
    true
}

fn clean(what: &str, text: &str) {
    for c in CANARIES {
        assert!(!text.contains(c), "{what}: {c} reached a player: {text}");
    }
}

#[test]
fn a_player_is_served_only_the_keys_the_inventory_knows() {
    let s = see(&room(), &none);
    assert_eq!(s.shown.len(), 4);
    for shown in s.shown.values() {
        clean("the room", shown);
    }
    let all_shown = s.shown.values().cloned().collect::<String>();
    for kept in [
        "\"aberto\"",
        "\"pin\"",
        "\"groups\"",
        "\"color\"",
        "\"conhece\"",
        "\"liga\"",
        "\"traced\"",
    ] {
        assert!(all_shown.contains(kept), "{kept} lost: {all_shown}");
    }
    let shaped = shape_canvas(&disk(), &none);
    clean("the file", &shaped.to_string());
    assert_eq!(shaped["nodes"][0]["verso"]["pin"], true, "{shaped}");
    assert_eq!(shaped["edges"][0]["verso"]["relation"], "conhece");
    assert_eq!(
        shaped["verso"]["drawing"][0]["customData"]["verso"]["traced"],
        true
    );
    clean("the file's text", &shaped_text(&disk().to_string(), &none));
}

/// The element of `id` as the player was shown it, changed by `edit`, at
/// the next version: one put.
fn their_put(s: &Sight, id: &str, edit: impl Fn(&mut Value)) -> Vec<Op> {
    let (_, shown) = s
        .shown
        .iter()
        .find(|(k, _)| k.starts_with(&format!("{id}\n")))
        .unwrap();
    let mut v: Value = serde_json::from_str(shown).unwrap();
    edit(&mut v);
    v["version"] = json!(v["version"].as_i64().unwrap() + 1);
    let (k, json) = entry(&v);
    vec![Op::Put(k, json)]
}

fn canvas(v: &mut Value) -> &mut Value {
    &mut v["customData"]["canvas"]
}

fn judged(ops: &[Op]) -> Result<(), &'static str> {
    let r = room();
    let s = see(&r, &none);
    check(ops, &r, &s, &BTreeMap::new(), &none, &all)
}

#[test]
fn a_players_put_that_brings_a_key_they_are_not_served_is_refused() {
    let r = room();
    let s = see(&r, &none);
    for (what, ops) in [
        (
            "a token",
            their_put(&s, "c", |v| {
                canvas(v)["verso"]["token"] = json!({ "owner": "ana" });
            }),
        ),
        (
            "a teleport point",
            their_put(&s, "c", |v| {
                canvas(v)["verso"]["teleport"] = json!({ "to": "s2" });
            }),
        ),
        (
            "walls on a node",
            their_put(&s, "c", |v| {
                canvas(v)["verso"]["walls"] = json!([[0, 0, 9, 9]]);
            }),
        ),
        (
            "an unknown verso key",
            their_put(&s, "c", |v| {
                canvas(v)["verso"]["zqnew"] = json!(1);
            }),
        ),
        (
            "the game master's key changed",
            their_put(&s, "c", |v| {
                canvas(v)["verso"]["zqversokey"] = json!(2);
            }),
        ),
        (
            "an unknown key outside verso",
            their_put(&s, "c", |v| {
                canvas(v)["zqnew"] = json!(1);
            }),
        ),
        (
            "an edge's unknown key",
            their_put(&s, "e", |v| {
                canvas(v)["verso"]["zqnew"] = json!(1);
            }),
        ),
        (
            "a drawn element's unknown key",
            their_put(&s, "d", |v| {
                v["customData"]["verso"]["zqnew"] = json!(1);
            }),
        ),
    ] {
        assert_eq!(judged(&ops), Err(GM_KEYS), "{what}");
    }
    // A new card with a token, and a new group made a scene.
    let token = element(
        json!({ "id": "n", "type": "file", "file": "Livre.md", "x": 900, "y": 0, "width": 9, "height": 9,
            "verso": { "token": { "owner": "ana" } } }),
        "embeddable",
        1,
    );
    let (k, j) = entry(&token);
    assert_eq!(judged(&[Op::Put(k, j)]), Err(GM_KEYS));
    let scene = element(
        json!({ "id": "g", "type": "group", "x": 900, "y": 0, "width": 9, "height": 9,
            "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 9 } } } }),
        "frame",
        1,
    );
    let (k, j) = entry(&scene);
    assert!(judged(&[Op::Put(k, j)]).is_err());
}

#[test]
fn an_honest_edit_of_a_card_the_game_master_wrote_keys_on_is_taken_and_keeps_them() {
    let r = room();
    let s = see(&r, &none);
    // As they were shown it: the game master's keys not there.
    let ops = their_put(&s, "c", |v| {
        v["customData"]["canvas"]["text"] = json!("mudado");
        v["x"] = json!(5);
    });
    assert_eq!(judged(&ops), Ok(()));
    let Op::Put(k, j) = &ops[0] else {
        unreachable!()
    };
    let kept: Value = serde_json::from_str(&lay_back_put(k, j, &r)).unwrap();
    let c = &kept["customData"]["canvas"];
    assert_eq!(c["text"], "mudado");
    assert_eq!(c["zqout"], json!({ "plugin": 1 }));
    assert_eq!(c["verso"]["zqversokey"], 1);
    assert_eq!(c["verso"]["pin"], true);
    // A room no window drew the file into: laid back from the file.
    let empty = Entries::new();
    let put = [(k.clone(), j.clone())];
    assert!(!j.contains("zqversokey"), "{j}");
    let from_file = lay_back_puts(&put, &empty, &disk().to_string());
    assert!(from_file[0].1.contains("zqversokey"), "{from_file:?}");
    assert_eq!(lay_back_puts(&put, &empty, "")[0].1, *j);
    // Carried back as the room holds it: taken too.
    let (_, whole) = r.iter().find(|(k, _)| k.starts_with("c\n")).unwrap();
    let mut v: Value = serde_json::from_str(whole).unwrap();
    v["customData"]["canvas"]["text"] = json!("mudado");
    v["version"] = json!(4);
    let (k, j) = entry(&v);
    assert_eq!(judged(&[Op::Put(k, j)]), Ok(()));
    // The edge and the drawn element: theirs to move, the rest laid back.
    for id in ["e", "d"] {
        let ops = their_put(&s, id, |v| v["x"] = json!(7));
        assert_eq!(judged(&ops), Ok(()), "{id}");
        let Op::Put(k, j) = &ops[0] else {
            unreachable!()
        };
        let kept = lay_back_put(k, j, &r);
        let word = if id == "e" {
            "zqedgeverso"
        } else {
            "zqdrawnkey"
        };
        assert!(kept.contains(word), "{id}: {kept}");
    }
}

#[test]
fn the_file_a_players_window_makes_keeps_the_game_masters_keys_and_brings_none() {
    let d = disk();
    let shown = shape_canvas(&d, &none);
    let mut theirs = shown.clone();
    theirs["nodes"][0]["text"] = json!("mudado");
    theirs["edges"][0]["label"] = json!("outra");
    theirs["verso"]["drawing"][0]["x"] = json!(1);
    let out = lay_over(&d, &theirs, &none, &all).expect("an honest save");
    assert_eq!(out["nodes"][0]["text"], "mudado");
    assert_eq!(out["nodes"][0]["zqout"], json!({ "plugin": 1 }));
    assert_eq!(out["nodes"][0]["verso"]["zqversokey"], 1);
    assert_eq!(out["edges"][0]["label"], "outra");
    assert_eq!(out["edges"][0]["zqedgeout"], 1);
    assert_eq!(out["edges"][0]["verso"]["zqedgeverso"], 1);
    let dr = &out["verso"]["drawing"][0];
    assert_eq!(dr["x"], 1);
    assert_eq!(dr["customData"]["verso"]["zqdrawnkey"], 1);
    assert_eq!(dr["verso"]["zqmine"], 1);
    // Carried back unchanged, the whole disk's: taken.
    assert!(lay_over(&d, &d, &none, &all).is_some());
    for (what, edit) in [
        (
            "a token",
            Box::new(|t: &mut Value| t["nodes"][0]["verso"]["token"] = json!({ "owner": "ana" }))
                as Box<dyn Fn(&mut Value)>,
        ),
        (
            "an unknown key outside verso",
            Box::new(|t: &mut Value| t["nodes"][1]["zqnew"] = json!(1)),
        ),
        (
            "a new card with a teleport point",
            Box::new(|t: &mut Value| {
                t["nodes"].as_array_mut().unwrap().push(json!({ "id": "n", "type": "text", "text": "x",
                    "x": 900, "y": 0, "width": 9, "height": 9, "verso": { "teleport": { "to": "s" } } }));
            }),
        ),
        (
            "an edge's unknown key",
            Box::new(|t: &mut Value| t["edges"][0]["verso"]["zqnew"] = json!(1)),
        ),
        (
            "a drawn element's unknown key",
            Box::new(|t: &mut Value| {
                t["verso"]["drawing"][0]["customData"]["verso"]["zqnew"] = json!(1);
            }),
        ),
    ] {
        let mut t = shown.clone();
        edit(&mut t);
        assert!(lay_over(&d, &t, &none, &all).is_none(), "{what}");
    }
}
