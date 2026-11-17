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
fn colour(x: u32, _y: u32) -> [u8; 3] {
    if x >= 400 { [255, 0, 0] } else { [0, 160, 40] }
}

/// A tile of the 800 × 600 picture, as a device cuts it (each of its
/// pixels the picture's at the corner of its footprint), as lossless WebP.
fn cut(level: u32, tx: u32, ty: u32, paint: fn(u32, u32) -> [u8; 3]) -> Option<Vec<u8>> {
    let (w, h) = tile_size(800, 600, (level, tx, ty))?;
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
fn every() -> Vec<(u32, u32, u32)> {
    let mut out = Vec::new();
    for level in 0..3 {
        for y in 0..3 {
            for x in 0..4 {
                if tile_size(800, 600, (level, x, y)).is_some() {
                    out.push((level, x, y));
                }
            }
        }
    }
    out
}

/// A picture file of the folder.
async fn picture(m: &mut Mesa, path: &str, paint: fn(u32, u32) -> [u8; 3]) {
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

fn args(extra: Value) -> Value {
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

fn asked() -> Value {
    json!(
        every()
            .into_iter()
            .map(|(l, x, y)| json!({ "level": l, "x": x, "y": y }))
            .collect::<Vec<_>>()
    )
}

/// The served tiles' red pixels and green ones (opaque), and how many
/// tiles were served.
fn pixels(got: &Value) -> (usize, usize, usize) {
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
                json!({ "hash": hash, "width": 9000, "height": 600, "tiles": [], "last": false }),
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
