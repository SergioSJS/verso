// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a player who edits a board sees of its room (ADR 0113 section H,
//! step S7). Pure: entries in, entries out, no IO, no Yjs.
//!
//! A board's room keeps its elements in one map, an entry per element and
//! version (`collab_board.rs`). A player who edits the board is told only
//! the elements they see, each element as one of three:
//!
//! - **Open**: the element as it is, a card of a file they see, a text
//!   card (whoever edits sees its secret blocks, ADR 0087 item 5), a
//!   drawing;
//! - **Locked**: a card of a file they do not see, as a marker with the
//!   **same id**, its place and its size, and the words every veiled card
//!   has — never the file's path, its name, its colour, its text;
//! - **Gone**: nothing at all, not even a tombstone — a secret pin (ADR
//!   0090 item 5) and what belongs to it: the edges that touch it, the
//!   drawn elements bound to it, in it or grouped only with secret pins;
//!   and a drawn element secret itself (`canvas_secret::drawn_is_secret`:
//!   marked so, or the secret door of an imported dungeon, ADR 0120) with
//!   what is bound to it — its groups hide nothing else.
//!
//! The file a player is served keeps only the keys a reader's projection
//! keeps (`canvas_secret::PUBLIC_KEYS`, `PUBLIC_VERSO_KEYS`): an allowlist,
//! so `verso.walls` and any key Verso does not know never reach a player
//! (fix of 2026-11-15). So does each node, edge and drawn element, in the
//! file and in the room: only the keys `verso_core::canvas_keys` classes
//! and JSON Canvas's own (ADR 0121 T0's second half, decided 2026-11-16) —
//! another program's data on a card, a later Verso's key, is the game
//! master's. A player's edit that brings such a key is refused
//! ([`check`], [`lay_over`]: a token, a teleport point, walls, a key
//! nobody knows); what the game master wrote there and the player was
//! never shown is laid back on their honest edit ([`lay_back_puts`]). A
//! scene's `verso.scene` (ADR 0121 T1) is served only through its own
//! sub-allowlist (`verso_core::canvas_scene`), in the file and in the room
//! alike; and a scene is the game master's: a player's edit of the scene
//! node, or of anything inside its box, is refused (`board_scene`). A token
//! (ADR 0121 T4) is served as `verso_core::board_sight` says — its face
//! alone when its note is hidden from the player — and is the game
//! master's: a player's put that makes, changes, moves or deletes one is
//! refused ([`check`], [`lay_over`]).
//!
//! The same function answers the other way: [`check`] judges an edit of the
//! player's — a set of entries put and removed — against what they see,
//! and refuses any that touches an id they do not see, makes a secret pin
//! or a locked card, or changes what another element is to them.

use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};
pub use verso_core::board_sight::*;

/// What a player is served of a board that cannot be cut: nothing.
const EMPTY: &str = "{\"nodes\":[],\"edges\":[]}\n";

/// The board file `text` as the player's cut reads it, or `None` when the
/// cut cannot be trusted with it (fails closed): not a canvas, not an
/// object, or an object in it writes a key twice. Of a key written twice
/// serde keeps the last, as the game master's window does when it draws
/// the file into the room, and a reader's projection counts both
/// (`canvas_secret`): `"verso":{"secret":true},"verso":{}` is a secret pin
/// to one and an open card to the other. Such a file is served a player as
/// an empty board, its room is not theirs to join, and no save of theirs is
/// laid over it, until it is written once without (fix of 2026-11-15).
#[must_use]
pub fn player_reads(text: &str) -> Option<Value> {
    let canvas = verso_core::canvas::Canvas::parse(text).ok()?;
    if canvas.root.writes_a_key_twice() {
        return None;
    }
    serde_json::from_str::<Value>(text)
        .ok()
        .filter(Value::is_object)
}

/// Whether the board file `text` is a canvas that writes a key twice in
/// some object (see [`player_reads`]).
#[must_use]
pub fn writes_a_key_twice(text: &str) -> bool {
    verso_core::canvas::Canvas::parse(text).is_ok_and(|c| c.root.writes_a_key_twice())
}

/// The text of the board file `whole` as a player who edits it is served it:
/// [`shape_canvas`], laid over the file in its own layout (every token that
/// did not change kept). Fails closed: a file the cut cannot read
/// ([`player_reads`]) is served as an empty board.
#[must_use]
pub fn shaped_text(whole: &str, lock: &dyn Fn(&str) -> Option<String>) -> String {
    shaped_text_own(whole, lock, &|_| false, None)
}

/// [`shaped_text`] for a player whose own tokens the fog never hides
/// (`own`, ADR 0121 T11a), a token's picture whose file is locked to her by
/// its name when she is a player of `veil`'s table (`faces`).
#[must_use]
pub fn shaped_text_own(
    whole: &str,
    lock: &dyn Fn(&str) -> Option<String>,
    own: &dyn Fn(&str) -> bool,
    veil: Option<&crate::campaign::Veil>,
) -> String {
    use verso_core::canvas::Canvas;
    let (Ok(canvas), Some(value)) = (Canvas::parse(whole), player_reads(whole)) else {
        return EMPTY.to_owned();
    };
    let mut shaped = shape_canvas_own(&value, lock, own);
    let mut told = crate::faces::Told::new();
    crate::faces::canvas_out(veil, &|f| lock(f).is_some(), &mut shaped, &mut told);
    laid_over(&canvas, &shaped)
}

/// [`shaped_text`] for a canvas already shaped: `shaped` is
/// `shape_canvas(whole)` for the `lock` of the asker, the board judged once.
#[must_use]
pub fn shaped_text_from(whole: &str, shaped: &Value) -> String {
    match verso_core::canvas::Canvas::parse(whole) {
        Ok(canvas) if !canvas.root.writes_a_key_twice() => laid_over(&canvas, shaped),
        _ => EMPTY.to_owned(),
    }
}

fn laid_over(canvas: &verso_core::canvas::Canvas, shaped: &Value) -> String {
    match verso_core::canvas::Canvas::parse(&shaped.to_string()) {
        Ok(new) => canvas.merged(new.root).write(),
        Err(_) => EMPTY.to_owned(),
    }
}

/// The revision a player who edits a board is told of the file: a hash of the
/// text they are shown, so that it moves only when what they see does (the
/// file's own moves with an edit of a secret pin).
#[must_use]
pub fn revision_of(shaped: &str) -> String {
    format!("v{}", crate::sync::sha256(shaped.as_bytes()))
}

/// Whether two elements of `canvas` share an id and one of them is not
/// open to the player: a locked card, a secret pin, or something that
/// touches one.
fn shared_id_hides(canvas: &Value, lock: &dyn Fn(&str) -> Option<String>) -> bool {
    let whole = classes_of(&entries_of_canvas(canvas), lock);
    let hidden: BTreeSet<&str> = whole
        .class
        .iter()
        .filter(|(_, c)| **c != Class::Open)
        .map(|(i, _)| i.as_str())
        .collect();
    let lists: [(&str, Vec<Value>); 3] = [
        (
            "nodes",
            canvas["nodes"].as_array().cloned().unwrap_or_default(),
        ),
        (
            "edges",
            canvas["edges"].as_array().cloned().unwrap_or_default(),
        ),
        (
            "drawing",
            canvas["verso"]["drawing"]
                .as_array()
                .cloned()
                .unwrap_or_default(),
        ),
    ];
    for (kind, items) in lists {
        let mut count: BTreeMap<&str, usize> = BTreeMap::new();
        for v in &items {
            if let Some(i) = v.get("id").and_then(Value::as_str) {
                *count.entry(i).or_default() += 1;
            }
        }
        for v in &items {
            let Some(i) = v.get("id").and_then(Value::as_str) else {
                continue;
            };
            if count[i] < 2 {
                continue;
            }
            let wrapped = match kind {
                "nodes" => {
                    json!({ "id": v["id"], "type": "embeddable", "customData": { "canvas": v } })
                }
                "edges" => json!({
                    "id": v["id"], "type": "arrow", "customData": { "canvas": v },
                    "startBinding": { "elementId": v["fromNode"] },
                    "endBinding": { "elementId": v["toNode"] },
                }),
                _ => v.clone(),
            };
            let alone: Entries = [(format!("{i}\n0\n0"), wrapped.to_string())].into();
            let own = classes_of(&alone, lock);
            if hidden.contains(i)
                || own.class.get(i) != Some(&Class::Open)
                || refs(&wrapped).iter().any(|r| hidden.contains(r))
            {
                return true;
            }
        }
    }
    false
}

/// The board file a player's window made of its room, laid over the file as
/// it is on disk: what the player does not see is the disk's, whatever the
/// window sent; what they see is the window's; what the window dropped, they
/// deleted; what is new is appended. `None` when the result changes what
/// any element is to the player (a player's canvas never makes a pin, a
/// locked card, or hides one).
#[must_use]
pub fn lay_over(
    disk: &Value,
    player: &Value,
    lock: &dyn Fn(&str) -> Option<String>,
    sees_file: &dyn Fn(&str) -> bool,
) -> Option<Value> {
    lay_over_with(disk, player, lock, sees_file, None)
}

/// [`lay_over`], with the player's token moves (ADR 0121 T10): a token
/// whose place the player's file changed takes that place when `moves` says
/// the account moves it and the judge takes the move from where the room
/// last accepted it (`board_moves::file_move`); every other change of a
/// token, and a move refused, is the disk's. With no `moves`, no token
/// moves.
#[must_use]
pub fn lay_over_with(
    disk: &Value,
    player: &Value,
    lock: &dyn Fn(&str) -> Option<String>,
    sees_file: &dyn Fn(&str) -> bool,
    moves: Option<&crate::board_moves::FileMoves<'_>>,
) -> Option<Value> {
    if !disk.is_object() || !player.is_object() {
        return None;
    }
    // Matched by id: elements that share an id cannot be told apart, which
    // is harmless among what the player sees and not when one is hidden
    // from them (the player's could take its place).
    if shared_id_hides(disk, lock) {
        return None;
    }
    let no_one = |_: &str| false;
    let own = moves.map_or(&no_one as &dyn Fn(&str) -> bool, |m| m.moves.own);
    let before = classes_of_own(&entries_of_canvas(disk), lock, own);
    let mut out = disk.clone();
    // The tokens whose move was taken, and the scenes they were judged in
    // (read once, only when a move is asked about).
    let mut moved: BTreeSet<String> = BTreeSet::new();
    let mut judged_in: Option<Vec<verso_core::board_move::Scene>> = None;
    let id = |v: &Value| v.get("id").and_then(Value::as_str).map(str::to_owned);
    use verso_core::canvas_keys::{Kind, brings_unserved, lay_back};
    let lists: [(&str, &str, Kind); 3] = [
        ("nodes", "", Kind::Node),
        ("edges", "", Kind::Edge),
        ("verso", "drawing", Kind::Drawn),
    ];
    for (top, inner, kind) in lists {
        let theirs: Vec<Value> = if inner.is_empty() {
            player[top].as_array().cloned().unwrap_or_default()
        } else {
            player[top][inner].as_array().cloned().unwrap_or_default()
        };
        let mine: Vec<Value> = if inner.is_empty() {
            disk[top].as_array().cloned().unwrap_or_default()
        } else {
            disk[top][inner].as_array().cloned().unwrap_or_default()
        };
        let by_id: BTreeMap<String, &Value> = theirs
            .iter()
            .filter_map(|v| id(v).map(|i| (i, v)))
            .collect();
        let mut merged: Vec<Value> = Vec::new();
        let mut placed: BTreeSet<String> = BTreeSet::new();
        for v in &mine {
            let Some(i) = id(v) else {
                // Without an id it is nobody's to change.
                merged.push(v.clone());
                continue;
            };
            placed.insert(i.clone());
            // A scene is the game master's (ADR 0121 Q0), and a token (T4):
            // the disk's — but for a token's place the player moved it to,
            // judged (T10).
            if top == "nodes"
                && (verso_core::canvas_scene::is_scene_value(v)
                    || verso_core::canvas_token::is_token_value(v))
            {
                let mut kept = v.clone();
                if let (Some(m), Some(t)) = (moves, by_id.get(&i))
                    && verso_core::canvas_token::is_token_value(v)
                {
                    let scenes =
                        judged_in.get_or_insert_with(|| crate::board_moves::scenes_of_canvas(disk));
                    if let Some((x, y)) = crate::board_moves::file_move(scenes, v, t, m) {
                        kept["x"] = x;
                        kept["y"] = y;
                        moved.insert(i.clone());
                    }
                }
                merged.push(kept);
                continue;
            }
            match before.class.get(&i) {
                Some(Class::Open) | None => {
                    if let Some(t) = by_id.get(&i) {
                        // No key of the game master's brought or changed;
                        // those they were never shown laid back.
                        if brings_unserved(kind, Some(v), t) {
                            return None;
                        }
                        let mut t = (*t).clone();
                        lay_back(kind, v, &mut t);
                        merged.push(t);
                    }
                }
                Some(_) => merged.push(v.clone()),
            }
        }
        for v in &theirs {
            let Some(i) = id(v) else { continue };
            if !placed.contains(&i) && placed.insert(i.clone()) {
                if brings_unserved(kind, None, v) {
                    return None;
                }
                merged.push(v.clone());
            }
        }
        if inner.is_empty() {
            out[top] = Value::Array(merged);
        } else {
            if !out[top].is_object() {
                out[top] = json!({});
            }
            out[top][inner] = Value::Array(merged);
        }
    }
    // The background is the window's to change; the rest of `verso` and of
    // the file is the disk's.
    match player["verso"].get("background") {
        Some(b) if out["verso"].is_object() => out["verso"]["background"] = b.clone(),
        None if out["verso"].is_object() => {
            if let Some(m) = out["verso"].as_object_mut() {
                m.remove("background");
            }
        }
        _ => {}
    }
    // No scene of theirs: a node that is not one on the disk is not one now.
    let scenes = |c: &Value| -> BTreeSet<String> {
        c["nodes"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|n| verso_core::canvas_scene::is_scene_value(n))
            .filter_map(id)
            .collect()
    };
    if scenes(&out) != scenes(disk) {
        return None;
    }
    // No token of theirs either (ADR 0121 T4).
    let tokens = |c: &Value| -> BTreeSet<String> {
        c["nodes"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|n| verso_core::canvas_token::is_token_value(n))
            .filter_map(id)
            .collect()
    };
    if tokens(&out) != tokens(disk) {
        return None;
    }
    // Inside a scene a player changes nothing (ADR 0121 T1, N-I4) but
    // their own tokens' places, judged above (T10), and the annotations the
    // room took, as the room has them (T10b).
    let taken = match moves {
        Some(m) => crate::board_annotate::file_annotations(disk, &mut out, m.room),
        None => BTreeSet::new(),
    };
    stamp_over(disk, &mut out, &before);
    let unseen = |i: &str| before.class.get(i).is_some_and(|c| *c != Class::Open);
    if crate::board_scene::changes_inside_but(disk, &out, &moved, &taken, &unseen) {
        return None;
    }
    // The net: nothing the window sent changed what an element is to the
    // player, and a file card of theirs names a file they see.
    let after = classes_of_own(&entries_of_canvas(&out), lock, own);
    for (i, c) in &after.class {
        match before.class.get(i) {
            Some(was) if was != c => return None,
            None if *c != Class::Open => return None,
            _ => {}
        }
    }
    for n in out["nodes"].as_array().into_iter().flatten() {
        let Some(i) = id(n) else { continue };
        if before.class.get(&i).is_none_or(|c| *c == Class::Open)
            && let Some(f) = n.get("file").and_then(Value::as_str)
            && disk["nodes"].as_array().into_iter().flatten().all(|d| {
                d.get("id") != n.get("id") || d.get("file").and_then(Value::as_str) != Some(f)
            })
            && !sees_file(f)
        {
            return None;
        }
    }
    if after.shut != before.shut {
        return None;
    }
    Some(out)
}

/// What her window's file puts or changes over something hidden, stamped as
/// the room stamps it (`canvas_over`).
fn stamp_over(disk: &Value, out: &mut Value, before: &Sight) {
    let hidden = verso_core::canvas_over::hidden_boxes(&entries_of_canvas(disk));
    if hidden.is_empty() {
        return;
    }
    for (path, of_node) in [("/nodes", true), ("/verso/drawing", false)] {
        let was = crate::board_scene::by_id(disk.pointer(path));
        let Some(Value::Array(items)) = out.pointer_mut(path) else {
            continue;
        };
        for v in items {
            let Some(id) = v.get("id").and_then(Value::as_str) else {
                continue;
            };
            if was.get(id).is_some_and(|w| w == v)
                || before.class.get(id).is_some_and(|c| *c != Class::Open)
            {
                continue;
            }
            if !of_node {
                verso_core::canvas_over::stamp(v, &hidden);
                continue;
            }
            let mut el = json!({ "customData": { "canvas": &*v } });
            if verso_core::canvas_over::stamp(&mut el, &hidden) {
                *v = el["customData"]["canvas"].take();
            }
        }
    }
}

/// [`lay_over`] of the board file `disk` as it is on disk: `None` as well
/// when the player's cut cannot read it ([`player_reads`]) — a file that
/// writes a key twice could hold a secret pin serde does not see, and the
/// file made of the player's window would drop it.
#[must_use]
pub fn lay_over_text(
    disk: &str,
    player: &Value,
    lock: &dyn Fn(&str) -> Option<String>,
    sees_file: &dyn Fn(&str) -> bool,
) -> Option<Value> {
    lay_over(&player_reads(disk)?, player, lock, sees_file)
}

/// One change to a room's entries.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Op {
    Put(String, String),
    Del(String),
}

/// The keys of an element Excalidraw moves by itself, on load and on render,
/// without the person changing anything: they are no part of its substance.
/// Not the `index`: bringing an element to the front or back is a change.
const NOISE: [&str; 4] = ["version", "versionNonce", "updated", "seed"];

/// An element without its card's marker (`board_sight::LINK`), which says
/// nothing: a window drops it once the card is drawn and tells nobody (a
/// version for it won against the next move of the card), so the room goes
/// on holding it, and the window's next put of the card has none.
pub(crate) fn unmarked(element: &mut serde_json::Map<String, Value>) {
    let says = |l: &Value| !l.is_null() && l != verso_core::board_sight::LINK;
    if !element.get("link").is_some_and(says) {
        element.remove("link");
    }
}

/// An element's JSON without its noise.
fn substance(json: &str) -> Option<Value> {
    let mut v: Value = serde_json::from_str(json).ok()?;
    let m = v.as_object_mut()?;
    for k in NOISE {
        m.remove(k);
    }
    unmarked(m);
    Some(v)
}

/// The ids of the elements an edit only repeats: every entry the edit puts
/// for the id is, in substance, the *latest* one `known` holds for it (what
/// the room told the account, and what the window drew of the file when it
/// seeded). An older version is not it: going back to one is a change. An
/// echo changes nothing, so it is judged by nobody. Deleting an id is a
/// change, always.
#[must_use]
pub fn echoes(ops: &[Op], known: &Entries) -> BTreeSet<String> {
    let mut latest: BTreeMap<&str, (i64, i64, &str)> = BTreeMap::new();
    for (k, e) in known {
        // The standing one: the higher version, the lower nonce on a tie.
        if let Some((id, v, n)) = key_of(k)
            && latest
                .get(id)
                .is_none_or(|(lv, ln, _)| (v, -n) > (*lv, -*ln))
        {
            latest.insert(id, (v, n, e));
        }
    }
    let mut put: BTreeMap<&str, bool> = BTreeMap::new();
    for op in ops {
        if let Op::Put(k, json) = op
            && let Some((id, _, _)) = key_of(k)
        {
            let same = latest.get(id).is_some_and(|(_, _, e)| {
                substance(json).is_some_and(|now| substance(e).is_some_and(|was| was == now))
            });
            let all = put.entry(id).or_insert(true);
            *all &= same;
        }
    }
    put.into_iter()
        .filter(|(_, all)| *all)
        .map(|(id, _)| id.to_owned())
        .collect()
}

/// Why a player's edit of a scene is refused: the scene node and its
/// `verso.scene` are the game master's (ADR 0121 Q0), whatever the player's
/// right on the board.
const SCENE: &str = "a scene is the game master's";

/// Why a player's edit inside a scene is refused (ADR 0121 T1, the second
/// reading's N-I4): inside a scene a player changes nothing but her own
/// token's place (T10) and, while the game master lets players annotate
/// there, what she added (T10b, `board_annotate`). Said too when the switch
/// is off, and to anyone who is no table player (a share's window).
pub(crate) const INSIDE: &str = "inside a scene only the game master changes anything";

/// Why a player's edit of a token is refused (ADR 0121 T4): a token is the
/// game master's to change, move or delete; a player moves only the place
/// of a token of a note they edit (T10, `MoveToken`).
pub const TOKEN: &str = "a token is the game master's";

/// Whether some entry of the room for `id` is a node `is` says yes of.
fn node_in(room: &Entries, id: &str, is: fn(&Value) -> bool) -> bool {
    room.iter().any(|(k, e)| {
        key_of(k).is_some_and(|(i, _, _)| i == id)
            && serde_json::from_str::<Value>(e)
                .ok()
                .is_some_and(|e| node(&e).is_some_and(is))
    })
}

/// Whether some entry of the room for `id` is a scene node.
fn is_scene_in(room: &Entries, id: &str) -> bool {
    node_in(room, id, verso_core::canvas_scene::is_scene_value)
}

/// An edit of a player's, judged against what they see of the room.
///
/// `room` is the room's entries as they are, `sight` what the player sees
/// of them, `disk` the classes of the file's own ids (asked for those the room
/// does not hold: `Sight::unseen_over`), `lock` as for [`see`], and `sees_file` whether the player
/// sees a file (it exists and is not hidden from them). The reason why not,
/// when it is refused.
pub fn check(
    ops: &[Op],
    room: &Entries,
    sight: &Sight,
    disk: &BTreeMap<String, Class>,
    lock: &dyn Fn(&str) -> Option<String>,
    sees_file: &dyn Fn(&str) -> bool,
) -> Result<(), &'static str> {
    check_with(ops, room, sight, disk, (lock, sees_file), None)
}

/// What a player's eyes are, to [`check_with`]: the lock of a file they do
/// not see (as for [`see`]), and whether they see a file.
pub type Lenses<'a> = (&'a dyn Fn(&str) -> Option<String>, &'a dyn Fn(&str) -> bool);

/// [`check`], with the player's token moves (ADR 0121 item 5, T10): a put
/// that changes only a token's place (`board_moves::token_move`) of a note
/// `moves` says the account moves is judged by the one judge
/// (`verso_core::board_move::judge_move`: the walls, the doors as the table
/// keeps them, the scene's bounds, the pause) and taken, or refused with
/// its one answer; any other change of a token is the game master's. With
/// no `moves`, no token moves. An edit inside a paused scene is refused as
/// paused (item 20). Any other edit inside a scene is the annotation judge's
/// (T10b, `board_annotate::judge`) when `moves` names the annotator, and
/// refused otherwise.
pub fn check_with(
    ops: &[Op],
    room: &Entries,
    sight: &Sight,
    disk: &BTreeMap<String, Class>,
    (lock, sees_file): Lenses<'_>,
    moves: Option<&crate::board_moves::Moves<'_>>,
) -> Result<(), &'static str> {
    const NOT_YOURS: &str = "an element you do not see";
    let mut judged_in: Option<Vec<std::sync::Arc<verso_core::board_move::Scene>>> = None;
    let unseen = |id: &str| sight.unseen_over(id, disk);
    let mut touched: BTreeSet<&str> = BTreeSet::new();
    // The puts taken as a player's annotations: judged below as the room
    // will keep them, stamped with her account (`board_annotate::stamp_puts`)
    // — in a drawn scene (no map picture) the drawing is withheld from her
    // but her annotations (`verso_core::scene_drawing`).
    let mut annotations: BTreeSet<&str> = BTreeSet::new();
    let mut after = room.clone();
    let scenes = crate::board_scene::scenes_of_room(room);
    // A scene she is not shown is none to her: what she sets down over it is
    // taken as anywhere, and stamped, as the room will keep it
    // (`canvas_over`): a refusal would tell her that something is there.
    let known: Vec<_> = scenes.iter().filter(|(s, _)| !unseen(s)).cloned().collect();
    let hidden = verso_core::canvas_over::hidden_boxes(room);
    for op in ops {
        let key = match op {
            Op::Put(k, _) | Op::Del(k) => k,
        };
        let Some((id, version, nonce)) = key_of(key) else {
            return Err("an entry that is no element's");
        };
        if unseen(id) {
            return Err(NOT_YOURS);
        }
        if is_scene_in(room, id) {
            return Err(SCENE);
        }
        if node_in(room, id, verso_core::canvas_token::is_token_value) {
            // Their own token's place, judged (T10); anything else of a
            // token is the game master's. A move puts the token's new
            // version and takes the older entries it outranks away: those
            // go with the put that is judged.
            let Some(m) = moves else {
                return Err(TOKEN);
            };
            let (k, json) = match op {
                Op::Put(k, json) => (k, json),
                Op::Del(k) if crate::board_moves::outranked(ops, k) => {
                    touched.insert(id);
                    after.remove(k);
                    continue;
                }
                Op::Del(_) => return Err(TOKEN),
            };
            let Some((note, from, to)) = crate::board_moves::token_move(room, k, json) else {
                return Err(TOKEN);
            };
            if !(m.may_move)(&note) {
                return Err(TOKEN);
            }
            let scenes = judged_in.get_or_insert_with(|| crate::board_moves::scenes_of_room(room));
            // Her torch, in a paused scene, stays as it is: a put that stays
            // in place is no move, and the judge below would let it by.
            if crate::board_moves::torch_turned(room, k, json)
                && verso_core::board_move::scene_at(scenes, &from)
                    .is_some_and(|s| (m.play.paused)(&s.id))
            {
                return Err(verso_core::board_move::PAUSED);
            }
            // Her undo of her last move (decided 2026-11-19, `board_undo`):
            // judged as a move back, a teleport's across scenes, never
            // firing a point; refused with a plain move's words.
            let undo = m.undos.and_then(|u| u.get(id)?.undone_by(&from, &to));
            if let Some(via) = undo {
                crate::board_undo::judge(scenes, (&from, &to), via, m.play, &unseen)?;
            } else {
                // A new size is judged as a move too (the gate of
                // 2026-11-19, I2: a token of the wrong size, set down by
                // her window at its size in cells), then asked below.
                verso_core::board_move::judge_move_resized(scenes, &from, &to, m.play)
                    .map_err(verso_core::board_move::Refused::words)?;
            }
            // Its size only as the scene it ends in sizes it (2026-11-19),
            // asked once the move is judged: the judge's plain word. An
            // undo puts it back at the very box her record says it left,
            // whatever its size there (a free-sized token's teleport).
            if undo.is_none() && !crate::board_moves::sized_right(scenes, room, id, (&from, &to)) {
                return Err(verso_core::board_move::BLOCKED);
            }
            // A move onto a teleport point (ADR 0121 item 21, T14) whose
            // teleport cannot happen (Status 15, decided 2026-11-18): only a
            // SHOWN point explains a refusal — paused, the scene named
            // (`collab_players.rs`); no room, so said. A HIDDEN point is a
            // plain move onto its square, no refusal and no word: any answer
            // would tell her a point is there (`collab_players_moves::landed`
            // leaves it). So is a shown one whose far end she does not see
            // (2026-12-22: "blocked" read as a wall, or as the app broken);
            // the game master's window says it to him. Taken, the room puts
            // it at the far end (`collab_players_moves::teleported`).
            let cells = crate::board_moves::cells_in(room, id);
            let ground = verso_core::board_landing::Ground {
                taken: &[],
                door: m.play.door,
            };
            if let Some(l) =
                verso_core::board_teleport::landing_after(scenes, &from, &to, cells, &ground)
                && l.shown
                && undo.is_none()
                && !unseen(&l.scene)
            {
                if (m.play.paused)(&l.scene) {
                    return Err(verso_core::board_move::PAUSED_THERE);
                }
                if l.rect.is_none() {
                    return Err(verso_core::board_move::NO_ROOM);
                }
            }
            let v: Value = serde_json::from_str(json).map_err(|_| "an element that is no JSON")?;
            let same = |name: &str, want: i64| {
                v.get(name)
                    .and_then(Value::as_f64)
                    .is_some_and(|x| (x - want as f64).abs() < 0.5)
            };
            if !same("version", version) || !same("versionNonce", nonce) {
                return Err("an element that is not its entry's");
            }
            touched.insert(id);
            after.insert(k.clone(), json.clone());
            continue;
        }
        // Inside a scene a player changes nothing (ADR 0121 T1, N-I4): not
        // what is there, nor what they put there; while it is paused, said
        // so (item 20).
        let put = match op {
            Op::Put(_, json) => serde_json::from_str::<Value>(json).ok(),
            Op::Del(_) => None,
        };
        let mut touched_scenes = crate::board_scene::scene_touched(room, id, put.as_ref(), &known);
        // An area is judged by the scene it names wherever its box lies
        // (Fable 2026-11-21 server I1): what she puts names a scene of the
        // board, and what was there is judged by its own.
        for (v, new) in [(put.as_ref(), true), (latest_of(room, id).as_ref(), false)] {
            let Some(v) = v.filter(|v| verso_core::board_area::is_area(v)) else {
                continue;
            };
            let named = verso_core::board_area::scene_of(v)
                .and_then(|s| known.iter().find(|(sid, _)| sid == s));
            match named {
                Some((sid, _)) => {
                    let hit = touched_scenes.get_or_insert_with(Vec::new);
                    if !hit.contains(&sid.as_str()) {
                        hit.push(sid);
                    }
                }
                None if new => return Err(verso_core::board_area::NOT_AN_AREA),
                None => {}
            }
        }
        if let Some(inside) = touched_scenes {
            let paused = moves.is_some_and(|m| inside.iter().any(|s| (m.play.paused)(s)));
            if paused {
                return Err(verso_core::board_move::PAUSED);
            }
            // A table player's annotation (T10b): what she adds, and any
            // player's annotation (T10c); the rest of the put is judged
            // below as anywhere.
            match moves.and_then(|m| m.annotator) {
                Some(a) => {
                    crate::board_annotate::judge(room, id, put.as_ref(), (&inside, &scenes), a)?;
                    if put.is_some() {
                        a.taken.borrow_mut().insert(id.to_owned());
                        annotations.insert(id);
                    }
                }
                None => return Err(INSIDE),
            }
        } else if moves.is_some_and(|m| m.annotator.is_some_and(|a| a.own_only)) {
            // Who only sees the board changes nothing outside a scene she is
            // shown: the gate says so already (`board_moves::reader_edit`).
            return Err(crate::collab::players::READS_ONLY);
        }
        touched.insert(id);
        match op {
            Op::Put(k, json) => {
                let v: Value =
                    serde_json::from_str(json).map_err(|_| "an element that is no JSON")?;
                let same = |name: &str, want: i64| {
                    v.get(name)
                        .and_then(Value::as_f64)
                        .is_some_and(|x| (x - want as f64).abs() < 0.5)
                };
                if !v.is_object()
                    || v.get("id").and_then(Value::as_str) != Some(id)
                    || !same("version", version)
                    || !same("versionNonce", nonce)
                {
                    return Err("an element that is not its entry's");
                }
                if is_secret(&v) {
                    return Err("a secret pin is the game master's");
                }
                if node(&v).is_some_and(verso_core::canvas_scene::is_scene_value) {
                    return Err(SCENE);
                }
                // Nobody but the game master makes a token (N-I3).
                if node(&v).is_some_and(verso_core::canvas_token::is_token_value) {
                    return Err(GM_KEYS);
                }
                // No key they are not served, unless the room's already
                // holds it as it is (ADR 0121 T0, N-I3): a token, a
                // teleport point, walls, a key nobody knows are the game
                // master's to write.
                if element_brings(latest_of(room, id).as_ref(), &v) {
                    return Err(GM_KEYS);
                }
                // A file card they make or change names a file they see.
                if let Some(f) = file_of(&v) {
                    let held = room.iter().any(|(k, e)| {
                        key_of(k).is_some_and(|(i, _, _)| i == id)
                            && serde_json::from_str::<Value>(e)
                                .ok()
                                .is_some_and(|e| file_of(&e) == Some(f))
                    });
                    if !held && !sees_file(f) {
                        return Err("a card of a file you do not see");
                    }
                }
                let author = moves.and_then(|m| m.annotator).map(|a| a.account);
                let mut kept = v;
                let mut marked = verso_core::canvas_over::stamp(&mut kept, &hidden);
                if let Some(account) = author
                    && annotations.contains(id)
                    && crate::board_annotate::author_of(&kept).is_none()
                {
                    crate::board_annotate::stamp(&mut kept, account);
                    marked = true;
                }
                let json = if marked {
                    kept.to_string()
                } else {
                    json.clone()
                };
                after.insert(k.clone(), json);
            }
            Op::Del(k) => {
                after.remove(k);
            }
        }
    }
    // What it changes of what anything is to them: the touched elements
    // are open, nothing else moved, no group opened.
    let no_one = |_: &str| false;
    let own = moves.map_or(&no_one as &dyn Fn(&str) -> bool, |m| m.own);
    // With the eyes her sight was made with (ADR 0121 T12): a move of
    // hers changes what she sees once the room has taken it, not here.
    let now = see_seen(&after, lock, own, &sight.eyes);
    // What the others changed since her sight was made is not of her edit:
    // who only sees is told the room a quarter of a second at a time, and a
    // step of hers was refused because another player's token had come into
    // that sight, or left it, meanwhile (the review of 2026-12-22: two
    // players walking at once). Asked only where the two differ.
    let mut before: Option<Sight> = None;
    for (id, class) in &now.class {
        if touched.contains(id.as_str()) {
            // Hers, gone for the fog or her sight alone: said as that, so
            // her window says why (the maintainer's test of 2026-11-18);
            // nothing of where or what else it touched.
            if *class == Class::Gone && now.fogged.contains(id.as_str()) {
                return Err(OUTSIDE_SIGHT);
            }
            if *class != Class::Open {
                return Err("an element they would not see");
            }
        } else if sight.class.get(id) != Some(class) {
            let before = before.get_or_insert_with(|| see_seen(room, lock, own, &sight.eyes));
            if before.class.get(id) != Some(class) {
                return Err("an element they would not see");
            }
        }
    }
    if now.shut != sight.shut
        && now.shut
            != before
                .get_or_insert_with(|| see_seen(room, lock, own, &sight.eyes))
                .shut
    {
        return Err("a group that is not theirs");
    }
    Ok(())
}

/// Why a player's edit is refused when what she drew or moved would lie,
/// in part, where the fog or her sight hides (ADR 0121 T10b, T11a, T12):
/// it tells her only what her own view already shows her, never where nor
/// what is there. Her window words it (`annotateStrings.ts`).
pub const OUTSIDE_SIGHT: &str = "outside your sight: drawn where you do not see";

/// Why a player's edit that brings a key they are not served is refused.
pub const GM_KEYS: &str = "a key of the board only the game master writes";

/// The element `json` a player put at `key`, as the room takes it: the keys
/// they are not served laid back from `was`, the room's latest entry of the
/// same id (what the game master wrote there, never shown them, is not
/// theirs to remove). As it is when either is no JSON.
fn laid_back(was: &Value, json: &str) -> String {
    use verso_core::canvas_keys::{Kind, lay_back};
    let Ok(mut now) = serde_json::from_str::<Value>(json) else {
        return json.to_owned();
    };
    lay_back(Kind::Drawn, was, &mut now);
    let place = |v: &Value| ["x", "y"].map(|k| v.get(k).and_then(Value::as_f64).unwrap_or(0.0));
    let (from, to) = (place(was), place(&now));
    let moved = (from[0] - to[0]).abs() >= 0.5 || (from[1] - to[1]).abs() >= 0.5;
    if let (Some(w), Some(n)) = (
        was.pointer("/customData/canvas"),
        now.pointer_mut("/customData/canvas"),
    ) {
        let kind = kind_of(w);
        lay_back(kind, w, n);
        // A token's own keys she was never served (its sight, its own hit
        // points, the auras she does not see): the room's stand whole. Her
        // move dropped them, 2026-11-21 (`tests_board_auras`).
        verso_core::canvas_token::lay_back(w, n);
        // Nor does a move say whether its light is lit: her window tells the
        // two apart (a light turned stays in place), and a step made before
        // she heard that the game master had put it out lit it again.
        if moved
            && let Some(lit) = verso_core::canvas_token::torch_lit(w)
            && verso_core::canvas_token::torch_lit(n).is_some_and(|l| l != lit)
        {
            verso_core::canvas_token::set_torch(n, lit);
        }
        // Nor the arrows tied to it whose other end she does not see
        // (`verso_core::board_sight::bound`): her token was refused every
        // move, for ever, once the game master drew one (the review of
        // 2026-12-22). A list that names something new stays hers, for the
        // judge.
        if verso_core::canvas_token::is_token_value(w) {
            lay_back_bound(was, &mut now);
        }
    }
    now.to_string()
}

/// The room's `boundElements` in the place of hers, when hers name nothing
/// the room's do not.
fn lay_back_bound(was: &Value, now: &mut Value) {
    let ids = |v: &Value| -> Vec<String> {
        v.get("boundElements")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(|b| b.get("id")?.as_str())
            .map(str::to_owned)
            .collect()
    };
    let room = ids(was);
    if room.is_empty() || !ids(now).iter().all(|i| room.contains(i)) {
        return;
    }
    if let Some(o) = now.as_object_mut()
        && let Some(b) = was.get("boundElements")
    {
        o.insert("boundElements".to_owned(), b.clone());
    }
}

/// [`laid_back`] of one put, from the room's latest entry of its id.
#[must_use]
pub fn lay_back_put(key: &str, json: &str, room: &Entries) -> String {
    match key_of(key).and_then(|(id, _, _)| latest_of(room, id)) {
        Some(was) => laid_back(&was, json),
        None => json.to_owned(),
    }
}

/// The puts of a player's edit as the room takes them ([`lay_back_put`]):
/// an element the room holds no entry of yet (a room no window drew the
/// file into) has its keys laid back from the file the room was made from,
/// `base`, read only then.
#[must_use]
pub fn lay_back_puts(
    puts: &[(String, String)],
    room: &Entries,
    base: &str,
) -> Vec<(String, String)> {
    let mut file: Option<Entries> = None;
    puts.iter()
        .map(|(k, v)| {
            let Some((id, _, _)) = key_of(k) else {
                return (k.clone(), v.clone());
            };
            let was = latest_of(room, id).or_else(|| {
                let disk = file.get_or_insert_with(|| {
                    player_reads(base)
                        .map(|c| entries_of_canvas(&c))
                        .unwrap_or_default()
                });
                latest_of(disk, id)
            });
            let json = match was {
                Some(w) => laid_back(&w, v),
                None => v.clone(),
            };
            (k.clone(), json)
        })
        .collect()
}

#[cfg(test)]
#[path = "board_sight_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "board_keys_tests.rs"]
mod keys_tests;

#[cfg(test)]
#[path = "board_token_tests.rs"]
mod token_tests;
