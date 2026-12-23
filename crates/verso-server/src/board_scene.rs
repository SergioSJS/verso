// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A scene is the game master's (ADR 0121 Q0 and Q3; step T1, after the
//! second reading's N-I4 and N-I5). Pure: entries and boards in, answers
//! out.
//!
//! - **Inside a scene a player changes nothing**: no element whose box
//!   meets a scene's box (or whose frame is the scene) is put, moved into
//!   or out of it, or removed by anyone who is not the game master —
//!   whatever their right on the board — but her own token's place (T10)
//!   and, while the scene lets players annotate, what she added there
//!   (T10b, `board_annotate`). An element that crosses the
//!   scene's border belongs to it (fails closed). [`touches_scene`] judges
//!   a room's edit (`board_sight::check`), [`changes_inside`] a file a
//!   player's window made (`board_sight::lay_over`).
//! - **No activity oracle**: a change of the game master's that leaves an
//!   element's projection as the player was told it (a scene's keys a
//!   player is not served, later its walls and fog) tells them nothing:
//!   [`keep_told`] keeps the entry they were told, so that no message, no
//!   new key and no new version reach them.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use crate::board_sight::{Entries, Sight};

/// A box: left, top, right, bottom.
type Box4 = [f64; 4];

fn num(v: &Value, k: &str) -> Option<f64> {
    v.get(k).and_then(Value::as_f64).filter(|x| x.is_finite())
}

/// The box an element or a node covers on the board: its `x`, `y`, size
/// and points, grown to the circle round it when it is turned. `None` when
/// it has no place.
fn box_of(v: &Value) -> Option<Box4> {
    // A file's entry says its place in its node alone (`place_of`): a scene
    // of a room only players opened had no box, and was none.
    let [x, y, w, h] = verso_core::board_fog::place_of(v)?;
    let mut b = [x.min(x + w), y.min(y + h), x.max(x + w), y.max(y + h)];
    for p in v
        .get("points")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        if let (Some(px), Some(py)) = (
            p.get(0).and_then(Value::as_f64),
            p.get(1).and_then(Value::as_f64),
        ) {
            b = [
                b[0].min(x + px),
                b[1].min(y + py),
                b[2].max(x + px),
                b[3].max(y + py),
            ];
        }
    }
    if num(v, "angle").is_some_and(|a| a.abs() > 1e-9) {
        let (cx, cy) = ((b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0);
        let r = ((b[2] - b[0]).hypot(b[3] - b[1])) / 2.0;
        b = [cx - r, cy - r, cx + r, cy + r];
    }
    Some(b)
}

fn meets(a: &Box4, b: &Box4) -> bool {
    a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]
}

/// The canvas node an element carries.
fn node_of(v: &Value) -> Option<&Value> {
    v.pointer("/customData/canvas").filter(|n| n.is_object())
}

/// The scenes of a room: each scene node's id and box, as its frame is now,
/// every entry of one read; one whose last entry says it was taken off the
/// board is none (a player could draw nothing where it had been until the
/// room was made again).
#[must_use]
pub fn scenes_of_room(room: &Entries) -> Vec<(String, Box4)> {
    let mut out = Vec::new();
    let mut last: BTreeMap<String, ((i64, i64), bool)> = BTreeMap::new();
    for (key, json) in room {
        // A scene's node says `"scene"`: the rest is never parsed (ADR 0121
        // T10c, measured: the board's every entry read was 2 ms at 4,000
        // walls and 800 other elements).
        if !json.contains("\"scene\"") {
            continue;
        }
        let Ok(v) = serde_json::from_str::<Value>(json) else {
            continue;
        };
        if node_of(&v).is_some_and(verso_core::canvas_scene::is_scene_value)
            && let (Some(id), Some(b)) = (v.get("id").and_then(Value::as_str), box_of(&v))
        {
            out.push((id.to_owned(), b));
            if let Some((_, version, nonce)) = crate::board_sight::key_of(key) {
                let now = ((version, -nonce), crate::board_sight::is_deleted(&v));
                let top = last.entry(id.to_owned()).or_insert(now);
                *top = (*top).max(now);
            }
        }
    }
    out.retain(|(id, _)| !last.get(id).is_some_and(|(_, deleted)| *deleted));
    out
}

/// The scenes of a board file: each scene node's id and box.
#[must_use]
pub fn scenes_of_canvas(canvas: &Value) -> Vec<(String, Box4)> {
    canvas["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|n| verso_core::canvas_scene::is_scene_value(n))
        .filter_map(|n| Some((n.get("id")?.as_str()?.to_owned(), box_of(n)?)))
        .collect()
}

/// Whether the element's own box meets `b` (its `frameId` not asked: a
/// window names any frame): an area lies in the scene it names (Fable
/// 2026-11-21 server I1).
#[must_use]
pub fn box_meets(v: &Value, b: &Box4) -> bool {
    box_of(v).is_some_and(|e| meets(&e, b))
}

/// Whether an element of a room lies in one of `scenes`: its box meets the
/// scene's, or its frame is the scene; an element with no place is in
/// every scene (fails closed).
#[must_use]
pub fn in_scene(v: &Value, scenes: &[(String, Box4)]) -> bool {
    if scenes.is_empty() {
        return false;
    }
    if let Some(f) = v.get("frameId").and_then(Value::as_str)
        && scenes.iter().any(|(id, _)| id == f)
    {
        return true;
    }
    match box_of(v) {
        Some(b) => scenes.iter().any(|(_, s)| meets(&b, s)),
        None => true,
    }
}

/// Whether a player's edit touches a scene: an entry of the room for `id`
/// (what is there) or the element put (`put`, what it becomes) lies in one.
#[must_use]
pub fn touches_scene(
    room: &Entries,
    id: &str,
    put: Option<&Value>,
    scenes: &[(String, Box4)],
) -> bool {
    scene_touched(room, id, put, scenes).is_some()
}

/// The scenes [`touches_scene`] finds the edit in (every one of them, so
/// that a pause of any is said: ADR 0121 item 20); `None` when it touches
/// none. An entry that is no JSON, or an element with no place, touches
/// them all (fails closed).
#[must_use]
pub fn scene_touched<'s>(
    room: &Entries,
    id: &str,
    put: Option<&Value>,
    scenes: &'s [(String, Box4)],
) -> Option<Vec<&'s str>> {
    if scenes.is_empty() {
        return None;
    }
    let mut hit: Vec<&str> = Vec::new();
    let mut add = |v: Option<&Value>| {
        for (sid, b) in scenes {
            let inside = match v {
                None => true,
                Some(v) => {
                    v.get("frameId").and_then(Value::as_str) == Some(sid.as_str())
                        || box_of(v).is_none_or(|e| meets(&e, b))
                }
            };
            if inside && !hit.contains(&sid.as_str()) {
                hit.push(sid);
            }
        }
    };
    for (k, e) in room {
        if crate::collab_board::parse_key(k).is_some_and(|(i, _, _)| i == id) {
            add(serde_json::from_str::<Value>(e).ok().as_ref());
        }
    }
    if let Some(v) = put {
        add(Some(v));
    }
    (!hit.is_empty()).then_some(hit)
}

/// The keys of an element that are no part of what it is: Excalidraw moves
/// them by itself. A window's file may also give an element its place in
/// the stacking order (`index`) anew: no change to what is in a scene.
const NOISE: [&str; 5] = ["version", "versionNonce", "updated", "seed", "index"];

/// [`NOISE`] and a token's place: what a judged move changes.
const MOVED: [&str; 7] = [
    "version",
    "versionNonce",
    "updated",
    "seed",
    "index",
    "x",
    "y",
];

/// Whether a value says nothing: absent, null, false, zero, empty.
fn empty(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => true,
        Some(Value::Bool(b)) => !b,
        Some(Value::Number(n)) => n.as_f64() == Some(0.0),
        Some(Value::String(s)) => s.is_empty(),
        Some(Value::Array(a)) => a.is_empty(),
        Some(Value::Object(o)) => o.is_empty(),
    }
}

/// Whether two values are the same: numbers by value, a key one of them
/// lacks the same as one that says nothing.
fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => match (x.as_f64(), y.as_f64()) {
            (Some(x), Some(y)) => (x - y).abs() < 1e-6,
            _ => x == y,
        },
        (Value::Array(x), Value::Array(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(a, b)| same(a, b))
        }
        (Value::Object(x), Value::Object(y)) => {
            let keys: BTreeSet<&String> = x.keys().chain(y.keys()).collect();
            keys.into_iter().all(|k| match (x.get(k), y.get(k)) {
                (Some(a), Some(b)) => same(a, b),
                (one, other) => empty(one) && empty(other),
            })
        }
        _ => a == b,
    }
}

/// Whether an element is, in substance, the same in both, `noise` and a
/// card's marker aside (`board_sight::unmarked`).
pub(crate) fn alike_but(a: &Value, b: &Value, noise: &[&str]) -> bool {
    let strip = |v: &Value| {
        let mut v = v.clone();
        if let Some(m) = v.as_object_mut() {
            for k in noise {
                m.remove(*k);
            }
            crate::board_sight::unmarked(m);
        }
        v
    };
    same(&strip(a), &strip(b))
}

fn alike(a: &Value, b: &Value) -> bool {
    alike_but(a, b, &NOISE)
}

/// A list of a board's elements by their ids.
pub(crate) type ById = BTreeMap<String, Value>;

pub(crate) fn by_id(list: Option<&Value>) -> ById {
    list.and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|v| Some((v.get("id")?.as_str()?.to_owned(), v.clone())))
        .collect()
}

/// Whether the board a player's window made (`out`, laid over `disk`)
/// changes anything inside one of the disk's scenes: a node, an edge or a
/// drawn element put, moved in or out, changed or removed there. An edge is
/// in a scene when one of its ends is (where the disk has it, or where the
/// window put it).
#[must_use]
pub fn changes_inside(disk: &Value, out: &Value) -> bool {
    changes_inside_but(disk, out, &BTreeSet::new(), &BTreeSet::new())
}

/// [`changes_inside`], the tokens whose move was judged and taken
/// (`moved`, ADR 0121 T10: their place is all that may differ) and the
/// annotations the room took (`taken`, T10b: the room's own version, laid in
/// by `board_annotate::file_annotations`) left out.
#[must_use]
pub fn changes_inside_but(
    disk: &Value,
    out: &Value,
    moved: &BTreeSet<String>,
    taken: &BTreeSet<String>,
) -> bool {
    // A scene kept from her is none she may be told of: what she sets down
    // over it is hers, outside it (`canvas_over`). What is in it is the
    // disk's whatever her window wrote (`board_sight::lay_over_with`).
    let mut scenes = scenes_of_canvas(disk);
    if !scenes.is_empty() {
        let hidden: BTreeSet<&str> = disk["nodes"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|n| verso_core::board_sight::is_secret(n))
            .filter_map(|n| n.get("id")?.as_str())
            .collect();
        scenes.retain(|(id, _)| !hidden.contains(id.as_str()));
    }
    if scenes.is_empty() {
        return false;
    }
    let (dn, on) = (by_id(disk.get("nodes")), by_id(out.get("nodes")));
    let node_in = |id: &str| {
        [dn.get(id), on.get(id)]
            .into_iter()
            .flatten()
            .any(|n| in_scene(n, &scenes))
    };
    let lists: [(ById, ById, bool); 3] = [
        (dn.clone(), on.clone(), false),
        (by_id(disk.get("edges")), by_id(out.get("edges")), true),
        (
            by_id(disk.pointer("/verso/drawing")),
            by_id(out.pointer("/verso/drawing")),
            false,
        ),
    ];
    for (was, now, edges) in lists {
        let ids: BTreeSet<&String> = was.keys().chain(now.keys()).collect();
        for id in ids {
            let (a, b) = (was.get(id), now.get(id));
            if !edges && taken.contains(id) {
                continue;
            }
            if let (Some(a), Some(b)) = (a, b)
                && (alike(a, b) || (!edges && moved.contains(id) && alike_but(a, b, &MOVED)))
            {
                continue;
            }
            let inside = if edges {
                [a, b].into_iter().flatten().any(|e| {
                    ["fromNode", "toNode"]
                        .iter()
                        .any(|end| e.get(*end).and_then(Value::as_str).is_none_or(&node_in))
                })
            } else {
                // An area is in the scene it names wherever its box lies
                // (Fable 2026-11-21 server I1): a window's file takes only
                // the room's, as any annotation.
                [a, b]
                    .into_iter()
                    .flatten()
                    .any(|v| in_scene(v, &scenes) || verso_core::board_area::is_area(v))
            };
            if inside {
                return true;
            }
        }
    }
    false
}

/// `sight` with each entry the player was already told (`told`, by key)
/// kept where the element's projection did not change: the room's newer
/// entry of the same element, equal in substance to the told one, is not
/// a change to them, and is not told (no activity oracle, N-I5).
pub fn keep_told(told: &Entries, sight: &mut Sight) {
    let mut by_id: BTreeMap<&str, Vec<(&String, Value)>> = BTreeMap::new();
    for (k, e) in told {
        if let (Some((id, _, _)), Ok(v)) = (
            crate::collab_board::parse_key(k),
            serde_json::from_str::<Value>(e),
        ) {
            by_id.entry(id).or_default().push((k, v));
        }
    }
    let shown = std::mem::take(&mut sight.shown);
    for (k, e) in shown {
        if told.contains_key(&k) {
            sight.shown.insert(k, e);
            continue;
        }
        let kept = crate::collab_board::parse_key(&k).and_then(|(id, _, _)| {
            let now: Value = serde_json::from_str(&e).ok()?;
            by_id
                .get(id)?
                .iter()
                // The stacking order is a change a player sees.
                .find(|(_, was)| alike_but(was, &now, &NOISE[..4]))
                .map(|(tk, _)| (*tk).clone())
        });
        match kept {
            Some(tk) if !sight.shown.contains_key(&tk) => {
                let was = told[&tk].clone();
                sight.shown.insert(tk, was);
            }
            _ => {
                sight.shown.insert(k, e);
            }
        }
    }
}
