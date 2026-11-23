// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A version brought back while its note is live (ADR 0091 item 5): it
//! goes through the room — one edit every window in it sees at once, then
//! written — never behind the room's back, where the room would take it
//! for a change from outside and stop for its people to choose. And the
//! rooms a rename or a deletion took the file of, closed.

use super::*;

/// Bring `bytes`, a version of the file at `path`, back through its room:
/// over the revision the window read — refused as `changed`, nothing
/// written, when the room has written since or stopped on a change from
/// outside (invariant 11) — as one edit, then written at once; the
/// revision written. `Ok(None)` when no room takes it and the caller
/// writes the file: no room; a board with nothing waiting (its windows
/// draw the file again, as after any change from outside); a text whose
/// line ends are mixed, which a room cannot hold.
pub fn restore_through(
    server: &Server,
    key: &str,
    path: &str,
    bytes: &[u8],
    revision: Option<&str>,
) -> Result<Option<String>, ContractError> {
    let Some(room) = server.rooms.get(key, path) else {
        return Ok(None);
    };
    {
        let mut r = lock(&room);
        if r.conflict {
            return Err(changed("the file changed on disk: choose first"));
        }
        if revision != Some(r.revision.as_str()) {
            return Err(changed("the note changed since it was read"));
        }
        if r.kind == Kind::Board {
            if r.waiting() {
                return Err(changed(
                    "the board is being edited: restore once its edits are saved",
                ));
            }
            return Ok(None);
        }
        let Some((text, crlf)) = std::str::from_utf8(bytes).ok().and_then(normalized) else {
            return Ok(None);
        };
        if let Some(update) = apply_text(&r.doc, &text) {
            tell(
                server,
                &r,
                None,
                &event("collab-update", path, "update", &json!(b64(&update))),
            );
        }
        r.crlf = crlf;
    }
    write(server, &room).map(Some)
}

/// A board as its room holds it now: the file the room was made from (its
/// `base`) and the elements the windows put since, by id; `None` when no
/// room holds it (ADR 0121 T11b: the fog a map's tiles are masked by is the
/// room's, never a file a few seconds behind it).
pub fn board_elements(
    server: &Server,
    key: &str,
    path: &str,
) -> Option<(
    String,
    std::collections::BTreeMap<String, serde_json::Value>,
)> {
    let room = server.rooms.get(key, path)?;
    let r = lock(&room);
    if r.kind != Kind::Board {
        return None;
    }
    let base = {
        use yrs::Map;
        let meta = r.doc.get_or_insert_map(crate::collab_board::META);
        let txn = r.doc.transact();
        match meta.get(&txn, "base") {
            Some(yrs::Out::Any(yrs::Any::String(s))) => s.to_string(),
            _ => String::new(),
        }
    };
    Some((base, crate::collab_board::elements(&r.doc)))
}

/// What the table keeps of a board's sight changed (ADR 0121 T12: a door
/// toggled, a live drag's place, a reset, the fog's scope): its room's
/// players' shadows follow, as for a change of the room. Nothing when the
/// board has no room open.
pub fn sight_changed(server: &Server, key: &str, path: &str) {
    let Some(room) = server.rooms.get(key, path) else {
        return;
    };
    let mut r = lock(&room);
    if r.kind == Kind::Board {
        players::sync(server, &mut r);
    }
}

/// The board's room's entries as its scenes with vision are read from
/// (`id\nversion\nnonce` → the element's JSON): the room's, over the file
/// it was made from while no window of the whole board drew it in
/// (`collab_players_fog::vision_entries`); `None` when no room of it is
/// open.
pub fn board_entries(
    server: &Server,
    key: &str,
    path: &str,
) -> Option<crate::board_sight::Entries> {
    let room = server.rooms.get(key, path)?;
    let r = lock(&room);
    entries_of_room(&r)
}

/// The board's room's entries as the board is now, whatever its scenes
/// hold: the room's once a window of the whole board drew the file into
/// it, else the file it was made from with the room's laid over
/// (`collab_players_fog::over_file`); `None` when no room of it is open.
pub fn board_entries_now(
    server: &Server,
    key: &str,
    path: &str,
) -> Option<crate::board_sight::Entries> {
    let room = server.rooms.get(key, path)?;
    let r = lock(&room);
    let (out, seeded, base) = raw_entries(&r)?;
    if seeded {
        return Some(out);
    }
    Some(players::over_file(&out, &base).into_owned())
}

/// The state vector of the room of `path` (`None`: no room open): what
/// changes with every edit it takes, cheaply read (`table_scene_seen::mark`).
pub fn room_mark(server: &Server, key: &str, path: &str) -> Option<Vec<u8>> {
    use yrs::updates::encoder::Encode;
    let room = server.rooms.get(key, path)?;
    let r = lock(&room);
    Some(r.doc.transact().state_vector().encode_v1())
}

/// [`board_entries_now`] of a room already held; `None` when it is no
/// board's.
pub fn entries_now_of_room(r: &Room) -> Option<crate::board_sight::Entries> {
    let (out, seeded, base) = raw_entries(r)?;
    if seeded {
        return Some(out);
    }
    Some(players::over_file(&out, &base).into_owned())
}

/// [`board_entries`] of a room already held; `None` when it is no board's.
pub fn entries_of_room(r: &Room) -> Option<crate::board_sight::Entries> {
    let (out, seeded, base) = raw_entries(r)?;
    Some(players::vision_entries(&out, seeded, &base).into_owned())
}

/// A board room's own entries, whether a window of the whole board drew
/// the file into it (`meta.seeded`), and the file it was made from.
fn raw_entries(r: &Room) -> Option<(crate::board_sight::Entries, bool, String)> {
    use yrs::{Map, types::ToJson};
    if r.kind != Kind::Board {
        return None;
    }
    let map = r.doc.get_or_insert_map(crate::collab_board::ELEMENTS);
    let meta = r.doc.get_or_insert_map(crate::collab_board::META);
    let txn = r.doc.transact();
    let mut out = crate::board_sight::Entries::new();
    for (k, v) in map.iter(&txn) {
        if let yrs::Any::String(s) = v.to_json(&txn) {
            out.insert(k.to_owned(), s.to_string());
        }
    }
    let seeded = meta.get(&txn, "seeded").is_some();
    let base = match meta.get(&txn, "base") {
        Some(yrs::Out::Any(yrs::Any::String(s))) => s.to_string(),
        _ => String::new(),
    };
    Some((out, seeded, base))
}

/// After a rename, a move or a deletion: the rooms whose file went away — a
/// board's and a text's too, never for being no note — are closed. The
/// rooms' locks are taken before the folder's, as everywhere.
pub fn close_missing(server: &Server, key: &str, client: &str) {
    let open: Vec<String> = server
        .rooms
        .of_folder(key)
        .iter()
        .map(|r| lock(r).path.clone())
        .collect();
    let gone = server.service.with(client, |ws| {
        let listed = |p: &String| ws.entries().iter().any(|e| e.path == *p);
        Ok(open.into_iter().filter(|p| !listed(p)).collect::<Vec<_>>())
    });
    for path in gone.unwrap_or_default() {
        close(server, key, &path);
    }
}
