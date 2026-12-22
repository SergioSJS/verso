// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Players' annotations inside a scene (ADR 0121 steps T10b and T10c,
//! Status item 17, decided 2026-11-17). Pure: entries and boards in,
//! answers out.
//!
//! Inside a scene a table player — one who edits the board, and one who
//! only sees it (T10c) — may **add** a drawing (a free stroke, a rectangle,
//! an ellipse, a diamond, an arrow, a line), a text, and a note's card;
//! each keeps its **author**, the account id the server stamps from the
//! session ([`stamp_puts`]; `canvas_keys::AUTHOR`, never served to a
//! player, never taken from a window). **The players' annotations are free
//! among the table's players who edit the board** (T10c): any of them
//! changes, moves or deletes any of them; **one who only sees the board
//! changes or deletes only her own** (the maintainer, 2026-11-21, ADR 0124
//! fork 3: [`NOT_HER_OWN`], `Annotator::own_only`), judged by the author
//! stamped here. The author tells a player's annotation from the game
//! master's item, and a reader's own from another's. The game master and a
//! co-game-master are in the board's whole room and are not judged.
//! Everything else inside a scene stays refused to a player: the map,
//! walls, tokens (beyond her own token's move, T10), the game master's
//! items. Refused while the scene is paused (item 20, said before this is
//! asked), and as before T10b while the game master has switched "Players
//! may annotate here" off (`canvas_scene::annotates`).
//!
//! | Write path | Here |
//! |---|---|
//! | The room: a put or a deletion inside a scene | [`judge`], from `board_sight::check_with`; the puts taken are stamped by [`stamp_puts`] |
//! | The file a player's window made (`collab_canvas`, the game master away) | [`file_annotations`]: inside a scene the file takes only what the room took, the room's own version (its author with it) |
//! | A window that only sees the board | its room edits: [`reader_annotates`] lets through only a put that lies in a scene, of an element new or lying there (`reader_may`), then [`judge`] as anyone's, and only of her own annotations (`own_only`); its file: [`lay_annotations`] on the disk's (`lay_moves`), which takes only what the room took |
//! | An offline device's queued edit | the room's path, judged when it arrives (the pause, the switch of that moment) |
//! | `write_text`, `write_board`, `sync_put`, `history_restore` by a player | refused whole, as before (ADR 0113 H) |

use std::cell::RefCell;
use std::collections::BTreeSet;

use serde_json::Value;
use verso_core::canvas_keys::AUTHOR;

use crate::board_sight::{Entries, latest_of, node};

/// Why a player's change of something inside a scene that no player added
/// is refused (ADR 0121 T10c): the map, a wall, the game master's drawing.
/// Never whose it is: inside a scene all that is not the players' is the
/// game master's anyway.
pub const NOT_PLAYERS: &str =
    "not the players': inside a scene players change only what players added";

/// Why the change or deletion of another's annotation by one who only sees
/// the board is refused (the maintainer, 2026-11-21: her eraser takes only
/// her own strokes, on the server too; ADR 0124 fork 3). Never whose it is.
pub const NOT_HER_OWN: &str =
    "only your own: one who only sees the board changes or deletes only what she put there";

/// Why a player's put of anything but a drawing, a text or a note's card
/// inside a scene is refused (a picture, a link, a group, an edge, a pin).
pub const NOT_AN_ANNOTATION: &str =
    "not an annotation: inside a scene a player adds only a drawing, a text or a note's card";

/// Why the change of the words of a text card by one who only sees the
/// board is refused when the card holds words she is not shown (a secret
/// block, a link to a note hidden from her: ADR 0087 item 5,
/// `campaign_serve::reader_card_text`; ADR 0121 T10c, `reader_texts`).
pub const HELD_WORDS: &str =
    "a text card holds words you are not shown: you move it, its words stay";

/// Why a table player's change of an area someone else placed is refused
/// (ADR 0121 item 3, the maintainer's answer 1 of 2026-11-19: each person
/// changes or deletes only her own; the game master any, unjudged here).
pub const NOT_YOUR_AREA: &str =
    "not your area: only who placed an area, or the game master, changes it";

/// Why a table player's area that names another as its author is refused:
/// `who` is her own name, as the server knows it.
pub const NOT_YOUR_NAME: &str = "an area in another's name: it says who placed it";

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
pub(crate) fn stamp(v: &mut Value, account: &str) {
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
/// pause already said): refused with T10's words when a scene's switch is
/// off, [`NOT_PLAYERS`] when what is there lies in a scene and no player
/// added it (it has no author), [`NOT_HER_OWN`] when one who only sees the
/// board changes what another put, [`NOT_AN_ANNOTATION`] when what she puts
/// is no drawing, text or note's card. Any player's annotation is any table
/// player's to change who edits the board (T10c). `put` is `None` for a
/// deletion of an entry.
pub fn judge(
    room: &Entries,
    id: &str,
    put: Option<&Value>,
    (inside, scenes): (&[&str], &[(String, [f64; 4])]),
    who: &Annotator<'_>,
) -> Result<(), &'static str> {
    // An area (ADR 0121 item 3): its own rule, before the annotations'.
    if let Some(answer) = judge_area(room, id, put, (inside, scenes), who) {
        return answer;
    }
    if inside.iter().any(|s| !open(room, s)) {
        return Err(crate::board_sight::INSIDE);
    }
    // What is there now, if it lies in a scene: only a player's annotation.
    if crate::board_scene::scene_touched(room, id, None, scenes).is_some()
        && latest_of(room, id).as_ref().and_then(author_of).is_none()
    {
        return Err(NOT_PLAYERS);
    }
    // One who only sees the board: only what she put (a new element has no
    // entry yet: hers once taken, stamped by `stamp_puts`).
    if who.own_only
        && latest_of(room, id)
            .as_ref()
            .is_some_and(|w| author_of(w) != Some(who.account))
    {
        return Err(NOT_HER_OWN);
    }
    match put {
        Some(v) if !is_annotation(v) => Err(NOT_AN_ANNOTATION),
        _ => Ok(()),
    }
}

/// A table player's put or deletion of an area inside a scene (ADR 0121
/// item 3, amended 2026-11-20; the maintainer's answers of 2026-11-19), the
/// pause already said: `None` when neither what is there nor what she puts
/// is an area (the annotations' rule then). An area is not an annotation:
/// the switch "Players may annotate here" does not stop it (answer 6); one
/// who only sees the board places one too (answer 1); **each changes or
/// deletes only her own** — the author the server stamped, never served
/// ([`stamp_puts`]) — and what she puts is an area in its bounds
/// (`board_area::check`), of a drawn element, in her own name, lying in the
/// scene it names. No fog, no sight is asked: an area only marks, and is
/// drawn over them (answers 3 and 5).
fn judge_area(
    room: &Entries,
    id: &str,
    put: Option<&Value>,
    (inside, scenes): (&[&str], &[(String, [f64; 4])]),
    who: &Annotator<'_>,
) -> Option<Result<(), &'static str>> {
    use verso_core::board_area as area;
    let was = latest_of(room, id);
    let area_was = was.as_ref().is_some_and(area::is_area);
    let area_put = put.is_some_and(area::is_area);
    if !area_was && !area_put {
        return None;
    }
    if let Some(w) = &was
        && author_of(w) != Some(who.account)
    {
        return Some(Err(NOT_YOUR_AREA));
    }
    let Some(v) = put else {
        return Some(Ok(()));
    };
    let Some(a) = area::area_of(v) else {
        return Some(Err(area::NOT_AN_AREA));
    };
    if let Err(why) = area::check(a) {
        return Some(Err(why));
    }
    let drawn = v.pointer("/customData/canvas").is_none()
        && v.get("type")
            .and_then(Value::as_str)
            .is_some_and(|t| DRAWN.contains(&t) && t != "text");
    if !drawn || !area::scene_of(v).is_some_and(|s| inside.contains(&s)) {
        return Some(Err(area::NOT_AN_AREA));
    }
    // In her name: a new area, or a change of the name; her own area keeps
    // the name it was placed in (its author stamped says it is hers) after
    // she renames her account (Fable 2026-11-21 server M8).
    let kept = was
        .as_ref()
        .is_some_and(|w| area::who_of(w).is_some() && area::who_of(w) == area::who_of(v));
    if !kept && (who.name.is_none() || area::who_of(v) != who.name) {
        return Some(Err(NOT_YOUR_NAME));
    }
    // It lies in the scene it names (I1): its box meets that scene's.
    let lies = area::scene_of(v)
        .and_then(|s| scenes.iter().find(|(sid, _)| sid == s))
        .is_some_and(|(_, b)| crate::board_scene::box_meets(v, b));
    if !lies {
        return Some(Err(area::NOT_AN_AREA));
    }
    Some(Ok(()))
}

/// Whether a put of a window that only sees the board (`reader_may`, ADR
/// 0121 T10c) is one the annotation judge is asked of: what it puts lies in
/// a scene, and the element is new to the room or its latest entry lies in
/// a scene too. Never one outside every scene, nor one brought in from
/// outside or taken out: outside a scene she changes nothing. [`judge`]
/// then says whether it is taken (the switch, a player's, the kind), as
/// for anyone.
#[must_use]
pub fn reader_annotates(
    room: &Entries,
    key: &str,
    json: &str,
    scenes: &[(String, [f64; 4])],
) -> bool {
    let Some((id, _, _)) = crate::board_sight::key_of(key) else {
        return false;
    };
    let Ok(v) = serde_json::from_str::<Value>(json) else {
        return false;
    };
    let inside = |e: &Value| crate::board_scene::in_scene(e, scenes);
    inside(&v) && latest_of(room, id).is_none_or(|was| inside(&was))
}

/// Who annotates, to the room's check (`board_sight::check_with`): the
/// table player's account (a new annotation's author), and the ids the
/// check took as annotations ([`judge`] said yes to a put), for
/// [`stamp_puts`].
pub struct Annotator<'a> {
    pub account: &'a str,
    /// Her name as the server knows it: an area's `who` must be it
    /// (`judge_area`); `None` (not known): no area of hers is taken.
    pub name: Option<&'a str>,
    /// Whether she only sees the board (a read-only shadow, ADR 0121 T2):
    /// she changes or deletes only her own annotations ([`NOT_HER_OWN`]).
    pub own_only: bool,
    pub taken: &'a RefCell<BTreeSet<String>>,
}

/// The puts of a table player's edit, taken, as the room keeps them: each
/// the check took as an annotation (`taken`, by id) that has no author yet
/// — a new one, or one she brought into a scene — stamped with `account`.
/// A player's annotation she changes (hers or another's, T10c) already has
/// its author laid back from the room (`board_sight::lay_back_puts`): it
/// keeps the one who added it. Nothing is read of the room: the check
/// already placed each put.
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
/// take. The ids so taken; any other change inside a scene is left for
/// `changes_inside_but` to refuse.
pub fn file_annotations(disk: &Value, out: &mut Value, room: &Entries) -> BTreeSet<String> {
    let found = annotations_changed(disk, out, room);
    lay_in(out, found)
}

/// [`file_annotations`] for a window that only sees the board (ADR 0121
/// T10c, `board_moves::lay_moves`): the changes are read from her file
/// (`theirs`, made of her projection) and laid, as the room has them, on
/// `out` — the disk's, with nothing else of hers. The ids so laid.
pub fn lay_annotations(
    disk: &Value,
    theirs: &Value,
    out: &mut Value,
    room: &Entries,
) -> BTreeSet<String> {
    let found = annotations_changed(disk, theirs, room);
    lay_in(out, found)
}

/// Every annotation of a player that `latest` holds — the newest entry of
/// each of the room's elements — laid in the file `out` as the room has it,
/// inside a scene (`board_moves::lay_room`): what no window's file needs to
/// carry. One the file already has is left as it is.
pub fn lay_room_annotations<'a>(out: &mut Value, latest: impl Iterator<Item = &'a str>) {
    let scenes = crate::board_scene::scenes_of_canvas(out);
    if scenes.is_empty() {
        return;
    }
    let cards = ids_of(out.get("nodes"));
    let drawn = ids_of(out.pointer("/verso/drawing"));
    let mut found: Vec<Found> = Vec::new();
    for json in latest.filter(|j| j.contains(AUTHOR)) {
        let Ok(e) = serde_json::from_str::<Value>(json) else {
            continue;
        };
        let Some(id) = e.get("id").and_then(Value::as_str) else {
            continue;
        };
        if author_of(&e).is_none() || !is_annotation(&e) {
            continue;
        }
        let card = node(&e).is_some();
        let list = if card { &cards } else { &drawn };
        let is = list.iter().find(|(i, _)| i == id).map(|(_, v)| v);
        let inside = |v: &Value| crate::board_scene::in_scene(v, &scenes);
        if !inside(&e) && !is.is_some_and(inside) {
            continue;
        }
        let deleted = e.get("isDeleted").and_then(Value::as_bool) == Some(true);
        let item = (!deleted).then(|| file_item(&e, is));
        let same = match (is, &item) {
            (None, None) => true,
            (Some(a), Some(b)) if card => crate::board_scene::alike_but(a, b, &["index"]),
            (Some(a), Some(b)) => ["version", "versionNonce"]
                .iter()
                .all(|k| a.get(k) == b.get(k)),
            _ => false,
        };
        if !same {
            let (top, inner) = if card {
                ("nodes", "")
            } else {
                ("verso", "drawing")
            };
            found.push((top, inner, id.to_owned(), item));
        }
    }
    lay_in(out, found);
}

/// One annotation of the room to lay in a file: the list it is kept in
/// (`nodes`, or `drawing` under `verso`), its id, and the room's version of
/// it as a file item (`None`: deleted).
type Found = (&'static str, &'static str, String, Option<Value>);

/// The annotations the file `now` changed from `disk` inside a scene whose
/// room entry is a player's ([`file_annotations`]), each as the room has it.
fn annotations_changed(disk: &Value, now: &Value, room: &Entries) -> Vec<Found> {
    let mut found = Vec::new();
    let scenes = crate::board_scene::scenes_of_canvas(disk);
    if scenes.is_empty() {
        return found;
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
        let is = read(now);
        let find = |l: &[(String, Value)], id: &str| {
            l.iter().find(|(i, _)| i == id).map(|(_, v)| v.clone())
        };
        let ids: BTreeSet<String> = was.iter().chain(&is).map(|(i, _)| i.clone()).collect();
        for id in ids {
            let (a, b) = (find(&was, &id), find(&is, &id));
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
            let item = (!deleted).then(|| file_item(&r, b.as_ref()));
            found.push((top, inner, id, item));
        }
    }
    found
}

/// `found` laid into `out`: each replaced, added or removed in its list
/// (made when the file had none: it dropped every one of them).
fn lay_in(out: &mut Value, found: Vec<Found>) -> BTreeSet<String> {
    let mut taken = BTreeSet::new();
    for (top, inner, id, item) in found {
        let Some(o) = out.as_object_mut() else {
            break;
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
        taken.insert(id);
    }
    taken
}

#[cfg(test)]
#[path = "board_annotate_tests.rs"]
mod tests;
