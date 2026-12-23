// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Who stands where a player's token lands by a teleport (ADR 0121 item 21,
//! `verso_core::board_landing`): two that take one stair do not stand one
//! over the other. Pure: a room's entries in, boxes out.
//!
//! A place found taken says that something stands there. So a token counts
//! only when she is served it, or when it is another player's whom only the
//! fog keeps from her (the party on the same stair, the light not there
//! yet): **never one the game master hides, nor a creature she does not
//! see** — her token lands over it, as it did, and nothing is told.

use verso_core::board_move::Rect;
use verso_core::canvas_token::is_token_value;

use crate::board_sight::{Class, Entries, Sight, file_of, node};

/// The boxes of the tokens of a board (`entries`) that count for her whose
/// sight of it is `sight`, but the token `but`; `party`: whether some player
/// moves the token of a note.
#[must_use]
pub fn taken(
    entries: &Entries,
    but: &str,
    sight: &Sight,
    party: &dyn Fn(&str) -> bool,
) -> Vec<Rect> {
    crate::table_sight::latest(entries)
        .iter()
        .filter(|(id, v, _)| id != but && node(v).is_some_and(is_token_value))
        .filter(|(id, v, _)| match sight.class.get(id) {
            Some(Class::Open | Class::Locked) => true,
            Some(Class::Gone) => sight.fogged.contains(id) && file_of(v).is_some_and(party),
            None => false,
        })
        .filter_map(|(_, v, _)| crate::board_moves::rect(v))
        .collect()
}
