// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Which scenes of a board a player is served (Fable 2026-11-21 server B3):
//! a scene's own commands — where she says she plays (`table_here`), the
//! ambience she is told of it (`table_sound`), what she hears in it
//! (`table_hear`), the paused scenes she is told (`table_pause`) — take a
//! scene only when she is served it: the board not hidden from her, the
//! scene a scene of the board as it is now (its room, else its file), and
//! not unseen to her by the projection's own classes (`board_sight`: a
//! secret scene, one only secret pins carry, …). Any other id, made up or
//! secret, is no scene to her — one answer for both, so that a refusal
//! never says a secret scene is there.

use std::collections::{BTreeSet, HashMap};
use std::sync::Mutex;

use serde_json::Value;

use crate::state::Server;

/// Where a board stands now, cheaply: the folder's veil's forgettings (a
/// file written, an access or a table changed, `campaign::forget*`) and its
/// room's state vector when one is open. Equal marks, the same board and
/// the same table: what was read of it holds (Fable 2026-11-21 server I3).
pub(crate) type Mark = (u64, Option<Vec<u8>>);

/// The mark of `board` of the folder `folder` (its key `key`) now.
pub(crate) fn mark(server: &Server, (key, folder): (&str, &str), board: &str) -> Mark {
    (
        server.campaigns.generation(folder),
        crate::collab::restore::room_mark(server, key, board),
    )
}

/// What [`served`] answered, by (key, board, account), with its mark.
type Kept = HashMap<(String, String, String), (Mark, BTreeSet<String>)>;
static KEPT: Mutex<Option<Kept>> = Mutex::new(None);
const KEPT_MOST: usize = 1024;

/// [`served`], kept while the board's [`mark`] stands: what `table_hear`
/// asks every two seconds of a scene with sounds (M1) reads the board once
/// per change of it.
pub(crate) fn served_kept(
    server: &Server,
    (key, folder): (&str, &str),
    account: &str,
    board: &str,
) -> BTreeSet<String> {
    let at = (key.to_owned(), board.to_owned(), account.to_owned());
    let now = mark(server, (key, folder), board);
    if let Some((m, set)) = verso_service::lock(&KEPT).as_ref().and_then(|k| k.get(&at))
        && *m == now
    {
        return set.clone();
    }
    let set = served(server, key, account, board);
    let mut kept = verso_service::lock(&KEPT);
    let map = kept.get_or_insert_with(HashMap::new);
    if map.len() >= KEPT_MOST {
        map.clear();
    }
    map.insert(at, (now, set.clone()));
    set
}

/// The scenes of `board` (a path of the folder behind `key`) the player
/// `account` is served now; none when she does not see the board, or it
/// cannot be read (fails closed).
pub(crate) fn served(server: &Server, key: &str, account: &str, board: &str) -> BTreeSet<String> {
    if crate::campaign_serve::is_hidden(server, key, Some(account), board) {
        return BTreeSet::new();
    }
    let Some(view) = crate::campaign::viewer_of(server, key, account, false) else {
        return BTreeSet::new();
    };
    let room = crate::collab::board_entries(server, key, board);
    let path = board.to_owned();
    server
        .service
        .with_key(key, move |ws| {
            let entries = match room {
                Some(e) => e,
                None => {
                    let text = ws.read_text(&path)?.text;
                    match crate::board_sight::player_reads(&text) {
                        Some(v) => crate::board_sight::entries_of_canvas(&v),
                        None => return Ok(BTreeSet::new()),
                    }
                }
            };
            let scenes = scene_ids(&entries);
            if scenes.is_empty() {
                return Ok(scenes);
            }
            let locks = crate::collab::players::Locks::new(ws, &view);
            let own = |n: &str| view.moves_token(n);
            let sight = crate::board_sight::classes_of_own(&entries, &|f| locks.text(f), &own);
            Ok(scenes.into_iter().filter(|s| !sight.unseen(s)).collect())
        })
        .unwrap_or_default()
}

/// Whether the player `account` is served the scene `scene` of `board`.
pub(crate) fn is_served(
    server: &Server,
    key: &str,
    account: &str,
    board: &str,
    scene: &str,
) -> bool {
    served(server, key, account, board).contains(scene)
}

/// The ids of the scenes among `entries` (any version of them).
fn scene_ids(entries: &crate::board_sight::Entries) -> BTreeSet<String> {
    entries
        .iter()
        .filter(|(_, json)| json.contains("\"scene\""))
        .filter_map(|(k, json)| {
            let (id, _, _) = crate::board_sight::key_of(k)?;
            let v: Value = serde_json::from_str(json).ok()?;
            crate::table_fog_tiles::scene_value(&v).map(|_| id.to_owned())
        })
        .collect()
}
