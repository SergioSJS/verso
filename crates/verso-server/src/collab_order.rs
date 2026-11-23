// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The order a window's room commands are taken in. Each command of a
//! connection runs in a task of its own (`rpc.rs`), so two sent one after
//! the other may be taken the other way round. A window's room updates are
//! taken in the order it sent them (ADR 0083 item 14); and its leave and
//! join of one note or board, and the updates after them, in that order
//! too: a tab that reads its board anew sends the leave of the room and
//! the join at once, and a leave taken after the join put the window out
//! of the room it had just joined — its next edit refused with "join the
//! note first", the board read again, and the window saying the connection
//! had dropped (the scenario test of 2026-11-22, `tests_board_rejoin.rs`).
//! Commands of other rooms, and every other command, stay side by side.

use std::collections::HashMap;

use serde_json::Value;
use tokio::sync::oneshot::{Receiver, Sender, channel, error::TryRecvError};

/// How many rooms a connection's order is kept for before the settled ones
/// are let go: above what a window holds open at once (`JOINED_MOST`).
const KEPT: usize = 96;

/// A connection's room commands still being taken.
#[derive(Default)]
pub struct Order {
    /// The last room update, of any room.
    update: Option<Receiver<()>>,
    /// The last join, leave or update of each room.
    by_path: HashMap<String, Receiver<()>>,
}

/// What a command waits for before it is taken, and what it lets go of
/// once it is: its senders, dropped once it is taken, free the next ones.
pub struct Turn {
    before: Vec<Receiver<()>>,
    done: Vec<Sender<()>>,
}

/// Held while a command is taken; dropped, the commands after it go.
pub struct Taken {
    _done: Vec<Sender<()>>,
}

impl Turn {
    /// Waits for the commands before it.
    pub async fn wait(self) -> Taken {
        for before in self.before {
            let _ = before.await;
        }
        Taken { _done: self.done }
    }
}

impl Order {
    /// The turn of `cmd`: none for a command taken whenever it comes.
    pub fn turn(&mut self, cmd: &str, args: &Value) -> Option<Turn> {
        let update = cmd == "collab_update";
        if !update && !matches!(cmd, "collab_join" | "collab_leave") {
            return None;
        }
        let path = args.get("path").and_then(Value::as_str).unwrap_or_default();
        let mut turn = Turn {
            before: Vec::with_capacity(2),
            done: Vec::with_capacity(2),
        };
        if update {
            let (done, taken) = channel::<()>();
            turn.done.push(done);
            turn.before.extend(self.update.replace(taken));
        }
        if self.by_path.len() >= KEPT {
            self.by_path
                .retain(|_, r| matches!(r.try_recv(), Err(TryRecvError::Empty)));
        }
        let (done, taken) = channel::<()>();
        turn.done.push(done);
        turn.before
            .extend(self.by_path.insert(path.to_owned(), taken));
        Some(turn)
    }
}
