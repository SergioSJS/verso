// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A map card's crop hides (the maintainer's decision of 2026-12-06),
//! against a real server: the canaries. A scene's map card cropped to the
//! picture's left half, no fog: the card was drawn cropped in a player's
//! window while the whole picture file reached her device like any picture
//! card she reads. Now the card is withheld from her on every path that
//! projects the board, the board no longer releases its picture (the file
//! route, a read, a listing, her device's sync refuse it or name it
//! nowhere), and she is served the crop's part as the tiles the game
//! master's window cut of it — keyed by the picture and the crop, so an
//! older window's whole-picture tiles are refused and a crop changed never
//! serves the old crop's tiles. The same picture released another way (a
//! note, an uncropped card) stays hers whole: the rule is what this card
//! releases.

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::{Value, json};

use crate::access::Level;
use crate::collab_board::tests::put;
use crate::tests_board_fog_tiles::{cut_of, every_of};
use crate::tests_board_players::{
    PATH, access, canvas_of, edited, exchange, join, seeded, send, sv,
};
use crate::tests_board_video_open::{get, made};
use crate::tests_campaign::{Mesa, mesa};

/// The picture's name and its bytes: never in anything a player is sent.
pub(crate) const CANARIES: &[&str] = &["zqcorte", "zqfora"];
pub(crate) const PICTURE: &str = "Mapas/zqcorte.png";

/// The left half, as the card shows it.
pub(crate) fn left() -> Value {
    json!({ "x": 0, "y": 0, "w": 0.5, "h": 1 })
}

/// The board: the scene "s" (800 × 600), its map card "m" showing `crop`
/// of the 800 × 600 picture in a 400 × 600 box; `more` other nodes.
pub(crate) fn board(crop: Option<Value>, more: &[Value]) -> String {
    let mut map = json!({ "id": "m", "type": "file", "file": PICTURE, "x": 0, "y": 0, "width": 400, "height": 600 });
    if let Some(c) = crop {
        map["verso"] = json!({ "crop": c });
    }
    let mut nodes = vec![
        json!({ "id": "s", "type": "group", "label": "Cripta", "x": 0, "y": 0, "width": 800, "height": 600,
            "verso": { "scene": { "version": 1, "map": "m", "grid": { "type": "square", "size": 50 } } } }),
        map,
        json!({ "id": "lit", "type": "text", "text": "aberto", "x": 500, "y": 100, "width": 120, "height": 60 }),
    ];
    nodes.extend(more.iter().cloned());
    json!({ "nodes": nodes, "edges": [], "verso": { "version": 1, "drawing": [] } }).to_string()
}

/// The picture file's bytes (never decoded by the server): "zqfora" marks
/// them, as the part outside the crop.
fn picture() -> String {
    STANDARD.encode(b"\x89PNG\r\n\x1a\n zqfora pixels of the whole picture")
}

/// The table with the board and the picture; Ana edits the board, Bia only
/// sees it.
pub(crate) async fn staged(text: &str) -> Mesa {
    let mut m = mesa().await;
    for (path, b64) in [(PICTURE, picture()), (PATH, STANDARD.encode(text))] {
        made(
            &mut m,
            "create_file",
            json!({ "path": path, "base64": b64 }),
        )
        .await;
    }
    made(&mut m, "reindex", json!({})).await;
    let ana = m.ana_id.clone();
    access(&m, &[(&ana, Level::Edit)]);
    m
}

pub(crate) fn args(scene: &str, extra: Value) -> Value {
    let mut a = json!({ "table": null, "board": PATH, "scene": scene });
    if let (Some(a), Some(e)) = (a.as_object_mut(), extra.as_object()) {
        a.extend(e.clone());
    }
    a
}

/// The tiles of a `size` picture painted `paint`, as the game master's
/// window cuts them, with the crop it declares (none: an older window).
pub(crate) fn upload(
    hash: &str,
    size: (u32, u32),
    crop: Option<Value>,
    paint: fn(u32, u32) -> [u8; 3],
) -> Value {
    let tiles: Vec<Value> = every_of(size)
        .into_iter()
        .map(|(l, x, y)| {
            json!({ "level": l, "x": x, "y": y, "data": STANDARD.encode(cut_of(size, (l, x, y), paint).unwrap_or_default()) })
        })
        .collect();
    let mut up =
        json!({ "hash": hash, "width": size.0, "height": size.1, "tiles": tiles, "last": true });
    if let Some(c) = crop {
        up["crop"] = c;
    }
    up
}

fn green(_: u32, _: u32) -> [u8; 3] {
    [0, 160, 40]
}

/// Every tile of a `size` pyramid, asked.
pub(crate) fn asked(size: (u32, u32)) -> Value {
    json!(
        every_of(size)
            .into_iter()
            .map(|(l, x, y)| json!({ "level": l, "x": x, "y": y }))
            .collect::<Vec<_>>()
    )
}

/// How many tiles were served.
pub(crate) fn served(got: &Value) -> usize {
    got["ok"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|t| t["data"].is_string())
        .count()
}

/// Ana's answers name the picture nowhere and its file route refuses it.
async fn hidden_from_ana(m: &mut Mesa, cookie: &str, what: &str) {
    for (cmd, a) in [
        ("read_text", json!({ "path": PATH })),
        ("read_file_text", json!({ "path": PATH })),
        ("list_files", json!({})),
        ("list_entries", json!({})),
        ("sync_state", json!({})),
    ] {
        let (got, _) = exchange(&mut m.ana, cmd, a, CANARIES).await;
        assert!(got.get("ok").is_some(), "{what}, {cmd}: {got}");
    }
    for cmd in ["read_file_text", "map_open", "sync_read"] {
        let got = m
            .ana
            .call(cmd, json!({ "path": PICTURE, "offset": 0 }))
            .await;
        assert!(
            got.get("err").is_some() && !got.to_string().contains("zqfora"),
            "{what}, {cmd}: {got}"
        );
    }
    let (ok, body) = get(m, cookie, PICTURE).await;
    assert!(!ok && !body.contains("zqfora"), "{what}, the file route");
}

/// The room writes the board's file as `doc` has it.
pub(crate) async fn written(m: &mut Mesa, doc: &yrs::Doc) {
    let (sent, _) = send(&mut m.owner, &edited(doc, 1), &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    let canvas = json!({ "path": PATH, "at": sv(doc), "json": canvas_of(doc).to_string() });
    made(m, "collab_canvas", canvas).await;
    made(m, "collab_save", json!({ "path": PATH })).await;
}

#[test]
fn a_cropped_map_card_without_fog_serves_a_player_only_its_crop() {
    crate::tests::block_on(async {
        let text = board(Some(left()), &[]);
        let mut m = staged(&text).await;
        let doc = seeded_room(&mut m, &text).await;
        let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let gm = m.admin.cookie.clone();
        // The game master: the file itself, and his map whole.
        let (ok, body) = get(&m, &gm, PICTURE).await;
        assert!(ok && body.contains("zqfora"), "the game master's picture");
        let his = made(&mut m, "table_fog_map", args("s", json!({}))).await;
        assert_eq!(his["ok"]["state"], "whole", "{his}");
        // Ana: the card withheld from the board she is served (her room's
        // shadow, its reads, her sync), the picture refused by every route.
        hidden_from_ana(&mut m, &ana.cookie, "cropped").await;
        let (_, copy, _) = join(&mut m.ana, CANARIES).await;
        assert!(copy.element("m").is_none(), "the cropped card served");
        assert!(copy.element("lit").is_some(), "the board is hers");
        // Her map: tiles, none cut yet (fails closed).
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args("s", json!({})), CANARIES).await;
        assert_eq!(map["ok"]["state"], "missing", "{map}");
        // The game master's window is asked for the crop's tiles.
        let state = made(&mut m, "table_fog_tiles", args("s", json!({}))).await;
        assert_eq!(state["ok"]["needed"], true, "{state}");
        assert_eq!(state["ok"]["picture"], PICTURE, "{state}");
        assert_eq!(
            state["ok"]["crop"],
            json!({ "x": 0.0, "y": 0.0, "w": 0.5, "h": 1.0 }),
            "{state}"
        );
        let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
        assert!(hash.contains("crop"), "the tiles keyed by the crop: {hash}");
        // An older window cuts the whole picture and names no crop: refused.
        let old = m
            .owner
            .call(
                "table_fog_tiles_put",
                args(
                    "s",
                    json!({ "upload": upload(&hash, (800, 600), None, green) }),
                ),
            )
            .await;
        assert!(
            old.get("err").is_some(),
            "an older window's whole picture: {old}"
        );
        // Another crop than the card's: refused.
        let other = json!({ "x": 0.5, "y": 0, "w": 0.5, "h": 1 });
        let wrong = m
            .owner
            .call(
                "table_fog_tiles_put",
                args(
                    "s",
                    json!({ "upload": upload(&hash, (400, 600), Some(other), green) }),
                ),
            )
            .await;
        assert!(wrong.get("err").is_some(), "another crop: {wrong}");
        // His window cuts the crop's part (400 × 600) and says so.
        let done = made(
            &mut m,
            "table_fog_tiles_put",
            args(
                "s",
                json!({ "upload": upload(&hash, (400, 600), Some(left()), green) }),
            ),
        )
        .await;
        assert_eq!(done["ok"]["ready"], true, "{done}");
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args("s", json!({})), CANARIES).await;
        assert_eq!(map["ok"]["state"], "ready", "{map}");
        let place = [
            &map["ok"]["width"],
            &map["ok"]["height"],
            &map["ok"]["x"],
            &map["ok"]["y"],
            &map["ok"]["w"],
            &map["ok"]["h"],
        ];
        assert_eq!(
            place.map(|v| v.as_f64().unwrap_or(-1.0)),
            [400.0, 600.0, 0.0, 0.0, 400.0, 600.0],
            "the crop's part laid in the card's box: {map}"
        );
        for win in [&mut m.ana, &mut m.bia] {
            let (got, _) = exchange(
                win,
                "table_fog_tiles_get",
                args("s", json!({ "tiles": asked((400, 600)) })),
                CANARIES,
            )
            .await;
            assert_eq!(served(&got), every_of((400, 600)).len(), "{got}");
        }
        // The crop taken off in the room: the card is a picture card she
        // reads again (its file released by the board once the room writes
        // it, as any card's).
        let (sent, _) = send(&mut m.owner, &card(&doc, 2, None), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args("s", json!({})), &[]).await;
        assert_eq!(map["ok"]["state"], "whole", "{map}");
        written(&mut m, &doc).await;
        let (_, copy, _) = join(&mut m.ana, &[]).await;
        assert!(
            copy.element("m")
                .is_some_and(|e| e["customData"]["canvas"]["file"] == PICTURE),
            "uncropped: the picture's card is hers again"
        );
    });
}

#[test]
fn the_same_picture_released_another_way_stays_hers_whole() {
    crate::tests::block_on(async {
        // An uncropped card of the picture beside the scene: the game
        // master shows it whole, so it is hers. A cropped card of it that is
        // no scene's map is withheld with the map (a copy of the scene).
        let whole = json!({ "id": "u", "type": "file", "file": PICTURE, "x": 1000, "y": 0, "width": 800, "height": 600 });
        let copy = json!({ "id": "c", "type": "file", "file": PICTURE, "x": 2000, "y": 0, "width": 400, "height": 600, "verso": { "crop": left() } });
        let text = board(Some(left()), &[whole, copy]);
        let mut m = staged(&text).await;
        seeded_room(&mut m, &text).await;
        let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        let (ok, body) = get(&m, &ana.cookie, PICTURE).await;
        assert!(
            ok && body.contains("zqfora"),
            "released by the uncropped card"
        );
        let (_, shadow, _) = join(&mut m.ana, &[]).await;
        assert!(shadow.element("u").is_some(), "the uncropped card is hers");
        assert!(
            shadow.element("m").is_none() && shadow.element("c").is_none(),
            "a cropped card of the map's picture served"
        );
        // Only the cropped map: and a note released to her that embeds the
        // picture releases it whole too (its own right, not this card's).
        let mut m = staged(&board(Some(left()), &[])).await;
        let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        hidden_from_ana(&mut m, &ana.cookie, "only the cropped map").await;
        let read = made(&mut m, "read_note", json!({ "path": "Livre.md" })).await;
        let revision = read["ok"]["revision"]
            .as_str()
            .unwrap_or_default()
            .to_owned();
        made(
            &mut m,
            "write_note",
            json!({ "path": "Livre.md", "text": format!("A cripta: ![[{PICTURE}]]\n"), "revision": revision }),
        )
        .await;
        let (ok, _) = get(&m, &ana.cookie, PICTURE).await;
        assert!(ok, "released by a note she reads");
    });
}

/// The map card `m` as the game master's window writes it in the room.
fn card(doc: &yrs::Doc, version: i64, crop: Option<Value>) -> Vec<u8> {
    let mut n = json!({ "id": "m", "type": "file", "file": PICTURE, "x": 0, "y": 0, "width": 400, "height": 600 });
    if let Some(c) = crop {
        n["verso"] = json!({ "crop": c });
    }
    let e = json!({ "type": "embeddable", "x": 0, "y": 0, "width": 400, "height": 600, "index": "a1",
        "frameId": "s", "link": "https://verso.invalid/board-node", "customData": { "canvas": n } });
    put(doc, "m", version, 9, &e)
}

/// The game master's window draws the board's nodes into its room.
pub(crate) async fn seeded_room(m: &mut Mesa, text: &str) -> yrs::Doc {
    let (_, copy, _) = join(&mut m.owner, &[]).await;
    let canvas: Value = serde_json::from_str(text).unwrap();
    let mut updates: Vec<Vec<u8>> = canvas["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .enumerate()
        .map(|(i, n)| {
            let id = n["id"].as_str().unwrap();
            put(
                &copy.doc,
                id,
                1,
                5,
                &crate::tests_board_fog::element(n, &format!("a{i}")),
            )
        })
        .collect();
    updates.push(seeded(&copy.doc));
    let seed = yrs::merge_updates_v1(updates.iter().map(Vec::as_slice)).unwrap();
    let (sent, _) = send(&mut m.owner, &seed, &[]).await;
    assert!(sent.get("ok").is_some(), "{sent}");
    copy.doc
}

#[test]
fn a_crop_changed_while_she_plays_never_serves_the_old_crops_tiles() {
    crate::tests::block_on(async {
        let text = board(Some(left()), &[]);
        let mut m = staged(&text).await;
        let doc = seeded_room(&mut m, &text).await;
        let state = made(&mut m, "table_fog_tiles", args("s", json!({}))).await;
        let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
        made(
            &mut m,
            "table_fog_tiles_put",
            args(
                "s",
                json!({ "upload": upload(&hash, (400, 600), Some(left()), green) }),
            ),
        )
        .await;
        let (_, _ana, _) = join(&mut m.ana, CANARIES).await;
        let (got, _) = exchange(
            &mut m.ana,
            "table_fog_tiles_get",
            args("s", json!({ "tiles": asked((400, 600)) })),
            CANARIES,
        )
        .await;
        assert_eq!(served(&got), every_of((400, 600)).len(), "{got}");
        // He crops it to its top half in the room (not yet in the file).
        let top = json!({ "x": 0, "y": 0, "w": 0.5, "h": 0.5 });
        let (sent, _) = send(&mut m.owner, &card(&doc, 2, Some(top.clone())), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args("s", json!({})), CANARIES).await;
        assert_eq!(map["ok"]["state"], "missing", "the old crop's tiles: {map}");
        let (got, _) = exchange(
            &mut m.ana,
            "table_fog_tiles_get",
            args("s", json!({ "tiles": asked((400, 600)) })),
            CANARIES,
        )
        .await;
        assert_eq!(served(&got), 0, "the old crop's tiles served: {got}");
        let now = made(&mut m, "table_fog_tiles", args("s", json!({}))).await;
        assert_eq!(now["ok"]["ready"], false, "{now}");
        assert_ne!(now["ok"]["hash"], state["ok"]["hash"], "{now}");
        assert_eq!(now["ok"]["crop"]["h"], 0.5, "{now}");
        // Taken off in the room: no tile is needed, the card hers again.
        let (sent, _) = send(&mut m.owner, &card(&doc, 3, None), &[]).await;
        assert!(sent.get("ok").is_some(), "{sent}");
        let (map, _) = exchange(&mut m.ana, "table_fog_map", args("s", json!({})), &[]).await;
        assert_eq!(map["ok"]["state"], "whole", "{map}");
    });
}

#[test]
fn a_crop_that_does_not_read_serves_nothing_and_never_panics() {
    crate::tests::block_on(async {
        for bad in [
            json!({ "x": 0, "y": 0, "w": 0, "h": 1 }),
            json!({ "x": -0.5, "y": 0, "w": 0.5, "h": 1 }),
            json!({ "x": 0.75, "y": 0, "w": 0.5, "h": 1 }),
            json!({ "x": 0, "y": 0, "w": 3, "h": 3 }),
            json!({ "x": 0, "y": 0, "w": "half", "h": 1 }),
            json!("left"),
        ] {
            let mut m = staged(&board(Some(bad.clone()), &[])).await;
            let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
            hidden_from_ana(&mut m, &ana.cookie, &bad.to_string()).await;
            let (map, _) =
                exchange(&mut m.ana, "table_fog_map", args("s", json!({})), CANARIES).await;
            assert_eq!(map["ok"]["state"], "missing", "{bad}: {map}");
            let state = m.owner.call("table_fog_tiles", args("s", json!({}))).await;
            assert!(state.get("err").is_some(), "{bad}: {state}");
            let up = upload("x", (400, 600), Some(bad.clone()), green);
            let put = m
                .owner
                .call("table_fog_tiles_put", args("s", json!({ "upload": up })))
                .await;
            assert!(put.get("err").is_some(), "{bad}: {put}");
        }
    });
}

#[test]
fn two_cards_of_one_picture_cropped_apart_are_two_maps() {
    crate::tests::block_on(async {
        // A dungeon of two levels in one picture: two scenes, each map card
        // cropped to its own level.
        let right = json!({ "x": 0.5, "y": 0, "w": 0.5, "h": 0.5 });
        let more = [
            json!({ "id": "s2", "type": "group", "label": "Nível 2", "x": 1000, "y": 0, "width": 800, "height": 600,
                "verso": { "scene": { "version": 1, "map": "m2", "grid": { "type": "square", "size": 50 } } } }),
            json!({ "id": "m2", "type": "file", "file": PICTURE, "x": 1000, "y": 0, "width": 800, "height": 600, "verso": { "crop": right } }),
        ];
        let mut m = staged(&board(Some(left()), &more)).await;
        let ana = crate::tests::sign_in(&m.r, "ana@casa.lan", "a senha da ana").await;
        hidden_from_ana(&mut m, &ana.cookie, "two crops").await;
        for (scene, crop, size) in [("s", left(), (400, 600)), ("s2", right, (400, 300))] {
            let state = made(&mut m, "table_fog_tiles", args(scene, json!({}))).await;
            let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
            let done = made(
                &mut m,
                "table_fog_tiles_put",
                args(
                    scene,
                    json!({ "upload": upload(&hash, size, Some(crop), green) }),
                ),
            )
            .await;
            assert_eq!(done["ok"]["ready"], true, "{scene}: {done}");
        }
        let (a, _) = exchange(&mut m.ana, "table_fog_map", args("s", json!({})), CANARIES).await;
        let (b, _) = exchange(&mut m.ana, "table_fog_map", args("s2", json!({})), CANARIES).await;
        assert_eq!(
            (a["ok"]["width"].as_u64(), a["ok"]["height"].as_u64()),
            (Some(400), Some(600)),
            "{a}"
        );
        assert_eq!(
            (b["ok"]["width"].as_u64(), b["ok"]["height"].as_u64()),
            (Some(400), Some(300)),
            "{b}"
        );
        // The second's 400 × 300 part fitted in its 800 × 600 box.
        assert_eq!(
            (b["ok"]["w"].as_f64(), b["ok"]["h"].as_f64()),
            (Some(800.0), Some(600.0)),
            "{b}"
        );
        assert_ne!(
            a["ok"]["picture"], b["ok"]["picture"],
            "one name for two crops"
        );
    });
}

/// The server's cost of a cropped map (ADR 0121 item 9, "A map card's crop
/// hides"): the picture's hash read once (never its pixels decoded), the
/// crop's tiles kept and served. `cargo test --release -p verso-server
/// measured_crop -- --ignored --nocapture`.
#[test]
#[ignore = "a measurement for the crop of 2026-12-06"]
fn measured_crop() {
    use std::time::Instant;
    let rss = || {
        std::process::Command::new("ps")
            .args(["-o", "rss=", "-p", &std::process::id().to_string()])
            .output()
            .ok()
            .and_then(|o| {
                String::from_utf8_lossy(&o.stdout)
                    .trim()
                    .parse::<u64>()
                    .ok()
            })
            .unwrap_or(0)
            / 1024
    };
    crate::tests::block_on(async {
        for (side, mb) in [(8192_u32, 14_usize), (16384, 34)] {
            let big = "Mapas/zqgrande.png";
            let text = board(Some(left()), &[]).replace(PICTURE, big);
            let mut m = staged(&text).await;
            // The picture's bytes: the server reads them only to hash them.
            let bytes: Vec<u8> = (0..mb * 1024 * 1024)
                .map(|i| (i as u32).wrapping_mul(2_654_435_761).to_le_bytes()[3])
                .collect();
            made(
                &mut m,
                "create_file",
                json!({ "path": big, "base64": STANDARD.encode(&bytes) }),
            )
            .await;
            made(&mut m, "reindex", json!({})).await;
            let before = rss();
            let t = Instant::now();
            let state = made(&mut m, "table_fog_tiles", args("s", json!({}))).await;
            let first = t.elapsed();
            let t = Instant::now();
            made(&mut m, "table_fog_tiles", args("s", json!({}))).await;
            let again = t.elapsed();
            let hash = state["ok"]["hash"].as_str().unwrap_or_default().to_owned();
            // The crop's part: the left half.
            let size = (side / 2, side);
            let (levels, _) = verso_core::maptiles::pyramid(size.0, size.1);
            let mut kept: std::collections::HashMap<(u32, u32), String> = Default::default();
            let mut all = Vec::new();
            for level in 0..levels {
                for y in 0..(size.1 >> level).div_ceil(256) {
                    for x in 0..(size.0 >> level).div_ceil(256) {
                        let Some(wh) =
                            verso_core::fog_tiles::tile_size(size.0, size.1, (level, x, y))
                        else {
                            continue;
                        };
                        let data = kept
                            .entry(wh)
                            .or_insert_with(|| {
                                let px = vec![90_u8; (wh.0 * wh.1 * 4) as usize];
                                STANDARD.encode(
                                    verso_core::fog_tiles::webp(wh.0, wh.1, &px)
                                        .unwrap_or_default(),
                                )
                            })
                            .clone();
                        all.push(json!({ "level": level, "x": x, "y": y, "data": data }));
                    }
                }
            }
            let total = all.len();
            let t = Instant::now();
            let mut done = 0;
            for part in all.chunks(48) {
                done += part.len();
                let up = json!({ "hash": hash, "width": size.0, "height": size.1, "tiles": part, "last": done == total, "crop": left() });
                let got = m
                    .owner
                    .call("table_fog_tiles_put", args("s", json!({ "upload": up })))
                    .await;
                assert!(got.get("ok").is_some(), "{got}");
            }
            let put = t.elapsed();
            let asked: Vec<Value> = (0..32)
                .map(|i| json!({ "level": 0, "x": i % 8, "y": i / 8 }))
                .collect();
            let t = Instant::now();
            let got = m
                .ana
                .call("table_fog_tiles_get", args("s", json!({ "tiles": asked })))
                .await;
            let get = t.elapsed();
            assert_eq!(served(&got), 32, "{got}");
            println!(
                "MEASURE crop of a {side}² picture ({mb} MB): hash {first:?} (again {again:?}); {total} tiles of its {}×{} part put in {put:?}; 32 served in {get:?}; server process {before} → {} MB",
                size.0,
                size.1,
                rss()
            );
        }
    });
}
