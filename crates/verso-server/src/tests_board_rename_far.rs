// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A board renamed by a player of the table, against a real server (Fable
//! 2026-11-22 server B2): the canary. A teleport point of another board
//! follows the rename (ADR 0121 item 21, DECIDED 2026-11-21), and that
//! board's rewrite is the server's to write, "sem contar": its whole text —
//! walls, secret pins, the game master's keys — is never in her answer,
//! whatever her rights on it (she is served a board only cut). With the
//! hall open in a room, the server's rewrite goes through the room, as the
//! room's own edit (server I2), never kept on the old path.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::access::{Level, NodeSet};
use crate::collab_board::tests::put;
use crate::tests_board_players::{PATH, exchange, join, seeded, send};
use crate::tests_campaign::{Mesa, mesa};

/// The hall: the board with the point (the players' tests' own path).
const HALL: &str = PATH;
const TOWER: &str = "Torre.canvas";
const CANARIES: &[&str] = &["zqwall", "zqpin"];

fn hall() -> String {
    json!({
        "nodes": [
            { "id": "s", "type": "group", "label": "Salão", "x": 0, "y": 0, "width": 700, "height": 700,
              "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 70 },
                "walls": { "version": 1, "segments": [{ "id": "zqwall", "line": [350, 0, 350, 700] }] },
                "teleports": [{ "id": "tp", "at": [105, 105], "board": TOWER, "to": "tp-up" }] } } },
            { "id": "zqpin", "type": "text", "text": "zqpin do mestre", "verso": { "secret": true },
              "x": 900, "y": 0, "width": 40, "height": 40 },
        ],
        "edges": [],
    })
    .to_string()
}

fn tower() -> String {
    json!({
        "nodes": [
            { "id": "t", "type": "group", "label": "Torre", "x": 0, "y": 0, "width": 700, "height": 700,
              "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 70 },
                "teleports": [{ "id": "tp-up", "at": [105, 105] }] } } },
        ],
        "edges": [],
    })
    .to_string()
}

async fn staged() -> Mesa {
    let mut m = mesa().await;
    for (path, text) in [(HALL, hall()), (TOWER, tower())] {
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": path, "base64": STANDARD.encode(text) }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
    }
    let walked = m.owner.call("reindex", json!({})).await;
    assert!(walked.get("ok").is_some(), "{walked}");
    // Ana edits both boards (K.6: a rename of one is hers).
    for path in [HALL, TOWER] {
        let set = NodeSet {
            whole: Level::See,
            rows: [(m.ana_id.clone(), Level::Edit)].into_iter().collect(),
        };
        m.r.server.db.access_put(&m.id, path, set).unwrap();
    }
    crate::campaign::forget(&m.r.server, &m.id);
    m
}

#[test]
fn a_players_rename_of_a_far_board_never_hands_her_the_hall_whole() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        let (got, _) = exchange(
            &mut m.ana,
            "rename_entry",
            json!({ "from": TOWER, "to": "Torre2.canvas" }),
            CANARIES,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        let rewrites = got["ok"]["rewrites"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        assert!(
            rewrites.iter().all(|w| w["path"] != HALL),
            "the hall's rewrite was hers: {got}"
        );
        // The server wrote the hall's point anew itself.
        let read = m.owner.call("read_text", json!({ "path": HALL })).await;
        let text = read["ok"]["text"].as_str().unwrap_or_default();
        assert!(
            text.contains("Torre2.canvas"),
            "the point kept the old path: {text}"
        );
        assert!(text.contains("zqwall"), "the hall's walls kept: {text}");
    });
}

fn key_of(m: &Mesa) -> String {
    verso_service::lock(&m.r.server.keys)
        .iter()
        .find(|(_, f)| **f == m.id)
        .map(|(k, _)| k.clone())
        .unwrap()
}

/// The point's far board, as the hall's room holds it now.
fn point_in_room(m: &Mesa, key: &str) -> Value {
    let (_, els) = crate::collab::board_elements(&m.r.server, key, HALL).expect("the room");
    els["s"]["customData"]["canvas"]["verso"]["scene"]["teleports"][0]["board"].clone()
}

/// The game master's window draws the hall, as `text` holds it, into its
/// room.
async fn drawn(m: &mut Mesa, text: &str) {
    let (_, copy, _) = join(&mut m.owner, &[]).await;
    let canvas: Value = serde_json::from_str(text).unwrap();
    let mut updates: Vec<Vec<u8>> = canvas["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .enumerate()
        .map(|(i, n)| {
            let kind = if n["type"] == "group" {
                "frame"
            } else {
                "embeddable"
            };
            let e = json!({ "type": kind, "x": n["x"], "y": n["y"], "width": n["width"],
                "height": n["height"], "index": format!("a{i}"), "isDeleted": false,
                "link": "https://verso.invalid/board-node", "customData": { "canvas": n } });
            put(&copy.doc, n["id"].as_str().unwrap(), 1, 5, &e)
        })
        .collect();
    updates.push(seeded(&copy.doc));
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
}

/// The server's rewrite of a board open in a room (a rename by a player's
/// device, through a share: `share_links::apply`, the room still open)
/// goes in as the room's edit: the point follows, the room's own changes
/// stay, nothing is written under the room.
#[test]
fn the_servers_rewrite_of_an_open_board_goes_through_its_room() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        let key = key_of(&m);
        drawn(&mut m, &hall()).await;
        assert_eq!(point_in_room(&m, &key), json!(TOWER));
        let read = m.owner.call("read_text", json!({ "path": HALL })).await;
        let (before, revision) = (
            read["ok"]["text"].as_str().unwrap().to_owned(),
            read["ok"]["revision"].as_str().unwrap().to_owned(),
        );
        let after = before.replace(TOWER, "Torre2.canvas");
        let done = crate::share_links::apply(
            &m.r.server,
            &key,
            (&m.ana_id, "ana@casa.lan"),
            &m.id,
            vec![crate::share_links::Outside {
                path: HALL.to_owned(),
                revision,
                before: before.clone(),
                after,
            }],
        );
        assert_eq!(done.laid, [HALL], "{done:?}");
        assert!(done.kept.is_empty() && done.written.is_empty(), "{done:?}");
        assert_eq!(
            point_in_room(&m, &key),
            json!("Torre2.canvas"),
            "the open hall's point kept the old path"
        );
        // Nothing written under the room: its windows write the file.
        let disk = m.owner.call("read_text", json!({ "path": HALL })).await;
        assert!(disk["ok"]["text"].as_str().unwrap().contains(TOWER));
    });
}

/// The same with only a player in the hall's room (2026-12-22): no window
/// of the whole board makes its file, so the rewrite is on it at once — it
/// waited in the server's memory for the game master to open the board, and
/// a restart lost it — and nothing is left waiting.
#[test]
fn the_servers_rewrite_of_a_board_only_a_player_has_open_is_on_its_file() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        let key = key_of(&m);
        let (_, _, _) = join(&mut m.ana, CANARIES).await;
        drawn(&mut m, &hall()).await;
        let left = m.owner.call("collab_leave", json!({ "path": HALL })).await;
        assert!(left.get("ok").is_some(), "{left}");
        let read = m.owner.call("read_text", json!({ "path": HALL })).await;
        let before = read["ok"]["text"].as_str().unwrap().to_owned();
        let done = crate::share_links::apply(
            &m.r.server,
            &key,
            (&m.ana_id, "ana@casa.lan"),
            &m.id,
            vec![crate::share_links::Outside {
                path: HALL.to_owned(),
                revision: read["ok"]["revision"].as_str().unwrap().to_owned(),
                before: before.clone(),
                after: before.replace(TOWER, "Torre2.canvas"),
            }],
        );
        assert_eq!(done.laid, [HALL], "{done:?}");
        let disk = m.owner.call("read_text", json!({ "path": HALL })).await;
        let text = disk["ok"]["text"].as_str().unwrap();
        assert!(text.contains("Torre2.canvas"), "{text}");
        assert!(text.contains("zqwall") && text.contains("zqpin"), "{text}");
        assert!(crate::collab::write_all(&m.r.server, &key).is_ok());
    });
}

/// The same rename by her device (`sync_rename`): a player's device never
/// puts a board whole (door H), so a far board's rewrite is the server's
/// there too. Nothing she hears on the way — the answer, the folder's
/// change, the hall read again by her device — carries the hall whole, and
/// the hall's point follows on the server.
#[test]
fn a_players_device_rename_of_a_far_board_never_hands_her_the_hall_whole() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        let state = m.owner.call("sync_state", json!({})).await;
        let base = state["ok"]["files"]
            .as_array()
            .and_then(|f| f.iter().find(|f| f["path"] == TOWER))
            .map(|f| f["hash"].clone())
            .unwrap_or_default();
        let (got, _) = exchange(
            &mut m.ana,
            "sync_rename",
            json!({ "from": TOWER, "to": "Torre2.canvas", "base": base }),
            CANARIES,
        )
        .await;
        assert!(got.get("ok").is_some(), "{got}");
        // Her device reads again what changed: the hall only cut.
        let (changes, _) =
            exchange(&mut m.ana, "sync_changes", json!({ "since": 0 }), CANARIES).await;
        assert!(changes.get("ok").is_some(), "{changes}");
        let (read, _) = exchange(
            &mut m.ana,
            "sync_read",
            json!({ "path": HALL, "offset": 0 }),
            CANARIES,
        )
        .await;
        assert!(read.get("ok").is_some(), "{read}");
        // The server wrote the hall's point anew itself.
        let read = m.owner.call("read_text", json!({ "path": HALL })).await;
        let text = read["ok"]["text"].as_str().unwrap_or_default();
        assert!(
            text.contains("Torre2.canvas"),
            "the point kept the old path: {text}"
        );
        assert!(text.contains("zqwall"), "the hall's walls kept: {text}");
    });
}

/// A rename elsewhere in the folder leaves an open board's room open: only
/// a room whose file went away closes (a board is no note, and the rooms
/// were once judged against the notes alone, so that any rename made every
/// open board reload during play). The board's own deletion still closes
/// it.
#[test]
fn a_rename_elsewhere_keeps_an_open_boards_room() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        let key = key_of(&m);
        let _ = join(&mut m.owner, &[]).await;
        assert!(m.r.server.rooms.has(&key, HALL), "the hall's room opened");
        let moved = m
            .owner
            .call(
                "rename_entry",
                json!({ "from": "Aberta.md", "to": "Aberta 2.md" }),
            )
            .await;
        assert!(moved.get("ok").is_some(), "{moved}");
        assert!(
            m.r.server.rooms.has(&key, HALL),
            "a note's rename closed the hall's room"
        );
        let moved = m
            .owner
            .call(
                "rename_entry",
                json!({ "from": TOWER, "to": "Torre2.canvas" }),
            )
            .await;
        assert!(moved.get("ok").is_some(), "{moved}");
        assert!(
            m.r.server.rooms.has(&key, HALL),
            "another board's rename closed the hall's room"
        );
        let gone = m.owner.call("delete_entry", json!({ "path": HALL })).await;
        assert!(gone.get("ok").is_some(), "{gone}");
        assert!(
            !m.r.server.rooms.has(&key, HALL),
            "the hall's room outlived its file"
        );
    });
}

/// A scene's sounds follow a rename into a board open in a room, as its
/// teleport points do (the review of 2026-12-06; the core's rewrite of
/// 2026-12-03, 83db6b1b6): a player's, a co-game-master's or a share
/// receiver's rename of the sound file points the room's ambience and its
/// positional sources anew, the room's own edit, where the room still
/// holds the old path; a source the room changed since keeps its change.
#[test]
fn a_renamed_sound_follows_into_an_open_boards_room() {
    crate::tests::block_on(async {
        let mut m = staged().await;
        let key = key_of(&m);
        let mut hall: Value = serde_json::from_str(&hall()).unwrap();
        hall["nodes"][0]["verso"]["scene"]["sound"] =
            json!({ "src": "Sons/dragao.mp3", "volume": 0.5 });
        hall["nodes"][0]["verso"]["scene"]["sounds"] = json!([
            { "id": "a", "at": [70, 70], "src": "Sons/dragao.mp3" },
            { "id": "b", "at": [140, 70], "src": "Sons/vento.mp3" },
            { "id": "c", "at": [210, 70], "src": "Sons/dragao.mp3" },
        ]);
        // The room's own change since the plan read it: source c now plays
        // another file, and keeps it.
        let mut held = hall.clone();
        held["nodes"][0]["verso"]["scene"]["sounds"][2]["src"] = json!("Sons/rio.mp3");
        drawn(&mut m, &held.to_string()).await;
        let before = hall.to_string();
        let after = before.replace("Sons/dragao.mp3", "Sons/Dragão.mp3");
        let done = crate::share_links::apply(
            &m.r.server,
            &key,
            (&m.ana_id, "ana@casa.lan"),
            &m.id,
            vec![crate::share_links::Outside {
                path: HALL.to_owned(),
                revision: String::new(),
                before,
                after,
            }],
        );
        assert_eq!(done.laid, [HALL], "the rewrite was not laid: {done:?}");
        let (_, els) = crate::collab::board_elements(&m.r.server, &key, HALL).expect("the room");
        let scene = &els["s"]["customData"]["canvas"]["verso"]["scene"];
        assert_eq!(
            scene["sound"]["src"],
            json!("Sons/Dragão.mp3"),
            "the ambience"
        );
        assert_eq!(scene["sound"]["volume"], json!(0.5));
        assert_eq!(
            scene["sounds"][0]["src"],
            json!("Sons/Dragão.mp3"),
            "source a"
        );
        assert_eq!(
            scene["sounds"][1]["src"],
            json!("Sons/vento.mp3"),
            "source b"
        );
        assert_eq!(
            scene["sounds"][2]["src"],
            json!("Sons/rio.mp3"),
            "source c's own change"
        );
        assert_eq!(scene["teleports"][0]["board"], json!(TOWER), "the point");
    });
}
