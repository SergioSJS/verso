// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The paused scenes of a table (ADR 0121 item 20, step T10; schema 30):
//! play state beside the doors (item 7) and the initiative (item 12), kept
//! in the server's database per table and never in the board's file
//! (0012). One row per paused scene: `(board, scene)` as the board's file
//! names it. The paths follow a rename or a move and go with a deletion
//! (`table_play`'s `moved`, `dropped`, `undone`).

use rusqlite::params;

use super::{Db, R, e};

/// Schema 30.
pub(super) const TABLE_PAUSES: &str = r"
CREATE TABLE table_pauses (
  folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  root TEXT NOT NULL,
  board TEXT NOT NULL,
  scene TEXT NOT NULL,
  PRIMARY KEY (folder, root, board, scene)
) WITHOUT ROWID;
";

/// The most scenes a table keeps paused at once (a bound against a runaway,
/// not a limit played into).
pub const PAUSES_MOST: usize = 2_000;

impl Db {
    /// The paused scenes of `board`.
    pub fn pauses_of(&self, folder: &str, root: &str, board: &str) -> R<Vec<String>> {
        let conn = self.reader();
        let mut st = conn
            .prepare(
                "SELECT scene FROM table_pauses
                 WHERE folder = ?1 AND root = ?2 AND board = ?3 ORDER BY scene",
            )
            .map_err(e)?;
        st.query_map(params![folder, root, board], |r| r.get(0))
            .map_err(e)?
            .collect::<rusqlite::Result<Vec<String>>>()
            .map_err(e)
    }

    /// Pause or go on with a scene: whether it was kept (`false`: the table
    /// is at [`PAUSES_MOST`] and the scene is a new one).
    pub fn pause_set(
        &self,
        folder: &str,
        root: &str,
        (board, scene): (&str, &str),
        paused: bool,
    ) -> R<bool> {
        let conn = self.conn();
        if !paused {
            conn.execute(
                "DELETE FROM table_pauses
                 WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4",
                params![folder, root, board, scene],
            )
            .map_err(e)?;
            return Ok(true);
        }
        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM table_pauses WHERE folder = ?1 AND root = ?2",
                params![folder, root],
                |r| r.get(0),
            )
            .map_err(e)?;
        if usize::try_from(count).unwrap_or(usize::MAX) >= PAUSES_MOST {
            let known: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM table_pauses
                     WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4",
                    params![folder, root, board, scene],
                    |r| r.get(0),
                )
                .map_err(e)?;
            return Ok(known > 0);
        }
        conn.execute(
            "INSERT OR IGNORE INTO table_pauses (folder, root, board, scene)
             VALUES (?1, ?2, ?3, ?4)",
            params![folder, root, board, scene],
        )
        .map_err(e)?;
        Ok(true)
    }
}
