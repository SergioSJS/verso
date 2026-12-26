// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The names the folders of tables had (ADR 0113 K.2). A device that has not
//! heard of a table's new name, or of its deletion, still sends new files to
//! the old one, where there is no table to hide them: the server tells them by
//! this (`campaign_left::table_was_there`).

use rusqlite::{Connection, OptionalExtension as _, params};

use super::{Db, R, e};

/// Schema 37. `seq`: the change of the folder's log a device must have heard
/// of to know that the table is not there any more.
pub(super) const TABLES_LEFT: &str = r"
CREATE TABLE tables_left (
  folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  root TEXT NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (folder, root)
) WITHOUT ROWID;
";

/// The tables rooted at `path` (followed by `/`: `under`) or under it are
/// about to leave there; what the log says of it is recorded after this.
pub(super) fn leave(conn: &Connection, folder: &str, path: &str, under: &str) -> R<()> {
    conn.execute(
        "INSERT OR REPLACE INTO tables_left (folder, root, seq)
         SELECT folder, root,
           1 + COALESCE((SELECT MAX(seq) FROM changes c WHERE c.folder = ?1), 0)
         FROM campaigns
         WHERE folder = ?1 AND ?2 <> '' AND root <> ''
           AND (root = ?2 OR substr(root, 1, length(?3)) = ?3)",
        params![folder, path, under],
    )
    .map_err(e)?;
    Ok(())
}

impl Db {
    /// The names the folder's tables had, each with the change since which it
    /// is not there.
    pub fn tables_left(&self, folder: &str) -> R<Vec<(String, i64)>> {
        self.reader()
            .prepare_cached("SELECT root, seq FROM tables_left WHERE folder = ?1")
            .map_err(e)?
            .query_map([folder], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(e)?
            .collect::<rusqlite::Result<_>>()
            .map_err(e)
    }

    /// Of the table in the bin that holds the bin's `path`, whether it is open
    /// to its players; none, no table there does.
    pub fn table_in_bin(&self, folder: &str, path: &str) -> R<Option<bool>> {
        self.reader()
            .query_row(
                "SELECT open FROM campaigns_binned
                 WHERE folder = ?1 AND (root = ?2 OR substr(?2, 1, length(root) + 1) = root || '/')
                 ORDER BY length(root) DESC LIMIT 1",
                [folder, path],
                |r| r.get(0),
            )
            .optional()
            .map_err(e)
    }

    /// The table left `root` by changes the log has already.
    pub fn table_left_by_now(&self, folder: &str, root: &str) -> R<()> {
        self.conn()
            .execute(
                "UPDATE tables_left SET seq =
                   COALESCE((SELECT MAX(seq) FROM changes c WHERE c.folder = ?1), 0)
                 WHERE folder = ?1 AND root = ?2",
                [folder, root],
            )
            .map_err(e)?;
        Ok(())
    }
}
