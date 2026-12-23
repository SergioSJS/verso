// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A player's card set down where a hidden group or scene stands (decided
//! 2026-12-23). It was refused, "an element they would not see": the very
//! refusal told her that something hidden was there, and square by square
//! its outline. It is taken now, she goes on seeing it, and it is no part
//! of what is hidden. The server writes on it, under its `verso`, where
//! she put it and a digest of its words ([`OVER`]); both projections
//! (`board_sight`, `canvas_secret`) leave such a card out of what a hidden
//! group hides by its place.
//!
//! It fails closed: a card the game master moves, or whose words they
//! change, is no longer the one she set down there, and is hidden with the
//! rest. The key is in none of the lists of `canvas_keys`, so no player is
//! served it — it would say what the refusal said — and none may bring it.

use serde_json::{Value, json};

use crate::board_sight::{Entries, is_deleted, is_secret, key_of, node};
use crate::canvas::Json;
use crate::secret_scene::SecretBoxes;

/// The key of the stamp: `[x, y, digest]`.
pub const OVER: &str = "over";

/// What the card's own coordinates may differ by from the stamp's: a file
/// keeps them whole.
const ROUNDED: f64 = 1.0;

/// The words of an item, digested: a canvas node's, or a drawn element's.
fn digest(item: &Value) -> String {
    let words: Vec<&str> = ["type", "text", "file", "subpath", "url", "label"]
        .iter()
        .map(|k| item.get(*k).and_then(Value::as_str).unwrap_or_default())
        .collect();
    format!("{:x}", crate::reader::fnv(words.join("\u{0}").as_bytes()))
}

/// The item an element carries: its canvas node, or itself when drawn.
fn item(v: &Value) -> &Value {
    node(v).unwrap_or(v)
}

fn stamp_of(v: &Value) -> Option<&Value> {
    match node(v) {
        Some(n) => n.get("verso"),
        None => v.pointer("/customData/verso"),
    }?
    .get(OVER)
}

fn holds(stamp: &Value, place: [f64; 4], item: &Value) -> bool {
    let near = |i: usize, want: f64| {
        stamp
            .get(i)
            .and_then(Value::as_f64)
            .is_some_and(|n| (n - want).abs() <= ROUNDED)
    };
    near(0, place[0])
        && near(1, place[1])
        && stamp.get(2).and_then(Value::as_str) == Some(digest(item).as_str())
}

/// Whether an element of a room, or of a file made one, is a player's as
/// she set it down over something hidden.
#[must_use]
pub fn stands(v: &Value) -> bool {
    stamp_of(v)
        .zip(crate::board_fog::place_of(v))
        .is_some_and(|(stamp, place)| holds(stamp, place, item(v)))
}

/// [`stands`] of a node of a board's file.
#[must_use]
pub fn stands_in_file(node: &Json) -> bool {
    let stamped = node.get("verso").is_some_and(|v| v.get(OVER).is_some());
    stamped
        && !node.writes_a_key_twice()
        && serde_json::from_str::<Value>(&crate::canvas::write_value(node, 0))
            .is_ok_and(|n| stands(&json!({ "customData": { "canvas": n } })))
}

/// The boxes of a room's hidden groups and scenes, each as it stands now.
#[must_use]
pub fn hidden_boxes(room: &Entries) -> SecretBoxes {
    let mut out = SecretBoxes::default();
    if !room.values().any(|json| json.contains("\"secret\"")) {
        return out;
    }
    let last = crate::board_sight::winners(room);
    for (key, json) in room {
        let stands =
            key_of(key).is_some_and(|(id, v, n)| last.get(id) == Some(&(v, std::cmp::Reverse(n))));
        if !stands || !json.contains("\"secret\"") {
            continue;
        }
        let Ok(v) = serde_json::from_str::<Value>(json) else {
            continue;
        };
        let group = node(&v).and_then(|n| n.get("type")).and_then(Value::as_str) == Some("group");
        if group
            && is_secret(&v)
            && !is_deleted(&v)
            && let Some(place) = crate::board_fog::place_of(&v)
        {
            out.push(place);
        }
    }
    out
}

/// `v`, an element a player put, stamped when it lies over something hidden
/// (one she takes off the board too: its tombstone is judged where it lay).
/// A token goes by its scene, and an area by the scene it names: neither is
/// stamped. Whether it was.
pub fn stamp(v: &mut Value, hidden: &SecretBoxes) -> bool {
    if hidden.is_empty()
        || crate::board_area::is_area(v)
        || node(v).is_some_and(|n| {
            crate::canvas_token::is_token_value(n) || crate::canvas_scene::is_scene_value(n)
        })
    {
        return false;
    }
    let Some(place) = crate::board_fog::place_of(v).filter(|p| hidden.meet(*p)) else {
        return false;
    };
    let mark = json!([place[0], place[1], digest(item(v))]);
    let at = if node(v).is_some() {
        v.pointer_mut("/customData/canvas")
    } else {
        v.as_object_mut()
            .map(|m| m.entry("customData").or_insert_with(|| json!({})))
    };
    let Some(verso) = at.and_then(Value::as_object_mut).map(|m| {
        let verso = m.entry("verso").or_insert_with(|| json!({}));
        if !verso.is_object() {
            *verso = json!({});
        }
        verso
    }) else {
        return false;
    };
    verso[OVER] = mark;
    true
}

/// The puts of a player's edit as the room keeps them: each that lies over
/// something hidden stamped.
#[must_use]
pub fn stamp_puts(puts: Vec<(String, String)>, hidden: &SecretBoxes) -> Vec<(String, String)> {
    if hidden.is_empty() {
        return puts;
    }
    puts.into_iter()
        .map(|(k, json)| {
            let stamped = serde_json::from_str::<Value>(&json)
                .ok()
                .and_then(|mut v| stamp(&mut v, hidden).then(|| v.to_string()));
            (k, stamped.unwrap_or(json))
        })
        .collect()
}

/// `v`, an element with its stamp, without it: and without the `verso` (and
/// the `customData`) that held it alone, which would say one was there.
pub fn unstamp(v: &mut Value) {
    let of_node = node(v).is_some();
    let path = if of_node {
        "/customData/canvas"
    } else {
        "/customData"
    };
    let Some(holder) = v.pointer_mut(path).and_then(Value::as_object_mut) else {
        return;
    };
    let Some(verso) = holder.get_mut("verso").and_then(Value::as_object_mut) else {
        return;
    };
    if verso.remove(OVER).is_none() {
        return;
    }
    if verso.is_empty() {
        holder.remove("verso");
    }
    if !of_node
        && v.pointer("/customData")
            .and_then(Value::as_object)
            .is_some_and(serde_json::Map::is_empty)
        && let Some(m) = v.as_object_mut()
    {
        m.remove("customData");
    }
}

/// [`unstamp`] of a node or an edge of a board's file, as serde reads it.
pub fn unstamp_item(item: &mut Value) {
    let Some(holder) = item.as_object_mut() else {
        return;
    };
    let Some(verso) = holder.get_mut("verso").and_then(Value::as_object_mut) else {
        return;
    };
    if verso.remove(OVER).is_some() && verso.is_empty() {
        holder.remove("verso");
    }
}

/// [`unstamp`] of a drawn element of a board's file.
pub fn unstamp_drawn_in_file(element: &mut Json) {
    let Json::Object(fields) = element else {
        return;
    };
    let mut emptied = false;
    for (k, custom) in fields.iter_mut() {
        if k == "customData" {
            let held = matches!(custom, Json::Object(e) if !e.is_empty());
            unstamp_in_file(custom);
            emptied |= held && matches!(custom, Json::Object(e) if e.is_empty());
        }
    }
    if emptied {
        fields.retain(|(k, v)| k != "customData" || !matches!(v, Json::Object(e) if e.is_empty()));
    }
}

/// [`unstamp`] of a node or an edge of a board's file.
pub fn unstamp_in_file(node: &mut Json) {
    let Json::Object(fields) = node else { return };
    let mut emptied = false;
    for (k, verso) in fields.iter_mut() {
        if k == "verso"
            && let Json::Object(inner) = verso
        {
            let held = inner.len();
            inner.retain(|(k, _)| k != OVER);
            emptied |= inner.len() < held && inner.is_empty();
        }
    }
    if emptied {
        fields.retain(|(k, v)| k != "verso" || !matches!(v, Json::Object(e) if e.is_empty()));
    }
}

#[cfg(test)]
#[path = "canvas_over_tests.rs"]
mod tests;
