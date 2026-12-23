// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A player's token moves, as the board's room and its file see them (ADR
//! 0121 item 5, step T10). Pure: entries and boards in, answers out. The
//! judging itself is `verso_core::board_move::judge_move`, the one judge
//! every write path of a token's place ends in:
//!
//! | Write path | Here |
//! |---|---|
//! | The room: a drop, a key press | [`token_move`] reads the put as a move; `board_sight::check_with` judges it |
//! | The file a player's window made of its shadow (`collab_canvas`) | `board_sight::lay_over_with` judges each token whose place changed, from the place the room last accepted |
//! | The file of a window that only sees the board | [`lay_moves`]: the tokens' places only, judged, the rest the disk's |
//! | A device's move that arrives late | the room's path, judged at arrival |
//! | A move onto a teleport point (ADR 0121 T14) | the room's alone: `check_with` refuses it when the far end is paused or has no room for the token, `collab_players_moves::teleported` puts the token at the far end; [`file_move`] never takes it from a file |
//!
//! **What a move is** (N-B2): a put of a token's element that changes only
//! its `x` and `y` (and the versions Excalidraw keeps), of a token whose
//! note the account edits (`Action::MoveToken`) — and its `width` and
//! `height` only to its size in cells of the scene it ends in
//! ([`sized_right`], asked by the check once the move is judged; a token's
//! size is in cells, the maintainer's rule of 2026-11-19: her undo of a
//! teleport brings it back at the first scene's size), never to any other.
//! The light it carries, lit or put out by its owner ([`torch_turned`], the
//! maintainer, 2026-12-23), goes the same way: a put that may stay in place.

use std::collections::BTreeMap;

use serde_json::Value;
use verso_core::board_move::{Play, Rect, Scene, judge_move, rect_of};

use crate::board_sight::{Entries, is_deleted, key_of, latest_of, node};

/// What a move may change of a token's element beside its place (its box's
/// size only as [`token_move`] judges it).
const MOVE_NOISE: [&str; 9] = [
    "version",
    "versionNonce",
    "updated",
    "seed",
    "x",
    "y",
    "width",
    "height",
    // Where it is drawn in the board's order: a window repairs it (a token
    // teleported onto another board lands at the index it had there).
    "index",
];

/// A token's size in cells as the room's latest entry of it says
/// (`verso.token.size`, read as the window reads it: ¼, ½ or 1 to 8; 1 when
/// it says none). A size the room holds is never rewritten here.
#[must_use]
pub fn cells_in(room: &Entries, id: &str) -> f64 {
    latest_of(room, id)
        .as_ref()
        .and_then(node)
        .map_or(1.0, verso_core::board_teleport::token_cells)
}

/// Whether a judged move `from → to` of the token `id` keeps its size, or
/// resizes it to its size in cells of the scene its box ends in
/// (`board_move::scene_at`): the only resize a move may make. Asked by
/// the check **after** the move is judged, so that it is only ever asked
/// of a scene she may move in (her own, or the one her undo goes back to)
/// and a wrong size is refused with the judge's own plain word: never an
/// answer that tells a scene she does not see, or its cell, apart.
#[must_use]
pub fn sized_right<S: AsRef<Scene>>(
    scenes: &[S],
    room: &Entries,
    id: &str,
    (from, to): (&Rect, &Rect),
) -> bool {
    let (w, h) = (to[2] - to[0], to[3] - to[1]);
    if (w - (from[2] - from[0])).abs() < 1e-6 && (h - (from[3] - from[1])).abs() < 1e-6 {
        return true;
    }
    let Some(s) = verso_core::board_move::scene_at(scenes, to) else {
        return false;
    };
    // Its cells (¼ and ½ of one too, the decision of 2026-11-26) of the
    // scene's cell: `size` across, `sizeY` down (the window's `tokenDims`).
    let cells = cells_in(room, id);
    (w - cells * s.cell.size).abs() < 1e-6 && (h - cells * s.cell.size_y).abs() < 1e-6
}

/// How a player's moves are judged: whether the account moves the token of
/// a note (`Action::MoveToken`, asked of the note's path) and how the table
/// plays the scenes now (doors, pause).
pub struct Moves<'a> {
    pub may_move: &'a dyn Fn(&str) -> bool,
    pub play: &'a Play<'a>,
    /// Who annotates inside a scene (ADR 0121 T10b, `board_annotate`): a
    /// table player who edits the board, and where the check keeps what it
    /// took of hers. `None`: she annotates nothing (T10's refusal).
    pub annotator: Option<&'a crate::board_annotate::Annotator<'a>>,
    /// Whether a token's note is hers: the fog never hides it from her (ADR
    /// 0121 T11a), as her shadow was made (`Veil::moves_token`).
    pub own: &'a dyn Fn(&str) -> bool,
    /// Her last moves an edit's undo may reverse, by token
    /// (`board_undo::Undos::candidates`); `None`: no undo.
    pub undos: Option<&'a BTreeMap<String, crate::board_undo::Last>>,
}

/// [`Moves`] for a file laid over: also where the room last accepted each
/// token (`None`: the disk's place).
pub struct FileMoves<'a> {
    pub moves: Moves<'a>,
    pub accepted: &'a dyn Fn(&str) -> Option<Rect>,
    /// The room's entries now: inside a scene a player's file takes the
    /// annotations the room took, as the room has them (T10b).
    pub room: &'a Entries,
}

fn num(v: &Value, k: &str) -> Option<f64> {
    v.get(k).and_then(Value::as_f64).filter(|x| x.is_finite())
}

/// An element's or a node's box; an element's made of a file's node (a room
/// only players opened), its node's.
#[must_use]
pub fn rect(v: &Value) -> Option<Rect> {
    let [x, y, w, h] = verso_core::board_fog::place_of(v)?;
    Some(rect_of(x, y, w, h))
}

/// The token's note: the file its card shows (a face-only token has none,
/// and no player moves it).
fn note_of(token: &Value) -> Option<&str> {
    token.get("file").and_then(Value::as_str)
}

/// The put `json` at the room's key `key` as a move: the token's note, its
/// box as the room last accepted it, its box now. `None` when it is not
/// one: no token held in the room, or anything but its place changed. The
/// put is read with the keys the player was never served laid back (they
/// were served the token cut, `verso_core::canvas_token`), so an honest
/// move compares equal but for its place.
#[must_use]
pub fn token_move(room: &Entries, key: &str, json: &str) -> Option<(String, Rect, Rect)> {
    let (id, _, _) = key_of(key)?;
    // A token off the board is moved by nobody: nor taken to another by a
    // teleport, which would bring it back.
    let was = latest_of(room, id).filter(|v| !is_deleted(v))?;
    let token = node(&was).filter(|n| verso_core::canvas_token::is_token_value(n))?;
    let note = note_of(token)?.to_owned();
    let now: Value =
        serde_json::from_str(&crate::board_sight::lay_back_put(key, json, room)).ok()?;
    // The token's own keys she was never served (its state while the bar is
    // off, a later step's, the auras she does not see) are laid back by
    // `lay_back_put` (`canvas_token::lay_back`): the room's stand.
    // A token in no frame (one teleported onto another board lands so,
    // `board_far`) is put in its scene's by her window as it moves: no change
    // of the token's — her own token's first move there was refused as the
    // game master's (the live test of 2026-11-22). Another frame is one.
    let mut now = now;
    if was.get("frameId").is_none_or(Value::is_null)
        && let Some(o) = now.as_object_mut()
    {
        o.insert(
            "frameId".to_owned(),
            was.get("frameId").cloned().unwrap_or(Value::Null),
        );
        if was.get("frameId").is_none() {
            o.remove("frameId");
        }
    }
    // Its light, lit or put out by its owner, is no other change either
    // (`torch_turned`, judged beside the move).
    let at_rest = relit(now.clone(), torch_in(&was));
    if now.get("id").and_then(Value::as_str) != Some(id)
        || !crate::board_scene::alike_but(&was, &at_rest, &MOVE_NOISE)
    {
        return None;
    }
    let from = rect(&was)?;
    let (w, h) = (from[2] - from[0], from[3] - from[1]);
    let to = rect_of(
        num(&now, "x")?,
        num(&now, "y")?,
        num(&now, "width").unwrap_or(w),
        num(&now, "height").unwrap_or(h),
    );
    // A new size only as the scene it ends in sizes the token: judged by
    // the check after the move (`sized_right`).
    Some((note, from, to))
}

/// Whether the light an element's token carries is lit (`None`: it has none).
fn torch_in(v: &Value) -> Option<bool> {
    node(v).and_then(verso_core::canvas_token::torch_lit)
}

/// The element with its token's light lit or put out as `lit` says; as it is
/// when it says so already, or carries none.
fn relit(mut v: Value, lit: Option<bool>) -> Value {
    if let (Some(lit), Some(is)) = (lit, torch_in(&v))
        && is != lit
        && let Some(n) = v.pointer_mut("/customData/canvas")
    {
        verso_core::canvas_token::set_torch(n, lit);
    }
    v
}

/// Whether the put `json` at the room's key `key`, a move ([`token_move`]),
/// lights its token's torch or puts it out: its owner may (the maintainer,
/// 2026-12-23), as she moves it, and not while the scene is paused.
#[must_use]
pub fn torch_turned(room: &Entries, key: &str, json: &str) -> bool {
    let Some(was) = key_of(key).and_then(|(id, _, _)| latest_of(room, id)) else {
        return false;
    };
    let now = serde_json::from_str(&crate::board_sight::lay_back_put(key, json, room));
    now.is_ok_and(|now: Value| torch_in(&now) != torch_in(&was))
}

/// The scenes of a room as the judge needs them: each scene node's latest
/// entry (none of a scene taken off the board: its walls and points went
/// with it), its box as its element stands now, its walls relative to it —
/// read once per text of the scene (`verso_core::scene_cache`, ADR 0121
/// T11a: the 0.28 MB of a scene at 4,000 walls is no longer parsed per
/// move).
#[must_use]
pub fn scenes_of_room(room: &Entries) -> Vec<std::sync::Arc<Scene>> {
    let mut latest: BTreeMap<&str, (i64, i64, &str)> = BTreeMap::new();
    for (k, e) in room {
        if let Some((id, v, n)) = key_of(k)
            && latest
                .get(id)
                .is_none_or(|(lv, ln, _)| (v, -n) > (*lv, -*ln))
        {
            latest.insert(id, (v, n, e));
        }
    }
    latest
        .into_values()
        .filter(|(_, _, json)| {
            !json.contains("\"scene\"")
                || !verso_core::scene_cache::parsed(json).is_some_and(|v| is_deleted(&v))
        })
        .filter_map(|(_, _, json)| verso_core::scene_cache::scene_of_entry(json))
        .collect()
}

/// The scenes of a board file.
#[must_use]
pub fn scenes_of_canvas(canvas: &Value) -> Vec<Scene> {
    canvas["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Scene::of_node)
        .collect()
}

/// The place a player's file gives the disk's token `disk_node`, when it
/// moved it there and the move is judged and taken: its `x` and `y` as the
/// file wrote them (a whole number stays one).
#[must_use]
pub fn file_move(
    scenes: &[Scene],
    disk_node: &Value,
    theirs: &Value,
    m: &FileMoves<'_>,
) -> Option<(Value, Value)> {
    let was = rect(disk_node)?;
    let (x, y) = (num(theirs, "x")?, num(theirs, "y")?);
    if (x - was[0]).abs() < 1e-6 && (y - was[1]).abs() < 1e-6 {
        return None;
    }
    let id = disk_node.get("id").and_then(Value::as_str)?;
    let note = note_of(disk_node)?;
    if !(m.moves.may_move)(note) {
        return None;
    }
    let from = (m.accepted)(id).unwrap_or(was);
    let to = rect_of(x, y, was[2] - was[0], was[3] - was[1]);
    judge_move(scenes, &from, &to, m.moves.play).ok()?;
    // A move onto a teleport point is the room's to make (ADR 0121 T14):
    // never taken from a file, which would leave the token on the point.
    let cells = verso_core::board_teleport::token_cells(disk_node);
    let bare = &verso_core::board_landing::Ground::BARE;
    if verso_core::board_teleport::landing_after(scenes, &from, &to, cells, bare).is_some()
        || verso_core::board_teleport_far::far_after(scenes, &from, &to).is_some()
    {
        return None;
    }
    Some((theirs["x"].clone(), theirs["y"].clone()))
}

/// The board file of a window that only sees the board (ADR 0121 item 6,
/// T10, T10c): the disk's, but for the places of the tokens it moved, each
/// judged ([`file_move`]), and the players' annotations it changed inside a
/// scene **as the room has them** (`board_annotate::lay_annotations`: the
/// room judged them). Nothing else of theirs is taken — their window was
/// served a projection (a text card's secret blocks left out), never
/// theirs to write back.
#[must_use]
pub fn lay_moves(disk: &Value, theirs: &Value, m: &FileMoves<'_>) -> Value {
    let mut out = disk.clone();
    let scenes = scenes_of_canvas(disk);
    let by_id: BTreeMap<&str, &Value> = theirs["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|n| Some((n.get("id")?.as_str()?, n)))
        .collect();
    if let Some(nodes) = out.get_mut("nodes").and_then(Value::as_array_mut) {
        for n in nodes {
            if !verso_core::canvas_token::is_token_value(n) {
                continue;
            }
            let Some(t) = n
                .get("id")
                .and_then(Value::as_str)
                .and_then(|i| by_id.get(i))
            else {
                continue;
            };
            if let Some((x, y)) = file_move(&scenes, n, t, m) {
                n["x"] = x;
                n["y"] = y;
            }
        }
    }
    crate::board_annotate::lay_annotations(disk, theirs, &mut out, m.room);
    out
}

/// The board file `file` with what the players changed in its room, as the
/// room took it: every token where the room has it, its torch lit or out as
/// there, one a teleport gave
/// the board added and one it took away gone, and the players' annotations
/// (`board_annotate::lay_room_annotations`). What a player's own window
/// lays ([`lay_moves`]) is what it was shown: another player's step in the
/// dark, or a token come from another board, was written by nobody while no
/// window of the game master had the board open (2026-12-22).
#[must_use]
pub fn lay_room(file: &Value, room: &Entries) -> Value {
    // The newest entry of each id: a higher version, then a lower nonce.
    let mut latest: BTreeMap<&str, (i64, i64, &str)> = BTreeMap::new();
    for (k, json) in room {
        let Some((id, v, n)) = key_of(k) else {
            continue;
        };
        let at = (v, -n, json.as_str());
        latest
            .entry(id)
            .and_modify(|was| {
                if (at.0, at.1) > (was.0, was.1) {
                    *was = at;
                }
            })
            .or_insert(at);
    }
    let mut out = file.clone();
    let Some(top) = out.as_object_mut() else {
        return out;
    };
    let nodes = top
        .entry("nodes")
        .or_insert_with(|| Value::Array(Vec::new()));
    let Some(nodes) = nodes.as_array_mut() else {
        return out;
    };
    let mut there = std::collections::BTreeSet::new();
    nodes.retain_mut(|n| {
        let Some(id) = n.get("id").and_then(Value::as_str).map(str::to_owned) else {
            return true;
        };
        there.insert(id.clone());
        if !verso_core::canvas_token::is_token_value(n) {
            return true;
        }
        let Some(e) = latest
            .get(id.as_str())
            .and_then(|(_, _, json)| serde_json::from_str::<Value>(json).ok())
        else {
            return true;
        };
        if is_deleted(&e) {
            return false;
        }
        for k in ["x", "y", "width", "height"] {
            // Whole units, as a window writes a card.
            if let (Some(is), Some(at)) = (num(n, k), num(&e, k))
                && (is - at).abs() >= 1.0
            {
                n[k] = whole(at);
            }
        }
        // Her torch, lit or put out by its owner in the room.
        if let (Some(is), Some(lit)) = (verso_core::canvas_token::torch_lit(n), torch_in(&e))
            && is != lit
        {
            verso_core::canvas_token::set_torch(n, lit);
        }
        true
    });
    for (id, (_, _, json)) in &latest {
        if there.contains(*id) || !json.contains("\"token\"") {
            continue;
        }
        let Some(e) = serde_json::from_str::<Value>(json).ok() else {
            continue;
        };
        let Some(card) = node(&e).filter(|c| verso_core::canvas_token::is_token_value(c)) else {
            continue;
        };
        if is_deleted(&e) {
            continue;
        }
        let mut card = card.clone();
        card["id"] = Value::from(*id);
        for k in ["x", "y", "width", "height"] {
            if let Some(at) = num(&e, k) {
                card[k] = whole(at);
            }
        }
        nodes.push(card);
    }
    crate::board_annotate::lay_room_annotations(&mut out, latest.values().map(|l| l.2));
    out
}

/// A board number in whole units.
fn whole(x: f64) -> Value {
    if x.abs() < 9.0e15 {
        Value::from(x.round() as i64)
    } else {
        Value::from(x)
    }
}

/// Whether the room's entry `key` is one a put among `ops` outranks: a
/// later version of the same element (a move takes its older entries away
/// as it puts the new one).
#[must_use]
pub fn outranked(ops: &[crate::board_sight::Op], key: &str) -> bool {
    let Some((id, v, n)) = key_of(key) else {
        return false;
    };
    ops.iter().any(|o| match o {
        crate::board_sight::Op::Put(k, _) => {
            key_of(k).is_some_and(|(i, pv, pn)| i == id && (pv, -pn) > (v, -n))
        }
        crate::board_sight::Op::Del(_) => false,
    })
}

/// Whether the fact `k` is one a move carries: its window's count of edits,
/// or an undo's (`board_undo::FACT`).
#[must_use]
pub fn fact_of_a_move(k: &str) -> bool {
    k.starts_with("edit:") || k.starts_with(crate::board_undo::FACT)
}

/// Whether every change of a window that only sees the board is one it may
/// send (ADR 0121 item 6's seam): a move of a token's place (T10) or, inside
/// a scene, a put the annotation judge is asked of (T10c,
/// `board_annotate::reader_annotates`); no fact but its count of edits and
/// an undo's (`board_undo::FACT`), no removal but of the entries its puts
/// outrank. Each is then judged as any player's (`board_sight::check_with`).
/// A scene kept from her (`unseen`) is none: a put over it is refused as one
/// over the empty board is — the answer would draw the scene's outline, and
/// the annotation judge, never asked of it, would let anything by.
#[must_use]
pub fn reader_edit(
    puts: &[(String, String)],
    dels: &[String],
    facts: &[&str],
    room: &Entries,
    unseen: &dyn Fn(&str) -> bool,
) -> bool {
    let ops: Vec<crate::board_sight::Op> = puts
        .iter()
        .map(|(k, v)| crate::board_sight::Op::Put(k.clone(), v.clone()))
        .collect();
    if puts.is_empty()
        || !facts.iter().all(|k| fact_of_a_move(k))
        || !dels.iter().all(|k| outranked(&ops, k))
    {
        return false;
    }
    // The scenes read only for a put that is no move (a scene's entry is
    // the board's heaviest).
    let mut scenes = None;
    puts.iter().all(|(k, json)| {
        token_move(room, k, json).is_some() || {
            let s = scenes.get_or_insert_with(|| {
                let mut all = crate::board_scene::scenes_of_room(room);
                all.retain(|(id, _)| !unseen(id));
                all
            });
            crate::board_annotate::reader_annotates(room, k, json, s)
        }
    })
}

#[cfg(test)]
#[path = "board_moves_tests.rs"]
mod tests;
