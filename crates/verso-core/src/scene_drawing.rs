// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A drawn frame made a scene, with fog and vision (ADR 0121, the
//! maintainer's decision of 2026-11-19: *"pq não posso transformar um
//! quadro da ferramenta de quadro em uma cena? deveria ser possível"*).
//! Pure: JSON in, answers out.
//!
//! A scene the game master's window marks drawn (`verso.scene.drawn`, a
//! key no player is served) that names no map picture (`verso.scene.map`)
//! is a **drawn scene**: its map is the drawing inside its frame. The mark
//! is his window's (made of a frame with no picture, or given fog or vision
//! with none), never read from the absence of a map alone: a player's
//! projection cuts `map` too, and the projection of a projection must be
//! itself. A scene with no mark is judged element by element (Q13), as
//! before — never served more. Under fog a player is
//! served that drawing only as tiles, masked as a picture map's are
//! (`fog_tiles`): the game master's window renders the frame's drawing and
//! cuts it; the vectors themselves are never served to her
//! ([`withheld`], read by `board_fog::Fogs::hides` on every projection path).
//!
//! - [`is_drawn`]: whether a scene record is marked drawn and names no map.
//! - [`is_drawing`]: whether an element is a stroke, shape, line, arrow or
//!   text of the drawing (not a card, a token, a pin, an edge, a fog item,
//!   an area, nor a player's annotation, each served by its own rule).
//! - [`withheld`]: whether a player is not served the element for a fogged
//!   drawn scene of box `rect`: a drawing element meeting the box.
//! - [`stamp`]: what the drawing of a scene is now, as the server reads the
//!   board — the name its tiles are kept and served by. Any change of an
//!   element in or near the frame, or of the frame's box, makes another
//!   stamp, so tiles of an older drawing are never served (fails closed: a
//!   thing moved out of a lit room is not shown where it was).

use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::board_fog::{Rect, Shape, place_of, rect_of, shape_of};

/// What the stamp reads round the frame (board units): an element near its
/// edge counts, so a change of one the window's bake may reach is never
/// missed.
pub const STAMP_MARGIN: f64 = 64.0;

/// The keys of an element that change with every edit but not its look.
const NOISE: [&str; 5] = ["version", "versionNonce", "updated", "index", "isDeleted"];

/// What the stamp's form is: another form, another stamp.
const FORM: &str = "verso-drawn-scene-1";

/// The scene record's key that marks it drawn.
pub const DRAWN: &str = "drawn";

/// Whether the scene record `scene` (`verso.scene`) is a drawn scene:
/// marked [`DRAWN`] (`true`), naming no map picture.
#[must_use]
pub fn is_drawn(scene: &Value) -> bool {
    scene.get(DRAWN).and_then(Value::as_bool) == Some(true)
        && scene
            .get("map")
            .and_then(Value::as_str)
            .is_none_or(str::is_empty)
}

/// Whether the element is deleted.
fn deleted(v: &Value) -> bool {
    v.get("isDeleted").and_then(Value::as_bool) == Some(true)
}

/// Whether `v` is a canvas node as a file holds it (not wrapped in an
/// element): a file, link or group node, or a text node (a drawn text
/// carries its font size; a card's text does not).
fn raw_node(v: &Value) -> bool {
    match v.get("type").and_then(Value::as_str) {
        Some("file" | "link" | "group") => true,
        Some("text") => v.get("fontSize").is_none(),
        _ => false,
    }
}

/// Whether the element is part of a drawing: drawn (no canvas item: not a
/// card, a token, a pin, a scene nor an edge), not a fog item, not an area,
/// not a player's annotation. An element of an unknown kind is drawn
/// (fails closed: withheld under a drawn scene's fog).
#[must_use]
pub fn is_drawing(v: &Value) -> bool {
    // Read with plain lookups, not paths: the stamp asks it of every
    // element of the board. The same keys as `board_fog::is_item`,
    // `board_area::is_area` and `board_vision::is_annotation` read on a
    // drawn element (the tests hold them together).
    let data = v.get("customData");
    if data.and_then(|d| d.get("canvas")).is_some() || raw_node(v) {
        return false;
    }
    let theirs = data.and_then(|d| d.get("verso"));
    let own = v.get("verso");
    let has =
        |k: &str| theirs.and_then(|x| x.get(k)).is_some() || own.and_then(|x| x.get(k)).is_some();
    let by = |x: Option<&Value>| {
        x.and_then(|x| x.get(crate::canvas_keys::AUTHOR))
            .is_some_and(|b| !b.is_null())
    };
    !has("fog") && theirs.and_then(|x| x.get("area")).is_none() && !by(theirs) && !by(own)
}

/// Whether the shape (its bounds) meets the box `r`, its border included: an
/// element crossing it belongs to the scene (Q13's border rule). No shape (no
/// place) meets every box (fails closed).
fn meets(shape: Option<&Shape>, r: &Rect) -> bool {
    let Some(shape) = shape else {
        return true;
    };
    let b = shape.bounds();
    b[2] >= r[0] && b[0] <= r[2] && b[3] >= r[1] && b[1] <= r[3]
}

/// Whether the element may reach the box `r` grown by `margin`, read from
/// its place alone (no shape made: the stamp reads every element of the
/// board): a line's points lie within its width and height of its corner
/// either way, so the box is that wide each side. No place: near (fails
/// closed).
fn near(v: &Value, r: &Rect, margin: f64) -> bool {
    let Some(p) = place_of(v) else {
        return true;
    };
    let (w, h) = (p[2].abs(), p[3].abs());
    p[0] + w >= r[0] - margin
        && p[0] - w <= r[2] + margin
        && p[1] + h >= r[1] - margin
        && p[1] - h <= r[3] + margin
}

/// Whether a player is not served the element `v` for a fogged drawn scene
/// of box `rect`: a live element of the drawing ([`is_drawing`]) that meets
/// the box. She is served the drawing as masked tiles instead.
#[must_use]
pub fn withheld(v: &Value, rect: &Rect) -> bool {
    withheld_shaped(v, shape_of(v).as_ref(), rect)
}

/// [`withheld`] with the element's shape already made (the projection makes
/// it once for every test of an element).
#[must_use]
pub fn withheld_shaped(v: &Value, shape: Option<&Shape>, rect: &Rect) -> bool {
    !deleted(v) && is_drawing(v) && meets(shape, rect)
}

/// An element written for the stamp as it reads it: its keys in order, but
/// the noise; a number in one form (40 and 40.0 alike). Written into one
/// buffer and digested once per element, never copied as JSON (measured: a
/// copy of each element cost 12 ms a stamp on a 4,400-element dungeon).
fn feed(out: &mut Vec<u8>, v: &Value, top: bool) {
    match v {
        Value::Object(o) => {
            let mut keys: Vec<&String> = o.keys().collect();
            keys.sort_unstable();
            out.push(b'{');
            for k in keys {
                if top && NOISE.contains(&k.as_str()) {
                    continue;
                }
                if let Some(x) = o.get(k) {
                    out.extend_from_slice(&k.len().to_le_bytes());
                    out.extend_from_slice(k.as_bytes());
                    feed(out, x, false);
                }
            }
            out.push(b'}');
        }
        Value::Array(a) => {
            out.push(b'[');
            for x in a {
                feed(out, x, false);
            }
            out.push(b']');
        }
        Value::String(t) => {
            out.push(b'"');
            out.extend_from_slice(&t.len().to_le_bytes());
            out.extend_from_slice(t.as_bytes());
        }
        Value::Number(n) => {
            out.push(b'#');
            out.extend_from_slice(&n.as_f64().unwrap_or(f64::NAN).to_bits().to_le_bytes());
        }
        Value::Bool(b) => out.push(if *b { b't' } else { b'f' }),
        Value::Null => out.push(b'n'),
    }
}

/// The stamp of the drawing of scene `scene` among `els` (an element's id
/// and its JSON: a room's elements, or a file's nodes and drawn elements):
/// the frame's box and every live drawing element meeting the frame (with
/// [`STAMP_MARGIN`]), in the order of their ids. `None` when `scene` is no
/// scene with a place.
#[must_use]
pub fn stamp<'a>(els: impl Iterator<Item = (&'a str, &'a Value)>, scene: &str) -> Option<String> {
    let mut frame: Option<[f64; 4]> = None;
    let mut parts: Vec<(&str, &Value)> = Vec::new();
    for (id, v) in els {
        if id == scene {
            let node = v.pointer("/customData/canvas").unwrap_or(v);
            if node.get("verso").and_then(|x| x.get("scene")).is_some() {
                frame = place_of(v);
            }
            continue;
        }
        if !deleted(v) && is_drawing(v) {
            parts.push((id, v));
        }
    }
    let p = frame?;
    let r = rect_of(p);
    parts.retain(|(_, v)| near(v, &r, STAMP_MARGIN));
    parts.sort_by(|a, b| a.0.cmp(b.0));
    let mut h = Sha256::new();
    h.update(FORM.as_bytes());
    h.update(format!("\0{:.3}\0{:.3}\0{:.3}\0{:.3}\0", r[0], r[1], r[2], r[3]).as_bytes());
    let mut buf: Vec<u8> = Vec::with_capacity(1024);
    for (id, v) in parts {
        buf.clear();
        buf.extend_from_slice(&id.len().to_le_bytes());
        buf.extend_from_slice(id.as_bytes());
        feed(&mut buf, v, true);
        // Each element by a fast 64-bit digest, the digests by SHA-256:
        // SHA-256 over every element's bytes cost 4 ms of the 5 ms a stamp
        // took on a 4,400-element dungeon (measured on the Mac, whose sha2
        // has no hardware path). The stamp only tells one drawing from the
        // next (the game master's own elements; a player's are not read),
        // so a 64-bit digest an element is ample.
        let mut one = std::hash::DefaultHasher::new();
        std::hash::Hasher::write(&mut one, &buf);
        h.update(std::hash::Hasher::finish(&one).to_le_bytes());
    }
    Some(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

#[cfg(test)]
#[path = "scene_drawing_tests.rs"]
mod tests;
