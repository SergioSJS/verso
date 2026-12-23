// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The map picture under fog, as tiles (ADR 0121 item 9, step T11b),
//! against a real server: the scene of `tests_board_fog.rs` (its right half
//! covered) with a picture behind its map node, every pixel of the right
//! half the canary's red. The game master's device uploads the tiles; a
//! player is served only tiles, and no red pixel of a covered square ever
//! reaches her — at every level of the pyramid, from the room's fog as it
//! is now (a cover not yet written to the file is honoured at once). The
//! upload is his alone and bounded; Watabou's two pictures serve the
//! players' picture.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};
use verso_core::fog_tiles::{TILE, rgba, tile_size, webp};

use crate::collab_board::tests::put;
use crate::tests_board_fog::{CANARIES, fog_item, staged};
use crate::tests_board_players::{PATH, join, send};
use crate::tests_campaign::Mesa;

/// The canary: the right half (x ≥ 400) is red, the left half green.
pub(crate) fn colour(x: u32, _y: u32) -> [u8; 3] {
    if x >= 400 { [255, 0, 0] } else { [0, 160, 40] }
}

/// A tile of the 800 × 600 picture, as a device cuts it (each of its
/// pixels the picture's at the corner of its footprint), as lossless WebP.
pub(crate) fn cut(level: u32, tx: u32, ty: u32, paint: fn(u32, u32) -> [u8; 3]) -> Option<Vec<u8>> {
    cut_of((800, 600), (level, tx, ty), paint)
}

/// [`cut`] for a picture of `size`.
pub(crate) fn cut_of(
    size: (u32, u32),
    (level, tx, ty): (u32, u32, u32),
    paint: fn(u32, u32) -> [u8; 3],
) -> Option<Vec<u8>> {
    let (w, h) = tile_size(size.0, size.1, (level, tx, ty))?;
    let mut data = Vec::new();
    for j in 0..h {
        for i in 0..w {
            let [r, g, b] = paint((tx * TILE + i) << level, (ty * TILE + j) << level);
            data.extend_from_slice(&[r, g, b, 255]);
        }
    }
    webp(w, h, &data).ok()
}

/// Every tile of the pyramid, `(level, x, y)`.
pub(crate) fn every() -> Vec<(u32, u32, u32)> {
    every_of((800, 600))
}

/// [`every`] for a picture of `size` (at most 1,024 pixels a side).
pub(crate) fn every_of(size: (u32, u32)) -> Vec<(u32, u32, u32)> {
    let mut out = Vec::new();
    for level in 0..3 {
        for y in 0..4 {
            for x in 0..4 {
                if tile_size(size.0, size.1, (level, x, y)).is_some() {
                    out.push((level, x, y));
                }
            }
        }
    }
    out
}

/// A picture file of the folder.
pub(crate) async fn picture(m: &mut Mesa, path: &str, paint: fn(u32, u32) -> [u8; 3]) {
    let png = cut(0, 0, 0, paint).unwrap_or_default();
    let made = m
        .owner
        .call(
            "create_file",
            json!({ "path": path, "base64": STANDARD.encode(png) }),
        )
        .await;
    assert!(made.get("ok").is_some(), "{made}");
}

pub(crate) fn args(extra: Value) -> Value {
    let mut a = json!({ "table": null, "board": PATH, "scene": "s" });
    if let (Some(a), Some(e)) = (a.as_object_mut(), extra.as_object()) {
        a.extend(e.clone());
    }
    a
}

/// The game master's device uploads every tile, `paint` the picture.
async fn upload(m: &mut Mesa, paint: fn(u32, u32) -> [u8; 3]) -> Value {
    let state = m.owner.call("table_fog_tiles", args(json!({}))).await;
    let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
    assert!(!hash.is_empty(), "{state}");
    let tiles: Vec<Value> = every()
        .into_iter()
        .map(|(l, x, y)| {
            json!({ "level": l, "x": x, "y": y, "data": STANDARD.encode(cut(l, x, y, paint).unwrap_or_default()) })
        })
        .collect();
    let up = json!({ "hash": hash, "width": 800, "height": 600, "tiles": tiles, "last": true });
    m.owner
        .call("table_fog_tiles_put", args(json!({ "upload": up })))
        .await
}

pub(crate) fn asked() -> Value {
    json!(
        every()
            .into_iter()
            .map(|(l, x, y)| json!({ "level": l, "x": x, "y": y }))
            .collect::<Vec<_>>()
    )
}

/// The served tiles' red pixels and green ones (opaque), and how many
/// tiles were served.
pub(crate) fn pixels(got: &Value) -> (usize, usize, usize) {
    let (mut red, mut green, mut served) = (0, 0, 0);
    for t in got["ok"].as_array().into_iter().flatten() {
        let Some(d) = t["data"].as_str() else {
            continue;
        };
        served += 1;
        let (_, _, px) = rgba(&STANDARD.decode(d).unwrap_or_default()).unwrap_or_default();
        for p in px.as_chunks::<4>().0 {
            if p[3] > 0 && p[0] > 200 && p[1] < 50 {
                red += 1;
            }
            if p[3] > 0 && p[1] > 100 && p[0] < 50 {
                green += 1;
            }
        }
    }
    (red, green, served)
}

#[test]
fn a_player_is_served_only_tiles_and_no_pixel_under_the_fog() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        picture(&mut m, "zqmapa.png", colour).await;
        // Before the tiles: missing for her, every tile none (fails closed).
        let (_, _ana, _) = join(&mut m.ana, CANARIES).await;
        let before = m.ana.call("table_fog_map", args(json!({}))).await;
        assert_eq!(before["ok"]["state"], "missing", "{before}");
        let none = m
            .ana
            .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
            .await;
        assert_eq!(pixels(&none).2, 0, "{none}");
        // The upload is the game master's alone.
        for cmd in ["table_fog_tiles", "table_fog_tiles_put"] {
            let got = m.ana.call(cmd, args(json!({ "upload": {} }))).await;
            assert!(got.get("err").is_some(), "{cmd}: {got}");
        }
        let state = m.owner.call("table_fog_tiles", args(json!({}))).await;
        assert_eq!(state["ok"]["picture"], "zqmapa.png", "{state}");
        assert_eq!(state["ok"]["needed"], true, "{state}");
        assert_eq!(state["ok"]["ready"], false, "{state}");
        let done = upload(&mut m, colour).await;
        assert_eq!(done["ok"]["ready"], true, "{done}");
        assert_eq!(done["ok"]["have"], every().len(), "{done}");
        // Ready: where it lies, never the picture's path.
        let map = m.ana.call("table_fog_map", args(json!({}))).await;
        assert_eq!(map["ok"]["state"], "ready", "{map}");
        assert_eq!(
            (map["ok"]["width"].as_u64(), map["ok"]["w"].as_f64()),
            (Some(800), Some(800.0))
        );
        assert!(!map.to_string().contains("zqmapa"), "{map}");
        // Ana (edits the board) and Bia (only sees it): no red pixel at any
        // level; the clear half served; a tile wholly covered not served.
        for (who, win) in [("ana", &mut m.ana), ("bia", &mut m.bia)] {
            let got = win
                .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
                .await;
            let (red, green, served) = pixels(&got);
            assert_eq!(red, 0, "{who}: a red pixel of a covered square served");
            assert!(green > 100_000, "{who}: the clear half served ({green})");
            let tiles = got["ok"].as_array().cloned().unwrap_or_default();
            let at = |l: u64, x: u64| {
                tiles
                    .iter()
                    .find(|t| t["level"] == l && t["x"] == x && t["y"] == 0)
                    .cloned()
                    .unwrap_or_default()
            };
            assert!(
                at(0, 2)["data"].is_null() && at(0, 3)["data"].is_null(),
                "{who}: covered tiles served"
            );
            assert!(
                at(0, 0)["data"].is_string() && at(2, 0)["data"].is_string(),
                "{who}"
            );
            assert!(served < every().len(), "{who}");
        }
        // The game master is served his map whole.
        let his = m.owner.call("table_fog_map", args(json!({}))).await;
        assert_eq!(his["ok"]["state"], "whole", "{his}");
        // He reveals the right half in the room: served at once, from the
        // room's fog (the file is written later).
        let reveal = put(
            &gm,
            "zqfog3",
            1,
            9,
            &fog_item(3, json!(["rect", "reveal", 400, 0, 400, 600])),
        );
        let (sent, _) = send(&mut m.owner, &reveal, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let open = m
            .ana
            .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
            .await;
        let (red, _, served) = pixels(&open);
        assert!(
            red > 100_000 && served == every().len(),
            "revealed: {red} red, {served} served"
        );
        // And covers it again: gone again at once.
        let cover = put(
            &gm,
            "zqfog4",
            1,
            9,
            &fog_item(4, json!(["rect", "cover", 400, 0, 400, 600])),
        );
        let (sent, _) = send(&mut m.owner, &cover, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let shut = m
            .ana
            .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
            .await;
        assert_eq!(pixels(&shut).0, 0, "covered again, a red pixel served");
    });
}

/// A board renamed, then its folder: the map cut for its players goes with
/// it. It was cut again from nothing, and the players saw the scene covered
/// until the game master's device was done (the play test of 2026-12-22).
#[test]
fn a_board_renamed_keeps_the_map_cut_for_its_players() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        picture(&mut m, "zqmapa.png", colour).await;
        let done = upload(&mut m, colour).await;
        assert_eq!(done["ok"]["ready"], true, "{done}");
        let made = m
            .owner
            .call("create_folder", json!({ "path": "Cenas" }))
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let mut at = PATH.to_owned();
        for (from, to, now) in [
            (PATH, "Cenas/Cripta.canvas", "Cenas/Cripta.canvas"),
            ("Cenas", "Lugares", "Lugares/Cripta.canvas"),
        ] {
            let moved = m
                .owner
                .call("rename_entry", json!({ "from": from, "to": to }))
                .await;
            assert!(moved.get("ok").is_some(), "{moved}");
            let asks = |board: &str| json!({ "table": null, "board": board, "scene": "s" });
            let map = m.ana.call("table_fog_map", asks(now)).await;
            assert_eq!(map["ok"]["state"], "ready", "{now}: {map}");
            let state = m.owner.call("table_fog_tiles", asks(now)).await;
            assert_eq!(state["ok"]["ready"], true, "{now}: {state}");
            let old = m.ana.call("table_fog_map", asks(&at)).await;
            assert!(old.get("ok").is_none(), "{at}: {old}");
            now.clone_into(&mut at);
        }
    });
}

/// A scene copied lies on the same picture: the map cut for the first is the
/// copy's too, at once, and never of a picture changed since. It was cut
/// again whole, the players' copy covered meanwhile (the play test of
/// 2026-12-22).
#[test]
fn a_scene_on_the_same_picture_takes_the_map_already_cut() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        picture(&mut m, "zqmapa.png", colour).await;
        let read = m.owner.call("read_text", json!({ "path": PATH })).await;
        let text = read["ok"]["text"].as_str().unwrap_or_default().to_owned();
        let copy = "Copia.canvas";
        let made = m
            .owner
            .call(
                "create_file",
                json!({ "path": copy, "base64": STANDARD.encode(text) }),
            )
            .await;
        assert!(made.get("ok").is_some(), "{made}");
        let of_copy = json!({ "table": null, "board": copy, "scene": "s" });
        let before = m.owner.call("table_fog_tiles", of_copy.clone()).await;
        assert_eq!(before["ok"]["ready"], false, "{before}");
        assert_eq!(before["ok"]["needed"], true, "{before}");
        let done = upload(&mut m, colour).await;
        assert_eq!(done["ok"]["ready"], true, "{done}");
        let after = m.owner.call("table_fog_tiles", of_copy.clone()).await;
        assert_eq!(after["ok"]["ready"], true, "{after}");
        assert_eq!(after["ok"]["have"], done["ok"]["have"], "{after}");
        // Another picture in its place: neither has its tiles.
        let gone = m
            .owner
            .call("delete_entry", json!({ "path": "zqmapa.png" }))
            .await;
        assert!(gone.get("ok").is_some(), "{gone}");
        picture(&mut m, "zqmapa.png", |_, _| [9, 9, 9]).await;
        let changed = m.owner.call("table_fog_tiles", of_copy).await;
        assert_eq!(changed["ok"]["ready"], false, "{changed}");
        assert_eq!(changed["ok"]["have"], 0, "{changed}");
    });
}

#[test]
fn the_upload_is_bounded_and_of_the_picture_as_it_is() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        picture(&mut m, "zqmapa.png", colour).await;
        let state = m.owner.call("table_fog_tiles", args(json!({}))).await;
        let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
        let tile = |l: u32, x: u32, y: u32, bytes: &[u8]| json!({ "level": l, "x": x, "y": y, "data": STANDARD.encode(bytes) });
        let good = cut(0, 0, 0, colour).unwrap_or_default();
        let cases = [
            (
                "another picture's hash",
                json!({ "hash": "0".repeat(64), "width": 800, "height": 600, "tiles": [tile(0, 0, 0, &good)], "last": false }),
            ),
            (
                "too large a picture",
                json!({ "hash": hash, "width": 16_385, "height": 600, "tiles": [], "last": false }),
            ),
            (
                "a picture of no size",
                json!({ "hash": hash, "width": 0, "height": 600, "tiles": [], "last": false }),
            ),
            (
                "a tile of another size",
                json!({ "hash": hash, "width": 800, "height": 600, "tiles": [tile(0, 3, 0, &good)], "last": false }),
            ),
            (
                "outside the pyramid",
                json!({ "hash": hash, "width": 800, "height": 600, "tiles": [tile(5, 0, 0, &good)], "last": false }),
            ),
            (
                "not a picture",
                json!({ "hash": hash, "width": 800, "height": 600, "tiles": [tile(0, 0, 0, b"zq not a tile")], "last": false }),
            ),
            (
                "too many at once",
                json!({ "hash": hash, "width": 800, "height": 600, "tiles": vec![tile(0, 0, 0, &good); 65], "last": false }),
            ),
        ];
        for (what, up) in cases {
            let got = m
                .owner
                .call("table_fog_tiles_put", args(json!({ "upload": up })))
                .await;
            assert!(got.get("err").is_some(), "{what}: {got}");
        }
        let after = m.owner.call("table_fog_tiles", args(json!({}))).await;
        assert_eq!(after["ok"]["have"], 0, "{after}");
    });
}

/// A fogged map up to 16,384 pixels a side is taken (raised from 8,192 on
/// 2026-12-06): its pyramid's tiles, the top one of its seventh level
/// included, are kept; past it, refused with the side named, as a window
/// reads it (`fogTiles.ts` `serverSideMost`).
#[test]
fn a_map_up_to_sixteen_thousand_pixels_a_side_is_taken() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        picture(&mut m, "zqmapa.png", colour).await;
        let state = m.owner.call("table_fog_tiles", args(json!({}))).await;
        let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
        let put = |w: u32, h: u32, tiles: Vec<Value>| json!({ "upload": { "hash": hash, "width": w, "height": h, "tiles": tiles, "last": false } });
        let tile = |size: (u32, u32), at: (u32, u32, u32)| {
            let data = cut_of(size, at, colour).unwrap_or_default();
            json!({ "level": at.0, "x": at.1, "y": at.2, "data": STANDARD.encode(data) })
        };
        for (w, h) in [
            (8192, 8192),
            (8193, 600),
            (12_288, 12_288),
            (16_384, 16_384),
            (16_384, 300),
        ] {
            let got = m
                .owner
                .call("table_fog_tiles_put", args(put(w, h, Vec::new())))
                .await;
            assert_eq!(
                got["ok"]["total"],
                json!(verso_core::maptiles::pyramid(w, h).1),
                "{w} × {h}: {got}"
            );
        }
        // 16,384 a side: seven levels, 5,461 tiles; the last level's one
        // tile and a corner tile of the first are taken, a level past the
        // pyramid is not.
        let side = (16_384, 16_384);
        assert_eq!(verso_core::maptiles::pyramid(side.0, side.1), (7, 5461));
        let got = m
            .owner
            .call(
                "table_fog_tiles_put",
                args(put(
                    side.0,
                    side.1,
                    vec![tile(side, (6, 0, 0)), tile(side, (0, 63, 63))],
                )),
            )
            .await;
        assert_eq!(got["ok"]["have"], 2, "{got}");
        let outside = json!({ "level": 7, "x": 0, "y": 0, "data": STANDARD.encode(cut_of((256, 256), (0, 0, 0), colour).unwrap_or_default()) });
        let got = m
            .owner
            .call(
                "table_fog_tiles_put",
                args(put(side.0, side.1, vec![outside])),
            )
            .await;
        assert!(got.get("err").is_some(), "{got}");
        // Past the side: refused, the side named as a window reads it.
        for (w, h) in [(16_385, 16_385), (16_385, 10), (10, 20_000)] {
            let got = m
                .owner
                .call("table_fog_tiles_put", args(put(w, h, Vec::new())))
                .await;
            let said = got["err"]["message"].as_str().unwrap_or_default();
            assert!(
                said.contains("a fogged map is at most 16384 pixels on its longest side"),
                "{w} × {h}: {got}"
            );
        }
    });
}

#[test]
fn watabous_players_picture_is_served_in_place_of_the_game_masters() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        picture(&mut m, "zqmapa.png", colour).await;
        // The players' picture: all green (no secret rooms).
        picture(&mut m, "jogadores.png", |_, _| [0, 160, 40]).await;
        // The scene names it, and every fog item is dropped by a reveal of
        // all: no fog, but the map node is still withheld.
        let mut scene = json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 800, "height": 600,
            "verso": { "scene": { "version": 1, "map": "m", "players": "jogadores.png", "grid": { "type": "square", "size": 50 } } } });
        let el = json!({ "type": "frame", "name": "Cripta", "x": 0, "y": 0, "width": 800, "height": 600, "index": "a0",
            "link": "https://verso.invalid/board-node", "customData": { "canvas": scene.take() } });
        let mut updates = vec![put(&gm, "s", 2, 9, &el)];
        updates.push(put(
            &gm,
            "zqfog9",
            1,
            9,
            &fog_item(9, json!(["all", "reveal"])),
        ));
        let both = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
        let (sent, _) = send(&mut m.owner, &both, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (_, ana, _) = join(&mut m.ana, &["zqmapa", "jogadores.png"]).await;
        assert!(
            ana.element("m").is_none(),
            "the game master's picture served"
        );
        let state = m.owner.call("table_fog_tiles", args(json!({}))).await;
        assert_eq!(state["ok"]["picture"], "jogadores.png", "{state}");
        assert_eq!(state["ok"]["needed"], true, "{state}");
        let done = upload(&mut m, |_, _| [0, 160, 40]).await;
        assert_eq!(done["ok"]["ready"], true, "{done}");
        let got = m
            .ana
            .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
            .await;
        let (red, green, served) = pixels(&got);
        assert_eq!((red, served), (0, every().len()), "{got}");
        assert!(green > 400_000, "{green}");
        assert!(!got.to_string().contains("jogadores"));
    });
}

#[test]
fn a_co_game_master_is_refused_the_upload_and_its_state() {
    crate::tests::block_on(async {
        let (mut m, _gm) = staged().await;
        picture(&mut m, "zqmapa.png", colour).await;
        // The game master marks Ana a co-game-master of the table (item 22).
        let ana = m.ana_id.clone();
        let marked = m
            .owner
            .call(
                "table_rights_set",
                json!({ "root": "", "accounts": [ana], "right": "co_master", "on": true }),
            )
            .await;
        assert!(marked.get("ok").is_some(), "{marked}");
        let state = m.owner.call("table_fog_tiles", args(json!({}))).await;
        let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
        assert!(!hash.is_empty(), "{state}");
        // A whole, valid upload of the picture as it is: hers is refused…
        let tiles: Vec<Value> = every()
            .into_iter()
            .map(|(l, x, y)| {
                json!({ "level": l, "x": x, "y": y, "data": STANDARD.encode(cut(l, x, y, colour).unwrap_or_default()) })
            })
            .collect();
        let up = json!({ "hash": hash, "width": 800, "height": 600, "tiles": tiles, "last": true });
        let got = m
            .ana
            .call("table_fog_tiles_put", args(json!({ "upload": up })))
            .await;
        assert_eq!(got["err"]["kind"], "refused", "{got}");
        assert_eq!(
            got["err"]["message"], "only the game master prepares a map's tiles, from a computer",
            "{got}"
        );
        // …as is asking which picture to cut, and how far it is.
        let asked = m.ana.call("table_fog_tiles", args(json!({}))).await;
        assert_eq!(asked["err"]["kind"], "refused", "{asked}");
        // Nothing of hers was kept: the game master's state holds no tile.
        let after = m.owner.call("table_fog_tiles", args(json!({}))).await;
        assert_eq!(after["ok"]["have"], 0, "{after}");
        assert_eq!(after["ok"]["ready"], false, "{after}");
        // His own upload is still his.
        let done = upload(&mut m, colour).await;
        assert_eq!(done["ok"]["ready"], true, "{done}");
    });
}

/// Status 11 as decided 2026-11-18 (the maintainer: *"a névoa pintada
/// vencer a visão não faz sentido"*): in a scene with vision the tiles
/// follow sight through his painted fog. The right half painted, the scene
/// given vision, Ana's token (in the painted half) in a room of 160 units
/// (by day only a wall bounds her sight, the maintainer, 2026-11-21):
/// the red under the paint in her sight is served; a tile wholly painted
/// and unseen is not; the left half, never revealed in a scene with vision,
/// not either — until he reveals it, then served out of her sight.
#[test]
fn with_vision_the_tiles_follow_sight_through_the_painted_fog() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        picture(&mut m, "zqmapa.png", colour).await;
        let done = upload(&mut m, colour).await;
        assert_eq!(done["ok"]["ready"], true, "{done}");
        let mut s = crate::tests_board_fog::scene();
        s["verso"]["scene"]["vision"] = json!({});
        s["verso"]["scene"]["walls"] = json!({ "version": 1, "segments": [
            { "id": "b1", "line": [545, 245, 705, 245] }, { "id": "b2", "line": [705, 245, 705, 405] },
            { "id": "b3", "line": [705, 405, 545, 405] }, { "id": "b4", "line": [545, 405, 545, 245] } ] });
        let ana = json!({ "id": "t-ana", "type": "file", "file": "Livre.md", "x": 600, "y": 300, "width": 50, "height": 50,
            "verso": { "token": { "size": 1, "name": "Heroína", "vision": { "range": 80 } } } });
        let u = yrs::merge_updates_v1(
            [
                put(&gm, "s", 2, 6, &crate::tests_board_fog::element(&s, "a0")),
                put(
                    &gm,
                    "t-ana",
                    2,
                    6,
                    &crate::tests_board_fog::element(&ana, "a4"),
                ),
            ]
            .iter()
            .map(Vec::as_slice),
        )
        .unwrap();
        let (sent, _) = send(&mut m.owner, &u, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (_, _ana, _) = join(&mut m.ana, &[]).await;
        let tiles_of = |got: &Value| got["ok"].as_array().cloned().unwrap_or_default();
        let at = |tiles: &[Value], l: u64, x: u64, y: u64| {
            tiles
                .iter()
                .find(|t| t["level"] == l && t["x"] == x && t["y"] == y)
                .cloned()
                .unwrap_or_default()
        };
        let got = m
            .ana
            .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
            .await;
        let (red, green, _) = pixels(&got);
        let tiles = tiles_of(&got);
        assert!(red > 10_000, "in sight under the paint: served ({red})");
        assert!(red < 60_000, "only what she sees ({red})");
        assert_eq!(green, 0, "never revealed, out of sight");
        assert!(at(&tiles, 0, 2, 1)["data"].is_string(), "her sight's tile");
        assert!(
            at(&tiles, 0, 3, 0)["data"].is_null() && at(&tiles, 0, 0, 0)["data"].is_null(),
            "wholly covered and unseen: blank"
        );
        // He reveals the left half: served, out of her sight.
        let reveal = put(
            &gm,
            "zqfog3",
            1,
            9,
            &fog_item(3, json!(["rect", "reveal", 0, 0, 400, 600])),
        );
        let (sent, _) = send(&mut m.owner, &reveal, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let got = m
            .ana
            .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
            .await;
        let (red2, green, _) = pixels(&got);
        assert!(green > 100_000, "revealed: served ({green})");
        assert_eq!(red2, red, "the painted half as before");
        assert!(at(&tiles_of(&got), 0, 3, 0)["data"].is_null());
    });
}

/// A scene with vision he never painted (ADR 0121 Status 11, decided
/// 2026-11-18: shown = sight ∪ explored ∪ painted-revealed; never painted,
/// it starts covered out of sight) needs its map as tiles: the server says
/// so to the game master's window (`needed`, the one answer the window
/// asks for every scene with a picture), and once his device uploaded them
/// Ana is served the map her token sees — west of the shut door, green —
/// and no pixel east of it (red); Bia, who edits the token's note too and
/// so sees through it, the same.
/// Found 2026-11-18 on a real server: the window decided "needed" from the
/// fog it drew, never cut such a scene, and the players saw no map.
#[test]
fn a_vision_scene_never_painted_serves_her_map_by_her_sight() {
    crate::tests::block_on(async {
        let (mut m, _gm) = crate::tests_board_vision::staged(json!({})).await;
        // The picture: west of the wall (x < 400) green, east red.
        let size = (800, 400);
        picture(&mut m, "zqmapa.png", colour).await;
        let (_, _ana, _) = join(&mut m.ana, &[]).await;
        let state = m.owner.call("table_fog_tiles", args(json!({}))).await;
        assert_eq!(
            state["ok"]["needed"], true,
            "vision alone needs tiles: {state}"
        );
        assert_eq!(state["ok"]["ready"], false, "{state}");
        let before = m.ana.call("table_fog_map", args(json!({}))).await;
        assert_eq!(before["ok"]["state"], "missing", "{before}");
        let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
        let tiles: Vec<Value> = every_of(size)
            .into_iter()
            .map(|(l, x, y)| {
                json!({ "level": l, "x": x, "y": y, "data": STANDARD.encode(cut_of(size, (l, x, y), colour).unwrap_or_default()) })
            })
            .collect();
        let up = json!({ "hash": hash, "width": size.0, "height": size.1, "tiles": tiles, "last": true });
        let done = m
            .owner
            .call("table_fog_tiles_put", args(json!({ "upload": up })))
            .await;
        assert_eq!(done["ok"]["ready"], true, "{done}");
        let map = m.ana.call("table_fog_map", args(json!({}))).await;
        assert_eq!(map["ok"]["state"], "ready", "{map}");
        let asked = json!(
            every_of(size)
                .into_iter()
                .map(|(l, x, y)| json!({ "level": l, "x": x, "y": y }))
                .collect::<Vec<_>>()
        );
        let got = m
            .ana
            .call(
                "table_fog_tiles_get",
                args(json!({ "tiles": asked.clone() })),
            )
            .await;
        let (red, green, served) = pixels(&got);
        assert_eq!(red, 0, "a pixel past the shut door served");
        assert!(green > 50_000, "her sight's map served ({green})");
        assert!(served > 0, "{got}");
        let bia = m
            .bia
            .call("table_fog_tiles_get", args(json!({ "tiles": asked })))
            .await;
        assert_eq!(
            pixels(&bia),
            (red, green, served),
            "Bia sees through it too"
        );
    });
}

/// The scene's frame as the game master's window writes it, at `x` and
/// `width`, its anchor `anchor`.
fn framed(version: i64, x: i64, width: i64, anchor: Value) -> (&'static str, i64, Value) {
    let scene = json!({ "id": "s", "type": "group", "label": "Cripta", "x": x, "y": 0, "width": width, "height": 600,
        "verso": { "scene": { "version": 1, "map": "m", "grid": { "type": "square", "size": 50 }, "anchor": anchor } } });
    let el = json!({ "type": "frame", "name": "Cripta", "x": x, "y": 0, "width": width, "height": 600, "index": "a0",
        "link": "https://verso.invalid/board-node", "customData": { "canvas": scene } });
    ("s", version, el)
}

/// The map card at `x` (its node and element).
fn card_at(version: i64, x: i64) -> (&'static str, i64, Value) {
    let n = json!({ "id": "m", "type": "file", "file": "zqmapa.png", "x": x, "y": 0, "width": 800, "height": 600 });
    ("m", version, crate::tests_board_fog::element(&n, "a1"))
}

#[test]
fn a_map_card_dragged_ahead_of_its_scene_serves_no_tile_until_the_scene_follows() {
    // The maintainer's A1 of 2026-11-19: the game master drags the map
    // card; each beat of the drag reaches the room before the drop's one
    // write moves the scene's fog with it. The card 100 to the left: its
    // red half (picture x ≥ 400) would lie at board x ≥ 300, the fog still
    // from 400 — a red band served, but for the drift check (ADR 0121 Q0).
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        picture(&mut m, "zqmapa.png", colour).await;
        let (_, _ana, _) = join(&mut m.ana, CANARIES).await;
        let send_all = |items: Vec<(&'static str, i64, Value)>| {
            let ups: Vec<Vec<u8>> = items
                .iter()
                .map(|(id, v, e)| put(&gm, id, *v, 9, e))
                .collect();
            yrs::merge_updates_v1(ups.iter().map(Vec::as_slice)).unwrap()
        };
        // The scene anchored on its card as it lies.
        let anchored = send_all(vec![framed(
            2,
            0,
            800,
            json!({ "size": [800, 600], "box": [0, 0, 800, 600] }),
        )]);
        let (sent, _) = send(&mut m.owner, &anchored, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let done = upload(&mut m, colour).await;
        assert_eq!(done["ok"]["ready"], true, "{done}");
        let before = m
            .ana
            .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
            .await;
        let (red, green, _) = pixels(&before);
        assert_eq!(red, 0, "anchored: a red pixel served");
        assert!(green > 100_000, "anchored: the clear half served ({green})");
        // A beat of the drag: the card moved, the scene not yet.
        let beat = send_all(vec![card_at(2, -100)]);
        let (sent, _) = send(&mut m.owner, &beat, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        for win in [&mut m.ana, &mut m.bia] {
            let got = win
                .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
                .await;
            let (red, _, served) = pixels(&got);
            assert_eq!(
                (red, served),
                (0, 0),
                "mid-drag: {red} red pixels, {served} tiles served"
            );
        }
        // The drop: the frame grown to the card's corner, the anchor
        // rewritten; the fog, relative to the new corner, where it was on
        // the picture (sceneFollow.ts).
        let follow = send_all(vec![framed(
            3,
            -100,
            900,
            json!({ "size": [900, 600], "box": [0, 0, 800, 600] }),
        )]);
        let (sent, _) = send(&mut m.owner, &follow, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let after = m
            .ana
            .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
            .await;
        let (red, green, _) = pixels(&after);
        assert_eq!(red, 0, "followed: a red pixel served");
        assert!(
            green > 100_000,
            "followed: the clear half served again ({green})"
        );
    });
}

/// The map card `m` as the game master's window writes it after he crops
/// or turns it: its node's `verso.crop`, the element's `angle`, in a box
/// `width` wide.
fn bent_card(gm: &yrs::Doc, version: i64, crop: Option<Value>, angle: f64, width: i64) -> Vec<u8> {
    let mut n = json!({ "id": "m", "type": "file", "file": "zqmapa.png", "x": 0, "y": 0, "width": width, "height": 600 });
    if let Some(c) = crop {
        n["verso"] = json!({ "crop": c });
    }
    let mut e = crate::tests_board_fog::element(&n, "a1");
    e["angle"] = json!(angle);
    put(gm, "m", version, 9, &e)
}

/// The picture of the crop canary: green, then blue, then (x ≥ 400, the
/// part the crop leaves out) red.
fn three(x: u32, _y: u32) -> [u8; 3] {
    match x {
        0..200 => [0, 160, 40],
        200..400 => [0, 0, 255],
        _ => [255, 0, 0],
    }
}

/// The served tiles' red, green and blue pixels (opaque), and how many
/// tiles were served.
fn colours(got: &Value) -> (usize, usize, usize, usize) {
    let (red, green, served) = pixels(got);
    let mut blue = 0;
    for t in got["ok"].as_array().into_iter().flatten() {
        let Some(d) = t["data"].as_str() else {
            continue;
        };
        let (_, _, px) = rgba(&STANDARD.decode(d).unwrap_or_default()).unwrap_or_default();
        blue += px
            .as_chunks::<4>()
            .0
            .iter()
            .filter(|p| p[3] > 0 && p[2] > 200 && p[0] < 50 && p[1] < 50)
            .count();
    }
    (red, green, blue, served)
}

/// The canary of review 2026-12-06 (render-fog-light, BLOCKING), as the
/// maintainer decided it the same day (a map card's crop hides): a map card
/// cropped under fog is served as the crop's part — its tiles cut of that
/// part alone and laid in the card's box, the fog's squares landing on the
/// pixels the game master sees there — and the tiles cut before of the
/// whole picture are never served for it; turned, still nothing (its tiles
/// would lie upright under his fog); straightened, its crop again.
#[test]
fn a_cropped_map_card_serves_only_its_crop_under_fog_and_a_turned_one_nothing() {
    crate::tests::block_on(async {
        let (mut m, gm) = staged().await;
        picture(&mut m, "zqmapa.png", three).await;
        let (_, _ana, _) = join(&mut m.ana, CANARIES).await;
        // Uncropped, its whole picture cut: the right half under his fog.
        let done = upload(&mut m, three).await;
        assert_eq!(done["ok"]["ready"], true, "{done}");
        let upright = m
            .ana
            .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
            .await;
        let (red, green, blue, _) = colours(&upright);
        assert!(
            red == 0 && green > 50_000 && blue > 50_000,
            "upright: {red} {green} {blue}"
        );
        // Cropped to the picture's left half (green and blue), the card
        // 400 wide; his fog now covers the box's x 200 to 400 too (the
        // crop's blue quarter).
        let crop = json!({ "x": 0, "y": 0, "w": 0.5, "h": 1 });
        let cover = put(
            &gm,
            "zqfog5",
            1,
            9,
            &fog_item(5, json!(["rect", "cover", 200, 0, 200, 600])),
        );
        let both = yrs::merge_updates_v1([
            bent_card(&gm, 2, Some(crop.clone()), 0.0, 400).as_slice(),
            cover.as_slice(),
        ])
        .unwrap();
        let (sent, _) = send(&mut m.owner, &both, &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        // The whole picture's tiles are never served for the crop.
        for (who, win) in [("ana", &mut m.ana), ("bia", &mut m.bia)] {
            let got = win
                .call("table_fog_tiles_get", args(json!({ "tiles": asked() })))
                .await;
            assert_eq!(
                colours(&got).3,
                0,
                "{who}: the whole picture's tiles served"
            );
        }
        // His window cuts the crop's part (400 × 600) and names the crop.
        let state = m.owner.call("table_fog_tiles", args(json!({}))).await;
        assert_eq!(state["ok"]["needed"], true, "{state}");
        let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
        let crop_tiles: Vec<Value> = every_of((400, 600))
            .into_iter()
            .map(|(l, x, y)| json!({ "level": l, "x": x, "y": y, "data": STANDARD.encode(cut_of((400, 600), (l, x, y), three).unwrap_or_default()) }))
            .collect();
        let up = json!({ "hash": hash, "width": 400, "height": 600, "tiles": crop_tiles, "last": true, "crop": crop });
        let done = m
            .owner
            .call("table_fog_tiles_put", args(json!({ "upload": up })))
            .await;
        assert_eq!(done["ok"]["ready"], true, "{done}");
        let map = m.ana.call("table_fog_map", args(json!({}))).await;
        assert_eq!(
            [&map["ok"]["width"], &map["ok"]["x"], &map["ok"]["w"]].map(|v| v.as_f64()),
            [Some(400.0), Some(0.0), Some(400.0)],
            "{map}"
        );
        let all_of_it = json!(
            every_of((400, 600))
                .into_iter()
                .map(|(l, x, y)| json!({ "level": l, "x": x, "y": y }))
                .collect::<Vec<_>>()
        );
        let cases = [
            ("cropped", None, true),
            (
                "turned",
                Some(bent_card(
                    &gm,
                    3,
                    Some(crop.clone()),
                    std::f64::consts::PI,
                    400,
                )),
                false,
            ),
            (
                "straightened",
                Some(bent_card(&gm, 4, Some(crop), 0.0, 400)),
                true,
            ),
        ];
        for (what, update, served) in cases {
            if let Some(u) = update {
                let (sent, _) = send(&mut m.owner, &u, &[]).await;
                assert!(sent.get("ok").is_some(), "{what}: {sent}");
            }
            for (who, win) in [("ana", &mut m.ana), ("bia", &mut m.bia)] {
                let got = win
                    .call("table_fog_tiles_get", args(json!({ "tiles": all_of_it })))
                    .await;
                let (red, green, blue, n) = colours(&got);
                if served {
                    assert_eq!(red, 0, "{what}, {who}: a pixel the crop leaves out served");
                    assert_eq!(blue, 0, "{what}, {who}: a pixel under his fog served");
                    assert!(green > 30_000, "{what}, {who}: the revealed part ({green})");
                } else {
                    assert_eq!((red, green, blue, n), (0, 0, 0, 0), "{what}, {who}");
                }
            }
        }
    });
}
