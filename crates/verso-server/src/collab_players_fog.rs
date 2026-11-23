// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A player's shadow and the fog (ADR 0121 item 8, step T11a). The fog
//! hides what touches a covered square (`verso_core::board_fog`); the game
//! master paints it and reveals it during play, so what is hidden changes
//! often. A change of what an element is to a player closes their shadow
//! (they join again, ADR 0113 H) — but a change **by the fog alone** is told
//! as the room's change it is: the element goes from their shadow, or comes
//! into it, in the next update (a few hundred bytes, not the whole board
//! again). Whatever else changed still closes it.
//!
//! A player's own token is never hidden by the fog (I3): `own` says, of a
//! token's note, whether it is theirs (`Veil::moves_token`).

use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use serde_json::{Value, json};
use verso_core::board_vision::Eyes;

use crate::board_sight::{self, Class, Entries, Sight};
use crate::campaign::Veil;
use crate::state::Server;
use crate::table_sight::{self, Vision};

/// The classes of the ids a canvas file holds, for `lock`, and the file as
/// the player is served it, with her `eyes` (ADR 0121 T12).
pub(super) fn disk_classes(
    base: &str,
    lock: &dyn Fn(&str) -> Option<String>,
    own: &dyn Fn(&str) -> bool,
    eyes: &Arc<Eyes>,
) -> (Value, Sight) {
    // As the player's cut reads a file (fails closed: one that writes a key
    // twice is an empty board to them).
    let canvas: Value =
        board_sight::player_reads(base).unwrap_or_else(|| json!({ "nodes": [], "edges": [] }));
    let sight =
        board_sight::classes_of_seen(&board_sight::entries_of_canvas(&canvas), lock, own, eyes);
    let shaped = board_sight::shape_canvas_seen(&canvas, &sight, lock);
    (shaped, sight)
}

/// The entries a board room's scenes with vision are read from (fix of
/// 2026-11-18, found on the QA server): the room's own once a window of
/// the whole board drew the file into it (`meta.seeded`). Before that the
/// room holds no scene — the server cannot draw a board, and a player's
/// window draws the file into her shadow only — which is the room of
/// players alone: the game master's window on a folder of his own synced
/// to the server, players there before him, a room made again after the
/// file changed on disk. Its scenes are then the file it was made from
/// (`meta.base`, as a player's cut reads it), what the room took since laid
/// over (a token a player moved: its version outranks the file's 0). Read
/// from the room alone, every scene with vision was none: the token view
/// refused, and each player's eyes none (her scene covered whole) until a
/// window of the whole board joined again.
pub(crate) fn vision_entries<'a>(
    entries: &'a Entries,
    seeded: bool,
    base: &str,
) -> Cow<'a, Entries> {
    // Seeded, or neither the file nor the room holds a scene with vision or
    // light: nothing of the file to read (a board of a few hundred cards
    // and no scene was parsed twice and copied whole on every player's
    // join, +40 % of it; tests_join_speed on the Windows VM).
    if seeded
        || (!table_sight::may_hold_vision(base)
            && !entries.values().any(|j| table_sight::may_hold_vision(j)))
    {
        return Cow::Borrowed(entries);
    }
    over_file(entries, base)
}

/// The entries of a room no window of the whole board drew in: the file it
/// was made from (`meta.base`, as a player's cut reads it), the room's own
/// laid over. Whatever its scenes hold: which scenes a player is served
/// (`table_scene_seen`) is judged from these, or a room of players alone
/// held no scene, and her fogged map, her video map, were none (the
/// server's end-to-end tests of 2026-11-22).
pub(crate) fn over_file<'a>(entries: &'a Entries, base: &str) -> Cow<'a, Entries> {
    let Some(canvas) = board_sight::player_reads(base) else {
        return Cow::Borrowed(entries);
    };
    let mut all = board_sight::entries_of_canvas(&canvas);
    all.extend(entries.iter().map(|(k, v)| (k.clone(), v.clone())));
    Cow::Owned(all)
}

/// What a shadow's sight of a room is judged over: the room's own entries
/// once a window of the whole board drew the file into it (`meta.seeded`);
/// before that the board as it is now, the file under the room
/// ([`over_file`]). Judged from the room alone, a room only players opened
/// held no scene, no wall, no light: her token's move was served her out
/// of any scene, another's token in the dark as in the open, and her eyes
/// were none (the real-phone test of 2026-11-22, all black then all white).
pub(super) fn judged_over<'a>(entries: &'a Entries, seeded: bool, base: &str) -> Cow<'a, Entries> {
    if seeded {
        return Cow::Borrowed(entries);
    }
    over_file(entries, base)
}

/// What a shadow of a room no window drew in is told, of a sight judged
/// over the file ([`judged_over`]): the room's own entries alone. The
/// file's are drawn by her window from the board it is served (`meta.base`,
/// [`super::read::told_base`]), and a file's entry is no element a window
/// can draw.
pub(super) fn room_own(sight: &mut Sight, room: &Entries, seeded: bool) {
    if !seeded {
        sight.shown.retain(|k, _| room.contains_key(k));
    }
}

/// The room a table player's edit is judged against (ADR 0121 T10): the
/// room's own once a window of the whole board drew the file into it;
/// before that, the file under the room ([`over_file`]) — read from the
/// room alone, a room only players opened held neither her token nor its
/// scene, and her move of her own token was refused (the real-phone test
/// of 2026-11-22). Each token she puts that the room holds no entry of is
/// seated as the file has it: her window's element at the file's place,
/// with the file's node, so that her put is judged as a move from there,
/// through the file's walls, and of nothing but its place
/// (`board_moves::token_move`).
pub(super) fn judged_room<'a>(
    room: &'a Entries,
    seeded: bool,
    base: &str,
    puts: &[(String, String)],
) -> Cow<'a, Entries> {
    if seeded {
        return Cow::Borrowed(room);
    }
    let Cow::Owned(mut all) = over_file(room, base) else {
        return Cow::Borrowed(room);
    };
    let held = |id: &str| {
        room.keys()
            .any(|k| board_sight::key_of(k).is_some_and(|(i, _, _)| i == id))
    };
    for (k, json) in puts {
        let Some((id, _, _)) = board_sight::key_of(k).filter(|(id, _, _)| !held(id)) else {
            continue;
        };
        let at = format!("{id}\n0\n0");
        if let Some(seat) = all.get(&at).and_then(|file| seated(file, id, json)) {
            all.insert(at, seat);
        }
    }
    Cow::Owned(all)
}

/// Her element `json` of the file's token `file` (its pseudo-room entry,
/// `entries_of_canvas`) at the file's place and with the file's node; `None`
/// when `file` is no token's or `json` no element of it.
fn seated(file: &str, id: &str, json: &str) -> Option<String> {
    let stub: Value = serde_json::from_str(file).ok()?;
    let n = board_sight::node(&stub).filter(|n| verso_core::canvas_token::is_token_value(n))?;
    let mut seat: Value = serde_json::from_str(json).ok()?;
    let e = seat.as_object_mut()?;
    if e.get("id").and_then(Value::as_str) != Some(id) {
        return None;
    }
    for k in ["x", "y", "width", "height"] {
        match n.get(k).filter(|v| v.is_number()) {
            Some(v) => {
                e.insert(k.to_owned(), v.clone());
            }
            None if matches!(k, "x" | "y") => return None,
            None => {}
        }
    }
    let data = e.entry("customData").or_insert_with(|| json!({}));
    data.as_object_mut()?.insert("canvas".to_owned(), n.clone());
    Some(seat.to_string())
}

/// What `account` (its view of the table, `view`) is shown of the scenes
/// with vision of the room `(key, path)` (ADR 0121 T12): its units' memory
/// written, as a shadow is made. No view (a share's window at no table):
/// none, a scene with vision covered.
pub(super) fn eyes_of(
    server: &Server,
    (key, path): (&str, &str),
    entries: &Entries,
    view: Option<&Veil>,
    account: &str,
) -> Arc<Eyes> {
    let vision = Vision::of(server, key, path, entries, view);
    eyes_with(server, vision.as_ref(), view, account)
}

/// [`eyes_of`] with the room's scenes with vision read once for every
/// shadow.
pub(super) fn eyes_with(
    server: &Server,
    vision: Option<&Vision>,
    view: Option<&Veil>,
    account: &str,
) -> Arc<Eyes> {
    match (vision, view) {
        (Some(vi), Some(v)) => vi.eyes(server, account, v, true),
        _ => Eyes::none(),
    }
}

/// The keys a shadow loses as it follows the room: every key it was told
/// that is not shown now, and — of an element it was told and that is not
/// shown at all any more — every key its copy holds (`now`): her window's
/// own versions of it, the bumps Excalidraw makes on load and render that
/// the room never took (echoes), would otherwise keep it drawn there (the
/// QA server of 2026-11-18: an element behind a wall stayed in her window
/// after vision was turned on). What only her window drew in (a room no
/// window of the whole board seeded yet) was never told, and stays.
pub(super) fn dels_of(told: &Entries, now: &Entries, shown: &Entries) -> Vec<String> {
    let id_of = |k: &str| crate::collab_board::parse_key(k).map(|(id, _, _)| id.to_owned());
    let ids_shown: BTreeSet<String> = shown.keys().filter_map(|k| id_of(k)).collect();
    let mut out: BTreeSet<String> = BTreeSet::new();
    let mut went: BTreeSet<String> = BTreeSet::new();
    for k in told.keys().filter(|k| !shown.contains_key(*k)) {
        out.insert(k.clone());
        if let Some(id) = id_of(k).filter(|i| !ids_shown.contains(i)) {
            went.insert(id);
        }
    }
    out.extend(
        now.keys()
            .filter(|k| !shown.contains_key(*k) && id_of(k).is_some_and(|i| went.contains(&i)))
            .cloned(),
    );
    out.into_iter().collect()
}

/// Every string under a `file` key in `json`, wherever it is: the names a
/// card may name. More than the cards' is harmless (each is only asked of
/// the folder); fewer would lock the card.
pub(super) fn file_names_in(json: &str, out: &mut BTreeSet<String>) {
    fn walk(v: &Value, out: &mut BTreeSet<String>) {
        match v {
            Value::Object(m) => {
                for (k, x) in m {
                    match (k.as_str(), x) {
                        ("file", Value::String(s)) => {
                            out.insert(s.clone());
                        }
                        _ => walk(x, out),
                    }
                }
            }
            Value::Array(a) => a.iter().for_each(|x| walk(x, out)),
            _ => {}
        }
    }
    if let Ok(v) = serde_json::from_str::<Value>(json) {
        walk(&v, out);
    }
}

/// Whether what some element is to the player changed from `was` to `now`
/// by more than the fog: an element hidden by the fog now (`now_fogged`) or
/// hidden by it before (`was_fogged`) changes by the fog alone. An id in one
/// and not the other is no change (a new element, one removed).
pub(super) fn beyond_fog(
    was: &BTreeMap<String, Class>,
    now: &BTreeMap<String, Class>,
    (was_fogged, now_fogged): (&BTreeSet<String>, &BTreeSet<String>),
) -> bool {
    was.iter().any(|(id, c)| match now.get(id) {
        Some(n) if n != c => {
            let by_fog = (*n == Class::Gone && now_fogged.contains(id))
                || (*c == Class::Gone && was_fogged.contains(id));
            !by_fog
        }
        _ => false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::board_sight::{Entries, Op, check, lay_over, see};

    /// A fog item of the scene "s" (ADR 0121 T11a′).
    fn item(id: &str, op: Value, version: i64) -> Value {
        json!({ "id": id, "type": "rectangle", "x": 10, "y": 10, "width": 8, "height": 8, "version": version, "versionNonce": 1,
            "locked": true, "opacity": 0, "customData": { "verso": { "fog": { "of": "s", "n": 1, "op": op } } } })
    }

    fn disk() -> Value {
        json!({ "nodes": [{ "id": "s", "type": "group", "x": 0, "y": 0, "width": 800, "height": 600,
                "verso": { "scene": { "version": 1 } } }],
            "edges": [],
            "verso": { "version": 1, "drawing": [item("zqfog1", json!(["rect", "cover", 400, 0, 400, 600]), 1)] } })
    }

    #[test]
    fn a_players_file_makes_changes_or_deletes_no_fog_item() {
        let none = |_: &str| None;
        let sees = |_: &str| true;
        let d = disk();
        // Hers, made of what she is served: no item at all.
        let mut hers = board_sight::shape_canvas(&d, &none);
        assert!(!hers.to_string().contains("zqfog"), "{hers}");
        // Laid over the disk, the item she never saw is kept.
        let out = lay_over(&d, &hers, &none, &sees).expect("laid over");
        assert!(out.to_string().contains("zqfog1"), "{out}");
        // A fog item of hers: refused, a reveal or a cover alike.
        for op in [
            json!(["all", "reveal"]),
            json!(["rect", "cover", 0, 0, 9, 9]),
        ] {
            let mut with = hers.clone();
            with["verso"]["drawing"] = json!([item("hersfog", op, 1)]);
            assert!(lay_over(&d, &with, &none, &sees).is_none());
        }
        // The game master's, changed by its id: the disk's stays.
        hers["verso"]["drawing"] = json!([item("zqfog1", json!(["all", "reveal"]), 9)]);
        let out = lay_over(&d, &hers, &none, &sees).expect("laid over");
        assert!(out.to_string().contains("\"cover\""), "{out}");
        assert!(!out.to_string().contains("\"reveal\""), "{out}");
    }

    #[test]
    fn a_players_edit_of_the_room_makes_changes_or_deletes_no_fog_item() {
        let room: Entries = board_sight::entries_of_canvas(&disk());
        let sight = see(&room, &|_| None);
        assert_eq!(sight.class.get("zqfog1"), Some(&Class::Gone));
        let none = |_: &str| None;
        let sees = |_: &str| true;
        let disk_classes = BTreeMap::new();
        let put = |id: &str, version: i64, op: Value| {
            let v = item(id, op, version);
            Op::Put(format!("{id}\n{version}\n1"), v.to_string())
        };
        for ops in [
            vec![put("hersfog", 1, json!(["all", "reveal"]))],
            vec![put("zqfog1", 2, json!(["all", "reveal"]))],
            vec![Op::Del("zqfog1\n0\n0".to_owned())],
        ] {
            assert!(check(&ops, &room, &sight, &disk_classes, &none, &sees).is_err());
        }
    }

    fn classes(list: &[(&str, Class)]) -> BTreeMap<String, Class> {
        list.iter().map(|(i, c)| ((*i).to_owned(), *c)).collect()
    }

    fn ids(list: &[&str]) -> BTreeSet<String> {
        list.iter().map(|i| (*i).to_owned()).collect()
    }

    #[test]
    fn a_change_by_the_fog_alone_is_no_change_of_sight() {
        let was = classes(&[("a", Class::Open), ("b", Class::Gone), ("c", Class::Locked)]);
        // The fog took "a" and gave back "b".
        let now = classes(&[("a", Class::Gone), ("b", Class::Open), ("c", Class::Locked)]);
        assert!(!beyond_fog(&was, &now, (&ids(&["b"]), &ids(&["a"]))));
        // Not the fog's: closed.
        assert!(beyond_fog(&was, &now, (&ids(&[]), &ids(&["a"]))));
        assert!(beyond_fog(&was, &now, (&ids(&["b"]), &ids(&[]))));
        // A card locked or opened is never the fog's.
        let locked = classes(&[("a", Class::Open), ("b", Class::Gone), ("c", Class::Open)]);
        assert!(beyond_fog(&was, &locked, (&ids(&["c"]), &ids(&["c"]))));
        // A locked card under the fog, and back.
        let fogged = classes(&[("a", Class::Open), ("b", Class::Gone), ("c", Class::Gone)]);
        assert!(!beyond_fog(&was, &fogged, (&ids(&[]), &ids(&["c"]))));
        assert!(!beyond_fog(&fogged, &was, (&ids(&["c"]), &ids(&[]))));
    }
}
