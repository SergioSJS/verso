// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The initiative list of a table (ADR 0121 item 12, schema 27): an ordered
//! list of characters, each with an "already acted" check, in the server's
//! database per table, as the table log is (ADR 0107 item 5) and never in a
//! note's file. `id` is the entry's own and never told to a player (the
//! player's list is numbered afresh, so no gap tells how many are hidden).
//! The paths follow a rename or a move and go with a deletion (`table_play`'s
//! `moved`, `dropped`, `undone` do it for this table too).

use rusqlite::{OptionalExtension, params};

use super::{Db, R, e};

/// Schema 27.
pub(super) const TABLE_INITIATIVE: &str = r"
CREATE TABLE table_initiative (
  folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  root TEXT NOT NULL,
  id INTEGER NOT NULL,
  pos INTEGER NOT NULL,
  path TEXT NOT NULL,
  board TEXT NOT NULL DEFAULT '',
  token TEXT NOT NULL DEFAULT '',
  shown INTEGER NOT NULL DEFAULT 0,
  acted INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (folder, root, id)
);
CREATE INDEX table_initiative_by ON table_initiative (folder, root, pos);
";

/// The most entries a table's list holds.
pub const INITIATIVE_MOST: usize = 100;

/// An entry as kept.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Initiative {
    pub id: i64,
    /// The character's note, a path of the folder.
    pub path: String,
    /// The board its token is on (empty: a note with no token).
    pub board: String,
    /// The token node's id on that board (empty: none).
    pub token: String,
    pub shown: bool,
    pub acted: bool,
}

fn row(r: &rusqlite::Row<'_>) -> rusqlite::Result<Initiative> {
    Ok(Initiative {
        id: r.get(0)?,
        path: r.get(1)?,
        board: r.get(2)?,
        token: r.get(3)?,
        shown: r.get::<_, i64>(4)? != 0,
        acted: r.get::<_, i64>(5)? != 0,
    })
}

const COLUMNS: &str = "id, path, board, token, shown, acted";

impl Db {
    /// The list of the table at `root`, in its order.
    pub fn initiative_of(&self, folder: &str, root: &str) -> R<Vec<Initiative>> {
        let conn = self.reader();
        let mut st = conn
            .prepare(&format!(
                "SELECT {COLUMNS} FROM table_initiative WHERE folder = ?1 AND root = ?2
                 ORDER BY pos, id"
            ))
            .map_err(e)?;
        st.query_map(params![folder, root], row)
            .map_err(e)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(e)
    }

    /// The tables of `folder` whose list names a token of `board`.
    pub fn initiative_roots_naming(&self, folder: &str, board: &str) -> R<Vec<String>> {
        let conn = self.reader();
        let mut st = conn
            .prepare(
                "SELECT DISTINCT root FROM table_initiative WHERE folder = ?1 AND board = ?2
                 AND token != ''",
            )
            .map_err(e)?;
        st.query_map(params![folder, board], |r| r.get::<_, String>(0))
            .map_err(e)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(e)
    }

    /// Add a character at the end: the entry, or `None` when the same token
    /// (or the same note with no token) is there already or the list is
    /// full.
    pub fn initiative_add(
        &self,
        folder: &str,
        root: &str,
        (path, board, token): (&str, &str, &str),
        shown: bool,
    ) -> R<Option<Initiative>> {
        let mut conn = self.conn();
        let tx = conn.transaction().map_err(e)?;
        let (count, next, last): (i64, i64, i64) = tx
            .query_row(
                "SELECT COUNT(*), COALESCE(MAX(id), 0) + 1, COALESCE(MAX(pos), -1) + 1
                 FROM table_initiative WHERE folder = ?1 AND root = ?2",
                params![folder, root],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .map_err(e)?;
        let same: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM table_initiative
                 WHERE folder = ?1 AND root = ?2 AND path = ?3 AND board = ?4 AND token = ?5",
                params![folder, root, path, board, token],
                |r| r.get(0),
            )
            .map_err(e)?;
        if same > 0 || usize::try_from(count).unwrap_or(usize::MAX) >= INITIATIVE_MOST {
            return Ok(None);
        }
        tx.execute(
            "INSERT INTO table_initiative (folder, root, id, pos, path, board, token, shown, acted)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0)",
            params![
                folder,
                root,
                next,
                last,
                path,
                board,
                token,
                i64::from(shown)
            ],
        )
        .map_err(e)?;
        tx.commit().map_err(e)?;
        Ok(Some(Initiative {
            id: next,
            path: path.to_owned(),
            board: board.to_owned(),
            token: token.to_owned(),
            shown,
            acted: false,
        }))
    }

    /// Set the entry's shown and acted marks (a `None` is left as it is):
    /// whether the entry is there.
    pub fn initiative_set(
        &self,
        folder: &str,
        root: &str,
        id: i64,
        shown: Option<bool>,
        acted: Option<bool>,
    ) -> R<bool> {
        let n = self
            .conn()
            .execute(
                "UPDATE table_initiative
                 SET shown = COALESCE(?4, shown), acted = COALESCE(?5, acted)
                 WHERE folder = ?1 AND root = ?2 AND id = ?3",
                params![folder, root, id, shown.map(i64::from), acted.map(i64::from)],
            )
            .map_err(e)?;
        Ok(n > 0)
    }

    /// Put the entry at place `to` (past the end: the last): whether the
    /// entry is there.
    pub fn initiative_move(&self, folder: &str, root: &str, id: i64, to: usize) -> R<bool> {
        let mut conn = self.conn();
        let tx = conn.transaction().map_err(e)?;
        let mut ids: Vec<i64> = {
            let mut st = tx
                .prepare(
                    "SELECT id FROM table_initiative WHERE folder = ?1 AND root = ?2
                     ORDER BY pos, id",
                )
                .map_err(e)?;
            st.query_map(params![folder, root], |r| r.get(0))
                .map_err(e)?
                .collect::<rusqlite::Result<Vec<_>>>()
                .map_err(e)?
        };
        let Some(from) = ids.iter().position(|i| *i == id) else {
            return Ok(false);
        };
        ids.remove(from);
        ids.insert(to.min(ids.len()), id);
        for (pos, i) in ids.iter().enumerate() {
            tx.execute(
                "UPDATE table_initiative SET pos = ?4 WHERE folder = ?1 AND root = ?2 AND id = ?3",
                params![folder, root, i, i64::try_from(pos).unwrap_or(i64::MAX)],
            )
            .map_err(e)?;
        }
        tx.commit().map_err(e)?;
        Ok(true)
    }

    /// Take the entry off: whether it was there.
    pub fn initiative_remove(&self, folder: &str, root: &str, id: i64) -> R<bool> {
        let n = self
            .conn()
            .execute(
                "DELETE FROM table_initiative WHERE folder = ?1 AND root = ?2 AND id = ?3",
                params![folder, root, id],
            )
            .map_err(e)?;
        Ok(n > 0)
    }

    /// Clear every check of the table's list.
    pub fn initiative_clear(&self, folder: &str, root: &str) -> R<()> {
        self.conn()
            .execute(
                "UPDATE table_initiative SET acted = 0 WHERE folder = ?1 AND root = ?2",
                params![folder, root],
            )
            .map_err(e)?;
        Ok(())
    }

    /// Whether the list holds the entry `id` (a helper for tests and the
    /// commands' refusals).
    pub fn initiative_has(&self, folder: &str, root: &str, id: i64) -> R<bool> {
        Ok(self
            .reader()
            .query_row(
                "SELECT 1 FROM table_initiative WHERE folder = ?1 AND root = ?2 AND id = ?3",
                params![folder, root, id],
                |_| Ok(()),
            )
            .optional()
            .map_err(e)?
            .is_some())
    }
}
