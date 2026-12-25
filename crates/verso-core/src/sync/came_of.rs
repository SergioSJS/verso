// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Which file a new file may come from (ADR 0113 K.2, as built 2026-12-25).
//!
//! A plan pairs a rename by its bytes alone (ADR 0079 item 10): a file
//! renamed *and* edited before a pass is a deletion and a new file. At a
//! table that opened a hidden note to the players: the access a file has is
//! kept by its path on the server, went to the bin with the old name, and
//! the new one followed its folder. The device cannot know which of the
//! files gone the new one was — so it names them all, and the server gives
//! the new file the narrowest access any of them has. A file deleted there
//! that an edit made here brings back names itself. A conflict's copy needs
//! nothing said: its name says whose it is ([`conflict_of`]), to a server
//! that hears it from a device of any version.
//!
//! Told to a server only: a cloud keeps no access.

use std::collections::{BTreeMap, BTreeSet};

use super::{Action, folded, folded_form};

/// New files, each with the files it may come from.
pub type Sources = BTreeMap<String, Vec<String>>;

/// For each file `actions` sends as new, the files it may come from, `base`
/// being what the plan was made from. The deletions named so are put last:
/// the server still has the file when the new one arrives, and a new file
/// that did not cross can hold them back.
#[must_use]
pub fn came_of(actions: &mut Vec<Action>, base: &BTreeMap<String, String>) -> Sources {
    let gone: Vec<String> = actions
        .iter()
        .filter_map(|a| match a {
            Action::DeleteRemote { path, .. } => Some(path.clone()),
            _ => None,
        })
        .collect();
    let forms: BTreeSet<String> = base.keys().map(|p| folded_form(p)).collect();
    let mut out = Sources::new();
    for a in actions.iter() {
        let Action::Upload { path, base: None } = a else {
            continue;
        };
        let of = if forms.contains(&folded_form(path)) {
            vec![path.clone()]
        } else {
            likely(path, &gone)
        };
        if !of.is_empty() {
            out.insert(path.clone(), of);
        }
    }
    let named: BTreeSet<&String> = out.values().flatten().collect();
    let last = |a: &Action| matches!(a, Action::DeleteRemote { path, .. } if named.contains(path));
    let (after, mut first): (Vec<Action>, Vec<Action>) = actions.drain(..).partition(last);
    first.extend(after);
    *actions = first;
    out
}

/// The files of `gone` the new file at `path` may be: those of its own
/// name (a file moved), else every one of its kind — a rename seldom
/// changes what a file is, and a map is no note.
fn likely(path: &str, gone: &[String]) -> Vec<String> {
    let name = |p: &str| folded(p.rsplit('/').next().unwrap_or(p));
    let mine = name(path);
    let same: Vec<String> = gone.iter().filter(|g| name(g) == mine).cloned().collect();
    if !same.is_empty() {
        return same;
    }
    gone.iter()
        .filter(|g| kind(&name(g)) == kind(&mine))
        .cloned()
        .collect()
}

fn kind(name: &str) -> &str {
    name.rfind('.')
        .filter(|at| *at > 0)
        .map_or("", |at| &name[at..])
}

/// The words a conflict's copy is named with ([`super::conflict_name`]), in
/// the languages the app speaks.
const WORDS: [&str; 2] = [" (conflict, ", " (conflito, "];

/// A conflict's copy, by its name (item 8), in either language.
#[must_use]
pub fn is_conflict_copy(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    WORDS.iter().any(|w| name.contains(w))
}

/// The file `path` is a conflict's copy of, by its name: `Mapa (conflict,
/// Mac, 2026-12-25 10.30).canvas` is of `Mapa.canvas`.
#[must_use]
pub fn conflict_of(path: &str) -> Option<String> {
    let (dir, name) = path.rsplit_once('/').map_or(("", path), |(d, n)| (d, n));
    let at = WORDS.iter().filter_map(|w| name.rfind(w)).max()?;
    let end = at + name[at..].find(')')? + 1;
    let ext = &name[end..];
    if at == 0 || !(ext.is_empty() || ext.starts_with('.')) {
        return None;
    }
    let slash = if dir.is_empty() { "" } else { "/" };
    Some(format!("{dir}{slash}{}{ext}", &name[..at]))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn up(path: &str) -> Action {
        Action::Upload {
            path: path.to_owned(),
            base: None,
        }
    }
    fn gone(path: &str) -> Action {
        Action::DeleteRemote {
            path: path.to_owned(),
            base: "h".to_owned(),
        }
    }
    fn base(paths: &[&str]) -> BTreeMap<String, String> {
        paths
            .iter()
            .map(|p| ((*p).to_owned(), "h".to_owned()))
            .collect()
    }

    #[test]
    fn a_new_file_names_every_file_of_its_kind_that_went_and_they_go_last() {
        let mut plan = vec![gone("A.md"), gone("mapa.png"), up("B.md"), gone("C.md")];
        let of = came_of(&mut plan, &base(&["A.md", "mapa.png", "C.md"]));
        assert_eq!(of["B.md"], ["A.md", "C.md"]);
        assert_eq!(
            plan,
            [gone("mapa.png"), up("B.md"), gone("A.md"), gone("C.md")]
        );
    }

    #[test]
    fn a_file_moved_names_the_one_of_its_own_name_alone() {
        let mut plan = vec![gone("x/A.md"), gone("x/B.md"), up("y/a.md")];
        let of = came_of(&mut plan, &base(&["x/A.md", "x/B.md"]));
        assert_eq!(of["y/a.md"], ["x/A.md"]);
    }

    #[test]
    fn a_file_that_comes_back_names_itself_and_a_new_one_alone_names_none() {
        let mut plan = vec![up("Volta.md"), up("Nova.md")];
        let of = came_of(&mut plan, &base(&["Volta.md"]));
        assert_eq!(of["Volta.md"], ["Volta.md"]);
        assert!(!of.contains_key("Nova.md"));
        // An edit of a file that is there says nothing: it is that file.
        let mut plan = vec![
            gone("A.md"),
            Action::Upload {
                path: "B.md".to_owned(),
                base: Some("h".to_owned()),
            },
        ];
        assert!(came_of(&mut plan, &base(&["A.md", "B.md"])).is_empty());
    }

    #[test]
    fn a_conflicts_copy_names_the_file_it_is_of() {
        let taken = BTreeSet::new();
        for path in ["Mapa.canvas", "x/N (1).md", "sem extensao", "a.b/c.d.md"] {
            for pt in [false, true] {
                let copy =
                    super::super::conflict_name(path, "Mac (2)", "2026-12-25 10.30", pt, &taken);
                assert!(is_conflict_copy(&copy), "{copy}");
                assert_eq!(conflict_of(&copy).as_deref(), Some(path), "{copy}");
            }
        }
        // A copy of a copy is of the copy.
        let one = "N (conflict, Mac, 2026-12-25 10.30).md";
        let two = super::super::conflict_name(one, "Fone", "2026-12-25 10.31", true, &taken);
        assert_eq!(conflict_of(&two).as_deref(), Some(one));
        assert_eq!(conflict_of("Festa (domingo).md"), None);
    }
}
