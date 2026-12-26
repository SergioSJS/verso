// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The picture a token wears for the players, by a name that says nothing
//! of it (the review of 2026-12-22: "Criaturas/Goblin token.png" travelled
//! beside the public name "Vulto"). A player who does not see the picture's
//! file is told `.verso-face/<name>` in the token's `image`, wherever a
//! board reaches her: its room, the file it was made from, the file as she
//! reads it, her device's copy, the ghosts of her sight. The game master's
//! windows and the file itself keep the path; so does a player for a
//! picture she sees in her list, which is hers to read by its path.
//!
//! The name is made of the folder and the path with a key of this server's
//! (`settings`), the same for every player and across restarts, so that a
//! device's copy of a board does not change by itself. It cannot be turned
//! back, nor a guess at the path confirmed. **Every request is judged
//! again** ([`real`]): the picture must be worn, now, by a token of a board
//! the account sees, and its own access still wins. An edit of hers that
//! carries the name back has the room's path put in its place ([`put_in`]).

use std::collections::BTreeMap;
use std::sync::Arc;

use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::board_sight::{Entries, Op, Sight};
use crate::campaign::Veil;
use crate::http::{ApiError, ApiResult};
use crate::scope::Scope;
use crate::state::Server;

/// The path a face's picture is read at, before its name. A path of the
/// folder may not begin with a dot, and the file route reads no file under
/// this one: it is this module's.
pub const PREFIX: &str = ".verso-face/";

/// The name of the picture at `path` for the players of `veil`'s folder;
/// `None` when this server could make no key: the face then has no picture.
#[must_use]
pub fn name(veil: &Veil, path: &str) -> Option<String> {
    if veil.faces.is_empty() {
        return None;
    }
    let mut h = Sha256::new();
    for part in [&*veil.faces, &veil.folder, &crate::campaign::key(path)] {
        h.update(part.as_bytes());
        h.update([0]);
    }
    let half: String = h.finalize()[..16]
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    Some(format!("{PREFIX}{half}"))
}

/// The pictures a player was told by their names, and the file of each: what
/// a name she asks for is looked up in ([`real`]).
pub type Told = BTreeMap<String, String>;

/// The picture of a node's token, when it has one.
fn image(node: &Value) -> Option<&str> {
    node.pointer("/verso/token/image")?.as_str()
}

/// The `image` of `face`, by its name when `hides` says she does not see
/// the file. Whether anything changed.
fn face_out(veil: &Veil, hides: &dyn Fn(&str) -> bool, face: &mut Value, told: &mut Told) -> bool {
    let Some(path) = face.get("image").and_then(Value::as_str) else {
        return false;
    };
    if path.starts_with(PREFIX) || !hides(path) {
        return false;
    }
    let path = path.to_owned();
    let Some(face) = face.as_object_mut() else {
        return false;
    };
    match name(veil, &path) {
        Some(n) => {
            face.insert("image".to_owned(), Value::String(n.clone()));
            told.insert(n, path);
        }
        None => {
            face.remove("image");
        }
    }
    true
}

/// The node as told to a player: the picture of its token, and of each
/// ghost of its scene (what her tokens saw last, ADR 0121 T12), by its name
/// when `hides` says she does not see the file. Whether anything changed.
pub fn node_out(
    veil: &Veil,
    hides: &dyn Fn(&str) -> bool,
    node: &mut Value,
    told: &mut Told,
) -> bool {
    let mut changed = false;
    if let Some(token) = node.pointer_mut("/verso/token") {
        changed |= face_out(veil, hides, token, told);
    }
    let ghosts = node
        .pointer_mut("/verso/scene/fog/ghosts")
        .and_then(Value::as_array_mut);
    for face in ghosts
        .into_iter()
        .flatten()
        .filter_map(|g| g.get_mut("face"))
    {
        changed |= face_out(veil, hides, face, told);
    }
    changed
}

/// [`node_out`] for every card of a board's file.
pub fn canvas_out(
    veil: Option<&Veil>,
    hides: &dyn Fn(&str) -> bool,
    canvas: &mut Value,
    told: &mut Told,
) {
    if let (Some(veil), Some(nodes)) = (veil, canvas.get_mut("nodes").and_then(Value::as_array_mut))
    {
        for n in nodes {
            node_out(veil, hides, n, told);
        }
    }
}

/// [`node_out`] for the elements of a room a player is shown.
pub fn sight_out(
    veil: Option<&Veil>,
    hides: &dyn Fn(&str) -> bool,
    sight: &mut Sight,
    told: &mut Told,
) {
    let Some(veil) = veil else { return };
    for v in sight.shown.values_mut() {
        if !v.contains("\"image\"") {
            continue;
        }
        let Ok(mut e) = serde_json::from_str::<Value>(v) else {
            continue;
        };
        if e.pointer_mut("/customData/canvas")
            .is_some_and(|n| node_out(veil, hides, n, told))
        {
            *v = e.to_string();
        }
    }
}

/// `node`, a player's, with the picture `was` has in place of its name.
fn node_in(veil: &Veil, was: Option<&Value>, node: &mut Value) -> bool {
    let Some(told) = image(node).filter(|i| i.starts_with(PREFIX)) else {
        return false;
    };
    let Some(path) = was
        .and_then(image)
        .filter(|p| name(veil, p).as_deref() == Some(told))
        .map(str::to_owned)
    else {
        return false;
    };
    node["verso"]["token"]["image"] = Value::String(path);
    true
}

/// The element `json` a player puts at `key`, its token's picture by the
/// path the room (`room_now`) has for it: what the judge and the room are
/// given. A name that is not this element's picture stays, and is refused
/// as any change of a token.
#[must_use]
pub fn put_in(veil: Option<&Veil>, room_now: &Entries, key: &str, json: &str) -> String {
    let whole = || -> Option<String> {
        let veil = veil?;
        if !json.contains(PREFIX) {
            return None;
        }
        let mut e = serde_json::from_str::<Value>(json).ok()?;
        let (id, _, _) = crate::board_sight::key_of(key)?;
        let was = crate::board_sight::latest_of(room_now, id)?;
        node_in(
            veil,
            was.pointer("/customData/canvas"),
            e.pointer_mut("/customData/canvas")?,
        )
        .then(|| e.to_string())
    };
    whole().unwrap_or_else(|| json.to_owned())
}

/// [`put_in`] for an edit, its puts and its operations: as it is while the
/// window draws the board in (`seeding`), which is her shadow's alone.
pub fn edit_in(
    veil: Option<&Veil>,
    room_now: &Entries,
    seeding: bool,
    (mut puts, mut ops): (Vec<(String, String)>, Vec<Op>),
) -> (Vec<(String, String)>, Vec<Op>) {
    if !seeding && veil.is_some() {
        for (k, v) in &mut puts {
            *v = put_in(veil, room_now, k, v);
        }
        for o in &mut ops {
            if let Op::Put(k, v) = o {
                *v = put_in(veil, room_now, k, v);
            }
        }
    }
    (puts, ops)
}

/// [`put_in`] for a board's file a player made, over the one on the disk.
pub fn canvas_in(veil: Option<&Veil>, disk: &Value, canvas: &mut Value) {
    let (Some(veil), Some(nodes)) = (veil, canvas.get_mut("nodes").and_then(Value::as_array_mut))
    else {
        return;
    };
    let empty = Vec::new();
    let mine = disk["nodes"].as_array().unwrap_or(&empty);
    for n in nodes {
        let was = mine.iter().find(|m| m["id"] == n["id"]);
        node_in(veil, was, n);
    }
}

/// The file `path` stands for, asked by `account`, a player: itself, but for
/// a face's picture asked by its name — not found when no token she is shown
/// wears it, or when it lies outside the share she opened (`scope`).
pub async fn real(
    server: &Arc<Server>,
    found: &crate::db::Folder,
    account: &str,
    scope: Option<&Scope>,
    asked: String,
) -> ApiResult<String> {
    let key = crate::access::key(server, found)?;
    let (s, a) = (Arc::clone(server), account.to_owned());
    let file = tokio::task::spawn_blocking(move || {
        // The boards open now first: a token chosen a picture this minute is
        // in the room before it is in the file.
        crate::collab::players::face_file(&s, &key, &a, &asked)
            .or_else(|| crate::campaign_serve::face_file(&s, &key, &a, &asked))
    })
    .await
    .map_err(|e| e.to_string())?;
    file.filter(|f| scope.is_none_or(|s| s.to_rel(f).is_some()))
        .ok_or_else(ApiError::not_found)
}
