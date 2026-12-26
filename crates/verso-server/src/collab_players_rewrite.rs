// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A rename's rewrite of a board open in a room, laid by the server
//! (Fable 2026-11-22 server I2). A rename by a player, a co-game-master or
//! through a share leaves the rewrites of boards to the server ("o
//! servidor corrige sem contar", `share_links`); a board open in a room
//! takes no file written under it (ADR 0082 item 12), so the rewrite goes
//! in as the room's own edit, as the game master's window lays one
//! (`writeBoardLive`) and as a far teleport gives a token (`board_far`):
//! the changed nodes' elements put again, a version above the room's,
//! counted as an edit so that its windows write the file.
//!
//! Only what a rename changes is laid — a card's `file`, a text card's
//! `text`, a teleport point's `board` (ADR 0121 item 21, DECIDED
//! 2026-11-21), a scene's sounds' `src` (its ambience's and each
//! positional source's, ADR 0124 item 11, as the core rewrites them) —
//! and each only where the room still holds what the plan read
//! (invariant 11, per string): an element edited since keeps its edit,
//! and that string its old value.

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};

use serde_json::Value;
use yrs::Any;

use crate::board_sight::latest_of;
use crate::collab::{Kind, b64, event};
use crate::state::Server;

/// The fact the rewrite counts as an edit with (`collab_board::edits`).
const EDIT: &str = "edit:verso-rename";
static COUNT: AtomicU64 = AtomicU64::new(0);

/// The nodes of a board's text, by id.
fn nodes_of(text: &str) -> Option<BTreeMap<String, Value>> {
    let v: Value = serde_json::from_str(text).ok()?;
    Some(
        v["nodes"]
            .as_array()?
            .iter()
            .filter_map(|n| Some((n.get("id")?.as_str()?.to_owned(), n.clone())))
            .collect(),
    )
}

/// The rename's change of `was` into `now` laid on `card` (the room's node
/// of the same id), string by string, where it still reads as `was`:
/// whether anything was.
fn laid(card: &mut Value, was: &Value, now: &Value) -> bool {
    let mut any = false;
    for k in ["file", "text"] {
        if was.get(k) != now.get(k) && card.get(k) == was.get(k) && now.get(k).is_some() {
            card[k] = now[k].clone();
            any = true;
        }
    }
    any |= laid_sounds(card, was, now);
    any | laid_points(card, was, now)
}

/// A scene's sounds: its ambience's `src`, and each positional source's,
/// by its place in the list (the core's `set_scene_sound` names them so).
fn laid_sounds(card: &mut Value, was: &Value, now: &Value) -> bool {
    let mut any = laid_at(card, was, now, "/verso/scene/sound/src");
    let n = now
        .pointer("/verso/scene/sounds")
        .and_then(Value::as_array)
        .map_or(0, Vec::len);
    for i in 0..n {
        any |= laid_at(card, was, now, &format!("/verso/scene/sounds/{i}/src"));
    }
    any
}

/// The string at `at` changed from `was` to `now`, laid where the room
/// still holds the old one.
fn laid_at(card: &mut Value, was: &Value, now: &Value, at: &str) -> bool {
    let (Some(old), Some(new)) = (was.pointer(at), now.pointer(at)) else {
        return false;
    };
    if old == new || !new.is_string() {
        return false;
    }
    match card.pointer_mut(at) {
        Some(mine) if mine == old => {
            *mine = new.clone();
            true
        }
        _ => false,
    }
}

/// A scene's teleport points' far `board`, by the point's id.
fn laid_points(card: &mut Value, was: &Value, now: &Value) -> bool {
    let mut any = false;
    let points = |n: &Value| {
        n.pointer("/verso/scene/teleports")
            .and_then(Value::as_array)
            .cloned()
    };
    let (Some(before), Some(after)) = (points(was), points(now)) else {
        return any;
    };
    let Some(here) = card
        .pointer_mut("/verso/scene/teleports")
        .and_then(Value::as_array_mut)
    else {
        return any;
    };
    for p in &after {
        let (Some(id), Some(board)) = (p.get("id"), p.get("board")) else {
            continue;
        };
        let Some(old) = before.iter().find(|q| q.get("id") == Some(id)) else {
            continue;
        };
        if old.get("board") == Some(board) {
            continue;
        }
        if let Some(mine) = here
            .iter_mut()
            .find(|q| q.get("id") == Some(id) && q.get("board") == old.get("board"))
        {
            mine["board"] = board.clone();
            any = true;
        }
    }
    any
}

/// Lay the rewrite of the board `path` of `key` (its file `before` the
/// rename and `after`) into its open room: whether anything was (none: no
/// room, one in conflict, the texts not boards, or nothing left to change).
pub(crate) fn into_room(
    server: &Server,
    key: &str,
    path: &str,
    (before, after): (&str, &str),
) -> bool {
    let (Some(was), Some(now)) = (nodes_of(before), nodes_of(after)) else {
        return false;
    };
    let Some(room) = server.rooms.get(key, path) else {
        return false;
    };
    let mut r = verso_service::lock(&room);
    if r.kind != Kind::Board || r.conflict {
        return false;
    }
    let Some((entries, _)) = super::read_doc(&r.doc) else {
        return false;
    };
    let mut puts = Vec::new();
    for (id, n) in &now {
        let Some(old) = was.get(id).filter(|o| *o != n) else {
            continue;
        };
        let Some(mut e) = latest_of(&entries, id) else {
            continue;
        };
        if e["isDeleted"] == Value::Bool(true) {
            continue;
        }
        let Some(card) = e.pointer_mut("/customData/canvas") else {
            continue;
        };
        if !laid(card, old, n) {
            continue;
        }
        let top = entries
            .keys()
            .filter_map(|k| crate::collab_board::parse_key(k))
            .filter(|(i, _, _)| i == id)
            .map(|(_, v, _)| v)
            .max()
            .unwrap_or(0);
        let version = e["version"].as_i64().unwrap_or(0).max(top) + 1;
        let nonce = e["versionNonce"].as_i64().unwrap_or(0);
        e["version"] = Value::from(version);
        puts.push((format!("{id}\n{version}\n{nonce}"), e.to_string()));
    }
    if puts.is_empty() {
        return false;
    }
    let n = COUNT.fetch_add(1, Ordering::Relaxed);
    let count = Any::String(format!("{}-{n}", crate::db::now()).into());
    let Some(update) = super::apply_ops(&r.doc, (&puts, &[]), &[(EDIT.to_owned(), count)]) else {
        return false;
    };
    r.board.bytes = r.board.bytes.saturating_add(update.len());
    let to: Vec<String> = r
        .clients
        .iter()
        .filter(|c| !r.readers.players.holds(c))
        .cloned()
        .collect();
    let at = r.path.clone();
    server.push(
        &to,
        &event("collab-update", &at, "update", &Value::from(b64(&update))),
    );
    super::sync(server, &mut r);
    // No window of the whole board there to write it: on the file at once
    // (2026-12-22, `collab_players_own.rs`).
    super::lay_on_file(server, &mut r, |board| {
        let mut any = false;
        for n in board["nodes"].as_array_mut().into_iter().flatten() {
            let Some(id) = n.get("id").and_then(Value::as_str).map(str::to_owned) else {
                continue;
            };
            if let (Some(old), Some(new)) = (was.get(&id), now.get(&id))
                && old != new
            {
                any |= laid(n, old, new);
            }
        }
        any
    });
    drop(r);
    let _ = crate::collab::write(server, &room);
    true
}
