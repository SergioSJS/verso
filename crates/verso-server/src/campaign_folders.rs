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
//! So a file its folder hid, arriving under the same name in another folder,
//! brings its folder's access along, unless that one is somebody's already:
//! it has an access of its own, or a file in it that is not hidden. One note
//! taken out of a hidden folder into a new one looks the same, and hides that
//! new folder too, for the game master to show. The old folder keeps its
//! access, for what is put there again.
//!
//! What the new folder is given never opens it to anyone it was closed to:
//! for each player, the lower of what the two give. And only who may give an
//! access brings one along: not a player's device.

use std::collections::HashSet;

use crate::campaign;
use crate::campaign_came::{hides, one_name};
use crate::campaign_outside::{lowest, narrower};
use crate::state::Server;

/// The folders that may be one renamed, when the file at `from` is now at
/// `to`: the two it is in, and those above while they have one name. The
/// outermost first.
fn renamed<'a>(from: &'a str, to: &'a str) -> Vec<(&'a str, &'a str)> {
    let mut out = Vec::new();
    if !one_name(from, to) {
        return out;
    }
    let above = |p: &'a str| p.rsplit_once('/').map(|(dir, _)| dir);
    let (mut old, mut new) = (above(from), above(to));
    while let (Some(a), Some(b)) = (old, new) {
        // Nor is a folder the one above it, renamed: a note taken up out of a
        // hidden folder would hide the whole table.
        if a == b || campaign::covers(b, a) {
            break;
        }
        out.push((a, b));
        if !one_name(a, b) {
            break;
        }
        (old, new) = (above(a), above(b));
    }
    out.reverse();
    out
}

/// Files went from one path to the other, each: the folders they came to are
/// given what the ones they left kept from someone.
pub fn follow<'a>(
    server: &Server,
    folder: &str,
    moves: impl IntoIterator<Item = (&'a str, &'a str)>,
) {
    let mut done: HashSet<(&str, &str)> = HashSet::new();
    for (from, to) in moves {
        for (old, new) in renamed(from, to) {
            if !done.insert((old, new)) {
                continue;
            }
            let Some(veil) = campaign::veil_of(server, folder) else {
                return;
            };
            if !veil.in_table(old) || !veil.in_table(new) || veil.own_set(new).is_some() {
                continue;
            }
            let (had, would) = (veil.effective_set(old), veil.effective_set(new));
            if !hides(&had) || !narrower(&had, &would) {
                continue;
            }
            let set = lowest(&had, &would);
            let given = || -> Result<bool, String> {
                let hidden = |p: &str| veil.own_set(p).is_some_and(|s| hides(&s));
                let within = server.db.manifest_paths(folder)?;
                let mut within = within
                    .iter()
                    .filter(|p| campaign::covers(new, p) && p.as_str() != to);
                if !within.all(|p| hidden(p)) {
                    return Ok(false);
                }
                let secret = server.db.name_is_secret(folder, old)?;
                server.db.access_put(folder, new, set)?;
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
    fn a_folder_renamed_is_told_by_what_its_files_have_in_common() {
        assert_eq!(renamed("A/x.md", "B/x.md"), [("A", "B")]);
        assert_eq!(
            renamed("A/V/x.md", "B/V/x.md"),
            [("A", "B"), ("A/V", "B/V")]
        );
        assert_eq!(renamed("S/V/x.md", "V/x.md"), [("S/V", "V")]);
        assert_eq!(renamed("S/A/x.md", "S/B/x.md"), [("S/A", "S/B")]);
        for (from, to) in [
            ("A/x.md", "B/y.md"),
            ("A/x.md", "x.md"),
            ("S/A/x.md", "S/x.md"),
            ("x.md", "A/x.md"),
            ("A/x.md", "A/x.md"),
        ] {
            assert!(renamed(from, to).is_empty(), "{from} {to}");
        }
    }
}
