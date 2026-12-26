// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The file of a board room no window that sees the whole board is in, made
//! by the server alone (2026-12-22). A board's file is made by its windows
//! (`collab_board.rs`): a game master's of all of it, a player's of the
//! tokens' places and the annotations, laid over the disk's
//! (`shadow_canvas`). A token a teleport gave a board only players had open
//! was in no player's file — hers holds the places of the tokens the disk
//! has — and stayed in the server's memory until the game master opened that
//! board: a restart lost it, its old board having let it go. The same for
//! the links a rename rewrote there.
//!
//! So what players change is written with no window's file: every token
//! where the room has it, and every annotation of theirs
//! ([`crate::board_moves::lay_room`]), over the file as it is on disk. All
//! of it was judged as the room took it.

use serde_json::Value;

use super::shadow_canvas::{types, whole_edits};
use crate::board_sight;
use crate::collab::{Kind, Room, event};
use crate::state::Server;

/// Whether a window in the room sees the whole board and may type: it makes
/// the board's file itself.
fn whole_window(server: &Server, r: &Room) -> bool {
    r.clients
        .iter()
        .any(|c| !r.readers.players.holds(c) && types(server, c))
}

/// The file of the room as it is now, and whether it is the one on disk
/// already. `None`: a window has to make it — one of the whole board is in
/// the room, or the room holds edits only a window can turn into a file
/// (the whole board's, or those of a player who edits it) — or the file
/// changed on disk.
pub(in super::super) fn own_file(server: &Server, r: &Room) -> Option<(String, bool)> {
    if r.kind != Kind::Board
        || r.conflict
        || r.board.drawn
        || whole_window(server, r)
        || whole_edits(&r.doc, &r.writers) != r.board.whole_saved
    {
        return None;
    }
    let disk = super::super::read(server, &r.key, &r.path).ok()?;
    if disk.revision != r.revision {
        return None;
    }
    let was = board_sight::player_reads(&disk.text)?;
    let (room, _) = super::read_doc(&r.doc)?;
    let now = crate::board_moves::lay_room(&was, &room);
    if now == was {
        return Some((disk.text, true));
    }
    Some((now.to_string(), false))
}

/// The file of the board room `r` changed by `f` (`false`: nothing to
/// change), over the revision the room was last written at, when no window
/// of the whole board is there to write it: whether it was. What waits in
/// the room still waits.
pub(crate) fn lay_on_file(
    server: &Server,
    r: &mut Room,
    f: impl FnOnce(&mut Value) -> bool,
) -> bool {
    if r.kind != Kind::Board || r.conflict || whole_window(server, r) {
        return false;
    }
    let Ok(disk) = super::super::read(server, &r.key, &r.path) else {
        return false;
    };
    let Some(mut board) = board_sight::player_reads(&disk.text) else {
        return false;
    };
    if disk.revision != r.revision || !f(&mut board) {
        return false;
    }
    match super::super::write_file(server, r, board.to_string(), disk.revision) {
        Ok(revision) => {
            r.revision = revision;
            let path = r.path.clone();
            crate::sync::reconcile_saved(server, &r.key, &path, &[]);
            let entries = || crate::collab::restore::entries_now_of_room(r);
            crate::readers::board_saved(server, &r.key, &path, &entries);
            let said = event(
                "collab-saved",
                &path,
                "revision",
                &Value::from(r.revision.as_str()),
            );
            super::super::tell(server, r, None, &said);
            super::saved(server, r);
            true
        }
        Err(e) => {
            crate::log::warn(&format!(
                "board room {}: not written: {}",
                r.path, e.message
            ));
            false
        }
    }
}
