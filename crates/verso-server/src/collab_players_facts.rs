// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The facts a player's shadow of a board room is told (`collab_players`):
//! the room's own that it may know, what was saved as the account is shown
//! it, and — to one who only sees the board — which annotations are hers
//! (ADR 0124 fork 3, the maintainer, 2026-11-21), never whose another's is.


use serde_json::Value;
use yrs::Any;

use super::Meta;
use crate::board_sight::{Class, Entries, Sight};

/// The facts of the room a shadow is told: that the file was drawn in and its
/// background, nothing else. Not the edits of the others — their count tells
/// when something nobody shows the account changed — nor what was saved: that
/// one is made for the account (`saved_for`).
pub(super) fn told_facts(room: &Meta) -> Meta {
    room.iter()
        .filter(|(k, _)| matches!(k.as_str(), "seeded" | "background"))
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect()
}

/// The count of the edits in `facts`, as `collab_board::edits` counts them.
fn edits_in(facts: &Meta) -> String {
    facts
        .iter()
        .filter(|(k, _)| k.starts_with("edit:"))
        .map(|(k, v)| format!("{k}={v};"))
        .collect()
}

/// The `saved` a shadow is told: the count of its own edits when nothing waits
/// in the room, what it was told before while something does.
pub(super) fn saved_for(waiting: bool, now: &Meta, told: &Meta) -> Option<Any> {
    let was = told.get("saved");
    if waiting {
        return was.is_none().then(|| Any::String(String::new().into()));
    }
    let own = edits_in(now);
    (was != Some(&Any::String(own.clone().into()))).then(|| Any::String(own.into()))
}

/// The fact of a read-only shadow that names her own annotations' ids
/// ([`mine_of`]): a shadow's alone, never in the room's facts.
pub(super) const MINE: &str = "mine";

/// The fact a read-only shadow's window is told of which annotations are
/// hers (ADR 0124 fork 3, the maintainer, 2026-11-21): the ids, sorted and
/// one a line, of the elements her `sight` shows whose room entry the
/// server stamped with her `account` as author (`board_annotate::author_of`,
/// `canvas_keys::AUTHOR`). Hers alone: never another's id, never an
/// account, never whose another's annotation is; her window's eraser takes
/// these after a reload too (the server judges anyway, `NOT_HER_OWN`).
fn mine_of(room: &Entries, sight: &Sight, account: &str) -> Any {
    // Light (Fable 2026-11-21 server M5): only the ids some entry of which
    // names her account (the author stamp holds it) are looked at, each by
    // its own entries (the room is kept by `id\nversion\nnonce`), so a
    // refresh no longer builds a map of every element of the room.
    let mut ids: Vec<&str> = room
        .iter()
        .filter(|(_, json)| json.contains(account) && json.contains("\"by\""))
        .filter_map(|(key, _)| crate::board_sight::key_of(key).map(|(id, _, _)| id))
        .collect();
    ids.dedup();
    let mut ids: Vec<&str> = ids
        .into_iter()
        .filter(|id| matches!(sight.class.get(*id), Some(Class::Open)))
        .filter(|id| {
            let from = format!("{id}\n");
            let newest = room
                .range(from.clone()..)
                .take_while(|(k, _)| k.starts_with(&from))
                .filter_map(|(k, json)| {
                    let (i, v, n) = crate::board_sight::key_of(k)?;
                    (i == *id).then_some(((v, n), json))
                })
                .max_by_key(|(at, _)| *at);
            newest.is_some_and(|(_, json)| {
                serde_json::from_str::<Value>(json)
                    .ok()
                    .is_some_and(|v| crate::board_annotate::author_of(&v) == Some(account))
            })
        })
        .collect();
    ids.sort_unstable();
    ids.dedup();
    Any::String(ids.join("\n").into())
}

/// The [`MINE`] fact to tell a shadow (`read_only`: one who only sees the
/// board, of `account`) when it differs from what it was told (`was`).
pub(super) fn mine_told(
    room: &Entries,
    sight: &Sight,
    (read_only, account): (bool, &str),
    was: Option<&Any>,
) -> Option<(String, Any)> {
    let mine = read_only.then(|| mine_of(room, sight, account))?;
    (was != Some(&mine)).then(|| (MINE.to_owned(), mine))
}
