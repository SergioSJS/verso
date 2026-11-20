// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The doors of a table's scenes as they are played (ADR 0121 item 7, schema
//! 28): whether a door is open and whether it is locked, per table, in the
//! server's database and never in the board's file (the file's door is only
//! how it starts). One row per door that was ever toggled: `(board, scene,
//! wall)` is the door, as the board's file names it. A door with no row is as
//! its file has it. The paths follow a rename or a move and go with a
//! deletion (`table_play`'s `moved`, `dropped`, `undone` do it for this table
//! too).

use rusqlite::params;

use super::{Db, R, e};

/// Schema 28.
pub(super) const TABLE_DOORS: &str = r"
CREATE TABLE table_doors (
  folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  root TEXT NOT NULL,
  board TEXT NOT NULL,
  scene TEXT NOT NULL,
  wall TEXT NOT NULL,
  open INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (folder, root, board, scene, wall)
) WITHOUT ROWID;
";

/// The most doors a table keeps state for (a scene has no segment bound,
/// ADR 0121 Q19, but a table only keeps the state of doors that were played; this is
/// a bound against a runaway, not a limit played into).
pub const DOORS_MOST: usize = 20_000;

/// The longest id of a scene or a wall that is kept.
pub const DOOR_ID_MOST: usize = 64;

/// A door's play state as kept.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DoorRow {
    pub scene: String,
    pub wall: String,
    pub open: bool,
    pub locked: bool,
}

impl Db {
    /// The doors of `board` whose state the table keeps.
    pub fn doors_of(&self, folder: &str, root: &str, board: &str) -> R<Vec<DoorRow>> {
        let conn = self.reader();
        let mut st = conn
            .prepare(
                "SELECT scene, wall, open, locked FROM table_doors
                 WHERE folder = ?1 AND root = ?2 AND board = ?3 ORDER BY scene, wall",
            )
            .map_err(e)?;
        st.query_map(params![folder, root, board], |r| {
            Ok(DoorRow {
                scene: r.get(0)?,
                wall: r.get(1)?,
                open: r.get::<_, i64>(2)? != 0,
                locked: r.get::<_, i64>(3)? != 0,
            })
        })
        .map_err(e)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(e)
    }

    /// Keep the door's state: whether it was kept (`false`: the table is at
    /// [`DOORS_MOST`] and the door is a new one).
    pub fn door_set(&self, folder: &str, root: &str, board: &str, door: &DoorRow) -> R<bool> {
        let mut conn = self.conn();
        let tx = conn.transaction().map_err(e)?;
        let count: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM table_doors WHERE folder = ?1 AND root = ?2",
                params![folder, root],
                |r| r.get(0),
            )
            .map_err(e)?;
        let known: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM table_doors
                 WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4 AND wall = ?5",
                params![folder, root, board, door.scene, door.wall],
                |r| r.get(0),
            )
            .map_err(e)?;
        if known == 0 && usize::try_from(count).unwrap_or(usize::MAX) >= DOORS_MOST {
            return Ok(false);
        }
        tx.execute(
            "INSERT OR REPLACE INTO table_doors (folder, root, board, scene, wall, open, locked)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                folder,
                root,
                board,
                door.scene,
                door.wall,
                i64::from(door.open),
                i64::from(door.locked)
            ],
        )
        .map_err(e)?;
        tx.commit().map_err(e)?;
        Ok(true)
    }

    /// Forget one door's state.
    pub fn door_forget(
        &self,
        folder: &str,
        root: &str,
        board: &str,
        (scene, wall): (&str, &str),
    ) -> R<()> {
        self.conn()
            .execute(
                "DELETE FROM table_doors
                 WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4 AND wall = ?5",
                params![folder, root, board, scene, wall],
            )
            .map_err(e)?;
        Ok(())
    }

    /// Forget every door's state of the board.
    pub fn doors_reset(&self, folder: &str, root: &str, board: &str) -> R<()> {
        self.conn()
            .execute(
                "DELETE FROM table_doors WHERE folder = ?1 AND root = ?2 AND board = ?3",
                params![folder, root, board],
            )
            .map_err(e)?;
        Ok(())
    }

    /// `n` doors of a board kept at once (a test's way to fill a table).
    #[cfg(test)]
    pub fn doors_fill(&self, folder: &str, root: &str, board: &str, n: usize) {
        let conn = self.conn();
        let tx = conn.unchecked_transaction().unwrap();
        for i in 0..n {
            tx.execute(
                "INSERT INTO table_doors (folder, root, board, scene, wall) VALUES (?1, ?2, ?3, 's', ?4)",
                params![folder, root, board, format!("w{i}")],
            )
            .unwrap();
        }
        tx.commit().unwrap();
    }
}
