// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The file a window in a shadow makes of the board (`collab_canvas`), kept
//! for the room to write when no window that sees the whole board is in it
//! (`collab_players`): laid over the file on disk, so that what the player
//! does not see is the disk's, byte for byte.

use std::collections::HashSet;

use serde_json::Value;
use verso_contract::ContractError;
use verso_service::lock;
use yrs::updates::decoder::Decode;
use yrs::{Doc, ReadTxn, StateVector, Transact};

use super::super::Room;
use super::{Locks, READS_ONLY, moves, read_doc, refused, veil_for};
use crate::board_sight;
use crate::share_board;
use crate::state::Server;

/// Whether the window `client` may type in the folder: its role and its
/// credential write.
pub(super) fn types(server: &Server, client: &str) -> bool {
    let table = lock(&server.clients);
    table.get(client).is_some_and(|c| {
        let a = crate::access::asker_of(c);
        a.cap == crate::access::Cap::Write && a.role.is_some_and(|r| r.writes())
    })
}

/// The count of the edits of the windows that wrote into the room itself —
/// the ones that see the whole board — as `collab_board::edits` counts them.
pub(in super::super) fn whole_edits(doc: &Doc, writers: &crate::writers::Writers) -> String {
    let own: HashSet<String> = writers
        .keys()
        .map(|c| format!("edit:{}", c.get()))
        .collect();
    let Some((_, facts)) = read_doc(doc) else {
        return String::new();
    };
    facts
        .iter()
        .filter(|(k, _)| own.contains(*k))
        .map(|(k, v)| format!("{k}={v};"))
        .collect()
}

/// The file a window in a shadow made of it, at the state `at`, kept for
/// the room to write: laid over the file as it is on disk, and only when
/// no window that sees the whole board is in the room to make it itself.
pub(in super::super) fn canvas(
    server: &Server,
    r: &mut Room,
    client: &str,
    at: &[u8],
    json: &str,
) -> Result<(), ContractError> {
    let Some(account) = r.readers.players.account_of(client) else {
        return Err(refused("join the board first"));
    };
    // One that only sees it makes its file of its tokens' places and the
    // annotations the room took (ADR 0121 T2, T10, T10c): on the disk's.
    let reads_only = r.readers.players.reads_only(client);
    // A window that sees the whole board and may type makes the file of it
    // itself. One that only reads (a phone as a reader) never will.
    if r.clients
        .iter()
        .any(|c| !r.readers.players.holds(c) && types(server, c))
    {
        return Ok(());
    }
    // The room holds edits of the whole board's windows that the file lacks
    // (one left before its file was kept): laid over the disk's, theirs would
    // be lost. The players' stay in the room, and the file is written when a
    // window that sees the whole board makes it.
    if whole_edits(&r.doc, &r.writers) != r.board.whole_saved {
        crate::log::warn(&format!(
            "board room {}: a file made by account {account} waits: the room holds edits of a window that sees the whole board that the file lacks",
            r.path
        ));
        return Ok(());
    }
    super::super::readable_vector(at)?;
    let at = super::super::caught(|| StateVector::decode_v1(at))?
        .map_err(|_| refused("not a state vector"))?;
    let Some(sh) = r.readers.players.by.get(&account) else {
        return Ok(());
    };
    let account = sh.account.clone();
    let (veiled, lang) = (sh.veiled, sh.lang.clone());
    if sh.doc.transact().state_vector() != at {
        return Ok(());
    }
    if json.len() > crate::collab_board::CANVAS_MOST {
        return Err(refused("a board's file of 16 MB at most"));
    }
    let Ok(mut theirs) = serde_json::from_str::<Value>(json) else {
        return Ok(());
    };
    let scope = sh.scope.clone();
    if let Some(sc) = &scope {
        share_board::canvas_in(sc, &mut theirs)?;
    }
    let disk = super::super::read(server, &r.key, &r.path)?;
    if disk.revision != r.revision {
        crate::log::warn(&format!(
            "board room {}: a file made by account {account} waits: the file changed on disk since the room read it",
            r.path
        ));
        return Ok(());
    }
    if serde_json::from_str::<Value>(&disk.text).is_err() {
        return Ok(());
    }
    let Ok(veil) = veil_for(server, &r.key, &account, veiled) else {
        return Ok(());
    };
    let judge = if veiled && scope.is_none() {
        board_sight::player_reads(&disk.text)
            .and_then(|d| moves::file_judge(server, (client, &account, &r.path), veil.as_ref(), &d))
    } else {
        None
    };
    let room_now = read_doc(&r.doc).map(|h| h.0).unwrap_or_default();
    // The tokens' pictures she was told by a name, by their paths again.
    if let Some(d) = board_sight::player_reads(&disk.text) {
        crate::faces::canvas_in(veil.as_deref(), &d, &mut theirs);
    }
    if reads_only {
        // Only a table player who only sees: the tokens' places, judged,
        // and the annotations as the room took them (T10c).
        let (Some(j), Some(d)) = (&judge, board_sight::player_reads(&disk.text)) else {
            return Err(refused(READS_ONLY));
        };
        let file = j.run_file(&room_now, |m| crate::board_moves::lay_moves(&d, &theirs, m));
        // What her window is not shown, another player's move in the dark
        // or a token come from another board, is the room's to write too.
        let file = crate::board_moves::lay_room(&file, &room_now);
        if file != d {
            r.board.keep_now(&r.doc, file.to_string())?;
        }
        return Ok(());
    }
    let laid = server.service.with_key(&r.key, |ws| {
        let locks = Locks::of(ws, veil.as_deref(), &lang).within(scope.as_ref());
        let lay = |m: Option<&crate::board_moves::FileMoves<'_>>| {
            board_sight::player_reads(&disk.text).and_then(|d| {
                board_sight::lay_over_with(&d, &theirs, &|f| locks.text(f), &|f| locks.sees(f), m)
            })
        };
        Ok(match &judge {
            Some(j) => j.run_file(&room_now, |m| lay(Some(m))),
            None => lay(None),
        })
    })?;
    match laid {
        Some(file) => {
            let file = crate::board_moves::lay_room(&file, &room_now);
            r.board.keep_now(&r.doc, file.to_string())
        }
        None => {
            crate::log::warn(&format!(
                "board room {}: a file made by account {account} was not taken: it changes what an element is to them",
                r.path
            ));
            // Said to the window, which shows it as a refusal of the room
            // (`boardRoom.ts`): never a save that did not happen in silence.
            Err(refused(
                "the file of this board could not be made from your window: an element of it is not yours to change",
            ))
        }
    }
}
