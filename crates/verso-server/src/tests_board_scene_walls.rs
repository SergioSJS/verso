// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The scene's walls and doors (ADR 0121 item 7, step T8). 4,000 segments is
//! the size the measurements below use (0.28 MB a scene); it is not a bound
//! (ADR 0121 Q19, 2026-11-20: no limit, a warning in the editor above 10,000).

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::access::Level;
use crate::board_sight::{self, Class, Op};
use crate::collab_board::tests::put;
use crate::tests_board_players::{PATH, access, hear, join, seeded, send};
use crate::tests_campaign::{Mesa, mesa};
use crate::tests_table_doors::{CANARIES, set};
use crate::tests_table_play::events;

/// `n` wall segments in the shape the editor writes (`verso.scene.walls`):
/// every tenth a door, every fortieth a secret one.
fn walls_of(n: usize) -> Value {
    let mut segments = Vec::with_capacity(n);
    for i in 0..n {
        let x = (i % 80) as f64 * 25.0 + 12.5;
        let y = (i / 80) as f64 * 25.0 + 0.5;
        let mut s = json!({ "id": format!("w{i:05}"), "line": [x, y, x + 25.0, y] });
        if i % 10 == 0 {
            s["door"] = if i % 40 == 0 {
                json!({ "secret": true })
            } else {
                json!({ "open": true })
            };
        }
        segments.push(s);
    }
    json!({ "version": 1, "segments": segments })
}

fn frame_with(walls: Value) -> Value {
    json!({ "type": "frame", "x": 0, "y": 0, "width": 2000, "height": 1300, "index": "a0", "name": "Cripta",
        "customData": { "canvas": { "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 2000, "height": 1300,
            "verso": { "scene": { "version": 1, "grid": { "type": "square", "size": 50, "origin": [0, 0], "unit": "ft", "distance": 5, "snap": true }, "walls": walls } } } } })
}

#[test]
#[ignore = "a measurement for ADR 0121 item 7 (N-I10): cargo test -p verso-server measured_walls -- --ignored --nocapture"]
fn measured_walls_four_thousand_segments() {
    let frame = frame_with(walls_of(4000));
    let node_json = frame["customData"]["canvas"].to_string();
    println!("MEASURE node json bytes: {}", node_json.len());
    println!("MEASURE frame element bytes: {}", frame.to_string().len());
    let doc = yrs::Doc::new();
    let first = put(&doc, "s", 1, 1, &frame);
    // A door toggled: the same frame, another version.
    let mut toggled = frame.clone();
    toggled["customData"]["canvas"]["verso"]["scene"]["walls"]["segments"][10]["door"] = json!({});
    let toggle = put(&doc, "s", 2, 2, &toggled);
    println!("MEASURE first put update bytes: {}", first.len());
    println!(
        "MEASURE toggle update bytes: {} (base64 {})",
        toggle.len(),
        toggle.len().div_ceil(3) * 4
    );
    // A room: the scene and 300 other elements, the projection per shadow.
    let mut room = board_sight::Entries::new();
    let mut add = |id: &str, v: &Value| {
        let mut v = v.clone();
        v["id"] = json!(id);
        v["version"] = json!(1);
        v["versionNonce"] = json!(1);
        room.insert(format!("{id}\n1\n1"), v.to_string());
    };
    add("s", &toggled);
    for i in 0..300 {
        add(
            &format!("c{i}"),
            &json!({ "type": "embeddable", "x": 2100 + i * 10, "y": 0, "width": 200, "height": 100,
            "customData": { "canvas": { "id": format!("c{i}"), "type": "text", "text": "x", "x": 2100, "y": 0, "width": 200, "height": 100 } } }),
        );
    }
    let lock = |_: &str| None;
    let t = std::time::Instant::now();
    let runs = 20;
    let mut served = 0;
    for _ in 0..runs {
        let sight = board_sight::see(&room, &lock);
        served = sight.shown.values().map(String::len).sum::<usize>();
    }
    println!(
        "MEASURE projection per shadow: {:?} each (mean of {runs}); the room served {served} bytes",
        t.elapsed() / runs
    );
    let shown = board_sight::see(&room, &lock).shown;
    let scene = shown
        .iter()
        .find(|(k, _)| k.starts_with("s\n"))
        .map(|(_, v)| v.len());
    println!("MEASURE the scene as a player is served it: {scene:?} bytes");
}

/// The scene as the game master draws it into the room: a door the file
/// starts locked and a secret one (`CANARIES` name them), then `more`.
fn scene_frame(extra: usize, open: bool) -> Value {
    let mut segments = vec![
        json!({ "id": "zqplainwall", "line": [0, 0, 100, 0] }),
        json!({ "id": "zqlockedwall", "line": [100, 0, 200, 0], "door": { "locked": true } }),
        json!({ "id": "zqsecretdoor", "line": [200, 0, 300, 0], "door": { "secret": true, "open": open } }),
    ];
    for i in 0..extra {
        segments.push(json!({ "id": format!("zqwall{i:03}"), "line": [0, 50 + i, 100, 50 + i] }));
    }
    frame_with(json!({ "version": 1, "segments": segments }))
}

/// The board in the folder and the game master's room with the scene in it.
async fn master_draws(m: &mut Mesa) -> yrs::Doc {
    let board = json!({ "nodes": [scene_frame(0, false)["customData"]["canvas"].clone()], "edges": [], "verso": { "version": 1 } });
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": PATH, "base64": STANDARD.encode(board.to_string()) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
    let (_, copy, _) = join(&mut m.owner, &[]).await;
    let updates = [
        put(&copy.doc, "s", 1, 5, &scene_frame(0, false)),
        seeded(&copy.doc),
    ];
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    copy.doc
}

#[test]
fn fifty_wall_edits_and_fifty_door_toggles_send_a_players_shadow_nothing() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_draws(&mut m).await;
        let (joined, ana, _) = join(&mut m.ana, CANARIES).await;
        assert_eq!(joined["ok"]["kind"], "board", "{joined}");
        hear(&mut m.ana, 300, CANARIES).await;
        hear(&mut m.bia, 100, CANARIES).await;
        // Fifty edits of the walls: a segment added each time.
        for n in 0..50_i64 {
            let frame = scene_frame(usize::try_from(n).unwrap() + 1, n % 2 == 0);
            let (sent, _) = send(&mut m.owner, &put(&gm, "s", 10 + n, 20 + n, &frame), &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
        }
        // Fifty door toggles, by the command: the table's state, no room message.
        for n in 0..50 {
            let r = m
                .owner
                .call(
                    "table_doors_edit",
                    json!({ "board": PATH, "change": set("zqlockedwall", n % 2 == 0, n % 3 == 0) }),
                )
                .await;
            assert!(r.get("ok").is_some(), "{r}");
        }
        // Not one message to the player in the room, nor to the one who only reads.
        // (The server's own indexing of the folder says its progress to every window; not the board's.
        // That a door she sees is another now is said to her play, `table_doors_seen`: the board
        // alone, and no word of the door.)
        let quiet = |heard: Vec<Value>| -> Vec<Value> {
            heard
                .into_iter()
                .filter(|e| {
                    let bare = json!({ "table": "", "board": PATH });
                    e["event"] != "index-progress"
                        && !(e["event"] == "table-doors-seen" && e["payload"] == bare)
                })
                .collect()
        };
        let heard = quiet(hear(&mut m.ana, 600, CANARIES).await);
        assert!(heard.is_empty(), "the player's shadow was sent: {heard:?}");
        assert!(events(&heard, "collab-update").is_empty());
        let heard = quiet(hear(&mut m.bia, 300, CANARIES).await);
        assert!(heard.is_empty(), "{heard:?}");
        // And her copy still holds the scene as she was served it: no wall.
        let frame = ana.element("s").expect("the scene");
        assert!(frame["customData"]["canvas"]["verso"]["scene"]["walls"].is_null());
        assert!(!ana.has_text("zqsecretdoor") && !ana.has_text("zqlockedwall"));
    });
}

/// ADR 0121 Q19 (decided 2026-11-20): a scene's segments have no bound; 4,000
/// is a size that was measured, not a limit. A scene of 12,000 segments (above
/// the editor's 10,000 warning) is taken by the room from the game master and
/// reaches a player like a small one: the scene is there, its walls and doors
/// are not.
#[test]
fn a_scene_of_twelve_thousand_walls_is_taken_and_a_player_is_served_it_like_a_small_one() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let gm = master_draws(&mut m).await;
        // The game master draws 12,000 more segments into the scene.
        let big = scene_frame(12_000, true);
        let walls = &big["customData"]["canvas"]["verso"]["scene"]["walls"]["segments"];
        assert_eq!(walls.as_array().map(Vec::len), Some(12_003));
        let (sent, _) = send(&mut m.owner, &put(&gm, "s", 10, 20, &big), &[]).await;
        assert!(
            sent.get("ok").is_some(),
            "the room refused the scene: {sent}"
        );
        // A player joins: she is served the scene as one without walls, like the small one.
        let (joined, ana, _) = join(&mut m.ana, CANARIES).await;
        assert_eq!(joined["ok"]["kind"], "board", "{joined}");
        let frame = ana.element("s").expect("the scene");
        assert!(frame["customData"]["canvas"]["verso"]["scene"]["walls"].is_null());
        assert!(
            !ana.has_text("zqsecretdoor")
                && !ana.has_text("zqlockedwall")
                && !ana.has_text("zqwall11999")
        );
    });
}

#[test]
fn a_players_wall_put_or_door_toggle_in_the_room_is_refused() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        let ana_id = m.ana_id.clone();
        access(&m, &[(&ana_id, Level::Edit)]);
        let _ = master_draws(&mut m).await;
        let (_, ana, _) = join(&mut m.ana, CANARIES).await;
        // She draws a wall into the scene she was served, and toggles a door in it.
        for (what, frame) in [
            ("a wall", scene_frame(1, false)),
            ("a door", scene_frame(0, true)),
        ] {
            let (sent, _) = send(&mut m.ana, &put(&ana.doc, "s", 7, 7, &frame), CANARIES).await;
            assert!(sent.get("err").is_some(), "{what} was taken: {sent}");
        }
        // The game master's file is untouched.
        let read = m.owner.call("read_text", json!({ "path": PATH })).await;
        let text = read["ok"]["text"].as_str().unwrap();
        assert!(
            text.contains("zqsecretdoor") && !text.contains("zqwall000"),
            "{text}"
        );
    });
}

#[test]
fn a_players_wall_put_is_refused_by_the_room_check() {
    let frame = scene_frame(0, false);
    let room: board_sight::Entries = [{
        let mut v = frame.clone();
        v["id"] = json!("s");
        v["version"] = json!(1);
        v["versionNonce"] = json!(1);
        ("s\n1\n1".to_owned(), v.to_string())
    }]
    .into();
    let lock = |_: &str| None;
    let sees = |_: &str| true;
    let sight = board_sight::see(&room, &lock);
    let disk = std::collections::BTreeMap::<String, Class>::new();
    let bumped = |f: &Value| {
        let mut v = f.clone();
        v["id"] = json!("s");
        v["version"] = json!(2);
        v["versionNonce"] = json!(2);
        Op::Put("s\n2\n2".to_owned(), v.to_string())
    };
    for (what, f) in [
        ("a wall added", scene_frame(1, false)),
        ("a door opened", scene_frame(0, true)),
    ] {
        assert_eq!(
            board_sight::check(&[bumped(&f)], &room, &sight, &disk, &lock, &sees),
            Err("a scene is the game master's"),
            "{what}"
        );
    }
}

#[test]
#[ignore = "a measurement for ADR 0121 item 7 (T8): cargo test -p verso-server measured_door_toggle -- --ignored --nocapture"]
fn measured_door_toggle_at_four_thousand_segments() {
    crate::tests::block_on(async {
        let mut m = mesa().await;
        // The board of 4,000 segments, in the table's folder (the scene's node as the file holds it).
        let board = json!({ "nodes": [frame_with(walls_of(4000))["customData"]["canvas"].clone()], "edges": [], "verso": { "version": 1 } });
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": PATH, "base64": STANDARD.encode(board.to_string()) }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let (mut second, _) = crate::tests_campaign::Win::open(&m.r, &m.admin, &m.id).await;
        hear(&mut second, 300, &[]).await;
        let runs = 200;
        let change = |n: usize| json!({ "board": PATH, "change": set("w00010", n.is_multiple_of(2), false) });
        let request = json!({ "id": 99999, "cmd": "table_doors_edit", "args": change(0) });
        println!(
            "MEASURE door toggle request: {} bytes",
            request.to_string().len()
        );
        let first = m.owner.call("table_doors_edit", change(0)).await;
        println!(
            "MEASURE door toggle answer: {} bytes",
            first.to_string().len()
        );
        let t = std::time::Instant::now();
        for n in 1..=runs {
            let r = m.owner.call("table_doors_edit", change(n)).await;
            assert!(r.get("ok").is_some(), "{r}");
        }
        println!(
            "MEASURE door toggle round trip, asker to server and back: {:?} each (mean of {runs}, this build: debug unless --release)",
            t.elapsed() / runs as u32
        );
        let heard = hear(&mut second, 500, &[]).await;
        let told = events(&heard, "table-doors");
        println!(
            "MEASURE door toggle event to the game master's other window: {} bytes, {} events",
            told.first().map_or(0, |e| e.to_string().len()),
            told.len()
        );
        // For comparison: what the scene node weighs, which a toggle no longer sends.
        println!(
            "MEASURE the scene node a toggle no longer sends: {} bytes",
            frame_with(walls_of(4000))["customData"]["canvas"]
                .to_string()
                .len()
        );
    });
}
