// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Manual fog (ADR 0121 item 8, steps T11a and T11a′), against a real
//! server: a canary per read path of item 14 that a player has. The scene's
//! right half is covered by two fog items (a rectangle and a brush): a card,
//! a token of a note Ana does not edit, the map; her own token stands there
//! too and stays hers. The items themselves — the game master's strokes —
//! never reach a player on any path, and no player makes, changes or
//! deletes one. The game master's reveal is one small item more; it reaches
//! her as the room's change — the card comes into her shadow, no rejoin —
//! and his cover takes it back the same way.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use yrs::Doc;

use crate::access::{Level, NodeSet};
use crate::collab_board::tests::put;
use crate::tests_board_players::{Copy, PATH, access, edited, exchange, hear, join, seeded, send};
use crate::tests_campaign::{Mesa, mesa};

/// What only the game master is served while the right half is covered.
pub(crate) const CANARIES: &[&str] = &[
    "nevoa-oculta",
    "zqmapa",
    "zqorc",
    "zqstroke",
    "zqfog",
    "\"cover\"",
    "\"reveal\"",
    "\"op\"",
];

/// A fog item of the scene as the game master's window writes it.
pub(crate) fn fog_item(n: i64, op: Value) -> Value {
    json!({ "type": "rectangle", "x": 0, "y": 0, "width": 8, "height": 8, "index": format!("c{n}"),
        "locked": true, "opacity": 0, "strokeColor": "transparent", "backgroundColor": "transparent",
        "customData": { "verso": { "fog": { "of": "s", "n": n, "op": op } } } })
}

/// The right half covered: a rectangle and a brush's stroke.
fn half() -> Vec<(&'static str, Value)> {
    vec![
        (
            "zqfog1",
            fog_item(1, json!(["rect", "cover", 400, 0, 400, 600])),
        ),
        (
            "zqfog2",
            fog_item(2, json!(["brush", "cover", 9, [450, 50, 700, 80]])),
        ),
    ]
}

pub(crate) fn scene() -> Value {
    json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 800, "height": 600,
        "verso": { "scene": { "version": 1, "map": "m", "grid": { "type": "square", "size": 50 } } } })
}

fn token(id: &str, file: &str, x: i64, y: i64, name: &str) -> Value {
    json!({ "id": id, "type": "file", "file": file, "x": x, "y": y, "width": 50, "height": 50,
        "verso": { "token": { "size": 1, "name": name } } })
}

fn nodes() -> Vec<Value> {
    vec![
        scene(),
        json!({ "id": "m", "type": "file", "file": "zqmapa.png", "x": 0, "y": 0, "width": 800, "height": 600 }),
        json!({ "id": "dark", "type": "text", "text": "nevoa-oculta", "x": 500, "y": 100, "width": 120, "height": 60 }),
        json!({ "id": "lit", "type": "text", "text": "aberto", "x": 100, "y": 100, "width": 120, "height": 60 }),
        token("t-ana", "Livre.md", 600, 300, "Heroína"),
        token("t-orc", "Aberta.md", 650, 450, "zqorc"),
    ]
}

fn file() -> String {
    let drawing: Vec<Value> = half()
        .into_iter()
        .map(|(id, mut e)| {
            e["id"] = json!(id);
            e
        })
        .collect();
    json!({ "nodes": nodes(), "edges": [], "verso": { "version": 1, "drawing": drawing } })
        .to_string()
}

pub(crate) fn element(n: &Value, index: &str) -> Value {
    let mut e = json!({ "type": "embeddable", "x": n["x"], "y": n["y"], "width": n["width"], "height": n["height"],
        "index": index, "link": "https://verso.invalid/board-node", "customData": { "canvas": n } });
    if n["type"] == "group" {
        e["type"] = json!("frame");
        e["name"] = json!("Cripta");
    } else {
        e["frameId"] = json!("s");
    }
    e
}

/// A stroke the game master drew in the covered half.
fn stroke() -> Value {
    json!({ "type": "freedraw", "x": 520, "y": 400, "width": 60, "height": 30, "index": "b9",
        "points": [[0, 0], [60, 30]], "strokeWidth": 2, "customData": { "zqstroke": 1 } })
}

/// The table: Ana edits the board, Bia only sees it; both edit `Livre.md`
/// (their token's note); the game master draws the board into its room.
pub(crate) async fn staged() -> (Mesa, Doc) {
    let mut m = mesa().await;
    let (ana_id, bia_id) = (m.ana_id.clone(), m.bia_id.clone());
    access(&m, &[(&ana_id, Level::Edit)]);
    let sheet = NodeSet {
        whole: Level::See,
        rows: [(ana_id, Level::Edit), (bia_id, Level::Edit)]
            .into_iter()
            .collect(),
    };
    m.r.server.db.access_put(&m.id, "Livre.md", sheet).unwrap();
    crate::campaign::forget(&m.r.server, &m.id);
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(file()) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let (_, copy, _) = join(&mut m.owner, &[]).await;
    let mut updates: Vec<Vec<u8>> = nodes()
        .iter()
        .enumerate()
        .map(|(i, n)| {
            let id = n["id"].as_str().unwrap();
            put(&copy.doc, id, 1, 5, &element(n, &format!("a{i}")))
        })
        .collect();
    updates.push(put(&copy.doc, "pen", 1, 5, &stroke()));
    for (id, e) in half() {
        updates.push(put(&copy.doc, id, 1, 5, &e));
    }
    updates.push(seeded(&copy.doc));
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    (m, copy.doc)
}

fn text_of(read: &Value) -> String {
    read["ok"]["text"]
        .as_str()
        .or_else(|| read["ok"].as_str())
        .unwrap_or_default()
        .to_owned()
}

#[test]
fn nothing_under_the_fog_reaches_a_player_on_any_path() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let whole = m.owner.call("read_text", json!({ "path": PATH })).await;
        assert!(
            text_of(&whole).contains("nevoa-oculta"),
            "the game master's"
        );
        // Ana, who edits the board: her shadow (the join, every frame), its
        // base, the file read and synced.
        let (_, ana, _) = join(&mut m.ana, CANARIES).await;
        assert!(ana.element("t-ana").is_some(), "her own token stays hers");
        assert!(ana.element("lit").is_some() && ana.element("dark").is_none());
        assert!(ana.element("t-orc").is_none() && ana.element("m").is_none());
        let s = ana.element("s").expect("the scene");
        let fog = &s["customData"]["canvas"]["verso"]["scene"]["fog"];
        assert!(fog["bits"].is_string() && fog.get("ops").is_none(), "{fog}");
        assert!(ana.element("zqfog1").is_none() && ana.element("zqfog2").is_none());
        crate::tests_board_players::clean("her base", &ana.base(), CANARIES);
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), CANARIES).await;
            assert!(text_of(&read).contains("aberto"), "{cmd}: {read}");
            assert!(text_of(&read).contains("t-ana"), "{cmd}: her token");
        }
        // Bia, who only sees it: her read-only shadow, the file, its sync.
        let (joined, bia, _) = join(&mut m.bia, CANARIES).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        assert!(bia.element("lit").is_some() && bia.element("dark").is_none());
        assert!(bia.element("zqfog1").is_none());
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.bia, cmd, json!({ "path": PATH }), CANARIES).await;
            assert!(text_of(&read).contains("aberto"), "{cmd}: {read}");
        }
        let (piece, _) = exchange(
            &mut m.bia,
            "sync_read",
            json!({ "path": PATH, "offset": 0 }),
            CANARIES,
        )
        .await;
        let bytes = STANDARD
            .decode(piece["ok"]["data"].as_str().unwrap_or_default())
            .unwrap();
        crate::tests_board_players::clean("sync", &String::from_utf8_lossy(&bytes), CANARIES);
        // No history of a board for a player: a past version is the whole file.
        for cmd in ["history_list", "history_read", "history_copy"] {
            let (got, _) = exchange(
                &mut m.bia,
                cmd,
                json!({ "path": PATH, "id": "x", "stamp": "s", "lang": "pt" }),
                CANARIES,
            )
            .await;
            assert!(got.get("err").is_some(), "{cmd}: {got}");
        }
    });
}

#[test]
fn a_reveal_and_a_cover_reach_her_as_changes_of_the_room() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let (_, ana, _) = join(&mut m.ana, CANARIES).await;
        hear(&mut m.ana, 200, CANARIES).await;
        // The game master reveals the card's corner of the room: one item
        // more, a few hundred bytes (T11a′), the scene's node untouched.
        let stroke = put(
            &gm,
            "zqfog3",
            1,
            9,
            &fog_item(3, json!(["rect", "reveal", 480, 80, 200, 120])),
        );
        println!(
            "MEASURE the game master's stroke sends {} bytes",
            stroke.len()
        );
        assert!(stroke.len() < 600, "{}", stroke.len());
        let (sent, _) = send(&mut m.owner, &stroke, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let heard = hear(
            &mut m.ana,
            600,
            &["zqmapa", "zqorc", "zqstroke", "zqfog", "\"op\""],
        )
        .await;
        assert!(
            !heard.iter().any(|e| e["event"] == "collab-closed"),
            "a reveal closed her shadow: {heard:?}"
        );
        let updates: Vec<&Value> = heard
            .iter()
            .filter(|e| e["event"] == "collab-update")
            .collect();
        let bytes: usize = updates.iter().map(|e| e.to_string().len()).sum();
        println!(
            "MEASURE a reveal told a player: {} message(s), {bytes} bytes",
            updates.len()
        );
        assert!(ana.take(&heard) > 0);
        assert!(
            ana.has_text("nevoa-oculta"),
            "the revealed card came to her"
        );
        // Covered again: it goes from her shadow, again with no rejoin.
        let cover = fog_item(4, json!(["rect", "cover", 400, 0, 400, 600]));
        let (sent, _) = send(&mut m.owner, &put(&gm, "zqfog4", 1, 10, &cover), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let heard = hear(
            &mut m.ana,
            600,
            &["zqmapa", "zqorc", "zqstroke", "zqfog", "\"op\""],
        )
        .await;
        assert!(
            !heard.iter().any(|e| e["event"] == "collab-closed"),
            "{heard:?}"
        );
        ana.take(&heard);
        assert!(!ana.has_text("nevoa-oculta"), "covered again");
        // A stroke of hers into the fog is refused: she would not see it.
        let mut pen = json!({ "type": "freedraw", "x": 300, "y": 300, "width": 200, "height": 10,
            "points": [[0, 0], [200, 10]], "strokeWidth": 2, "index": "c1" });
        pen["id"] = json!("hers");
        let u = put(&ana.doc, "hers", 1, 3, &pen);
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&ana.doc, 1).as_slice()]).unwrap();
        let (r, _) = send(&mut m.ana, &u, CANARIES).await;
        // Said as that, so her window tells her why (2026-11-18).
        assert_eq!(
            r["err"]["message"],
            crate::board_sight::OUTSIDE_SIGHT,
            "{r}"
        );
    });
}

#[test]
fn no_player_makes_changes_or_deletes_a_fog_item() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let (_, ana, _) = join(&mut m.ana, CANARIES).await;
        hear(&mut m.ana, 200, CANARIES).await;
        // A stroke of fog of hers: inside the scene (where she annotates,
        // T10c), outside it, a reveal or a cover; an item of the game
        // master's changed or deleted by its id (she was never told it).
        let mut tries: Vec<(&str, Value, i64)> = Vec::new();
        for (x, op) in [
            (100, json!(["rect", "reveal", 0, 0, 800, 600])),
            (2000, json!(["all", "reveal"])),
            (100, json!(["rect", "cover", 0, 0, 10, 10])),
        ] {
            let mut e = fog_item(9, op);
            e["x"] = json!(x);
            tries.push(("hers-fog", e, 1));
        }
        let mut changed = fog_item(1, json!(["rect", "reveal", 0, 0, 800, 600]));
        changed["id"] = json!("zqfog1");
        tries.push(("zqfog1", changed, 7));
        let mut deleted = fog_item(1, json!(["rect", "cover", 400, 0, 400, 600]));
        deleted["isDeleted"] = json!(true);
        tries.push(("zqfog1", deleted, 8));
        for (id, mut e, version) in tries {
            e["id"] = json!(id);
            let u = put(&ana.doc, id, version, 3, &e);
            let u = yrs::merge_updates_v1([u.as_slice(), edited(&ana.doc, version).as_slice()])
                .unwrap();
            let (r, _) = send(&mut m.ana, &u, CANARIES).await;
            assert!(r.get("err").is_some(), "{id}: {r}");
        }
        // The game master's fog is as he painted it.
        let whole = m.owner.call("read_text", json!({ "path": PATH })).await;
        let text = text_of(&whole);
        assert!(
            text.contains("zqfog1") && !text.contains("hers-fog"),
            "{text}"
        );
    });
}

#[test]
fn she_moves_her_own_token_under_the_fog() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let (_, ana, _) = join(&mut m.ana, CANARIES).await;
        let c = Copy {
            doc: ana.doc,
            epoch: ana.epoch,
        };
        let mut e = c.element("t-ana").expect("her token");
        e["x"] = json!(650);
        let u = put(&c.doc, "t-ana", 7, 47, &e);
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&c.doc, 7).as_slice()]).unwrap();
        let (r, _) = send(&mut m.ana, &u, CANARIES).await;
        assert!(r.get("ok").is_some(), "{r}");
    });
}

#[test]
fn the_explored_memory_is_kept_told_by_its_new_squares_and_reset_by_the_game_master_alone() {
    use verso_core::board_fog::Bits;
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let db = &m.r.server.db;
        let spot = (PATH, "s", "");
        let mut room = Bits::new(100, 75, false);
        room.fill(10, 20, 29, true);
        let new = db.explored_add(&m.id, "", spot, &room).unwrap().unwrap();
        assert_eq!(new.len(), 10);
        // The same again: nothing new, nothing told.
        assert!(
            db.explored_add(&m.id, "", spot, &room)
                .unwrap()
                .unwrap()
                .is_empty()
        );
        room.fill(11, 20, 21, true);
        assert_eq!(
            db.explored_add(&m.id, "", spot, &room).unwrap().unwrap(),
            vec![1120, 1121]
        );
        assert_eq!(db.explored_of(&m.id, "", spot).unwrap().unwrap(), room);
        // Bia, a player, and a co-game-master may not reset it.
        let ask = |cmd: &str| json!({ "board": PATH, "scene": "s", "cmd": cmd });
        for cmd in ["table_fog_reset", "table_fog_forget"] {
            let r = m.bia.call(cmd, ask(cmd)).await;
            assert_eq!(
                r["err"]["message"], "only the game master resets the fog",
                "{r}"
            );
        }
        let ana = m.ana_id.clone();
        let marked = m
            .owner
            .call(
                "table_rights_set",
                json!({ "root": "", "accounts": [ana], "right": "co_master", "on": true }),
            )
            .await;
        assert!(marked.get("ok").is_some(), "{marked}");
        let r = m.ana.call("table_fog_reset", ask("reset")).await;
        assert_eq!(
            r["err"]["message"], "only the game master resets the fog",
            "{r}"
        );
        assert!(
            m.r.server
                .db
                .explored_of(&m.id, "", spot)
                .unwrap()
                .is_some()
        );
        // The game master's reset: back to his painted fog, the memory gone.
        let r = m.owner.call("table_fog_reset", ask("reset")).await;
        assert_eq!(r["ok"]["cleared"], 1, "{r}");
        assert!(
            m.r.server
                .db
                .explored_of(&m.id, "", spot)
                .unwrap()
                .is_none()
        );
        let r = m
            .owner
            .call(
                "table_fog_forget",
                json!({ "board": "Livre.md", "scene": "s" }),
            )
            .await;
        assert!(r.get("err").is_some(), "{r}");
        // The painted fog itself is the file's, untouched.
        let whole = m.owner.call("read_text", json!({ "path": PATH })).await;
        assert!(text_of(&whole).contains("\"cover\""));
    });
}

#[test]
fn the_tracker_follows_the_fog() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        for token in ["t-ana", "t-orc"] {
            let r = m
                .owner
                .call(
                    "table_initiative_edit",
                    json!({ "change": { "kind": "add", "note": null, "board": PATH, "token": token } }),
                )
                .await;
            assert!(r.get("ok").is_some(), "{token}: {r}");
        }
        let gm = m.owner.call("table_initiative", json!({})).await;
        for e in gm["ok"]["entries"].as_array().unwrap() {
            let r = m
                .owner
                .call(
                    "table_initiative_edit",
                    json!({ "change": { "kind": "show", "id": e["id"], "shown": true } }),
                )
                .await;
            assert!(r.get("ok").is_some(), "{r}");
        }
        let gm = m.owner.call("table_initiative", json!({})).await;
        assert_eq!(gm["ok"]["entries"].as_array().unwrap().len(), 2, "{gm}");
        // Ana: her own token, never the orc under the fog.
        let (hers, _) = exchange(
            &mut m.ana,
            "table_initiative",
            json!({}),
            &["zqorc", "Aberta"],
        )
        .await;
        let names: Vec<&str> = hers["ok"]["entries"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|e| e["name"].as_str())
            .collect();
        assert_eq!(names, ["Heroína"], "{hers}");
    });
}

/// Bia only reads the board and edits `Livre.md`, the note of the token
/// `t-ana` that stands under the fog: it is her own token too, and no read
/// path a player who only reads a board has may hide it (I3; fix of
/// 2026-11-17: the reader's projection judged the fog without her, and a
/// reload drew her board without her token).
async fn her_own_token_in(m: &mut Mesa, path: &str) {
    match path {
        "shadow" => {
            let (joined, bia, _) = join(&mut m.bia, CANARIES).await;
            assert_eq!(joined["ok"]["read_only"], true, "{joined}");
            assert!(bia.element("t-ana").is_some(), "her shadow: her own token");
            assert!(
                bia.base().contains("t-ana"),
                "her shadow's base: {}",
                bia.base()
            );
        }
        "read" => {
            for cmd in ["read_text", "read_file_text"] {
                let (read, _) = exchange(&mut m.bia, cmd, json!({ "path": PATH }), CANARIES).await;
                assert!(text_of(&read).contains("t-ana"), "{cmd}: {read}");
            }
        }
        _ => {
            let (state, _) = exchange(&mut m.bia, "sync_state", json!({}), CANARIES).await;
            let listed = state["ok"]["files"]
                .as_array()
                .unwrap()
                .iter()
                .find(|f| f["path"] == PATH)
                .cloned()
                .unwrap();
            let (piece, _) = exchange(
                &mut m.bia,
                "sync_read",
                json!({ "path": PATH, "offset": 0 }),
                CANARIES,
            )
            .await;
            let bytes = STANDARD
                .decode(piece["ok"]["data"].as_str().unwrap_or_default())
                .unwrap();
            let text = String::from_utf8(bytes).unwrap();
            assert!(text.contains("t-ana"), "sync_read: {text}");
            assert_eq!(listed["hash"], crate::sync::sha256(text.as_bytes()));
        }
    }
}

#[test]
fn a_players_own_token_touching_the_fog_stays_served_in_her_read_only_shadow() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        her_own_token_in(&mut m, "shadow").await;
    });
}

#[test]
fn a_players_own_token_touching_the_fog_stays_served_in_the_board_she_reads() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        her_own_token_in(&mut m, "read").await;
    });
}

#[test]
fn a_players_own_token_touching_the_fog_stays_served_in_the_board_she_syncs() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        her_own_token_in(&mut m, "sync").await;
    });
}

/// ADR 0121 item 5 ("two players who both edit a note both move its
/// tokens"): a note the whole table edits (`access_set` with `whole:
/// "edit"` and no row of a player) makes every player its token's mover,
/// as a row of hers does; the fog never hides it from either.
#[test]
fn a_note_the_whole_table_edits_makes_its_token_every_players_own_under_the_fog() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let done = m
            .owner
            .call(
                "access_set",
                json!({ "paths": ["Livre.md"], "change": { "kind": "set",
                    "set": { "whole": "edit", "rows": [] }, "secret_name": null } }),
            )
            .await;
        assert_eq!(done["ok"]["changed"], 1, "{done}");
        // Ana, who edits the board: her shadow and the file read.
        let (_, ana, _) = join(&mut m.ana, CANARIES).await;
        assert!(
            ana.element("t-ana").is_some(),
            "Ana's shadow: her own token"
        );
        let (read, _) = exchange(&mut m.ana, "read_text", json!({ "path": PATH }), CANARIES).await;
        assert!(text_of(&read).contains("t-ana"), "Ana's read: {read}");
        // Bia, who only reads it: every read path.
        for path in ["shadow", "read", "sync"] {
            her_own_token_in(&mut m, path).await;
        }
    });
}

/// A scene the game master copies whole (the copy and paste of a scene,
/// 2026-11-19; BLOCKING leak of the audit's §2.1): Excalidraw sends the
/// copy's frame and children with new ids and the scene's record verbatim,
/// the fog items left behind. The record says its fog was painted
/// (`fogged`), so with no item of its own the copy is covered whole: none
/// of its map, cards or tokens reaches a player; and once its items come
/// (the window's fix, `of` the copy), it is served as its original.
#[test]
fn a_pasted_scene_serves_nothing_until_its_fog_comes() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let words: &[&str] = &["zqcopymap", "zqcopycard", "zqcopyorc"];
        let mut record = scene();
        record["verso"]["scene"]["fogged"] = json!(true);
        let mut frame = element(&record, "d0");
        frame["x"] = json!(2000);
        let pasted = [
            ("c", frame),
            (
                "mc",
                json!({ "id": "mc", "type": "file", "file": "zqcopymap.png", "x": 2000, "y": 0, "width": 800, "height": 600 }),
            ),
            (
                "cardc",
                json!({ "id": "cardc", "type": "text", "text": "zqcopycard", "x": 2100, "y": 100, "width": 120, "height": 60 }),
            ),
            ("orcc", token("orcc", "Aberta.md", 2650, 450, "zqcopyorc")),
        ];
        let mut updates = Vec::new();
        for (i, (id, n)) in pasted.iter().enumerate() {
            let mut e = if *id == "c" {
                n.clone()
            } else {
                element(n, &format!("d{}", i + 1))
            };
            if *id != "c" {
                e["frameId"] = json!("c");
            }
            updates.push(put(&gm, id, 1, 7, &e));
        }
        let u = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (_, ana, _) = join(&mut m.ana, words).await;
        for id in ["mc", "cardc", "orcc"] {
            assert!(ana.element(id).is_none(), "{id} reached her");
        }
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), words).await;
            assert!(text_of(&read).contains("aberto"), "{cmd}: {read}");
        }
        // The window's fix: the original's items brought along, `of` the copy.
        let mut brought = Vec::new();
        for (id, mut e) in half() {
            e["customData"]["verso"]["fog"]["of"] = json!("c");
            let new = format!("{id}c");
            e["id"] = json!(new);
            brought.push(put(&gm, &new, 1, 11, &e));
        }
        let u = yrs::merge_updates_v1(brought.iter().map(Vec::as_slice)).unwrap();
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (_, ana, _) = join(&mut m.ana, &["zqcopymap", "zqcopyorc"]).await;
        assert!(
            ana.element("cardc").is_some(),
            "the copy's clear half is served as its original's"
        );
    });
}

/// A scene painted before its record carried the mark (the gate of
/// 2026-11-19, B2): its items name it, its record has no `fogged`, and a
/// copy of its node made outside the window (an older client, Obsidian)
/// comes with neither the mark nor an item. Its record is verbatim, so it
/// names the original's map: covered whole, nothing of it reaches a player.
#[test]
fn a_copy_of_a_scene_painted_before_its_mark_serves_nothing() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        let words: &[&str] = &["zqcopymap", "zqcopycard", "zqcopyorc"];
        let record = scene();
        assert!(record["verso"]["scene"].get("fogged").is_none());
        let mut frame = element(&record, "d0");
        frame["x"] = json!(2000);
        let pasted = [
            ("c", frame),
            (
                "mc",
                json!({ "id": "mc", "type": "file", "file": "zqcopymap.png", "x": 2000, "y": 0, "width": 800, "height": 600 }),
            ),
            (
                "cardc",
                json!({ "id": "cardc", "type": "text", "text": "zqcopycard", "x": 2100, "y": 100, "width": 120, "height": 60 }),
            ),
            ("orcc", token("orcc", "Aberta.md", 2650, 450, "zqcopyorc")),
        ];
        let mut updates = Vec::new();
        for (i, (id, n)) in pasted.iter().enumerate() {
            let e = if *id == "c" {
                n.clone()
            } else {
                element(n, &format!("d{}", i + 1))
            };
            updates.push(put(&gm, id, 1, 7, &e));
        }
        let u = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (_, ana, _) = join(&mut m.ana, words).await;
        for id in ["mc", "cardc", "orcc"] {
            assert!(ana.element(id).is_none(), "{id} reached her");
        }
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), words).await;
            assert!(text_of(&read).contains("aberto"), "{cmd}: {read}");
        }
    });
}

/// A board file of its own, made by the game master, read by Ana on every
/// path she has (her room, the file, the file's text): nothing of `words`
/// reaches her (`exchange` fails on any of them in any message).
async fn read_as_ana(m: &mut Mesa, path: &str, canvas: &Value, words: &[&str]) {
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": path, "base64": STANDARD.encode(canvas.to_string()) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let set = NodeSet {
        whole: Level::See,
        rows: [(m.ana_id.clone(), Level::Edit)].into_iter().collect(),
    };
    m.r.server.db.access_put(&m.id, path, set).unwrap();
    crate::campaign::forget(&m.r.server, &m.id);
    let whole = m.owner.call("read_text", json!({ "path": path })).await;
    for w in words {
        assert!(
            text_of(&whole).contains(w),
            "the game master's {path} holds {w}"
        );
    }
    for cmd in ["read_text", "read_file_text", "collab_join"] {
        let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": path }), words).await;
        assert!(read.get("ok").is_some(), "{cmd} {path}: {read}");
    }
}

/// The copy of a scene painted before its mark, made in Obsidian: its
/// record verbatim (unmarked, naming the original's map "m"), its own map
/// card "mc", a card and a token; `map` false for a scene with no map.
fn outside_copy(map: bool) -> Vec<Value> {
    let mut record = scene();
    record["id"] = json!("c");
    record["x"] = json!(2000);
    if !map {
        record["verso"]["scene"]
            .as_object_mut()
            .map(|o| o.remove("map"));
    }
    let mut out = vec![
        record,
        json!({ "id": "cardc", "type": "text", "text": "zqcopycard", "x": 2100, "y": 100, "width": 120, "height": 60 }),
        token("orcc", "Aberta.md", 2650, 450, "zqcopyorc"),
    ];
    if map {
        out.push(json!({ "id": "mc", "type": "file", "file": "zqcopymap.png", "x": 2000, "y": 0, "width": 800, "height": 600 }));
    }
    out
}

/// The gate of 2026-11-19 (c), B2 a: a scene painted before its mark,
/// copied in Obsidian and pasted into ANOTHER board (no fog item there):
/// its record names a map not on that board, so it is covered whole.
#[test]
fn a_copy_pasted_into_another_board_serves_nothing() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let canvas = json!({ "nodes": outside_copy(true), "edges": [] });
        read_as_ana(
            &mut m,
            "Outra.canvas",
            &canvas,
            &["zqcopymap", "zqcopycard", "zqcopyorc"],
        )
        .await;
    });
}

/// The same scene cut and pasted in Obsidian in its own board, in the
/// room: the original's frame and map gone, its items left naming it; the
/// copy names the map that went with the cut. With no map, the stray items
/// cover it.
#[test]
fn a_scene_cut_and_pasted_outside_the_window_serves_nothing() {
    crate::tests::block_on(async {
        for map in [true, false] {
            let (mut m, gm) = staged().await;
            let words: &[&str] = &["zqcopymap", "zqcopycard", "zqcopyorc"];
            let mut updates = Vec::new();
            for (i, id) in ["s", "m"].iter().enumerate() {
                let n = nodes().into_iter().find(|n| n["id"] == *id).unwrap();
                let mut e = element(&n, &format!("a{i}"));
                e["isDeleted"] = json!(true);
                updates.push(put(&gm, id, 2, 9, &e));
            }
            for (i, n) in outside_copy(map).iter().enumerate() {
                let id = n["id"].as_str().unwrap().to_owned();
                let mut e = element(n, &format!("d{i}"));
                if id == "c" {
                    e["type"] = json!("frame");
                } else {
                    e["frameId"] = json!("c");
                }
                updates.push(put(&gm, &id, 1, 7, &e));
            }
            let u = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
            let (sent, _) = send(&mut m.owner, &u, &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
            let (_, ana, _) = join(&mut m.ana, words).await;
            for id in ["mc", "cardc", "orcc"] {
                assert!(ana.element(id).is_none(), "{id} reached her (map {map})");
            }
            for cmd in ["read_text", "read_file_text"] {
                let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), words).await;
                assert!(text_of(&read).contains("aberto"), "{cmd}: {read}");
            }
        }
    });
}

/// A scene with no map, copied in Obsidian beside its painted original
/// (marked since by the window's next write): its record verbatim is what
/// tells it.
#[test]
fn a_mapless_copy_beside_its_painted_original_serves_nothing() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        let mut original = scene();
        original["verso"]["scene"]
            .as_object_mut()
            .map(|o| o.remove("map"));
        let mut marked = original.clone();
        marked["verso"]["scene"]["fogged"] = json!(true);
        let mut nodes: Vec<Value> = nodes().into_iter().filter(|n| n["id"] != "s").collect();
        nodes.insert(0, marked);
        nodes.extend(outside_copy(false));
        let drawing: Vec<Value> = half()
            .into_iter()
            .map(|(id, mut e)| {
                e["id"] = json!(id);
                e
            })
            .collect();
        let canvas =
            json!({ "nodes": nodes, "edges": [], "verso": { "version": 1, "drawing": drawing } });
        read_as_ana(
            &mut m,
            "Sem mapa.canvas",
            &canvas,
            &["zqcopycard", "zqcopyorc"],
        )
        .await;
    });
}

/// Watabou's two pictures (item 9), the gate of 2026-11-19 (c), B2 b: a
/// scene naming a players' picture never serves its map, the game master's
/// picture with the secret rooms. A copy made in Obsidian names the
/// original's map; its own map card has a new id and the same file:
/// withheld by the file, in the same board; in another board its record
/// names a map not there, and it is covered whole.
#[test]
fn a_copy_of_a_scene_with_a_players_picture_never_serves_the_game_masters() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        // The game master's picture, a file she may see (its "Does not
        // see", set by default at the import, is the only other guard).
        let pic = m
            .owner
            .call(
                "create_file",
                json!({ "path": "zqsegredo.png", "base64": STANDARD.encode(b"\x89PNG zq") }),
            )
            .await;
        assert!(pic.get("ok").is_some(), "{pic}");
        let seen = NodeSet {
            whole: Level::See,
            rows: Default::default(),
        };
        m.r.server
            .db
            .access_put(&m.id, "zqsegredo.png", seen)
            .unwrap();
        crate::campaign::forget(&m.r.server, &m.id);
        let mut original = scene();
        original["id"] = json!("w");
        original["x"] = json!(4000);
        original["verso"]["scene"]["map"] = json!("wm");
        original["verso"]["scene"]["players"] = json!("jogadores.png");
        let mut copy = original.clone();
        copy["id"] = json!("wc");
        copy["x"] = json!(6000);
        let map = |id: &str, x: i64| json!({ "id": id, "type": "file", "file": "zqsegredo.png", "x": x, "y": 0, "width": 800, "height": 600 });
        let card = json!({ "id": "wcard", "type": "text", "text": "aberto", "x": 6100, "y": 100, "width": 120, "height": 60 });
        let same = json!({ "nodes": [original, map("wm", 4000), copy.clone(), map("wmc", 6000), card], "edges": [] });
        read_as_ana(&mut m, "Watabou.canvas", &same, &["zqsegredo"]).await;
        let other = json!({ "nodes": [copy, map("wmc", 6000)], "edges": [] });
        read_as_ana(&mut m, "Watabou 2.canvas", &other, &["zqsegredo"]).await;
    });
}
