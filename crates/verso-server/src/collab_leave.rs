// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A window out of a room: it leaves, its connection drops, or it may no
//! longer see the folder. The last one out writes the room and closes it.

use std::sync::{Arc, Mutex};

use verso_service::lock;

use super::{GRACE, Room, settled};
use crate::state::Server;

/// `client` leaves; the last one out writes what is left and closes the
/// room. A room whose write fails — the file changed on disk, the disk
/// refused — is kept, with what was typed, for whoever opens the note
/// next to see the difference and choose (ADR 0073 item 7): never dropped.
/// Nor is one a window joined while it was written: closed, it would hold
/// that window out of the note's room (the scenario test of 2026-11-22,
/// `tests_board_rejoin.rs`), its next edit refused.
pub fn leave(server: &Server, client: &str, key: &str, path: &str) {
    let Some(room) = server.rooms.get(key, path) else {
        return;
    };
    let empty = {
        let mut r = lock(&room);
        r.clients.remove(client);
        r.readers.forget(client);
        r.clients.is_empty()
    };
    if empty && settled(server, &room) {
        let mut map = lock(&server.rooms.map);
        let place = (key.to_owned(), path.to_owned());
        if map
            .get(&place)
            .is_some_and(|r| Arc::ptr_eq(r, &room) && lock(r).clients.is_empty())
        {
            map.remove(&place);
        }
    }
}

/// Whether `client` is in the room of `path` the server holds now. A join
/// that took a room as its last window was leaving it may have been put in
/// a room closed right after (`leave`): asked once the join is made, under
/// the rooms' lock first, as `leave` closes it.
pub fn holds(server: &Server, client: &str, key: &str, path: &str) -> bool {
    server
        .rooms
        .get(key, path)
        .is_some_and(|room| lock(&room).clients.contains(client))
}

/// A window's connection dropped: out of every room. A room left empty is
/// written now and kept a while for the window to come back (GRACE).
pub fn gone(server: &Arc<Server>, client: &str) {
    let rooms: Vec<Arc<Mutex<Room>>> = lock(&server.rooms.map)
        .values()
        .filter(|r| lock(r).clients.contains(client))
        .map(Arc::clone)
        .collect();
    for room in rooms {
        let empty = {
            let mut r = lock(&room);
            r.clients.remove(client);
            r.readers.forget(client);
            r.clients.is_empty()
        };
        if !empty {
            continue;
        }
        // Written now, while the folder is still open; a room that could
        // not be is kept past the grace, for the next window on the note.
        if !settled(server, &room) {
            continue;
        }
        let (key, path, epoch) = {
            let r = lock(&room);
            (r.key.clone(), r.path.clone(), r.epoch.clone())
        };
        let server = Arc::clone(server);
        if let Some(rt) = server.runtime.get().cloned() {
            rt.spawn(async move {
                tokio::time::sleep(GRACE).await;
                let mut map = lock(&server.rooms.map);
                let place = (key, path);
                let still_empty = map.get(&place).is_some_and(|r| {
                    let r = lock(r);
                    r.clients.is_empty() && r.epoch == epoch
                });
                // Nothing was typed since it was written: no window was in
                // it. Closed only when that write held.
                let clean = map.get(&place).is_some_and(|r| {
                    let r = lock(r);
                    !r.conflict && !r.waiting()
                });
                if still_empty && clean {
                    map.remove(&place);
                }
            });
        }
    }
}

/// A window that may no longer see its folder — its share revoked, its
/// role gone (ADR 0081 item 8): out of every room at once, so that nothing
/// typed there reaches it any more. A room left empty is written and
/// closed.
pub fn gone_now(server: &Server, client: &str) {
    let rooms: Vec<Arc<Mutex<Room>>> = lock(&server.rooms.map)
        .values()
        .filter(|r| lock(r).clients.contains(client))
        .map(Arc::clone)
        .collect();
    for room in rooms {
        let empty = {
            let mut r = lock(&room);
            r.clients.remove(client);
            r.readers.forget(client);
            r.clients.is_empty()
        };
        if empty && settled(server, &room) {
            let place = {
                let r = lock(&room);
                (r.key.clone(), r.path.clone())
            };
            let mut map = lock(&server.rooms.map);
            if map
                .get(&place)
                .is_some_and(|r| Arc::ptr_eq(r, &room) && lock(r).clients.is_empty())
            {
                map.remove(&place);
            }
        }
    }
}
