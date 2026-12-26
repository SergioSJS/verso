// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The doors a player sees and turns (decided 2026-11-22): in the dark
//! Catacumba of `tests_board_two_players`, Bia (darkvision) sees the door
//! `d1` in the wall at x = 400 and is told where its icon goes, never a
//! wall; Ana, whose torch falls short of it, is told of none; she opens it and shuts it; locked by the game master, her turn is
//! refused with words; made secret, it is never told to her.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::collab_board::tests::put;
use crate::tests_board_players::{PATH, edited, hear, join, send};
use crate::tests_board_two_players::{board, staged_alone, staged_dark};
use crate::tests_board_vision::element;
use crate::tests_table_play::events;

async fn seen(c: &mut crate::tests_campaign::Win) -> Value {
    let r = c.call("table_doors_seen", json!({ "board": PATH })).await;
    assert!(r.get("ok").is_some(), "{r}");
    r["ok"]["doors"].clone()
}

#[test]
fn a_player_sees_a_door_she_has_in_sight_and_turns_it_unless_locked_or_secret() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged_dark().await;
        let doors = seen(&mut m.bia).await;
        assert_eq!(doors.as_array().map(Vec::len), Some(1), "{doors}");
        assert_eq!(doors[0]["wall"], "d1");
        assert_eq!(
            (doors[0]["x"].as_f64(), doors[0]["y"].as_f64()),
            (Some(400.0), Some(200.0))
        );
        assert_eq!(doors[0]["open"], false);
        // Ana, her torch's light short of it in the dark: told of none.
        assert_eq!(seen(&mut m.ana).await, json!([]), "past her light");
        let told = doors.to_string();
        assert!(
            !told.contains("zqwall") && !told.contains("line"),
            "no wall: {told}"
        );
        // She opens it, then shuts it; the game master's table keeps it.
        for open in [true, false] {
            let r = m
                .bia
                .call(
                    "table_door_turn",
                    json!({ "board": PATH, "scene": "s", "wall": "d1" }),
                )
                .await;
            assert!(r.get("ok").is_some(), "{r}");
            assert_eq!(r["ok"]["doors"][0]["open"], open, "{r}");
            let kept = m.owner.call("table_doors", json!({ "board": PATH })).await;
            assert_eq!(kept["ok"]["doors"][0]["open"], open, "{kept}");
        }
        // Locked by the game master: refused, with words, and still shut.
        let r = m
            .owner
            .call(
                "table_doors_edit",
                json!({ "board": PATH, "change": { "kind": "set", "scene": "s", "wall": "d1", "open": false, "locked": true } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        assert_eq!(seen(&mut m.bia).await[0]["locked"], true);
        let r = m
            .bia
            .call(
                "table_door_turn",
                json!({ "board": PATH, "scene": "s", "wall": "d1" }),
            )
            .await;
        assert!(
            r.to_string().contains(crate::table_doors_seen::LOCKED),
            "{r}"
        );
        // A wall is no door to turn.
        let r = m
            .bia
            .call(
                "table_door_turn",
                json!({ "board": PATH, "scene": "s", "wall": "zqwall1" }),
            )
            .await;
        assert!(r.get("err").is_some(), "{r}");
        // Made secret: never told, never turned.
        let mut sc = board().remove(0);
        sc["verso"]["scene"]["walls"]["segments"][2]["door"] = json!({ "secret": true });
        let u = put(&gm, "s", 2, 9, &element(&sc, "a0"));
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&gm, 1).as_slice()]).unwrap();
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        assert_eq!(seen(&mut m.bia).await, json!([]));
        let r = m
            .bia
            .call(
                "table_door_turn",
                json!({ "board": PATH, "scene": "s", "wall": "d1" }),
            )
            .await;
        assert!(r.get("err").is_some(), "{r}");
        // The game master sees it still, secret as it is.
        let all = m
            .owner
            .call("table_doors_seen", json!({ "board": PATH }))
            .await;
        assert_eq!(all["ok"]["doors"][0]["wall"], "d1", "{all}");
    });
}

/// The game master's change of a door reaches the icon of the player who
/// sees it, and nobody else (the review of 2026-12-22: the lock he took off
/// stayed red on her board, and she was told "trancada" of an open one).
#[test]
fn the_game_masters_lock_unlock_and_reset_are_told_to_who_sees_the_door_alone() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged_dark().await;
        assert_eq!(seen(&mut m.bia).await[0]["wall"], "d1");
        assert_eq!(seen(&mut m.ana).await, json!([]));
        let _ = (
            hear(&mut m.bia, 400, &[]).await,
            hear(&mut m.ana, 300, &[]).await,
        );
        let set = |open: bool, locked: bool| json!({ "kind": "set", "scene": "s", "wall": "d1", "open": open, "locked": locked });
        // (Locked, unlocked, and as the file has it: no square she sees
        // changes by any of the three.)
        for (change, locked) in [
            (set(false, true), true),
            (set(false, false), false),
            (json!({ "kind": "reset" }), false),
        ] {
            let r = m
                .owner
                .call(
                    "table_doors_edit",
                    json!({ "board": PATH, "change": change }),
                )
                .await;
            assert!(r.get("ok").is_some(), "{r}");
            let heard = hear(&mut m.bia, 500, &[]).await;
            let told = events(&heard, "table-doors-seen");
            assert_eq!(told.len(), 1, "{change}: {heard:?}");
            // That they changed, and nothing of which, nor how.
            assert_eq!(told[0]["payload"], json!({ "table": "", "board": PATH }));
            assert!(events(&heard, "table-doors").is_empty(), "{heard:?}");
            assert_eq!(seen(&mut m.bia).await[0]["locked"], locked);
            let ana = hear(&mut m.ana, 300, &[]).await;
            assert!(
                ana.iter().all(|e| !e["event"]
                    .as_str()
                    .unwrap_or_default()
                    .starts_with("table-doors")),
                "told of a door she does not see: {ana:?}"
            );
        }
        // A door nobody sees is told to nobody: a wall of no door.
        let r = m
            .owner
            .call(
                "table_doors_edit",
                json!({ "board": PATH, "change": { "kind": "set", "scene": "s", "wall": "zqnone", "open": true, "locked": false } }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let heard = hear(&mut m.bia, 400, &["zqnone"]).await;
        assert!(events(&heard, "table-doors-seen").is_empty(), "{heard:?}");
    });
}

/// A door put in a wall that stands, one made secret, one that is secret no
/// longer, one taken away (the play test of 2026-12-22: the door the game
/// master drew before her token stayed a bare wall on her board until it
/// moved): who faces it is told that the doors changed, nobody else is, and
/// an edit of the scene that changes no door she faces tells her nothing.
#[test]
fn a_door_put_revealed_or_taken_away_by_an_edit_is_told_to_who_faces_it_alone() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged_dark().await;
        assert_eq!(seen(&mut m.bia).await[0]["wall"], "d1");
        let words = &["zqwall", "\"segments\""];
        join(&mut m.bia, words).await;
        join(&mut m.ana, words).await;
        let _ = (
            hear(&mut m.bia, 400, &[]).await,
            hear(&mut m.ana, 300, &[]).await,
        );
        let mut sc = board().remove(0);
        let door = "/verso/scene/walls/segments/2/door";
        // (The other walls are far from her, or have no door before or after.)
        let steps = [
            ("taken away", Value::Null, 1),
            ("put", json!({}), 1),
            ("made secret", json!({ "secret": true }), 1),
            ("revealed", json!({}), 1),
            ("the same again", json!({}), 0),
            ("started locked", json!({ "locked": true }), 1),
        ];
        for (i, (what, to, times)) in steps.into_iter().enumerate() {
            let seg = sc
                .pointer_mut("/verso/scene/walls/segments/2")
                .and_then(Value::as_object_mut)
                .unwrap();
            if to.is_null() {
                seg.remove("door");
            } else {
                seg.insert("door".to_owned(), to.clone());
            }
            let n = i64::try_from(i).unwrap();
            let u = put(&gm, "s", 2 + n, 9, &element(&sc, "a0"));
            let u = yrs::merge_updates_v1([u.as_slice(), edited(&gm, 1 + n).as_slice()]).unwrap();
            let (sent, _) = send(&mut m.owner, &u, &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
            let heard = hear(&mut m.bia, 700, &["zqwall", "\"segments\""]).await;
            let told = events(&heard, "table-doors-seen");
            assert_eq!(told.len(), times, "{what}: {heard:?}");
            for t in &told {
                assert_eq!(t["payload"], json!({ "table": "", "board": PATH }));
            }
            let there = sc.pointer(door).is_some_and(|d| d.get("secret").is_none());
            assert_eq!(
                seen(&mut m.bia).await.as_array().map(Vec::len),
                Some(usize::from(there)),
                "{what}"
            );
            let ana = hear(&mut m.ana, 300, &["zqwall"]).await;
            assert!(
                events(&ana, "table-doors-seen").is_empty(),
                "{what}: {ana:?}"
            );
        }
    });
}

async fn turn(c: &mut crate::tests_campaign::Win, wall: &str) -> Value {
    c.call(
        "table_door_turn",
        json!({ "board": PATH, "scene": "s", "wall": wall }),
    )
    .await
}

/// A door on the other side of a wall is neither told her nor hers to open,
/// however small the map's cells (the play test of 2026-12-22: with cells of
/// 40 or less it lay three squares off, and "near" was all that was asked).
#[test]
fn a_door_past_a_wall_is_never_told_nor_turned_at_any_cell() {
    crate::tests::block_on(async {
        let (mut m, gm) = crate::tests_board_vision::staged(json!({})).await;
        for (i, cell) in [16, 24, 30, 35, 40, 48, 64].into_iter().enumerate() {
            // The wall whole; on its other side one that meets it, with a
            // door in its first cell; a door of her own side for measure.
            let mut sc = crate::tests_board_vision::nodes(&json!({})).remove(0);
            sc["verso"]["scene"]["grid"]["size"] = json!(cell);
            sc["verso"]["scene"]["walls"]["segments"] = json!([
                { "id": "zqwall1", "line": [400, 0, 400, 400] },
                { "id": "zqfar", "line": [400, 200, 400 + cell, 200], "door": {} },
                { "id": "zqwall2", "line": [400 + cell, 200, 800, 200] },
                { "id": "hers", "line": [300, 100, 300 + cell, 100], "door": {} },
            ]);
            let u = put(&gm, "s", 2 + i as i64, 9, &element(&sc, "a0"));
            let (sent, _) = send(&mut m.owner, &u, &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
            for win in [&mut m.ana, &mut m.bia] {
                let doors = seen(win).await;
                assert_eq!(doors.as_array().map(Vec::len), Some(1), "{cell}: {doors}");
                assert_eq!(doors[0]["wall"], "hers", "cells of {cell}");
                let r = turn(win, "zqfar").await;
                assert!(r.get("err").is_some(), "cells of {cell}: {r}");
                assert!(!r.to_string().contains("zqfar"), "{r}");
                hear(win, 50, &["zqfar"]).await;
            }
            let kept = m.owner.call("table_doors", json!({ "board": PATH })).await;
            assert!(!kept.to_string().contains("zqfar"), "opened: {kept}");
        }
    });
}

/// Players who open the board before the game master have its doors, its
/// pauses, its ambience and their way round a wall, as when he is there (the
/// play test of 2026-12-22: the file's scene, in a room only they are in, was
/// read with no place, and every door of it was none).
#[test]
fn players_alone_on_the_board_have_its_doors_and_the_rest_of_the_scene() {
    crate::tests::block_on(async {
        let mut m = staged_alone().await;
        // Nobody in the room yet, then Bia alone.
        assert_eq!(seen(&mut m.bia).await[0]["wall"], "d1");
        let words = &["zqwall", "\"segments\"", "zqlamp"];
        join(&mut m.bia, words).await;
        join(&mut m.ana, words).await;
        let doors = seen(&mut m.bia).await;
        assert_eq!(doors.as_array().map(Vec::len), Some(1), "{doors}");
        assert_eq!(
            (doors[0]["wall"].as_str(), doors[0]["x"].as_f64()),
            (Some("d1"), Some(400.0))
        );
        assert_eq!(seen(&mut m.ana).await, json!([]), "past her torch");
        assert!(turn(&mut m.ana, "d1").await.get("err").is_some());
        // It opens for her, and her token's way across the room is found.
        let r = turn(&mut m.bia, "d1").await;
        assert_eq!(r["ok"]["doors"][0]["open"], true, "{r}");
        let way = json!({ "board": PATH, "token": "t-bia", "x": 340, "y": 200 });
        let r = m.bia.call("table_sight_route", way).await;
        assert_eq!(r["ok"]["found"], true, "{r}");
        // The game master's token view, his window on no board of theirs.
        let r = m
            .owner
            .call(
                "table_sight_view",
                json!({ "board": PATH, "scene": "s", "token": "t-bia" }),
            )
            .await;
        assert!(r["ok"]["sight"].is_string(), "{r}");
        // The scene's sound and its pause: told them, and in force.
        for win in [&mut m.owner, &mut m.bia] {
            let r = win
                .call("table_join", json!({ "color": null, "styles": null }))
                .await;
            assert!(r.get("ok").is_some(), "{r}");
        }
        let here = json!({ "board": PATH, "scene": "s" });
        let r = m.bia.call("table_here", here).await;
        assert!(r.get("ok").is_some(), "{r}");
        hear(&mut m.bia, 200, words).await;
        let at = json!({ "at": { "board": PATH, "scene": "s" }, "path": "verso:sound/fogueira", "looping": true });
        let r = m.owner.call("table_play_scene", at).await;
        assert!(r.get("ok").is_some(), "{r}");
        let heard = hear(&mut m.bia, 400, words).await;
        assert!(
            !crate::tests_table_ambience::ambiences(&heard).is_empty(),
            "{heard:?}"
        );
        let r = m
            .owner
            .call(
                "table_pause_set",
                json!({ "board": PATH, "scene": "s", "paused": true }),
            )
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        let heard = hear(&mut m.bia, 500, words).await;
        assert_eq!(events(&heard, "table-pause").len(), 1, "{heard:?}");
        let r = m.bia.call("table_pauses", json!({ "board": PATH })).await;
        assert_eq!(r["ok"]["scenes"], json!(["s"]), "{r}");
        let way = json!({ "board": PATH, "token": "t-bia", "x": 200, "y": 280 });
        let r = m.bia.call("table_sight_route", way).await;
        assert_eq!(r["ok"]["paused"], true, "{r}");
    });
}

/// A scene with no mark of its own, inside a group the game master hid, is
/// none of theirs, and neither are its doors: not told, not turned, not
/// heard of when he changes one (the review of 2026-12-22).
#[test]
fn the_doors_of_a_scene_in_a_hidden_group_are_nobodys() {
    crate::tests::block_on(async {
        let scene = |door: Value| {
            json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 800, "height": 400,
                "verso": { "scene": { "version": 1, "drawn": true, "grid": { "type": "square", "size": 40 },
                    "walls": { "version": 1, "segments": [ { "id": "d1", "line": [400, 180, 400, 220], "door": door } ] } } } })
        };
        for hidden in [false, true] {
            let mut around = json!({ "id": "ato", "type": "group", "label": "Ato 2", "x": -100, "y": -100, "width": 1000, "height": 700 });
            if hidden {
                around["verso"] = json!({ "secret": true });
            }
            let text = json!({ "nodes": [around, scene(json!({}))], "edges": [], "verso": { "version": 1, "drawing": [] } }).to_string();
            let mut m = crate::tests_campaign::mesa().await;
            crate::tests_board_players::access(&m, &[]);
            let made = m
                .owner
                .call(
                    "create_file",
                    json!({ "path": PATH, "base64": STANDARD.encode(&text) }),
                )
                .await;
            assert!(made.get("ok").is_some(), "{made}");
            let gm = crate::tests_board_crop::seeded_room(&mut m, &text).await;
            let (_, bia, _) = join(&mut m.bia, &["\"segments\""]).await;
            assert_eq!(bia.element("s").is_none(), hidden);
            let hers = seen(&mut m.bia).await;
            assert_eq!(
                hers.as_array().map(Vec::len),
                Some(usize::from(!hidden)),
                "{hers}"
            );
            let turned = turn(&mut m.bia, "d1").await;
            assert_eq!(turned.get("ok").is_none(), hidden, "{turned}");
            hear(&mut m.bia, 400, &[]).await;
            let u = put(
                &gm,
                "s",
                2,
                9,
                &element(&scene(json!({ "locked": true })), "a1"),
            );
            let (sent, _) = send(&mut m.owner, &u, &[]).await;
            assert!(sent.get("ok").is_some(), "{sent}");
            let heard = hear(&mut m.bia, 500, &[]).await;
            let told = events(&heard, "table-doors-seen");
            assert_eq!(told.is_empty(), hidden, "{told:?}");
        }
    });
}

/// In the dark, her torch out, a player is told of the door her token
/// touches and may open it (the maintainer, 2026-12-23): not from a cell
/// away, and never of a secret one.
#[test]
fn in_the_dark_a_player_finds_the_door_her_token_touches() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged_dark().await;
        let (_, ana, _) = join(&mut m.ana, &[]).await;
        let at = async |m: &mut crate::tests_campaign::Mesa, x: i64, v: i64| {
            let mut e = ana.element("t-ana").expect("her token");
            e["customData"]["canvas"]["verso"]["token"]["torch"] = json!("out");
            e["x"] = json!(x);
            let u = put(&ana.doc, "t-ana", v, 40 + v, &e);
            let u = yrs::merge_updates_v1([u.as_slice(), edited(&ana.doc, v).as_slice()]).unwrap();
            let (r, _) = send(&mut m.ana, &u, &[]).await;
            assert!(r.get("ok").is_some(), "{r}");
            let heard = hear(&mut m.ana, 400, &[]).await;
            ana.take(&heard);
            seen(&mut m.ana).await
        };
        // Put out where she stands (a step says nothing of it), then on.
        let x = ana.element("t-ana").unwrap()["x"].as_i64().unwrap();
        at(&mut m, x, 6).await;
        assert_eq!(at(&mut m, 320, 7).await, json!([]), "a cell away");
        let doors = at(&mut m, 360, 8).await;
        assert_eq!(doors.as_array().map(Vec::len), Some(1), "{doors}");
        assert_eq!(doors[0]["wall"], "d1");
        let turn = json!({ "board": PATH, "scene": "s", "wall": "d1" });
        let r = m.ana.call("table_door_turn", turn).await;
        assert_eq!(r["ok"]["doors"][0]["open"], true, "{r}");
        // Secret, and shut again: her hand finds a wall.
        let shut =
            json!({ "kind": "set", "scene": "s", "wall": "d1", "open": false, "locked": false });
        let r = m
            .owner
            .call("table_doors_edit", json!({ "board": PATH, "change": shut }))
            .await;
        assert!(r.get("ok").is_some(), "{r}");
        assert_eq!(seen(&mut m.ana).await[0]["wall"], "d1");
        let mut sc = board().remove(0);
        sc["verso"]["scene"]["walls"]["segments"][2]["door"] = json!({ "secret": true });
        let u = put(&gm, "s", 2, 9, &element(&sc, "a0"));
        let u = yrs::merge_updates_v1([u.as_slice(), edited(&gm, 1).as_slice()]).unwrap();
        assert!(send(&mut m.owner, &u, &[]).await.0.get("ok").is_some());
        assert_eq!(seen(&mut m.ana).await, json!([]));
    });
}
