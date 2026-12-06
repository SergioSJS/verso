// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A presence told to the windows in shadows, and only when it tells them
//! something new (Verso must be light; seen in the real app, 2026-11-22).
//! With a scene's *Show my cursor to players* off (ADR 0124 I6), every move
//! of the game master's mouse reached each player as a frame his pointer
//! was cut out of: the same frame again, dozens a second. Now a frame cut
//! for a window is sent to it only when what it tells — each client's state,
//! the clocks aside — differs from the last one this window was sent of the
//! same sender, or when that one is [`REFRESH`] old.
//!
//! The refresh is the window's awareness (y-protocols): it lets a state go
//! that nothing renewed for 30 seconds, and a window renews its own every
//! 15. A frame let through at least every [`REFRESH`] keeps the sender with
//! her, however long he moves the mouse with nothing new. A window that
//! joins (again) starts with nothing kept: the first frame reaches it.

use std::collections::HashMap;
use std::time::{Duration, Instant};

use serde_json::json;

use super::super::{Room, b64, event};
use super::Class;
use crate::state::Server;

/// How old the last frame sent may be before one with nothing new in it
/// goes anyway: under the 15 seconds a window waits to renew its state, so
/// a renewal after a still mouse always passes, well inside the 30 seconds
/// after which a window lets a state go.
pub(super) const REFRESH: Duration = Duration::from_secs(10);

/// What each window in a shadow was last sent of each sender: (window,
/// sender) → the frame without its clocks, and when it was sent.
#[derive(Default)]
pub(super) struct Relayed {
    by: HashMap<(String, String), (Vec<u8>, Instant)>,
}

impl Relayed {
    /// Whether `frame` from `from` tells the window `to` anything new at
    /// `now`; when it does, it is kept as what `to` was last sent.
    fn news(&mut self, to: &str, from: &str, frame: &[u8], now: Instant) -> bool {
        let key = (to.to_owned(), from.to_owned());
        if let Some((last, at)) = self.by.get(&key)
            && last.as_slice() == frame
            && now.saturating_duration_since(*at) < REFRESH
        {
            return false;
        }
        self.by.insert(key, (frame.to_vec(), now));
        true
    }

    /// The window `client` joined (again): its awareness is new, and holds
    /// nothing of the others.
    pub(super) fn forget(&mut self, client: &str) {
        self.by.retain(|(to, _), _| to != client);
    }
}

/// A presence `stamped` from `sender` told to the windows in shadows, the
/// selection each shows cut to the elements its account sees: the id of an
/// element a player does not see is never told them, not even as a
/// selection. The cursor of who runs the board (`master`) is not told
/// inside a scene whose *Show my cursor to players* is off (the default;
/// ADR 0124 I6, DECIDED 2026-11-21); anyone's, only where she sees (F2).
/// A ruler, his too, whenever every point of it is where she sees, the
/// switch aside (a deliberate act, not a cursor; decided 2026-12-06).
/// A window is sent the cut frame only when it tells her something new
/// (`Relayed`).
pub(in super::super) fn presence(
    server: &Server,
    r: &mut Room,
    sender: &str,
    stamped: &[u8],
    master: bool,
) {
    let now = Instant::now();
    let Room {
        readers,
        clients,
        path,
        ..
    } = r;
    for sh in readers.players.by.values_mut() {
        sh.relayed
            .by
            .retain(|(to, from), _| sh.clients.contains(to) && clients.contains(from));
        if sh.clients.iter().all(|c| c.as_str() == sender) {
            continue;
        }
        let open = |id: &str| matches!(sh.sight.class.get(id), Some(Class::Open | Class::Locked));
        let sees = |p: [f64; 2]| sh.sight.fogs.shows_cursor(p);
        let at = |p: [f64; 2]| (!master || sh.sight.tells_masters_cursor(p)) && sees(p);
        let Ok(cut) = crate::presence::for_player(stamped, &open, &at, &sees) else {
            continue;
        };
        let Ok(frame) = crate::presence::unclocked(&cut) else {
            continue;
        };
        let relayed = &mut sh.relayed;
        let to: Vec<String> = sh
            .clients
            .iter()
            .filter(|c| c.as_str() != sender && relayed.news(c, sender, &frame, now))
            .cloned()
            .collect();
        if to.is_empty() {
            continue;
        }
        server.push(
            &to,
            &event("collab-awareness", path, "update", &json!(b64(&cut))),
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_same_frame_again_is_news_only_once_it_is_old() {
        let mut r = Relayed::default();
        let t = Instant::now();
        assert!(r.news("ana", "gm", b"a", t));
        assert!(!r.news("ana", "gm", b"a", t + Duration::from_secs(9)));
        assert!(r.news("bia", "gm", b"a", t), "another window");
        assert!(r.news("ana", "gm", b"b", t), "another frame");
        assert!(r.news("ana", "gm", b"a", t), "back to the first");
        assert!(r.news("ana", "gm", b"a", t + REFRESH), "old");
        r.forget("ana");
        assert!(r.news("ana", "gm", b"a", t + REFRESH), "joined again");
    }
}
