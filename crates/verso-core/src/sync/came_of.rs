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
//! The new file may cross on a later pass than the one its sources went on:
//! its name was one the server refuses, the folder had no room for it, the
//! link was cut. So the answer is kept with the sync's state
//! ([`super::State::from`]) until the file has crossed, and a file seen
//! before what went after it is never taken for one of those.
//!
//! Told to a server only: a cloud keeps no access.

use std::collections::{BTreeMap, BTreeSet};

use super::{Action, folded, folded_form};

/// New files, each with the files it may come from; none, a file that was
/// new before anything went.
pub type Sources = BTreeMap<String, Vec<String>>;

/// The most files a new one names: past it, only that it may be any of too
/// many ([`TOO_MANY`]).
pub const MOST: usize = 200;

/// The most names said of all the new files of a pass together.
const MOST_OF_ALL: usize = 50_000;

/// Said in place of too many names: no file's name (sync refuses it), so
/// one no server finds — and a new file whose source is not found is
/// hidden.
pub const TOO_MANY: &str = "?";

/// The folder on this device, as a pass found it.
#[derive(Clone, Copy)]
pub struct Here<'a> {
    /// The new files the plan leaves out: a name the server refuses, a file
    /// too large.
    pub waiting: &'a [String],
    /// Whether a file is in the folder.
    pub has: &'a dyn Fn(&str) -> bool,
}

/// For each file that is new here and not on the server yet, the files it
/// may come from. `actions` is the plan made from `base`; `was`, what this
/// said on the last pass of the files that did not cross on it.
#[must_use]
pub fn came_of(
    actions: &[Action],
    base: &BTreeMap<String, String>,
    here: Here<'_>,
    was: &Sources,
) -> Sources {
    let forms: BTreeSet<String> = base.keys().map(|p| folded_form(p)).collect();
    let mut gone = Gone::default();
    for a in actions {
        match a {
            // Gone here and still there, gone on both sides, or gone here
            // and changed there, which brings it back.
            Action::DeleteRemote { path, .. } | Action::Agree { path, hash: None } => {
                gone.add(path, std::slice::from_ref(path));
            }
            Action::Download { path, .. }
                if forms.contains(&folded_form(path)) && !(here.has)(path) =>
            {
                gone.add(path, std::slice::from_ref(path));
            }
            _ => {}
        }
    }
    // A new file that never crossed and is gone: what it came from is what
    // the next one of its name or kind may come from.
    for (path, of) in was {
        if !of.is_empty() && !(here.has)(path) && !base.contains_key(path) {
            gone.add(path, of);
        }
    }
    let mut out = Sources::new();
    let mut room = MOST_OF_ALL;
    let mut say = |path: &str, sent_as: &str| {
        let mut of = if forms.contains(&folded_form(path)) {
            vec![path.to_owned()]
        } else if let Some(of) = was.get(path) {
            of.clone()
        } else {
            gone.likely(path)
        };
        if of.len() > MOST.min(room) {
            of = vec![TOO_MANY.to_owned()];
        }
        room = room.saturating_sub(of.len());
        out.insert(sent_as.to_owned(), of);
    };
    for a in actions {
        match a {
            Action::Upload { path, base: None } => say(path, path),
            // This side's file, sent as new under the copy's name.
            Action::Conflict { path, copy, .. } => say(path, copy),
            _ => {}
        }
    }
    for path in here.waiting {
        if !forms.contains(&folded_form(path)) {
            say(path, path);
        }
    }
    out
}

/// The files gone, by their name and by their kind, each with what the
/// server may know it by.
#[derive(Default)]
struct Gone<'a> {
    by_name: BTreeMap<String, Vec<&'a [String]>>,
    by_kind: BTreeMap<String, Vec<&'a [String]>>,
}

impl<'a> Gone<'a> {
    fn add(&mut self, path: &str, of: &'a [String]) {
        let name = name(path);
        let kind = kind(&name).to_owned();
        self.by_name.entry(name).or_default().push(of);
        self.by_kind.entry(kind).or_default().push(of);
    }

    /// The files gone the new one at `path` may be: those of its own name
    /// (a file moved), else every one of its kind — a rename seldom changes
    /// what a file is, and a map is no note. One more than [`MOST`] at the
    /// most.
    fn likely(&self, path: &str) -> Vec<String> {
        let name = name(path);
        let found = self
            .by_name
            .get(&name)
            .or_else(|| self.by_kind.get(kind(&name)));
        let mut out: Vec<String> = Vec::new();
        for of in found.into_iter().flatten().flat_map(|of| of.iter()) {
            if out.len() > MOST {
                break;
            }
            if !out.contains(of) {
                out.push(of.clone());
            }
        }
        out
    }
}

/// A path's name, as names are compared.
fn name(path: &str) -> String {
    folded(path.rsplit('/').next().unwrap_or(path))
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
    fn said(of: &[(&str, &[&str])]) -> Sources {
        of.iter()
            .map(|(p, of)| {
                (
                    (*p).to_owned(),
                    of.iter().map(|o| (*o).to_owned()).collect(),
                )
            })
            .collect()
    }
    /// Nothing waits, and only what the plan sends is here.
    fn plain(plan: &[Action], from: &[&str]) -> Sources {
        let here = Here {
            waiting: &[],
            has: &|_| false,
        };
        came_of(plan, &base(from), here, &Sources::new())
    }

    #[test]
    fn a_new_file_names_every_file_of_its_kind_that_went() {
        let plan = [gone("A.md"), gone("mapa.png"), up("B.md"), gone("C.md")];
        let of = plain(&plan, &["A.md", "mapa.png", "C.md"]);
        assert_eq!(of, said(&[("B.md", &["A.md", "C.md"])]));
        // Gone on the server too, and gone here but changed there.
        let plan = [
            Action::Agree {
                path: "A.md".to_owned(),
                hash: None,
            },
            up("B.md"),
            Action::Download {
                path: "C.md".to_owned(),
                hash: "other".to_owned(),
            },
            Action::Download {
                path: "New there.md".to_owned(),
                hash: "n".to_owned(),
            },
        ];
        let of = plain(&plan, &["A.md", "C.md"]);
        assert_eq!(of, said(&[("B.md", &["A.md", "C.md"])]));
    }

    #[test]
    fn a_file_moved_names_the_one_of_its_own_name_alone() {
        let plan = [gone("x/A.md"), gone("x/B.md"), up("y/a.md")];
        let of = plain(&plan, &["x/A.md", "x/B.md"]);
        assert_eq!(of["y/a.md"], ["x/A.md"]);
    }

    #[test]
    fn a_file_that_comes_back_names_itself_and_a_new_one_alone_names_none() {
        let plan = [up("Volta.md"), up("Nova.md")];
        let of = plain(&plan, &["Volta.md"]);
        assert_eq!(of, said(&[("Nova.md", &[]), ("Volta.md", &["Volta.md"])]));
        // An edit of a file that is there says nothing: it is that file.
        let plan = [
            gone("A.md"),
            Action::Upload {
                path: "B.md".to_owned(),
                base: Some("h".to_owned()),
            },
        ];
        assert!(plain(&plan, &["A.md", "B.md"]).is_empty());
    }

    #[test]
    fn a_new_file_that_waits_is_remembered_with_what_went_before_it() {
        let nothing = Sources::new();
        // `B?.md`, of a name the server refuses, waits while `A.md` goes.
        let here = Here {
            waiting: &["B?.md".to_owned()],
            has: &|p| p == "B?.md",
        };
        let one = came_of(&[gone("A.md")], &base(&["A.md"]), here, &nothing);
        assert_eq!(one, said(&[("B?.md", &["A.md"])]));
        // Its name put right on a later pass: it is what the other was.
        let here = Here {
            waiting: &[],
            has: &|p| p == "B.md",
        };
        let two = came_of(&[up("B.md")], &base(&[]), here, &one);
        assert_eq!(two, said(&[("B.md", &["A.md"])]));
        // Refused there: the next pass says the same of it, and not that it
        // may be what went since.
        let plan = [gone("C.md"), up("B.md"), up("D.md")];
        let here = Here {
            waiting: &[],
            has: &|p| p != "C.md",
        };
        let three = came_of(&plan, &base(&["C.md"]), here, &two);
        assert_eq!(three, said(&[("B.md", &["A.md"]), ("D.md", &["C.md"])]));
        // One that was new before anything went stays so.
        let was = said(&[("Nova.md", &[])]);
        let plan = [gone("C.md"), up("Nova.md")];
        let of = came_of(&plan, &base(&["C.md"]), here, &was);
        assert_eq!(of, said(&[("Nova.md", &[])]));
    }

    #[test]
    fn the_copy_of_a_new_file_that_meets_another_names_what_it_came_from() {
        let plan = [
            gone("A.md"),
            Action::Conflict {
                path: "B.md".to_owned(),
                copy: "B (conflict).md".to_owned(),
                hash: "r".to_owned(),
            },
        ];
        let of = plain(&plan, &["A.md"]);
        assert_eq!(of, said(&[("B (conflict).md", &["A.md"])]));
    }

    #[test]
    fn too_many_to_name_are_said_with_one_name_no_file_has() {
        let names: Vec<String> = (0..=MOST).map(|n| format!("{n:04}.md")).collect();
        let from: Vec<&str> = names.iter().map(String::as_str).collect();
        let mut plan: Vec<Action> = from.iter().map(|p| gone(p)).collect();
        plan.push(up("Z.md"));
        assert_eq!(plain(&plan, &from)["Z.md"], [TOO_MANY]);
        assert!(!super::super::portable(TOO_MANY));
        plan.remove(0);
        assert_eq!(plain(&plan, &from)["Z.md"].len(), MOST);
        // Of all the new files together, no more than a state can keep.
        plan.extend((0..400).map(|n| up(&format!("n{n}.md"))));
        let of = plain(&plan, &from);
        assert!(of.values().map(Vec::len).sum::<usize>() <= MOST_OF_ALL + of.len());
        assert_eq!(of["n399.md"], [TOO_MANY]);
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
