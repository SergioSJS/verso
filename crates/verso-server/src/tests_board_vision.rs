// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Token vision (ADR 0121 item 10, step T12), against a real server: the
//! canaries of item 14's rows a player has. A scene with vision, a wall
//! across it with a shut door; Ana's token west of it; an orc, a card and a
//! hidden note's token east. Nothing east reaches her on any path until the
//! door opens; then what is in sight comes as a change of the room; shut
//! again, the orc leaves a ghost carrying only the face it had, and what
//! the game master does to it after never reaches her; explored keeps the
//! map, never a token or his card; a live drag through the wall feeds
//! nothing; reset, forget, the scope and a ghost's removal are the game
//! master's alone (a co-game-master refused, item 22).

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use yrs::Doc;

use crate::access::{Level, NodeSet};
use crate::collab_board::tests::put;
use crate::tests_board_players::{Copy, PATH, access, edited, exchange, hear, join, seeded, send};
use crate::tests_campaign::{Mesa, mesa};

/// What a player is never served while the door is shut.
pub(crate) const SHUT: &[&str] = &[
    "zqorc",
    "zqleste",
    "zqmapa",
    "Barão",
    "zqwall",
    "\"segments\"",
];
/// What a player is never served at all.
pub(crate) const NEVER: &[&str] = &[
    "zqleste",
    "zqmapa",
    "Barão",
    "zqwall",
    "\"segments\"",
    "zqrenamed",
];

pub(crate) fn scene(vision: &Value) -> Value {
    let mut s = json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 800, "height": 400,
        "verso": { "scene": { "version": 1, "map": "m", "grid": { "type": "square", "size": 40 },
            "vision": vision,
            "walls": { "version": 1, "segments": [
                { "id": "zqwall1", "line": [400, 0, 400, 180] },
                { "id": "zqwall2", "line": [400, 220, 400, 400] },
                { "id": "d1", "line": [400, 180, 400, 220], "door": {} } ] } } } });
    // No vision at all: the key absent (a scene before the game master
    // turns it on).
    if vision.is_null()
        && let Some(o) = s["verso"]["scene"].as_object_mut()
    {
        o.remove("vision");
    }
    s
}

pub(crate) fn token(id: &str, file: &str, x: i64, y: i64, name: &str) -> Value {
    json!({ "id": id, "type": "file", "file": file, "x": x, "y": y, "width": 40, "height": 40,
        "verso": { "token": { "size": 1, "name": name } } })
}

pub(crate) fn nodes(vision: &Value) -> Vec<Value> {
    vec![
        scene(vision),
        json!({ "id": "m", "type": "file", "file": "zqmapa.png", "x": 0, "y": 0, "width": 800, "height": 400 }),
        json!({ "id": "dark", "type": "text", "text": "zqleste", "x": 560, "y": 300, "width": 40, "height": 40 }),
        json!({ "id": "lit", "type": "text", "text": "aberto", "x": 40, "y": 300, "width": 40, "height": 40 }),
        token("t-ana", "Livre.md", 160, 180, "Heroína"),
        token("t-orc", "Aberta.md", 600, 180, "zqorc"),
        token("t-vulto", "Barão Zq.md", 640, 140, "Vulto"),
    ]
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

/// The table: Ana edits the board, Bia only sees it; both edit `Livre.md`
/// (their token's note); the game master draws the board into its room.
pub(crate) async fn staged(vision: Value) -> (Mesa, Doc) {
    staged_with(vision, &[]).await
}

/// [`staged`] with `t-ana` given a vision of its own (`verso.token.vision`).
pub(crate) async fn staged_with(vision: Value, hers: &[(&str, Value)]) -> (Mesa, Doc) {
    let laid = |vision: &Value| -> Vec<Value> {
        let mut all = nodes(vision);
        for n in &mut all {
            if n["id"] == "t-ana" {
                for (k, v) in hers {
                    n["verso"]["token"][*k] = v.clone();
                }
            }
        }
        all
    };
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
    let file = json!({ "nodes": laid(&vision), "edges": [] }).to_string();
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(file) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let (_, copy, _) = join(&mut m.owner, &[]).await;
    let mut updates: Vec<Vec<u8>> = laid(&vision)
        .iter()
        .enumerate()
        .map(|(i, n)| {
            let id = n["id"].as_str().unwrap();
            put(&copy.doc, id, 1, 5, &element(n, &format!("a{i}")))
        })
        .collect();
    updates.push(seeded(&copy.doc));
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    (m, copy.doc)
}

pub(crate) fn text_of(read: &Value) -> String {
    read["ok"]["text"]
        .as_str()
        .or_else(|| read["ok"].as_str())
        .unwrap_or_default()
        .to_owned()
}

pub(crate) async fn door(m: &mut Mesa, open: bool) -> Value {
    m.owner
        .call(
            "table_doors_edit",
            json!({ "board": PATH, "change": { "kind": "set", "scene": "s", "wall": "d1", "open": open, "locked": false } }),
        )
        .await
}

/// The scene's served fog in her copy.
pub(crate) fn served_fog(c: &Copy) -> Value {
    c.element("s").expect("the scene")["customData"]["canvas"]["verso"]["scene"]["fog"].clone()
}

/// Whether the square at a board point is covered in her served fog.
pub(crate) fn covered_at(c: &Copy, x: f64, y: f64) -> bool {
    let ra = verso_core::board_fog::Raster::of(&[0.0, 0.0, 800.0, 400.0]).unwrap();
    let bits = verso_core::board_fog::start_of(Some(&served_fog(c)), &ra);
    let (col, row) = verso_core::board_vision::square_at(&ra, [x, y]).unwrap();
    bits.get(col, row)
}

#[test]
fn nothing_behind_a_wall_reaches_a_player_on_any_path() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged(json!({})).await;
        let whole = m.owner.call("read_text", json!({ "path": PATH })).await;
        assert!(text_of(&whole).contains("zqleste"), "the game master's");
        // Ana: her shadow (the join), its base, the file read.
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        assert!(ana.element("t-ana").is_some(), "her own token");
        assert!(ana.element("lit").is_some(), "her card in sight");
        for id in ["t-orc", "dark", "t-vulto", "m"] {
            assert!(ana.element(id).is_none(), "{id} served");
        }
        let fog = served_fog(&ana);
        assert!(fog["bits"].is_string() && fog["sight"].is_string(), "{fog}");
        assert!(covered_at(&ana, 600.0, 200.0), "beyond the wall");
        assert!(!covered_at(&ana, 100.0, 100.0), "her room");
        crate::tests_board_players::clean("her base", &ana.base(), SHUT);
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.ana, cmd, json!({ "path": PATH }), SHUT).await;
            assert!(read.get("ok").is_some(), "{cmd}: {read}");
        }
        // Bia, who only sees it: her read-only shadow, the file, its sync.
        let (joined, bia, _) = join(&mut m.bia, SHUT).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        assert!(bia.element("t-ana").is_some() && bia.element("t-orc").is_none());
        let (piece, _) = exchange(
            &mut m.bia,
            "sync_read",
            json!({ "path": PATH, "offset": 0 }),
            SHUT,
        )
        .await;
        let bytes = STANDARD
            .decode(piece["ok"]["data"].as_str().unwrap_or_default())
            .unwrap_or_default();
        crate::tests_board_players::clean("sync", &String::from_utf8_lossy(&bytes), SHUT);
        // The map's tiles: no picture of the scene is served whole.
        let (map, _) = exchange(
            &mut m.ana,
            "table_fog_map",
            json!({ "board": PATH, "scene": "s" }),
            SHUT,
        )
        .await;
        assert_ne!(map["ok"]["state"], "whole", "{map}");
    });
}

#[test]
fn a_door_opened_shows_what_is_in_sight_and_shut_leaves_a_ghost_of_its_face_only() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(json!({})).await;
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        hear(&mut m.ana, 200, SHUT).await;
        // Opened: the orc is in sight through the gap; the card beside it,
        // out of the gap's cone, is not.
        let r = door(&mut m, true).await;
        assert!(r.get("ok").is_some(), "{r}");
        let heard = hear(&mut m.ana, 600, NEVER).await;
        assert!(
            !heard.iter().any(|e| e["event"] == "collab-closed"),
            "{heard:?}"
        );
        let bytes: usize = heard
            .iter()
            .filter(|e| e["event"] == "collab-update")
            .map(|e| e.to_string().len())
            .sum();
        println!("MEASURE a door opened told a player: {bytes} bytes");
        assert!(ana.take(&heard) > 0);
        assert!(ana.element("t-orc").is_some(), "the orc in sight");
        assert!(
            ana.element("dark").is_none(),
            "his card out of the gap's cone"
        );
        assert!(!covered_at(&ana, 620.0, 200.0));
        // Shut: the orc goes; a ghost where it stood, its face then.
        let r = door(&mut m, false).await;
        assert!(r.get("ok").is_some(), "{r}");
        let heard = hear(&mut m.ana, 600, NEVER).await;
        ana.take(&heard);
        assert!(ana.element("t-orc").is_none(), "out of sight");
        let fog = served_fog(&ana);
        let ghosts = fog["ghosts"].as_array().cloned().unwrap_or_default();
        let orc = ghosts.iter().find(|g| g["id"] == "t-orc").expect("a ghost");
        assert_eq!(orc["face"]["name"], "zqorc");
        assert_eq!(orc["x"], 600.0);
        assert!(orc["face"].get("bar").is_none() && !orc.to_string().contains("Aberta"));
        // Explored keeps the map, never a token: the orc's square uncovered,
        // the orc not served.
        assert!(!covered_at(&ana, 620.0, 200.0), "explored");
        // What the game master does to it now never reaches her: moved and
        // renamed, the ghost stays as it was.
        let mut moved = token("t-orc", "Aberta.md", 700, 300, "zqrenamed");
        moved["verso"]["token"]["bar"] = json!(true);
        let u = put(&gm, "t-orc", 2, 6, &element(&moved, "a5"));
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let heard = hear(&mut m.ana, 600, NEVER).await;
        ana.take(&heard);
        let fog = served_fog(&ana);
        let orc = fog["ghosts"]
            .as_array()
            .and_then(|g| g.iter().find(|g| g["id"] == "t-orc").cloned())
            .expect("the ghost stays");
        assert_eq!(
            (orc["x"].clone(), orc["face"]["name"].clone()),
            (json!(600.0), json!("zqorc"))
        );
        // The game master removes it (N-M9): gone from her scene.
        let r = m
            .owner
            .call(
                "table_ghost_remove",
                json!({ "board": PATH, "scene": "s", "token": "t-orc" }),
            )
            .await;
        assert_eq!(r["ok"]["cleared"], 1, "{r}");
        let heard = hear(&mut m.ana, 600, NEVER).await;
        ana.take(&heard);
        assert!(!served_fog(&ana).to_string().contains("t-orc"));
    });
}

#[test]
fn a_live_drag_through_a_wall_feeds_nothing_and_one_in_her_room_does() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged(json!({ "live": true })).await;
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        hear(&mut m.ana, 200, SHUT).await;
        let drag = |x: i64, y: i64| json!({ "board": PATH, "token": "t-ana", "x": x, "y": y });
        // Through the shut door, then past the wall: never taken, nothing
        // beyond it served.
        for (x, y) in [(500, 180), (420, 40)] {
            let (r, _) = exchange(&mut m.ana, "table_sight_drag", drag(x, y), SHUT).await;
            assert_eq!(r["ok"]["taken"], false, "{r}");
            let heard = hear(&mut m.ana, 400, SHUT).await;
            ana.take(&heard);
            assert!(ana.element("t-orc").is_none());
        }
        // Inside her room: taken; her sight follows (the corner square near
        // the wall is in sight from there).
        let (r, _) = exchange(&mut m.ana, "table_sight_drag", drag(340, 20), SHUT).await;
        assert_eq!(r["ok"]["taken"], true, "{r}");
        // Past the pace (5 a second): not taken.
        let (r, _) = exchange(&mut m.ana, "table_sight_drag", drag(340, 30), SHUT).await;
        assert_eq!(r["ok"]["taken"], false, "{r}");
        // Bia does not move the orc: never taken.
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
        let orc = json!({ "board": PATH, "token": "t-orc", "x": 600, "y": 100 });
        let (r, _) = exchange(&mut m.bia, "table_sight_drag", orc, SHUT).await;
        assert_eq!(r["ok"]["taken"], false, "{r}");
        let heard = hear(&mut m.ana, 400, SHUT).await;
        ana.take(&heard);
        assert!(ana.element("t-orc").is_none());
    });
}

#[test]
fn under_the_party_a_ghost_of_a_hidden_notes_token_carries_no_name_of_the_note() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged(json!({ "scope": "party" })).await;
        let (_, ana, _) = join(&mut m.ana, NEVER).await;
        let (_, bia, _) = join(&mut m.bia, NEVER).await;
        hear(&mut m.ana, 200, NEVER).await;
        assert!(door(&mut m, true).await.get("ok").is_some());
        let heard = hear(&mut m.bia, 600, NEVER).await;
        bia.take(&heard);
        assert!(door(&mut m, false).await.get("ok").is_some());
        let heard = hear(&mut m.bia, 600, NEVER).await;
        bia.take(&heard);
        hear(&mut m.ana, 600, NEVER).await;
        // Both share the party's memory: the vulto's ghost by its face.
        let fog = served_fog(&bia).to_string();
        assert!(fog.contains("t-vulto") || fog.contains("t-orc"), "{fog}");
        assert!(!fog.contains("Barão") && !fog.contains("Livre"), "{fog}");
        drop(ana);
    });
}

#[test]
fn reset_forget_scope_and_ghosts_are_the_game_masters_alone() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged(json!({})).await;
        let bia = m.bia_id.clone();
        let r = m
            .owner
            .call(
                "table_rights_set",
                json!({ "root": "", "accounts": [bia], "right": "co_master", "on": true }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let acts = [
            ("table_fog_reset", json!({ "board": PATH, "scene": "s" })),
            ("table_fog_forget", json!({ "board": PATH, "scene": "s" })),
            (
                "table_sight_scope",
                json!({ "board": PATH, "scene": "s", "to": "party" }),
            ),
            (
                "table_ghost_remove",
                json!({ "board": PATH, "scene": "s", "token": "t-orc" }),
            ),
        ];
        for (cmd, args) in &acts {
            let r = m.ana.call(cmd, args.clone()).await;
            assert!(r.get("err").is_some(), "a player's {cmd}: {r}");
            let r = m.bia.call(cmd, args.clone()).await;
            assert!(r.get("err").is_some(), "a co-game-master's {cmd}: {r}");
            let r = m.owner.call(cmd, args.clone()).await;
            assert!(r.get("ok").is_some(), "the game master's {cmd}: {r}");
        }
        // The token view: his and hers (she runs the play), never a player's.
        let args = json!({ "board": PATH, "scene": "s", "token": "t-ana" });
        let r = m.ana.call("table_sight_view", args.clone()).await;
        assert!(r.get("err").is_some(), "{r}");
        let r = m.owner.call("table_sight_view", args.clone()).await;
        assert!(
            r["ok"]["sight"].is_string() && r["ok"]["covered"].is_string(),
            "{r}"
        );
        let r = m.bia.call("table_sight_view", args).await;
        assert!(r.get("ok").is_some(), "{r}");
        let all = m
            .owner
            .call("table_sight_view", json!({ "board": PATH, "scene": "s" }))
            .await;
        assert_eq!(all["ok"]["covered"], "", "{all}");
    });
}

#[test]
fn her_own_move_is_taken_and_her_sight_and_memory_follow_it() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged(json!({})).await;
        assert!(door(&mut m, true).await.get("ok").is_some());
        let (_, ana, _) = join(&mut m.ana, NEVER).await;
        hear(&mut m.ana, 200, NEVER).await;
        assert!(ana.element("t-orc").is_some(), "through the open door");
        // One cell north, out of the gap's line: judged and taken (her edit
        // judged with the eyes her sight was made with), the orc out of
        // sight now, a ghost of it.
        let mut e = ana.element("t-ana").unwrap();
        e["y"] = json!(20);
        let u = put(&ana.doc, "t-ana", 2, 42, &e);
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&ana.doc, 2).as_slice()]).unwrap();
        let (r, mut heard) = send(&mut m.ana, &u, NEVER).await;
        assert!(r.get("ok").is_some(), "her move: {r}");
        heard.extend(hear(&mut m.ana, 600, NEVER).await);
        assert!(
            !heard.iter().any(|e| e["event"] == "collab-closed"),
            "{heard:?}"
        );
        ana.take(&heard);
        let bytes: usize = heard
            .iter()
            .filter(|e| e["event"] == "collab-update")
            .map(|e| e.to_string().len())
            .sum();
        println!("MEASURE her one-cell move told her: {bytes} bytes");
        assert!(ana.element("t-orc").is_none(), "out of her sight now");
        let fog = served_fog(&ana);
        assert!(fog["ghosts"].to_string().contains("t-orc"), "{fog}");
        assert!(!covered_at(&ana, 620.0, 200.0), "explored stays");
    });
}

/// Her own token out of sight in a scene with vision (a range of 0 sees
/// nothing, its own square neither): still served her on every path a
/// reload reads, whatever the eyes. The fog's rule (I3, fix of 2026-11-17)
/// and T12's together: her own token always, everything else per sight.
/// Bia only reads the board and edits `Livre.md`; her paths judge the scene
/// with no eyes at all (covered whole but her token).
#[test]
fn her_own_token_out_of_sight_in_a_vision_scene_stays_served_after_a_reload() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged_with(json!({}), &[("vision", json!({ "range": 0 }))]).await;
        // Ana, who edits the board: her shadow and the file read.
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        assert!(
            ana.element("t-ana").is_some(),
            "Ana's shadow: her own token"
        );
        assert!(ana.element("lit").is_none(), "her blind token sees nothing");
        let (read, _) = exchange(&mut m.ana, "read_text", json!({ "path": PATH }), SHUT).await;
        assert!(text_of(&read).contains("t-ana"), "Ana's read: {read}");
        // Bia, who only reads it: her read-only shadow and its base, the
        // file read both ways, the file her device syncs and its hash.
        let (joined, bia, _) = join(&mut m.bia, SHUT).await;
        assert_eq!(joined["ok"]["read_only"], true, "{joined}");
        assert!(
            bia.element("t-ana").is_some(),
            "Bia's shadow: her own token"
        );
        assert!(bia.base().contains("t-ana"), "Bia's base: {}", bia.base());
        assert!(bia.element("t-orc").is_none(), "the orc stays out");
        for cmd in ["read_text", "read_file_text"] {
            let (read, _) = exchange(&mut m.bia, cmd, json!({ "path": PATH }), SHUT).await;
            assert!(text_of(&read).contains("t-ana"), "Bia's {cmd}: {read}");
        }
        let (state, _) = exchange(&mut m.bia, "sync_state", json!({}), SHUT).await;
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
            SHUT,
        )
        .await;
        let bytes = STANDARD
            .decode(piece["ok"]["data"].as_str().unwrap_or_default())
            .unwrap();
        let text = String::from_utf8(bytes).unwrap();
        assert!(text.contains("t-ana"), "Bia's sync_read: {text}");
        assert_eq!(listed["hash"], crate::sync::sha256(text.as_bytes()));
    });
}

/// Status 11 as decided 2026-11-18 (the maintainer: *"a névoa pintada
/// vencer a visão não faz sentido"*): his painted "cover all" over the
/// scene; what Ana's token sees is served all the same — her room, her
/// card, and through the opened door the orc — while what she neither sees
/// nor explored stays covered; his token view tells the same.
#[test]
fn painted_cover_does_not_hide_what_her_token_sees() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(json!({})).await;
        let all = json!({ "id": "zqfog1", "type": "rectangle", "x": 0, "y": 0, "width": 8, "height": 8,
            "locked": true, "opacity": 0, "index": "c1",
            "customData": { "verso": { "fog": { "of": "s", "n": 1, "op": ["all", "cover"] } } } });
        let u = put(&gm, "zqfog1", 1, 30, &all);
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        assert!(!covered_at(&ana, 100.0, 100.0), "her room, under the paint");
        assert!(covered_at(&ana, 600.0, 100.0), "painted, unseen: covered");
        assert!(ana.element("lit").is_some(), "his card in her sight");
        assert!(ana.element("t-orc").is_none() && ana.element("dark").is_none());
        let view = m
            .owner
            .call(
                "table_sight_view",
                json!({ "board": PATH, "scene": "s", "token": "t-ana" }),
            )
            .await;
        let ra = verso_core::board_fog::Raster::of(&[0.0, 0.0, 800.0, 400.0]).unwrap();
        let covered = |v: &Value| {
            let b = verso_core::board_fog::start_of(
                Some(
                    &json!({ "v": 1, "step": ra.step, "cols": ra.cols, "rows": ra.rows, "bits": v["ok"]["covered"] }),
                ),
                &ra,
            );
            let (c, r) = verso_core::board_vision::square_at(&ra, [100.0, 100.0]).unwrap();
            b.get(c, r)
        };
        assert!(!covered(&view), "his token view: her room shown ({view})");
        // The door opened: the orc, under the paint, in her sight.
        let r = door(&mut m, true).await;
        assert!(r.get("ok").is_some(), "{r}");
        let heard = hear(&mut m.ana, 600, NEVER).await;
        ana.take(&heard);
        assert!(
            ana.element("t-orc").is_some(),
            "the orc in sight under the paint"
        );
        assert!(!covered_at(&ana, 620.0, 200.0));
    });
}

/// What he painted revealed is served out of sight — the map, never a
/// token nor his card there; a scene with vision he never painted stays
/// covered out of sight (`nothing_behind_a_wall_reaches_a_player_on_any_path`).
#[test]
fn what_he_revealed_is_served_out_of_sight_the_map_only() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(json!({})).await;
        let reveal = json!({ "id": "zqfog1", "type": "rectangle", "x": 0, "y": 0, "width": 8, "height": 8,
            "locked": true, "opacity": 0, "index": "c1",
            "customData": { "verso": { "fog": { "of": "s", "n": 1, "op": ["rect", "reveal", 408, 0, 392, 400] } } } });
        let u = put(&gm, "zqfog1", 1, 30, &reveal);
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        assert!(!covered_at(&ana, 600.0, 100.0), "revealed, out of sight");
        for id in ["t-orc", "dark", "t-vulto", "m"] {
            assert!(ana.element(id).is_none(), "{id}: sight only");
        }
        crate::tests_board_players::clean("her base", &ana.base(), SHUT);
    });
}

/// The map card resized inside its group (the maintainer's A1 of
/// 2026-11-19: the scene follows its map): what she explored and her ghosts
/// lie in the scene's own squares, over other pixels of the map now — they
/// are forgotten, never served where the map no longer is what she saw
/// (`table_shapes`, fails closed).
#[test]
fn her_memory_goes_when_the_map_card_is_resized_inside_its_group() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(json!({})).await;
        let (_, ana, _) = join(&mut m.ana, SHUT).await;
        hear(&mut m.ana, 200, SHUT).await;
        assert!(door(&mut m, true).await.get("ok").is_some());
        ana.take(&hear(&mut m.ana, 600, NEVER).await);
        assert!(door(&mut m, false).await.get("ok").is_some());
        ana.take(&hear(&mut m.ana, 600, NEVER).await);
        assert!(!covered_at(&ana, 620.0, 200.0), "explored before");
        assert!(served_fog(&ana)["ghosts"].to_string().contains("t-orc"));
        // The map card half as wide, in its group.
        let card = json!({ "id": "m", "type": "file", "file": "zqmapa.png", "x": 0, "y": 0, "width": 400, "height": 400 });
        let u = put(&gm, "m", 2, 6, &element(&card, "a1"));
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        ana.take(&hear(&mut m.ana, 600, NEVER).await);
        assert!(
            covered_at(&ana, 620.0, 200.0),
            "explored served over another part of the map"
        );
        assert!(
            !served_fog(&ana)["ghosts"].to_string().contains("t-orc"),
            "a ghost where the map moved"
        );
        // Her own sight stays: her own square, west of the wall.
        assert!(!covered_at(&ana, 180.0, 200.0), "her sight");
        // Not forgotten at once: put back, as an undo or the scene that
        // follows its map a step later does, it is hers again.
        let shape = |m: &Mesa| m.r.server.db.scene_shape(&m.id, "", (PATH, "s")).unwrap();
        assert_eq!(shape(&m).as_deref(), Some("800x400@0,0,800x400"));
        let whole = json!({ "id": "m", "type": "file", "file": "zqmapa.png", "x": 0, "y": 0, "width": 800, "height": 400 });
        let u = put(&gm, "m", 3, 7, &element(&whole, "a1"));
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        ana.take(&hear(&mut m.ana, 600, NEVER).await);
        assert!(!covered_at(&ana, 620.0, 200.0), "explored, put back");
        assert!(served_fog(&ana)["ghosts"].to_string().contains("t-orc"));
        // On the other shape for good: made anew on it, the old forgotten.
        let u = put(&gm, "m", 4, 8, &element(&card, "a1"));
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        ana.take(&hear(&mut m.ana, 600, NEVER).await);
        crate::table_sight::misfits_over(&m.id);
        assert!(door(&mut m, true).await.get("ok").is_some());
        ana.take(&hear(&mut m.ana, 600, NEVER).await);
        assert_eq!(shape(&m).as_deref(), Some("800x400@0,0,400x400"));
    });
}

/// The real-Mac review of 2026-11-23: the game master walked a goblin into
/// what a player sees, and she was not shown it until she reloaded or moved
/// her own token. His token moved into her sight comes to her as it lands,
/// by day and in a dark scene's light.
#[test]
fn a_token_he_moves_into_her_sight_comes_to_her_as_it_lands() {
    for dark in [false, true] {
        crate::tests::block_on(async {
            let (mut m, gm) = staged(json!({})).await;
            let orc = |x: i64, y: i64| {
                let mut n = nodes(&json!({}))
                    .into_iter()
                    .find(|n| n["id"] == "t-orc")
                    .expect("the orc");
                n["x"] = json!(x);
                n["y"] = json!(y);
                n
            };
            if dark {
                // Dark, a lamp over her room: what is in it is lit.
                let mut s = scene(&json!({}));
                s["verso"]["scene"]["light"] = json!("dark");
                s["verso"]["scene"]["lights"] =
                    json!([{ "id": "l1", "x": 200, "y": 200, "bright": 200, "dim": 400 }]);
                let u = crate::collab_board::tests::put(&gm, "s", 2, 90, &element(&s, "a0"));
                let (sent, _) = send(&mut m.owner, &u, &[]).await;
                assert!(sent.get("ok").is_some(), "{sent}");
            }
            let (_, ana, _) = join(&mut m.ana, SHUT).await;
            ana.take(&hear(&mut m.ana, 300, SHUT).await);
            assert!(ana.element("t-orc").is_none(), "behind the wall");
            // He walks it into her room.
            let u = crate::collab_board::tests::put(
                &gm,
                "t-orc",
                2,
                91,
                &element(&orc(200, 300), "a5"),
            );
            let (sent, _) = send(&mut m.owner, &u, &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
            let heard = hear(&mut m.ana, 800, &[]).await;
            let shown = if heard.iter().any(|e| e["event"] == "collab-closed") {
                let (_, again, _) = join(&mut m.ana, &[]).await;
                again
                    .element("t-orc")
                    .map(|e| (e["x"].clone(), e["y"].clone()))
            } else {
                ana.take(&heard);
                ana.element("t-orc")
                    .map(|e| (e["x"].clone(), e["y"].clone()))
            };
            assert_eq!(
                shown,
                Some((json!(200), json!(300))),
                "dark {dark}: in her sight, where it stands: {heard:?}"
            );
        });
    }
}

/// The real-Mac review of 2026-11-23, the fourth time: the game master took
/// a goblin she saw into the dark and back into her light, and it came back
/// to her only after a reload or a move of hers. Seen, gone into the dark,
/// back in her sight: it comes to her as it lands, where it stands, each
/// time — following the room as her window does.
#[test]
fn a_token_taken_into_the_dark_and_back_comes_back_to_her_as_it_lands() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(json!({})).await;
        // Dark, a lamp over her room only.
        let mut s = scene(&json!({}));
        s["verso"]["scene"]["light"] = json!("dark");
        s["verso"]["scene"]["lights"] =
            json!([{ "id": "l1", "x": 200, "y": 200, "bright": 120, "dim": 180 }]);
        let u = crate::collab_board::tests::put(&gm, "s", 2, 90, &element(&s, "a0"));
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let orc = |x: i64, y: i64| {
            let mut n = nodes(&json!({}))
                .into_iter()
                .find(|n| n["id"] == "t-orc")
                .expect("the orc");
            n["x"] = json!(x);
            n["y"] = json!(y);
            n
        };
        let (_, mut ana, _) = join(&mut m.ana, SHUT).await;
        let mut version = 2;
        // Where it stands for her now: (x, y), or None.
        async fn follow_room(m: &mut Mesa, ana: Copy) -> (Copy, Option<(Value, Value)>) {
            let heard = hear(&mut m.ana, 800, &[]).await;
            let copy = if heard.iter().any(|e| e["event"] == "collab-closed") {
                let (_, again, _) = join(&mut m.ana, &[]).await;
                again
            } else {
                ana.take(&heard);
                ana
            };
            let at = copy
                .element("t-orc")
                .filter(|e| e.get("isDeleted") != Some(&json!(true)))
                .map(|e| (e["x"].clone(), e["y"].clone()));
            (copy, at)
        }
        for (x, y, seen) in [
            (200, 200, true),
            (200, 380, false),
            (200, 220, true),
            (40, 380, false),
            (160, 160, true),
        ] {
            version += 1;
            let u = crate::collab_board::tests::put(
                &gm,
                "t-orc",
                version,
                90 + version,
                &element(&orc(x, y), "a5"),
            );
            let (sent, _) = send(&mut m.owner, &u, &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
            let (copy, at) = follow_room(&mut m, ana).await;
            ana = copy;
            if seen {
                assert_eq!(
                    at,
                    Some((json!(x), json!(y))),
                    "at ({x}, {y}): in her light, where it stands"
                );
            } else {
                assert_eq!(at, None, "at ({x}, {y}): in the dark, not hers");
            }
        }
    });
}

/// The real-Mac review of 2026-11-23, its cause: the game master's drag of a
/// goblin feeds a live place, and one of its places sent on the way reached
/// the room after his drop — the goblin, dropped in her light, stood for her
/// where his drag had been, in the dark, and nothing worked her sight out
/// again when that live place lapsed. A place after the drop is not fed, and
/// a lapsed live place gives her the room's place again by itself.
#[test]
fn a_live_place_after_his_drop_feeds_nothing_and_a_lapsed_one_gives_the_rooms_place() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged(json!({ "live": true })).await;
        let mut s = scene(&json!({ "live": true }));
        s["verso"]["scene"]["light"] = json!("dark");
        s["verso"]["scene"]["lights"] =
            json!([{ "id": "l1", "x": 100, "y": 100, "bright": 60, "dim": 110 }]);
        let u = crate::collab_board::tests::put(&gm, "s", 2, 90, &element(&s, "a0"));
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let orc = |x: i64, y: i64| {
            let mut n = nodes(&json!({}))
                .into_iter()
                .find(|n| n["id"] == "t-orc")
                .expect("the orc");
            n["x"] = json!(x);
            n["y"] = json!(y);
            n
        };
        let mut version = 2;
        let mut put_orc = async |m: &mut Mesa, x: i64, y: i64| {
            version += 1;
            let u = crate::collab_board::tests::put(
                &gm,
                "t-orc",
                version,
                90 + version,
                &element(&orc(x, y), "a5"),
            );
            let (sent, _) = send(&mut m.owner, &u, &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
        };
        let drag = |x: i64, y: i64, end: bool| json!({ "board": PATH, "token": "t-orc", "x": x, "y": y, "end": end });
        let pace = || tokio::time::sleep(std::time::Duration::from_millis(260));
        let (_, mut ana, _) = join(&mut m.ana, SHUT).await;
        async fn seen(m: &mut Mesa, ana: Copy) -> (Copy, Option<(Value, Value)>) {
            let heard = hear(&mut m.ana, 700, &[]).await;
            let copy = if heard.iter().any(|e| e["event"] == "collab-closed") {
                join(&mut m.ana, &[]).await.1
            } else {
                ana.take(&heard);
                ana
            };
            let at = copy
                .element("t-orc")
                .filter(|e| e.get("isDeleted") != Some(&json!(true)))
                .map(|e| (e["x"].clone(), e["y"].clone()));
            (copy, at)
        }
        // In her light.
        put_orc(&mut m, 60, 60).await;
        let (c, at) = seen(&mut m, ana).await;
        ana = c;
        assert_eq!(at, Some((json!(60), json!(60))), "in her light");
        // His drag through the dark, its end, his drop in her light, and a
        // place of the drag sent on the way arriving after.
        let (r, _) = exchange(&mut m.owner, "table_sight_drag", drag(300, 340, false), &[]).await;
        assert_eq!(r["ok"]["taken"], true, "{r}");
        pace().await;
        let (r, _) = exchange(&mut m.owner, "table_sight_drag", drag(300, 340, true), &[]).await;
        assert_eq!(r["ok"]["taken"], true, "{r}");
        put_orc(&mut m, 60, 100).await;
        pace().await;
        let (r, _) = exchange(&mut m.owner, "table_sight_drag", drag(300, 340, false), &[]).await;
        assert_eq!(r["ok"]["taken"], false, "a place after the drop: {r}");
        let (c, at) = seen(&mut m, ana).await;
        ana = c;
        assert_eq!(
            at,
            Some((json!(60), json!(100))),
            "dropped in her light, hers"
        );
        // A drag with no end (its end lost): her sight comes back to the
        // room's place by itself once the live place lapses.
        tokio::time::sleep(std::time::Duration::from_millis(1100)).await;
        let (r, _) = exchange(&mut m.owner, "table_sight_drag", drag(300, 340, false), &[]).await;
        assert_eq!(r["ok"]["taken"], true, "{r}");
        put_orc(&mut m, 80, 60).await;
        tokio::time::sleep(std::time::Duration::from_millis(3600)).await;
        let (_, at) = seen(&mut m, ana).await;
        assert_eq!(
            at,
            Some((json!(80), json!(60))),
            "the live place lapsed: the room's place, hers"
        );
    });
}

/// The way to a place tapped (ADR 0121 item 5a): through what her token sees
/// alone, never a word of the wall or of what stands behind it; only for a
/// token that is hers to move; the game master's through the whole scene.
#[test]
fn a_way_to_a_place_tapped_is_through_what_her_token_sees() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged(json!({})).await;
        join(&mut m.ana, SHUT).await;
        hear(&mut m.ana, 200, SHUT).await;
        let to =
            |token: &str, x: i64, y: i64| json!({ "board": PATH, "token": token, "x": x, "y": y });
        let none = json!({ "found": false, "paused": false, "way": [] });
        // In her room: cell by cell, along the row the token is held to.
        let (r, _) = exchange(&mut m.ana, "table_sight_route", to("t-ana", 290, 210), SHUT).await;
        assert_eq!(
            r["ok"],
            json!({ "found": true, "paused": false, "way": [[220.0, 220.0], [260.0, 220.0], [300.0, 220.0]] }),
            "{r}"
        );
        // Behind the shut door, and a token that is not hers: one answer.
        for (t, x, y) in [
            ("t-ana", 620, 200),
            ("t-orc", 620, 240),
            ("t-none", 180, 240),
        ] {
            let (r, _) = exchange(&mut m.ana, "table_sight_route", to(t, x, y), SHUT).await;
            assert_eq!(r["ok"], none, "{t}: {r}");
        }
        // Paused: said so.
        let p = json!({ "board": PATH, "scene": "s", "paused": true });
        assert!(m.owner.call("table_pause_set", p).await.get("ok").is_some());
        tokio::time::sleep(std::time::Duration::from_millis(600)).await;
        let (r, _) = exchange(&mut m.ana, "table_sight_route", to("t-ana", 290, 210), SHUT).await;
        assert_eq!(r["ok"]["paused"], true, "{r}");
    });
}
