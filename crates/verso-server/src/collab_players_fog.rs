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

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

use crate::board_sight::{self, Class, Sight};

/// The classes of the ids a canvas file holds, for `lock`, and the file as
/// the player is served it.
pub(super) fn disk_classes(
    base: &str,
    lock: &dyn Fn(&str) -> Option<String>,
    own: &dyn Fn(&str) -> bool,
) -> (Value, Sight) {
    // As the player's cut reads a file (fails closed: one that writes a key
    // twice is an empty board to them).
    let canvas: Value =
        board_sight::player_reads(base).unwrap_or_else(|| json!({ "nodes": [], "edges": [] }));
    let sight = board_sight::classes_of_own(&board_sight::entries_of_canvas(&canvas), lock, own);
    let shaped = board_sight::shape_canvas_seen(&canvas, &sight, lock);
    (shaped, sight)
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
