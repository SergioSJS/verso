// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A scene's tiles asked for and made, told both ways (`table_fog_tiles`;
//! the play test of 2026-12-22). The game master's window cuts a map when it
//! finds that his players need it, and it looked only when something of the
//! scene changed: looked a moment too early — his change not in the room
//! yet, the board not shown them yet — it found nothing to do and never
//! looked again, and both players stood before a covered scene for good.
//!
//! - [`wanted`]: a player asked for a scene's map and its tiles are not
//!   there. Noted, so that the game master's window is answered that they
//!   are needed ([`is_wanted`]) whatever the reason, and his windows are
//!   told to look again, at most every few seconds a board.
//! - [`changed`]: the tiles are all there, or are of a picture that is not
//!   the scene's any more: the players' windows that see the board are told
//!   to ask how its maps stand. A window kept the old picture for as long as
//!   it was open.
//!
//! One event, `table-fog-map`, of the table and the board as each window
//! names them: no scene, no picture, no name.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::json;
use verso_service::lock;

use crate::state::Server;
use crate::table_doors_seen::{hers, windows};
use crate::table_play::At;

/// A scene (its folder's key, its board, its id) some player lacked tiles
/// of, and when she last asked.
type Wanted = HashMap<(String, String, String), Instant>;
static WANTED: Mutex<Option<Wanted>> = Mutex::new(None);
/// When the game master's windows were last told, by the folder's key and
/// the board.
static TOLD: Mutex<Option<HashMap<(String, String), Instant>>> = Mutex::new(None);

/// How long a player's asking stands: her window asks every five seconds
/// while it lacks the tiles.
const WANTED_FOR: Duration = Duration::from_secs(60);
/// The game master's windows are told of a board at most this often: a
/// little under the players' own beat.
const TOLD_EVERY: Duration = Duration::from_secs(4);
/// The most scenes and boards noted.
const KEPT_MOST: usize = 1024;

/// A player's window asked for the map of `scene` and its tiles are not
/// there.
pub(crate) fn wanted(server: &Server, place: &At, (board, scene): (&str, &str)) {
    let now = Instant::now();
    {
        let mut kept = lock(&WANTED);
        let kept = kept.get_or_insert_with(HashMap::new);
        kept.retain(|_, at| now.duration_since(*at) < WANTED_FOR);
        if kept.len() < KEPT_MOST {
            let at = (place.key.clone(), board.to_owned(), scene.to_owned());
            kept.insert(at, now);
        }
    }
    {
        let mut told = lock(&TOLD);
        let told = told.get_or_insert_with(HashMap::new);
        told.retain(|_, at| now.duration_since(*at) < TOLD_EVERY);
        let at = (place.key.clone(), board.to_owned());
        if told.contains_key(&at) || told.len() >= KEPT_MOST {
            return;
        }
        told.insert(at, now);
    }
    let masters: Vec<String> = windows(server, place, "")
        .into_iter()
        .filter(|w| w.cuts)
        .map(|w| w.id)
        .collect();
    server.push(
        &masters,
        &json!({ "event": "table-fog-map", "payload": { "table": place.root, "board": board } }),
    );
}

/// Whether a player lacked the tiles of `scene` a moment ago.
pub(crate) fn is_wanted(place: &At, (board, scene): (&str, &str)) -> bool {
    let at = (place.key.clone(), board.to_owned(), scene.to_owned());
    lock(&WANTED)
        .as_ref()
        .and_then(|k| k.get(&at))
        .is_some_and(|t| t.elapsed() < WANTED_FOR)
}

/// The tiles of a scene of `board` are there, or are another picture's now:
/// the players' windows that see the board ask again.
pub(crate) fn changed(server: &Server, place: &At, board: &str) {
    let mut sees: HashMap<String, bool> = HashMap::new();
    for w in windows(server, place, "") {
        if w.runs {
            continue;
        }
        let (id, hers) = hers(place, w);
        let Some(named) = hers.rel(board) else {
            continue;
        };
        let told = *sees
            .entry(hers.account.clone())
            .or_insert_with(|| hers.sees(server, board));
        if told {
            server.push(
                &[id],
                &json!({ "event": "table-fog-map", "payload": { "table": hers.table_name(), "board": named } }),
            );
        }
    }
}
