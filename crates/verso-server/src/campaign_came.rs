// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The access a new file is born with, when it may be a file the table had
//! under another name, or is a copy of one (ADR 0113 K.2, as built
//! 2026-12-25).
//!
//! A table keeps a file's access by its path. Three new files a device
//! sends are an older one: renamed and edited before a pass, which sync can
//! only tell as a deletion and a new file (ADR 0079 item 10); a conflict's
//! copy; and a file deleted here that an edit made there brings back. Each
//! followed its folder, so a hidden note came out in the open under its new
//! name (found by the rehearsal of the jump from beta.4, 2026-12-25).
//!
//! The device names the files the new one may come from (`of`,
//! `verso_core::sync::came_of`), and a conflict's copy says it in its own
//! name, whatever the device's version. The new file takes the narrowest
//! access of them all, never a wider one than its folder gives; a name the
//! server can find nowhere — not in the folder, not in its bin, not renamed
//! by its log — hides it, for the game master to show. Written before the
//! file is: nobody reads it first under its folder's access.
//!
//! A copy made on purpose is told the same way, whoever makes it, a device
//! or a window (*Duplicate*): by the name a duplicate gets, or by the bytes
//! of a file with an access of its own. *Duplicate* of a hidden note, in a
//! folder the players see, was open to them ("Cópia herda do original", the
//! maintainer, 2026-11-06).

use serde_json::Value;
use verso_contract::ContractError;

use crate::access::NodeSet;
use crate::campaign::{self, Veil};
use crate::campaign_outside::{lowest, narrower};
use crate::state::Server;

/// The most files a new one is compared with: past it, hidden.
const MOST: usize = 200;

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
    /// Its bytes' hash; none for an empty file, which is a copy of nothing.
    pub hash: Option<&'a str>,
    /// Who sends it, when a player — who keeps what the folder gives them of
    /// their own file.
    pub player: Option<&'a str>,
}

/// What the new file is given; none, it follows its folder.
pub fn born(server: &Server, folder: &str, new: &New<'_>) -> Option<Born> {
    let (to, of) = (new.path, new.of);
    let veil = campaign::veil_of(server, folder)?;
    if !veil.in_table(to) || veil.own_set(to).is_some() {
        return None;
    }
    let would = veil.effective_set(to);
    // A file is there: the write is refused, or is of that one.
    if server.db.known(folder, to).ok().flatten().is_some() {
        return None;
    }
    let had = |path: &str| {
        had(server, folder, &veil, (path, to)).unwrap_or_else(|e| {
            crate::log::warn(&format!("the access of a file a new one may be: {e}"));
            None
        })
    };
    let mut set = would.clone();
    let mut secret_name = false;
    // A copy whose name alone says it: only a file that is known counts.
    for copy in [verso_core::sync::conflict_of(to), duplicate_of(to)] {
        if let Some(h) = copy.as_deref().and_then(had) {
            set = h.set.map_or(set.clone(), |s| lowest(&set, &s));
            secret_name |= h.secret_name;
        }
    }
    // One of the bytes of a file with an access of its own. A file that is
    // hidden only by its folder does not count: a note made from a template
    // kept in a hidden folder is a new note.
    if let Some(hash) = new.hash.filter(|_| set != NodeSet::default()) {
        match server.db.paths_of(folder, hash) {
            Ok(same) => {
                for own in same.iter().filter_map(|p| veil.own_set(p)) {
                    set = lowest(&set, &own);
                }
            }
            Err(e) => crate::log::warn(&format!("the files a new one may be a copy of: {e}")),
        }
    }
    if of.len() > MOST {
        set = NodeSet::default();
    }
    for path in of.iter().take(MOST) {
        match had(path) {
            Some(h) => {
                set = h.set.map_or(set.clone(), |s| lowest(&set, &s));
                secret_name |= h.secret_name;
            }
            None => set = NodeSet::default(),
        }
    }
    if let Some(who) = new.player {
        set.rows.insert(who.to_owned(), would.of(who));
        set = set.normalized();
    }
    let set = narrower(&set, &would).then_some(set);
    (set.is_some() || secret_name).then_some(Born { set, secret_name })
}

/// What a table kept of a file.
#[derive(Default)]
struct Had {
    /// None: it was in no table — moved into one, a file follows its new
    /// folder.
    set: Option<NodeSet>,
    secret_name: bool,
}

/// What the table kept of the file at `path`: as it is now, as the bin
/// keeps it, and under the names the log says it was renamed to since — the
/// narrowest, when a name was more than one file's. None: the server knows
/// no such file.
fn had(
    server: &Server,
    folder: &str,
    veil: &Veil,
    (path, to): (&str, &str),
) -> Result<Option<Had>, String> {
    let table = veil.table(to).map(|t| t.root.as_str());
    let mut at = path.to_owned();
    let mut found: Option<Had> = None;
    let mut add = |set: Option<NodeSet>, secret: bool| {
        let h = found.get_or_insert_default();
        h.set = match (h.set.take(), set) {
            (Some(a), Some(b)) => Some(lowest(&a, &b)),
            (a, b) => a.or(b),
        };
        h.secret_name |= secret;
    };
    // A chain of renames, not followed for ever.
    for _ in 0..16 {
        let kept = crate::sync::kept_name(server, folder, &at)?;
        if server.db.known(folder, &kept)?.is_some() {
            let set = veil.table(&kept).map(|t| {
                if !t.open && table != Some(t.root.as_str()) {
                    NodeSet::default()
                } else {
                    veil.effective_set(&kept)
                }
            });
            add(set, server.db.name_is_secret(folder, &kept)?);
            break;
        }
        if let Some(bin) = server.db.trash_of(folder, &at)? {
            let set = server.db.access_of(folder, &bin)?;
            add(set, server.db.name_is_secret(folder, &bin)?);
        }
        match server.db.renamed_to(folder, &at)? {
            Some(next) if next != at => at = next,
            _ => break,
        }
    }
    Ok(found)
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

/// The write [`give`] ran for did not happen.
pub fn take_back(server: &Server, folder: &str, path: &str, born: &Born) {
    let set = born.set.is_some();
    let done = set
        .then(|| server.db.access_follow(folder, path))
        .transpose()
        .and_then(|_| {
            (born.secret_name)
                .then(|| server.db.campaign_secret_name(folder, path, false))
                .transpose()
        });
    if let Err(e) = done {
        crate::log::warn(&format!("dropping the access of a file not written: {e}"));
    }
    campaign::forget(server, folder);
}

/// A window's new file (`create_file`: *Duplicate*, a file dropped in),
/// given its access in the session that writes it.
pub fn created(
    server: &Server,
    (service, client): (&verso_service::Service, &str),
    folder: &str,
    player: Option<&str>,
    args: Value,
) -> Result<Value, ContractError> {
    use base64::Engine as _;
    let path = args["path"].as_str().unwrap_or_default().to_owned();
    let hash = args["base64"]
        .as_str()
        .and_then(|b| base64::engine::general_purpose::STANDARD.decode(b).ok())
        .filter(|b| !b.is_empty())
        .map(|b| crate::sync::sha256(&b));
    service.with(client, |ws| {
        let new = New {
            path: &path,
            of: &[],
            hash: hash.as_deref(),
            player,
        };
        let born = born(server, folder, &new);
        if let Some(b) = &born {
            give(server, folder, &path, b)
                .map_err(|e| verso_service::OpError::Contract(verso_service::failed(e)))?;
        }
        verso_service::ops::dispatch(ws, "create_file", args)
            .unwrap_or_else(|| {
                Err(verso_service::OpError::Contract(verso_service::failed(
                    "no such command",
                )))
            })
            .inspect_err(|_| {
                if let Some(b) = &born {
                    take_back(server, folder, &path, b);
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
        ] {
            assert_eq!(duplicate_of(name).as_deref(), of, "{name}");
        }
    }
}
