// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The folder trash (ADR 0123): a folder deleted from the server is
//! marked, not removed. Marked, it is no one's — every lookup of a folder
//! (`Db::folder`, `Db::folders`, `Db::folders_of`, `Db::role`, the shares
//! given) skips it — while its members, shares, tables, read links and
//! history stay as they were, for a restore to bring back. Purged, it goes
//! as `Db::forget_folder` takes it: the row and everything that hangs on it.

use rusqlite::{OptionalExtension, params};

use super::{Db, Folder, R, Role, e, now};

/// Schema 25: when a folder was deleted, and by whom (an account's id).
pub(super) const FOLDER_BIN: &str = r"
ALTER TABLE folders ADD COLUMN deleted INTEGER;
ALTER TABLE folders ADD COLUMN deleted_by TEXT;
";

/// Schema 25 for a database that skipped it: the table play's schema 26
/// reached `feat/after-beta3` before the folder trash's 25, so a database
/// made in between is at 26 with no `folders.deleted`. Every folder lookup
/// reads that column; it is added when missing.
pub(super) fn repair(conn: &rusqlite::Connection) -> R<()> {
    let has: bool = conn
        .query_row(
            "SELECT EXISTS (SELECT 1 FROM pragma_table_info('folders') WHERE name = 'deleted')",
            [],
            |r| r.get(0),
        )
        .map_err(e)?;
    if !has {
        conn.execute_batch(FOLDER_BIN).map_err(e)?;
        crate::log::info("schema 25 (the folder trash) added to a database already at 26");
    }
    Ok(())
}

/// A folder in the folder trash.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeletedFolder {
    pub id: String,
    pub dir: String,
    pub created: i64,
    /// When it was deleted, seconds since the epoch.
    pub deleted: i64,
    /// The account that deleted it; none when that account is gone.
    pub by: Option<String>,
}

/// Who loses access when a folder goes, and what stops working.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Reach {
    /// The accounts with a role in the whole folder, its owners left out.
    pub members: u32,
    /// The accounts a share of the folder was given to and that are no
    /// member of the whole folder.
    pub share_people: u32,
    /// The tables of the folder.
    pub tables: u32,
    /// The read links still live.
    pub read_links: u32,
}

impl Reach {
    /// Everyone who loses access, the owners left out.
    #[must_use]
    pub fn people(&self) -> u32 {
        self.members + self.share_people
    }
}

fn deleted_of(r: &rusqlite::Row<'_>) -> rusqlite::Result<DeletedFolder> {
    Ok(DeletedFolder {
        id: r.get(0)?,
        dir: r.get(1)?,
        created: r.get(2)?,
        deleted: r.get(3)?,
        by: r.get(4)?,
    })
}

const DELETED: &str = "SELECT id, dir, created, deleted, deleted_by FROM folders";

impl Db {
    /// Put folder `id` in the folder trash, by `by`: the invitations into
    /// it that wait end (they would carry nothing). False when it is not a
    /// live folder.
    pub fn delete_folder(&self, id: &str, by: &str) -> R<bool> {
        let ended = {
            let conn = self.conn();
            let n = conn
                .execute(
                    "UPDATE folders SET deleted = ?2, deleted_by = ?3 WHERE id = ?1 AND deleted IS NULL",
                    params![id, now(), by],
                )
                .map_err(e)?;
            if n == 0 {
                return Ok(false);
            }
            Self::folder_ending(&conn, id)?
        };
        self.audit_ended(&ended, Some(id))?;
        Ok(true)
    }

    /// [`Db::delete_folder`] at `at`: the tests' clock.
    #[cfg(test)]
    pub fn delete_folder_at(&self, id: &str, by: &str, at: i64) -> R<bool> {
        let done = self.delete_folder(id, by)?;
        self.conn()
            .execute(
                "UPDATE folders SET deleted = ?2 WHERE id = ?1",
                params![id, at],
            )
            .map_err(e)?;
        Ok(done)
    }

    /// Take folder `id` out of the folder trash: a live folder again, as
    /// it was. False when it was not in the trash.
    pub fn restore_folder(&self, id: &str) -> R<bool> {
        let n = self
            .conn()
            .execute(
                "UPDATE folders SET deleted = NULL, deleted_by = NULL WHERE id = ?1 AND deleted IS NOT NULL",
                [id],
            )
            .map_err(e)?;
        Ok(n > 0)
    }

    /// Folder `id` when it is in the folder trash.
    pub fn deleted_folder(&self, id: &str) -> R<Option<DeletedFolder>> {
        self.conn()
            .query_row(
                &format!("{DELETED} WHERE id = ?1 AND deleted IS NOT NULL"),
                [id],
                deleted_of,
            )
            .optional()
            .map_err(e)
    }

    /// Every folder in the folder trash, the oldest deletion first.
    pub fn deleted_folders(&self) -> R<Vec<DeletedFolder>> {
        let conn = self.conn();
        let mut st = conn
            .prepare(&format!(
                "{DELETED} WHERE deleted IS NOT NULL ORDER BY deleted, dir"
            ))
            .map_err(e)?;
        st.query_map([], deleted_of)
            .map_err(e)?
            .collect::<rusqlite::Result<_>>()
            .map_err(e)
    }

    /// The folders in the folder trash `account` had a place in — a role
    /// in the whole folder or a share of it — with its role in the whole
    /// folder (none: a share's alone).
    pub fn deleted_folders_of(&self, account: &str) -> R<Vec<(DeletedFolder, Option<Role>)>> {
        let conn = self.conn();
        let mut st = conn
            .prepare(
                "SELECT f.id, f.dir, f.created, f.deleted, f.deleted_by,
                        (SELECT g.role FROM grants g WHERE g.folder = f.id AND g.account = ?1)
                 FROM folders f
                 WHERE f.deleted IS NOT NULL AND (
                   EXISTS (SELECT 1 FROM grants g WHERE g.folder = f.id AND g.account = ?1)
                   OR EXISTS (SELECT 1 FROM share_grants sg JOIN shares s ON s.id = sg.share
                              WHERE s.folder = f.id AND sg.account = ?1))
                 ORDER BY f.deleted DESC, f.dir",
            )
            .map_err(e)?;
        st.query_map([account], |r| {
            let role: Option<String> = r.get(5)?;
            Ok((deleted_of(r)?, role.as_deref().and_then(Role::parse)))
        })
        .map_err(e)?
        .collect::<rusqlite::Result<_>>()
        .map_err(e)
    }

    /// The role `account` had in the whole of folder `id`, which is in the
    /// folder trash; none when it had none or the folder is not there.
    pub fn role_in_deleted(&self, id: &str, account: &str) -> R<Option<Role>> {
        let role: Option<String> = self
            .conn()
            .query_row(
                "SELECT g.role FROM grants g JOIN folders f ON f.id = g.folder
                 WHERE g.folder = ?1 AND g.account = ?2 AND f.deleted IS NOT NULL",
                params![id, account],
                |r| r.get(0),
            )
            .optional()
            .map_err(e)?;
        Ok(role.as_deref().and_then(Role::parse))
    }

    /// Whether `account` had a place in folder `id` (in the trash or not):
    /// a role in the whole folder, or a share of it.
    pub fn had_place(&self, id: &str, account: &str) -> R<bool> {
        self.conn()
            .query_row(
                "SELECT EXISTS (SELECT 1 FROM grants WHERE folder = ?1 AND account = ?2)
                     OR EXISTS (SELECT 1 FROM share_grants sg JOIN shares s ON s.id = sg.share
                                WHERE s.folder = ?1 AND sg.account = ?2)",
                params![id, account],
                |r| r.get(0),
            )
            .map_err(e)
    }

    /// The owners of folder `id` (in the trash or not), by account id.
    pub fn owners_of(&self, id: &str) -> R<Vec<String>> {
        let conn = self.conn();
        let mut st = conn
            .prepare(
                "SELECT account FROM grants WHERE folder = ?1 AND role = 'owner' ORDER BY account",
            )
            .map_err(e)?;
        st.query_map([id], |r| r.get(0))
            .map_err(e)?
            .collect::<rusqlite::Result<_>>()
            .map_err(e)
    }

    /// Who loses access when folder `id` goes, and what stops working.
    pub fn folder_reach(&self, id: &str) -> R<Reach> {
        let at = now();
        self.conn()
            .query_row(
                "SELECT
                   (SELECT COUNT(*) FROM grants WHERE folder = ?1 AND role <> 'owner'),
                   (SELECT COUNT(DISTINCT sg.account) FROM share_grants sg JOIN shares s ON s.id = sg.share
                     WHERE s.folder = ?1
                       AND NOT EXISTS (SELECT 1 FROM grants g WHERE g.folder = ?1 AND g.account = sg.account)),
                   (SELECT COUNT(*) FROM campaigns WHERE folder = ?1),
                   (SELECT COUNT(*) FROM read_links WHERE folder = ?1 AND revoked IS NULL
                      AND (expires IS NULL OR expires > ?2))",
                params![id, at],
                |r| {
                    Ok(Reach {
                        members: r.get(0)?,
                        share_people: r.get(1)?,
                        tables: r.get(2)?,
                        read_links: r.get(3)?,
                    })
                },
            )
            .map_err(e)
    }

    /// Every folder's directory name, in the trash or not: the names taken
    /// under the root.
    pub fn folder_dirs(&self) -> R<Vec<String>> {
        let conn = self.conn();
        let mut st = conn
            .prepare("SELECT dir FROM folders ORDER BY dir")
            .map_err(e)?;
        st.query_map([], |r| r.get(0))
            .map_err(e)?
            .collect::<rusqlite::Result<_>>()
            .map_err(e)
    }

    /// What the server keeps of folder `id` beside its rows, forgotten
    /// with it: its counted space, its bin's and its history's sizes.
    pub fn forget_folder_settings(&self, id: &str) -> R<()> {
        self.conn()
            .execute(
                "DELETE FROM settings WHERE key IN (?1, ?2, ?3)",
                params![
                    format!("space:{id}"),
                    format!("trash:{id}"),
                    format!("history:{id}")
                ],
            )
            .map_err(e)?;
        Ok(())
    }
}

impl From<DeletedFolder> for Folder {
    fn from(d: DeletedFolder) -> Self {
        Self {
            id: d.id,
            dir: d.dir,
            created: d.created,
        }
    }
}
