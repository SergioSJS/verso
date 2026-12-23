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

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::Mutex;

use crate::board_sight::Entries;
use crate::state::Server;
use crate::table_fog_tiles::Source;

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

/// What a player is served of a board's scenes: the scenes, and of each
/// the map card she is served but for its being under a fog or a video
/// (Fable 2026-11-22 server B1), by the scene's id.
#[derive(Clone, Debug, Default)]
pub(crate) struct Served {
    pub scenes: BTreeSet<String>,
    maps: Maps,
}

/// The map card of each scene, by the scene's id, and what its tiles are cut
/// of (none: a card that names no file).
pub(crate) type Maps = BTreeMap<String, (String, Option<Source>)>;

impl Served {
    /// Whether she is served the scene `scene` and its map card `card`
    /// (none: a drawn scene, whose map is its drawing): a scene of the
    /// board now, not unseen to her, its card one alive and shown her
    /// (open, or locked: a map's picture is the game master's file) or Gone
    /// to her for the fog alone (a scene's video map always is, a picture
    /// map under fog too): never one secret, in a shut group, nor bound to
    /// a secret pin.
    pub(crate) fn shows(&self, scene: &str, card: Option<&str>) -> bool {
        self.scenes.contains(scene)
            && card.is_none_or(|c| self.maps.get(scene).is_some_and(|(id, _)| id == c))
    }
}

/// What [`served`] answered, by (key, board, account), with its mark.
type Kept = HashMap<(String, String, String), (Mark, Served)>;
static KEPT: Mutex<Option<Kept>> = Mutex::new(None);
const KEPT_MOST: usize = 1024;

/// [`served`], kept while the board's [`mark`] stands: what `table_hear`
/// asks every two seconds of a scene with sounds (M1) reads the board once
/// per change of it.
pub(crate) fn served_kept(
    server: &Server,
    at: (&str, &str),
    account: &str,
    board: &str,
) -> BTreeSet<String> {
    kept(server, at, account, board).scenes
}

/// [`read`], kept while the board's [`mark`] stands: a scene's tiles and
/// its video's address are judged at every request of her window.
pub(crate) fn kept(
    server: &Server,
    (key, folder): (&str, &str),
    account: &str,
    board: &str,
) -> Served {
    let at = (key.to_owned(), board.to_owned(), account.to_owned());
    let now = mark(server, (key, folder), board);
    if let Some((m, set)) = verso_service::lock(&KEPT).as_ref().and_then(|k| k.get(&at))
        && *m == now
    {
        return set.clone();
    }
    let set = read(server, key, account, board);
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
    read(server, key, account, board).scenes
}

/// [`served`] with each served scene's map card (see [`Served`]).
fn read(server: &Server, key: &str, account: &str, board: &str) -> Served {
    if crate::campaign_serve::is_hidden(server, key, Some(account), board) {
        return Served::default();
    }
    let Some(view) = crate::campaign::viewer_of(server, key, account, false) else {
        return Served::default();
    };
    // The board as it is now: an open room's entries over its file while no
    // window of the whole board drew it in (a room of players alone holds
    // no scene of its own).
    let room = crate::collab::board_entries_now(server, key, board);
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
                        None => return Ok(Served::default()),
                    }
                }
            };
            let latest = latest_all(&entries);
            let scenes = scene_ids(&entries, &latest);
            if scenes.is_empty() {
                return Ok(Served::default());
            }
            let locks = crate::collab::players::Locks::new(ws, &view);
            let own = |n: &str| view.moves_token(n);
            let sight = crate::board_sight::classes_of_own(&entries, &|f| locks.text(f), &own);
            let maps = maps_shown(&map_cards(&latest, &scenes), &sight);
            let scenes: BTreeSet<String> =
                scenes.into_iter().filter(|s| !sight.unseen(s)).collect();
            Ok(Served { scenes, maps })
        })
        .unwrap_or_default()
}

/// The scenes of `entries` with a map card on the board, each with it: what
/// [`maps_shown`] judges for each player. Made at every change of a room,
/// with its lock held (a token's step): a big scene, its walls in it, is
/// parsed once per text (`scene_cache`), never once a step.
pub(crate) fn maps_of(entries: &Entries) -> Maps {
    let latest = latest_all(entries);
    map_cards(&latest, &scene_ids(entries, &latest))
}

/// The entry of each element that stands (`latest_of`, for all at once).
type Latest<'a> = HashMap<&'a str, &'a str>;

fn latest_all(entries: &Entries) -> Latest<'_> {
    let mut ranks = HashMap::new();
    let mut out = Latest::new();
    for (k, json) in entries {
        let Some((id, version, nonce)) = crate::board_sight::key_of(k) else {
            continue;
        };
        let rank = (version, std::cmp::Reverse(nonce));
        if ranks.get(id).is_none_or(|r| rank >= *r) {
            ranks.insert(id, rank);
            out.insert(id, json);
        }
    }
    out
}

fn map_cards(latest: &Latest<'_>, scenes: &BTreeSet<String>) -> Maps {
    let alive = |id: &str| {
        let v = verso_core::scene_cache::parsed(latest.get(id)?)?;
        (!deleted(&v)).then_some(v)
    };
    scenes
        .iter()
        .filter_map(|s| {
            let node = alive(s)?;
            let scene = crate::table_fog_tiles::scene_value(&node)?;
            let card = scene.get("map")?.as_str()?;
            let source = crate::table_fog_tiles::source_of(scene, &*alive(card)?);
            Some((s.clone(), (card.to_owned(), source)))
        })
        .collect()
}

/// Those of `maps` a player is served, `sight` being what she sees of the
/// board: of a scene not unseen to her, a card Gone to her for the fog alone
/// (a video map always is: withheld from the board she is served) or shown
/// her; never one Gone for its own sake (secret, in a shut group, bound to a
/// secret pin).
pub(crate) fn maps_shown(maps: &Maps, sight: &crate::board_sight::Sight) -> Maps {
    use crate::board_sight::Class;
    maps.iter()
        .filter(|(scene, (card, _))| {
            !sight.unseen(scene)
                && match sight.class.get(card) {
                    Some(Class::Gone) => sight.fogged.contains(card),
                    Some(_) => true,
                    None => false,
                }
        })
        .map(|(s, c)| (s.clone(), c.clone()))
        .collect()
}

/// Whether an element of a room is a tombstone.
pub(crate) use verso_core::board_sight::is_deleted as deleted;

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

/// The ids of the scenes among `entries`: any version of one says it is, but
/// for one taken off the board.
fn scene_ids(entries: &Entries, latest: &Latest<'_>) -> BTreeSet<String> {
    let parsed = verso_core::scene_cache::parsed;
    let off = |id: &str| latest.get(id).and_then(|e| parsed(e));
    entries
        .iter()
        .filter(|(_, json)| json.contains("\"scene\""))
        .filter_map(|(k, json)| {
            let (id, _, _) = crate::board_sight::key_of(k)?;
            crate::table_fog_tiles::scene_value(&*parsed(json)?).map(|_| id)
        })
        .collect::<BTreeSet<&str>>()
        .into_iter()
        .filter(|id| !off(id).is_some_and(|v| deleted(&v)))
        .map(str::to_owned)
        .collect()
}
