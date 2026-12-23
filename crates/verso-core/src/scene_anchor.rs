// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A scene's map card as the scene was made on it (ADR 0121 Q0, "Fail
//! closed on drift"; the map card followed by its scene, the maintainer's
//! A1 of 2026-11-19). Pure: JSON in, answers out.
//!
//! - [`anchor_holds`]: whether the scene's record (`verso.scene.anchor`:
//!   the group's size, the map card's box in it) still says where the map
//!   card lies. When it does not — the card dragged and its scene not yet
//!   following it (each beat of a drag reaches the room before the drop's
//!   one write), moved in Obsidian or by a merge — the scene's fog, walls
//!   and memories no longer lie on the picture's pixels they were made on,
//!   and a player is served no tile of its map (fails closed). The same
//!   test as the game master's window's `driftOf` (`scene.ts`), half a
//!   unit either way.
//! - [`shape_of`]: what a scene's memories (the players' explored squares
//!   and ghosts, kept on the server in the scene's own squares) were made
//!   on — the group's size and the map card's box in it, as they lie. A
//!   memory kept for another shape lies over other pixels of the map now:
//!   it is not served, and is forgotten when sight is next written.
//! - [`card_crop`], [`card_turned`]: how the map card is drawn — the part
//!   of its picture it shows (a crop hides the rest from the players, the
//!   maintainer's decision of 2026-12-06), and whether it is turned or
//!   flipped (no tile served under fog).

use serde_json::Value;

use crate::board_fog::place_of;

/// The scene record of a group's node or element.
fn scene_of(v: &Value) -> Option<&Value> {
    v.pointer("/customData/canvas")
        .unwrap_or(v)
        .get("verso")?
        .get("scene")
        .filter(|s| s.is_object())
}

fn nums<const N: usize>(v: Option<&Value>) -> Option<[f64; N]> {
    let a = v?.as_array()?;
    if a.len() != N {
        return None;
    }
    let mut out = [0.0; N];
    for (o, n) in out.iter_mut().zip(a) {
        *o = n.as_f64().filter(|x| x.is_finite())?;
    }
    Some(out)
}

fn near(a: f64, b: f64) -> bool {
    (a - b).abs() <= 0.5
}

/// Whether the scene `scene` (a group's node or element) still lies as its
/// anchor says, its map card at `map` (that card's node or element; `None`:
/// not on the board). A scene with no anchor has nothing to drift from; one
/// that names a map whose anchor holds no box, or whose card is gone, does
/// not hold; an anchor that does not read does not hold either.
#[must_use]
pub fn anchor_holds(scene: &Value, map: Option<&Value>) -> bool {
    let Some(s) = scene_of(scene) else {
        return true;
    };
    let Some(a) = s.get("anchor") else {
        return true;
    };
    let Some(g) = place_of(scene) else {
        return false;
    };
    let Some(size) = nums::<2>(a.get("size")) else {
        return false;
    };
    if !near(size[0], g[2]) || !near(size[1], g[3]) {
        return false;
    }
    if s.get("map")
        .and_then(Value::as_str)
        .is_none_or(str::is_empty)
    {
        return true;
    }
    let (Some(b), Some(m)) = (nums::<4>(a.get("box")), map.and_then(place_of)) else {
        return false;
    };
    near(b[0], m[0] - g[0]) && near(b[1], m[1] - g[1]) && near(b[2], m[2]) && near(b[3], m[3])
}

/// A scene's key a player is served, never one of the file's: `true` when
/// its grid no longer lies on its map ([`anchor_holds`]). The game master's
/// window works it out from the anchor and draws no grid (*Realinhar
/// grade*); a player is served no anchor, and went on seeing the grid
/// where the map had been (the maintainer's yes of 2026-12-23). It says
/// only that the two do not match, not how nor by how much.
pub const ADRIFT: &str = "adrift";

/// Whether [`ADRIFT`] is served of `scene`, its map card at `map`: a scene
/// with a grid that does not hold. What was served once holds no anchor and
/// says so still, so that a reading copy served again is the same text.
#[must_use]
pub fn adrift(scene: &Value, map: Option<&Value>) -> bool {
    scene_of(scene).is_some_and(|s| {
        s.get("grid").is_some_and(Value::is_object)
            && match s.get("anchor") {
                Some(_) => !anchor_holds(scene, map),
                None => s.get(ADRIFT) == Some(&Value::Bool(true)),
            }
    })
}

/// `scene`, the node of a scene cut for a player, told adrift.
pub fn serve_adrift(node: Option<&mut Value>) {
    if let Some(s) = node
        .and_then(|n| n.pointer_mut("/verso/scene"))
        .and_then(Value::as_object_mut)
    {
        s.insert(ADRIFT.to_owned(), Value::Bool(true));
    }
}

/// The ids of a board file's scenes that are [`adrift`].
#[must_use]
pub fn adrift_in_file(nodes: &[crate::canvas::Json]) -> std::collections::BTreeSet<String> {
    use crate::canvas::Json;
    let id = |n: &Json| n.get("id").and_then(Json::as_str).map(str::to_owned);
    // The place of a node, and of a scene the parts this asks: its walls
    // and fog stay where they are.
    let brief = |n: &Json| -> Value {
        let read = |j: &Json| -> Value {
            serde_json::from_str(&crate::canvas::write_value(j, 0)).unwrap_or(Value::Null)
        };
        let mut out = serde_json::Map::new();
        for k in ["x", "y", "width", "height"] {
            if let Some(v) = n.get(k) {
                out.insert(k.to_owned(), read(v));
            }
        }
        let mut scene = serde_json::Map::new();
        if let Some(s) = n.get("verso").and_then(|v| v.get("scene")) {
            for k in ["grid", "map", "anchor", ADRIFT] {
                if let Some(v) = s.get(k) {
                    scene.insert(k.to_owned(), read(v));
                }
            }
        }
        out.insert("verso".to_owned(), serde_json::json!({ "scene": scene }));
        Value::Object(out)
    };
    nodes
        .iter()
        .filter(|n| {
            n.get("verso")
                .and_then(|v| v.get("scene"))
                .is_some_and(|s| s.get("anchor").is_some() || s.get(ADRIFT).is_some())
        })
        .filter_map(|n| {
            let scene = brief(n);
            let named = scene.pointer("/verso/scene/map").and_then(Value::as_str);
            let map = named
                .and_then(|m| nodes.iter().find(|o| id(o).as_deref() == Some(m)))
                .map(brief);
            adrift(&scene, map.as_ref()).then(|| id(n)).flatten()
        })
        .collect()
}

/// Whether a map card (its node or its element) carries a crop
/// (`verso.crop` on its node, ADR 0057 point 10), readable or not: such a
/// card is withheld from every player, fog or none, and its map is served
/// her only as tiles of the crop's part (the maintainer's decision of
/// 2026-12-06, "a map card's crop hides"; `board_fog::Fogs::cropped`).
#[must_use]
pub fn has_crop(map: &Value) -> bool {
    map.pointer("/customData/canvas")
        .unwrap_or(map)
        .get("verso")
        .and_then(|v| v.get("crop"))
        .is_some_and(|c| !c.is_null())
}

/// A map card's crop as the board draws it ([`card_crop`]).
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Crop {
    /// No crop: the whole picture.
    Whole,
    /// Fractions of the picture's width and height, `[x, y, w, h]`.
    Part([f64; 4]),
    /// A crop that does not read — a field missing or not a finite number,
    /// a negative place, an empty size, a part past the picture — which
    /// the window draws as the whole picture: no tile is served of it
    /// (fails closed, never a guess).
    Unread,
}

impl Crop {
    /// The part, when it reads.
    #[must_use]
    pub fn part(self) -> Option<[f64; 4]> {
        match self {
            Self::Part(c) => Some(c),
            Self::Whole | Self::Unread => None,
        }
    }
}

/// A map card's crop, as the window's `cardCrop` reads it (`model.ts`).
#[must_use]
pub fn card_crop(map: &Value) -> Crop {
    if !has_crop(map) {
        return Crop::Whole;
    }
    let Some(c) = map
        .pointer("/customData/canvas")
        .unwrap_or(map)
        .pointer("/verso/crop")
    else {
        return Crop::Unread;
    };
    let n = |k: &str| c.get(k).and_then(Value::as_f64).filter(|x| x.is_finite());
    let (Some(x), Some(y), Some(w), Some(h)) = (n("x"), n("y"), n("w"), n("h")) else {
        return Crop::Unread;
    };
    if x < 0.0 || y < 0.0 || w <= 0.0 || h <= 0.0 || x + w > 1.0001 || y + h > 1.0001 {
        return Crop::Unread;
    }
    Crop::Part([x, y, w, h])
}

/// A crop as the tiles cut of it are named: the picture's hash and this
/// (`table_fog_tiles`), so a crop changed never serves the old crop's tiles.
#[must_use]
pub fn crop_key(c: [f64; 4]) -> String {
    format!("crop:{}:{}:{}:{}", c[0], c[1], c[2], c[3])
}

/// Whether a map card (its node or its element) is drawn turned (an
/// element's `angle`, a node's `verso.angle`) or flipped (an element's
/// `scale`). Its tiles are laid upright in the box (`fog_tiles::Placed`),
/// so they would lie over other pixels than the game master sees under his
/// fog: such a card serves a player no tile while something is covered
/// (fails closed, review 2026-12-06). A crop is not a turn: its part is
/// cut and served ([`card_crop`]).
#[must_use]
pub fn card_turned(map: &Value) -> bool {
    let node = map.pointer("/customData/canvas").unwrap_or(map);
    let verso = node.get("verso");
    // An element's own angle is the one drawn (its node's may be the one
    // it was read with); a node of the file has only its `verso.angle`.
    let angle = map
        .get("angle")
        .or_else(|| verso.and_then(|v| v.get("angle")));
    let turned = angle.is_some_and(|a| a.as_f64() != Some(0.0) && !a.is_null());
    let flipped = map.get("scale").is_some_and(|s| {
        !s.is_null()
            && s.as_array()
                .is_none_or(|a| a.iter().any(|n| n.as_f64() != Some(1.0)))
    });
    turned || flipped
}

/// A map card's turn in radians, as it is drawn (an element's `angle`, else
/// its node's `verso.angle`); 0 when it has none or none that reads.
#[must_use]
pub fn card_angle(map: &Value) -> f64 {
    let node = map.pointer("/customData/canvas").unwrap_or(map);
    map.get("angle")
        .filter(|a| !a.is_null())
        .or_else(|| node.get("verso").and_then(|v| v.get("angle")))
        .and_then(Value::as_f64)
        .filter(|a| a.is_finite())
        .unwrap_or(0.0)
}

/// What a scene's memories are made on: its group's size and, when it names
/// a map, the map card's box relative to the group's corner (to a tenth of
/// a unit) and its crop. Moving the group with its contents leaves it as it
/// was.
#[must_use]
pub fn shape_of(scene: &Value, map: Option<&Value>) -> String {
    let tenth = |n: f64| (n * 10.0).round() / 10.0;
    let Some(g) = place_of(scene) else {
        return String::new();
    };
    let mut out = format!("{}x{}", tenth(g[2]), tenth(g[3]));
    let names = scene_of(scene)
        .and_then(|s| s.get("map"))
        .and_then(Value::as_str)
        .is_some_and(|m| !m.is_empty());
    if names {
        match map.and_then(place_of) {
            Some(m) => out.push_str(&format!(
                "@{},{},{}x{}",
                tenth(m[0] - g[0]),
                tenth(m[1] - g[1]),
                tenth(m[2]),
                tenth(m[3])
            )),
            None => out.push_str("@-"),
        }
        // A crop changed lays other pixels of the picture under the same
        // squares: what was explored of the old part is not served of the
        // new one (2026-12-06).
        match map.map(card_crop) {
            Some(Crop::Part(c)) => out.push_str(&format!("#{}", crop_key(c))),
            Some(Crop::Unread) => out.push_str("#crop:?"),
            _ => {}
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn group(x: f64, y: f64, anchor: Value) -> Value {
        json!({ "id": "s", "type": "frame", "x": x, "y": y, "width": 1000.0, "height": 800.0,
            "customData": { "canvas": { "id": "s", "type": "group", "verso": { "scene": { "version": 1, "map": "m", "anchor": anchor } } } } })
    }
    fn card(x: f64, y: f64, w: f64, h: f64) -> Value {
        json!({ "id": "m", "type": "embeddable", "x": x, "y": y, "width": w, "height": h })
    }

    #[test]
    fn the_anchor_holds_while_the_card_lies_as_it_says() {
        let a = json!({ "size": [1000, 800], "box": [100, 100, 600, 400] });
        assert!(anchor_holds(
            &group(0.0, 0.0, a.clone()),
            Some(&card(100.0, 100.0, 600.0, 400.0))
        ));
        // The group moved with its card: no drift.
        assert!(anchor_holds(
            &group(50.0, 20.0, a.clone()),
            Some(&card(150.2, 120.0, 600.0, 400.0))
        ));
    }

    #[test]
    fn a_card_moved_resized_or_gone_does_not_hold() {
        let a = json!({ "size": [1000, 800], "box": [100, 100, 600, 400] });
        let g = group(0.0, 0.0, a);
        assert!(!anchor_holds(&g, Some(&card(130.0, 100.0, 600.0, 400.0))));
        assert!(!anchor_holds(&g, Some(&card(100.0, 100.0, 1200.0, 800.0))));
        assert!(!anchor_holds(&g, None));
        // The group resized.
        let mut big = g.clone();
        big["width"] = json!(1200.0);
        assert!(!anchor_holds(&big, Some(&card(100.0, 100.0, 600.0, 400.0))));
        // An anchor naming no box, or one that does not read.
        assert!(!anchor_holds(
            &group(0.0, 0.0, json!({ "size": [1000, 800] })),
            Some(&card(100.0, 100.0, 600.0, 400.0))
        ));
        assert!(!anchor_holds(
            &group(0.0, 0.0, json!({ "size": "big" })),
            Some(&card(100.0, 100.0, 600.0, 400.0))
        ));
    }

    #[test]
    fn a_card_turned_or_flipped_is_turned_and_a_crop_is_read() {
        let mut c = card(0.0, 0.0, 800.0, 600.0);
        assert!(!card_turned(&c));
        c["angle"] = json!(0);
        c["scale"] = json!([1, 1]);
        assert!(!card_turned(&c));
        c["angle"] = json!(1.25);
        assert!(card_turned(&c));
        c["angle"] = json!(0);
        c["scale"] = json!([-1, 1]);
        assert!(card_turned(&c));
        c["scale"] = json!([1, 1]);
        // A crop is no turn: it is read.
        c["customData"] = json!({ "canvas": { "id": "m", "verso": { "crop": { "x": 0.5, "y": 0, "w": 0.5, "h": 1 } } } });
        assert!(!card_turned(&c));
        assert!(has_crop(&c));
        assert_eq!(card_crop(&c), Crop::Part([0.5, 0.0, 0.5, 1.0]));
        // The element's own angle wins over its node's (straightened in the
        // room, the node still as it was read).
        c["customData"] = json!({ "canvas": { "id": "m", "verso": { "angle": 1.25 } } });
        assert!(!card_turned(&c));
        assert_eq!(card_crop(&c), Crop::Whole);
        // A node of the file: its `verso`'s angle and crop.
        assert!(card_turned(
            &json!({ "id": "m", "type": "file", "verso": { "angle": 2.5 } })
        ));
        let node = json!({ "id": "m", "type": "file", "verso": { "crop": { "x": 0, "y": 0, "w": 0.5, "h": 0.5 } } });
        assert_eq!(card_crop(&node), Crop::Part([0.0, 0.0, 0.5, 0.5]));
        assert!(!card_turned(&node));
        let plain = json!({ "id": "m", "type": "file", "verso": { "map": true, "crop": null } });
        assert!(!has_crop(&plain) && card_crop(&plain) == Crop::Whole);
    }

    #[test]
    fn a_crop_that_does_not_read_fails_closed_and_never_panics() {
        for bad in [
            json!({ "x": 0, "y": 0, "w": 0, "h": 1 }),
            json!({ "x": 0, "y": 0, "w": -0.5, "h": 1 }),
            json!({ "x": -0.1, "y": 0, "w": 0.5, "h": 1 }),
            json!({ "x": 0.6, "y": 0, "w": 0.5, "h": 1 }),
            json!({ "x": 0, "y": 0, "w": 2, "h": 2 }),
            json!({ "x": 0, "y": 0, "w": 0.5 }),
            json!({ "x": "0", "y": 0, "w": 0.5, "h": 1 }),
            json!({ "x": 0, "y": 0, "w": 1e308, "h": 1e308 }),
            json!([0, 0, 0.5, 1]),
            json!("left half"),
            json!(true),
        ] {
            let node = json!({ "id": "m", "type": "file", "verso": { "crop": bad.clone() } });
            assert!(has_crop(&node), "{bad}");
            assert_eq!(card_crop(&node), Crop::Unread, "{bad}");
        }
        assert_ne!(
            crop_key([0.0, 0.0, 0.5, 1.0]),
            crop_key([0.0, 0.0, 0.5, 0.9999])
        );
    }

    #[test]
    fn no_anchor_nothing_to_drift_from() {
        let g = json!({ "id": "s", "type": "frame", "x": 0, "y": 0, "width": 10, "height": 10,
            "customData": { "canvas": { "type": "group", "verso": { "scene": { "version": 1 } } } } });
        assert!(anchor_holds(&g, None));
        assert!(anchor_holds(&json!({ "type": "frame" }), None));
    }

    #[test]
    fn the_shape_follows_the_card_inside_the_group_not_the_group_on_the_board() {
        let a = json!({ "size": [1000, 800], "box": [100, 100, 600, 400] });
        let here = shape_of(
            &group(0.0, 0.0, a.clone()),
            Some(&card(100.0, 100.0, 600.0, 400.0)),
        );
        assert_eq!(here, "1000x800@100,100,600x400");
        assert_eq!(
            shape_of(
                &group(300.0, 40.0, a.clone()),
                Some(&card(400.0, 140.0, 600.0, 400.0))
            ),
            here
        );
        assert_ne!(
            shape_of(
                &group(0.0, 0.0, a.clone()),
                Some(&card(100.0, 100.0, 1200.0, 800.0))
            ),
            here
        );
        assert_ne!(shape_of(&group(0.0, 0.0, a.clone()), None), here);
        // Cropped, or the crop changed: another shape.
        let mut cropped = card(100.0, 100.0, 600.0, 400.0);
        cropped["customData"] = json!({ "canvas": { "id": "m", "verso": { "crop": { "x": 0, "y": 0, "w": 0.5, "h": 1 } } } });
        let one = shape_of(&group(0.0, 0.0, a.clone()), Some(&cropped));
        assert_ne!(one, here);
        cropped["customData"]["canvas"]["verso"]["crop"]["w"] = json!(0.4);
        assert_ne!(shape_of(&group(0.0, 0.0, a), Some(&cropped)), one);
    }

    /// The board of a scene whose map card lies at `x`, its anchor saying 0,
    /// as a file; its walls are never told a player.
    fn board(x: f64, grid: bool) -> Value {
        let mut scene = json!({ "version": 1, "map": "m", "walls": ["zqwall"],
            "anchor": { "size": [1000.0, 800.0], "box": [0.0, 0.0, 1000.0, 800.0], "hash": "zqhash" } });
        if grid {
            scene["grid"] = json!({ "type": "square", "size": 50 });
        }
        json!({ "nodes": [
            { "id": "s", "type": "group", "x": 100.0, "y": 0.0, "width": 1000.0, "height": 800.0,
              "verso": { "scene": scene } },
            { "id": "m", "type": "file", "file": "m.png", "x": 100.0 + x, "y": 0.0, "width": 1000.0, "height": 800.0 },
        ], "edges": [] })
    }

    #[test]
    fn a_player_is_told_that_the_grid_left_its_map_and_nothing_else() {
        use crate::board_sight::{entries_of_canvas, see, shape_canvas};
        let told = |b: &Value| -> [Value; 3] {
            let room = see(&entries_of_canvas(b), &|_| None);
            let el: Value = serde_json::from_str(&room.shown["s\n0\n0"]).unwrap();
            let file = shape_canvas(b, &|_| None);
            let read: Value =
                serde_json::from_str(&crate::canvas_secret::project(&b.to_string())).unwrap();
            [
                el["customData"]["canvas"]["verso"]["scene"].clone(),
                file["nodes"][0]["verso"]["scene"].clone(),
                read["nodes"][0]["verso"]["scene"].clone(),
            ]
        };
        for scene in told(&board(300.0, true)) {
            assert_eq!(scene[ADRIFT], json!(true), "{scene}");
            assert_eq!(scene.as_object().unwrap().len(), 3, "{scene}");
            assert!(!scene.to_string().contains("zq"), "{scene}");
        }
        for b in [board(0.0, true), board(300.0, false)] {
            for scene in told(&b) {
                assert!(scene.get(ADRIFT).is_none(), "{scene}");
            }
        }
        // One written in the file is not the server's word.
        let mut forged = board(0.0, true);
        forged["nodes"][0]["verso"]["scene"][ADRIFT] = json!(true);
        for scene in told(&forged) {
            assert!(scene.get(ADRIFT).is_none(), "{scene}");
        }
        // Its map card taken off the board.
        let mut gone = board(0.0, true);
        gone["nodes"].as_array_mut().unwrap().pop();
        for scene in told(&gone) {
            assert_eq!(scene[ADRIFT], json!(true), "{scene}");
        }
    }
}
