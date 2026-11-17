// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What was explored of a scene (ADR 0121 item 8, Q4 and Q18; Status 3,
//! decided 2026-11-17; schema 31): session state, kept in the server's
//! database per table and never in the board's file (0012), beside the
//! doors and the pause. One row per (board, scene, unit): the unit of the
//! fog's scope (T12: a player, the party, a token; `""` the scene's whole
//! table until then), the scene's fine raster (`verso_core::board_fog`: at
//! most 1,024 × 1,024 squares), one bit per square run-length encoded
//! (`Bits::rle`, a few hundred bytes for a dungeon's rooms). What is added
//! is told as the squares new to it (`Bits::or_new`), never the whole.
//!
//! In T11a nothing writes it yet (no sight: the painted fog is what is
//! served); "Reset fog" and "Forget explored" clear it (the game master's,
//! `table_fog.rs`), so T12's sight writes into a store already kept and
//! reset. The paths follow a rename or a move and go with a deletion
//! (`table_play`'s `moved`, `dropped`, `undone`).

use rusqlite::{OptionalExtension, params};
use verso_core::board_fog::Bits;

use super::{Db, R, e};

/// Schema 31.
pub(super) const TABLE_EXPLORED: &str = r"
CREATE TABLE table_explored (
  folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  root TEXT NOT NULL,
  board TEXT NOT NULL,
  scene TEXT NOT NULL,
  unit TEXT NOT NULL,
  cols INTEGER NOT NULL,
  rows INTEGER NOT NULL,
  runs BLOB NOT NULL,
  PRIMARY KEY (folder, root, board, scene, unit)
) WITHOUT ROWID;
";

/// The most explored areas a table keeps (scenes × units): a bound against
/// a runaway — 16 scenes a board (item 15) for 30 boards and 8 units.
pub const EXPLORED_MOST: usize = 4_000;

/// Where an explored area is: the board, the scene, the unit.
pub type Spot<'a> = (&'a str, &'a str, &'a str);

impl Db {
    /// The explored area of a scene's unit; `None` when nothing was
    /// explored, or what is kept does not read whole (it is then nothing:
    /// the painted fog stands, fails closed).
    pub fn explored_of(
        &self,
        folder: &str,
        root: &str,
        (board, scene, unit): Spot<'_>,
    ) -> R<Option<Bits>> {
        let row: Option<(u32, u32, Vec<u8>)> = self
            .reader()
            .query_row(
                "SELECT cols, rows, runs FROM table_explored
                 WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4 AND unit = ?5",
                params![folder, root, board, scene, unit],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()
            .map_err(e)?;
        Ok(row.and_then(|(c, r, b)| Bits::from_rle(c, r, &b)))
    }

    /// `seen` added to the explored area of a scene's unit: the squares new
    /// to it (the delta a message carries), `None` when the table keeps as
    /// many areas as it can and this is a new one. An area of another size
    /// (the scene's raster changed) is made anew.
    pub fn explored_add(
        &self,
        folder: &str,
        root: &str,
        (board, scene, unit): Spot<'_>,
        seen: &Bits,
    ) -> R<Option<Vec<u32>>> {
        let was = self.explored_of(folder, root, (board, scene, unit))?;
        let mut now = match was {
            Some(b) if b.cols == seen.cols && b.rows == seen.rows => b,
            known => {
                if known.is_none() && self.explored_count(folder, root)? >= EXPLORED_MOST {
                    return Ok(None);
                }
                Bits::new(seen.cols, seen.rows, false)
            }
        };
        let fresh = now.or_new(seen);
        if fresh.is_empty() {
            return Ok(Some(fresh));
        }
        self.conn()
            .execute(
                "INSERT OR REPLACE INTO table_explored (folder, root, board, scene, unit, cols, rows, runs)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![folder, root, board, scene, unit, now.cols, now.rows, now.rle()],
            )
            .map_err(e)?;
        Ok(Some(fresh))
    }

    fn explored_count(&self, folder: &str, root: &str) -> R<usize> {
        let n: i64 = self
            .reader()
            .query_row(
                "SELECT COUNT(*) FROM table_explored WHERE folder = ?1 AND root = ?2",
                params![folder, root],
                |r| r.get(0),
            )
            .map_err(e)?;
        Ok(usize::try_from(n).unwrap_or(usize::MAX))
    }

    /// What was explored of a scene forgotten — of one unit, or of all —:
    /// how many areas went ("Reset fog", "Forget explored").
    pub fn explored_clear(
        &self,
        folder: &str,
        root: &str,
        (board, scene): (&str, &str),
        unit: Option<&str>,
    ) -> R<usize> {
        let conn = self.conn();
        match unit {
            Some(u) => conn.execute(
                "DELETE FROM table_explored
                 WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4 AND unit = ?5",
                params![folder, root, board, scene, u],
            ),
            None => conn.execute(
                "DELETE FROM table_explored
                 WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4",
                params![folder, root, board, scene],
            ),
        }
        .map_err(e)
    }
}
