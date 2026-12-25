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
//! files gone the new one was — so it names them all, each by its path and
//! the bytes it had when both sides last agreed, and the server gives the
//! new file the narrowest access any of them has. The bytes say which file
//! it was, where a name was more than one's. A file deleted there that an
//! edit made here brings back names itself. A conflict's copy, a past
//! version's and a restored file need nothing said: their name says whose
//! they are ([`made_of`]), to a server that hears it from a device of any
//! version.
//!
//! A file put over another one's name — a hidden note renamed to the name of
//! an open one, two names swapped — is an edit to a plan. Where its bytes
//! are those another file had, it names that file too; and it is not merged
//! with what the other side wrote under that name meanwhile, which would put
//! the one's words into the other ([`is_another`]).
//!
//! And another file put at the name of one renamed and edited leaves no file
//! gone: its old name was edited in place, as far as a plan sees. So a new
//! file names apart ([`Came::like`]) those of its kind edited on the same
//! pass: it is one of them only if it reads like it, which the server can
//! say, that has the words of both.
//!
//! The new file may cross on a later pass than the one its sources went on:
//! its name was one the server refuses, the folder had no room for it, the
//! link was cut. So the answer is kept with the sync's state
//! ([`super::State::from`]) until the file has crossed, and a file seen
//! before what went after it is never taken for one of those.
//!
//! Told to a server only: a cloud keeps no access.

use std::collections::{BTreeMap, BTreeSet, HashSet};

use serde::{Deserialize, Serialize};

use super::{Action, folded, folded_form};

/// A file as it was: its path, and the hash of the bytes both sides last
/// agreed it had.
pub type Was = (String, String);

/// Where a file that has not crossed yet may come from.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Came {
    /// Its bytes when this was said (empty: not known).
    pub hash: String,
    /// For a file put over another: the bytes the server has at its path.
    /// Once they are others, it has crossed.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub over: Option<String>,
    /// None: it was new before anything went.
    pub of: Vec<Was>,
    /// Those edited in place on its pass, whose name another may have taken:
    /// it comes from one only if it reads like it.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub like: Vec<Was>,
}

impl Came {
    /// Whether it names no file.
    #[must_use]
    pub fn says_nothing(&self) -> bool {
        self.of.is_empty() && self.like.is_empty()
    }
}

/// The files that have not crossed yet, each with those it may come from.
pub type Sources = BTreeMap<String, Came>;

/// The most files a new one names: past it, only that it may be any of too
/// many ([`TOO_MANY`]).
pub const MOST: usize = 200;

/// The most files edited on its pass a new one names: past it, none. That one
/// of so many was renamed, edited, and its name taken is far less likely than
/// a search and replace, and every new file of that day would be hidden.
pub const MOST_LIKE: usize = 1_000;

/// The most names said of all the new files of a pass together, of each list.
const MOST_OF_ALL: usize = 10_000;

/// Said in place of too many names: no file's name (sync refuses it), so
/// one no server finds — and a new file whose source is not found is
/// hidden.
pub const TOO_MANY: &str = "?";

/// The hash of a file with no bytes: a copy of nothing.
const EMPTY: &str = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

/// The folder on this device, as a pass found it.
#[derive(Clone, Copy)]
pub struct Here<'a> {
    /// The new files the plan leaves out: a name the server refuses, a file
    /// too large.
    pub waiting: &'a [String],
    /// The hash of a file of the folder (empty: not read); none, it is not
    /// there.
    pub hash: &'a dyn Fn(&str) -> Option<&'a str>,
}

impl Here<'_> {
    fn has(&self, path: &str) -> bool {
        (self.hash)(path).is_some()
    }
}

/// Whether what was said of the file at `path` still waits to be told: it
/// has not crossed. `now`, the bytes both sides agree the path has.
#[must_use]
pub fn waits(came: &Came, now: Option<&String>) -> bool {
    now == came.over.as_ref()
}

/// Whether the file here at `path`, changed on both sides, is another one put
/// at its name, by its bytes: what the server has there is not merged into
/// it, nor it into that — a hidden note's words would be in an open one. It
/// goes beside, as a conflict's copy, which names what it may be.
#[must_use]
pub fn is_another(of: &Sources, path: &str) -> bool {
    of.get(path)
        .is_some_and(|c| !c.hash.is_empty() && c.of.iter().any(|(_, was)| *was == c.hash))
}

/// For each file that is not on the server yet as it is here, the files it
/// may come from: every new one, and one put over another only where it has
/// some to name. Of one changed on both sides, twice: as the conflict's copy
/// it may become, and by its own name ([`is_another`]). `actions` is the plan
/// made from `base`; `was`, what this said on the last pass of the files that
/// did not cross on it.
#[must_use]
pub fn came_of(
    actions: &[Action],
    base: &BTreeMap<String, String>,
    here: Here<'_>,
    was: &Sources,
) -> Sources {
    if actions.is_empty() && here.waiting.is_empty() {
        return Sources::new();
    }
    let forms: BTreeMap<String, (&String, &String)> =
        base.iter().map(|b| (folded_form(b.0), b)).collect();
    let agreed = |path: &str| forms.get(&folded_form(path)).copied();
    let as_it_was = |path: &str| -> Was {
        let hash = agreed(path).map(|(_, h)| h.clone());
        (path.to_owned(), hash.unwrap_or_default())
    };
    let mut gone: Vec<(&str, Vec<Was>)> = Vec::new();
    let mut new: Vec<&str> = Vec::new();
    // Those edited in place, by their kind: another file may have taken the
    // name of one of them.
    let mut edited: BTreeMap<String, Vec<Was>> = BTreeMap::new();
    let mut edit = |path: &str, was: &[Was]| {
        let all = edited.entry(kind(path)).or_default();
        all.extend(was.iter().filter(|w| w.1 != EMPTY).cloned());
    };
    for a in actions {
        match a {
            Action::Upload {
                path,
                base: Some(_),
            }
            | Action::Conflict { path, .. }
            | Action::Agree {
                path,
                hash: Some(_),
            } if agreed(path).is_some() => edit(path, &[as_it_was(path)]),
            // Gone here and still there, gone on both sides, or gone here
            // and changed there, which brings it back.
            Action::DeleteRemote { path, .. } | Action::Agree { path, hash: None } => {
                gone.push((path, vec![as_it_was(path)]));
            }
            Action::Download { path, .. } if agreed(path).is_some() && !here.has(path) => {
                gone.push((path, vec![as_it_was(path)]));
            }
            Action::Upload { path, base: None } => new.push(path),
            _ => {}
        }
    }
    // One that never crossed and is gone: what it came from is what the next
    // one of its name or kind may come from.
    for (path, came) in was {
        if !here.has(path) {
            if !came.of.is_empty() {
                gone.push((path, came.of.clone()));
            }
            edit(path, &came.like);
        }
    }
    let waiting = here.waiting.iter().map(String::as_str);
    new.extend(waiting.filter(|p| agreed(p).is_none()));
    let likely = Likely::new(gone.iter().map(|(p, _)| *p), &new);
    // The files that are not here with the bytes they had, by those.
    let mut left: BTreeMap<&str, Vec<&String>> = BTreeMap::new();
    for (path, hash) in base {
        if hash != EMPTY && (here.hash)(path) != Some(hash.as_str()) {
            left.entry(hash).or_default().push(path);
        }
    }
    let mut out = Sources::new();
    let (mut room, mut room_like) = (MOST_OF_ALL, MOST_OF_ALL);
    let mut say = |path: &str, sent_as: &str, over: Option<&String>| {
        let hash = (here.hash)(path).unwrap_or_default().to_owned();
        let mut of = Vec::new();
        let said = was.get(path).filter(|c| waits(c, base.get(path)));
        match (agreed(path), said) {
            (Some(_), _) if over.is_none() => add(&mut of, [as_it_was(path)]),
            (Some(_), _) => {}
            // Other bytes at the path since: it may be another file.
            (None, Some(c)) if c.hash != hash => likely.of(path, &gone, &mut of),
            (None, Some(_)) => {}
            (None, None) => likely.of(path, &gone, &mut of),
        }
        add(&mut of, said.into_iter().flat_map(|c| c.of.iter().cloned()));
        let same = left.get(hash.as_str()).into_iter().flatten();
        add(
            &mut of,
            same.filter(|p| **p != path)
                .map(|p| ((*p).clone(), hash.clone())),
        );
        let mut like = Vec::new();
        if over.is_none() {
            let before = said.into_iter().flat_map(|c| &c.like);
            // Not of one seen before those were edited.
            let fresh = agreed(path).is_some() || said.is_none_or(|c| c.hash != hash);
            let now = edited.get(&kind(path)).filter(|_| fresh);
            let now = now.into_iter().flatten();
            let other = |w: &&Was| w.0 != path && !of.contains(w);
            let mut named = HashSet::new();
            let all = before.chain(now).filter(other);
            like = all.filter(|w| named.insert(*w)).cloned().collect();
            if like.len() > MOST_LIKE.min(room_like) {
                like.clear();
            }
        }
        if of.is_empty() && over.is_some() {
            return;
        }
        if of.len() > MOST.min(room) {
            of = vec![(TOO_MANY.to_owned(), String::new())];
        }
        room = room.saturating_sub(of.len());
        room_like -= like.len();
        let over = over.cloned();
        let came = Came {
            hash,
            over,
            of,
            like,
        };
        out.insert(sent_as.to_owned(), came);
    };
    for a in actions {
        match a {
            Action::Upload { path, base } => say(path, path, base.as_ref()),
            // This side's file, sent as new under the copy's name.
            Action::Conflict { path, copy, .. } => {
                say(path, copy, None);
                say(path, path, base.get(path));
            }
            _ => {}
        }
    }
    for path in here.waiting {
        if agreed(path).is_none() {
            say(path, path, None);
        }
    }
    out
}

/// `more` of the files a new one may be, each once; one past [`MOST`] is
/// enough to say that they are too many.
fn add(of: &mut Vec<Was>, more: impl IntoIterator<Item = Was>) {
    for was in more {
        if of.len() > MOST {
            return;
        }
        if !of.contains(&was) {
            of.push(was);
        }
    }
}

/// Which of the files gone a new one may be, by their names alone.
pub struct Likely {
    by_name: BTreeMap<String, Vec<usize>>,
    by_stem: BTreeMap<String, Vec<usize>>,
    by_kind: BTreeMap<String, Vec<usize>>,
    /// Those of a name no new file has, by their kind.
    left: BTreeMap<String, Vec<usize>>,
}

impl Likely {
    #[must_use]
    pub fn new<'a>(gone: impl IntoIterator<Item = &'a str>, new: &[&str]) -> Self {
        let taken: BTreeSet<String> = new.iter().map(|p| name(p)).collect();
        let mut all = Self {
            by_name: BTreeMap::new(),
            by_stem: BTreeMap::new(),
            by_kind: BTreeMap::new(),
            left: BTreeMap::new(),
        };
        for (n, path) in gone.into_iter().enumerate() {
            let name = name(path);
            let (stem, kind) = stem_and_kind(&name);
            if !taken.contains(&name) {
                all.left.entry(kind.to_owned()).or_default().push(n);
            }
            all.by_stem.entry(stem.to_owned()).or_default().push(n);
            all.by_kind.entry(kind.to_owned()).or_default().push(n);
            all.by_name.entry(name).or_default().push(n);
        }
        all
    }

    /// Of the files gone, by their place in the list given to [`Self::new`],
    /// those the new one at `path` may be: the ones of its own name (a file
    /// moved), and then only those of its kind that no new file has the name
    /// of; with none of its name, every one of its kind — a rename seldom
    /// changes what a file is, and a map is no note. One of its name with
    /// another extension, either way.
    pub fn those(&self, path: &str) -> impl Iterator<Item = usize> {
        let name = name(path);
        let (stem, kind) = stem_and_kind(&name);
        let same = self.by_name.get(&name);
        let kin = if same.is_some() {
            self.left.get(kind)
        } else {
            self.by_kind.get(kind)
        };
        [same, self.by_stem.get(stem), kin]
            .into_iter()
            .flatten()
            .flatten()
            .copied()
    }

    fn of(&self, path: &str, gone: &[(&str, Vec<Was>)], out: &mut Vec<Was>) {
        for n in self.those(path) {
            if out.len() > MOST {
                return;
            }
            add(out, gone[n].1.iter().cloned());
        }
    }
}

/// A path's name, as names are compared.
fn name(path: &str) -> String {
    folded(path.rsplit('/').next().unwrap_or(path))
}

/// A name without its extension, and what kind of file it is: the
/// extension, all that hold plain text being one.
fn stem_and_kind(name: &str) -> (&str, &str) {
    let at = name.rfind('.').filter(|at| *at > 0);
    let (stem, ext) = at.map_or((name, ""), |at| name.split_at(at));
    let text = matches!(ext, "" | ".md" | ".markdown" | ".txt");
    (stem, if text { ".md" } else { ext })
}

fn kind(path: &str) -> String {
    stem_and_kind(&name(path)).1.to_owned()
}

/// Whether two files are of one kind, by their names.
#[must_use]
pub fn one_kind(a: &str, b: &str) -> bool {
    kind(a) == kind(b)
}

/// The words a conflict's copy is named with ([`super::conflict_name`]), in
/// the languages the app speaks.
const WORDS: [&str; 2] = [" (conflict, ", " (conflito, "];

/// And those before the day in the name of a past version's copy
/// (`verso_service::history::copy_name`) and of a file put back beside
/// another (`trash::beside_name`).
const DATED: [&str; 4] = [
    " (version ",
    " (vers\u{e3}o ",
    " (restored ",
    " (restaurado ",
];

/// A conflict's copy, by its name (item 8), in either language.
#[must_use]
pub fn is_conflict_copy(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    WORDS.iter().any(|w| name.contains(w))
}

/// `name` without the last mark Verso put in it; none, it has none.
fn unmarked(name: &str) -> Option<String> {
    let dated = |w: &&str| {
        let at = name.rfind(w)?;
        let day = name.as_bytes().get(at + w.len()..)?.get(..10)?;
        let is_day = day.iter().enumerate().all(|(i, b)| match i {
            4 | 7 => *b == b'-',
            _ => b.is_ascii_digit(),
        });
        is_day.then_some(at)
    };
    let conflicts = WORDS.iter().filter_map(|w| name.rfind(w));
    let at = conflicts.chain(DATED.iter().filter_map(dated)).max()?;
    let end = at + name[at..].find(')')? + 1;
    let ext = &name[end..];
    (at > 0 && (ext.is_empty() || ext.starts_with('.'))).then(|| format!("{}{ext}", &name[..at]))
}

/// The file `path` was made from, by the name Verso gave it: a conflict's
/// copy (`Mapa (conflict, Mac, 2026-12-25 10.30).canvas` is of
/// `Mapa.canvas`), a past version's, or a file put back beside another.
#[must_use]
pub fn made_of(path: &str) -> Option<String> {
    // The Mac may write its accents apart.
    let path = folded_form(path);
    let (dir, name) = path.rsplit_once('/').unwrap_or(("", &path));
    let slash = if dir.is_empty() { "" } else { "/" };
    Some(format!("{dir}{slash}{}", unmarked(name)?))
}

/// Where the file at `path` was, when it is in a folder put back beside
/// another. A file made there since was nowhere.
#[must_use]
pub fn put_back_from(path: &str) -> Option<String> {
    let path = folded_form(path);
    let (dir, name) = path.rsplit_once('/')?;
    let mut any = false;
    let dirs: Vec<String> = dir
        .split('/')
        .map(|d| {
            let was = unmarked(d);
            any |= was.is_some();
            was.unwrap_or_else(|| d.to_owned())
        })
        .collect();
    any.then(|| format!("{}/{name}", dirs.join("/")))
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
            base: at(path).1,
        }
    }
    /// A file as it was: the bytes of each path are its own.
    fn at(path: &str) -> Was {
        (path.to_owned(), format!("#{path}"))
    }
    fn base(paths: &[&str]) -> BTreeMap<String, String> {
        paths.iter().map(|p| at(p)).collect()
    }
    fn names(of: &Sources) -> Vec<(&str, Vec<&str>)> {
        of.iter()
            .map(|(p, c)| (p.as_str(), c.of.iter().map(|w| w.0.as_str()).collect()))
            .collect()
    }
    /// What is said with `files` here (path and bytes), nothing waiting.
    fn said(plan: &[Action], from: &[&str], files: &[(&str, &str)], was: &Sources) -> Sources {
        let files: BTreeMap<&str, &str> = files.iter().copied().collect();
        let here = Here {
            waiting: &[],
            hash: &|p| files.get(p).copied(),
        };
        came_of(plan, &base(from), here, was)
    }
    fn plain(plan: &[Action], from: &[&str]) -> Sources {
        said(plan, from, &[], &Sources::new())
    }

    #[test]
    fn a_new_file_names_every_file_of_its_kind_that_went() {
        let plan = [gone("A.md"), gone("mapa.png"), up("B.md"), gone("C.txt")];
        let of = plain(&plan, &["A.md", "mapa.png", "C.txt"]);
        assert_eq!(of["B.md"].of, [at("A.md"), at("C.txt")]);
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
        assert_eq!(names(&of), [("B.md", vec!["A.md", "C.md"])]);
        // A name kept under another extension.
        let of = plain(&[gone("Mapa.canvas"), up("mapa.md")], &["Mapa.canvas"]);
        assert_eq!(names(&of), [("mapa.md", vec!["Mapa.canvas"])]);
    }

    #[test]
    fn a_file_moved_names_the_one_of_its_name_and_those_nobody_else_can_be() {
        // A folder renamed, its notes edited: each is told apart.
        let plan = [gone("x/A.md"), gone("x/B.md"), up("y/B.md"), up("y/a.md")];
        let of = plain(&plan, &["x/A.md", "x/B.md"]);
        assert_eq!(
            names(&of),
            [("y/B.md", vec!["x/B.md"]), ("y/a.md", vec!["x/A.md"])]
        );
        // `x/A.md` may have become `y/B.md`, whatever else had that name.
        let plan = [gone("x/A.md"), up("y/B.md"), gone("z/B.md")];
        let of = plain(&plan, &["x/A.md", "z/B.md"]);
        assert_eq!(names(&of), [("y/B.md", vec!["z/B.md", "x/A.md"])]);
    }

    #[test]
    fn a_file_that_comes_back_names_itself_and_a_new_one_alone_names_none() {
        let plan = [up("Volta.md"), up("Nova.md")];
        let of = plain(&plan, &["Volta.md"]);
        assert_eq!(
            names(&of),
            [("Nova.md", vec![]), ("Volta.md", vec!["Volta.md"])]
        );
    }

    fn edit(path: &str) -> Action {
        Action::Upload {
            path: path.to_owned(),
            base: Some(at(path).1),
        }
    }

    #[test]
    fn a_file_put_over_another_names_the_one_its_bytes_are_of() {
        // An edit says nothing, whatever went with it: it is that file.
        let plan = [gone("A.md"), edit("B.md")];
        let from = ["A.md", "B.md"];
        let files = [("B.md", "#B edited")];
        assert!(said(&plan, &from, &files, &Sources::new()).is_empty());
        // `A.md` renamed over it.
        let files = [("B.md", "#A.md")];
        let one = said(&plan, &from, &files, &Sources::new());
        assert_eq!(one["B.md"].of, [at("A.md")]);
        assert_eq!(one["B.md"].over.as_deref(), Some("#B.md"));
        // Not crossed, and edited since: said again. Crossed: no more.
        let files = [("B.md", "#A edited")];
        let two = said(&[edit("B.md")], &["B.md"], &files, &one);
        assert_eq!(two["B.md"].of, [at("A.md")]);
        assert!(waits(&two["B.md"], Some(&at("B.md").1)));
        assert!(!waits(&two["B.md"], Some(&"#A.md".to_owned())));
        // Two names swapped, and an empty file, a copy of nothing.
        let files = [("A.md", "#B.md"), ("B.md", "#A.md")];
        let of = said(
            &[edit("A.md"), edit("B.md")],
            &from,
            &files,
            &Sources::new(),
        );
        assert_eq!(names(&of), [("A.md", vec!["B.md"]), ("B.md", vec!["A.md"])]);
        let from = BTreeMap::from([at("B.md"), ("A.md".to_owned(), EMPTY.to_owned())]);
        let here = Here {
            waiting: &[],
            hash: &|p| (p == "B.md").then_some(EMPTY),
        };
        assert!(came_of(&plan, &from, here, &Sources::new()).is_empty());
    }

    #[test]
    fn a_new_file_names_apart_those_of_its_kind_edited_on_its_pass() {
        let edit = |path: &str| Action::Upload {
            path: path.to_owned(),
            base: Some(at(path).1),
        };
        // `A.md` renamed and edited, a new file at its old name.
        let from = ["A.md", "mapa.png"];
        let plan = [edit("A.md"), up("B.md"), edit("mapa.png")];
        let files = [("A.md", "a"), ("B.md", "b"), ("mapa.png", "m")];
        let one = said(&plan, &from, &files, &Sources::new());
        assert_eq!(names(&one), [("B.md", vec![])]);
        assert_eq!(one["B.md"].like, [at("A.md")]);
        // Not crossed yet: said again, and of nothing edited since.
        let base = ["A.md", "C.md"];
        let files = [("A.md", "a"), ("B.md", "b"), ("C.md", "c")];
        let two = said(&[up("B.md"), edit("C.md")], &base, &files, &one);
        assert_eq!(two["B.md"].like, [at("A.md")]);
        // Gone meanwhile: the next one of its kind may be it.
        let files = [("A.md", "a"), ("D.md", "d")];
        let of = said(&[up("D.md")], &["A.md"], &files, &two);
        assert_eq!(of["D.md"].like, [at("A.md")]);
    }

    #[test]
    fn a_file_put_over_one_the_other_side_changed_is_not_merged_with_it() {
        let both = |path: &str| Action::Conflict {
            path: path.to_owned(),
            copy: format!("{path} (copy)"),
            hash: "there".to_owned(),
        };
        // `A.md` put over `B.md`, which changed there: two files.
        let plan = [gone("A.md"), both("B.md")];
        let of = said(
            &plan,
            &["A.md", "B.md"],
            &[("B.md", "#A.md")],
            &Sources::new(),
        );
        assert!(is_another(&of, "B.md"));
        let copy = &of["B.md (copy)"].of;
        assert_eq!(copy[..], [at("B.md"), at("A.md")]);
        // The same file edited on both sides, whatever else went.
        let files = [("B.md", "mine")];
        let of = said(&plan, &["A.md", "B.md"], &files, &Sources::new());
        assert!(!is_another(&of, "B.md"));
        // Two made apart, as the note of a day on two devices: not the one
        // that went, unless it has its bytes.
        let of = said(&plan, &["A.md"], &files, &Sources::new());
        assert!(!is_another(&of, "B.md"));
        assert_eq!(of["B.md (copy)"].of, [at("A.md")]);
        let of = said(&plan, &["A.md"], &[("B.md", "#A.md")], &Sources::new());
        assert!(is_another(&of, "B.md"));
        let of = said(&[both("B.md")], &[], &files, &Sources::new());
        assert!(!is_another(&of, "B.md"));
    }

    #[test]
    fn a_new_file_that_waits_is_remembered_with_what_went_before_it() {
        // `B?.md`, of a name the server refuses, waits while `A.md` goes.
        let here = Here {
            waiting: &["B?.md".to_owned()],
            hash: &|p| (p == "B?.md").then_some(""),
        };
        let one = came_of(&[gone("A.md")], &base(&["A.md"]), here, &Sources::new());
        assert_eq!(names(&one), [("B?.md", vec!["A.md"])]);
        // Its name put right on a later pass: it is what the other was.
        let files = [("B.md", "b")];
        let two = said(&[up("B.md")], &[], &files, &one);
        assert_eq!(two["B.md"].of, [at("A.md")]);
        // Refused there: the next pass says the same of it, and not that it
        // may be what went since.
        let plan = [gone("C.md"), up("B.md"), up("D.md")];
        let files = [("B.md", "b"), ("D.md", "d")];
        let three = said(&plan, &["C.md"], &files, &two);
        assert_eq!(
            names(&three),
            [("B.md", vec!["A.md"]), ("D.md", vec!["C.md"])]
        );
        // One that was new before anything went stays so, until its bytes
        // are others: it may be another file under its name.
        let one = said(&[up("Nova.md")], &[], &[("Nova.md", "n")], &Sources::new());
        assert_eq!(names(&one), [("Nova.md", vec![])]);
        let plan = [gone("C.md"), up("Nova.md")];
        let of = said(&plan, &["C.md"], &[("Nova.md", "n")], &one);
        assert_eq!(names(&of), [("Nova.md", vec![])]);
        let of = said(&plan, &["C.md"], &[("Nova.md", "c")], &one);
        assert_eq!(names(&of), [("Nova.md", vec!["C.md"])]);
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
        assert_eq!(names(&of)[0], ("B (conflict).md", vec!["A.md"]));
        // `A.md` renamed over a file changed there: of both.
        let files = [("B.md", "#A.md")];
        let of = said(&plan, &["A.md", "B.md"], &files, &Sources::new());
        assert_eq!(names(&of)[0], ("B (conflict).md", vec!["B.md", "A.md"]));
    }

    #[test]
    fn too_many_to_name_are_said_with_one_name_no_file_has() {
        let names: Vec<String> = (0..=MOST).map(|n| format!("{n:04}.md")).collect();
        let from: Vec<&str> = names.iter().map(String::as_str).collect();
        let too_many = [(TOO_MANY.to_owned(), String::new())];
        let mut plan: Vec<Action> = from.iter().map(|p| gone(p)).collect();
        plan.push(up("Z.md"));
        assert_eq!(plain(&plan, &from)["Z.md"].of, too_many);
        assert!(!super::super::portable(TOO_MANY));
        plan.remove(0);
        assert_eq!(plain(&plan, &from)["Z.md"].of.len(), MOST);
        // Of all the new files together, no more than a state can keep.
        plan.extend((0..100).map(|n| up(&format!("n{n:02}.md"))));
        let of = plain(&plan, &from);
        assert!(of.values().map(|c| c.of.len()).sum::<usize>() <= MOST_OF_ALL + of.len());
        assert_eq!(of["n99.md"].of, too_many);
    }

    /// A search and replace in the whole folder, and a new file: of so many
    /// edited it names none, and is not hidden for it.
    #[test]
    fn too_many_edited_on_a_pass_are_not_named() {
        for (n, all) in [(MOST_LIKE, true), (MOST_LIKE + 1, false)] {
            let names: Vec<String> = (0..n).map(|n| format!("{n:04}.md")).collect();
            let from: Vec<&str> = names.iter().map(String::as_str).collect();
            let mut plan: Vec<Action> = from.iter().map(|p| edit(p)).collect();
            plan.extend((0..20).map(|n| up(&format!("Z{n:02}.md"))));
            let of = plain(&plan, &from);
            assert_eq!(of["Z00.md"].like.len(), if all { n } else { 0 });
            assert!(of.values().all(|c| c.of.is_empty()));
            let said: usize = of.values().map(|c| c.like.len()).sum();
            assert_eq!(said, if all { MOST_OF_ALL } else { 0 });
        }
    }

    #[test]
    fn a_name_verso_gave_a_file_says_what_it_was_made_from() {
        let taken = BTreeSet::new();
        for path in ["Mapa.canvas", "x/N (1).md", "sem extensao", "a.b/c.d.md"] {
            for pt in [false, true] {
                let copy =
                    super::super::conflict_name(path, "Mac (2)", "2026-12-25 10.30", pt, &taken);
                assert!(is_conflict_copy(&copy), "{copy}");
                assert_eq!(made_of(&copy).as_deref(), Some(path), "{copy}");
                for n in [1, 2] {
                    let back = crate::trash::beside_name(path, false, "2026-12-25", pt, n);
                    assert_eq!(made_of(&back).as_deref(), Some(path), "{back}");
                }
            }
        }
        // A copy of a copy is of the copy.
        let one = "N (conflict, Mac, 2026-12-25 10.30).md";
        let two = super::super::conflict_name(one, "Fone", "2026-12-25 10.31", true, &taken);
        assert_eq!(made_of(&two).as_deref(), Some(one));
        // A past version, the Mac's accents apart.
        for copy in [
            "x/N (versão 2026-12-25 15h04).md",
            "x/N (versa\u{303}o 2026-12-25 15h04 2).md",
            "x/N (version 2026-12-25 15h04).md",
        ] {
            assert_eq!(made_of(copy).as_deref(), Some("x/N.md"), "{copy}");
        }
        for name in [
            "Festa (domingo).md",
            "Regras (versão 2).md",
            "Lei (version final).md",
        ] {
            assert_eq!(made_of(name), None, "{name}");
        }
        let back = "Notas/Vilões (restaurado 2026-12-25)/Barão.md";
        assert_eq!(made_of(back), None);
        assert_eq!(
            put_back_from(back).as_deref(),
            Some("Notas/Vilões/Barão.md")
        );
        assert_eq!(put_back_from("Notas/Barão.md"), None);
    }
}
