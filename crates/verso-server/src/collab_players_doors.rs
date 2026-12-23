// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The doors of a board, as an edit changes them (the play test of
//! 2026-12-22). A player's window asks which doors she sees
//! (`table_doors_seen`) when her board changes or the table's doors turn.
//! The game master who puts a door in a wall that stands, or says that a
//! secret door is one no longer, changes nothing of what she is served — no
//! wall ever is, and a shut door stops her eyes as the wall did — so the
//! door before her stayed a bare wall until her token moved.
//!
//! So each player's shadow keeps the doors the room had when it last
//! followed it, and when they are others now her windows are told to ask
//! again: only for a door she faces, before or after the edit. Of a door
//! she does not see she hears nothing, as in
//! `table_doors_seen::tell_players`.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use verso_core::board_move::Scene;
use verso_core::board_vision::Eyes;

use super::Shadow;
use crate::board_sight::Entries;
use crate::campaign::Veil;
use crate::collab_board::parse_key;
use crate::state::Server;
use crate::table_sight::Vision;

/// A door as its scene's file has it, its place on the board: never one
/// that is secret.
#[derive(Debug, Clone, PartialEq)]
struct Door {
    wall: String,
    line: [f64; 4],
    open: bool,
    locked: bool,
}

/// A scene the players may see, with its doors.
#[derive(Debug, Clone)]
pub(super) struct Doored {
    played: Arc<Scene>,
    fogged: bool,
    doors: Vec<Door>,
}

/// The doors of a board, by scene.
pub(super) type Doors = Arc<BTreeMap<String, Doored>>;

/// The doors of the board `entries` holds. Nothing is read but the scenes
/// with a door, a big one once (`scene_cache`).
pub(super) fn doors_of(entries: &Entries) -> Doors {
    let ids: BTreeSet<&str> = entries
        .iter()
        .filter(|(_, json)| json.contains("\"door\""))
        .filter_map(|(k, _)| parse_key(k).map(|(id, _, _)| id))
        .collect();
    if ids.is_empty() {
        return Doors::default();
    }
    let theirs: Entries = entries
        .iter()
        .filter(|(k, _)| parse_key(k).is_some_and(|(id, _, _)| ids.contains(id)))
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    let out = crate::table_sight::latest(&theirs)
        .into_iter()
        .filter(|(_, _, json)| !verso_core::board_sight::secret_as_the_file_reads_it(json))
        .filter_map(|(id, el, json)| {
            let scene = crate::table_doors_seen::scene_of(&el)?;
            let [x, y, _, _] = verso_core::board_fog::place_of(&el)?;
            let doors = crate::table_doors_seen::doors_in(scene, (x, y))
                .filter(|d| !d.secret)
                .map(|d| Door {
                    wall: d.wall.to_owned(),
                    line: d.line,
                    open: d.open,
                    locked: d.locked,
                })
                .collect();
            Some((
                id,
                Doored {
                    played: verso_core::scene_cache::scene_of_entry(&json)?,
                    fogged: crate::table_doors_seen::fogged(scene),
                    doors,
                },
            ))
        })
        .collect();
    Arc::new(out)
}

/// The doors that are in one of the two and not in the other as it is.
fn others<'a>(was: &'a [Door], now: &'a [Door]) -> impl Iterator<Item = &'a Door> {
    let gone = was.iter().filter(|d| !now.contains(d));
    gone.chain(now.iter().filter(|d| !was.contains(d)))
}

/// The windows of the shadow `sh` are told to ask for its doors again, when
/// one she faces is another in `now` than when it last followed the room;
/// never one of a scene that is not hers in `sight`, what she sees now.
pub(super) fn tell(
    server: &Server,
    (sh, sight): (&Shadow, &crate::board_sight::Sight),
    now: &Doors,
    (vision, eyes, veil): (Option<&Vision>, &Eyes, Option<&Veil>),
    board: &str,
) {
    if veil.is_none() || Arc::ptr_eq(&sh.doors, now) {
        return;
    }
    let ids: BTreeSet<&String> = sh.doors.keys().chain(now.keys()).collect();
    let faced = ids.into_iter().any(|id| {
        if sight.unseen(id) {
            return false;
        }
        let (was, is) = (sh.doors.get(id), now.get(id));
        // A scene whose last door was taken away has none to list now.
        let Some(s) = is.or(was) else {
            return false;
        };
        let doors = |of: Option<&Doored>| of.map(|s| s.doors.clone()).unwrap_or_default();
        let open = |wall: &str, start: bool| vision.and_then(|v| v.door(id, wall)).unwrap_or(start);
        let view = eyes.scenes.get(id.as_str()).map(AsRef::as_ref);
        others(&doors(was), &doors(is)).any(|d| {
            crate::table_doors_seen::before_her(&s.played, &d.line, (view, s.fogged), &open)
        })
    });
    if faced {
        let to: Vec<String> = sh.clients.iter().cloned().collect();
        crate::table_fog_tell::told(
            server,
            (&to, "table-doors-seen"),
            (veil, sh.scope.as_ref()),
            board,
        );
    }
}
