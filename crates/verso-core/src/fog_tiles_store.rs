// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Where the fog's tiles are kept (ADR 0121 item 9, step T11b): the tiles
//! the game master's device cut of a scene's map picture, kept **outside
//! the folder** beside its index (ADR 0011; on a server, in its data
//! directory), in a store of their own so that the board's own map tiles
//! (ADR 0090 item 4) never push them out. Keyed by (board, scene, picture
//! hash): the hash is the SHA-256 of the picture the tiles were cut from,
//! so a changed picture has no tiles until it is cut again (fails closed).

use std::path::PathBuf;
use std::sync::Mutex;

use verso_index::tiles::{State, TileStore};

use crate::fog_tiles::{MAP_BYTES_MOST, TILE, map_bytes_most};
use crate::{CoreError, Workspace};

/// How many scenes' tiles a folder keeps: the least recently asked go
/// first (16 scenes a board, item 15, and a few boards).
pub const FOG_MAPS_KEPT: i64 = 48;
/// The most bytes the tiles of every scene hold together: 48 pictures of
/// at most 8,192 a side at most (their 96 MB each), the store's bound
/// before larger pictures were taken (2026-12-06). A larger picture makes
/// room for its own bound by letting the least recently asked others go.
pub const FOG_BYTES_MOST: u64 = 48 * MAP_BYTES_MOST;

/// What is kept of a scene's tiles.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FogRow {
    /// The picture's SHA-256 the tiles were cut from.
    pub hash: String,
    pub width: u32,
    pub height: u32,
    pub levels: u32,
    /// The tiles kept, and the tiles the pyramid has.
    pub have: u64,
    pub total: u64,
    /// Every tile is there.
    pub ready: bool,
    /// The bytes the tiles hold together.
    pub bytes: u64,
}

/// The store's key of a scene's tiles.
fn fog_key(board: &str, scene: &str) -> String {
    format!("{board}\u{0}{scene}")
}

/// The pictures hashed, by folder, path and stamp: a picture is hashed
/// once per change, not on every ask.
static HASHED: Mutex<Vec<(PathBuf, String, String, String)>> = Mutex::new(Vec::new());
const HASHED_KEPT: usize = 64;

impl Workspace {
    fn fog_store_path(&self) -> PathBuf {
        self.index_path().with_extension("fogtiles")
    }

    fn fog_store(&self) -> Result<TileStore, CoreError> {
        TileStore::open(&self.fog_store_path())
            .map(|s| s.keeping(FOG_MAPS_KEPT))
            .map_err(CoreError::Index)
    }

    /// Boards renamed or moved, old path to new, themselves or with their
    /// folder: the tiles of their scenes go with them, the picture being the
    /// same. Without it a board renamed in the middle of the game covered its
    /// map for every player until the game master's device cut it all again
    /// (the play test of 2026-12-22). What cannot follow is cut again.
    pub(crate) fn fog_tiles_follow(&self, moved: &[(String, String)]) {
        let Some(mut store) = TileStore::open_kept(&self.fog_store_path()) else {
            return;
        };
        let now = |key: &str| {
            let (board, scene) = key.split_once('\u{0}')?;
            moved.iter().find_map(|(old, new)| {
                let rest = board.strip_prefix(old.as_str())?;
                (rest.is_empty() || rest.starts_with('/'))
                    .then(|| fog_key(&format!("{new}{rest}"), scene))
            })
        };
        let _ = store.follow(now);
    }

    /// The SHA-256 of the picture at `relative`, kept by its length and
    /// time as the last walk saw them.
    pub fn picture_hash(&mut self, relative: &str) -> Result<String, CoreError> {
        let key = self.entry_key(relative)?;
        let stamp = self
            .entries
            .iter()
            .find(|e| e.path == key)
            .map(|e| format!("{}:{}", e.len, e.modified));
        let folder = self.index_path().to_path_buf();
        if let Some(stamp) = &stamp
            && let Ok(kept) = HASHED.lock()
            && let Some(hit) = kept
                .iter()
                .find(|(f, k, s, _)| *f == folder && *k == key && s == stamp)
        {
            return Ok(hit.3.clone());
        }
        let hashed = self.hash_with_revision(&key)?;
        if let Some(stamp) = stamp
            && let Ok(mut kept) = HASHED.lock()
        {
            kept.retain(|(f, k, _, _)| !(*f == folder && *k == key));
            if kept.len() >= HASHED_KEPT {
                kept.remove(0);
            }
            kept.push((folder, key, stamp, hashed.hash.clone()));
        }
        Ok(hashed.hash)
    }

    /// What is kept of the tiles of a scene of a board; `None` when none.
    pub fn fog_tiles_row(&self, board: &str, scene: &str) -> Result<Option<FogRow>, CoreError> {
        let store = self.fog_store()?;
        let key = fog_key(board, scene);
        let Some(row) = store.map(&key).map_err(CoreError::Index)? else {
            return Ok(None);
        };
        let have = store.count(&key).map_err(CoreError::Index)?;
        let bytes = store.bytes(&key).map_err(CoreError::Index)?;
        let (_, total) = crate::maptiles::pyramid(row.width, row.height);
        Ok(Some(FogRow {
            hash: row.stamp,
            width: row.width,
            height: row.height,
            levels: row.levels,
            have,
            total,
            ready: row.state == State::Ready && have == total,
            bytes,
        }))
    }

    /// What is kept of the tiles of a scene of a board, when they are of the
    /// picture `hash`. Not all there, and another scene lies on the same
    /// picture with its tiles whole, on a board `like` allows (its own
    /// table's): they are this one's too. A scene duplicated in the middle of
    /// the game was cut again, piece by piece, covered to every player
    /// meanwhile (the play test of 2026-12-22).
    pub fn fog_tiles_row_of(
        &self,
        (board, scene): (&str, &str),
        hash: &str,
        like: impl Fn(&str) -> bool,
    ) -> Result<Option<FogRow>, CoreError> {
        let own = self.fog_tiles_row(board, scene)?.filter(|r| r.hash == hash);
        if hash.is_empty() || own.as_ref().is_some_and(|r| r.ready) {
            return Ok(own);
        }
        let mut store = self.fog_store()?;
        let key = fog_key(board, scene);
        let whose = |k: &str| k.split_once('\u{0}').is_some_and(|(b, _)| like(b));
        let Some(from) = store.same(&key, hash, whose).map_err(CoreError::Index)? else {
            return Ok(own);
        };
        // Asked for now, so the last to go when room is made.
        store.map(&from).map_err(CoreError::Index)?;
        let bytes = store.bytes(&from).map_err(CoreError::Index)?;
        store
            .make_room(&key, bytes, FOG_BYTES_MOST)
            .map_err(CoreError::Index)?;
        store.copy(&from, &key).map_err(CoreError::Index)?;
        drop(store);
        Ok(self.fog_tiles_row(board, scene)?.filter(|r| r.hash == hash))
    }

    /// Keep tiles of a scene's picture `hash` of `width` × `height` pixels:
    /// the tiles of another picture (or size) kept before are dropped
    /// first. `tiles` are `(level, x, y, bytes)`, each already read from its
    /// header and kept as `fog_tiles::kept` makes it. Refused (`Ok(Err)`)
    /// past the bytes a picture's tiles may hold. `last`: the device sent
    /// its last tile; the tiles are ready when every one is there.
    pub fn fog_tiles_put(
        &self,
        (board, scene): (&str, &str),
        (hash, width, height): (&str, u32, u32),
        tiles: &[(u32, u32, u32, Vec<u8>)],
        last: bool,
    ) -> Result<Result<FogRow, String>, CoreError> {
        let mut store = self.fog_store()?;
        let key = fog_key(board, scene);
        let row = store.map(&key).map_err(CoreError::Index)?;
        let (levels, total) = crate::maptiles::pyramid(width, height);
        let same = row
            .as_ref()
            .is_some_and(|r| r.stamp == hash && r.width == width && r.height == height);
        let most = map_bytes_most(width, height);
        if !same {
            // Room for this picture's bound within the store's: the least
            // recently asked others go (never past the 48 kept before).
            store
                .make_room(&key, most, FOG_BYTES_MOST)
                .map_err(CoreError::Index)?;
            store
                .begin(&key, hash, (width, height, TILE, levels))
                .map_err(CoreError::Index)?;
        }
        let more: u64 = tiles.iter().map(|t| t.3.len() as u64).sum();
        let had = store.bytes(&key).map_err(CoreError::Index)?;
        if had.saturating_add(more) > most {
            return Ok(Err(format!(
                "a picture's tiles hold at most {} MB together",
                most / (1024 * 1024)
            )));
        }
        store.put(&key, tiles).map_err(CoreError::Index)?;
        let have = store.count(&key).map_err(CoreError::Index)?;
        if last && have == total {
            store.finish(&key, Ok(())).map_err(CoreError::Index)?;
        }
        drop(store);
        Ok(self
            .fog_tiles_row(board, scene)?
            .ok_or_else(|| "the tiles were not kept".to_owned()))
    }

    /// A tile of a scene's picture `hash`, as it was kept; `None` when it is
    /// not there (not cut, cut from another picture).
    pub fn fog_tile_stored(
        &self,
        (board, scene): (&str, &str),
        hash: &str,
        at: (u32, u32, u32),
    ) -> Result<Option<Vec<u8>>, CoreError> {
        self.fog_store()?
            .tile(&fog_key(board, scene), hash, at)
            .map_err(CoreError::Index)
    }
}
