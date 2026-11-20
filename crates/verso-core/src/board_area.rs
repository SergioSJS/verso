// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Area templates on a scene, *Área* / *Area* (ADR 0121 item 3, amended
//! 2026-11-20; the maintainer's answers of 2026-11-19 to the memo's ten
//! forks). Pure: an element in, an answer out; no IO, no clock.
//!
//! **An area** is a drawn element of the board (an entry of the room, an
//! element of the file's `verso.drawing`) carrying `customData.verso.area`:
//!
//! ```json
//! { "of": "<the scene's id>", "shape": "circle|square|cone|line",
//!   "at": [x, y], "size": 4, "width": 1, "dir": 45, "angle": 53.13,
//!   "from": "corner|centre|token|free", "color": "#e8590c", "who": "Ana" }
//! ```
//!
//! - `at`, the origin, relative to the scene's corner (as the fog items'
//!   places are); `size` in cells of the scene's grid (the radius, the
//!   cone's and the line's length, the square's side); `width` a line's,
//!   in cells; `dir` the direction in degrees in the grid's own axes;
//!   `angle` a cone's opening; `from` where the origin was taken.
//! - `who`: the name of the one who placed it, shown on hover over its
//!   origin (answer 7). A table player's put is refused unless it is her
//!   own name (the server's judge, `board_annotate`); her account id is the
//!   server's stamp (`canvas_keys::AUTHOR`, never served), which decides
//!   who changes it.
//! - It **only marks** (answer 3): no cells are counted, no token is hit.
//!   Walls never cut it (answer 4), and it is drawn over the fog and
//!   outside sight (answer 5): **served to everyone the scene is served
//!   to**, whatever the fog — never to one who is not served its scene
//!   (`board_sight`).
//!
//! **An allowlist** ([`KEYS`]): a key of `area` it does not hold is not
//! served (`canvas_keys`), and a player's put that brings one, or a value
//! out of its bounds ([`check`]), is refused.

use serde_json::Value;

/// The key under a drawn element's `customData.verso` that makes it an area.
pub const KEY: &str = "area";

/// The keys of an area, each served as written (in its bounds).
pub const KEYS: [&str; 10] = [
    "of", "shape", "at", "size", "width", "dir", "angle", "from", "color", "who",
];

/// The shapes of an area.
pub const SHAPES: [&str; 4] = ["circle", "square", "cone", "line"];

/// Where an area's origin was taken (answer 2): a grid intersection, a
/// cell's centre, a token, anywhere (a scene with no snap, or Alt).
pub const FROM: [&str; 4] = ["corner", "centre", "token", "free"];

/// The largest area, in cells (a radius of 60 cells: 300 ft at 5 ft).
pub const MOST_CELLS: f64 = 60.0;

/// The widest line, in cells.
pub const MOST_WIDTH: f64 = 20.0;

/// The longest name kept in `who`, in characters.
pub const MOST_WHO: usize = 64;

/// Why an area a player put is refused: a key it may not hold, or a value
/// out of its bounds.
pub const NOT_AN_AREA: &str = "not an area: a key or a value an area does not hold";

/// The area an element carries, if it carries one (`customData.verso.area`).
#[must_use]
pub fn area_of(v: &Value) -> Option<&Value> {
    v.pointer("/customData/verso/area")
}

/// Whether the element is an area.
#[must_use]
pub fn is_area(v: &Value) -> bool {
    area_of(v).is_some()
}

/// The scene an area names (`of`).
#[must_use]
pub fn scene_of(v: &Value) -> Option<&str> {
    area_of(v).and_then(|a| a.get("of")).and_then(Value::as_str)
}

/// The name an area says placed it (`who`).
#[must_use]
pub fn who_of(v: &Value) -> Option<&str> {
    area_of(v)
        .and_then(|a| a.get("who"))
        .and_then(Value::as_str)
}

fn num(a: &Value, k: &str) -> Option<f64> {
    a.get(k).and_then(Value::as_f64).filter(|x| x.is_finite())
}

/// Whether `area` (the object under `customData.verso.area`) is one: only
/// the keys of [`KEYS`], each in its bounds. `Err` with [`NOT_AN_AREA`].
pub fn check(area: &Value) -> Result<(), &'static str> {
    let bad = Err(NOT_AN_AREA);
    let Some(m) = area.as_object() else {
        return bad;
    };
    if m.keys().any(|k| !KEYS.contains(&k.as_str())) {
        return bad;
    }
    let text = |k: &str, most: usize| {
        m.get(k)
            .and_then(Value::as_str)
            .is_some_and(|s| !s.is_empty() && s.chars().count() <= most)
    };
    if !text("of", 128) {
        return bad;
    }
    let one_of = |k: &str, list: &[&str]| {
        m.get(k)
            .and_then(Value::as_str)
            .is_some_and(|s| list.contains(&s))
    };
    if !one_of("shape", &SHAPES) {
        return bad;
    }
    let at_ok = m.get("at").and_then(Value::as_array).is_some_and(|p| {
        p.len() == 2
            && p.iter()
                .all(|x| x.as_f64().is_some_and(|x| x.is_finite() && x.abs() <= 1e7))
    });
    if !at_ok {
        return bad;
    }
    if !num(area, "size").is_some_and(|s| s > 0.0 && s <= MOST_CELLS) {
        return bad;
    }
    // The rest may be absent; present, each in its bounds.
    let optional = |k: &str, ok: &dyn Fn(f64) -> bool| match m.get(k) {
        None => true,
        Some(_) => num(area, k).is_some_and(ok),
    };
    if !optional("width", &|w| w > 0.0 && w <= MOST_WIDTH)
        || !optional("dir", &|d| d.abs() <= 360.0)
        || !optional("angle", &|a| (1.0..=180.0).contains(&a))
    {
        return bad;
    }
    if m.contains_key("from") && !one_of("from", &FROM) {
        return bad;
    }
    if let Some(c) = m.get("color") {
        let ok = c.as_str().is_some_and(|c| {
            c.len() == 7 && c.starts_with('#') && c[1..].bytes().all(|b| b.is_ascii_hexdigit())
        });
        if !ok {
            return bad;
        }
    }
    if m.contains_key("who") && !text("who", MOST_WHO) {
        return bad;
    }
    Ok(())
}

/// Whether a key of an area is served (in [`KEYS`]).
#[must_use]
pub fn served(key: &str) -> bool {
    KEYS.contains(&key)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn good() -> Value {
        json!({ "of": "s", "shape": "cone", "at": [100, 50.5], "size": 3, "dir": 45,
            "angle": 53.13, "from": "corner", "color": "#e8590c", "who": "Ana" })
    }

    #[test]
    fn an_area_is_its_keys_in_their_bounds() {
        assert_eq!(check(&good()), Ok(()));
        let line = json!({ "of": "s", "shape": "line", "at": [0, 0], "size": 12, "width": 1 });
        assert_eq!(check(&line), Ok(()));
        let mut bad_cases: Vec<Value> = Vec::new();
        for (k, v) in [
            ("shape", json!("star")),
            ("size", json!(0)),
            ("size", json!(61)),
            ("size", json!("4")),
            ("at", json!([1])),
            ("at", json!([1, 1e9])),
            ("width", json!(21)),
            ("dir", json!(720)),
            ("angle", json!(0)),
            ("from", json!("wall")),
            ("color", json!("red")),
            ("who", json!("")),
            ("who", json!("x".repeat(65))),
            ("of", json!(7)),
            ("zqcanary", json!(1)),
        ] {
            let mut a = good();
            a[k] = v;
            bad_cases.push(a);
        }
        let mut no_of = good();
        no_of.as_object_mut().map(|m| m.remove("of"));
        bad_cases.push(no_of);
        bad_cases.push(json!("area"));
        for a in bad_cases {
            assert_eq!(check(&a), Err(NOT_AN_AREA), "{a}");
        }
    }

    /// The scene "s" (a map "m", painted fog covering it whole), a stroke
    /// "d" of the game master's in it, an area "a" of `scene` in it, and a
    /// secret scene "h" with an area "b" in it.
    fn board() -> crate::board_sight::Entries {
        let el = |v: Value| {
            (
                format!("{}\n1\n1", v["id"].as_str().unwrap_or("")),
                v.to_string(),
            )
        };
        let scene = |id: &str, secret: bool| {
            let mut verso = json!({ "scene": { "map": "m" } });
            if secret {
                verso["secret"] = json!(true);
            }
            let x = if secret { 2000 } else { 0 };
            json!({ "id": id, "type": "frame", "x": x, "y": 0, "width": 800, "height": 600,
                "version": 1, "versionNonce": 1,
                "customData": { "canvas": { "id": id, "type": "group", "verso": verso } } })
        };
        let area = |id: &str, of: &str| {
            let x = if of == "h" { 2100 } else { 100 };
            json!({ "id": id, "type": "rectangle", "x": x, "y": 100, "width": 200, "height": 200,
                "opacity": 0, "locked": true, "version": 1, "versionNonce": 1,
                "customData": { "verso": { "by": "zqaccount", "area": { "of": of, "shape": "circle",
                    "at": [200, 200], "size": 2, "who": "Ana", "zqarea": 1 } } } })
        };
        [
            el(scene("s", false)),
            el(json!({ "id": "m", "type": "embeddable", "x": 0, "y": 0, "width": 800, "height": 600,
                "version": 1, "versionNonce": 1,
                "customData": { "canvas": { "id": "m", "type": "file", "file": "mapa.png" } } })),
            el(json!({ "id": "f", "type": "rectangle", "x": 0, "y": 0, "width": 1, "height": 1,
                "version": 1, "versionNonce": 1, "locked": true, "opacity": 0,
                "customData": { "verso": { "fog": { "of": "s", "n": 1, "op": ["all", "cover"] } } } })),
            el(json!({ "id": "d", "type": "freedraw", "x": 150, "y": 150, "width": 20, "height": 20,
                "points": [[0, 0], [20, 20]], "version": 1, "versionNonce": 1 })),
            el(area("a", "s")),
            el(scene("h", true)),
            el(area("b", "h")),
            el(area("c", "zqnone")),
        ]
        .into_iter()
        .collect()
    }

    #[test]
    fn an_area_is_served_over_the_fog_and_never_without_its_scene() {
        use crate::board_sight::{Class, see};
        let sight = see(&board(), &|_| None);
        // The game master's stroke under the fog is Gone; the area over it
        // is shown (answer 5).
        assert_eq!(sight.class.get("d"), Some(&Class::Gone));
        assert_eq!(sight.class.get("a"), Some(&Class::Open));
        assert!(!sight.fogged.contains("a"));
        // An area of a secret scene, or of no scene the room holds: Gone.
        assert_eq!(sight.class.get("h"), Some(&Class::Gone));
        assert_eq!(sight.class.get("b"), Some(&Class::Gone));
        assert_eq!(sight.class.get("c"), Some(&Class::Gone));
        let shown: String = sight.shown.values().cloned().collect();
        assert!(shown.contains("\"who\":\"Ana\""));
        // Never its author's account, never a key outside its allowlist.
        assert!(!shown.contains("zqaccount") && !shown.contains("zqarea"));
        assert!(!shown.contains("zqnone"));
    }

    #[test]
    fn an_element_says_its_area_scene_and_author() {
        let el = json!({ "id": "a", "type": "rectangle", "customData": { "verso": { "area": good() } } });
        assert!(is_area(&el));
        assert_eq!(scene_of(&el), Some("s"));
        assert_eq!(who_of(&el), Some("Ana"));
        let plain = json!({ "id": "d", "type": "rectangle", "customData": { "verso": { "traced": true } } });
        assert!(!is_area(&plain));
        assert!(served("who") && !served("by"));
    }
}
