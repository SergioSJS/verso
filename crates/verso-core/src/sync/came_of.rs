// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Which file a new file may come from (ADR 0113 K.2, as built 2026-12-25).
//!
//! A plan pairs a rename by its bytes alone (ADR 0079 item 10): a file
//! renamed *and* edited before a pass is a deletion and a new file. At a
//! table that opened a hidden note to the players: the access a file has is
//! kept by its path on the server, went to the bin with the old name, and
//! the new one followed its folder.
//!
//! The device cannot know which file a new one was, nor whose words are in
//! it: a hidden note can be renamed and its name given to another, copied
//! and written in, kept as another kind of file, split in two. Six reviews of
//! a rule that guessed, by names, kinds and words, each found a way out. So
//! nothing is guessed: **a new file names every file touched here since both
//! sides last agreed** ([`Came::like`]) — edited, renamed, gone, or brought
//! back — each by its path and the bytes it had, and the server gives it the
//! narrowest access any of them has. The bytes say which file it was, where a
//! name was more than one's.
//!
//! Apart from those ([`Came::of`]), what it is for sure: a file by its own
//! name, brought back by an edit made here; and one by its very bytes, where
//! the file that had them is no longer as it was. A file put over another
//! one's name — a hidden note renamed to the name of an open one, two names
//! swapped — is an edit to a plan: where its bytes are those another file
//! had, it names that file too; and it is not merged with what the other side
//! wrote under that name meanwhile, which would put the one's words into the
//! other ([`is_another`]). A conflict's copy, a past version's and a restored
//! file need nothing said: their name says whose they are ([`made_of`]), to a
//! server that hears it from a device of any version.
//!
//! The new file may cross on a later pass than the one its sources went on:
//! its name was one the server refuses, the folder had no room for it, the
//! link was cut. So the answer is kept with the sync's state
//! ([`super::State::from`]) until the file has crossed. One seen before the
//! others were touched is of none of them; but where it is gone from its
//! name, or another has it, what it came from may be any new file's.
//!
//! Told to a server only: a cloud keeps no access.

use std::collections::{BTreeMap, BTreeSet, HashSet};

use serde::{Deserialize, Serialize};

use super::{Action, folded_form};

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
    /// What it is by its name or its bytes. None: nothing says so.
    pub of: Vec<Was>,
    /// Every other file touched here on its pass: it may be any of them, or
    /// have its words.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub like: Vec<Was>,
    /// What else it was here while it waited, or one it may be was: each name
    /// with the bytes it had. A server that kept it back for one of those does
    /// so by any name, and written in.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub waited: Vec<Was>,
    /// Whether its folder may be one a table hid, taken out of it here: a
    /// folder where both sides had nothing when it was first seen, or one
    /// where a file that did not cross waited.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub strange: bool,
    /// Whether another file waited in its folder, in one within it or in one
    /// above, that both sides had by another name: one a table may hide,
    /// wherever it went since. That it is at its name still says nothing then.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub beside: bool,
    /// The file the last pass took it for, renamed: that one was gone here
    /// already then. Gone since, it was touched since, whatever has its bytes.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub renamed: Option<String>,
    /// Set once it was found gone from here, not crossed: put in the Trash or
    /// out of the folder, it may come back, and is what it was. The higher,
    /// the later it went.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gone: Option<u32>,
    /// The last change of the server this device had heard of when it first
    /// saw the file ([`super::Heard`]): one made in the folder of a table that
    /// has another name since is told by it. None: not said yet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub since: Option<i64>,
}

impl Came {
    /// Whether it names no file.
    #[must_use]
    pub fn says_nothing(&self) -> bool {
        self.of.is_empty() && self.like.is_empty() && self.waited.is_empty()
    }
}

/// The files that have not crossed yet, each with those it may come from.
pub type Sources = BTreeMap<String, Came>;

/// The most files a new one is by its name or its bytes: past it, only that
/// they are too many ([`TOO_MANY`]).
pub const MOST: usize = 200;

/// The most files touched on its pass a new one names: past it, only that
/// they are too many ([`TOO_MANY`]).
pub const MOST_LIKE: usize = 1_000;

/// The most files that never crossed and are gone from here that are
/// remembered: past it, the oldest go first.
const MOST_GONE: usize = 1_000;

/// The most names said of all the new files of a pass together, of each list.
const MOST_OF_ALL: usize = 10_000;

/// Said in place of too many names, or of names this device does not know:
/// no file's name (sync refuses it), so one no server finds.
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

/// Whether what was said of the file at `path` still waits to be told: it
/// has not crossed. `now`, the bytes both sides agree the path has; of one
/// brought back by an edit, still those it had when it was gone there.
#[must_use]
pub fn waits(came: &Came, path: &str, now: Option<&String>) -> bool {
    let own = || {
        let form = folded_form(path);
        let was = |h: &String| (came.of.iter()).any(|(p, b)| b == h && folded_form(p) == form);
        came.over.is_none() && now.is_some_and(was)
    };
    now == came.over.as_ref() || own()
}

/// Whether the file here at `path`, changed on both sides, is another one put
/// at its name: what the server has there is not merged into it, nor it into
/// that — a hidden note's words would be in an open one. It goes beside, as a
/// conflict's copy, which names what it may be.
#[must_use]
pub fn is_another(of: &Sources, path: &str) -> bool {
    of.get(path)
        .is_some_and(|c| !c.of.is_empty() || c.over.is_some() && !c.says_nothing())
}

/// Whether the file here at `path`, new to both sides, may be another one put
/// at its name, or have one's words: some file was touched on its pass. It is
/// joined with the server's then only where it still holds the template this
/// device made it from ([`holds`]).
#[must_use]
pub fn may_be_another(of: &Sources, path: &str) -> bool {
    of.get(path).is_some_and(|c| !c.says_nothing())
}

/// Whether `text` still has every line of `template` that says something, in
/// their order; no template that says nothing is held.
#[must_use]
pub fn holds(text: &[u8], template: &[u8]) -> bool {
    let lines = |b: &[u8]| -> Vec<String> {
        let all = String::from_utf8_lossy(b);
        let all = all.lines().map(|l| l.trim().to_owned());
        all.filter(|l| !l.is_empty()).collect()
    };
    let asked = lines(template);
    let mut there = lines(text).into_iter();
    !asked.is_empty() && asked.iter().all(|l| there.any(|t| t == *l))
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
    // Those gone from here stay said, until they come back.
    let gone = gone_from(was, base, here);
    if actions.is_empty() && here.waiting.is_empty() {
        return gone;
    }
    let forms: BTreeMap<String, (&String, &String)> =
        base.iter().map(|b| (folded_form(b.0), b)).collect();
    // Renamed there, and by this pass here before it is sent: the rest of the
    // plan has its new name, and all that is known of it its old one.
    let moved = actions.iter().filter_map(|a| match a {
        Action::RenameLocal { from, to } => Some((to.as_str(), from.as_str())),
        _ => None,
    });
    let moved: BTreeMap<&str, &str> = moved.collect();
    let old_name = |path: &str| -> String { (*moved.get(path).unwrap_or(&path)).to_owned() };
    let hash_here = |path: &str| (here.hash)(moved.get(path).unwrap_or(&path));
    let base_of = |path: &str| base.get(path).or_else(|| base.get(&old_name(path)));
    let agreed = |path: &str| forms.get(&folded_form(&old_name(path))).copied();
    let as_it_was = |path: &str| -> Was {
        let hash = agreed(path).map(|(_, h)| h.clone());
        (old_name(path), hash.unwrap_or_default())
    };
    let touched = touched(actions, base, here, was);
    // The files that are not here with the bytes they had, by those; nor
    // there, changed or gone, where a copy made here is of no file any more.
    let there = actions.iter().filter_map(|a| match a {
        Action::Download { path, .. } | Action::DeleteLocal { path } => Some(old_name(path)),
        _ => None,
    });
    let there: BTreeSet<String> = there.map(|p| folded_form(&p)).collect();
    let changed = |path: &str| !there.is_empty() && there.contains(&folded_form(path));
    let mut left: BTreeMap<&str, Vec<&String>> = BTreeMap::new();
    for (path, hash) in base {
        let kept = |hash| (here.hash)(path) == Some(hash) && !changed(path);
        if hash != EMPTY && !kept(hash.as_str()) {
            left.entry(hash).or_default().push(path);
        }
    }
    // And those that wait, by their bytes: a new file, or one put over
    // another, that has them is that one.
    let mut waited: BTreeMap<&str, Vec<(&String, &Came)>> = BTreeMap::new();
    for (path, came) in was {
        let read = !came.hash.is_empty() && came.hash != EMPTY;
        if read && waits(came, path, base.get(path)) {
            waited.entry(&came.hash).or_default().push((path, came));
        }
    }
    // One gone from here comes back with its bytes, or with its name.
    let mut back: BTreeMap<String, Vec<(&String, &Came)>> = BTreeMap::new();
    for (path, came) in &gone {
        let name = folded_form(name_of(path));
        back.entry(name).or_default().push((path, came));
    }
    let beside = Beside::of(was, base);
    let folders = std::cell::OnceCell::new();
    let nobodys = |path: &str| {
        let folders = folders.get_or_init(|| folders_of(forms.keys()));
        let dir = folded_form(dir_of(path));
        !dir.is_empty() && !folders.contains(&dir)
    };
    let mut out = Sources::new();
    let (mut room, mut room_like) = (MOST_OF_ALL, MOST_OF_ALL);
    let mut say = |path: &str, sent_as: &str, over: Option<&String>, renamed: Option<&String>| {
        let hash = hash_here(path).unwrap_or_default().to_owned();
        let said = was.get(&old_name(path));
        let said = said.filter(|c| waits(c, &old_name(path), base_of(path)));
        let mut of = Vec::new();
        if over.is_none() && agreed(path).is_some() {
            of.push(as_it_was(path));
        }
        let same = left.get(hash.as_str()).into_iter().flatten();
        let same = same.filter(|p| ***p != old_name(path));
        let same = same.map(|p| ((*p).clone(), hash.clone()));
        let twins = waited.get(hash.as_str()).into_iter().flatten();
        let twins = twins.filter(|(p, _)| **p != old_name(path));
        let mut twins: Vec<(&String, &Came)> = twins.copied().collect();
        if over.is_none() && said.is_none() {
            let back = back.get(&folded_form(name_of(path))).into_iter().flatten();
            let back = back.filter(|(p, _)| twins.iter().all(|(t, _)| t != p));
            let back: Vec<(&String, &Came)> = back.copied().collect();
            twins.extend(back);
        }
        let mut named: HashSet<Was> = of.iter().cloned().collect();
        let before = said.into_iter().chain(twins.iter().map(|t| t.1));
        let before: Vec<&Came> = before.collect();
        // First seen beside files that wait: what is said of them is said of
        // it, whose folder may be the one that hid them.
        let near = beside.near(path, over.is_none() && said.is_none());
        let all_near = beside.near(path, over.is_none());
        let mut known = all_near.iter().flat_map(|n| &n.known);
        let beside_one = before.iter().any(|c| c.beside) || known.any(|p| **p != old_name(path));
        let since = before.iter().filter_map(|c| c.since);
        let since = since.chain(near.iter().filter_map(|n| n.since)).min();
        let all = before.iter().flat_map(|c| c.of.iter().cloned());
        of.extend(all.chain(same).filter(|w| named.insert(w.clone())));
        // One seen before those were touched is none of them; nor is one
        // edited in place.
        let fresh = agreed(path).is_some() || said.is_none_or(|c| c.hash != hash);
        let fresh = fresh && over.is_none();
        let strange = before.iter().any(|c| c.strange)
            || fresh && touched.strange
            || over.is_none() && said.is_none() && nobodys(path)
            || near.iter().any(|n| n.strange);
        let now = touched.all.iter().filter(|_| fresh && renamed.is_none());
        let near = near.iter().flat_map(|n| &n.all);
        let all = before.iter().flat_map(|c| &c.like).chain(near).chain(now);
        let all = all.filter(|w| named.insert((*w).clone()));
        let mut like: Vec<Was> = all.cloned().collect();
        // One written in while it waits was what it was.
        let itself = said.filter(|c| c.hash != hash);
        let itself = itself.map(|c| (old_name(path), c.hash.clone()));
        let names = said.into_iter().flat_map(|c| c.waited.iter().cloned());
        let names = names.chain(itself);
        let names = names.chain(twins.iter().flat_map(|(p, c)| all_it_was(p, c)));
        let now = touched.waited.iter().filter(|_| fresh);
        let (it, mut met) = ((old_name(path), hash.clone()), HashSet::new());
        let names = names.chain(now.cloned());
        let names = names.filter(|w| *w != it && met.insert(w.clone()));
        let mut waited: Vec<Was> = names.collect();
        if of.is_empty() && like.is_empty() && waited.is_empty() && over.is_some() {
            return;
        }
        if waited.len() > MOST {
            (like, waited) = (vec![too_many()], Vec::new());
        }
        for (all, room, most) in [
            (&mut of, &mut room, MOST),
            (&mut like, &mut room_like, MOST_LIKE),
        ] {
            if all.len() > most.min(*room) {
                *all = vec![too_many()];
            }
            *room = room.saturating_sub(all.len());
        }
        let over = over.cloned();
        let came = Came {
            hash,
            over,
            of,
            like,
            waited,
            strange,
            beside: beside_one,
            renamed: renamed.cloned(),
            gone: None,
            since,
        };
        out.insert(sent_as.to_owned(), came);
    };
    for a in actions {
        match a {
            Action::Upload { path, base } => say(path, path, base.as_ref(), None),
            // Not sent as a new file: kept for when it is written in before
            // it crosses, and for what is made beside it.
            Action::RenameRemote { from, to, .. } => say(to, to, None, Some(from)),
            // This side's file, sent as new under the copy's name.
            Action::Conflict { path, copy, .. } => {
                say(path, copy, None, None);
                say(path, path, base_of(path), None);
            }
            _ => {}
        }
    }
    for path in here.waiting {
        if agreed(path).is_none() {
            say(path, path, None, None);
        }
    }
    for (path, came) in &gone {
        out.entry(path.clone()).or_insert_with(|| came.clone());
    }
    out
}

/// The files that never crossed and are not here any more, each with what was
/// said of it: put over nothing now, and the oldest forgotten past
/// [`MOST_GONE`].
fn gone_from(was: &Sources, base: &BTreeMap<String, String>, here: Here<'_>) -> Sources {
    let next = was.values().filter_map(|c| c.gone).max().unwrap_or(0);
    let next = next.saturating_add(1);
    let gone = was.iter().filter(|(p, c)| {
        let waited = c.gone.is_some() || c.over.is_some() || waits(c, p, base.get(*p));
        waited && (here.hash)(p).is_none()
    });
    let gone = gone.map(|(p, c)| {
        let came = Came {
            over: None,
            renamed: None,
            gone: Some(c.gone.unwrap_or(next)),
            ..c.clone()
        };
        (p.clone(), came)
    });
    let mut gone: Sources = gone.collect();
    let more = gone.len().saturating_sub(MOST_GONE);
    if more > 0 {
        let mut by_age: Vec<(Option<u32>, String)> =
            gone.iter().map(|(p, c)| (c.gone, p.clone())).collect();
        by_age.sort_unstable();
        for (_, path) in by_age.into_iter().take(more) {
            gone.remove(&path);
        }
    }
    gone
}

/// What the files of one folder that wait may come from, together.
#[derive(Default)]
struct Near<'a> {
    /// Those that are one both sides had.
    known: Vec<&'a String>,
    all: Vec<Was>,
    named: HashSet<Was>,
    since: Option<i64>,
    strange: bool,
}

/// The new files that have not crossed, by their folders: those of each
/// (the first), and with them those of the folders in it.
struct Beside<'a>(BTreeMap<&'a str, Near<'a>>, BTreeMap<&'a str, Near<'a>>);

fn dir_of(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(dir, _)| dir)
}

fn name_of(path: &str) -> &str {
    path.rsplit_once('/').map_or(path, |(_, name)| name)
}

impl<'a> Beside<'a> {
    fn of(was: &'a Sources, base: &BTreeMap<String, String>) -> Self {
        let mut out = Self(BTreeMap::new(), BTreeMap::new());
        for (path, came) in was {
            // Of those gone, only a folder that may be a hidden one's.
            let left = came.gone.is_some() && !came.strange;
            if left || came.over.is_some() || !waits(came, path, base.get(path)) {
                continue;
            }
            let dir = dir_of(path);
            let add = |near: &mut Near<'a>| {
                near.strange |= came.strange;
                near.known.extend((!came.of.is_empty()).then_some(path));
                for w in came.of.iter().chain(&came.like) {
                    if near.named.insert(w.clone()) {
                        near.all.push(w.clone());
                    }
                }
                near.since = near.since.into_iter().chain(came.since).min();
            };
            if !dir.is_empty() {
                add(out.0.entry(dir).or_default());
            }
            let mut above = dir;
            while !above.is_empty() {
                add(out.1.entry(above).or_default());
                above = dir_of(above);
            }
        }
        out
    }

    /// Those in the folder of the file at `path` or in one within it, and
    /// those of each folder above; none, not `asked`.
    fn near(&self, path: &str, asked: bool) -> Vec<&Near<'a>> {
        let dir = dir_of(path);
        let mut out: Vec<&Near<'a>> = self.1.get(dir).filter(|_| asked).into_iter().collect();
        let mut above = dir_of(dir);
        while asked && !above.is_empty() {
            out.extend(self.0.get(above));
            above = dir_of(above);
        }
        out
    }
}

/// What a file that waits at `path` is and was.
fn all_it_was(path: &str, came: &Came) -> impl Iterator<Item = Was> {
    let it = (path.to_owned(), came.hash.clone());
    std::iter::once(it).chain(came.waited.iter().cloned())
}

/// Every folder the files `all` are in, those above each too.
fn folders_of<'a>(all: impl Iterator<Item = &'a String>) -> HashSet<String> {
    let mut out = HashSet::new();
    for path in all {
        let mut dir = dir_of(path);
        while !dir.is_empty() && out.insert(dir.to_owned()) {
            dir = dir_of(dir);
        }
    }
    out
}

/// What is said of the files `of` goes on where this device put them: what
/// was at `from`, a file or a folder, is at `to` on both sides now. Of those
/// themselves nothing is said any more.
pub fn now_at(of: &mut Sources, from: &str, to: &str) {
    let from = folded_form(from);
    let move_it = |path: &mut String| {
        let rest = folded_form(path).strip_prefix(&from).map(str::to_owned);
        if let Some(rest) = rest.filter(|r| r.is_empty() || r.starts_with('/')) {
            *path = format!("{to}{rest}");
        }
    };
    of.retain(|path, came| {
        let was_there = came.of.clone();
        let all = (came.of.iter_mut()).chain(&mut came.like);
        all.chain(&mut came.waited).for_each(|(p, _)| move_it(p));
        came.renamed.iter_mut().for_each(move_it);
        let mut each = came.of.iter().zip(&was_there);
        !each.any(|(now, was)| now.0 != was.0 && now.0 == *path)
    });
}

fn too_many() -> Was {
    (TOO_MANY.to_owned(), String::new())
}

/// What a new file may be of what was touched here.
#[derive(Default)]
struct Touched {
    all: Vec<Was>,
    /// What those that never crossed were ([`Came::waited`]), and whether one
    /// was in a strange folder.
    waited: Vec<Was>,
    strange: bool,
}

/// The files touched here since both sides last agreed: edited, renamed,
/// gone, or brought back by an edit; with those a file that never crossed may
/// come from, once it is gone from its name or other bytes are there. A
/// folder nothing was ever agreed on (a new computer, given a copy of it)
/// does not know what was.
fn touched(
    actions: &[Action],
    base: &BTreeMap<String, String>,
    here: Here<'_>,
    was: &Sources,
) -> Touched {
    let mut touched = Touched::default();
    if base.is_empty() {
        touched.all = vec![too_many()];
        return touched;
    }
    let forms: BTreeMap<String, (&String, &String)> =
        base.iter().map(|b| (folded_form(b.0), b)).collect();
    let moved: BTreeMap<&str, &str> = actions
        .iter()
        .filter_map(|a| match a {
            Action::RenameLocal { from, to } => Some((to.as_str(), from.as_str())),
            _ => None,
        })
        .collect();
    let mut named: HashSet<Was> = HashSet::new();
    // One moved or written over that waits since an earlier pass as it is now
    // was touched before it.
    let waits_since = |at: &str| {
        let came = was.get(at).filter(|c| waits(c, at, base.get(at)));
        came.is_some_and(|c| !c.hash.is_empty() && (here.hash)(at) == Some(c.hash.as_str()))
    };
    let out = &mut touched.all;
    for a in actions {
        let path = match a {
            Action::Upload { path: at, .. } if waits_since(at) => continue,
            // A copy that waits is no reason for the other to be gone.
            Action::RenameRemote { from, to, .. }
                if waits_since(to)
                    && was.get(to).and_then(|c| c.renamed.as_ref()) == Some(from) =>
            {
                continue;
            }
            Action::Upload { path, .. }
            | Action::Conflict { path, .. }
            | Action::Agree { path, .. }
            | Action::DeleteRemote { path, .. }
            | Action::RenameRemote { from: path, .. } => path.as_str(),
            // Gone here and changed there, which brings it back.
            Action::Download { path, .. } if (here.hash)(path).is_none() => path.as_str(),
            _ => continue,
        };
        let old = *moved.get(path).unwrap_or(&path);
        if let Some((_, hash)) = forms.get(&folded_form(old)) {
            let it = (old.to_owned(), (*hash).clone());
            if named.insert(it.clone()) {
                out.push(it);
            }
        }
    }
    for (path, came) in was {
        // Told on the pass it went.
        if came.gone.is_some() {
            continue;
        }
        let now = (here.hash)(path);
        if now != Some(came.hash.as_str()) && waits(came, path, base.get(path)) {
            let all = came.of.iter().chain(&came.like);
            out.extend(all.filter(|w| named.insert((*w).clone())).cloned());
            touched.waited.extend(all_it_was(path, came));
            touched.strange |= came.strange;
        }
    }
    touched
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

    /// The files touched on its pass, by name.
    fn like<'a>(of: &'a Sources, path: &str) -> Vec<&'a str> {
        of[path].like.iter().map(|w| w.0.as_str()).collect()
    }

    #[test]
    fn a_new_file_names_every_file_touched_on_its_pass() {
        let there = |path: &str| Action::Download {
            path: path.to_owned(),
            hash: "there".to_owned(),
        };
        let agreed = |path: &str, hash: Option<&str>| Action::Agree {
            path: path.to_owned(),
            hash: hash.map(str::to_owned),
        };
        let plan = [
            Action::RenameRemote {
                from: "renamed.md".to_owned(),
                to: "to.md".to_owned(),
                base: at("renamed.md").1,
            },
            agreed("gone on both.md", None),
            agreed("the same on both.md", Some("x")),
            there("gone here.md"),
            there("changed there.md"),
            there("New there.md"),
            up("back.md"),
            up("New.md"),
            Action::DeleteLocal {
                path: "gone there.md".to_owned(),
            },
            gone("map.png"),
            edit("edited.csv"),
        ];
        let from = [
            "renamed.md",
            "gone on both.md",
            "the same on both.md",
            "gone here.md",
            "changed there.md",
            "back.md",
            "gone there.md",
            "map.png",
            "edited.csv",
            "still.md",
        ];
        let files = [("changed there.md", "#changed there.md"), ("New.md", "n")];
        let of = said(&plan, &from, &files, &Sources::new());
        // Whatever kind of file each is, and whatever its name; not what only
        // the other side changed.
        let touched = [
            "renamed.md",
            "gone on both.md",
            "the same on both.md",
            "gone here.md",
            "back.md",
            "map.png",
            "edited.csv",
        ];
        assert!(of["New.md"].of.is_empty());
        assert_eq!(like(&of, "New.md"), touched);
        assert_eq!(of["New.md"].like[0], at("renamed.md"));
        // One brought back names itself, and the others.
        assert_eq!(of["back.md"].of, [at("back.md")]);
        assert_eq!(like(&of, "back.md").len(), touched.len() - 1);
        // With nothing touched, none.
        let of = said(&[up("New.md")], &from, &files, &Sources::new());
        assert!(of["New.md"].says_nothing());
    }

    /// A new computer, given a copy of the folder: what was touched there is
    /// not known.
    #[test]
    fn with_nothing_ever_agreed_on_it_is_not_known_what_was_touched() {
        let of = plain(&[up("New.md")], &[]);
        assert_eq!(of["New.md"].like, [too_many()]);
    }

    fn edit(path: &str) -> Action {
        Action::Upload {
            path: path.to_owned(),
            base: Some(at(path).1),
        }
    }

    /// The name it was put at was given another one by the table meanwhile:
    /// the pass follows that first, and sends the file under it.
    #[test]
    fn a_file_put_over_one_renamed_there_names_whose_bytes_it_has() {
        let went = Action::RenameLocal {
            from: "B.md".to_owned(),
            to: "C.md".to_owned(),
        };
        let sent = Action::Upload {
            path: "C.md".to_owned(),
            base: Some(at("B.md").1),
        };
        let both = Action::Conflict {
            path: "C.md".to_owned(),
            copy: "C (copy).md".to_owned(),
            hash: "#there".to_owned(),
        };
        let from = ["A.md", "B.md"];
        let files = [("B.md", "#A.md")];
        let of = said(
            &[went.clone(), sent.clone()],
            &from,
            &files,
            &Sources::new(),
        );
        assert_eq!(of["C.md"].of, [at("A.md")]);
        assert_eq!(of["C.md"].over, Some(at("B.md").1));
        let of = said(&[went.clone(), both], &from, &files, &Sources::new());
        assert!(is_another(&of, "C.md"));
        assert_eq!(of["C (copy).md"].of, [at("B.md"), at("A.md")]);
        // Its own, edited: it is that file.
        let files = [("B.md", "#B edited")];
        assert!(said(&[went, sent], &from, &files, &Sources::new()).is_empty());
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
        assert!(waits(&two["B.md"], "B.md", Some(&at("B.md").1)));
        assert!(!waits(&two["B.md"], "B.md", Some(&"#A.md".to_owned())));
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

    /// A copy made here while the table wrote in the file it is of, or
    /// deleted it: nobody has those bytes any more but the copy.
    #[test]
    fn a_copy_names_the_file_it_is_of_when_that_one_changed_there() {
        let files = [("A.md", "#A.md"), ("B.md", "#A.md")];
        let changed = Action::Download {
            path: "A.md".to_owned(),
            hash: "#there".to_owned(),
        };
        let deleted = Action::DeleteLocal {
            path: "A.md".to_owned(),
        };
        for there in [changed, deleted] {
            let of = said(&[there, up("B.md")], &["A.md"], &files, &Sources::new());
            assert_eq!(of["B.md"].of, [at("A.md")]);
        }
        let of = said(&[up("B.md")], &["A.md"], &files, &Sources::new());
        assert!(of["B.md"].says_nothing());
    }

    /// Not crossed yet: said again, and of nothing touched since. Gone from
    /// its name, or another there: any new file may be it.
    #[test]
    fn what_a_file_that_waits_came_from_is_any_new_ones_once_it_left_its_name() {
        let files = [("A.md", "a"), ("B.md", "b")];
        let one = said(
            &[edit("A.md"), up("B.md")],
            &["A.md"],
            &files,
            &Sources::new(),
        );
        assert_eq!(one["B.md"].like, [at("A.md")]);
        let from = ["A.md", "C.md"];
        let files = [("A.md", "a"), ("B.md", "b"), ("C.md", "c"), ("D.md", "d")];
        let two = said(&[up("B.md"), edit("C.md"), up("D.md")], &from, &files, &one);
        assert_eq!(like(&two, "B.md"), ["A.md"]);
        assert_eq!(like(&two, "D.md"), ["C.md"]);
        for (files, new) in [
            (vec![("D.md", "d")], vec!["D.md"]),
            // The hidden one has a third name, the players' version its.
            (
                vec![("B.md", "players'"), ("D.md", "b")],
                vec!["B.md", "D.md"],
            ),
        ] {
            let plan: Vec<Action> = new.iter().map(|p| up(p)).collect();
            let of = said(&plan, &["A.md"], &files, &one);
            for path in new {
                assert_eq!(like(&of, path), ["A.md"], "{path}");
            }
        }
    }

    /// A hidden note renamed waits, its old name another's and crossed; then
    /// it is put over an open one, or copied.
    #[test]
    fn one_that_waits_is_named_by_its_bytes_wherever_they_go() {
        let files = [("A.md", "players'"), ("W.md", "#A.md"), ("O.md", "#O.md")];
        let from = ["A.md", "O.md", "T.md"];
        let plan = [edit("A.md"), up("W.md"), gone("T.md")];
        let one = said(&plan, &from, &files, &Sources::new());
        assert_eq!(one["W.md"].of, [at("A.md")]);
        let from = BTreeMap::from([("A.md".to_owned(), "players'".to_owned()), at("O.md")]);
        let ask = |plan: &[Action], files: &[(&str, &str)]| {
            let files: BTreeMap<&str, &str> = files.iter().copied().collect();
            let here = Here {
                waiting: &[],
                hash: &|p| files.get(p).copied(),
            };
            came_of(plan, &from, here, &one)
        };
        let over = ask(&[edit("O.md")], &[("A.md", "players'"), ("O.md", "#A.md")]);
        assert_eq!(over["O.md"].of, [at("A.md")]);
        assert_eq!(like(&over, "O.md"), ["T.md"]);
        assert!(is_another(&over, "O.md"));
        // Beside one that waits still, too.
        let files = [("A.md", "players'"), ("W.md", "#A.md"), ("C.md", "#A.md")];
        let copy = ask(&[up("W.md"), up("C.md")], &files);
        assert_eq!(copy["C.md"].of, [at("A.md")]);
        // An open one edited is no other.
        let files = [("A.md", "players'"), ("W.md", "#A.md"), ("O.md", "o")];
        let of = ask(&[up("W.md"), edit("O.md")], &files);
        assert!(!of.contains_key("O.md"));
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
        // Two made apart: this one may be the one that went.
        let of = said(&plan, &["A.md"], &files, &Sources::new());
        assert!(!is_another(&of, "B.md") && may_be_another(&of, "B.md"));
        let of = said(&plan, &["A.md"], &[("B.md", "#A.md")], &Sources::new());
        assert!(is_another(&of, "B.md"));
        let of = said(&[both("B.md")], &["C.md"], &files, &Sources::new());
        assert!(!may_be_another(&of, "B.md"));
    }

    #[test]
    fn a_new_file_that_waits_is_remembered_with_what_went_before_it() {
        // `B?.md`, of a name the server refuses, waits while `A.md` goes.
        let here = Here {
            waiting: &["B?.md".to_owned()],
            hash: &|p| (p == "B?.md").then_some(""),
        };
        let from = base(&["A.md", "Z.md"]);
        let one = came_of(&[gone("A.md")], &from, here, &Sources::new());
        assert_eq!(like(&one, "B?.md"), ["A.md"]);
        // Its name put right on a later pass: it is what the other was.
        let two = said(&[up("B.md")], &["Z.md"], &[("B.md", "b")], &one);
        assert_eq!(like(&two, "B.md"), ["A.md"]);
        // Refused there: the next pass says the same of it, and not that it
        // may be what went since.
        let plan = [gone("C.md"), up("B.md"), up("D.md")];
        let files = [("B.md", "b"), ("D.md", "d")];
        let three = said(&plan, &["C.md", "Z.md"], &files, &two);
        assert_eq!(like(&three, "B.md"), ["A.md"]);
        assert_eq!(like(&three, "D.md"), ["C.md"]);
        // One that was new before anything went stays so, until its bytes
        // are others: it may be another file under its name.
        let files = [("Nova.md", "n")];
        let one = said(&[up("Nova.md")], &["C.md"], &files, &Sources::new());
        assert!(one["Nova.md"].says_nothing());
        let plan = [gone("C.md"), up("Nova.md")];
        let of = said(&plan, &["C.md"], &files, &one);
        assert!(of["Nova.md"].says_nothing());
        let of = said(&plan, &["C.md"], &[("Nova.md", "c")], &one);
        assert_eq!(like(&of, "Nova.md"), ["C.md"]);
    }

    #[test]
    fn a_conflicts_copy_names_whose_it_is() {
        let plan = [
            gone("A.md"),
            Action::Conflict {
                path: "B.md".to_owned(),
                copy: "B (conflict).md".to_owned(),
                hash: "r".to_owned(),
            },
        ];
        let of = plain(&plan, &["A.md"]);
        assert!(of["B (conflict).md"].of.is_empty());
        assert_eq!(like(&of, "B (conflict).md"), ["A.md"]);
        // `A.md` renamed over a file changed there: of both.
        let files = [("B.md", "#A.md")];
        let of = said(&plan, &["A.md", "B.md"], &files, &Sources::new());
        assert_eq!(of["B (conflict).md"].of, [at("B.md"), at("A.md")]);
    }

    /// A search and replace in the whole folder, and new files: past what is
    /// named, each says they are too many, never that it is of none.
    #[test]
    fn too_many_to_name_are_said_with_one_name_no_file_has() {
        assert!(!super::super::portable(TOO_MANY));
        for (n, all) in [(MOST_LIKE, 10), (MOST_LIKE + 1, 0)] {
            let names: Vec<String> = (0..n).map(|n| format!("{n:04}.md")).collect();
            let from: Vec<&str> = names.iter().map(String::as_str).collect();
            let mut plan: Vec<Action> = from.iter().map(|p| edit(p)).collect();
            plan.extend((0..20).map(|n| up(&format!("Z{n:02}.md"))));
            let of = plain(&plan, &from);
            assert_eq!(of.len(), 20);
            for (at, came) in of.values().enumerate() {
                if at < all {
                    assert_eq!(came.like.len(), n, "{at}");
                } else {
                    assert_eq!(came.like, [too_many()], "{at}");
                }
            }
        }
        // Of the same bytes, too.
        let names: Vec<String> = (0..=MOST).map(|n| format!("{n:04}.md")).collect();
        let from: BTreeMap<String, String> = names
            .iter()
            .map(|p| (p.clone(), "one".to_owned()))
            .collect();
        let here = Here {
            waiting: &[],
            hash: &|p| (p == "New.md").then_some("one"),
        };
        let of = came_of(&[up("New.md")], &from, here, &Sources::new());
        assert_eq!(of["New.md"].of, [too_many()]);
    }

    #[test]
    fn a_template_is_held_by_a_note_that_was_only_added_to() {
        let template = b"# Day\n\n## Morning\n\n## Night\n";
        for (text, held) in [
            ("# Day\n\n## Morning\n\nrain\n\n## Night\n", true),
            ("# Day\r\n## Morning\r\n## Night\r\nstars", true),
            ("# Day\n\n## Night\n\n## Morning\n", false),
            ("# The vampire\n", false),
        ] {
            assert_eq!(holds(text.as_bytes(), template), held, "{text}");
        }
        assert!(!holds(b"a", b"") && !holds(b"a", b" \n\n"));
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

    /// A new note in the folder of files that wait: what is said of them is
    /// said of it, and it was made as long ago as they were.
    #[test]
    fn a_new_file_beside_ones_that_wait_says_what_they_do() {
        let base = BTreeMap::from([at("outra.md")]);
        let waits = Came {
            hash: "h".to_owned(),
            of: vec![at("Mesa/x.md")],
            waited: Vec::new(),
            strange: false,
            since: Some(3),
            ..Came::default()
        };
        let was = Sources::from([("Fora/x.md".to_owned(), waits)]);
        let here = Here {
            waiting: &[],
            hash: &|p| Some(if p == "Fora/x.md" { "h" } else { "h2" }),
        };
        for (new, beside) in [
            ("Fora/novo.md", true),
            ("Fora/Dentro/novo.md", true),
            ("Longe/novo.md", false),
            ("novo.md", false),
        ] {
            let said = came_of(&[up(new)], &base, here, &was);
            let came = &said[new];
            assert_eq!(came.like == vec![at("Mesa/x.md")], beside, "{new}");
            assert_eq!(came.since, beside.then_some(3), "{new}");
        }
    }

    /// A folder renamed here, and there: what was said of its files is said
    /// of them at the new name, and nothing of the ones that only moved.
    #[test]
    fn what_is_said_of_files_follows_them() {
        let one = |of: &[&str], like: &[&str]| Came {
            of: of.iter().map(|p| at(p)).collect(),
            like: like.iter().map(|p| at(p)).collect(),
            waited: vec![at("Mesa/c.md")],
            ..Came::default()
        };
        let mut of = Sources::from([
            ("Nova/a.md".to_owned(), one(&["Mesa/a.md"], &[])),
            ("Nova/b.md".to_owned(), one(&["Mesa/a.md"], &["Mesas/x.md"])),
        ]);
        now_at(&mut of, "Mesa", "Nova");
        assert_eq!(of.len(), 1);
        let b = &of["Nova/b.md"];
        assert_eq!(b.of[0].0, "Nova/a.md");
        assert_eq!(b.like[0].0, "Mesas/x.md");
        assert_eq!(b.waited[0].0, "Nova/c.md");
    }

    /// One that did not cross and left the folder is what it was when it comes
    /// back, by its name or by its bytes, however many passes later; no other
    /// new file is.
    #[test]
    fn one_that_left_and_came_back_is_what_it_was() {
        let base = base(&["a.md"]);
        let pass = |now: &[(&str, &'static str)], was: &Sources| {
            let actions: Vec<Action> = now.iter().map(|(p, _)| up(p)).collect();
            let hash = |p: &str| match p {
                "a.md" => Some("#a.md"),
                _ => now.iter().find(|(at, _)| *at == p).map(|(_, h)| *h),
            };
            let here = Here {
                waiting: &[],
                hash: &hash,
            };
            came_of(&actions, &base, here, was)
        };
        let of = vec![at("S/x.md")];
        let kept = Came {
            hash: "#x".to_owned(),
            of: of.clone(),
            ..Came::default()
        };
        let was = Sources::from([("P/x.md".to_owned(), kept)]);
        let mut left = pass(&[], &was);
        assert_eq!(left["P/x.md"].gone, Some(1));
        // Of the pass it went on, any new file may be it; no more after it.
        assert_eq!(
            like(&pass(&[("new.md", "#new")], &was), "new.md"),
            ["S/x.md"]
        );
        for _ in 0..2 {
            left = pass(&[("new.md", "#new")], &left);
            assert!(left["new.md"].like.is_empty() && left["new.md"].of.is_empty());
        }
        for (path, hash, waited) in [
            ("P/x.md", "#x", false),
            ("P/x.md", "#edited", true),
            ("x.md", "#edited", true),
            ("Q/y.md", "#x", true),
        ] {
            let back = pass(&[(path, hash)], &left);
            assert_eq!(back[path].of, of, "{path} {hash}");
            let was = ("P/x.md".to_owned(), "#x".to_owned());
            assert_eq!(back[path].waited.contains(&was), waited, "{path} {hash}");
            assert_eq!(back[path].gone, None);
        }
        // The oldest are forgotten first.
        let many = |n: usize| (format!("{n:04}.md"), Came::default());
        let was: Sources = (0..MOST_GONE).map(many).chain(left).collect();
        let now = pass(&[], &was);
        assert_eq!(now.len(), MOST_GONE);
        assert!(!now.contains_key("P/x.md") && now.contains_key("0500.md"));
    }

    /// One renamed that the server does not let go is touched on the pass it
    /// was renamed on alone.
    #[test]
    fn one_that_waits_as_it_is_touches_nothing_new() {
        let base = base(&["S/x.md", "a.md"]);
        let moved = [Action::RenameRemote {
            from: "S/x.md".to_owned(),
            to: "G/x.md".to_owned(),
            base: at("S/x.md").1,
        }];
        let new = |p: &str| [moved.to_vec(), vec![up(p)]].concat();
        let hash = |p: &str| -> Option<&str> {
            match p {
                "G/x.md" => Some("#S/x.md"),
                "a.md" => Some("#a.md"),
                "S/x.md" => None,
                "Q/other.md" => Some("#other"),
                _ => Some("#new"),
            }
        };
        let here = Here {
            waiting: &[],
            hash: &hash,
        };
        let one = came_of(&moved, &base, here, &Sources::new());
        assert!(one["G/x.md"].strange && one["G/x.md"].of == [at("S/x.md")]);
        // Beside it, what may be hidden with it; elsewhere, a new folder.
        let two = came_of(&new("G/new.md"), &base, here, &one);
        assert!(two["G/new.md"].strange);
        assert_eq!(like(&two, "G/new.md"), ["S/x.md"]);
        let two = came_of(&new("R/new.md"), &base, here, &one);
        assert!(two["R/new.md"].like.is_empty());
        // On the very pass, it may be the same folder.
        let two = came_of(&new("R/new.md"), &base, here, &Sources::new());
        assert_eq!(like(&two, "R/new.md"), ["S/x.md"]);
        // A copy that waited beside the file it is of, which is gone now: the
        // two look like a rename, and the new one may be that file, written in.
        let copied = came_of(&[up("G/x.md")], &base, here, &Sources::new());
        let two = came_of(&new("R/new.md"), &base, here, &copied);
        assert_eq!(like(&two, "R/new.md"), ["S/x.md"]);
        let three = came_of(&new("Q/other.md"), &base, here, &two);
        assert!(three["Q/other.md"].like.is_empty());
    }
}
