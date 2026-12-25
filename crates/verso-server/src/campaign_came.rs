// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The access a new file is born with, when it may be a file the table had
//! under another name, or is a copy of one (ADR 0113 K.2, as built
//! 2026-12-25).
//!
//! A table keeps a file's access by its path. Some new files are an older
//! one: renamed and edited before a pass, which sync can only tell as a
//! deletion and a new file (ADR 0079 item 10); a conflict's copy; and a
//! file deleted here that an edit made there, or a hand, brings back. Each
//! followed its folder, so a hidden note came out in the open under its new
//! name (found by the rehearsal of the jump from beta.4, 2026-12-25).
//!
//! What a new file may come from is told four ways:
//!
//! - the device names the files (`of`, `verso_core::sync::came_of`); one
//!   the server can find nowhere — not in the folder, not in its bin, not
//!   renamed by its log — hides the new one, for the game master to show;
//! - a conflict's copy says it in its own name, whatever the device's
//!   version, a window's *Keep both* too; found nowhere, hidden as well;
//! - the bin keeps a file deleted at that very path;
//! - a copy made on purpose, by a device or a window (*Duplicate*): the name
//!   a duplicate gets, or the bytes of a file with an access of its own.
//!   *Duplicate* of a hidden note, in a folder the players see, was open to
//!   them ("Cópia herda do original", the maintainer, 2026-11-06).
//!
//! The new file takes the narrowest access of them all, never a wider one
//! than its folder gives. Written before the file is: nobody reads it first
//! under its folder's access.
//!
//! A player who makes the file keeps what the folder gives them of it, and
//! is told nothing: a file kept from them is to this as one that does not
//! exist, so that no answer about their own file says there is another.

use serde_json::Value;
use verso_contract::ContractError;

use crate::access::{Level, NodeSet};
use crate::campaign::{self, Veil, note_like};
use crate::campaign_outside::{lowest, narrower};
use crate::state::Server;

/// What a new file is given of its own before it is written.
#[derive(Debug, PartialEq, Eq)]
pub struct Born {
    /// None: it follows its folder.
    set: Option<NodeSet>,
    secret_name: bool,
}

/// The file a duplicate at `path` is of, by the name it gets: `Barão
/// cópia.md` of Verso and the Finder, `Barão - Copy (2).md` of Windows.
fn duplicate_of(path: &str) -> Option<String> {
    // The Finder may write its accents apart.
    let composed = verso_core::sync::folded_form(path);
    let path = composed.as_str();
    let (dir, name) = path.rsplit_once('/').map_or(("", path), |(d, n)| (d, n));
    let (stem, ext) = match name.rfind('.').filter(|at| *at > 0) {
        Some(at) => name.split_at(at),
        None => (name, ""),
    };
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    let stem = match stem.rsplit_once(' ') {
        Some((before, n)) if digits(n.trim_start_matches('(').trim_end_matches(')')) => before,
        _ => stem,
    };
    let of = [" - cópia", " - copy", " cópia", " copy"]
        .iter()
        .find_map(|w| {
            let at = stem.len().checked_sub(w.len())?;
            let (of, end) = stem.split_at_checked(at)?;
            (end.to_lowercase() == *w).then_some(of)
        })
        .filter(|of| !of.is_empty())?;
    let slash = if dir.is_empty() { "" } else { "/" };
    Some(format!("{dir}{slash}{of}{ext}"))
}

/// A new file about to be written: where, by whom, and what is known of
/// where it comes from.
pub struct New<'a> {
    pub path: &'a str,
    /// The files the device says it may come from.
    pub of: &'a [String],
    /// Its bytes' hash; none for an empty file, which is a copy of nothing,
    /// and where the bytes say nothing (a note a window makes, often from a
    /// template).
    pub hash: Option<&'a str>,
    /// Who sends it, when a player.
    pub player: Option<&'a str>,
}

/// What the new file is given; none, it follows its folder.
pub fn born(server: &Server, folder: &str, new: &New<'_>) -> Option<Born> {
    let to = new.path;
    let veil = campaign::veil_of(server, folder)?;
    if !veil.in_table(to) || veil.own_set(to).is_some() {
        return None;
    }
    // A file is there: the write is refused, or is of that one.
    if server.db.known(folder, to).ok().flatten().is_some() {
        return None;
    }
    let look = Look {
        server,
        folder,
        veil: &veil,
        new,
    };
    let mut from = From::default();
    // Named by the device, or by a conflict copy's own name: it is one of
    // them, whether the server still knows it or not.
    if new.of.len() > verso_core::sync::MOST {
        from.unknown = true;
    } else {
        for path in new.of {
            from.one_of(look.had(path));
        }
    }
    if let Some(of) = verso_core::sync::conflict_of(to) {
        from.one_of(look.had(&of));
    }
    // By a name alone, that may be anyone's: only a file that is known.
    if let Some(of) = duplicate_of(to) {
        from.maybe(look.had(&of));
    }
    from.maybe(look.binned(to));
    // Of the bytes of a file with an access of its own. A file that is
    // hidden only by its folder does not count: a note made from a template
    // kept in a hidden folder is a new note.
    if let Some(hash) = new.hash {
        match server.db.paths_of(folder, hash) {
            Ok(same) => {
                for own in same.iter().filter_map(|p| look.own(p)) {
                    from.sets.push(own);
                }
            }
            Err(e) => crate::log::warn(&format!("the files a new one may be a copy of: {e}")),
        }
    }
    let secret_name = from.secret_name;
    // An attachment no set covers is seen through the notes that show it
    // (K.3): it is hidden, or not, by a set alone.
    let set = if note_like(to) || veil.inherits(to) {
        let would = veil.effective_set(to);
        let mut set = from.narrowest(&would);
        if let Some(who) = new.player {
            set.rows.insert(who.to_owned(), would.of(who));
            set = set.normalized();
        }
        narrower(&set, &would).then_some(set)
    } else {
        from.uncovered(new.player)
    };
    (set.is_some() || secret_name).then_some(Born { set, secret_name })
}

/// What the files a new one may be give it.
#[derive(Default)]
struct From {
    /// One of them could not be found: whatever it had is not known.
    unknown: bool,
    /// One was an attachment that followed the notes that show it.
    followed: bool,
    sets: Vec<NodeSet>,
    secret_name: bool,
}

impl From {
    /// The new file is one of `had`: with none, one nobody knows.
    fn one_of(&mut self, had: Option<Vec<Had>>) {
        self.unknown |= had.as_ref().is_none_or(Vec::is_empty);
        self.maybe(had);
    }

    /// The new file may be one of `had` (none: they could not be read).
    fn maybe(&mut self, had: Option<Vec<Had>>) {
        self.unknown |= had.is_none();
        for h in had.into_iter().flatten() {
            self.secret_name |= h.secret_name;
            match h.access {
                Kept::Outside => {}
                Kept::Followed => self.followed = true,
                Kept::Set(set) => self.sets.push(set),
            }
        }
    }

    /// The narrowest of them all and of `would`, what its folder gives it.
    fn narrowest(&self, would: &NodeSet) -> NodeSet {
        if self.unknown || self.followed {
            return NodeSet::default();
        }
        self.sets.iter().fold(would.clone(), |a, b| lowest(&a, b))
    }

    /// The set an attachment no set covers is given: only one that keeps it
    /// from someone, since with none it is seen where a note shows it. A
    /// player's own picture is hidden from the others by what the player
    /// saw alone: what is unknown is not told from what is kept from them.
    fn uncovered(&self, player: Option<&str>) -> Option<NodeSet> {
        let mut set = match self.sets.split_first() {
            _ if self.unknown && player.is_none() => NodeSet::default(),
            None => return None,
            Some((first, rest)) => rest.iter().fold(first.clone(), |a, b| lowest(&a, b)),
        };
        if set.whole >= Level::See && set.rows.values().all(|l| *l >= Level::See) {
            return None;
        }
        if self.followed {
            set = NodeSet::default();
        }
        if let Some(who) = player {
            set.rows.insert(who.to_owned(), Level::See);
        }
        Some(set.normalized())
    }
}

/// What a table kept of a file.
struct Had {
    access: Kept,
    secret_name: bool,
}

enum Kept {
    /// In no table: moved into one, a file follows its new folder.
    Outside,
    /// An attachment no set covered.
    Followed,
    Set(NodeSet),
}

/// Where the files a new one may be are looked for.
struct Look<'a> {
    server: &'a Server,
    folder: &'a str,
    veil: &'a Veil,
    new: &'a New<'a>,
}

impl Look<'_> {
    /// What the table kept of the file at `path`: as it is now, as the bin
    /// keeps it, and under the names the log says it was renamed to since —
    /// more than one, when a name was more than one file's. Empty: the server
    /// knows no such file, or the player who makes the new one does not.
    /// None: it could not be read.
    fn had(&self, path: &str) -> Option<Vec<Had>> {
        let (server, folder) = (self.server, self.folder);
        let mut at = path.to_owned();
        let mut found = Vec::new();
        let mut look = || -> Result<(), String> {
            // A chain of renames, not followed for ever.
            for _ in 0..16 {
                let kept = crate::sync::kept_name(server, folder, &at)?;
                if server.db.known(folder, &kept)?.is_some() {
                    let secret_name = server.db.name_is_secret(folder, &kept)?;
                    found.push(Had {
                        access: self.now(&kept),
                        secret_name,
                    });
                    break;
                }
                found.extend(self.in_bin(&at)?);
                match server.db.renamed_to(folder, &at)? {
                    Some(next) if next != at => at = next,
                    _ => break,
                }
            }
            Ok(())
        };
        let read = look();
        self.those_told(read.map(|()| found))
    }

    /// What the bin keeps of the file last deleted at `path`.
    fn binned(&self, path: &str) -> Option<Vec<Had>> {
        let read = self.in_bin(path);
        self.those_told(read.map(|had| had.into_iter().collect()))
    }

    fn those_told(&self, read: Result<Vec<Had>, String>) -> Option<Vec<Had>> {
        match read {
            Ok(mut found) => {
                found.retain(|h| self.told(h));
                Some(found)
            }
            Err(e) => {
                crate::log::warn(&format!("the access of a file a new one may be: {e}"));
                None
            }
        }
    }

    fn in_bin(&self, path: &str) -> Result<Option<Had>, String> {
        let (db, folder) = (&self.server.db, self.folder);
        let Some(bin) = db.trash_of(folder, path)? else {
            return Ok(None);
        };
        let access = match db.access_of(folder, &bin)? {
            Some(set) => Kept::Set(set),
            // Nothing kept: it was in no table, or was an attachment no set
            // covered (`campaign_cmds::after_write`).
            None if note_like(path) || !self.veil.in_table(path) => Kept::Outside,
            None => Kept::Followed,
        };
        Ok(Some(Had {
            access,
            secret_name: db.name_is_secret(folder, &bin)?,
        }))
    }

    /// The access of the file at `path` now.
    fn now(&self, path: &str) -> Kept {
        let Some(table) = self.veil.table(path) else {
            return Kept::Outside;
        };
        if !table.open && !self.same_table(path) {
            return Kept::Set(NodeSet::default());
        }
        if note_like(path) || self.veil.own_set(path).is_some() || self.veil.inherits(path) {
            Kept::Set(self.veil.effective_set(path))
        } else {
            Kept::Followed
        }
    }

    /// The set the file at `path` has of its own, for a file of its bytes.
    fn own(&self, path: &str) -> Option<NodeSet> {
        let set = self.veil.own_set(path)?;
        let had = Had {
            access: Kept::Set(set.clone()),
            secret_name: false,
        };
        (self.told(&had) && (self.new.player.is_none() || self.same_table(path))).then_some(set)
    }

    fn same_table(&self, path: &str) -> bool {
        let root = |p: &str| self.veil.table(p).map(|t| t.root.as_str());
        root(path) == root(self.new.path)
    }

    /// Whether who makes the new file may be told, by what it is given, of
    /// a file that was `had` so: a player, only of one they see.
    fn told(&self, had: &Had) -> bool {
        let Some(who) = self.new.player else {
            return true;
        };
        match &had.access {
            Kept::Outside => true,
            Kept::Followed => false,
            Kept::Set(set) => set.of(who) >= Level::See,
        }
    }
}

/// The file at `path`, about to be written as new, is given what it had.
pub fn give(server: &Server, folder: &str, path: &str, born: &Born) -> Result<(), String> {
    if let Some(set) = &born.set {
        server.db.access_put(folder, path, set.clone())?;
    }
    if born.secret_name {
        server.db.campaign_secret_name(folder, path, true)?;
    }
    campaign::forget(server, folder);
    Ok(())
}

/// The write [`give`] ran for did not happen: nothing of it stays.
pub fn take_back(server: &Server, folder: &str, path: &str) {
    if let Err(e) = server.db.access_dropped(folder, path) {
        crate::log::warn(&format!("dropping the access of a file not written: {e}"));
    }
    campaign::forget(server, folder);
}

/// The file deleted at `original` came back from the bin at `to`. An
/// attachment (or a folder) the bin kept no access of was one no set covered,
/// seen only where a note shows it: when a set covers where it comes back,
/// it is hidden, as one moved there is (K.2).
pub fn restored(server: &Server, folder: &str, original: &str, to: &str) {
    let Some(veil) = campaign::veil_of(server, folder) else {
        return;
    };
    if note_like(to) || !veil.in_table(original) || !veil.inherits(to) {
        return;
    }
    match server.db.access_put(folder, to, NodeSet::default()) {
        Ok(()) => campaign::forget(server, folder),
        Err(e) => crate::log::warn(&format!("the access of a restored file: {e}")),
    }
}

/// A window's new file — a note (`create_note`: *Keep both*, *Save again*),
/// or any other (`create_file`: *Duplicate*, a file dropped in) — given its
/// access in the session that writes it.
pub fn created(
    server: &Server,
    (service, client): (&verso_service::Service, &str),
    folder: &str,
    (cmd, player): (&str, Option<&str>),
    args: Value,
) -> Result<Value, ContractError> {
    use base64::Engine as _;
    let note = cmd == "create_note";
    let named = args[if note { "name" } else { "path" }]
        .as_str()
        .unwrap_or_default()
        .to_owned();
    let hash = args["base64"]
        .as_str()
        .filter(|_| !note)
        .and_then(|b| base64::engine::general_purpose::STANDARD.decode(b).ok())
        .filter(|b| !b.is_empty())
        .map(|b| crate::sync::sha256(&b));
    service.with(client, |ws| {
        // The path as it is written: one that names no file of the folder is
        // refused by the command itself.
        let path = if note {
            ws.note_key(&named)
        } else {
            ws.write_key(&named)
        };
        let born = path.ok().and_then(|path| {
            let new = New {
                path: &path,
                of: &[],
                hash: hash.as_deref(),
                player,
            };
            let born = born(server, folder, &new)?;
            Some((path, born))
        });
        if let Some((path, b)) = &born {
            give(server, folder, path, b)
                .map_err(|e| verso_service::OpError::Contract(verso_service::failed(e)))?;
        }
        verso_service::ops::dispatch(ws, cmd, args)
            .unwrap_or_else(|| {
                Err(verso_service::OpError::Contract(verso_service::failed(
                    "no such command",
                )))
            })
            .inspect_err(|_| {
                if let Some((path, _)) = &born {
                    take_back(server, folder, path);
                }
            })
    })
}

#[cfg(test)]
mod tests {
    use super::duplicate_of;

    #[test]
    fn a_duplicate_is_told_by_the_name_it_gets() {
        for (name, of) in [
            ("Praça/Barão cópia.md", Some("Praça/Barão.md")),
            ("Barão copy 2.md", Some("Barão.md")),
            ("Barão - Cópia.canvas", Some("Barão.canvas")),
            ("Barão - Copy (3).md", Some("Barão.md")),
            ("Barão.md", None),
            ("cópia.md", None),
            (" cópia.md", None),
            ("Fotocópia.md", None),
            ("Capítulo 2.md", None),
            ("Praça/Barão co\u{301}pia 2.md", Some("Praça/Barão.md")),
        ] {
            assert_eq!(duplicate_of(name).as_deref(), of, "{name}");
        }
    }
}
