// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A scene's keys reach a player only through their allowlist (ADR 0121
//! item 1, step T1). A scene is a group node with `verso.scene`: a player's
//! window is served its grid (what it needs to draw it), never the map it
//! names, what it was aligned on, a key a later step writes there — fog,
//! walls, lights — nor a grid key this build does not know. Checked against
//! a real server on each way a player is handed the board (Ana, who edits
//! it: her room's snapshot and base, what the game master changes after,
//! `read_text`; Bia, who only sees it: `read_text` and what her device
//! syncs), and on the pure cut. Inside a scene a player changes nothing
//! (N-I4: the room's check and the file their window makes), and a change
//! of what they are not served tells them nothing (N-I5).

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::access::Level;
use crate::board_sight::{self, Class, Op};
use crate::collab_board::tests::put;
use crate::tests_board_players::{PATH, access, exchange, hear, join, seeded, send};
use crate::tests_campaign::{Mesa, mesa};

/// What only the game master is served of the scene.
const CANARIES: &[&str] = &[
    "zqfog",
    "zqwall",
    "zqgridkey",
    "zqanchorhash",
    "zqsecretmap",
];

fn scene() -> Value {
    json!({ "version": 1,
        "grid": { "type": "hex-pointy", "size": 70, "origin": [35, 35], "unit": "ft", "distance": 5, "snap": true, "zqgridkey": 1 },
        "map": "zqsecretmap",
        "anchor": { "size": [800, 600], "box": [0, 0, 800, 600], "hash": "zqanchorhash" },
        // A key of a later step (the lights of T12): served nothing. (A
        // `fog` here is T11a's painted fog, which covers the scene whole
        // since T11a′.)
        "lights": { "v": 1, "zqfog": 1 },
        "walls": [["zqwall"]] })
}

fn group() -> Value {
    json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 800, "height": 600, "verso": { "scene": scene() } })
}

fn board() -> String {
    json!({
        "nodes": [
            group(),
            { "id": "zqsecretmap", "type": "file", "file": "Mapa.png", "x": 0, "y": 0, "width": 800, "height": 600, "verso": { "map": true, "secret": true } },
            { "id": "c-open", "type": "file", "file": "Livre.md", "x": 900, "y": 0, "width": 200, "height": 100 },
        ],
        "edges": [],
        "verso": { "version": 1 },
    })
    .to_string()
}

/// The scene a player is served: the grid's public keys, nothing else —
/// not the map it names nor what it was aligned on. `left`: the scene was
/// moved and its map was not, which is told as one word
/// (`verso_core::scene_anchor::ADRIFT`).
fn served_scene(seen: &Value, left: bool, what: &str) {
    let nodes = seen["nodes"].as_array().unwrap();
    let s = nodes.iter().find(|n| n["id"] == "s").expect(what);
    let sc = &s["verso"]["scene"];
    assert_eq!(sc["grid"]["type"], "hex-pointy", "{what}: {seen}");
    assert_eq!(sc["grid"]["size"], 70, "{what}");
    assert_eq!(sc["grid"]["unit"], "ft", "{what}");
    let mut keys: Vec<&String> = sc.as_object().unwrap().keys().collect();
    keys.sort();
    let served: &[&str] = if left {
        &["adrift", "grid", "version"]
    } else {
        &["grid", "version"]
    };
    assert_eq!(keys, served, "{what}: {seen}");
}

/// The game master makes the board and draws it into the room.
async fn master_draws(m: &mut Mesa) -> yrs::Doc {
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(board()) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let (_, copy, _) = join(&mut m.owner, &[]).await;
    let frame = json!({ "type": "frame", "x": 0, "y": 0, "width": 800, "height": 600, "index": "a0", "name": "Cripta",
        "customData": { "canvas": group() } });
    let card = json!({ "type": "embeddable", "x": 900, "y": 0, "width": 200, "height": 100, "index": "a1",
        "link": "https://verso.invalid/board-node",
        "customData": { "canvas": { "id": "c-open", "type": "file", "file": "Livre.md", "x": 900, "y": 0, "width": 200, "height": 100 } } });
    let map = json!({ "type": "embeddable", "x": 0, "y": 0, "width": 800, "height": 600, "index": "a2",
        "link": "https://verso.invalid/board-node",
        "customData": { "canvas": { "id": "zqsecretmap", "type": "file", "file": "Mapa.png", "x": 0, "y": 0, "width": 800, "height": 600, "verso": { "map": true, "secret": true } } } });
    let updates = [
        put(&copy.doc, "s", 1, 5, &frame),
        put(&copy.doc, "zqsecretmap", 1, 5, &map),
        put(&copy.doc, "c-open", 1, 5, &card),
        seeded(&copy.doc),
    ];
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    copy.doc
}

fn text_of(read: &Value) -> Value {
    let text = read["ok"]["text"]
        .as_str()
        .or_else(|| read["ok"].as_str())
        .unwrap_or_default();
    serde_json::from_str(text).unwrap_or(Value::Null)
}

#[test]
fn a_player_who_edits_the_board_is_served_the_grid_and_nothing_else_of_the_scene() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_draws(&mut m).await;
        let whole = m.owner.call("read_text", json!({ "path": PATH })).await;
        let whole = whole["ok"]["text"].as_str().unwrap().to_owned();
        for word in CANARIES {
            assert!(whole.contains(word), "{word} is the game master's: {whole}");
        }
        // Her room: the snapshot at the join (every frame checked) and its base.
        let (joined, ana, _) = join(&mut m.ana, CANARIES).await;
        assert_eq!(joined["ok"]["kind"], "board", "{joined}");
        let frame = ana.element("s").expect("the scene's frame");
        assert_eq!(
            frame["customData"]["canvas"]["verso"]["scene"]["grid"]["type"],
            "hex-pointy"
        );
        served_scene(&serde_json::from_str(&ana.base()).unwrap(), false, "base");
        let hers = |ana: &crate::tests_board_players::Copy| {
            ana.element("s").expect("the scene's frame")["customData"]["canvas"].clone()
        };
        assert!(hers(&ana)["verso"]["scene"].get("adrift").is_none());
        // The game master's next change of the scene: cut the same way. Its
        // map stayed where it was: she is told that, and draws no grid until
        // the two go together again.
        let frame_at = |x: i64| {
            let mut frame = json!({ "type": "frame", "x": x, "y": 0, "width": 800, "height": 600, "index": "a0", "name": "Cripta",
                "customData": { "canvas": group() } });
            frame["customData"]["canvas"]["x"] = json!(x);
            frame
        };
        let (sent, _) = send(&mut m.owner, &put(&gm, "s", 2, 9, &frame_at(10)), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        ana.take(&hear(&mut m.ana, 300, CANARIES).await);
        served_scene(&json!({ "nodes": [hers(&ana)] }), true, "her room");
        let (sent, _) = send(&mut m.owner, &put(&gm, "s", 3, 9, &frame_at(0)), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        ana.take(&hear(&mut m.ana, 300, CANARIES).await);
        served_scene(
            &json!({ "nodes": [hers(&ana)] }),
            false,
            "her room, put back",
        );
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), CANARIES).await;
            served_scene(&text_of(&read), false, cmd);
        }
    });
}

#[test]
fn a_player_who_only_sees_the_board_reads_and_syncs_the_scene_cut() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        access(&m, &[]);
        master_draws(&mut m).await;
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.bia, cmd, json!({ "path": PATH }), CANARIES).await;
            served_scene(&text_of(&read), false, cmd);
        }
        let (piece, _) = exchange(
            &mut m.bia,
            "sync_read",
            json!({ "path": PATH, "offset": 0 }),
            CANARIES,
        )
        .await;
        let bytes = STANDARD
            .decode(piece["ok"]["data"].as_str().unwrap())
            .unwrap();
        let text = String::from_utf8(bytes).unwrap();
        served_scene(&serde_json::from_str(&text).unwrap(), false, "sync_read");
    });
}

fn entry(id: &str, v: &Value) -> (String, String) {
    let mut v = v.clone();
    v["id"] = json!(id);
    v["version"] = json!(1);
    v["versionNonce"] = json!(1);
    (format!("{id}\n1\n1"), v.to_string())
}

#[test]
fn a_players_edit_of_the_scene_node_is_refused() {
    let frame = json!({ "type": "frame", "x": 0, "y": 0, "width": 800, "height": 600, "customData": { "canvas": group() } });
    let card = json!({ "type": "embeddable", "x": 900, "y": 0, "width": 200, "height": 100,
        "customData": { "canvas": { "id": "c", "type": "text", "text": "x", "x": 900, "y": 0, "width": 200, "height": 100 } } });
    let room: board_sight::Entries = [entry("s", &frame), entry("c", &card)].into();
    let lock = |_: &str| None;
    let sees = |_: &str| true;
    let sight = board_sight::see(&room, &lock);
    let disk = std::collections::BTreeMap::<String, Class>::new();
    // Moving it, or deleting it.
    let mut moved = frame.clone();
    moved["x"] = json!(50);
    let mut put_moved = entry("s", &moved);
    put_moved.0 = "s\n2\n2".to_owned();
    let mut m2: Value = serde_json::from_str(&put_moved.1).unwrap();
    m2["version"] = json!(2);
    m2["versionNonce"] = json!(2);
    put_moved.1 = m2.to_string();
    for ops in [
        vec![Op::Put(put_moved.0.clone(), put_moved.1.clone())],
        vec![Op::Del("s\n1\n1".to_owned())],
    ] {
        assert_eq!(
            board_sight::check(&ops, &room, &sight, &disk, &lock, &sees),
            Err("a scene is the game master's")
        );
    }
    // Making a card a scene.
    let mut card2 = card.clone();
    card2["customData"]["canvas"]["verso"] =
        json!({ "scene": { "grid": { "type": "square", "size": 10 } } });
    let mut e = entry("c", &card2);
    e.0 = "c\n2\n2".to_owned();
    let mut v: Value = serde_json::from_str(&e.1).unwrap();
    v["version"] = json!(2);
    v["versionNonce"] = json!(2);
    assert_eq!(
        board_sight::check(
            &[Op::Put(e.0, v.to_string())],
            &room,
            &sight,
            &disk,
            &lock,
            &sees
        ),
        Err("a scene is the game master's")
    );
    // Moving the card is theirs.
    let mut card3 = card.clone();
    card3["x"] = json!(950);
    let mut e = entry("c", &card3);
    e.0 = "c\n2\n2".to_owned();
    let mut v: Value = serde_json::from_str(&e.1).unwrap();
    v["version"] = json!(2);
    v["versionNonce"] = json!(2);
    assert_eq!(
        board_sight::check(
            &[Op::Put(e.0, v.to_string())],
            &room,
            &sight,
            &disk,
            &lock,
            &sees
        ),
        Ok(())
    );
}

#[test]
fn a_players_save_keeps_the_disks_scene() {
    let disk: Value = serde_json::from_str(&board()).unwrap();
    let lock = |_: &str| None;
    let sees = |_: &str| true;
    // What the player was served, the scene cut, and the scene moved and its
    // keys dropped by their window: the disk's scene stays whole.
    let mut theirs = board_sight::shape_canvas(&disk, &lock);
    theirs["nodes"][0]["x"] = json!(99);
    let out = board_sight::lay_over(&disk, &theirs, &lock, &sees).expect("a save");
    let s = out["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|n| n["id"] == "s")
        .unwrap();
    assert_eq!(s["x"], 0);
    assert_eq!(s["verso"]["scene"], scene());
    // Their window dropped the scene: still there.
    let mut gone = board_sight::shape_canvas(&disk, &lock);
    gone["nodes"]
        .as_array_mut()
        .unwrap()
        .retain(|n| n["id"] != "s");
    let out = board_sight::lay_over(&disk, &gone, &lock, &sees).expect("a save");
    assert!(
        out["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .any(|n| n["id"] == "s")
    );
    // A scene of theirs, new or made of a card: refused.
    let mut made = board_sight::shape_canvas(&disk, &lock);
    made["nodes"].as_array_mut().unwrap().push(json!({ "id": "n", "type": "group", "x": 0, "y": 0, "width": 9, "height": 9, "verso": { "scene": {} } }));
    assert!(board_sight::lay_over(&disk, &made, &lock, &sees).is_none());
    let mut turned = board_sight::shape_canvas(&disk, &lock);
    for n in turned["nodes"].as_array_mut().unwrap() {
        if n["id"] == "c-open" {
            n["verso"] = json!({ "scene": { "grid": { "type": "square", "size": 9 } } });
        }
    }
    assert!(board_sight::lay_over(&disk, &turned, &lock, &sees).is_none());
    // The shaped file holds no canary.
    let shaped = board_sight::shaped_text(&board(), &lock);
    for word in CANARIES {
        assert!(!shaped.contains(word), "{word}: {shaped}");
    }
}

#[test]
fn a_change_of_what_a_player_is_not_served_of_the_scene_tells_them_nothing() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_draws(&mut m).await;
        let (_, ana, _) = join(&mut m.ana, CANARIES).await;
        hear(&mut m.ana, 200, CANARIES).await;
        // Five changes of the lights (a key no player is served): no message.
        for n in 0..5_i64 {
            let mut frame = json!({ "type": "frame", "x": 0, "y": 0, "width": 800, "height": 600, "index": "a0", "name": "Cripta",
                "customData": { "canvas": group() } });
            frame["customData"]["canvas"]["verso"]["scene"]["lights"] =
                json!({ "v": 1, "zqfog": n });
            let (sent, _) = send(&mut m.owner, &put(&gm, "s", 10 + n, 20 + n, &frame), &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
        }
        let heard = hear(&mut m.ana, 500, CANARIES).await;
        let updates: Vec<&Value> = heard
            .iter()
            .filter(|e| e["event"] == "collab-update")
            .collect();
        assert!(
            updates.is_empty(),
            "the lights' changes were told her: {updates:?}"
        );
        // A change she is served (the grid's size) is told.
        let mut frame = json!({ "type": "frame", "x": 0, "y": 0, "width": 800, "height": 600, "index": "a0", "name": "Cripta",
            "customData": { "canvas": group() } });
        frame["customData"]["canvas"]["verso"]["scene"]["grid"]["size"] = json!(64);
        let (sent, _) = send(&mut m.owner, &put(&gm, "s", 30, 40, &frame), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let heard = hear(&mut m.ana, 500, CANARIES).await;
        crate::tests_board_players::Copy::take_into(&ana.doc, &heard);
        assert_eq!(
            ana.element("s").unwrap()["customData"]["canvas"]["verso"]["scene"]["grid"]["size"],
            64
        );
    });
}

fn room_of(items: &[(&str, Value)]) -> board_sight::Entries {
    items.iter().map(|(id, v)| entry(id, v)).collect()
}

fn bumped(id: &str, v: &Value) -> Op {
    let mut v = v.clone();
    v["id"] = json!(id);
    v["version"] = json!(2);
    v["versionNonce"] = json!(2);
    Op::Put(format!("{id}\n2\n2"), v.to_string())
}

fn card_at(x: i64, y: i64) -> Value {
    json!({ "type": "embeddable", "x": x, "y": y, "width": 100, "height": 100,
        "customData": { "canvas": { "id": "c", "type": "text", "text": "x", "x": x, "y": y, "width": 100, "height": 100 } } })
}

#[test]
fn inside_a_scene_a_player_changes_nothing_in_the_room() {
    let frame = json!({ "type": "frame", "x": 0, "y": 0, "width": 800, "height": 600, "customData": { "canvas": group() } });
    let lock = |_: &str| None;
    let sees = |_: &str| true;
    let disk = std::collections::BTreeMap::<String, Class>::new();
    let judge = |room: &board_sight::Entries, ops: &[Op]| {
        let sight = board_sight::see(room, &lock);
        board_sight::check(ops, room, &sight, &disk, &lock, &sees)
    };
    const INSIDE: Result<(), &str> = Err("inside a scene only the game master changes anything");
    // The scene's map is on the board (a scene naming a map that is not
    // there is a copy made outside the window, covered whole for a player:
    // `board_fog_items`).
    let map = json!({ "type": "embeddable", "x": 0, "y": 0, "width": 800, "height": 600,
        "customData": { "canvas": { "id": "zqsecretmap", "type": "file", "file": "Mapa.png", "x": 0, "y": 0, "width": 800, "height": 600 } } });
    let inside = room_of(&[
        ("s", frame.clone()),
        ("zqsecretmap", map.clone()),
        ("c", card_at(100, 100)),
    ]);
    let outside = room_of(&[
        ("s", frame.clone()),
        ("zqsecretmap", map),
        ("c", card_at(1000, 100)),
    ]);
    let stroke = json!({ "type": "line", "x": 1000, "y": 0, "width": 10, "height": 10, "points": [[0, 0], [10, 10]] });
    // A card in it: moved within, moved out, changed, deleted.
    assert_eq!(judge(&inside, &[bumped("c", &card_at(120, 100))]), INSIDE);
    assert_eq!(judge(&inside, &[bumped("c", &card_at(2000, 100))]), INSIDE);
    let mut texted = card_at(100, 100);
    texted["customData"]["canvas"]["text"] = json!("y");
    assert_eq!(judge(&inside, &[bumped("c", &texted)]), INSIDE);
    assert_eq!(judge(&inside, &[Op::Del("c\n1\n1".to_owned())]), INSIDE);
    // A card moved into it, one on its border, one in its frame.
    assert_eq!(judge(&outside, &[bumped("c", &card_at(500, 100))]), INSIDE);
    assert_eq!(judge(&outside, &[bumped("c", &card_at(750, 100))]), INSIDE);
    let mut framed = card_at(1000, 100);
    framed["frameId"] = json!("s");
    assert_eq!(judge(&outside, &[bumped("c", &framed)]), INSIDE);
    // Something new drawn in it, or a stroke drawn from outside across it.
    let new = json!({ "type": "rectangle", "x": 10, "y": 10, "width": 5, "height": 5 });
    assert_eq!(judge(&outside, &[bumped("n", &new)]), INSIDE);
    let mut across = stroke.clone();
    across["points"] = json!([[0, 0], [-500, 50]]);
    assert_eq!(judge(&outside, &[bumped("n", &across)]), INSIDE);
    // Outside every scene the board is theirs as before.
    assert_eq!(judge(&outside, &[bumped("c", &card_at(1200, 100))]), Ok(()));
    assert_eq!(judge(&outside, &[bumped("n", &stroke)]), Ok(()));
    assert_eq!(judge(&outside, &[Op::Del("c\n1\n1".to_owned())]), Ok(()));
}

#[test]
fn inside_a_scene_a_player_changes_nothing_in_the_file_their_window_makes() {
    let disk: Value = json!({
        "nodes": [
            { "id": "s", "type": "group", "x": 0, "y": 0, "width": 800, "height": 600, "verso": { "scene": { "grid": { "type": "square", "size": 50 } } } },
            { "id": "in", "type": "text", "text": "dentro", "x": 100, "y": 100, "width": 100, "height": 60 },
            { "id": "out", "type": "text", "text": "fora", "x": 1000, "y": 100, "width": 100, "height": 60 },
        ],
        "edges": [],
        "verso": { "version": 1, "drawing": [ { "id": "d", "type": "rectangle", "x": 10, "y": 10, "width": 5, "height": 5 } ] },
    });
    let lock = |_: &str| None;
    let sees = |_: &str| true;
    let made = |f: &dyn Fn(&mut Value)| {
        let mut theirs = board_sight::shape_canvas(&disk, &lock);
        f(&mut theirs);
        board_sight::lay_over(&disk, &theirs, &lock, &sees)
    };
    // Nothing changed — numbers as another program writes them, an index
    // given anew, a key that says nothing — is a save.
    assert!(
        made(&|t| {
            t["verso"]["drawing"][0]["x"] = json!(10.0);
            t["verso"]["drawing"][0]["index"] = json!("a5");
            t["verso"]["drawing"][0]["angle"] = json!(0);
        })
        .is_some()
    );
    // Outside: theirs.
    let out = made(&|t| t["nodes"][2]["x"] = json!(1100)).expect("a save");
    assert_eq!(out["nodes"][2]["x"], 1100);
    // Inside: moved, changed, removed, drawn, a card brought in, an edge to it.
    for (what, f) in [
        (
            "moved",
            Box::new(|t: &mut Value| t["nodes"][1]["x"] = json!(110)) as Box<dyn Fn(&mut Value)>,
        ),
        (
            "changed",
            Box::new(|t: &mut Value| t["nodes"][1]["text"] = json!("outro")),
        ),
        (
            "removed",
            Box::new(|t: &mut Value| {
                t["nodes"].as_array_mut().unwrap().remove(1);
            }),
        ),
        (
            "drawn",
            Box::new(|t: &mut Value| {
                t["verso"]["drawing"].as_array_mut().unwrap().push(json!({ "id": "n", "type": "ellipse", "x": 300, "y": 300, "width": 9, "height": 9 }))
            }),
        ),
        (
            "a stroke moved",
            Box::new(|t: &mut Value| t["verso"]["drawing"][0]["x"] = json!(20)),
        ),
        (
            "brought in",
            Box::new(|t: &mut Value| t["nodes"][2]["x"] = json!(500)),
        ),
        (
            "an edge",
            Box::new(|t: &mut Value| {
                t["edges"]
                    .as_array_mut()
                    .unwrap()
                    .push(json!({ "id": "e", "fromNode": "out", "toNode": "in" }))
            }),
        ),
    ] {
        assert!(made(&*f).is_none(), "{what} was taken");
    }
}
