// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The bases of a synced folder (ADR 0122 item 3, Q2 a, decided
//! 2026-11-15): the bytes of each mergeable file as both sides last agreed
//! on them, kept on the device so that a file changed on both sides can be
//! merged three ways — offline, for a cloud and for a projection too, with
//! no question to the server. One SQLite file per synced folder, under the
//! configuration directory, never in the folder (ADR 0011); bytes by their
//! SHA-256, deflated, so a base is found by the hash sync keeps of it and a
//! rename needs nothing. A stored base is used only when its bytes hash to
//! that: a missing or wrong one is no base.
//!
//! Each merge's three inputs and its result are kept here too, 30 days, for
//! "See what was merged" and "Undo the merge" (Q9 a).
//!
//! Like the history and unlike the index, this store is not a cache in
//! full: deleting it loses the undo of recent merges, and the next
//! conflicts are copies until each file's next agreement.

use std::collections::HashSet;
use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};

use crate::IndexError;
use crate::history::{pack, sha256, unpack};

const TABLES: &str = "
CREATE TABLE IF NOT EXISTS bases (
    hash  TEXT PRIMARY KEY, -- SHA-256 of the bytes, lowercase hex
    size  INTEGER NOT NULL,
    bytes BLOB NOT NULL     -- deflated
);
CREATE TABLE IF NOT EXISTS merges (
    id        INTEGER PRIMARY KEY,
    path      TEXT NOT NULL,
    at        INTEGER NOT NULL, -- milliseconds since the epoch
    here      INTEGER NOT NULL, -- blocks changed by this device alone
    there     INTEGER NOT NULL, -- by the server alone
    conflicts INTEGER NOT NULL, -- blocks in a conflict callout
    who       TEXT,             -- who made the server's version, as said
    base      BLOB NOT NULL,    -- the four versions, deflated
    mine      BLOB NOT NULL,
    theirs    BLOB NOT NULL,
    result    BLOB NOT NULL,
    result_hash TEXT NOT NULL,
    marks     TEXT NOT NULL,    -- where each changed stretch came from, the host's
    undone    INTEGER           -- milliseconds; NULL while it stands
);
CREATE INDEX IF NOT EXISTS merges_at ON merges(at);
";

/// How long a merge's inputs are kept: as long as the trash keeps a file.
pub const MERGES_KEPT_MS: i64 = 30 * 24 * 60 * 60 * 1000;

/// A merge as it was made.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MergeRecord {
    pub id: i64,
    pub path: String,
    pub at: i64,
    pub here: u32,
    pub there: u32,
    pub conflicts: u32,
    pub who: Option<String>,
    pub base: Vec<u8>,
    pub mine: Vec<u8>,
    pub theirs: Vec<u8>,
    pub result: Vec<u8>,
    pub result_hash: String,
    /// Where each changed stretch of the result came from, as the host
    /// writes it; kept as it is.
    pub marks: String,
    pub undone: Option<i64>,
}

/// A merge, without its bytes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MergeSummary {
    pub id: i64,
    pub path: String,
    pub at: i64,
    pub here: u32,
    pub there: u32,
    pub conflicts: u32,
    pub who: Option<String>,
    pub undone: Option<i64>,
}

/// One synced folder's bases and recent merges.
pub struct Bases {
    conn: Connection,
}

impl std::fmt::Debug for Bases {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("bases::Bases").finish_non_exhaustive()
    }
}

impl Bases {
    /// Open (or make) the store at `path`, outside any folder of notes,
    /// restricted to its owner as the history is.
    ///
    /// # Errors
    /// The file or its directory could not be made or opened.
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
    ///
    /// # Errors
    /// SQLite could not open one.
    pub fn memory() -> Result<Self, IndexError> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch(TABLES)?;
        Ok(Self { conn })
    }

    /// The bytes whose SHA-256 is `hash`, when kept and still those.
    ///
    /// # Errors
    /// The store could not be read.
    pub fn get(&self, hash: &str) -> Result<Option<Vec<u8>>, IndexError> {
        let row: Option<(i64, Vec<u8>)> = self
            .conn
            .query_row(
                "SELECT size, bytes FROM bases WHERE hash = ?1",
                params![hash],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((size, packed)) = row else {
            return Ok(None);
        };
        let bytes = unpack(&packed, u64::try_from(size).unwrap_or(0))?;
        Ok((sha256(&bytes) == hash).then_some(bytes))
    }

    /// Every hash kept.
    ///
    /// # Errors
    /// The store could not be read.
    pub fn hashes(&self) -> Result<HashSet<String>, IndexError> {
        let mut st = self.conn.prepare("SELECT hash FROM bases")?;
        let rows = st.query_map([], |r| r.get::<_, String>(0))?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// Keep `bytes` as the base whose hash is `hash`; bytes of another hash
    /// are not kept (`false`).
    ///
    /// # Errors
    /// The store could not be written.
    pub fn put(&mut self, hash: &str, bytes: &[u8]) -> Result<bool, IndexError> {
        if sha256(bytes) != hash {
            return Ok(false);
        }
        self.conn.execute(
            "INSERT OR IGNORE INTO bases (hash, size, bytes) VALUES (?1, ?2, ?3)",
            params![hash, bytes.len() as i64, pack(bytes)?],
        )?;
        Ok(true)
    }

    /// Only the bases of `hashes` kept: the rest dropped with the base that
    /// named them. How many went.
    ///
    /// # Errors
    /// The store could not be written.
    pub fn keep_only(&mut self, hashes: &HashSet<String>) -> Result<usize, IndexError> {
        let gone: Vec<String> = self
            .hashes()?
            .into_iter()
            .filter(|h| !hashes.contains(h))
            .collect();
        let tx = self.conn.transaction()?;
        for h in &gone {
            tx.execute("DELETE FROM bases WHERE hash = ?1", params![h])?;
        }
        tx.commit()?;
        Ok(gone.len())
    }

    /// Keep a merge's inputs and result; its id.
    ///
    /// # Errors
    /// The store could not be written.
    pub fn record_merge(&mut self, m: &MergeRecord) -> Result<i64, IndexError> {
        self.conn.execute(
            "INSERT INTO merges (path, at, here, there, conflicts, who, base, mine, theirs, result, result_hash, marks)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                m.path,
                m.at,
                m.here,
                m.there,
                m.conflicts,
                m.who,
                pack(&m.base)?,
                pack(&m.mine)?,
                pack(&m.theirs)?,
                pack(&m.result)?,
                m.result_hash,
                m.marks,
            ],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    /// One merge, with its bytes.
    ///
    /// # Errors
    /// The store could not be read.
    pub fn merge(&self, id: i64) -> Result<Option<MergeRecord>, IndexError> {
        type Row = (
            String,
            i64,
            u32,
            u32,
            u32,
            Option<String>,
            [Vec<u8>; 4],
            [String; 2],
            Option<i64>,
        );
        let row: Option<Row> = self
            .conn
            .query_row(
                "SELECT path, at, here, there, conflicts, who, base, mine, theirs, result, result_hash, marks, undone
                 FROM merges WHERE id = ?1",
                params![id],
                |r| {
                    Ok((
                        r.get(0)?,
                        r.get(1)?,
                        r.get(2)?,
                        r.get(3)?,
                        r.get(4)?,
                        r.get(5)?,
                        [r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?],
                        [r.get(10)?, r.get(11)?],
                        r.get(12)?,
                    ))
                },
            )
            .optional()?;
        let Some((
            path,
            at,
            here,
            there,
            conflicts,
            who,
            [b, m, t, r],
            [result_hash, marks],
            undone,
        )) = row
        else {
            return Ok(None);
        };
        Ok(Some(MergeRecord {
            id,
            path,
            at,
            here,
            there,
            conflicts,
            who,
            base: unpack(&b, 0)?,
            mine: unpack(&m, 0)?,
            theirs: unpack(&t, 0)?,
            result: unpack(&r, 0)?,
            result_hash,
            marks,
            undone,
        }))
    }

    /// The merges kept, newest first.
    ///
    /// # Errors
    /// The store could not be read.
    pub fn merges(&self) -> Result<Vec<MergeSummary>, IndexError> {
        let mut st = self.conn.prepare(
            "SELECT id, path, at, here, there, conflicts, who, undone FROM merges ORDER BY at DESC, id DESC",
        )?;
        let rows = st.query_map([], |r| {
            Ok(MergeSummary {
                id: r.get(0)?,
                path: r.get(1)?,
                at: r.get(2)?,
                here: r.get(3)?,
                there: r.get(4)?,
                conflicts: r.get(5)?,
                who: r.get(6)?,
                undone: r.get(7)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// The merge undone at `at`.
    ///
    /// # Errors
    /// The store could not be written.
    pub fn mark_undone(&mut self, id: i64, at: i64) -> Result<(), IndexError> {
        self.conn.execute(
            "UPDATE merges SET undone = ?2 WHERE id = ?1",
            params![id, at],
        )?;
        Ok(())
    }

    /// The merges made before `before` (milliseconds) forgotten: past 30
    /// days, the history (ADR 0091) is the way back.
    ///
    /// # Errors
    /// The store could not be written.
    pub fn forget_merges_before(&mut self, before: i64) -> Result<usize, IndexError> {
        Ok(self
            .conn
            .execute("DELETE FROM merges WHERE at < ?1", params![before])?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_base_is_kept_by_its_hash_and_only_those_bytes() {
        let mut b = Bases::memory().unwrap();
        let text = b"# Nota\n\num\n";
        let h = sha256(text);
        assert!(b.put(&h, text).unwrap());
        assert!(!b.put(&sha256(b"other"), text).unwrap());
        assert_eq!(b.get(&h).unwrap().as_deref(), Some(&text[..]));
        assert_eq!(b.get(&sha256(b"other")).unwrap(), None);
        // Put twice: one row.
        assert!(b.put(&h, text).unwrap());
        assert_eq!(b.hashes().unwrap().len(), 1);
        // Dropped with the base that named it.
        let other = b"x";
        b.put(&sha256(other), other).unwrap();
        let keep: HashSet<String> = [h.clone()].into();
        assert_eq!(b.keep_only(&keep).unwrap(), 1);
        assert_eq!(b.hashes().unwrap(), keep);
    }

    #[test]
    fn a_merge_is_kept_thirty_days_and_marked_undone() {
        let mut b = Bases::memory().unwrap();
        let m = MergeRecord {
            id: 0,
            path: "Nota.md".to_owned(),
            at: 1_000,
            here: 2,
            there: 1,
            conflicts: 0,
            who: Some("Ana".to_owned()),
            base: b"a\n".to_vec(),
            mine: b"a\nb\n".to_vec(),
            theirs: b"c\na\n".to_vec(),
            result: b"c\na\nb\n".to_vec(),
            result_hash: sha256(b"c\na\nb\n"),
            marks: "0:2:t".to_owned(),
            undone: None,
        };
        let id = b.record_merge(&m).unwrap();
        let got = b.merge(id).unwrap().unwrap();
        assert_eq!(got, MergeRecord { id, ..m.clone() });
        b.mark_undone(id, 5_000).unwrap();
        assert_eq!(b.merges().unwrap()[0].undone, Some(5_000));
        assert_eq!(b.forget_merges_before(1_000).unwrap(), 0);
        assert_eq!(b.forget_merges_before(1_001).unwrap(), 1);
        assert!(b.merge(id).unwrap().is_none());
    }
}
