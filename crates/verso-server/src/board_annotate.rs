// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Players' annotations inside a scene (ADR 0121 step T10b, Status item 17,
//! decided 2026-11-17). Pure: entries and boards in, answers out.
//!
//! Inside a scene a table player who edits the board may **add** a drawing
//! (a free stroke, a rectangle, an ellipse, a diamond, an arrow, a line), a
//! text, and a note's card; each keeps its **author**, the account id the
//! server stamps from the session ([`stamp_puts`]; `canvas_keys::AUTHOR`,
//! never served to a player, never taken from a window). Only its author
//! changes or deletes it — and the game master and a co-game-master, who
//! are in the board's whole room and are not judged. Everything else inside
//! a scene stays refused to a player: the map, walls, tokens (beyond her own
//! token's move, T10), the game master's items, another player's
//! annotations. Refused while the scene is paused (item 20, said before
//! this is asked), and as before T10b while the game master has switched
//! "Players may annotate here" off (`canvas_scene::annotates`).
//!
//! | Write path | Here |
//! |---|---|
//! | The room: a put or a deletion inside a scene | [`judge`], from `board_sight::check_with`; the puts taken are stamped by [`stamp_puts`] |
//! | The file a player's window made (`collab_canvas`, the game master away) | [`file_annotations`]: inside a scene the file takes only what the room took, the room's own version (its author with it) |
//! | A window that only sees the board | nothing: its edits are only token moves (`reader_may`), its file only tokens' places (`lay_moves`) |
//! | An offline device's queued edit | the room's path, judged when it arrives (the pause, the switch, the author of that moment) |
//! | `write_text`, `write_board`, `sync_put`, `history_restore` by a player | refused whole, as before (ADR 0113 H) |

use std::cell::RefCell;
use std::collections::BTreeSet;

use serde_json::Value;
use verso_core::canvas_keys::AUTHOR;

use crate::board_sight::{Entries, latest_of, node};

/// Why a player's change of something inside a scene she did not add is
/// refused: never whose it is (the game master's, another player's).
pub const NOT_YOURS: &str = "not yours: inside a scene a player changes only what she added";

/// Why a player's put of anything but a drawing, a text or a note's card
/// inside a scene is refused (a picture, a link, a group, an edge, a pin).
pub const NOT_AN_ANNOTATION: &str =
    "not an annotation: inside a scene a player adds only a drawing, a text or a note's card";

/// The drawn elements a player may add inside a scene: Excalidraw's strokes,
/// shapes and text. Not a picture, a frame, an embed.
const DRAWN: [&str; 7] = [
    "freedraw",
    "rectangle",
    "ellipse",
    "diamond",
    "arrow",
    "line",
    "text",
];

/// The author the server stamped on a room's element: a card's
/// `verso.by` (in the node it carries), a drawn element's
/// `customData.verso.by`.
#[must_use]
pub fn author_of(v: &Value) -> Option<&str> {
    match node(v) {
        Some(n) => n.get("verso").and_then(|x| x.get(AUTHOR)),
        None => v.pointer("/customData/verso").and_then(|x| x.get(AUTHOR)),
    }
    .and_then(Value::as_str)
}

/// `v` with `account` as its author, where [`author_of`] reads it.
fn stamp(v: &mut Value, account: &str) {
    let at = if node(v).is_some() {
        v.pointer_mut("/customData/canvas")
    } else {
        let Some(m) = v.as_object_mut() else { return };
        let data = m
            .entry("customData")
            .or_insert_with(|| Value::Object(serde_json::Map::new()));
        if !data.is_object() {
            *data = Value::Object(serde_json::Map::new());
        }
        Some(data)
    };
    let Some(Value::Object(m)) = at else { return };
    let verso = m
        .entry("verso")
        .or_insert_with(|| Value::Object(serde_json::Map::new()));
    if !verso.is_object() {
        *verso = Value::Object(serde_json::Map::new());
    }
    if let Some(o) = verso.as_object_mut() {
        o.insert(AUTHOR.to_owned(), Value::from(account));
    }
}

/// Whether a room's element is one a player may add inside a scene: a drawn
/// stroke, shape or text (no canvas node of its own), a text card, or a
/// card of a note (a `.md` file; not a picture, a map, a pin, a token, a
/// scene).
#[must_use]
pub fn is_annotation(v: &Value) -> bool {
    let Some(kind) = v.get("type").and_then(Value::as_str) else {
        return false;
    };
    if v.pointer("/customData/canvas").is_some() {
        let Some(n) = node(v) else { return false };
        if kind != "embeddable"
            || verso_core::canvas_scene::is_scene_value(n)
            || verso_core::canvas_token::is_token_value(n)
            || n.get("fromNode").is_some()
        {
            return false;
        }
        let flag = |k: &str| n.pointer(&format!("/verso/{k}")).is_some();
        if flag("pin") || flag("map") || flag("secret") {
            return false;
        }
        return match n.get("type").and_then(Value::as_str) {
            Some("text") => true,
            Some("file") => n
                .get("file")
                .and_then(Value::as_str)
                .is_some_and(|f| f.to_ascii_lowercase().ends_with(".md")),
            _ => false,
        };
    }
    DRAWN.contains(&kind)
}

/// Whether the scene `scene` of the room lets players annotate (its latest
/// entry's `verso.scene.annotate`; a scene the room no longer holds is
/// closed: fails closed).
fn open(room: &Entries, scene: &str) -> bool {
    // The switch is rare: a scene none of whose entries says it is open
    // without its walls being read (a scene's entry is the board's heaviest).
    let of_it = |k: &String| crate::board_sight::key_of(k).is_some_and(|(i, _, _)| i == scene);
    let held = room.keys().any(of_it);
    let said = room
        .iter()
        .any(|(k, e)| of_it(k) && e.contains(verso_core::canvas_scene::ANNOTATE));
    if held && !said {
        return true;
    }
    latest_of(room, scene).is_some_and(|v| {
        node(&v).is_some_and(|n| {
            verso_core::canvas_scene::annotates(n.get("verso").and_then(|x| x.get("scene")))
        })
    })
}

/// A player's edit of the element `id` inside the scenes `inside` (the
/// pause already said), by `account`: refused with T10's words when a
/// scene's switch is off, [`NOT_YOURS`] when what is there lies in a scene
/// and is not hers, [`NOT_AN_ANNOTATION`] when what she puts is no
/// drawing, text or note's card. `put` is `None` for a deletion of an entry.
pub fn judge(
    room: &Entries,
    id: &str,
    put: Option<&Value>,
    (inside, scenes): (&[&str], &[(String, [f64; 4])]),
    account: &str,
) -> Result<(), &'static str> {
    if inside.iter().any(|s| !open(room, s)) {
        return Err(crate::board_sight::INSIDE);
    }
    // What is there now, if it lies in a scene: only its author's.
    if crate::board_scene::scene_touched(room, id, None, scenes).is_some()
        && latest_of(room, id).as_ref().and_then(author_of) != Some(account)
    {
        return Err(NOT_YOURS);
    }
    match put {
        Some(v) if !is_annotation(v) => Err(NOT_AN_ANNOTATION),
        _ => Ok(()),
    }
}

/// Who annotates, to the room's check (`board_sight::check_with`): the
/// account whose annotations are judged, and the ids the check took as
/// annotations of hers ([`judge`] said yes to a put), for [`stamp_puts`].
pub struct Annotator<'a> {
    pub account: &'a str,
    pub taken: &'a RefCell<BTreeSet<String>>,
}

/// The puts of a table player's edit, taken, as the room keeps them: each
/// the check took as an annotation (`taken`, by id) that has no author yet
/// — a new one, or one she brought into a scene — stamped with `account`.
/// Her own annotation already has it laid back from the room
/// (`board_sight::lay_back_puts`), and no other reaches here (the check
/// refused it). Nothing is read of the room: the check already placed each
/// put.
#[must_use]
pub fn stamp_puts(
    puts: Vec<(String, String)>,
    taken: &BTreeSet<String>,
    account: &str,
) -> Vec<(String, String)> {
    if taken.is_empty() {
        return puts;
    }
    puts.into_iter()
        .map(|(k, json)| {
            let ours = crate::board_sight::key_of(&k).is_some_and(|(id, _, _)| taken.contains(id));
            if !ours {
                return (k, json);
            }
            let Ok(mut v) = serde_json::from_str::<Value>(&json) else {
                return (k, json);
            };
            if author_of(&v).is_some() {
                return (k, json);
            }
            stamp(&mut v, account);
            (k, v.to_string())
        })
        .collect()
}

/// The file item a room's element makes: a card's node with the element's
/// box, a drawn element as it is (with the place among the cards the
/// window's file gave it, `under`).
fn file_item(room_el: &Value, theirs: Option<&Value>) -> Value {
    if let Some(n) = node(room_el) {
        let mut out = n.clone();
        for k in ["x", "y", "width", "height"] {
            if let Some(x) = room_el.get(k).and_then(Value::as_f64) {
                out[k] = Value::from(x.round());
            }
        }
        return out;
    }
    let mut out = room_el.clone();
    if let (Some(m), Some(under)) = (out.as_object_mut(), theirs.and_then(|t| t.get("under"))) {
        m.insert("under".to_owned(), under.clone());
    }
    out
}

fn ids_of(list: Option<&Value>) -> Vec<(String, Value)> {
    list.and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|v| Some((v.get("id")?.as_str()?.to_owned(), v.clone())))
        .collect()
}

/// The annotations a player's file (`out`, laid over `disk`) changed inside
/// a scene that the room took (ADR 0121 T10b): for each card or drawn
/// element whose file version differs from the disk's and lies in a scene,
/// when the room's latest entry of it is a player's annotation (it has an
/// author: the room judged it and stamped it), `out` is given **the room's
/// version** of it — or loses it, when the room's is deleted — never the
/// window's: a window cannot write through the file what the room did not
/// take, nor change another's annotation there. The ids so taken; any
/// other change inside a scene is left for `changes_inside_but` to refuse.
pub fn file_annotations(disk: &Value, out: &mut Value, room: &Entries) -> BTreeSet<String> {
    let mut taken = BTreeSet::new();
    let scenes = crate::board_scene::scenes_of_canvas(disk);
    if scenes.is_empty() {
        return taken;
    }
    for (top, inner) in [("nodes", ""), ("verso", "drawing")] {
        let read = |c: &Value| {
            if inner.is_empty() {
                ids_of(c.get(top))
            } else {
                ids_of(c.get(top).and_then(|t| t.get(inner)))
            }
        };
        let was = read(disk);
        let now = read(out);
        let find = |l: &[(String, Value)], id: &str| {
            l.iter().find(|(i, _)| i == id).map(|(_, v)| v.clone())
        };
        let ids: BTreeSet<String> = was.iter().chain(&now).map(|(i, _)| i.clone()).collect();
        let mut replace: Vec<(String, Option<Value>)> = Vec::new();
        for id in ids {
            let (a, b) = (find(&was, &id), find(&now, &id));
            if let (Some(a), Some(b)) = (&a, &b)
                && crate::board_scene::alike_but(a, b, &["index"])
            {
                continue;
            }
            let inside = [&a, &b]
                .into_iter()
                .flatten()
                .any(|v| crate::board_scene::in_scene(v, &scenes));
            if !inside {
                continue;
            }
            let Some(r) = latest_of(room, &id) else {
                continue;
            };
            if author_of(&r).is_none() || !is_annotation(&r) {
                continue;
            }
            let deleted = r.get("isDeleted").and_then(Value::as_bool) == Some(true);
            replace.push((id.clone(), (!deleted).then(|| file_item(&r, b.as_ref()))));
            taken.insert(id);
        }
        if replace.is_empty() {
            continue;
        }
        // The list the file keeps them in, made when the window's file had
        // none (it dropped every one of them).
        let Some(o) = out.as_object_mut() else {
            continue;
        };
        let holder = o.entry(top).or_insert_with(|| Value::Array(Vec::new()));
        let list = if inner.is_empty() {
            Some(holder)
        } else {
            holder
                .as_object_mut()
                .map(|t| t.entry(inner).or_insert_with(|| Value::Array(Vec::new())))
        };
        let Some(Value::Array(items)) = list else {
            continue;
        };
        for (id, item) in replace {
            let at = items
                .iter()
                .position(|v| v.get("id").and_then(Value::as_str) == Some(id.as_str()));
            match (at, item) {
                (Some(i), Some(v)) => items[i] = v,
                (Some(i), None) => {
                    items.remove(i);
                }
                (None, Some(v)) => items.push(v),
                (None, None) => {}
            }
        }
    }
    taken
}

#[cfg(test)]
#[path = "board_annotate_tests.rs"]
mod tests;
