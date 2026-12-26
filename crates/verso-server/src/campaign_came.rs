// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The access a new file is born with, when it may be a file the table had
//! under another name, or is a copy of one (ADR 0113 K.2, as built
//! 2026-12-25).
//!
//! A table keeps a file's access by its path. Some new files are an older
//! one: renamed and edited before a pass, which sync can only tell as a
//! deletion and a new file (ADR 0079 item 10); a conflict's copy; a past
//! version; and a file deleted here that an edit made there, or a hand,
//! brings back. Each followed its folder, so a hidden note came out in the
//! open under its new name (found by the rehearsal of the jump from beta.4,
//! 2026-12-25).
//!
//! What a new file may come from is told four ways:
//!
//! - the device names the files (`verso_core::sync::came_of`), each by its
//!   path and its bytes: what the new one is by its name or its bytes (`of`),
//!   and **every file touched there on the same pass** (`like`). Nothing is
//!   guessed of which it is, nor of whose words are in it: one hidden file
//!   touched hides every new one of the pass, for the game master to show.
//!   So does one the server can find nowhere — not in the folder, not in its
//!   bin, not renamed by its log;
//! - a conflict's copy, a past version's and a file put back beside another
//!   say it in their own name, whatever the device's version, a window's
//!   *Keep both* too; found nowhere, hidden as well;
//! - the bin keeps a file deleted at that very path; or one was renamed away
//!   from it, and the new one reads like it (*Save again* in a window that
//!   missed the rename);
//! - a copy made on purpose, by a device or a window (*Duplicate*): the name
//!   a duplicate gets, its own or its folder's, and those the window gives
//!   what it makes of a file ([`made_out_of`]); the bytes of a file with an
//!   access of its own, or of its very name; and, with no file of those
//!   bytes there any more, of one the bin keeps. *Duplicate* of a hidden
//!   note, in a folder the players see, was open to them ("Cópia herda do
//!   original", the maintainer, 2026-11-06). A file with no word in it is a
//!   copy of nothing.
//!
//! Which file a name was is told by the bytes it had, in the folder's log:
//! a name may have been more than one's. Where the log does not know them,
//! every file that had the name counts; where it does and that very file is
//! nowhere now, it is a file nobody knows.
//!
//! The new file takes the narrowest access of them all, never a wider one
//! than its folder gives. Written before the file is: nobody reads it first
//! under its folder's access. A file put over another one (a hidden note
//! renamed to an open one's name, or copied over it, away from the server)
//! narrows that one's, as a move carries its access.
//!
//! A player who makes the file keeps what the folder gives them of it, and
//! is told nothing: a file kept from them is to this as one that does not
//! exist, so that no answer about their own file says there is another. A
//! co-game-master sees the table whole: every file of it counts.

use std::cell::{OnceCell, RefCell};
use std::collections::{HashMap, HashSet};

use serde_json::Value;
use verso_contract::ContractError;
use verso_core::Workspace;
use verso_core::history::Listing;
use verso_core::sync::{Was, folded, folded_form};
use verso_service::OpError;

use crate::access::{Level, NodeSet};
use crate::alike::Pieces;
use crate::campaign::{self, Veil, note_like};
use crate::campaign_outside::{lowest, narrower};
use crate::state::Server;

mod look;

pub(crate) use look::hides;
use look::{FOLLOWED, From, Had, Kept, Look, of_bin};

/// What a new file is given of its own before it is written.
#[derive(Debug, PartialEq, Eq)]
pub struct Born {
    /// None: it follows its folder.
    set: Option<NodeSet>,
    secret_name: bool,
    /// Of a file put over another: the set that one had of its own, and
    /// whether its name was secret.
    over: Option<(Option<NodeSet>, bool)>,
    /// Where the hidden files it may be are, and were: the new one's folder
    /// may be that one renamed. None: one nobody knows.
    was: Vec<Option<String>>,
}

/// The file a duplicate at `path` is of, by the name it gets: `Barão
/// cópia.md` of Verso and the Finder, `Barão - Copy (2).md` of Windows,
/// `Barão (copy 2).md` of a Linux desktop.
pub(crate) fn duplicate_of(path: &str) -> Option<String> {
    // The Finder may write its accents apart.
    let composed = folded_form(path);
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
    let stem = stem.strip_suffix(')').unwrap_or(stem);
    let of = [
        " - cópia",
        " - copy",
        " (cópia",
        " (copy",
        " cópia",
        " copy",
    ]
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

/// Where the file at `path` was, for each folder above it that has a
/// duplicate's name: `Segredos cópia/Barão.md` is of `Segredos/Barão.md`.
fn duplicates_above(path: &str) -> Vec<String> {
    let path = folded_form(path);
    let ends = path.match_indices('/').map(|(at, _)| at);
    ends.filter_map(|at| Some(format!("{}{}", duplicate_of(&path[..at])?, &path[at..])))
        .collect()
}

/// The files the one at `path` may be a copy of, by the name it has, a copy's
/// copy too: a duplicate, a conflict's, a past version's or one put back
/// beside another, or in a folder that is one.
fn copy_of(path: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut next = vec![folded_form(path)];
    while let Some(at) = next.pop() {
        let mut of = duplicates_above(&at);
        of.extend(duplicate_of(&at));
        of.extend(verso_core::sync::made_of(&at));
        of.extend(verso_core::sync::put_back_from(&at));
        for of in of {
            if out.len() < FOLLOWED && !out.contains(&of) {
                next.push(of.clone());
                out.push(of);
            }
        }
    }
    out
}

/// The files the one at `path` may have been made out of by the window, by
/// the name it gives it, whose words are in the new one: a board of a drawing
/// (`boardPathFor`), the notes of a PDF (`companionOf`). `drawing`: whether
/// there is a drawing at a path.
pub(crate) fn made_out_of(path: &str, mut drawing: impl FnMut(&str) -> bool) -> Vec<String> {
    let path = folded_form(path);
    if let Some(stem) = path.strip_suffix(".canvas") {
        let plain = format!("{stem}.md");
        let mut out = vec![format!("{stem}.excalidraw.md")];
        out.extend(Some(plain).filter(|p| drawing(p)));
        return out;
    }
    let of = |end| path.strip_suffix(end);
    let stem = of(" — Anotações.md").or_else(|| of(" — Notes.md"));
    let pdf = |stem: &str| [".pdf", ".PDF"].map(|ext| format!("{stem}{ext}"));
    stem.map_or(Vec::new(), |stem| pdf(stem).to_vec())
}

/// Whether the note in `text` is a drawing of the Excalidraw plugin.
pub(crate) fn is_drawing(text: &[u8]) -> bool {
    let start = &text[..text.len().min(2000)];
    String::from_utf8_lossy(start).contains("excalidraw-plugin:")
}

/// Whether there is a drawing at `path`. One too large to read, or that
/// cannot be, is taken for one.
pub(crate) fn drawing_at(ws: &mut Workspace, path: &str) -> bool {
    let Some(len) = ws.file_len(path) else {
        return false;
    };
    len > crate::alike::MOST || ws.read_file(path).map_or(true, |text| is_drawing(&text))
}

/// Whether the file at `path` is one of words, by its name: not a picture,
/// a sound, a PDF.
fn says_words(path: &str) -> bool {
    let words = [".txt", ".csv", ".json", ".excalidraw", ".html", ".svg"];
    let name = path.to_lowercase();
    note_like(path) || words.iter().any(|end| name.ends_with(end))
}

/// Whether two files have one name, in whatever folders.
pub(crate) fn one_name(a: &str, b: &str) -> bool {
    let name = |p: &str| folded(p.rsplit('/').next().unwrap_or(p));
    name(a) == name(b)
}

/// A file about to be written: where, by whom, and what is known of where
/// it comes from.
pub struct New<'a> {
    pub path: &'a str,
    /// The files it is, by its name or its bytes, as who sends it says.
    pub of: &'a [Was],
    /// And those touched there on the same pass: it may be any of them, or
    /// have its words.
    pub like: &'a [Was],
    /// Which of `like`, by their places in it, are at their names there still.
    pub still: &'a [usize],
    /// What else it was there while it waited to cross: each name, with the
    /// bytes it had.
    pub waited: &'a [Was],
    /// Whether its folder was new there, and may be one a table hid.
    pub strange: bool,
    /// Its bytes' hash; none for an empty file, which is a copy of nothing.
    pub hash: Option<&'a str>,
    /// Its bytes, asked for only to be compared; none, not to be read.
    pub bytes: &'a dyn Fn() -> Option<Vec<u8>>,
    /// Who sends it, when a player (a co-game-master is one).
    pub player: Option<&'a str>,
    /// Made away from the server: the folder it is in may be a hidden one,
    /// renamed there. A window renames a folder itself.
    pub away: bool,
    /// Put where nobody reads it, it may be one a table keeps from someone
    /// ([`Out::Unread`]): what it is given is for when it is brought back.
    pub aside: bool,
}

/// What a file of no table may be ([`taken_out`]).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Out {
    /// None a table keeps from anyone.
    Free,
    /// One of those, where nobody but the folder's owner reads: it goes, and
    /// is hidden once it is in a table again, as one only moved there and back
    /// is (`campaign_left::moved`).
    Unread,
    /// One of those, and someone it is kept from would read it: it stays.
    Kept,
}

/// What the new file is given; none, it follows its folder.
pub fn born(server: &Server, folder: &str, ws: &mut Workspace, new: &New<'_>) -> Option<Born> {
    // A file is there: the write is refused, or is of that one.
    if there(ws, new.path) {
        return None;
    }
    born_as(server, folder, ws, new)
}

/// Whether something is at `path` now, whatever the log says yet.
fn there(ws: &mut Workspace, path: &str) -> bool {
    ws.file_len(path).is_some() || ws.spelled_on_disk(path).is_some()
}

/// [`born`], of a file its caller has just made.
fn born_as(server: &Server, folder: &str, ws: &mut Workspace, new: &New<'_>) -> Option<Born> {
    let to = new.path;
    let veil = campaign::veil_of(server, folder)?;
    if !veil.in_table(to) || veil.own_set(to).is_some() {
        return None;
    }
    let look = Look::new((server, folder), &veil, ws, new);
    let mut from = From::default();
    // Named by the device, or by the name Verso gave it: it is one of them,
    // whether the server still knows it or not.
    look.named(&mut from);
    if let Some(of) = verso_core::sync::made_of(to) {
        from.one_of(look.had(&of, new.hash));
    }
    // By a name alone, that may be anyone's: only a file that is known.
    look.copied(to, &mut from);
    for of in made_out_of(to, |at| look.drawing(at)) {
        from.maybe(look.had(&of, None));
    }
    look.waited(&mut from);
    look.touched(&mut from);
    from.unknown |= look.words_brought();
    if new.hash.is_some() {
        for (at, _) in look.all_it_was() {
            from.maybe(look.binned(at));
        }
        look.same_bytes(&mut from, &look.all_it_was());
        look.renamed_from_here(&mut from);
    }
    // Only who may give an access brings one to a folder.
    let mut was = Vec::new();
    if look.player.is_none() && new.away {
        was.extend(std::mem::take(&mut from.folders).into_iter().map(Some));
        was.extend(from.unknown.then_some(None));
    }
    look.given(from).map(|(set, secret_name)| Born {
        set,
        secret_name,
        over: None,
        was,
    })
}

/// What the file at `new.path` is given when another file was put over it: a
/// hidden note renamed, away from the server, to the name of an open one
/// brings its access along, as a rename does (K.2); one copied over it, as a
/// copy does. Told by the device's word, and by the bytes alone. Of a player,
/// only by the files they see, and it stays theirs: what the game master
/// keeps from another of the table is not opened to that one by her device.
pub fn put_over(server: &Server, folder: &str, ws: &mut Workspace, new: &New<'_>) -> Option<Born> {
    let veil = campaign::veil_of(server, folder)?;
    if !veil.in_table(new.path) {
        return None;
    }
    let look = Look::new((server, folder), &veil, ws, new);
    let mut from = From::default();
    look.named(&mut from);
    look.touched(&mut from);
    look.waited(&mut from);
    look.same_bytes(&mut from, &look.all_it_was());
    // Nothing said of what she is not told of.
    from.unknown &= look.player.is_none();
    let (set, secret_name) = look.given(from)?;
    let was_secret = server.db.name_is_secret(folder, new.path).ok()?;
    Some(Born {
        set,
        secret_name,
        over: Some((veil.own_set(new.path), was_secret)),
        was: Vec::new(),
    })
}

/// Whether the file at `new.path`, in no table, is one that a table keeps
/// from someone who would read it there: taken out of it and changed away
/// from the server, or copied, it comes as a new file (`campaign_left::stay`
/// judges one only moved). Nothing hides it there, and it can only be
/// refused, so not every file touched on its pass counts, as in a table: the
/// ones the device says it is; those touched that have its name or its words,
/// or whose words cannot be read; and those it is a copy of, by its bytes or
/// by the name a copy gets.
pub fn taken_out(server: &Server, folder: &str, ws: &mut Workspace, new: &New<'_>) -> Out {
    let Some(veil) = campaign::veil_of(server, folder) else {
        return Out::Free;
    };
    if veil.in_table(new.path) {
        return Out::Free;
    }
    let readers = match crate::campaign_left::readers_outside(server, folder, new.path) {
        Ok(readers) => readers,
        Err(e) => {
            crate::log::warn(&format!("who reads a file outside a table: {e}"));
            return Out::Kept;
        }
    };
    let look = Look::new((server, folder), &veil, ws, new);
    match readers.is_empty() {
        // Kept from anyone at all.
        true if is_kept(&look, &veil, new, &[None]) => Out::Unread,
        false if is_kept(&look, &veil, new, &readers) => Out::Kept,
        _ => Out::Free,
    }
}

/// Whether the file at `new.path`, in no table, may be one a table keeps from
/// one of `readers` (none: whoever has a link).
fn is_kept(look: &Look<'_>, veil: &Veil, new: &New<'_>, readers: &[Option<String>]) -> bool {
    let keeps = |had: &Had| match &had.access {
        Kept::Outside => false,
        Kept::Followed => !look.shown(&had.at, readers),
        Kept::Set(set) => readers.iter().any(|who| match who {
            Some(who) => set.of(who) < Level::See,
            None => hides(set),
        }),
    };
    // A file of a table that is found nowhere had an access nobody can tell.
    let kept = |(path, hash): &Was| {
        let had = look.had(path, Some(hash.as_str()).filter(|h| !h.is_empty()));
        match had {
            Some(had) if !had.is_empty() => had.iter().any(keeps),
            _ => veil.in_table(path) || look.was_a_tables(path),
        }
    };
    // Where the device can name none, whatever a table hides may be in it.
    if new.of.iter().any(kept) || look.unnamed() && look.hides_something() {
        return true;
    }
    // It is judged by all it was while it waited too: kept back for one name
    // or its bytes, it is by any.
    let all = look.all_it_was();
    // One that waited in a table, by what that gives there, or as nobody can
    // tell once the table has another name. And a folder nobody has here may
    // be a hidden one, moved out of its table there, and this written in it
    // since.
    let mut strange = new.strange;
    for (i, (at, _)) in all.iter().enumerate() {
        if veil.in_table(at) {
            if look.now(at).map_or(true, |had| keeps(&had)) {
                return true;
            }
            continue;
        }
        if i > 0 && look.was_a_tables(at) {
            return true;
        }
        // The bin keeps one of that very name, of when a table was there.
        if look.binned(at).is_none_or(|had| had.iter().any(keeps)) {
            return true;
        }
        let dir = at.rsplit_once('/').map(|(dir, _)| dir);
        strange |= dir.is_some_and(|dir| !look.has_folder(dir));
    }
    let files = new.like.iter().enumerate();
    let mut files = files.filter(|(_, (path, _))| !verso_fs::is_settings_path(path));
    if !look.unnamed()
        && files.any(|(i, was)| {
            let (path, hash) = was;
            let of_it = all.iter().any(|(at, _)| one_name(path, at))
                || strange && !look.in_place(i, path, hash)
                || !look.blank() && look.may_be(i, path, hash);
            of_it && kept(was)
        })
    {
        return true;
    }
    // A copy, of a file still there or not.
    let copied = |(at, hash): &(&str, Option<&str>)| {
        let of = copy_of(at).into_iter();
        let of = of.filter(|of| veil.in_table(of) || look.was_a_tables(of));
        let mut had = of.flat_map(|of| look.had(&of, *hash).into_iter().flatten());
        had.any(|had| keeps(&had))
    };
    if all.iter().any(copied) {
        return true;
    }
    let mut same = From::default();
    look.same_bytes(&mut same, &all);
    same.unknown || same.sets.iter().any(|set| keeps(&Had::with(set))) || same.followed
}

/// A device moved the file at `from`, in no table, to `to`, in one that hides
/// something: words brought in from outside are hidden, as new ones are, for
/// the game master to show. In the move's own session.
pub fn brought(server: &Server, folder: &str, (from, to): (&str, &str), player: Option<&str>) {
    let Some(veil) = campaign::veil_of(server, folder) else {
        return;
    };
    if veil.effective_set(to) == NodeSet::default()
        || !gives(server, folder, to, player)
        || !brings(server, folder, &veil, (from, to))
    {
        return;
    }
    match server.db.access_put(folder, to, NodeSet::default()) {
        Ok(()) => campaign::forget(server, folder),
        Err(e) => crate::log::warn(&format!("the access of a file brought to a table: {e}")),
    }
}

/// Whether words moved from `from` to `to` come from no table to one that
/// hides something ([`brought`]).
pub(crate) fn brings(server: &Server, folder: &str, veil: &Veil, (from, to): (&str, &str)) -> bool {
    !veil.in_table(from)
        && veil.in_table(to)
        && says_words(to)
        && look::hides_something((server, folder), veil, to)
}

/// Whether who moved a file to `path` may give an access there: anyone but a
/// player who does not run its table.
pub fn gives(server: &Server, folder: &str, path: &str, player: Option<&str>) -> bool {
    let runs =
        |who| campaign::veil_of(server, folder).is_some_and(|v| v.facts().co_master_of(who, path));
    player.is_none_or(runs)
}

/// What the bin kept of the files of the bytes `hash` names, wherever they
/// are now: for a file taken back out of it by hand, which its record does
/// not know. One that was as open as its folder says nothing.
pub(crate) fn kept_by_the_bin(
    server: &Server,
    folder: &str,
    (veil, to): (&Veil, &str),
    hash: &str,
) -> Vec<NodeSet> {
    let read = || -> Result<Vec<Had>, String> {
        let gone = server.db.deleted_with(folder, hash, FOLLOWED)?;
        if gone.is_empty() {
            return Ok(Vec::new());
        }
        let mut found = Vec::new();
        for entry in server.db.trash_records(folder)? {
            for path in &gone {
                if !entry.replaced && campaign::covers(&entry.original, path) {
                    let rest = path.get(entry.original.len()..).unwrap_or_default();
                    let of = (server, folder);
                    found.push(of_bin(of, (veil, to), (path, &entry.path, rest))?);
                }
            }
        }
        Ok(found)
    };
    match read() {
        Ok(found) => (found.into_iter())
            .filter_map(|had| match had.access {
                Kept::Set(set) => Some(set),
                Kept::Outside | Kept::Followed => None,
            })
            .collect(),
        Err(e) => {
            crate::log::warn(&format!("the access the bin kept of a file: {e}"));
            vec![NodeSet::default()]
        }
    }
}

/// The sets of the files that had the bytes `hash` names, of the new file at
/// `to` or of one put over it, and were written over since: for what is found
/// on the disk, where the step remembers by itself only for some minutes.
pub(crate) fn kept_once(
    server: &Server,
    (folder, key): (&str, &str),
    (veil, to): (&Veil, &str),
    hash: &str,
) -> Vec<NodeSet> {
    let read = server.service.with_key(key, |ws| {
        let new = New {
            path: to,
            of: &[],
            still: &[],
            waited: &[],
            strange: false,
            like: &[],
            hash: Some(hash),
            bytes: &|| None,
            player: None,
            away: true,
            aside: false,
        };
        let mut from = From::default();
        Look::new((server, folder), veil, ws, &new).same_bytes(&mut from, &[(to, Some(hash))]);
        // A picture no set covers is seen where a note shows it, still.
        let covered = note_like(to) || veil.own_set(to).is_some() || veil.inherits(to);
        let hidden = from.unknown || from.followed && covered;
        let sets = from.sets.into_iter();
        let sets = sets
            .chain(hidden.then(NodeSet::default))
            .collect::<Vec<_>>();
        let blank = |ws: &mut Workspace| {
            ws.file_len(to).is_some_and(|n| n <= crate::alike::MOST)
                && (ws.read_file(to)).is_ok_and(|b| crate::alike::blank(to, &b))
        };
        Ok(if sets.is_empty() || blank(ws) {
            Vec::new()
        } else {
            sets
        })
    });
    read.unwrap_or_else(|e| {
        crate::log::warn(&format!("who had the bytes of a file found: {}", e.message));
        vec![NodeSet::default()]
    })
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

/// What a file put where nobody reads it is given ([`Out::Unread`]): nobody's
/// but the game master's, once it is in a table. `over`: it is put over one.
fn put_aside(server: &Server, folder: &str, (path, over): (&str, bool)) -> Option<Born> {
    let veil = campaign::veil_of(server, folder)?;
    let own = veil.facts().sets.get(&campaign::key(path)).cloned();
    let was_secret = server.db.name_is_secret(folder, path).unwrap_or(false);
    Some(Born {
        set: Some(NodeSet::default()),
        secret_name: false,
        over: over.then_some((own, was_secret)),
        was: Vec::new(),
    })
}

/// The write [`give`] ran for did not happen: nothing of it stays.
pub fn take_back(server: &Server, folder: &str, path: &str, born: &Born) {
    let db = &server.db;
    let undone = match &born.over {
        None => db.access_dropped(folder, path),
        // The file it was to be put over is there, as it was.
        Some((set, was_secret)) => match set {
            Some(set) => db.access_put(folder, path, set.clone()),
            None => db.access_follow(folder, path),
        }
        .and_then(|()| db.campaign_secret_name(folder, path, *was_secret)),
    };
    if let Err(e) = undone {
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

/// `write` run with the access the file at `new.path` is to have given
/// first, and taken back when it fails: its own when it is new, narrowed
/// when a file the caller names is put over it. In the write's own session.
pub fn write<T>(
    server: &Server,
    folder: &str,
    ws: &mut Workspace,
    new: &New<'_>,
    write: impl FnOnce(&mut Workspace) -> Result<T, OpError>,
) -> Result<T, OpError> {
    let over = there(ws, new.path);
    let born = if new.aside {
        put_aside(server, folder, (new.path, over))
    } else if over {
        put_over(server, folder, ws, new)
    } else {
        born_as(server, folder, ws, new)
    };
    if let Some(born) = &born {
        give(server, folder, new.path, born)
            .map_err(|e| OpError::Contract(verso_service::failed(e)))?;
    }
    let done = write(ws);
    if !over && done.is_ok() && campaign::veil_of(server, folder).is_some() {
        // Found first by the watcher's step, it is known for ours.
        let read = |ws: &mut Workspace| ws.hash_with_revision(new.path).ok();
        let hash = new.hash.map(str::to_owned);
        if let Some(hash) = hash.or_else(|| read(ws).map(|r| r.hash)) {
            server.campaigns.gone_outside.made(folder, new.path, &hash);
        }
    }
    if let Some(born) = &born {
        if done.is_ok() {
            let moves = born.was.iter().map(|from| (from.as_deref(), new.path));
            crate::campaign_folders::follow(server, folder, moves);
        } else {
            take_back(server, folder, new.path, born);
        }
    }
    done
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
    let bytes = if note {
        args["text"].as_str().map(|t| t.as_bytes().to_vec())
    } else {
        let sent = args["base64"].as_str();
        sent.and_then(|b| base64::engine::general_purpose::STANDARD.decode(b).ok())
    };
    let bytes = bytes.filter(|b| !b.is_empty());
    let hash = bytes.as_ref().map(|b| crate::sync::sha256(b));
    service.with(client, |ws| {
        let run = |ws: &mut Workspace| {
            verso_service::ops::dispatch(ws, cmd, args)
                .unwrap_or_else(|| Err(OpError::Contract(verso_service::failed("no such command"))))
        };
        // The path as it is written: one that names no file of the folder is
        // refused by the command itself, as one that is taken.
        let path = if note {
            ws.note_key(&named)
        } else {
            ws.write_key(&named)
        };
        let Ok(path) = path else {
            return run(ws);
        };
        let new = New {
            path: &path,
            of: &[],
            still: &[],
            waited: &[],
            strange: false,
            like: &same_named(
                server,
                folder,
                ws,
                (note && player.is_none(), &path, &bytes),
            ),
            hash: hash.as_deref(),
            bytes: &|| bytes.clone(),
            player,
            away: false,
            aside: false,
        };
        write(server, folder, ws, &new, run)
    })
}

/// The other files of the name of the note the game master makes at `path`
/// whose text, but for a few words, is in it, with their bytes: *Save this
/// note as a template* of a hidden one whose last words are not on the disk
/// yet.
fn same_named(
    server: &Server,
    folder: &str,
    ws: &mut Workspace,
    (asked, path, bytes): (bool, &str, &Option<Vec<u8>>),
) -> Vec<Was> {
    // One with no word but its name is a copy of nothing.
    let bytes = bytes
        .as_ref()
        .filter(|b| asked && !crate::alike::blank(path, b));
    let new = bytes.and_then(|b| Pieces::of(b));
    let Some(new) = new.filter(|_| campaign::veil_of(server, folder).is_some()) else {
        return Vec::new();
    };
    let mut same = |at: &str| {
        let small = ws.file_len(at).is_some_and(|n| n <= crate::alike::MOST);
        let there = small.then(|| ws.read_file(at).ok()).flatten();
        let there = there.and_then(|b| Pieces::of(&b));
        there.is_none_or(|t| t.is_in(&new))
    };
    let all = server.db.manifest(folder).unwrap_or_default();
    all.into_iter()
        .filter(|(p, _)| p != path && one_name(p, path) && same(p))
        .map(|(p, known)| (p, known.hash))
        .take(verso_core::sync::MOST)
        .collect()
}

/// A past version (its bytes) of the file at `from` put beside it at `to`,
/// in the session that made it: the access of the file the version is of,
/// which may be gone (`gone`), or have left its name to another.
pub fn copied(
    server: &Server,
    folder: &str,
    ws: &mut Workspace,
    (from, to, gone): (&str, &str, bool),
    (bytes, player): (&[u8], Option<&str>),
) {
    if !gone && there(ws, from) {
        crate::campaign_cmds::copy_kept(server, folder, from, to);
    }
    let hash = crate::sync::sha256(bytes);
    let new = New {
        path: to,
        of: &[(from.to_owned(), hash.clone())],
        still: &[],
        waited: &[],
        strange: false,
        like: &[],
        hash: Some(&hash),
        bytes: &|| Some(bytes.to_vec()),
        player,
        away: false,
        aside: false,
    };
    if let Some(born) = born_as(server, folder, ws, &new)
        && let Err(e) = give(server, folder, to, &born)
    {
        crate::log::warn(&format!("keeping a copy's access: {e}"));
    }
}

/// Whether the file `who` wrote at `path`, a player of its table, begins a
/// past of its own, even of the last bytes of one that went from there: the
/// game master's, hidden since, would open its past to whoever kept a copy of
/// it. One they saw to the end comes back with its past.
pub fn begins_anew(
    server: &Server,
    folder: &str,
    ws: &mut Workspace,
    (path, who): (&str, &str),
) -> bool {
    let Some(veil) = campaign::veil_of(server, folder).filter(|v| v.in_table(path)) else {
        return false;
    };
    let seated = crate::campaign_cmds::players_of(server, folder, path);
    let player = !veil.facts().co_master_of(who, path)
        && seated.is_ok_and(|all| all.iter().any(|p| p.id == who));
    if !player {
        return false;
    }
    let past = server.history.with(|s| s.versions(folder, path));
    let gone = past.ok().filter(|p| p.gone.is_some());
    let last = gone.and_then(|p| p.versions.into_iter().next());
    last.is_some_and(|v| !past_seen(server, folder, ws, (path, who, &v.hash)))
}

/// What the player `who` is told of the past `found` for `path`, a file they
/// may write: all of it while it is of the file there. A past whose file is
/// gone is told only where nothing took the name and the bin keeps that very
/// file, by its last bytes, as one they saw — with something there, the name
/// has no past to tell, as any other. None: no such file. What the bin no
/// longer keeps is nobody's to say.
pub fn past_told(
    server: &Server,
    folder: &str,
    ws: &mut Workspace,
    (path, who): (&str, &str),
    found: Listing,
) -> Option<Listing> {
    if there(ws, path) {
        let live = found.gone.is_none();
        return Some(if live { found } else { Listing::default() });
    }
    let last = found.versions.first()?.hash.clone();
    past_seen(server, folder, ws, (path, who, &last)).then_some(found)
}

/// Whether the file that went from `path` with the bytes `last` was one the
/// player `who` saw, as the bin keeps it.
fn past_seen(
    server: &Server,
    folder: &str,
    ws: &mut Workspace,
    (path, who, last): (&str, &str, &str),
) -> bool {
    let Some(veil) = campaign::veil_of(server, folder) else {
        return true;
    };
    let new = New {
        path,
        of: &[],
        still: &[],
        waited: &[],
        strange: false,
        like: &[],
        hash: None,
        bytes: &|| None,
        player: Some(who),
        away: false,
        aside: false,
    };
    let look = Look::new((server, folder), &veil, ws, &new);
    look.in_bin(path, Some(last))
        .is_ok_and(|had| !had.is_empty() && had.iter().all(|h| look.told(h)))
}

#[cfg(test)]
mod tests {
    use super::{duplicate_of, duplicates_above, is_drawing, made_out_of};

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
        assert_eq!(
            duplicates_above("A copy/B cópia/C copy.md"),
            ["A/B cópia/C copy.md", "A copy/B/C copy.md"]
        );
        assert!(duplicates_above("Praça/Barão cópia.md").is_empty());
    }

    #[test]
    fn what_the_window_makes_of_a_file_is_told_by_the_name_it_gives_it() {
        let of = |path: &str| made_out_of(path, |p| p == "Praça/Mapa.md");
        assert_eq!(
            of("Praça/Mapa.canvas"),
            ["Praça/Mapa.excalidraw.md", "Praça/Mapa.md"]
        );
        assert_eq!(of("Cripta.canvas"), ["Cripta.excalidraw.md"]);
        for notes in [
            "A — Anotações.md",
            "A — Notes.md",
            "A — Anotac\u{327}o\u{303}es.md",
        ] {
            assert_eq!(of(notes), ["A.pdf", "A.PDF"], "{notes}");
        }
        assert!(of("A.md").is_empty() && of("Anotações.md").is_empty());
        assert!(is_drawing(b"---\n\nexcalidraw-plugin: parsed\n---\n"));
        assert!(!is_drawing(b"# Mapa\n"));
    }
}
