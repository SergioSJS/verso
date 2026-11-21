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

use std::collections::BTreeSet;

use serde_json::Value;

use crate::state::Server;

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
