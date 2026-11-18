// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What play keeps of a folder of this computer with no server (ADR 0121
//! item 8, "for a local folder with no server"; item 10): a key to some
//! bytes — a scene's explored memory and ghosts in solo play — kept outside
//! the folder (ADR 0011), in a file of its own beside the index, so the
//! folder's files are never rewritten for it.
//!
//! **Not a cache** (unlike the index and the tiles): it holds the only copy
//! of what was explored, so it is not excluded from the system's backup,
//! and writes are synchronous.

use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};

use crate::IndexError;

const TABLES: &str = "
CREATE TABLE IF NOT EXISTS play (
    key   TEXT PRIMARY KEY,
    value BLOB NOT NULL
) WITHOUT ROWID;
";

/// The store of what play keeps.
#[derive(Debug)]
pub struct PlayStore {
    conn: Connection,
}

impl PlayStore {
    /// Open (and make) the store at `path`, restricted to its owner.
    pub fn open(path: &Path) -> Result<Self, IndexError> {
        if let Some(dir) = path.parent().filter(|d| !d.as_os_str().is_empty()) {
            std::fs::create_dir_all(dir)?;
            crate::restrict(dir, 0o700)?;
        }
        let conn = Connection::open(path)?;
        crate::restrict(path, 0o600)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.busy_timeout(crate::BUSY_TIMEOUT)?;
        conn.execute_batch(TABLES)?;
        Ok(Self { conn })
    }

    /// A store in memory, for tests.
    pub fn memory() -> Result<Self, IndexError> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch(TABLES)?;
        Ok(Self { conn })
    }

    /// The bytes kept at `key`.
    pub fn get(&self, key: &str) -> Result<Option<Vec<u8>>, IndexError> {
        Ok(self
            .conn
            .query_row("SELECT value FROM play WHERE key = ?1", params![key], |r| {
                r.get(0)
            })
            .optional()?)
    }

    /// Keep `value` at `key`, over what was there.
    pub fn put(&self, key: &str, value: &[u8]) -> Result<(), IndexError> {
        self.conn.execute(
            "INSERT INTO play (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    /// Let go of `key`: whether it was there.
    pub fn remove(&self, key: &str) -> Result<bool, IndexError> {
        let n = self
            .conn
            .execute("DELETE FROM play WHERE key = ?1", params![key])?;
        Ok(n > 0)
    }

    /// Let go of every key that starts with `prefix` (all of them for an
    /// empty one): how many went.
    pub fn remove_prefix(&self, prefix: &str) -> Result<u64, IndexError> {
        // By the bytes, not LIKE (whose `%` and `_` a key may hold), and as
        // a blob (a text's length stops at a NUL).
        let n = self.conn.execute(
            "DELETE FROM play WHERE substr(CAST(key AS BLOB), 1, length(?1)) = ?1",
            params![prefix.as_bytes()],
        )?;
        Ok(n as u64)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn play_keeps_bytes_by_key_and_lets_a_prefix_go() {
        let s = PlayStore::memory().unwrap();
        assert_eq!(s.get("a\u{0}x").unwrap(), None);
        s.put("a\u{0}x", b"one").unwrap();
        s.put("a\u{0}x", b"two").unwrap();
        s.put("a\u{0}y", b"three").unwrap();
        s.put("a_\u{0}z", b"four").unwrap();
        s.put("b%\u{0}x", b"five").unwrap();
        assert_eq!(s.get("a\u{0}x").unwrap().as_deref(), Some(&b"two"[..]));
        assert_eq!(s.remove_prefix("a\u{0}").unwrap(), 2);
        assert_eq!(s.get("a\u{0}y").unwrap(), None);
        assert!(
            s.get("a_\u{0}z").unwrap().is_some(),
            "an underscore is no wildcard"
        );
        assert!(s.remove("a_\u{0}z").unwrap());
        assert!(!s.remove("a_\u{0}z").unwrap());
        assert_eq!(s.remove_prefix("b%").unwrap(), 1);
        s.put("z", b"six").unwrap();
        assert_eq!(s.remove_prefix("").unwrap(), 1, "an empty prefix: all");
    }

    #[test]
    fn play_is_kept_on_disk_for_its_owner_only() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("deep").join("index.play");
        PlayStore::open(&path).unwrap().put("k", b"v").unwrap();
        let again = PlayStore::open(&path).unwrap();
        assert_eq!(again.get("k").unwrap().as_deref(), Some(&b"v"[..]));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&path).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
    }
}
