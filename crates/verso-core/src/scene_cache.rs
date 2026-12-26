// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The compiled scene (ADR 0121 T11a; the fog research's first
//! recommendation, the finding of T10): a scene's node is the board's
//! heaviest element — its walls make it 0.28 MB at 4,000
//! segments (a measured size, not a bound: ADR 0121 Q19) — and every change of the board read it again: the move's
//! judge, the scenes' boxes, each player's projection (measured in T10:
//! 1.35–1.5 ms to parse it, several times per move). Kept here, once per
//! text: an element's JSON at least [`BIG`] bytes long is parsed once, and
//! a scene's walls read once from it, while its text stays the same; a
//! change of the scene (a wall drawn, a fog stroke) is a new text, made
//! again on first use. A memo, not a state: what it answers is what parsing
//! the text answers.
//!
//! Bounded: at most [`KEPT`] texts (a scene each, in practice), the least
//! recently used dropped first.
//!
//! **Fog items** (ADR 0121 T11a′): a scene's painted fog is many small
//! items, each a drawn element of a few hundred bytes — 421 of them in the
//! dungeon measured, 1.2 ms to parse on every projection. An entry that
//! holds `"fog"` is kept parsed by its text too ([`FOG_KEPT`] at most; when
//! full, all are let go and kept again as they come).

use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};

use serde_json::Value;

use crate::board_move::Scene;

/// The size from which an element's JSON is kept parsed.
pub const BIG: usize = 16 * 1024;
/// How many texts are kept.
pub const KEPT: usize = 24;

/// One text kept: its value, and its scene's walls once asked.
#[derive(Debug)]
pub struct Compiled {
    text: String,
    pub value: Arc<Value>,
    scene: OnceLock<Option<Arc<Scene>>>,
}

impl Compiled {
    /// The scene the kept element is (its id, its box as it stands, its
    /// walls), made on first ask. `None` when it is no scene's node.
    pub fn scene(&self) -> Option<Arc<Scene>> {
        self.scene
            .get_or_init(|| {
                let v = &self.value;
                let id = v.get("id")?.as_str()?;
                let node = v.pointer("/customData/canvas").unwrap_or(v);
                let scene = node.get("verso")?.get("scene")?;
                let p = crate::board_fog::place_of(v)?;
                Some(Arc::new(Scene::of(
                    id,
                    (p[0], p[1], p[2], p[3]),
                    Some(scene),
                )))
            })
            .clone()
    }
}

static KEPT_TEXTS: Mutex<Vec<Arc<Compiled>>> = Mutex::new(Vec::new());

/// How many small texts that may be fog items are kept parsed.
pub const FOG_KEPT: usize = 8192;

static FOG_TEXTS: Mutex<Option<HashMap<String, Arc<Value>>>> = Mutex::new(None);

/// The element `json` parsed, kept when it is big ([`BIG`]) or may be a fog
/// item (it holds `"fog"`); `None` when it is no JSON. Any other small one
/// is parsed each time (cheaper than looking).
#[must_use]
pub fn parsed(json: &str) -> Option<Arc<Value>> {
    if json.len() >= BIG {
        return compiled(json).map(|c| Arc::clone(&c.value));
    }
    if !json.contains("\"fog\"") {
        return serde_json::from_str(json).ok().map(Arc::new);
    }
    if let Ok(kept) = FOG_TEXTS.lock()
        && let Some(v) = kept.as_ref().and_then(|m| m.get(json))
    {
        return Some(Arc::clone(v));
    }
    let v: Arc<Value> = Arc::new(serde_json::from_str(json).ok()?);
    if let Ok(mut kept) = FOG_TEXTS.lock() {
        let m = kept.get_or_insert_with(HashMap::new);
        if m.len() >= FOG_KEPT {
            m.clear();
        }
        m.insert(json.to_owned(), Arc::clone(&v));
    }
    Some(v)
}

/// The kept form of a big element's `json` (any size is kept when asked
/// here); `None` when it is no JSON.
#[must_use]
pub fn compiled(json: &str) -> Option<Arc<Compiled>> {
    if let Ok(mut kept) = KEPT_TEXTS.lock()
        && let Some(i) = kept
            .iter()
            .position(|c| c.text.len() == json.len() && c.text == json)
    {
        let hit = kept.remove(i);
        kept.push(Arc::clone(&hit));
        return Some(hit);
    }
    let value: Value = serde_json::from_str(json).ok()?;
    let made = Arc::new(Compiled {
        text: json.to_owned(),
        value: Arc::new(value),
        scene: OnceLock::new(),
    });
    if let Ok(mut kept) = KEPT_TEXTS.lock() {
        if kept.len() >= KEPT {
            kept.remove(0);
        }
        kept.push(Arc::clone(&made));
    }
    Some(made)
}

/// The scene a room's entry is, with its walls: kept when the entry is
/// big; read anew otherwise. `None` when it is no scene's node.
#[must_use]
pub fn scene_of_entry(json: &str) -> Option<Arc<Scene>> {
    if !json.contains("\"scene\"") {
        return None;
    }
    if json.len() >= BIG {
        return compiled(json)?.scene();
    }
    let c = Compiled {
        text: String::new(),
        value: Arc::new(serde_json::from_str(json).ok()?),
        scene: OnceLock::new(),
    };
    c.scene()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn scene_text(walls: usize, x: f64) -> String {
        let segs: Vec<Value> = (0..walls)
            .map(|i| json!({ "id": format!("w{i}"), "line": [0, i, 10, i] }))
            .collect();
        json!({ "id": "s", "x": x, "y": 0, "width": 800, "height": 600,
            "customData": { "canvas": { "id": "s", "type": "group", "verso": { "scene": { "walls": { "segments": segs } } } } } })
        .to_string()
    }

    #[test]
    fn a_big_scene_is_parsed_once_per_text() {
        let a = scene_text(1000, 10.0);
        assert!(a.len() >= BIG);
        let one = compiled(&a).unwrap();
        let two = compiled(&a.clone()).unwrap();
        assert!(Arc::ptr_eq(&one, &two));
        let s = scene_of_entry(&a).unwrap();
        assert_eq!(s.walls.len(), 1000);
        assert!(Arc::ptr_eq(&s, &scene_of_entry(&a).unwrap()));
        // Moved: another text of the same length, made again, its walls
        // where it is now.
        let b = scene_text(1000, 50.0);
        let moved = scene_of_entry(&b).unwrap();
        assert!((moved.walls[0].line[0] - 50.0).abs() < 1e-9);
        assert!((s.walls[0].line[0] - 10.0).abs() < 1e-9);
    }

    #[test]
    fn a_fog_item_is_parsed_once_per_text() {
        let a =
            r#"{"id":"f","customData":{"verso":{"fog":{"of":"s","n":1,"op":["all","cover"]}}}}"#;
        let one = parsed(a).unwrap();
        let copy = String::from(a);
        assert!(Arc::ptr_eq(&one, &parsed(&copy).unwrap()));
        let b = a.replace("cover", "reveal");
        assert_eq!(
            parsed(&b).unwrap()["customData"]["verso"]["fog"]["op"][1],
            "reveal"
        );
        assert!(parsed(r#"{"fog":"#).is_none());
    }

    #[test]
    fn a_small_one_or_no_scene_is_read_as_it_is() {
        let small = scene_text(2, 0.0);
        assert_eq!(scene_of_entry(&small).unwrap().walls.len(), 2);
        assert!(scene_of_entry(r#"{"id":"x"}"#).is_none());
        assert!(scene_of_entry(r#"{"id":"x","scene":"#).is_none());
        assert!(parsed("not json").is_none());
    }
}
