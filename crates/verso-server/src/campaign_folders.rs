// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A hidden folder renamed outside a window (ADR 0113 K.2).
//!
//! On a device, and by hand on the server's disk, a folder renamed arrives as
//! its files, one by one: each keeps its access, and the new folder had none
//! of the old one's. A note put in it later, in a window at the table too,
//! followed the folder above, in the open.
//!
//! So a file its folder hid, or that nobody knows, arriving in another
//! folder, brings its folder's access along, unless that one is somebody's
//! already: someone chose its access, or it had files a while ago and one in
//! it follows it, which would be kept from someone by it. In a folder as new
//! as that, an open file moved there on the same pass, whichever comes first,
//! is given what it had, and stays as open. Of several it may have been, the lowest of what
//! they give, whichever arrives first. One note taken out of a hidden folder
//! into a new one looks the same, and hides that new folder too, and the new
//! ones above it, for the game master to show. The old folder keeps its access, for what is put there
//! again ([`crate::db::Db::folders_left`], when a window renamed it).
//!
//! What the new folder is given never opens it to anyone it was closed to:
//! for each player, the lower of what the two give. And only who may give an
//! access brings one along: not a player's device.

use std::collections::HashSet;

use crate::access::NodeSet;
use crate::campaign::{self, Veil};
use crate::campaign_came::hides;
use crate::campaign_outside::{REMEMBERED, lowest, narrower};
use crate::state::Server;

fn above(path: &str) -> Option<&str> {
    path.rsplit_once('/').map(|(dir, _)| dir)
}

/// One folder that may be another, renamed: the old one (none: nobody knows
/// it), the new one, and whether only if that one is new.
type Pair<'a> = (Option<&'a str>, &'a str, bool);

/// The folders that may be one renamed, when the file at `from` is now at
/// `to`, each with the one it may have been: those at one height above the
/// file, and above the outermost of the old ones, that one. And any of them
/// that is new may be the one the file was in, with the file put deeper, or
/// have been hidden like it (a hidden folder with a folder in it, renamed, and
/// the one file of the two taken for another). The outermost first. Of a file
/// nobody knows (none), every folder above it.
fn renamed<'a>(from: Option<&'a str>, to: &'a str) -> Vec<Pair<'a>> {
    let mut out: Vec<Pair<'a>> = Vec::new();
    let (mut old, mut new) = (from.and_then(above), above(to));
    if from.is_some() && old.is_none() {
        return out;
    }
    let its = old;
    while let Some(b) = new {
        // Nor is a folder the one above it, renamed: a note taken up out of a
        // hidden folder would hide the whole table.
        if old.is_some_and(|a| a == b || campaign::covers(b, a)) {
            break;
        }
        if old != its {
            out.push((its, b, true));
        }
        out.push((old, b, false));
        old = old.map(|a| above(a).unwrap_or(a));
        new = above(b);
    }
    out.reverse();
    out
}

/// Whether the file at `path`, inside `dir`, has an access of its own, or
/// of a folder between the two: what `dir` is given is nothing to it.
fn apart(veil: &Veil, path: &str, dir: &str) -> bool {
    let dir = campaign::key(dir);
    let mut at = Some(path);
    while let Some(p) = at.filter(|p| campaign::key(p) != dir) {
        if veil.own_set(p).is_some() {
            return true;
        }
        at = above(p);
    }
    false
}

/// A folder with no file in it at this time is a new one: made, or renamed,
/// on the pass, or in the step, that is under way.
pub(crate) fn just_now() -> i64 {
    crate::db::now() - i64::try_from(REMEMBERED.as_secs()).unwrap_or(0)
}

/// Files went from one path to the other, each: the folders they came to are
/// given what the ones they left kept from someone. None: from a path nobody
/// knows, which may have been kept from everyone.
pub fn follow<'a>(
    server: &Server,
    folder: &str,
    moves: impl IntoIterator<Item = (Option<&'a str>, &'a str)>,
) {
    follow_but(server, folder, moves, &HashSet::new());
}

/// [`follow`], in a step that found the files at `went` gone, which the
/// folder's list has still: nothing is given to a name nobody has, or the next
/// one of that name would find it as its own, and as open.
pub fn follow_but<'a>(
    server: &Server,
    folder: &str,
    moves: impl IntoIterator<Item = (Option<&'a str>, &'a str)>,
    went: &HashSet<&str>,
) {
    let mut done: HashSet<Pair<'_>> = HashSet::new();
    for (from, to) in moves {
        for (old, new, if_new) in renamed(from, to) {
            if !done.insert((old, new, if_new)) {
                continue;
            }
            let Some(veil) = campaign::veil_of(server, folder) else {
                return;
            };
            let root = |p: &str| {
                veil.table(p)
                    .is_some_and(|t| campaign::key(&t.root) == campaign::key(p))
            };
            // Taken out of its table by a window, a folder has what waits
            // with it, where nobody reads it.
            let had = match old {
                Some(old) if veil.in_table(old) => Some(veil.seen_from(old, new)),
                Some(old) => veil.set_aside(old),
                None => Some(NodeSet::default()),
            };
            let Some(had) = had else {
                continue;
            };
            if !veil.in_table(new)
                || root(new)
                || veil.own_set(new).is_some()
                    && !server.db.access_given(folder, new).unwrap_or(false)
            {
                continue;
            }
            let would = veil.effective_set(new);
            if !hides(&had) || !narrower(&had, &would) {
                continue;
            }
            let set = lowest(&had, &would);
            let given = || -> Result<bool, String> {
                let within = server.db.manifest_paths(folder)?;
                let within = (within.iter())
                    .filter(|p| campaign::covers(new, p) && p.as_str() != to)
                    .filter(|p| !went.contains(p.as_str()))
                    .filter(|p| !apart(&veil, p, new));
                let open: Vec<&String> = within.collect();
                let kept = if_new || !open.is_empty();
                if kept && server.db.had_files(folder, new, just_now())? {
                    return Ok(false);
                }
                // Moved there on the same pass, each keeps what it had. An
                // attachment no set covered is seen where a note shows it,
                // and hidden once a set covers it, as one moved there (K.2).
                for p in open {
                    if campaign::note_like(p) || veil.inherits(p) {
                        server.db.access_put(folder, p, veil.effective_set(p))?;
                    }
                }
                let secret = old.map_or(Ok(false), |old| server.db.name_is_secret(folder, old))?;
                server.db.access_give(folder, new, set)?;
                if secret {
                    server.db.campaign_secret_name(folder, new, true)?;
                }
                Ok(true)
            };
            match given() {
                Ok(true) => campaign::forget(server, folder),
                Ok(false) => {}
                Err(e) => crate::log::warn(&format!("the access of a renamed folder: {e}")),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::renamed;

    #[test]
    fn a_folder_renamed_is_told_by_how_far_it_is_above_the_file() {
        let all = |from: &'static str, to: &'static str, new: bool| -> Vec<(&str, &str)> {
            let all = renamed(Some(from), to).into_iter();
            let all = all.filter(|p| p.2 == new);
            all.map(|(a, b, _)| (a.unwrap(), b)).collect()
        };
        let of = |from, to| all(from, to, false);
        assert_eq!(of("A/x.md", "B/y.md"), [("A", "B")]);
        assert_eq!(of("A/V/x.md", "B/W/x.md"), [("A", "B"), ("A/V", "B/W")]);
        assert_eq!(of("S/V/x.md", "V/x.md"), [("S/V", "V")]);
        assert_eq!(of("S/A/x.md", "S/B/x.md"), [("S/A", "S/B")]);
        // Put deeper: each new folder above it may be the old one.
        assert_eq!(of("A/x.md", "B/C/x.md"), [("A", "B"), ("A", "B/C")]);
        // The one it was in, too, where they are new.
        assert_eq!(all("T/A/x.md", "T/B/C/x.md", true), [("T/A", "T/B")]);
        assert_eq!(all("A/V/x.md", "B/W/x.md", true), [("A/V", "B")]);
        assert!(all("A/x.md", "B/x.md", true).is_empty());
        for (from, to) in [
            ("A/x.md", "x.md"),
            ("S/A/x.md", "S/x.md"),
            ("x.md", "A/x.md"),
            ("A/x.md", "A/y.md"),
        ] {
            assert!(renamed(Some(from), to).is_empty(), "{from} {to}");
        }
        let nobodys = [(None, "B", false), (None, "B/C", false)];
        assert_eq!(renamed(None, "B/C/x.md"), nobodys);
        assert!(renamed(None, "x.md").is_empty());
    }
}
