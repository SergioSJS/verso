// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Ghosts (ADR 0121 item 15, Q18; Status 11, decided 2026-11-17; schema
//! 32): where a token was last served to a unit of a scene's fog scope, and
//! its public face frozen then — session state kept beside the explored
//! area (`table_explored`), never in the board's file (0012). One row per
//! (board, scene, unit, token): the token's id, its box relative to the
//! scene's corner, its face as JSON (name, picture, size: `verso_core::
//! board_vision::ghost_face`). Nothing else of the token is kept: not its
//! note, its bar or its state, so nothing it does later reaches a player.
//! At most [`GHOSTS_MOST`] per unit (item 15: 300 tokens a scene). "Reset
//! fog" clears them, "Forget explored" leaves them (item 8), and the game
//! master removes one (N-M9). The paths follow a rename or a move and go
//! with a deletion or an undone table (`table_play`).

use rusqlite::params;
use serde_json::Value;
use verso_core::board_vision::Ghost;

use super::{Db, R, e};

/// Schema 32.
pub(super) const TABLE_GHOSTS: &str = r"
CREATE TABLE table_ghosts (
  folder TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  root TEXT NOT NULL,
  board TEXT NOT NULL,
  scene TEXT NOT NULL,
  unit TEXT NOT NULL,
  token TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  w REAL NOT NULL,
  h REAL NOT NULL,
  face TEXT NOT NULL,
  PRIMARY KEY (folder, root, board, scene, unit, token)
) WITHOUT ROWID;
";

/// The most ghosts a unit keeps (item 15: 300 tokens a scene).
pub const GHOSTS_MOST: usize = 300;

/// Where a unit's ghosts are: the board, the scene, the unit.
pub type Unit<'a> = (&'a str, &'a str, &'a str);

impl Db {
    /// The ghosts of a scene's unit. A row whose face does not read is left
    /// out (fails closed: no ghost).
    pub fn ghosts_of(
        &self,
        folder: &str,
        root: &str,
        (board, scene, unit): Unit<'_>,
    ) -> R<Vec<Ghost>> {
        let conn = self.reader();
        let mut st = conn
            .prepare(
                "SELECT token, x, y, w, h, face FROM table_ghosts
                 WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4 AND unit = ?5
                 ORDER BY token",
            )
            .map_err(e)?;
        let rows = st
            .query_map(params![folder, root, board, scene, unit], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    [r.get::<_, f64>(1)?, r.get(2)?, r.get(3)?, r.get(4)?],
                    r.get::<_, String>(5)?,
                ))
            })
            .map_err(e)?;
        let mut out = Vec::new();
        for row in rows {
            let (id, at, face) = row.map_err(e)?;
            if let Ok(Value::Object(face)) = serde_json::from_str::<Value>(&face) {
                out.push(Ghost { id, at, face });
            }
        }
        Ok(out)
    }

    /// A ghost kept for a scene's unit (one per token; the newer takes the
    /// older's place); `false` when the unit keeps as many as it may.
    pub fn ghost_put(
        &self,
        folder: &str,
        root: &str,
        (board, scene, unit): Unit<'_>,
        g: &Ghost,
    ) -> R<bool> {
        let conn = self.conn();
        let n: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM table_ghosts
                 WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4 AND unit = ?5 AND token <> ?6",
                params![folder, root, board, scene, unit, g.id],
                |r| r.get(0),
            )
            .map_err(e)?;
        if usize::try_from(n).unwrap_or(usize::MAX) >= GHOSTS_MOST {
            return Ok(false);
        }
        let face = Value::Object(g.face.clone()).to_string();
        conn.execute(
            "INSERT OR REPLACE INTO table_ghosts (folder, root, board, scene, unit, token, x, y, w, h, face)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![folder, root, board, scene, unit, g.id, g.at[0], g.at[1], g.at[2], g.at[3], face],
        )
        .map_err(e)?;
        Ok(true)
    }

    /// The ghosts of a token removed from a scene: of one unit, or of every
    /// unit (`None`, the game master's remove); how many went.
    pub fn ghost_remove(
        &self,
        folder: &str,
        root: &str,
        (board, scene): (&str, &str),
        unit: Option<&str>,
        token: &str,
    ) -> R<usize> {
        let conn = self.conn();
        match unit {
            Some(u) => conn.execute(
                "DELETE FROM table_ghosts
                 WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4 AND unit = ?5 AND token = ?6",
                params![folder, root, board, scene, u, token],
            ),
            None => conn.execute(
                "DELETE FROM table_ghosts
                 WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4 AND token = ?5",
                params![folder, root, board, scene, token],
            ),
        }
        .map_err(e)
    }

    /// Every ghost of a scene forgotten ("Reset fog"): how many went.
    pub fn ghosts_clear(&self, folder: &str, root: &str, (board, scene): (&str, &str)) -> R<usize> {
        self.conn()
            .execute(
                "DELETE FROM table_ghosts WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4",
                params![folder, root, board, scene],
            )
            .map_err(e)
    }

    /// The units of a scene that keep an explored area or a ghost: what a
    /// change of the fog's scope merges.
    pub fn sight_units(
        &self,
        folder: &str,
        root: &str,
        (board, scene): (&str, &str),
    ) -> R<Vec<String>> {
        let conn = self.reader();
        let mut st = conn
            .prepare(
                "SELECT unit FROM table_explored WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4
                 UNION SELECT unit FROM table_ghosts WHERE folder = ?1 AND root = ?2 AND board = ?3 AND scene = ?4",
            )
            .map_err(e)?;
        let rows = st
            .query_map(params![folder, root, board, scene], |r| {
                r.get::<_, String>(0)
            })
            .map_err(e)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(e)
    }
}
