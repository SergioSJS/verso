// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A token on its way to another board (schema 34; ADR 0121 item 21, the
//! teleport between boards, `board_far`): one row per token, written
//! **before** the far board is given the token, holding the token's card as
//! it lands there. What a crash between the two writes leaves (the token
//! on both boards, or, the far board's room unwritten, on neither file) is
//! found again from it and set right (`board_far::sweep`): a duplicate
//! goes from the board it left, a token on no board is given to the far
//! board again. Session state, never in a board's file (0012).

use rusqlite::params;

use super::{Db, R, e};

/// Schema 34.
pub(super) const BOARD_FAR: &str = r"
CREATE TABLE board_far_moves (
  folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  token TEXT NOT NULL,
  from_board TEXT NOT NULL,
  to_board TEXT NOT NULL,
  node TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (folder, token)
) WITHOUT ROWID;
";

/// One token on its way.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FarMove {
    pub token: String,
    pub from: String,
    pub to: String,
    /// The token's card as it lands on the far board (JSON).
    pub node: String,
    /// When it set off, in seconds.
    pub at: i64,
}

/// The most rows a folder keeps (a bound against a runaway: each is a
/// teleport a crash interrupted, or one not yet seen through).
pub const FAR_MOST: i64 = 1_000;

impl Db {
    /// A token of `folder` sets off (a later move of it replaces its row);
    /// `false` when the folder holds [`FAR_MOST`] rows already.
    pub fn far_move_put(&self, folder: &str, m: &FarMove) -> R<bool> {
        let conn = self.conn();
        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM board_far_moves WHERE folder = ?1 AND token <> ?2",
                params![folder, m.token],
                |r| r.get(0),
            )
            .map_err(e)?;
        if count >= FAR_MOST {
            return Ok(false);
        }
        conn.execute(
            "INSERT OR REPLACE INTO board_far_moves (folder, token, from_board, to_board, node, at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![folder, m.token, m.from, m.to, m.node, m.at],
        )
        .map_err(e)?;
        Ok(true)
    }

    /// The tokens of `folder` that set off at `before` or earlier.
    pub fn far_moves_due(&self, folder: &str, before: i64) -> R<Vec<FarMove>> {
        let conn = self.conn();
        let mut st = conn
            .prepare(
                "SELECT token, from_board, to_board, node, at FROM board_far_moves
                 WHERE folder = ?1 AND at <= ?2 ORDER BY at, token",
            )
            .map_err(e)?;
        st.query_map(params![folder, before], |r| {
            Ok(FarMove {
                token: r.get(0)?,
                from: r.get(1)?,
                to: r.get(2)?,
                node: r.get(3)?,
                at: r.get(4)?,
            })
        })
        .map_err(e)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(e)
    }

    /// A token's row seen through (only the row of that setting off: a
    /// later one stays).
    pub fn far_move_done(&self, folder: &str, token: &str, at: i64) -> R<()> {
        self.conn()
            .execute(
                "DELETE FROM board_far_moves WHERE folder = ?1 AND token = ?2 AND at = ?3",
                params![folder, token, at],
            )
            .map_err(e)?;
        Ok(())
    }
}
