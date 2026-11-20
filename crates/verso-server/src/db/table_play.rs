// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a table keeps to be played (ADR 0110 phase 2, schema 26), all of it
//! in the server's database and none in a note's file (item 4):
//!
//! - `table_sessions (folder, root, n, path, opened, first, closed)`: the
//!   sessions of a table (item 10), numbered from 1 at that table; `first`
//!   is the table log's id the session began after;
//! - `table_next (folder, root, text)`: the game master's free line about
//!   the next session (S2, `[PROPOSED]`);
//! - `table_news (folder, path, account, at)`: when a note was released to
//!   a player (item 11's *Novidades*), one row per player who gained it.
//!   Read through the veil again every time: a row of a note the player no
//!   longer sees, or that is gone, says nothing;
//! - `campaign_pins (folder, board, pin, account)`: a secret pin of a board
//!   revealed to a chosen player (item 14, R2). The whole table's reveal is
//!   the board's own flag (R1); a chosen player's is here, beside the
//!   notes' access, so the file never changes for it.
//!
//! The rows follow a rename or a move made through the server, and go with
//! a deletion or the bin (a revealed pin or a line of *Novidades* is not
//! carried into the bin: fail closed).

use rusqlite::{OptionalExtension, params};

use super::{Db, R, e};

/// Schema 26.
pub(super) const TABLE_PLAY: &str = r"
CREATE TABLE table_sessions (
  folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  root TEXT NOT NULL,
  n INTEGER NOT NULL,
  path TEXT NOT NULL,
  opened TEXT NOT NULL,
  first INTEGER NOT NULL,
  closed TEXT,
  PRIMARY KEY (folder, root, n)
);
CREATE TABLE table_next (
  folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  root TEXT NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (folder, root)
);
CREATE TABLE table_news (
  folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  at TEXT NOT NULL,
  PRIMARY KEY (folder, path, account)
);
CREATE INDEX table_news_by ON table_news (folder, account, at);
CREATE TABLE campaign_pins (
  folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  board TEXT NOT NULL,
  pin TEXT NOT NULL,
  account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  PRIMARY KEY (folder, board, pin, account)
);
";

/// The most lines of *Novidades* kept per player and folder.
pub const NEWS_KEPT: i64 = 200;

/// A session as kept.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Session {
    pub n: i64,
    pub path: String,
    pub opened: String,
    pub first: i64,
    pub closed: Option<String>,
}

fn session(r: &rusqlite::Row<'_>) -> rusqlite::Result<Session> {
    Ok(Session {
        n: r.get(0)?,
        path: r.get(1)?,
        opened: r.get(2)?,
        first: r.get(3)?,
        closed: r.get(4)?,
    })
}

/// The columns of a path kept here, by table: what a rename moves and a
/// deletion takes.
const PATHS: [(&str, &str); 18] = [
    ("table_sessions", "root"),
    ("table_sessions", "path"),
    ("table_next", "root"),
    ("table_news", "path"),
    ("campaign_pins", "board"),
    ("table_initiative", "root"),
    ("table_initiative", "path"),
    ("table_initiative", "board"),
    ("table_doors", "root"),
    ("table_doors", "board"),
    ("table_pauses", "root"),
    ("table_pauses", "board"),
    ("table_explored", "root"),
    ("table_explored", "board"),
    ("table_ghosts", "root"),
    ("table_ghosts", "board"),
    ("table_shapes", "root"),
    ("table_shapes", "board"),
];

/// `from` was renamed or moved to `to`: what is kept of it and under it
/// follows (`Db::campaign_move`, in its transaction).
pub(super) fn moved(tx: &rusqlite::Connection, folder: &str, from: &str, to: &str) -> R<usize> {
    let under = format!("{from}/");
    let mut n = 0;
    for (table, column) in PATHS {
        n += tx
            .execute(
                &format!(
                    "UPDATE OR REPLACE {table} SET {column} = CASE WHEN {column} = ?2 THEN ?4
                       ELSE ?4 || substr({column}, length(?2) + 1) END
                     WHERE folder = ?1 AND ?2 <> ''
                       AND ({column} = ?2 OR substr({column}, 1, length(?3)) = ?3)"
                ),
                params![folder, from, under, to],
            )
            .map_err(e)?;
    }
    Ok(n)
}

/// `path` was deleted or went into the bin: what is kept of it and under it
/// goes (`Db::campaign_deleted`, `Db::campaign_binned`).
pub(super) fn dropped(tx: &rusqlite::Connection, folder: &str, path: &str) -> R<usize> {
    let under = format!("{path}/");
    let mut n = 0;
    for (table, column) in PATHS {
        n += tx
            .execute(
                &format!(
                    "DELETE FROM {table} WHERE folder = ?1 AND ?2 <> ''
                       AND ({column} = ?2 OR substr({column}, 1, length(?3)) = ?3)"
                ),
                params![folder, path, under],
            )
            .map_err(e)?;
    }
    Ok(n)
}

/// The table at `root` was undone (`Db::campaign_drop`): its sessions and
/// its line go, and what is kept of the files under it.
pub(super) fn undone(tx: &rusqlite::Connection, folder: &str, root: &str) -> R<()> {
    for table in [
        "table_sessions",
        "table_next",
        "table_initiative",
        "table_doors",
        "table_pauses",
        "table_explored",
        "table_ghosts",
        "table_shapes",
    ] {
        tx.execute(
            &format!("DELETE FROM {table} WHERE folder = ?1 AND root = ?2"),
            params![folder, root],
        )
        .map_err(e)?;
    }
    let under = format!("{root}/");
    for (table, column) in [("table_news", "path"), ("campaign_pins", "board")] {
        tx.execute(
            &format!(
                "DELETE FROM {table} WHERE folder = ?1
                   AND (?2 = '' OR {column} = ?2 OR substr({column}, 1, length(?3)) = ?3)"
            ),
            params![folder, root, under],
        )
        .map_err(e)?;
    }
    Ok(())
}

impl Db {
    /// The last session of the table at `root`, open or closed.
    pub fn session_last(&self, folder: &str, root: &str) -> R<Option<Session>> {
        self.reader()
            .query_row(
                "SELECT n, path, opened, first, closed FROM table_sessions
                 WHERE folder = ?1 AND root = ?2 ORDER BY n DESC LIMIT 1",
                params![folder, root],
                session,
            )
            .optional()
            .map_err(e)
    }

    /// Open the next session of the table at `root`, its note at `path`, the
    /// log marked after `first`: the session, or `None` when one is open.
    pub fn session_open(
        &self,
        folder: &str,
        root: &str,
        path: &str,
        first: i64,
    ) -> R<Option<Session>> {
        let mut conn = self.conn();
        let tx = conn.transaction().map_err(e)?;
        let last: Option<(i64, Option<String>)> = tx
            .query_row(
                "SELECT n, closed FROM table_sessions WHERE folder = ?1 AND root = ?2
                 ORDER BY n DESC LIMIT 1",
                params![folder, root],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(e)?;
        if last.as_ref().is_some_and(|(_, closed)| closed.is_none()) {
            return Ok(None);
        }
        let n = last.map_or(1, |(n, _)| n + 1);
        let opened = crate::log::stamp();
        tx.execute(
            "INSERT INTO table_sessions (folder, root, n, path, opened, first, closed)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL)",
            params![folder, root, n, path, opened, first],
        )
        .map_err(e)?;
        tx.commit().map_err(e)?;
        Ok(Some(Session {
            n,
            path: path.to_owned(),
            opened,
            first,
            closed: None,
        }))
    }

    /// Close the open session of the table at `root`: the session closed, or
    /// `None` when none was open.
    pub fn session_close(&self, folder: &str, root: &str) -> R<Option<Session>> {
        let mut conn = self.conn();
        let tx = conn.transaction().map_err(e)?;
        let open: Option<Session> = tx
            .query_row(
                "SELECT n, path, opened, first, closed FROM table_sessions
                 WHERE folder = ?1 AND root = ?2 AND closed IS NULL ORDER BY n DESC LIMIT 1",
                params![folder, root],
                session,
            )
            .optional()
            .map_err(e)?;
        let Some(mut s) = open else {
            return Ok(None);
        };
        let closed = crate::log::stamp();
        tx.execute(
            "UPDATE table_sessions SET closed = ?4 WHERE folder = ?1 AND root = ?2 AND n = ?3",
            params![folder, root, s.n, closed],
        )
        .map_err(e)?;
        tx.commit().map_err(e)?;
        s.closed = Some(closed);
        Ok(Some(s))
    }

    /// The game master's line about the next session at `root`; empty when
    /// none.
    pub fn table_next(&self, folder: &str, root: &str) -> R<String> {
        Ok(self
            .reader()
            .query_row(
                "SELECT text FROM table_next WHERE folder = ?1 AND root = ?2",
                params![folder, root],
                |r| r.get(0),
            )
            .optional()
            .map_err(e)?
            .unwrap_or_default())
    }

    /// Write the line (empty takes it away).
    pub fn table_next_set(&self, folder: &str, root: &str, text: &str) -> R<()> {
        let conn = self.conn();
        if text.is_empty() {
            conn.execute(
                "DELETE FROM table_next WHERE folder = ?1 AND root = ?2",
                params![folder, root],
            )
            .map_err(e)?;
        } else {
            conn.execute(
                "INSERT INTO table_next (folder, root, text) VALUES (?1, ?2, ?3)
                 ON CONFLICT (folder, root) DO UPDATE SET text = excluded.text",
                params![folder, root, text],
            )
            .map_err(e)?;
        }
        Ok(())
    }

    /// `account` gained the notes `paths` now: a line of its *Novidades*
    /// each (a note released again moves to the top). The oldest past
    /// [`NEWS_KEPT`] go.
    pub fn news_add(&self, folder: &str, account: &str, paths: &[String]) -> R<()> {
        let mut conn = self.conn();
        let tx = conn.transaction().map_err(e)?;
        let at = crate::log::stamp();
        for p in paths {
            tx.execute(
                "INSERT INTO table_news (folder, path, account, at) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT (folder, path, account) DO UPDATE SET at = excluded.at",
                params![folder, p, account, at],
            )
            .map_err(e)?;
        }
        tx.execute(
            "DELETE FROM table_news WHERE folder = ?1 AND account = ?2 AND rowid NOT IN (
               SELECT rowid FROM table_news WHERE folder = ?1 AND account = ?2
               ORDER BY at DESC, rowid DESC LIMIT ?3)",
            params![folder, account, NEWS_KEPT],
        )
        .map_err(e)?;
        tx.commit().map_err(e)
    }

    /// The lines of `account`'s *Novidades* (`None`: everyone's, the latest
    /// release of each note), newest first: `(path, at)`.
    pub fn news_of(&self, folder: &str, account: Option<&str>) -> R<Vec<(String, String)>> {
        let conn = self.reader();
        let mut st = conn
            .prepare(
                "SELECT path, MAX(at) AS at FROM table_news
                 WHERE folder = ?1 AND (?2 IS NULL OR account = ?2)
                 GROUP BY path ORDER BY at DESC, path LIMIT ?3",
            )
            .map_err(e)?;
        st.query_map(params![folder, account, NEWS_KEPT], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .map_err(e)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(e)
    }

    /// The pins of the board at `board` revealed to chosen players:
    /// `(pin, account)`, by pin.
    pub fn pins_of(&self, folder: &str, board: &str) -> R<Vec<(String, String)>> {
        let conn = self.reader();
        let mut st = conn
            .prepare(
                "SELECT pin, account FROM campaign_pins WHERE folder = ?1 AND board = ?2
                 ORDER BY pin, account",
            )
            .map_err(e)?;
        st.query_map(params![folder, board], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(e)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(e)
    }

    /// The pin `pin` of the board at `board` revealed to exactly `accounts`
    /// (none: to no chosen player).
    pub fn pin_reveal(&self, folder: &str, board: &str, pin: &str, accounts: &[String]) -> R<()> {
        let mut conn = self.conn();
        let tx = conn.transaction().map_err(e)?;
        tx.execute(
            "DELETE FROM campaign_pins WHERE folder = ?1 AND board = ?2 AND pin = ?3",
            params![folder, board, pin],
        )
        .map_err(e)?;
        for a in accounts {
            tx.execute(
                "INSERT OR IGNORE INTO campaign_pins (folder, board, pin, account)
                 VALUES (?1, ?2, ?3, ?4)",
                params![folder, board, pin, a],
            )
            .map_err(e)?;
        }
        tx.commit().map_err(e)
    }

    /// The boards of `folder` with a pin revealed to `account`.
    pub fn pin_boards_of(&self, folder: &str, account: &str) -> R<Vec<String>> {
        let conn = self.reader();
        let mut st = conn
            .prepare("SELECT DISTINCT board FROM campaign_pins WHERE folder = ?1 AND account = ?2")
            .map_err(e)?;
        st.query_map(params![folder, account], |r| r.get(0))
            .map_err(e)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(e)
    }
}
