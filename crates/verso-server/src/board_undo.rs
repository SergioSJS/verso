// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A table player's undo of her own token's last move (the maintainer's
//! decision of 2026-11-19: "ctrl+z deveria desfazer movimento de token
//! também, mesmo no modo Jogar"; ADR 0121 items 5, 20, 21). Pure: records,
//! entries and scenes in, answers out.
//!
//! Her window sends an undo exactly as a move (a put of her token's element
//! with only its place changed) and, in the same update, the fact
//! `back:<its Yjs client>` = `"<token id>\n<n>"`, `n` changed on every
//! undo ([`FACT`]). The room keeps, per token, the last judged move of a
//! table player it accepted ([`Last`], in memory: lost on a restart or when
//! the room is made again). A flagged put is an **undo** when it reverses
//! that record exactly ([`Last::undone_by`]): her account's, the token not
//! moved since by anyone (its latest entry in the room is still the one the
//! move put, [`Undos::candidates`]), from where the move ended to where it
//! started. Then:
//!
//! - after a plain move, it is judged as any move (walls, doors as the
//!   table keeps them, bounds, pause), and never fires a teleport point;
//! - after a teleport (only the room moves a token between scenes, item
//!   21), it crosses back: refused as `BLOCKED` when the scene she left is
//!   one she does not see, as `PAUSED` when that scene or the one she is in
//!   is paused, else judged from the point's square back to her square, in
//!   the scene she left ([`judge`]).
//!
//! Any other flagged put is a plain move, judged as one. Every refusal is a
//! plain move's words: nothing tells her of a hidden point, a hidden scene
//! or another's move. The record never reaches a window, and the fact never
//! reaches the room (`collab_players_moves::room_facts`).

use std::collections::{BTreeMap, BTreeSet};

use verso_core::board_move::{BLOCKED, PAUSED, Play, Rect, Scene, judge_move_resized, scene_at};

use crate::board_sight::{Entries, key_of};

/// The fact a window's undo carries: `back:<its Yjs client>`.
pub const FACT: &str = "back:";

/// The longest value of the fact a room reads (a token's id and a count).
const FACT_MOST: usize = 512;

/// Whether `(k, v)` is the fact of an undo a player may set.
#[must_use]
pub fn fact_ok(k: &str, v: &yrs::Any) -> bool {
    k.starts_with(FACT) && matches!(v, yrs::Any::String(s) if s.len() <= FACT_MOST)
}

/// The tokens an edit's facts name as undone.
#[must_use]
pub fn flagged<'a>(facts: impl IntoIterator<Item = (&'a str, &'a yrs::Any)>) -> BTreeSet<String> {
    facts
        .into_iter()
        .filter(|(k, v)| fact_ok(k, v))
        .filter_map(|(_, v)| match v {
            yrs::Any::String(s) => Some(s.split_once('\n').map_or(&**s, |(id, _)| id).to_owned()),
            _ => None,
        })
        .collect()
}

fn same(a: &Rect, b: &Rect) -> bool {
    a.iter().zip(b).all(|(x, y)| (x - y).abs() < 1e-6)
}

/// A table player's last judged move of a token the room took.
#[derive(Debug, Clone, PartialEq)]
pub struct Last {
    /// Whose move it was.
    pub account: String,
    /// Where the token stood.
    pub from: Rect,
    /// Where the room put it: the move's end, or the far end of the point
    /// it stepped onto.
    pub to: Rect,
    /// The point's square she stepped onto, when the room teleported her.
    pub via: Option<Rect>,
    /// The room's entry the move put (`id\nversion\nnonce`).
    pub key: String,
}

impl Last {
    /// Whether a move `from → to` undoes this one: `Some(via)` when it does.
    #[must_use]
    pub fn undone_by(&self, from: &Rect, to: &Rect) -> Option<Option<Rect>> {
        (same(from, &self.to) && same(to, &self.from)).then_some(self.via)
    }
}

/// The room's records, one per token.
#[derive(Debug, Default)]
pub struct Undos {
    by: BTreeMap<String, Last>,
}

/// Whether the room's latest entry of the token `id` is still `key`: no
/// entry of it at a version as high but that one.
fn current(room: &Entries, id: &str, key: &str) -> bool {
    let Some((_, version, _)) = key_of(key) else {
        return false;
    };
    room.contains_key(key)
        && room
            .keys()
            .filter_map(|k| key_of(k).map(|p| (k, p)))
            .all(|(k, (i, v, _))| i != id || v < version || k == key)
}

impl Undos {
    /// The records an edit of `account` may undo: of the tokens its facts
    /// flag, hers, and the token not moved since (`room` as it is now).
    #[must_use]
    pub fn candidates(
        &self,
        account: &str,
        flagged: &BTreeSet<String>,
        room: &Entries,
    ) -> BTreeMap<String, Last> {
        flagged
            .iter()
            .filter_map(|id| Some((id, self.by.get(id)?)))
            .filter(|(id, l)| l.account == account && current(room, id, &l.key))
            .map(|(id, l)| (id.clone(), l.clone()))
            .collect()
    }

    /// The token `id` moved by `account`, as the room took it.
    pub fn moved(&mut self, id: &str, last: Last) {
        self.by.insert(id.to_owned(), last);
    }

    /// The token `id` put again by `account` where it stands (`key` the
    /// room's entry before, `now` the one put): her record follows it.
    pub fn stood(&mut self, id: &str, account: &str, (key, now): (&str, &str)) {
        if let Some(l) = self.by.get_mut(id)
            && l.account == account
            && l.key == key
        {
            now.clone_into(&mut l.key);
        }
    }

    /// The record of the token `id`, if any.
    #[must_use]
    pub fn get(&self, id: &str) -> Option<&Last> {
        self.by.get(id)
    }
}

/// An undo `from → to` judged (`via`: the point's square of the teleport it
/// undoes), with a plain move's words: `unseen` is whether she does not see
/// a scene, as the room's check reads it.
///
/// # Errors
/// `BLOCKED` or `PAUSED`, the words of `verso_core::board_move`.
pub fn judge<S: AsRef<Scene>>(
    scenes: &[S],
    (from, to): (&Rect, &Rect),
    via: Option<Rect>,
    play: &Play<'_>,
    unseen: &dyn Fn(&str) -> bool,
) -> Result<(), &'static str> {
    // The box it goes back to is her record's own, at its size there (a
    // move that set it down at its size in cells, a free-sized token's
    // teleport): judged as a move, its size taken.
    let Some(p) = via else {
        return judge_move_resized(scenes, from, to, play).map_err(|r| r.words());
    };
    let Some(left) = scene_at(scenes, to) else {
        return Err(BLOCKED);
    };
    if unseen(&left.id) {
        return Err(BLOCKED);
    }
    let here = scene_at(scenes, from);
    if (play.paused)(&left.id) || here.is_some_and(|s| (play.paused)(&s.id)) {
        return Err(PAUSED);
    }
    judge_move_resized(scenes, &p, to, play).map_err(|r| r.words())
}

#[cfg(test)]
#[path = "board_undo_tests.rs"]
mod tests;
