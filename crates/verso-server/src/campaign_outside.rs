// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a table keeps of its files when they change outside Verso: renamed
//! or deleted on the server's disk, found by the watcher or the walk (the
//! audit of 2026-11-05; the maintainer, the same day: "pode seguir as
//! recomendações").
//!
//! A change made through the server has carried its access already, in its
//! own session (`shares::followed`): what is said here finds nothing left
//! to do for it. For the others, in the step that records them, before the
//! players are told:
//!
//! - a rename the walk is sure of — the one file gone and the one new file
//!   of the same bytes — carries the file's access along, as a move does
//!   (ADR 0113 K.2);
//! - any other new file is born hidden when a hidden one was touched by hand
//!   — changed, renamed, or gone — in the same step or in the minutes before
//!   ([`Remembered`]): it may be that one, renamed and edited, or have its
//!   words, and nothing here guesses that it is not. With none touched it
//!   follows its folder, as every new file does;
//! - a file gone otherwise takes the access it had of its own with it;
//! - a new file of the bytes of a file still in the table — a copy made by
//!   hand on the server's disk — takes that file's access (the maintainer,
//!   2026-11-06: "Cópia herda do original"): its set of its own, who sees
//!   and who edits; with none, the copy follows its folder, unless the
//!   original's own folder (or its table, closed) keeps it from more, then
//!   as the original. Of several originals of different access, each
//!   player is given the lowest level any of them gives (`copy_of`).
//!
//! Both sides of a rename are judged in one step when they can be: a
//! reconciliation that finds one side alone of a file with access of its
//! own walks the folder again first (`look_again`). When they still come
//! in two steps — on Windows a file is renamed by `link` then `unlink`, and
//! the old name can be read gone after the listing was taken, before the
//! new name was in it (2026-11-06) — the walk is not sure, and the new file
//! is born hidden: one no one wrote through Verso, a while after a file
//! kept from someone went. The
//! rename's middle, two names for one file, is a copy: the new name takes
//! the old one's access, and keeps it once the old name has gone.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use verso_service::lock;

use crate::access::{Level, NodeSet};
use crate::campaign;
use crate::campaign_came::{drawing_at, hides};
use crate::campaign_left;
use crate::db::{Known, Recorded};
use crate::state::Server;

/// Whether a reconciliation walks the folder again before it records what
/// it found (`gone`, `created`: path, hash, …), against what the log knew:
/// the listing it compared is as of the index's last walk, and a watcher's
/// batch may name one side of a rename outside Verso alone (seen on
/// Windows, 2026-11-06) — the old name of a file with access of its own,
/// read again once it was gone, while the new name is not listed yet; or
/// the new name, of the bytes of such a file the listing still names and
/// the log's quick key vouched for unread. Recorded so, the one is a
/// deletion that drops the access and the other a new file of its
/// folder's: shown to whom the old file was kept from. Walked again, both
/// sides are found in one step and `followed` carries the access or keeps
/// the file hidden. A window's own moves (`moved`) carried it already.
pub fn look_again(
    server: &Server,
    folder: &str,
    (known, gone): (&HashMap<String, Known>, &[(String, String)]),
    created: &[(String, String, i64, String)],
    moved: &HashMap<String, String>,
) -> bool {
    if gone.is_empty() && created.is_empty() {
        return false;
    }
    let Some(veil) = campaign::veil_of(server, folder) else {
        return false;
    };
    let window = |p: &str| moved.contains_key(p) || moved.values().any(|f| f == p);
    let kept = |p: &str| !window(p) && veil.own_set(p).is_some();
    if gone.iter().any(|(p, _)| kept(p)) {
        return true;
    }
    let new: HashSet<&str> = created
        .iter()
        .filter(|(p, _, _, _)| !known.contains_key(p) && !window(p) && veil.in_table(p))
        .map(|(_, hash, _, _)| hash.as_str())
        .collect();
    !new.is_empty()
        && known
            .iter()
            .any(|(p, k)| new.contains(k.hash.as_str()) && kept(p))
}

/// How long the bytes of a file kept from someone that went outside Verso
/// are remembered: past a rename's two steps — the watcher's next batch,
/// a device's next question, its five-minute scan.
pub(crate) const REMEMBERED: Duration = Duration::from_secs(10 * 60);

/// The most remembered per folder: the oldest go first.
const REMEMBERED_MOST: usize = 1024;

/// A hidden file touched by hand: its path, what kept it, and when.
type Touched = (String, Held, Instant);

/// The files kept from someone that went outside Verso and whose access
/// went with them, by folder: their bytes (hash), the set they had of
/// their own, and when. Only in memory: the two sides of a rename come
/// seconds apart, not across a restart.
///
/// And the new files kept hidden so, or given a copy's access, by folder,
/// with the set they were given, for a short while: on Windows the watcher
/// may record a window's write before the write's own step does (C3), and
/// a note written through Verso is then found, by nobody — its writer's
/// step gives it back its folder's access.
///
/// And every hidden file touched by hand, by folder, for as long: while one
/// is remembered, a new file found on the disk is born hidden.
#[derive(Default)]
pub struct Remembered {
    gone: Mutex<HashMap<String, Vec<Gone>>>,
    touched: Mutex<HashMap<String, Vec<Touched>>>,
    hid: Mutex<HashMap<String, Vec<Kept>>>,
    /// The new files made through Verso a moment ago, by folder, with their
    /// bytes (hash): the only ones a writer's step gives their folder's
    /// access back to. A file found hidden and then written in is not one.
    made: Mutex<HashMap<String, Vec<Made>>>,
    /// The files given a narrower access by another put over them, with the
    /// table as it was: whom to tell, once the step that found it is over.
    over: Mutex<HashMap<String, Vec<Over>>>,
}

/// A file another was put over, and the table before.
type Over = (String, Arc<campaign::Veil>);

/// How long a new file kept hidden (or given a copy's access) waits for
/// its writer's own step.
const WRITER_WITHIN: Duration = Duration::from_secs(30);

/// A new file's path, the set it was given, and when.
type Kept = (String, NodeSet, Instant);

/// A file made through Verso: its path, its bytes (hash), and when.
type Made = (String, String, Instant);

/// A file that went: its path (empty when the new files of the same step had
/// its bytes, or it is there with others, so that one of other bytes is not
/// it), its bytes (hash), the access it had, and when.
type Gone = ((String, String), Held, Instant);

/// The access a file had: its set, and the table it was in when that one was
/// closed to its players, outside which nobody had seen it.
#[derive(Clone, PartialEq)]
struct Held {
    set: NodeSet,
    shut: Option<String>,
}

impl Held {
    fn of(veil: &campaign::Veil, path: &str, set: NodeSet) -> Self {
        let table = veil.table(path).filter(|t| !t.open);
        Self {
            set,
            shut: table.map(|t| campaign::key(&t.root)),
        }
    }

    /// What it is to a new file at `to`.
    fn at(&self, veil: &campaign::Veil, to: &str) -> NodeSet {
        let here = veil.table(to).map(|t| campaign::key(&t.root));
        if self.shut.is_some() && self.shut != here {
            return NodeSet::default();
        }
        self.set.clone()
    }
}

impl Remembered {
    /// What `folder` remembers, the expired let go.
    fn of(&self, folder: &str) -> Vec<((String, String), Held)> {
        let mut all = lock(&self.gone);
        let Some(list) = all.get_mut(folder) else {
            return Vec::new();
        };
        list.retain(|(_, _, at)| at.elapsed() < REMEMBERED);
        let out = list
            .iter()
            .map(|(h, s, _)| (h.clone(), s.clone()))
            .collect();
        if list.is_empty() {
            all.remove(folder);
        }
        out
    }

    fn keep(&self, folder: &str, (path, hash): (&str, &str), held: Held) {
        let mut all = lock(&self.gone);
        let list = all.entry(folder.to_owned()).or_default();
        let which = (path.to_owned(), hash.to_owned());
        list.push((which, held, Instant::now()));
        if list.len() > REMEMBERED_MOST {
            let extra = list.len() - REMEMBERED_MOST;
            list.drain(..extra);
        }
    }

    /// The hidden file at `path`, kept from someone by `held`, was touched by
    /// hand. One of each folder and access says as much as all of them.
    fn touch(&self, folder: &str, path: &str, held: Held) {
        let dir = |p: &str| p.rsplit_once('/').map(|(dir, _)| dir.to_owned());
        let mut all = lock(&self.touched);
        let list = all.entry(folder.to_owned()).or_default();
        list.retain(|(p, h, _)| *h != held || dir(p) != dir(path));
        list.push((path.to_owned(), held, Instant::now()));
    }

    /// The hidden files touched by hand a short while ago.
    fn touched(&self, folder: &str) -> Vec<(String, Held)> {
        let mut all = lock(&self.touched);
        let Some(list) = all.get_mut(folder) else {
            return Vec::new();
        };
        list.retain(|(_, _, at)| at.elapsed() < REMEMBERED);
        list.iter()
            .map(|(p, s, _)| (p.clone(), s.clone()))
            .collect()
    }

    /// The bytes a hidden file had before it changed in place: they may come
    /// to another name on the next step. Never in the room of one that went.
    fn keep_replaced(&self, folder: &str, hash: &str, held: Held) {
        let full = |list: &Vec<Gone>| list.len() >= REMEMBERED_MOST;
        if !lock(&self.gone).get(folder).is_some_and(full) {
            self.keep(folder, ("", hash), held);
        }
    }

    fn hidden(&self, folder: &str, path: &str, set: NodeSet) {
        let mut all = lock(&self.hid);
        let list = all.entry(folder.to_owned()).or_default();
        list.retain(|(_, _, at)| at.elapsed() < WRITER_WITHIN);
        list.push((path.to_owned(), set, Instant::now()));
        if list.len() > REMEMBERED_MOST {
            let extra = list.len() - REMEMBERED_MOST;
            list.drain(..extra);
        }
    }

    /// The new file at `path`, of the bytes `hash`, was made through Verso.
    pub(crate) fn made(&self, folder: &str, path: &str, hash: &str) {
        let mut all = lock(&self.made);
        let list = all.entry(folder.to_owned()).or_default();
        list.retain(|(p, _, at)| p != path && at.elapsed() < WRITER_WITHIN);
        list.push((path.to_owned(), hash.to_owned(), Instant::now()));
        if list.len() > REMEMBERED_MOST {
            let extra = list.len() - REMEMBERED_MOST;
            list.drain(..extra);
        }
    }

    /// Those of `written` that were made through Verso with the bytes they
    /// have (`now`), and kept hidden (or given a copy's access) by another
    /// step since, with the set they were given, let go.
    fn written<'a>(
        &self,
        folder: &str,
        written: &HashSet<&'a str>,
        now: impl Fn(&str) -> Option<&'a str>,
    ) -> Vec<(&'a str, NodeSet)> {
        let made = {
            let mut all = lock(&self.made);
            let Some(list) = all.get_mut(folder) else {
                return Vec::new();
            };
            let its =
                |(p, h, at): &Made| at.elapsed() < WRITER_WITHIN && now(p) == Some(h.as_str());
            let made: HashSet<&'a str> = written
                .iter()
                .filter(|w| list.iter().any(|m| m.0 == **w && its(m)))
                .copied()
                .collect();
            list.retain(|(p, _, at)| at.elapsed() < WRITER_WITHIN && !written.contains(p.as_str()));
            if list.is_empty() {
                all.remove(folder);
            }
            made
        };
        let mut all = lock(&self.hid);
        let Some(list) = all.get_mut(folder) else {
            return Vec::new();
        };
        list.retain(|(_, _, at)| at.elapsed() < WRITER_WITHIN);
        let out: Vec<(&str, NodeSet)> = made
            .iter()
            .filter_map(|w| {
                list.iter()
                    .find(|(p, _, _)| p == *w)
                    .map(|(_, s, _)| (*w, s.clone()))
            })
            .collect();
        list.retain(|(p, _, _)| !out.iter().any(|(w, _)| w == p));
        if list.is_empty() {
            all.remove(folder);
        }
        out
    }
}

/// `changes` (as `sync::record_changes` is about to record them), what
/// went (`gone`, path and hash), the paths the caller wrote through Verso
/// (`written`, carried in its own session), what the log knew, and the
/// window's own moves (`moved`, new path → old, carried already).
pub fn followed(
    server: &Server,
    (folder, key): (&str, &str),
    (changes, gone, written): (&[Recorded], &[(String, String)], &HashSet<&str>),
    (known, moved): (&HashMap<String, Known>, &HashMap<String, String>),
) {
    if campaign::veil_of(server, folder).is_none() {
        return;
    }
    // A table's own folder renamed: the table first, then the rest as if it
    // had been there.
    let went = server.campaigns.gone_outside.of(folder).into_iter();
    let went: Vec<(String, String)> = went.map(|(of, _)| of).collect();
    let found = (changes, gone, written);
    let step = campaign_left::renamed_by_hand(server, (folder, key), found, known, &went);
    let (changes, gone, known) = match &step {
        Some((changes, gone, known)) => (&changes[..], &gone[..], known),
        None => (changes, gone, known),
    };
    let Some(veil) = campaign::veil_of(server, folder) else {
        return;
    };
    let mut changed = false;
    // A file kept hidden here a moment ago, or given a copy's access, that
    // its writer's step names: made through Verso, it follows its folder
    // as every new note does — unless its access was changed since. One moved
    // here by hand and then written in a window keeps what it was given.
    if !written.is_empty() {
        let now = |path: &str| {
            let step = changes.iter().find(|(p, _, _)| p == path);
            match step {
                Some((_, bytes, _)) => bytes.as_ref().map(|(hash, _, _)| hash.as_str()),
                None => known.get(path).map(|k| k.hash.as_str()),
            }
        };
        for (path, given) in (server.campaigns.gone_outside).written(folder, written, now) {
            if veil
                .own_set(path)
                .is_some_and(|s| s.normalized() == given.clone().normalized())
            {
                match server.db.access_follow(folder, path) {
                    Ok(()) => changed = true,
                    Err(e) => crate::log::warn(&format!("a written file follows its folder: {e}")),
                }
            }
        }
    }
    // The new files, with their bytes and the file gone they were paired
    // with; a file the log knew changed in place.
    let new: Vec<(&str, &str, Option<&str>)> = changes
        .iter()
        .filter(|(path, _, _)| !known.contains_key(path) && !moved.contains_key(path))
        .filter_map(|(path, bytes, from)| {
            bytes
                .as_ref()
                .map(|(hash, _, _)| (path.as_str(), hash.as_str(), from.as_deref()))
        })
        .collect();
    let mut gone_of: HashMap<&str, Vec<&str>> = HashMap::new();
    for (path, hash) in gone {
        gone_of.entry(hash).or_default().push(path);
    }
    let mut new_of: HashMap<&str, usize> = HashMap::new();
    for (_, hash, _) in &new {
        *new_of.entry(hash).or_default() += 1;
    }
    // A new file found, not written: it may be the other side of a rename
    // whose first was recorded already, or is not yet.
    let found: Vec<&str> = new
        .iter()
        .filter(|(path, _, _)| !written.contains(path) && veil.in_table(path))
        .map(|(_, hash, _)| *hash)
        .collect();
    let remembered = if found.is_empty() {
        Vec::new()
    } else {
        server.campaigns.gone_outside.of(folder)
    };
    // The files still there of a found file's bytes: its originals.
    let went: HashSet<&str> = gone.iter().map(|(p, _)| p.as_str()).collect();
    let mut still_of: HashMap<&str, Vec<&str>> = HashMap::new();
    if !found.is_empty() {
        for (path, k) in known {
            if found.contains(&k.hash.as_str()) && !went.contains(path.as_str()) {
                still_of.entry(&k.hash).or_default().push(path);
            }
        }
    }
    let sure = |hash: &str| {
        new_of.get(hash) == Some(&1) && gone_of.get(hash).is_some_and(|o| o.len() == 1)
    };
    let found_again = |hash: &str| {
        let gone = gone_of.get(hash).map_or(0, Vec::len);
        new_of.get(hash).is_some_and(|n| *n >= gone)
    };
    let covered = |p: &str| {
        veil.in_table(p)
            && (campaign::note_like(p) || veil.own_set(p).is_some() || veil.inherits(p))
    };
    // Those changed in place: another file may have been put over one.
    let edited: Vec<(&str, &str, &str)> = changes
        .iter()
        .filter(|(path, _, _)| !written.contains(path.as_str()) && veil.in_table(path))
        .filter_map(|(path, now, _)| {
            let (was, (hash, _, _)) = (known.get(path)?, now.as_ref()?);
            (was.hash != *hash).then_some((path.as_str(), was.hash.as_str(), hash.as_str()))
        })
        .collect();
    if !edited.is_empty() {
        let mut of: HashMap<&str, Vec<&str>> = HashMap::new();
        for (path, k) in known {
            of.entry(&k.hash).or_default().push(path);
        }
        for (path, _, hash) in &edited {
            let others = of.get(hash).map_or(&[][..], Vec::as_slice);
            if let Some(set) = put_over(server, (folder, key), &veil, (path, hash), others) {
                match server.db.access_put(folder, path, set) {
                    Ok(()) => {
                        changed = true;
                        let mut over = lock(&server.campaigns.gone_outside.over);
                        let all = over.entry(folder.to_owned()).or_default();
                        all.push(((*path).to_owned(), Arc::clone(&veil)));
                    }
                    Err(e) => crate::log::warn(&format!("narrowing a file's access: {e}")),
                }
            }
        }
    }
    // The hidden files touched by hand: a new one may be any, or have its
    // words.
    let shut = |p: &str| veil.table(p).is_some_and(|t| !t.open);
    let hidden = |p: &str| covered(p) && (hides(&veil.effective_set(p)) || shut(p));
    let left = went.iter().copied().filter(|p| !written.contains(p));
    let changed_there = edited.iter().map(|(p, _, _)| *p);
    for path in left.chain(changed_there).filter(|p| hidden(p)) {
        let held = Held::of(&veil, path, veil.effective_set(path));
        (server.campaigns.gone_outside).touch(folder, path, held);
    }
    let touched = if found.is_empty() {
        Vec::new()
    } else {
        server.campaigns.gone_outside.touched(folder)
    };
    // And one whose folder hid it, in another folder: that folder renamed
    // (`campaign_folders`).
    let mut moves: Vec<(Option<&str>, &str)> = Vec::new();
    let mut carried: Vec<&str> = Vec::new();
    // Its files keep their names in it, whatever each says now.
    let leaf = |p: &str| p.rsplit_once('/').map_or(p, |(_, name)| name).to_owned();
    let mut named: HashMap<String, Vec<&str>> = HashMap::new();
    for path in went.iter().filter(|p| !written.contains(*p)) {
        named.entry(leaf(path)).or_default().push(path);
    }
    // Nor is it said that the folder was renamed in the step its file went.
    for ((path, _), _) in remembered.iter().filter(|((p, _), _)| !p.is_empty()) {
        named.entry(leaf(path)).or_default().push(path);
    }
    for (path, hash, from) in &new {
        if !veil.in_table(path) {
            continue;
        }
        if !written.contains(path) {
            let olds = named.get(&leaf(path)).into_iter().flatten();
            moves.extend(olds.map(|old| (Some(*old), *path)));
        }
        let olds = gone_of.get(hash).map_or(&[][..], Vec::as_slice);
        if let (true, Some(from)) = (sure(hash), from) {
            carried.push(from);
            changed |= carry(server, folder, &veil, (from, path));
            moves.push((Some(from), path));
            continue;
        }
        // Its name in another case or form, and edited: the same file, whose
        // access goes to the name as it is written now.
        let own = veil.own_set(path).is_some();
        let respelled = own.then(|| {
            let at = campaign::key(path);
            let mut gone = gone.iter().map(|(p, _)| p.as_str());
            gone.find(|p| p != path && campaign::key(p) == at)
        });
        match respelled.flatten() {
            Some(was) => match server.db.campaign_restored(folder, was, path) {
                Ok(n) => {
                    changed |= n > 0;
                    carried.push(was);
                }
                Err(e) => crate::log::warn(&format!("keeping a file's access: {e}")),
            },
            None if own => continue,
            None => {}
        }
        // Not sure which: hidden, when it may be a file kept from someone —
        // one gone in this step, or (found, not written) gone a while ago.
        // Found, not written, of the bytes of a file still there: a copy,
        // with its original's access.
        let would = veil.effective_set(path);
        // An attachment no set covers is seen where a note shows it (K.3).
        let seen = if campaign::note_like(path) || veil.inherits(path) {
            would.clone()
        } else {
            NodeSet {
                whole: Level::See,
                ..NodeSet::default()
            }
        };
        let kept = |s: &NodeSet| narrower(s, &seen);
        // Those of its bytes that went, one of which it is: hidden by its
        // folder counts too, but for what was written through Verso, which
        // carried it.
        let was = |o: &&&str| match veil.own_set(o) {
            _ if veil.shut_from(o, path) && !written.contains(path) => true,
            Some(set) => kept(&set),
            None => covered(o) && !written.contains(path) && kept(&veil.effective_set(o)),
        };
        let hid: Vec<&str> = olds.iter().filter(was).copied().collect();
        let mut set = (!hid.is_empty()).then(NodeSet::default);
        moves.extend(hid.iter().map(|o| (Some(*o), *path)));
        if set.is_none() && !written.contains(path) {
            // What it was made from, by its name: still there, or gone.
            let of = verso_core::sync::made_of(path);
            let twin = crate::campaign_came::duplicate_of(path);
            let is_there = |o: &String| known.contains_key(o) && !went.contains(o.as_str());
            let made = crate::campaign_came::made_out_of(path, |at| {
                let asked = at.to_owned();
                let drawing = move |ws: &mut verso_core::Workspace| Ok(drawing_at(ws, &asked));
                known.contains_key(at) && server.service.with_key(key, drawing).unwrap_or(true)
            });
            let sources: Vec<&str> = [&of, &twin]
                .into_iter()
                .flatten()
                .chain(&made)
                .filter(|o| is_there(o))
                .map(String::as_str)
                .chain(still_of.get(hash).into_iter().flatten().copied())
                .collect();
            let those = touched.iter().filter(|(_, h)| kept(&h.at(&veil, path)));
            let those: Vec<&str> = those.map(|(p, _)| p.as_str()).collect();
            moves.extend(those.iter().map(|was| (Some(*was), *path)));
            let gone_before = |((_, h), held): &(_, Held)| h == hash && kept(&held.at(&veil, path));
            set = if remembered.iter().any(gone_before)
                || !those.is_empty()
                || of.as_ref().is_some_and(|o| !is_there(o))
            {
                Some(NodeSet::default())
            } else {
                copy_of(&veil, path, &sources, &would)
            };
            // Taken back out of the bin by hand, or a copy of one there.
            // Or of the bytes of one written over since.
            let mut binned =
                crate::campaign_came::kept_by_the_bin(server, folder, (&veil, path), hash);
            binned.extend(crate::campaign_came::kept_once(
                server,
                (folder, key),
                (&veil, path),
                hash,
            ));
            if binned.iter().any(kept) {
                let of = set.unwrap_or(seen);
                set = Some(binned.iter().fold(of, |a, b| lowest(&a, b)));
            }
        }
        // One that had a set keeps it, or a narrower one.
        let set = set.map(|set| if own { lowest(&set, &would) } else { set });
        if let Some(set) = set {
            match server.db.access_put(folder, path, set.clone()) {
                Ok(()) => {
                    changed = true;
                    if !written.contains(path) {
                        server.campaigns.gone_outside.hidden(folder, path, set);
                    }
                }
                Err(e) => crate::log::warn(&format!("keeping a file's access: {e}")),
            }
        }
    }
    for (path, was, _) in edited.iter().filter(|(path, _, _)| hidden(path)) {
        let held = Held::of(&veil, path, veil.effective_set(path));
        (server.campaigns.gone_outside).keep_replaced(folder, was, held);
    }
    // What went and was not carried takes its access with it; its bytes
    // are remembered, for a new file of them a later step finds.
    for (path, hash) in gone {
        if carried.contains(&path.as_str()) {
            continue;
        }
        let own = veil.own_set(path);
        // One hidden by its folder too, unless it went through Verso, which
        // carried what it followed.
        let followed = || {
            let set = Some(veil.effective_set(path));
            set.filter(|s| {
                covered(path) && !written.contains(path.as_str()) && (hides(s) || shut(path))
            })
        };
        let Some(set) = own.clone().or_else(followed) else {
            continue;
        };
        let at = if found_again(hash) { "" } else { path };
        let held = Held::of(&veil, path, set);
        (server.campaigns.gone_outside).keep(folder, (at, hash), held);
        if own.is_none() {
            continue;
        }
        match server.db.campaign_unbinned(folder, path) {
            Ok(n) => changed |= n > 0,
            Err(e) => crate::log::warn(&format!("dropping a gone file's access: {e}")),
        }
    }
    if changed {
        campaign::forget(server, folder);
    }
    crate::campaign_folders::follow_but(server, folder, moves, &went);
}

/// The bytes of the file at `path` now, few enough to compare.
fn text_at(server: &Server, key: &str, path: &str) -> Option<Vec<u8>> {
    let at = path.to_owned();
    let read = server.service.with_key(key, move |ws| {
        let small = ws.file_len(&at).is_some_and(|n| n <= crate::alike::MOST);
        Ok(small.then(|| ws.read_file(&at).ok()).flatten())
    });
    read.ok().flatten()
}

/// The narrower access of the file at `path`, whose bytes now (`hash`) are
/// those the log knew at `others`, or of a file that went a while ago, or
/// into the bin: a hidden file moved or copied over it by hand. None, it
/// keeps what it has. An empty file, or one that says nothing, is a copy of
/// nothing.
fn put_over(
    server: &Server,
    (folder, key): (&str, &str),
    veil: &campaign::Veil,
    (path, hash): (&str, &str),
    others: &[&str],
) -> Option<NodeSet> {
    let others: Vec<&str> = others.iter().copied().filter(|p| *p != path).collect();
    let mut went = crate::campaign_came::kept_by_the_bin(server, folder, (veil, path), hash);
    went.extend(crate::campaign_came::kept_once(
        server,
        (folder, key),
        (veil, path),
        hash,
    ));
    let remembered = server.campaigns.gone_outside.of(folder).into_iter();
    went.extend(
        remembered
            .filter(|((_, h), _)| h == hash)
            .map(|(_, held)| held.at(veil, path)),
    );
    if others.is_empty() && went.is_empty() {
        return None;
    }
    let would = if campaign::note_like(path) || veil.own_set(path).is_some() || veil.inherits(path)
    {
        veil.effective_set(path)
    } else {
        NodeSet {
            whole: Level::See,
            ..NodeSet::default()
        }
    };
    let set = copy_of(veil, path, &others, &would).unwrap_or_else(|| would.clone());
    let set = went.iter().fold(lowest(&set, &would), |a, b| lowest(&a, b));
    if !narrower(&set, &would) {
        return None;
    }
    let text = text_at(server, key, path);
    if text.is_some_and(|b| crate::alike::blank(path, &b)) {
        return None;
    }
    crate::log::line(
        "INFO",
        &format!("a file hidden from someone was put over another by hand in {folder}"),
    );
    Some(set)
}

/// The files of a table that were judged before a room reads them, each with
/// the revision it had then; `None`, one that was not there to be judged.
pub type Judged = HashMap<String, Option<String>>;

/// Before anyone in a room hears of what changed on the disk (`changed`):
/// a hidden file put over an open one takes that one from who may not see
/// it, who leaves its room. What was judged: a room takes in no other
/// (`collab::changed_outside`), for a file may change again meanwhile.
pub fn before_the_rooms(server: &Server, key: &str, changed: &[String]) -> Judged {
    let mut judged = Judged::new();
    let folder = verso_service::lock(&server.keys).get(key).cloned();
    let Some(folder) = folder else {
        return judged;
    };
    // What a window's own step found already, before the watcher came.
    tell(server, &folder, key);
    let Some(veil) = campaign::veil_of(server, &folder) else {
        return judged;
    };
    for path in changed.iter().filter(|p| veil.in_table(p)) {
        judged.insert(path.clone(), None);
        // The others are told apart by the folder's step, which reads them
        // once.
        if server.rooms.get(key, path).is_none() {
            continue;
        }
        let at = path.clone();
        let read = move |ws: &mut verso_core::Workspace| Ok(ws.hash_with_revision(&at)?);
        // One that is gone, or cannot be read: the room does not read it
        // either.
        let Ok(now) = server.service.with_key(key, read) else {
            continue;
        };
        judged.insert(path.clone(), Some(now.revision));
        let hash = now.hash;
        let Ok(Some(known)) = server.db.known(&folder, path) else {
            continue;
        };
        if hash == known.hash {
            continue;
        }
        let others = server.db.paths_of(&folder, &hash).unwrap_or_default();
        let others: Vec<&str> = others.iter().map(String::as_str).collect();
        let given = put_over(server, (&folder, key), &veil, (path, &hash), &others);
        let Some(set) = given else {
            continue;
        };
        if let Err(e) = server.db.access_put(&folder, path, set) {
            crate::log::warn(&format!("narrowing a file's access: {e}"));
            continue;
        }
        campaign::forget(server, &folder);
        #[cfg(test)]
        crate::pause::at("outside-narrowed", &folder);
        crate::access_cmds::narrowed(server, (&folder, key), Some(Arc::clone(&veil)), path);
    }
    // And what another step found while these were read.
    tell(server, &folder, key);
    #[cfg(test)]
    crate::pause::at("outside-judged", &folder);
    judged
}

/// Who lost a file another was put over is told, the step that found it over
/// and the folder's lock free.
pub fn tell(server: &Server, folder: &str, key: &str) {
    let all = lock(&server.campaigns.gone_outside.over).remove(folder);
    for (path, before) in all.into_iter().flatten() {
        #[cfg(test)]
        crate::pause::at("outside-narrowed", folder);
        crate::access_cmds::narrowed(server, (folder, key), Some(before), &path);
    }
}

/// `from` renamed to `to` outside Verso: `to` keeps the access `from` had,
/// its own or the one it followed, unless `to` has a set of its own already
/// (a change through the server carried it). Whether anything was written.
fn carry(server: &Server, folder: &str, veil: &campaign::Veil, (from, to): (&str, &str)) -> bool {
    if veil.own_set(to).is_some() {
        return false;
    }
    // Taken out of a table before, what it had waited with it.
    if !veil.in_table(from) {
        let waited = veil.set_aside(from).filter(|_| veil.in_table(to));
        return waited.is_some_and(|set| server.db.access_put(folder, to, set).is_ok());
    }
    // Out of a closed table, where nobody saw it.
    if veil.shut_from(from, to) {
        let gone = server.db.campaign_unbinned(folder, from);
        return gone
            .and_then(|_| server.db.access_put(folder, to, NodeSet::default()))
            .is_ok();
    }
    if veil.own_set(from).is_some() {
        return server
            .db
            .campaign_restored(folder, from, to)
            .is_ok_and(|n| n > 0);
    }
    match veil.inherited_set(from) {
        Some(set) if set != veil.effective_set(to) => server.db.access_put(folder, to, set).is_ok(),
        _ => false,
    }
}

/// The access a copy at `to` of `originals` (files still in a table, of
/// the copy's bytes) takes, where it would follow `would` from its folder
/// (the maintainer, 2026-11-06: "Cópia herda do original"). An original
/// with a set of its own gives it, whatever the copy's folder; one with
/// none gives what it follows, where narrower than `would` — the copy
/// otherwise follows its folder; an original in another table, closed,
/// gives hidden. Of several, each player has the lowest level any gives,
/// the whole table too: the narrowest. `None`: the copy follows its folder.
fn copy_of(
    veil: &campaign::Veil,
    to: &str,
    originals: &[&str],
    would: &NodeSet,
) -> Option<NodeSet> {
    let table = veil.table(to).map(|t| t.root.as_str());
    let mut own = false;
    let mut most: Option<NodeSet> = None;
    for o in originals {
        let Some(t) = veil.table(o) else {
            continue;
        };
        let set = if !t.open && table != Some(t.root.as_str()) {
            own = true;
            NodeSet::default()
        } else if let Some(set) = veil.own_set(o) {
            own = true;
            set
        } else {
            lowest(&veil.effective_set(o), would)
        };
        most = Some(match most {
            Some(m) => lowest(&m, &set),
            None => set,
        });
    }
    let set = most?.normalized();
    (own || set != would.clone().normalized()).then_some(set)
}

/// For each player and the whole table, the lower level of `a` and `b`.
pub(crate) fn lowest(a: &NodeSet, b: &NodeSet) -> NodeSet {
    let rows = a
        .rows
        .keys()
        .chain(b.rows.keys())
        .map(|who| (who.clone(), a.of(who).min(b.of(who))))
        .collect();
    NodeSet {
        whole: a.whole.min(b.whole),
        rows,
    }
    .normalized()
}

/// Whether `a` keeps someone from more than `b` does: a lower level for the
/// whole table, or for any player either names.
pub(crate) fn narrower(a: &NodeSet, b: &NodeSet) -> bool {
    a.whole < b.whole
        || a.rows
            .keys()
            .chain(b.rows.keys())
            .any(|who| a.of(who) < b.of(who))
}
