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
//!   there: the game master's windows are told to look again, at most every
//!   few seconds a board.
//! - [`changed`]: a scene's tiles are all there: the windows of the players
//!   served that scene and its map are told to ask how the board's maps
//!   stand. A window kept the old picture for as long as it was open. Of a
//!   scene hidden from her she hears nothing: an event after which nothing
//!   had changed said that something hidden had (the review of 2026-12-22).
//! - [`turned`]: a map's card was hidden from a player, or shown, or is of
//!   another picture whose tiles are there ([`others`]): her windows ask
//!   again. A map hidden while she looked at it stayed on her
//!   screen until she opened the board anew, and one shown never came.
//!
//! One event, `table-fog-map`, of the table and the board as each window
//! names them: no scene, no picture, no name.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::json;
use verso_service::lock;

use crate::campaign::Veil;
use crate::scope::Scope;
use crate::state::Server;
use crate::table_doors_seen::{hers, windows};
use crate::table_play::At;
use crate::table_scene_seen::Maps;

/// When the game master's windows were last told, by the folder's key and
/// the board.
static TOLD: Mutex<Option<HashMap<(String, String), Instant>>> = Mutex::new(None);

/// The game master's windows are told of a board at most this often: a
/// little under the players' own beat.
const TOLD_EVERY: Duration = Duration::from_secs(4);
/// The most boards noted.
const KEPT_MOST: usize = 1024;

/// A player's window asked for a map of `board` and its tiles are not there.
pub(crate) fn wanted(server: &Server, place: &At, board: &str) {
    let now = Instant::now();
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

/// The tiles of the scene `scene` of `board`, whose map card is `card` (none:
/// a drawn scene), are there: the windows of the players served it ask again.
pub(crate) fn changed(
    server: &Server,
    place: &At,
    (board, scene, card): (&str, &str, Option<&str>),
) {
    let mut sees: HashMap<String, bool> = HashMap::new();
    for w in windows(server, place, "") {
        if w.runs {
            continue;
        }
        let (id, hers) = hers(place, w);
        let Some(named) = hers.rel(board) else {
            continue;
        };
        let told = *sees.entry(hers.account.clone()).or_insert_with(|| {
            hers.sees(server, board)
                && crate::table_scene_seen::kept(
                    server,
                    (&place.key, &place.folder),
                    &hers.account,
                    board,
                )
                .shows(scene, card)
        });
        if told {
            server.push(
                &[id],
                &json!({ "event": "table-fog-map", "payload": { "table": hers.table_name(), "board": named } }),
            );
        }
    }
}

/// Whether a player's windows ask again, the maps she is served having been
/// `was`: one came or went, or one is of another picture, or of another part
/// of it, whose tiles are there already. Tiles still to be made are told once
/// they are ([`changed`]): hers stay what they were until then. The game
/// master took the players' picture off a scene, and they went on seeing it
/// until each opened the board anew (2026-12-22).
pub(crate) fn others(
    server: &Server,
    (key, veil): (&str, Option<&Arc<Veil>>),
    board: &str,
    (was, now): (&Maps, &Maps),
) -> bool {
    let card = |m: &Maps, s: &String| m.get(s).map(|(c, _)| c.clone());
    if was.len() != now.len() || now.keys().any(|s| card(was, s) != card(now, s)) {
        return true;
    }
    let Some(veil) = veil else {
        return false;
    };
    now.iter().any(|(s, (_, source))| {
        was.get(s).is_some_and(|(_, w)| w != source)
            && source.as_ref().is_some_and(|src| {
                crate::table_fog_tiles::cut_already(server, (key, veil), (board, s), src)
            })
    })
}

/// The maps of `board` (a path of the folder) the player in the windows `to`
/// is served are not the ones they were (`table_scene_seen::maps_shown`):
/// they ask again, told by the names their share gives, if they opened one.
pub(crate) fn turned(
    server: &Server,
    to: &[String],
    who: (Option<&Veil>, Option<&Scope>),
    board: &str,
) {
    told(server, (to, "table-fog-map"), who, board);
}

/// The player's windows `to` are told the event `named`, of `board` and its
/// table as they name them.
pub(crate) fn told(
    server: &Server,
    (to, event): (&[String], &str),
    (veil, scope): (Option<&Veil>, Option<&Scope>),
    board: &str,
) {
    let (table, named) = match scope {
        Some(s) => (String::new(), s.to_rel(board)),
        None => (
            veil.and_then(|v| v.table_of(board))
                .map(|t| t.root.clone())
                .unwrap_or_default(),
            Some(board.to_owned()),
        ),
    };
    if let Some(named) = named {
        server.push(
            to,
            &json!({ "event": event, "payload": { "table": table, "board": named } }),
        );
    }
}
