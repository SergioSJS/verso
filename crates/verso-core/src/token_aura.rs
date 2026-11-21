// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A token's auras (ADR 0121 item 3's answer 8, "later", built 2026-11-21
//! at the maintainer's request): a ring drawn round a token, under it,
//! moving with it, never cut by a wall (as an area). Stored with the token
//! on the board, in its node's `verso.token.auras`: a list of at most
//! [`MOST`] objects `{radius, color, seen}` — `radius` in cells of the
//! scene's grid from the token's edge, `color` a `#rrggbb`, `seen` who is
//! served it ([`SEEN`]):
//!
//! - `all`: whoever is served the token (its card, or its public face);
//! - `owner`: the token's owner — a player who moves it, the one whose
//!   note it is — and the game master;
//! - `gm`: the game master alone.
//!
//! **The server is the judge.** An aura is served only through this
//! allowlist, per viewer ([`served`]): an object of [`KEYS`] alone, each of
//! its own type and bounds, and `seen` by that viewer. Anything else — a key
//! nobody knows, a radius past the bound, no `seen` — is never served (fails
//! closed), and an `auras` with no aura left is not served at all (an empty
//! list would say that one exists). A token she is not served (under the
//! fog, outside her sight, secret) carries its auras away with it. The game
//! master's windows are served the whole board.

use serde_json::Value;

use crate::canvas::Json;

/// The key of a token's auras, under `verso.token`.
pub const KEY: &str = "auras";

/// The most auras a token is served (two is enough, `[PROPOSED]`).
pub const MOST: usize = 2;

/// The largest radius, in cells (an area's `MOST_CELLS`).
pub const RADIUS_MOST: f64 = 60.0;

/// Who sees an aura.
pub const SEEN: [&str; 3] = ["all", "owner", "gm"];

/// The keys of an aura; any other makes it unserved.
pub const KEYS: [&str; 3] = ["radius", "color", "seen"];

fn colour_ok(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

fn radius_ok(n: f64) -> bool {
    n.is_finite() && n > 0.0 && n <= RADIUS_MOST
}

/// Whether `seen` lets the viewer see it: `all`, or `owner` for the token's
/// owner. `gm` and any other word: never (the game master is served the
/// whole board elsewhere).
fn seen_by(seen: Option<&str>, owner: bool) -> bool {
    match seen {
        Some("all") => true,
        Some("owner") => owner,
        _ => false,
    }
}

/// Whether an aura read by serde is served to a viewer (`owner`: she owns
/// the token).
#[must_use]
pub fn served(aura: &Value, owner: bool) -> bool {
    let Some(m) = aura.as_object() else {
        return false;
    };
    m.keys().all(|k| KEYS.contains(&k.as_str()))
        && m.get("radius")
            .and_then(Value::as_f64)
            .is_some_and(radius_ok)
        && m.get("color")
            .and_then(Value::as_str)
            .is_some_and(colour_ok)
        && seen_by(m.get("seen").and_then(Value::as_str), owner)
}

/// A token's `auras` cut for a viewer: the auras she is served, in their
/// order, at most [`MOST`]; `None` when none is (the key is not served).
#[must_use]
pub fn cut(v: &Value, owner: bool) -> Option<Value> {
    let kept: Vec<Value> = v
        .as_array()?
        .iter()
        .filter(|a| served(a, owner))
        .take(MOST)
        .cloned()
        .collect();
    (!kept.is_empty()).then_some(Value::Array(kept))
}

/// [`served`] for an aura read as written (a reader's projection, who owns
/// no token): `seen` is `all`, no key written twice.
fn json_served(aura: &Json) -> bool {
    let Json::Object(e) = aura else {
        return false;
    };
    if aura.writes_a_key_twice() || !e.iter().all(|(k, _)| KEYS.contains(&k.as_str())) {
        return false;
    }
    let radius = matches!(aura.get("radius"), Some(Json::Number(n)) if n.parse::<f64>().is_ok_and(radius_ok));
    let colour = aura
        .get("color")
        .and_then(Json::as_str)
        .is_some_and(colour_ok);
    radius && colour && seen_by(aura.get("seen").and_then(Json::as_str), false)
}

/// Whether a token's `auras` read as written is served whole to a reader.
#[must_use]
pub fn json_whole(v: &Json) -> bool {
    matches!(v, Json::Array(items) if !items.is_empty() && items.len() <= MOST && items.iter().all(json_served))
}

/// A token's `auras` read as written cut, in place, to what a reader is
/// served (then [`json_whole`], or empty).
pub fn json_cut(v: &mut Json) {
    if let Json::Array(items) = v {
        items.retain(json_served);
        items.truncate(MOST);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn aura(seen: &str) -> Value {
        json!({ "radius": 2.5, "color": "#2f9e44", "seen": seen })
    }

    #[test]
    fn an_aura_is_served_by_who_sees_it() {
        assert!(served(&aura("all"), false) && served(&aura("all"), true));
        assert!(served(&aura("owner"), true) && !served(&aura("owner"), false));
        assert!(!served(&aura("gm"), true) && !served(&aura("gm"), false));
    }

    #[test]
    fn an_aura_that_is_not_one_is_never_served() {
        for bad in [
            json!({ "radius": 2, "color": "#2f9e44" }),
            json!({ "radius": 2, "color": "#2f9e44", "seen": "zq" }),
            json!({ "radius": 0, "color": "#2f9e44", "seen": "all" }),
            json!({ "radius": -1, "color": "#2f9e44", "seen": "all" }),
            json!({ "radius": 61, "color": "#2f9e44", "seen": "all" }),
            json!({ "radius": "2", "color": "#2f9e44", "seen": "all" }),
            json!({ "radius": 2, "color": "red", "seen": "all" }),
            json!({ "radius": 2, "color": "#2f9e44", "seen": "all", "zq": 1 }),
            json!(["all"]),
        ] {
            assert!(!served(&bad, true), "{bad}");
        }
    }

    #[test]
    fn a_list_is_cut_to_what_she_sees_and_left_out_when_nothing_is() {
        let list = json!([aura("gm"), aura("owner"), aura("all"), aura("all")]);
        assert_eq!(cut(&list, true), Some(json!([aura("owner"), aura("all")])));
        assert_eq!(cut(&list, false), Some(json!([aura("all"), aura("all")])));
        assert_eq!(cut(&json!([aura("gm")]), true), None);
        assert_eq!(cut(&json!("zq"), true), None);
        assert_eq!(cut(&json!([]), true), None);
    }

    #[test]
    fn read_as_written_a_reader_is_served_only_the_auras_everyone_sees() {
        let text = r##"[{"radius":2,"color":"#2f9e44","seen":"all"},{"radius":3,"color":"#0a0b0c","seen":"gm"},{"radius":1,"color":"#0d0e0f","seen":"owner"}]"##;
        let mut v = crate::canvas::Canvas::parse(text).unwrap().root;
        assert!(!json_whole(&v));
        json_cut(&mut v);
        assert!(json_whole(&v));
        let Json::Array(items) = &v else { panic!() };
        assert_eq!(items.len(), 1);
        // A key written twice is never trusted.
        let twice = r##"[{"radius":2,"color":"#2f9e44","seen":"gm","seen":"all"}]"##;
        let mut v = crate::canvas::Canvas::parse(twice).unwrap().root;
        json_cut(&mut v);
        assert!(!json_whole(&v));
    }
}
