// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A board edited apart on two devices, merged by element (ADR 0122 B7,
//! Q7 a, decided 2026-11-15): each node and edge of the JSON Canvas is a
//! unit, matched by its `id`, and the three-way rule of item 5 applies to
//! them — one side's change takes that side, the same change once, changes
//! of different elements both. An element changed on both sides, or
//! deleted on one and changed on the other, makes no merge: the whole board
//! is the conflict's copy, as before (a board's JSON has no place for a
//! callout). The order is the server's, with this device's new elements
//! after. Verso's own `verso` key is merged key by key, and its `drawing`
//! (Excalidraw's elements, each with an `id`) element by element by that
//! `id`, exactly as `nodes` and `edges` (decided 2026-11-16): a stroke added
//! or changed on each side apart is both, one element changed on both is the
//! board's copy; its other keys (`version`) go by the three-way rule. The
//! merged `verso` is one unit in the text, marked as this device's when only
//! it changed something inside, the server's when only the server did, and
//! unmarked when both did. Every other top-level key (one another tool
//! wrote) is one unit by the same rule.
//!
//! The result is written by the board's own writer, in Obsidian's layout
//! (`crate::canvas`, ADR 0057 point 2), and only a board already in that
//! layout is merged: one in another layout is rewritten only by its first
//! save in a tab, after a diff (point 13), so it stays a copy here.

use std::collections::{HashMap, HashSet};

use crate::canvas::{self, Canvas, Json};

use super::blocks::{MAX_BLOCKS, Mark, Merged, Origin, Refused};

/// The arrays merged element by element.
const BY_ID: [&str; 2] = ["nodes", "edges"];

/// A board as read: its top-level keys in order, and what follows it.
struct Board {
    keys: Vec<(String, Json)>,
    trailing: String,
}

fn read(bytes: &[u8]) -> Result<Board, Refused> {
    let text = std::str::from_utf8(bytes).map_err(|_| Refused::NotText)?;
    let c = Canvas::parse(text).map_err(|_| Refused::Board)?;
    // Obsidian's layout, byte for byte, and one value per key.
    if c.write() != text || c.root.writes_a_key_twice() {
        return Err(Refused::Board);
    }
    match c.root {
        Json::Object(keys) => Ok(Board {
            keys,
            trailing: c.trailing,
        }),
        _ => Err(Refused::Board),
    }
}

fn get<'a>(keys: &'a [(String, Json)], key: &str) -> Option<&'a Json> {
    keys.iter().find(|(k, _)| k == key).map(|(_, v)| v)
}

/// What the three-way rule keeps of one unit: the value (none when it is
/// deleted), and whose change it is (none when it is the base's).
type Kept<'a> = (Option<&'a Json>, Option<Origin>);

/// One unit by the three-way rule; `Err` when both sides changed it apart.
fn three<'a>(
    b: Option<&'a Json>,
    h: Option<&'a Json>,
    t: Option<&'a Json>,
) -> Result<Kept<'a>, Refused> {
    if h == b {
        Ok((t, (t != b).then_some(Origin::There)))
    } else if t == b {
        Ok((h, Some(Origin::Here)))
    } else if h == t {
        Ok((h, Some(Origin::Both)))
    } else {
        Err(Refused::Element)
    }
}

fn id_of(item: &Json) -> Option<&str> {
    item.get("id").and_then(Json::as_str)
}

/// The elements of an array by their id, which each must have, once.
fn by_id(items: &[Json]) -> Result<HashMap<&str, &Json>, Refused> {
    if items.len() > MAX_BLOCKS {
        return Err(Refused::TooManyBlocks);
    }
    let mut out = HashMap::with_capacity(items.len());
    for item in items {
        let id = id_of(item).ok_or(Refused::Board)?;
        if !matches!(item, Json::Object(_)) || out.insert(id, item).is_some() {
            return Err(Refused::Board);
        }
    }
    Ok(out)
}

fn as_items(v: &Json) -> Option<&[Json]> {
    match v {
        Json::Array(items) => Some(items),
        _ => None,
    }
}

/// Units changed by this device's side alone, and by the server's.
#[derive(Default)]
struct Counts {
    here: usize,
    there: usize,
}

impl Counts {
    fn add(&mut self, o: Option<Origin>) {
        match o {
            Some(Origin::Here) => self.here += 1,
            Some(Origin::There) => self.there += 1,
            _ => {}
        }
    }
}

type Items = Vec<(Json, Option<Origin>)>;

/// One array merged by id: the server's order, this device's new elements
/// after it.
fn elements(
    base: &[Json],
    here: &[Json],
    there: &[Json],
    n: &mut Counts,
) -> Result<Items, Refused> {
    let (bm, hm, tm) = (by_id(base)?, by_id(here)?, by_id(there)?);
    let mut out = Vec::new();
    for t in there {
        let id = id_of(t).unwrap_or_default();
        let (taken, origin) = three(bm.get(id).copied(), hm.get(id).copied(), Some(t))?;
        // Kept, or deleted here and unchanged there.
        n.add(origin);
        if let Some(v) = taken {
            out.push((v.clone(), origin));
        }
    }
    // Deleted there: gone, unless this device changed it.
    for (id, b) in &bm {
        if !tm.contains_key(id) {
            n.add(three(Some(b), hm.get(id).copied(), None)?.1);
        }
    }
    for h in here {
        let id = id_of(h).unwrap_or_default();
        if !bm.contains_key(id) && !tm.contains_key(id) {
            n.here += 1;
            out.push((h.clone(), Some(Origin::Here)));
        }
    }
    Ok(out)
}

/// An object's entries, a missing one (the base's) being empty; none for a
/// value that is not an object.
fn as_entries(v: Option<&Json>) -> Option<&[(String, Json)]> {
    match v {
        None => Some(&[]),
        Some(Json::Object(keys)) => Some(keys),
        Some(_) => None,
    }
}

/// Verso's own `verso` key merged key by key, its `drawing` by element id;
/// the result is one unit, marked by who changed anything inside it.
fn verso(
    b: &[(String, Json)],
    h: &[(String, Json)],
    t: &[(String, Json)],
    n: &mut Counts,
) -> Result<Unit, Refused> {
    let mut m = Counts::default();
    let mut order: Vec<&str> = t.iter().map(|(k, _)| k.as_str()).collect();
    let mut known: HashSet<&str> = order.iter().copied().collect();
    for (k, _) in b.iter().chain(h) {
        if known.insert(k) {
            order.push(k);
        }
    }
    let mut keys = Vec::new();
    for key in order {
        let (bv, hv, tv) = (get(b, key), get(h, key), get(t, key));
        let base_items = bv.map_or(Some(&[][..]), as_items);
        let sides = (base_items, hv.and_then(as_items), tv.and_then(as_items));
        if let (true, (Some(ba), Some(ha), Some(ta))) = (key == "drawing", sides) {
            let items = elements(ba, ha, ta, &mut m)?;
            let all = items.into_iter().map(|(v, _)| v).collect();
            keys.push((key.to_owned(), Json::Array(all)));
            continue;
        }
        let (taken, o) = three(bv, hv, tv)?;
        m.add(o);
        if let Some(v) = taken {
            keys.push((key.to_owned(), v.clone()));
        }
    }
    let origin = match (m.here > 0, m.there > 0) {
        (true, false) => Some(Origin::Here),
        (false, true) => Some(Origin::There),
        _ => None,
    };
    n.here += m.here;
    n.there += m.there;
    Ok(Unit::Whole(Json::Object(keys), origin))
}

/// A top-level key of the result.
enum Unit {
    Whole(Json, Option<Origin>),
    Items(Items),
}

impl Unit {
    fn json(&self) -> Json {
        match self {
            Self::Whole(v, _) => v.clone(),
            Self::Items(items) => Json::Array(items.iter().map(|(v, _)| v.clone()).collect()),
        }
    }
}

/// The result's text, written piece by piece, and where each changed
/// element or key sits in it.
#[derive(Default)]
struct Out {
    text: String,
    marks: Vec<Mark>,
}

impl Out {
    fn put(&mut self, piece: &str, origin: Option<Origin>) {
        let start = self.text.len();
        self.text.push_str(piece);
        if let Some(origin) = origin {
            self.marks.push(Mark {
                start,
                end: self.text.len(),
                origin,
            });
        }
    }
}

/// The result in Obsidian's layout, as `Canvas::write` lays out the root.
fn write(units: &[(String, Unit)], trailing: &str) -> Out {
    let mut out = Out::default();
    let jsons: Vec<Json> = units.iter().map(|(_, u)| u.json()).collect();
    let one_line = jsons.iter().all(canvas::is_scalar);
    out.put(if one_line { "{" } else { "{\n" }, None);
    for (i, ((key, unit), v)) in units.iter().zip(&jsons).enumerate() {
        if one_line && i > 0 {
            out.put(",", None);
        }
        if !one_line {
            out.put("\t", None);
        }
        match unit {
            Unit::Items(items) if !items.is_empty() => {
                out.put(&format!("{}:[\n", canvas::quoted(key)), None);
                for (j, (item, origin)) in items.iter().enumerate() {
                    out.put("\t\t", None);
                    out.put(&canvas::write_value(item, 2), *origin);
                    out.put(if j + 1 < items.len() { ",\n" } else { "\n" }, None);
                }
                out.put("\t]", None);
            }
            Unit::Items(_) => out.put(&format!("{}:[]", canvas::quoted(key)), None),
            Unit::Whole(_, origin) => out.put(
                &format!("{}:{}", canvas::quoted(key), canvas::write_value(v, 1)),
                *origin,
            ),
        }
        if !one_line {
            out.put(if i + 1 < units.len() { ",\n" } else { "\n" }, None);
        }
    }
    out.put("}", None);
    out.put(trailing, None);
    out
}

/// `base`, this device's board (`here`) and the server's (`there`) merged
/// by element, or why not — then the conflict's copy, as before.
pub(super) fn merge(base: &[u8], here: &[u8], there: &[u8]) -> Result<Merged, Refused> {
    let (b, h, t) = (read(base)?, read(here)?, read(there)?);
    let mut n = Counts::default();
    // The server's keys in its order, then this device's new ones.
    let mut order: Vec<&str> = t.keys.iter().map(|(k, _)| k.as_str()).collect();
    let mut known: HashSet<&str> = order.iter().copied().collect();
    for (k, _) in b.keys.iter().chain(&h.keys) {
        if known.insert(k) {
            order.push(k);
        }
    }
    let mut units = Vec::new();
    for key in order {
        let (bv, hv, tv) = (get(&b.keys, key), get(&h.keys, key), get(&t.keys, key));
        let base_items = bv.map_or(Some(&[][..]), as_items);
        let sides = (base_items, hv.and_then(as_items), tv.and_then(as_items));
        if let (true, (Some(ba), Some(ha), Some(ta))) = (BY_ID.contains(&key), sides) {
            units.push((key.to_owned(), Unit::Items(elements(ba, ha, ta, &mut n)?)));
            continue;
        }
        let objs = (as_entries(bv), hv.and_then(|v| as_entries(Some(v))));
        if let (true, (Some(be), Some(he)), Some(te)) =
            (key == "verso", objs, tv.and_then(|v| as_entries(Some(v))))
        {
            units.push((key.to_owned(), verso(be, he, te, &mut n)?));
            continue;
        }
        // Kept, or deleted by the side that changed it.
        let (taken, o) = three(bv, hv, tv)?;
        n.add(o);
        if let Some(v) = taken {
            units.push((key.to_owned(), Unit::Whole(v.clone(), o)));
        }
    }
    let trailing = if h.trailing == b.trailing {
        t.trailing
    } else {
        h.trailing
    };
    let out = write(&units, &trailing);
    // The board's own writer gives the same text, and it reads again.
    let root = Json::Object(units.iter().map(|(k, u)| (k.clone(), u.json())).collect());
    let written = Canvas {
        root,
        trailing: trailing.clone(),
    }
    .write();
    if written != out.text || Canvas::parse(&out.text).is_err() {
        return Err(Refused::Unsplit);
    }
    Ok(Merged {
        bytes: out.text.into_bytes(),
        here: n.here,
        there: n.there,
        conflicts: 0,
        marks: out.marks,
    })
}
