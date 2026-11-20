// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a scene's memories were made on (schema 33; the map card followed
//! by its scene, the maintainer's A1 of 2026-11-19): the players' explored
//! squares (`table_explored`) and ghosts (`table_ghosts`) lie in the
//! scene's own squares, so they hold only while the group keeps its size
//! and the map card its box in it (`verso_core::scene_anchor::shape_of`).
//! One row per (board, scene): that shape, as it was when they were last
//! written. Another shape now — the map card resized or moved inside its
//! group, here, in Obsidian or by a merge — and the memories are not
//! served, and are forgotten when sight is next written (`table_sight`;
//! fails closed). Session state, beside them, never in the board's file
//! (0012); the paths follow a rename or a move and go with a deletion or
//! an undone table (`table_play`).

use rusqlite::{OptionalExtension, params};

use super::{Db, R, e};

/// Schema 33.
pub(super) const TABLE_SHAPES: &str = r"
CREATE TABLE table_shapes (
  folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  root TEXT NOT NULL,
  board TEXT NOT NULL,
  scene TEXT NOT NULL,
  shape TEXT NOT NULL,
  PRIMARY KEY (folder, root, board, scene)
) WITHOUT ROWID;
";

impl Db {
    /// The shape a scene's memories were made on; `None` when none is kept.
    pub fn scene_shape(
        &self,
        folder: &str,
        root: &str,
        (board, scene): (&str, &str),
    ) -> R<Option<String>> {
        self.reader()
            .query_row(
                "SELECT shape FROM table_shapes WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4",
                params![folder, root, board, scene],
                |r| r.get(0),
            )
            .optional()
            .map_err(e)
    }

    /// The first shape kept for a scene whose memories predate schema 33
    /// (or were never made): adopted as it is now, so an upgrade forgets
    /// nobody's explored areas (before schema 33 no shape was checked at
    /// all); a shape already kept is left as it is.
    pub fn scene_shape_adopted(
        &self,
        folder: &str,
        root: &str,
        (board, scene): (&str, &str),
        shape: &str,
    ) -> R<()> {
        self.conn()
            .execute(
                "INSERT OR IGNORE INTO table_shapes (folder, root, board, scene, shape) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![folder, root, board, scene, shape],
            )
            .map(|_| ())
            .map_err(e)
    }

    /// The scene's memories made anew on `shape`: its explored areas and
    /// its ghosts forgotten, and the shape kept, in one transaction.
    pub fn scene_reshaped(
        &self,
        folder: &str,
        root: &str,
        (board, scene): (&str, &str),
        shape: &str,
    ) -> R<()> {
        let mut conn = self.conn();
        let tx = conn.transaction().map_err(e)?;
        for table in ["table_explored", "table_ghosts"] {
            tx.execute(
                &format!("DELETE FROM {table} WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4"),
                params![folder, root, board, scene],
            )
            .map_err(e)?;
        }
        tx.execute(
            "INSERT OR REPLACE INTO table_shapes (folder, root, board, scene, shape) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![folder, root, board, scene, shape],
        )
        .map_err(e)?;
        tx.commit().map_err(e)
    }
}
