// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A folder renamed here since both sides last agreed ([`folder_now`]).
//!
//! Sync moves files, one at a time (ADR 0079 item 10), and that is enough
//! for a common folder. The folder of a campaign table is not only its
//! files: the table is kept at the folder's name on the server, and its
//! files arriving one by one at another name were in no table, read by
//! whoever reads the folder. So the device renames that one whole, first.

use std::collections::{BTreeMap, HashMap, HashSet};

use super::{Files, folded_form};

/// The folders above `path`, the nearest last.
fn above(path: &str) -> impl Iterator<Item = &str> {
    path.match_indices('/').map(|(at, _)| &path[..at])
}

/// The folders both sides had (`base`) with no file here now: those that may
/// have been renamed, as names are compared ([`folded_form`]).
#[must_use]
pub fn folders_gone(base: &BTreeMap<String, String>, here: &Files) -> HashSet<String> {
    let there: HashSet<&str> = here.keys().flat_map(|p| above(p)).collect();
    let gone = base.keys().flat_map(|p| above(p));
    let gone: HashSet<&str> = gone.filter(|dir| !there.contains(dir)).collect();
    gone.into_iter().map(folded_form).collect()
}

/// The name the folder `root` has here now: one new folder with most of the
/// files it had (`base`: path to hash) at their names in it, one with its own
/// bytes at least. None: it is here still, or it cannot be told.
#[must_use]
pub fn folder_now(root: &str, base: &BTreeMap<String, String>, here: &Files) -> Option<String> {
    let root = format!("{}/", folded_form(root));
    let mut had: HashMap<String, &str> = HashMap::new();
    for (path, hash) in base {
        if let Some(rest) = folded_form(path).strip_prefix(&root) {
            had.insert(rest.to_owned(), hash);
        }
    }
    if had.is_empty() || here.keys().any(|p| folded_form(p).starts_with(&root)) {
        return None;
    }
    let mut now: BTreeMap<&str, (usize, bool)> = BTreeMap::new();
    for (path, file) in here.iter().filter(|(p, _)| !base.contains_key(*p)) {
        for dir in above(path) {
            if let Some(was) = had.get(&folded_form(&path[dir.len() + 1..])) {
                let n = now.entry(dir).or_default();
                *n = (n.0 + 1, n.1 || *was == file.hash);
            }
        }
    }
    let (to, (n, same)) = now.into_iter().max_by_key(|(_, n)| *n)?;
    let within = format!("{}/", folded_form(to));
    // Another folder had files there already, or the old one is in it.
    let older = base.keys().any(|p| folded_form(p).starts_with(&within));
    (same && n * 2 >= had.len() && !older).then(|| to.to_owned())
}

/// `base` with what was in the folder `root` in the folder `to`.
#[must_use]
pub fn base_at(base: &BTreeMap<String, String>, root: &str, to: &str) -> BTreeMap<String, String> {
    let root = format!("{}/", folded_form(root));
    let at = |path: &String| match folded_form(path).strip_prefix(&root) {
        Some(rest) => format!("{to}/{rest}"),
        None => path.clone(),
    };
    base.iter().map(|(p, h)| (at(p), h.clone())).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sync::FileState;

    fn base(all: &[(&str, &str)]) -> BTreeMap<String, String> {
        let own = |(p, h): &(&str, &str)| ((*p).to_owned(), (*h).to_owned());
        all.iter().map(own).collect()
    }

    fn here(all: &[(&str, &str)]) -> Files {
        let file = |(p, h): (String, String)| (p, FileState { hash: h, size: 1 });
        base(all).into_iter().map(file).collect()
    }

    const HAD: [(&str, &str); 4] = [
        ("Mesa/Segredos/x.md", "1"),
        ("Mesa/a.md", "2"),
        ("Mesa/b.md", "3"),
        ("fora.md", "4"),
    ];

    #[test]
    fn a_folder_renamed_whole_is_told_by_its_files() {
        let had = base(&HAD);
        let now = here(&[
            ("Nova/Segredos/x.md", "1"),
            ("Nova/a.md", "changed"),
            ("Nova/b.md", "3"),
            ("Nova/c.md", "9"),
            ("fora.md", "4"),
        ]);
        assert_eq!(folder_now("Mesa", &had, &now).as_deref(), Some("Nova"));
        let gone = folders_gone(&had, &now);
        assert!(gone.contains("Mesa") && gone.contains("Mesa/Segredos"));
        let moved = base_at(&had, "Mesa", "Nova");
        assert_eq!(moved.get("Nova/Segredos/x.md").unwrap(), "1");
        assert_eq!(moved.get("fora.md").unwrap(), "4");
        assert!(!moved.keys().any(|p| p.starts_with("Mesa")));
        // Deeper than it was.
        let now = here(&[("A/Nova/a.md", "2"), ("A/Nova/b.md", "3")]);
        assert_eq!(folder_now("Mesa", &had, &now).as_deref(), Some("A/Nova"));
    }

    #[test]
    fn what_is_not_a_folder_renamed_whole_is_left_to_its_files() {
        let had = base(&HAD);
        for now in [
            // One of its files is there still.
            here(&[
                ("Nova/a.md", "2"),
                ("Nova/b.md", "3"),
                ("Mesa/Segredos/x.md", "1"),
            ]),
            // Deleted, or most of it.
            here(&[("fora.md", "4")]),
            here(&[("Nova/a.md", "2")]),
            // Another folder with the same names.
            here(&[
                ("Nova/a.md", "7"),
                ("Nova/b.md", "8"),
                ("Nova/Segredos/x.md", "9"),
            ]),
            // At the top, with everything else.
            here(&[("a.md", "2"), ("b.md", "3"), ("Segredos/x.md", "1")]),
        ] {
            assert_eq!(folder_now("Mesa", &had, &now), None, "{now:?}");
        }
        // Put in a folder that had files of its own.
        let mut had = had;
        had.insert("Arquivo/z.md".to_owned(), "5".to_owned());
        let now = here(&[
            ("Arquivo/a.md", "2"),
            ("Arquivo/b.md", "3"),
            ("Arquivo/z.md", "5"),
        ]);
        assert_eq!(folder_now("Mesa", &had, &now), None);
    }
}
