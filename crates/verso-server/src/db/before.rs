// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The database as it was before a release changed its schema (ADR 0073
//! item 2, point (c) of 2026-11-05): a release before cannot open it
//! afterwards, and nothing rebuilds it. Kept beside it, named by the schema
//! it has, `server.sqlite.schema-23`: to go back, the server is stopped, the
//! copy takes the database's place, and the `-wal` and `-shm` beside it, of
//! the database it replaces, are deleted.

use std::path::{Path, PathBuf};

use rusqlite::Connection;

use super::R;

/// Where the copy of schema `version` is.
pub(super) fn path(dir: &Path, version: i64) -> PathBuf {
    dir.join(format!("server.sqlite.schema-{version}"))
}

/// The copy made, whole or not at all, and said in the log. One that cannot
/// be made (no space) is said and does not keep the server down: the change
/// of schema itself is one transaction, and loses nothing.
pub(super) fn keep(conn: &Connection, dir: &Path, version: i64, next: i64) {
    let copy = path(dir, version);
    match written(conn, dir, &copy) {
        Ok(()) => crate::log::info(&format!(
            "the database goes from schema {version} to {next}, which a Verso before this one cannot open; a copy of it as it was is {}",
            copy.display()
        )),
        Err(e) => crate::log::warn(&format!(
            "the database goes from schema {version} to {next}, and no copy of it as it was could be made: {e}; going back to a Verso before this one needs your own backup"
        )),
    }
}

/// The copy made where the disk has room for it and for as much again: the
/// change of schema that follows writes too.
fn written(conn: &Connection, dir: &Path, copy: &Path) -> R<()> {
    let count = |name: &str| conn.pragma_query_value(None, name, |r| r.get::<_, i64>(0));
    let size = count("page_count").map_err(super::e)? * count("page_size").map_err(super::e)?;
    let size = u64::try_from(size).unwrap_or(0);
    let free = verso_fs::server::free_bytes(dir).map_err(|e| e.to_string())?;
    if free < size.saturating_mul(2) {
        return Err(format!(
            "it takes {size} bytes and the disk has {free} free"
        ));
    }
    let part = dir.join("server.sqlite.schema.part");
    let made = whole(conn, &part, copy);
    if made.is_err() {
        // A part left there would keep from the change of schema the room it
        // needs, at this start and at each one after.
        verso_fs::server::take_away(&part);
        verso_fs::server::take_away(&dir.join("server.sqlite.schema.part-journal"));
    }
    made
}

fn whole(conn: &Connection, part: &Path, copy: &Path) -> R<()> {
    verso_fs::server::empty_private(part).map_err(|e| e.to_string())?;
    let name = part.to_str().ok_or("the directory's name is not text")?;
    conn.execute("VACUUM INTO ?1", [name]).map_err(super::e)?;
    verso_fs::server::put_in_place(part, copy).map_err(|e| e.to_string())
}
