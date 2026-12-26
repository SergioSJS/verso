// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Tokens in the player's projection (ADR 0121 item 4, Q12; step T4): a
//! token of a note the player does not see is served only as its public
//! face, or not at all when it has none; of a token they see, `verso.token`
//! is cut to its face; a token is the game master's to make, change, move
//! or delete (in T4 only who may edit inside a scene moves tokens).

use serde_json::{Value, json};

use super::*;

/// What only the game master is served of a hidden note's token: the note's
/// path and name, its colour, a key of the token's no step serves, the
/// bar's state while the bar is off.
const LEAKS: &[&str] = &["Cripta", "zqcolor", "zqlight", "\"file\"", "\"state\""];

fn hides_file(f: &str) -> Option<String> {
    f.starts_with("Cripta").then(|| "🔒".to_owned())
}

fn sees_file(f: &str) -> bool {
    f.starts_with("Livre")
}

fn token(id: &str, file: &str, face: Value) -> Value {
    let mut t = json!({ "size": 1, "light": { "zqlight": 6 }, "bar": false, "state": "hurt" });
    if let (Some(t), Some(f)) = (t.as_object_mut(), face.as_object()) {
        for (k, v) in f {
            t.insert(k.clone(), v.clone());
        }
    }
    json!({ "id": id, "type": "embeddable", "x": 70, "y": 140, "width": 70, "height": 70,
        "version": 3, "versionNonce": 9, "index": "a1", "isDeleted": false,
        "link": "https://verso.invalid/board-node",
        "customData": { "canvas": { "id": id, "type": "file", "file": file, "color": "zqcolor",
            "x": 70, "y": 140, "width": 70, "height": 70, "verso": { "token": t } } } })
}

fn edge(id: &str, from: &str, to: &str) -> Value {
    json!({ "id": id, "type": "arrow", "x": 0, "y": 0, "width": 5, "height": 5,
        "version": 4, "versionNonce": 3, "index": "a3", "isDeleted": false,
        "startBinding": { "elementId": from }, "endBinding": { "elementId": to },
        "customData": { "canvas": { "id": id, "fromNode": from, "toNode": to } } })
}

fn entry(v: &Value) -> (String, String) {
    let id = v["id"].as_str().unwrap();
    (
        format!(
            "{id}\n{}\n{}",
            v["version"].as_i64().unwrap_or(1),
            v["versionNonce"].as_i64().unwrap_or(7)
        ),
        v.to_string(),
    )
}

fn room(items: &[Value]) -> Entries {
    items.iter().map(entry).collect()
}

fn clean(text: &str, what: &str) {
    for leak in LEAKS {
        assert!(!text.contains(leak), "{what}: {leak} in {text}");
    }
}

#[test]
fn a_hidden_notes_token_is_served_only_as_its_public_face() {
    let r = room(&[
        token(
            "t-face",
            "Cripta Zq/Barão.md",
            json!({ "name": "Vulto", "image": "Rostos/vulto.webp" }),
        ),
        token("t-none", "Cripta Zq/Barão.md", json!({})),
        token("t-mine", "Livre.md", json!({ "name": "Ana" })),
        edge("e1", "t-none", "t-mine"),
    ]);
    let s = see(&r, &hides_file);
    assert_eq!(s.class["t-face"], Class::Locked);
    assert_eq!(s.class["t-none"], Class::Gone, "no face: Gone, not Locked");
    assert_eq!(
        s.class["e1"],
        Class::Gone,
        "an edge to a Gone token goes with it"
    );
    assert_eq!(s.class["t-mine"], Class::Open);
    let face = &s.shown["t-face\n3\n9"];
    clean(face, "the face");
    let m: Value = serde_json::from_str(face).unwrap();
    assert_eq!(m["id"], "t-face");
    assert_eq!(m["x"], 70);
    let c = &m["customData"]["canvas"];
    assert_eq!(c["type"], "text");
    assert_eq!(c["text"], "Vulto");
    assert_eq!(c["verso"]["locked"], true);
    assert_eq!(c["verso"]["token"]["name"], "Vulto");
    assert_eq!(c["verso"]["token"]["image"], "Rostos/vulto.webp");
    assert_eq!(c["verso"]["token"]["size"], 1);
    assert!(
        !s.shown
            .keys()
            .any(|k| k.starts_with("t-none") || k.starts_with("e1"))
    );
    // A token of a note they see: its card, its token cut to the face.
    let mine = &s.shown["t-mine\n3\n9"];
    assert!(mine.contains("Livre.md"), "{mine}");
    assert!(
        !mine.contains("zqlight") && !mine.contains("\"state\""),
        "{mine}"
    );
    let all: String = s.shown.values().cloned().collect();
    assert!(!all.contains("Cripta"), "{all}");
}

#[test]
fn the_bars_state_is_served_only_when_the_game_master_switched_it_on() {
    let r = room(&[token(
        "t",
        "Cripta Zq/Barão.md",
        json!({ "name": "Vulto", "bar": true, "state": "badly", "hp": 3 }),
    )]);
    let s = see(&r, &hides_file);
    let m: Value = serde_json::from_str(&s.shown["t\n3\n9"]).unwrap();
    let t = &m["customData"]["canvas"]["verso"]["token"];
    assert_eq!(t["state"], "badly");
    assert!(t.get("hp").is_none(), "{t}");
}

#[test]
fn the_file_of_a_board_serves_a_token_the_same_way() {
    let canvas = json!({
        "nodes": [
            { "id": "t-face", "type": "file", "file": "Cripta Zq/Barão.md", "x": 1, "y": 2, "width": 70, "height": 70, "color": "zqcolor",
              "verso": { "token": { "size": 1, "name": "Vulto", "light": { "zqlight": 1 }, "state": "down" } } },
            { "id": "t-none", "type": "file", "file": "Cripta Zq/Barão.md", "x": 1, "y": 2, "width": 70, "height": 70,
              "verso": { "token": { "size": 2 } } },
            { "id": "t-mine", "type": "file", "file": "Livre.md", "x": 1, "y": 2, "width": 70, "height": 70,
              "verso": { "token": { "size": 1, "light": { "zqlight": 1 } } } },
        ],
        "edges": [ { "id": "e1", "fromNode": "t-none", "toNode": "t-mine" } ],
    });
    let shaped = shape_canvas(&canvas, &hides_file);
    let text = shaped.to_string();
    for leak in ["Cripta", "zqcolor", "zqlight", "\"state\""] {
        assert!(!text.contains(leak), "the file: {leak} in {text}");
    }
    let ids: Vec<&str> = shaped["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|n| n["id"].as_str())
        .collect();
    assert_eq!(ids, ["t-face", "t-mine"]);
    assert_eq!(shaped["nodes"][0]["text"], "Vulto");
    assert_eq!(shaped["nodes"][0]["verso"]["token"]["name"], "Vulto");
    assert_eq!(shaped["edges"], json!([]));
    assert_eq!(shaped["nodes"][1]["file"], "Livre.md");
}

#[test]
fn a_token_is_the_game_masters_to_make_change_move_or_delete() {
    let r = room(&[token("t", "Livre.md", json!({ "name": "Ana" }))]);
    let s = see(&r, &hides_file);
    let disk = BTreeMap::new();
    // Moving it, changing its face, deleting it: refused.
    let shown: Value = serde_json::from_str(&s.shown["t\n3\n9"]).unwrap();
    let mut moved = shown.clone();
    moved["x"] = json!(140);
    moved["version"] = json!(4);
    let mut renamed = shown.clone();
    renamed["customData"]["canvas"]["verso"]["token"]["name"] = json!("Outra");
    renamed["version"] = json!(4);
    for (what, ops) in [
        ("move", vec![Op::Put(entry(&moved).0, moved.to_string())]),
        (
            "rename",
            vec![Op::Put(entry(&renamed).0, renamed.to_string())],
        ),
        ("delete", vec![Op::Del("t\n3\n9".to_owned())]),
    ] {
        assert!(
            check(&ops, &r, &s, &disk, &hides_file, &sees_file).is_err(),
            "{what} taken"
        );
    }
    // Making one: a card of hers marked a token, refused.
    let mut card = token("c-new", "Livre.md", json!({}));
    card["customData"]["canvas"]["verso"] = json!({ "token": { "size": 1 } });
    let ops = [Op::Put(entry(&card).0, card.to_string())];
    assert!(check(&ops, &r, &s, &disk, &hides_file, &sees_file).is_err());
    // An ordinary card of hers: taken.
    let mut plain = card.clone();
    plain["customData"]["canvas"]
        .as_object_mut()
        .unwrap()
        .remove("verso");
    let ops = [Op::Put(entry(&plain).0, plain.to_string())];
    assert_eq!(check(&ops, &r, &s, &disk, &hides_file, &sees_file), Ok(()));
}

#[test]
fn a_players_file_never_moves_makes_or_deletes_a_token() {
    let disk = json!({
        "nodes": [
            { "id": "t", "type": "file", "file": "Livre.md", "x": 0, "y": 0, "width": 70, "height": 70,
              "verso": { "token": { "size": 1, "light": { "zqlight": 1 } } } },
            { "id": "c", "type": "text", "text": "praça", "x": 300, "y": 0, "width": 70, "height": 70 },
        ],
        "edges": [],
    });
    let served = shape_canvas(&disk, &hides_file);
    // An honest edit of the text card: taken, the token as the disk has it.
    let mut honest = served.clone();
    honest["nodes"][1]["text"] = json!("praça nova");
    let out = lay_over(&disk, &honest, &hides_file, &sees_file).unwrap();
    assert_eq!(out["nodes"][0], disk["nodes"][0]);
    assert_eq!(out["nodes"][1]["text"], "praça nova");
    // The token moved in her file: the disk's still.
    let mut moved = served.clone();
    moved["nodes"][0]["x"] = json!(140);
    let out = lay_over(&disk, &moved, &hides_file, &sees_file).unwrap();
    assert_eq!(out["nodes"][0], disk["nodes"][0]);
    // Dropped from her file: still there.
    let mut dropped = served.clone();
    dropped["nodes"].as_array_mut().unwrap().remove(0);
    let out = lay_over(&disk, &dropped, &hides_file, &sees_file).unwrap();
    assert_eq!(out["nodes"][0], disk["nodes"][0]);
    // A new token of hers, or her card made one: refused.
    let mut made = served.clone();
    made["nodes"].as_array_mut().unwrap().push(json!({
        "id": "t2", "type": "file", "file": "Livre.md", "x": 0, "y": 300, "width": 70, "height": 70,
        "verso": { "token": { "size": 1 } } }));
    assert!(lay_over(&disk, &made, &hides_file, &sees_file).is_none());
    let mut marked = served;
    marked["nodes"][1]["verso"] = json!({ "token": { "size": 1 } });
    assert!(lay_over(&disk, &marked, &hides_file, &sees_file).is_none());
}
