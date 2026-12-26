// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The initiative list of a table (ADR 0121 item 12, step T6): an ordered
//! list of characters, each with an "already acted" check, kept in the
//! server's database per table. No rounds, no turns, no delay, no roll.
//! What a player is told is cut by the server (Q15): only the entries the
//! game master shows, in their order, with no position, gap or count of the
//! others. Every type here is new, so the contract only grows (N/N-1).

use serde::{Deserialize, Serialize};
use specta::Type;

/// One entry of the list.
///
/// To the game master: `id` is the entry's own, `name` its note's name,
/// `note` its note as the window names it, `shown` whether players are told
/// of it and `seen_as` the name a player would see (the token's public face,
/// else the note's name when the player sees the note; `None` when a player
/// would see nothing, whatever `shown` says).
///
/// To a player: `id` is the entry's place in the player's own list (1, 2,
/// 3…, never the game master's id), `name` the name the player may see,
/// `shown` always true, and `note` and `seen_as` empty.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct InitiativeEntry {
    pub id: u32,
    pub name: String,
    pub acted: bool,
    pub shown: bool,
    pub note: Option<String>,
    pub seen_as: Option<String>,
}

/// What `table_initiative` and `table_initiative_edit` answer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableInitiative {
    /// The table, as the window names it (`""` on a share at the table).
    pub table: String,
    /// `owner` (the game master) or `player`.
    pub viewer: String,
    /// In their order.
    pub entries: Vec<InitiativeEntry>,
}

/// A change of the list, the game master's.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum InitiativeChange {
    /// Add a character: a token of a board (`board` and `token`, the token
    /// node's id) or a note of the table (`note`), at the end of the list.
    Add {
        note: Option<String>,
        board: Option<String>,
        token: Option<String>,
    },
    /// Show the entry to the players, or hide it.
    Show { id: u32, shown: bool },
    /// Tick the entry: it already acted, or not.
    Check { id: u32, acted: bool },
    /// Put the entry at place `to` (0 is the first).
    Move { id: u32, to: u32 },
    /// Take the entry off the list.
    Remove { id: u32 },
    /// Clear every check: the list starts again.
    Clear,
}

/// The event `table-initiative`: the list this window's person is told of
/// changed; the window asks `table_initiative` again. It is sent to a
/// player only when what that player is told changed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TableInitiativeChanged {
    pub table: String,
}
