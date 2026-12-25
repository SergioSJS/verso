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
    /// Its bytes' hash; none for an empty file, which is a copy of nothing.
    pub hash: Option<&'a str>,
    /// Its bytes, asked for only to be compared; none, not to be read.
    pub bytes: &'a dyn Fn() -> Option<Vec<u8>>,
    /// Who sends it, when a player (a co-game-master is one).
    pub player: Option<&'a str>,
    /// Made away from the server: the folder it is in may be a hidden one,
    /// renamed there. A window renames a folder itself.
    pub away: bool,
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
    let by_name = [duplicate_of(to), verso_core::sync::put_back_from(to)];
    for of in by_name.iter().flatten() {
        from.maybe(look.had(of, new.hash));
    }
    for of in made_out_of(to, |at| look.drawing(at)) {
        from.maybe(look.had(&of, None));
    }
    // In a copy of a folder, what it would be given in the folder: a new
    // note put there too.
    for of in &duplicates_above(to) {
        from.maybe(look.had(of, new.hash));
        from.maybe(look.those_told(look.now(of).map(|had| vec![had])));
    }
    look.touched(&mut from);
    if new.hash.is_some() {
        from.maybe(look.binned(to));
        look.same_bytes(&mut from);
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
    look.same_bytes(&mut from);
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
/// from the server, it comes as a new file (`campaign_left::stay` judges one
/// only moved). Nothing hides it there, so only what is known counts: a file
/// the device says it is, and one touched there on the same pass that has its
/// name or its words.
pub fn taken_out(server: &Server, folder: &str, ws: &mut Workspace, new: &New<'_>) -> bool {
    let Some(veil) = campaign::veil_of(server, folder) else {
        return false;
    };
    if veil.in_table(new.path) || new.of.is_empty() && new.like.is_empty() {
        return false;
    }
    let readers = match crate::campaign_left::readers_outside(server, folder, new.path) {
        Ok(readers) => readers,
        Err(e) => {
            crate::log::warn(&format!("who reads a file outside a table: {e}"));
            return true;
        }
    };
    if readers.is_empty() {
        return false;
    }
    let look = Look::new((server, folder), &veil, ws, new);
    let kept = |(path, hash): &Was| {
        let had = look.had(path, Some(hash.as_str()).filter(|h| !h.is_empty()));
        had.into_iter().flatten().any(|had| match &had.access {
            Kept::Outside => false,
            Kept::Followed => true,
            Kept::Set(set) => readers.iter().any(|who| match who {
                Some(who) => set.of(who) < Level::See,
                None => hides(set),
            }),
        })
    };
    let it = |(path, hash): &&Was| {
        one_name(path, new.path) || !look.blank() && look.reads_like(hash) == Some(true)
    };
    new.of.iter().any(kept) || new.like.iter().filter(it).any(kept)
}

/// What the files a new one may be give it.
#[derive(Default)]
struct From {
    /// One of them could not be found: whatever it had is not known.
    unknown: bool,
    /// One was an attachment that followed the notes that show it.
    followed: bool,
    /// One had an access of its own that kept someone out: it is the new
    /// file's own too, whatever its folder gives, for when the folder is
    /// shown.
    own: bool,
    sets: Vec<NodeSet>,
    secret_name: bool,
    /// Where the hidden ones are, and the names the device knows them by: one
    /// moved since took what its folder gave along, as its own.
    folders: Vec<String>,
}

impl From {
    /// The device knows one that was `had` by the name `path`.
    fn moved_from(&mut self, path: &str, had: Option<&[Had]>) {
        let hidden = had.into_iter().flatten().filter(|h| h.hidden());
        self.folders.extend(hidden.map(|h| h.at.clone()));
        self.folders.push(path.to_owned());
    }

    /// The new file is one of `had`: with none, one nobody knows.
    fn one_of(&mut self, had: Option<Vec<Had>>) {
        self.unknown |= had.as_ref().is_none_or(Vec::is_empty);
        self.maybe(had);
    }

    /// The new file may be one of `had` (none: they could not be read).
    fn maybe(&mut self, had: Option<Vec<Had>>) {
        self.unknown |= had.is_none();
        for h in had.into_iter().flatten() {
            self.secret_name |= h.secret_name;
            self.own |= h.own && h.hidden();
            match h.access {
                Kept::Outside => {}
                Kept::Followed => self.followed = true,
                Kept::Set(set) => self.sets.push(set),
            }
        }
    }

    /// The narrowest of them all and of `would`, what its folder gives it.
    fn narrowest(&self, would: &NodeSet) -> NodeSet {
        if self.unknown || self.followed {
            return NodeSet::default();
        }
        self.sets.iter().fold(would.clone(), |a, b| lowest(&a, b))
    }

    /// The set an attachment no set covers is given: only one that keeps it
    /// from someone, since with none it is seen where a note shows it. A
    /// player's own picture is hidden from the others by what the player
    /// saw alone: what is unknown is not told from what is kept from them.
    fn uncovered(&self, player: Option<&str>) -> Option<NodeSet> {
        let mut set = match self.sets.split_first() {
            _ if self.unknown && player.is_none() => NodeSet::default(),
            None => return None,
            Some((first, rest)) => rest.iter().fold(first.clone(), |a, b| lowest(&a, b)),
        };
        if !hides(&set) {
            return None;
        }
        if self.followed {
            set = NodeSet::default();
        }
        if let Some(who) = player {
            set.rows.insert(who.to_owned(), Level::See);
        }
        Some(set.normalized())
    }
}

/// Whether `set` keeps the file from someone.
pub(crate) fn hides(set: &NodeSet) -> bool {
    set.whole < Level::See || set.rows.values().any(|l| *l < Level::See)
}

/// What a table kept of a file.
struct Had {
    /// Where it was.
    at: String,
    access: Kept,
    /// The access was its own, not its folder's.
    own: bool,
    secret_name: bool,
}

impl Had {
    fn hidden(&self) -> bool {
        matches!(&self.access, Kept::Set(set) if hides(set))
    }
}

enum Kept {
    /// In no table: moved into one, a file follows its new folder.
    Outside,
    /// An attachment no set covered.
    Followed,
    Set(NodeSet),
}

/// The most files a name is followed to: past them, it cannot be told.
const FOLLOWED: usize = 64;

/// Where the files a new one may be are looked for.
struct Look<'a> {
    server: &'a Server,
    folder: &'a str,
    veil: &'a Veil,
    new: &'a New<'a>,
    /// Who makes the file, when a player who does not run its table.
    player: Option<&'a str>,
    disk: RefCell<&'a mut Workspace>,
    /// The folder's files by their composed name, and what its bin holds by
    /// the name it had: read once, the first time either is asked for.
    kept: OnceCell<HashMap<String, String>>,
    bin: OnceCell<HashMap<String, Vec<String>>>,
    /// Every path inside the bin, as names are compared: walked only for a
    /// file of a folder deleted whole.
    inside: OnceCell<HashSet<String>>,
    /// The new file's bytes ([`New::bytes`]), and what they say.
    read: OnceCell<Option<Vec<u8>>>,
    says: OnceCell<Option<Pieces>>,
}

impl<'a> Look<'a> {
    fn new(
        (server, folder): (&'a Server, &'a str),
        veil: &'a Veil,
        disk: &'a mut Workspace,
        new: &'a New<'a>,
    ) -> Self {
        let runs = |who: &&str| veil.facts().co_master_of(who, new.path);
        Self {
            server,
            folder,
            veil,
            new,
            player: new.player.filter(|who| !runs(who)),
            disk: RefCell::new(disk),
            kept: OnceCell::new(),
            bin: OnceCell::new(),
            inside: OnceCell::new(),
            read: OnceCell::new(),
            says: OnceCell::new(),
        }
    }

    fn drawing(&self, path: &str) -> bool {
        drawing_at(&mut self.disk.borrow_mut(), path)
    }

    /// The bytes of the file at `path` now, when they are few enough to
    /// compare.
    fn text_at(&self, path: &str) -> Option<Vec<u8>> {
        let mut disk = self.disk.borrow_mut();
        let small = |n: &u64| *n <= crate::alike::MOST;
        disk.file_len(path).filter(small)?;
        disk.read_file(path).ok()
    }

    fn on_disk(&self, path: &str) -> bool {
        there(&mut self.disk.borrow_mut(), path)
    }

    /// The files the device named.
    fn named(&self, from: &mut From) {
        if self.new.of.len() > verso_core::sync::MOST {
            from.unknown = true;
            return;
        }
        for (path, hash) in self.new.of {
            let had = self.had(path, Some(hash.as_str()).filter(|h| !h.is_empty()));
            from.moved_from(path, had.as_deref());
            from.one_of(had);
        }
    }

    /// The files touched where the new one was made, on its pass: those that
    /// would keep it from someone do, and so does one nobody finds. Where the
    /// device can name none — they are too many, or it was just given a copy
    /// of the folder — whatever the table hides may be there.
    fn touched(&self, from: &mut From) {
        let like = self.new.like;
        let unnamed = |(path, _): &Was| path == verso_core::sync::TOO_MANY;
        if like.len() > verso_core::sync::MOST_LIKE || like.iter().any(unnamed) {
            from.unknown |= self.hides_something();
            return;
        }
        for (path, hash) in like {
            let had = self.had(path, Some(hash.as_str()).filter(|h| !h.is_empty()));
            if self.would_hide(had.as_deref()) {
                from.moved_from(path, had.as_deref());
                from.one_of(had);
            }
        }
    }

    /// Whether any file of the folder's tables, or of its bin, may be kept
    /// from someone.
    fn hides_something(&self) -> bool {
        let facts = self.veil.facts();
        let here = |root: &str| {
            self.veil
                .table(self.new.path)
                .is_some_and(|t| t.root == root)
        };
        facts.sets.values().any(hides)
            || (facts.tables.iter())
                .any(|t| !t.open && !here(&t.root) || self.veil.own_set(&t.root).is_none())
            || self.server.db.bin_has_access(self.folder).unwrap_or(true)
    }

    /// What the file is given of all it may be.
    fn given(&self, from: From) -> Option<(Option<NodeSet>, bool)> {
        let (to, veil) = (self.new.path, self.veil);
        let (secret_name, own) = (from.secret_name, from.own);
        // An attachment no set covers is seen through the notes that show it
        // (K.3): it is hidden, or not, by a set alone.
        let covered = note_like(to) || veil.own_set(to).is_some() || veil.inherits(to);
        let set = if covered {
            let would = veil.effective_set(to);
            let mut set = from.narrowest(&would);
            if let Some(who) = self.player {
                set.rows.insert(who.to_owned(), would.of(who));
                set = set.normalized();
            }
            (narrower(&set, &would) || own && hides(&set)).then_some(set)
        } else {
            from.uncovered(self.player)
        };
        (set.is_some() || secret_name).then_some((set, secret_name))
    }

    /// What the table kept of the file at `path` whose bytes were `hash`: as
    /// it is now, as the bin keeps it, or under the name the log says it went
    /// to. Where the bytes do not say which file it was, of every file that
    /// had the name. Empty: the server knows no such file, or who makes the
    /// new one does not. None: it could not be read.
    fn had(&self, path: &str, hash: Option<&str>) -> Option<Vec<Had>> {
        let read = || -> Result<Vec<Had>, String> {
            let (db, folder) = (&self.server.db, self.folder);
            let at = self.spelled(path)?;
            let seq = match hash {
                Some(h) => db.last_with(folder, &at, h)?,
                None => None,
            };
            match seq {
                // That very file: gone from everywhere, it is no other one
                // of its name.
                Some(seq) => self.followed(&at, seq),
                None => self.anyone(&at),
            }
        };
        self.those_told(read())
    }

    /// The files of the new one's very bytes: those there that have an
    /// access of their own, or its name; and with none there, those the bin
    /// keeps. A file hidden only by its folder does not count for its bytes
    /// alone: a note made from a template kept in a hidden folder is a new
    /// note.
    fn same_bytes(&self, from: &mut From) {
        let Some(hash) = self.new.hash else {
            return;
        };
        let read = || -> Result<Vec<Had>, String> {
            let (db, folder, to) = (&self.server.db, self.folder, self.new.path);
            let there = db.paths_of(folder, hash)?;
            let mut found = Vec::new();
            for path in &there {
                let copied = self.veil.own_set(path).is_some() || one_name(path, to);
                if path != to && copied && (self.new.player.is_none() || self.same_table(path)) {
                    found.push(self.now(path)?);
                }
            }
            if there.is_empty() {
                for path in db.deleted_with(folder, hash, FOLLOWED)? {
                    found.extend(self.in_bin(&path, Some(hash))?);
                }
            }
            for had in &mut found {
                had.secret_name &= one_name(&had.at, to);
            }
            Ok(found)
        };
        let had = self.those_told(read());
        if had.as_ref().is_some_and(Vec::is_empty) || self.blank() {
            return;
        }
        from.maybe(had);
    }

    /// The files renamed from the new one's very name, where it reads like
    /// them: *Save again* in a window that missed the rename.
    fn renamed_from_here(&self, from: &mut From) {
        let (db, to) = (&self.server.db, self.new.path);
        let renames = match db.renames_from(self.folder, to, FOLLOWED) {
            Ok(renames) => renames,
            Err(e) => {
                crate::log::warn(&format!("the files renamed from a new one's name: {e}"));
                return;
            }
        };
        for (seq, went) in renames {
            let had = self.those_told(self.followed(&went, seq));
            // One nobody finds any more left the name long ago.
            if had.as_ref().is_some_and(Vec::is_empty) || !self.would_hide(had.as_deref()) {
                continue;
            }
            let was = db.bytes_before(self.folder, to, seq).ok().flatten();
            if self.like(was.as_deref().unwrap_or_default()) {
                from.maybe(had);
            }
        }
    }

    /// Whether one of `had` would keep the new file from someone it would
    /// be shown to: a file not found may.
    fn would_hide(&self, had: Option<&[Had]>) -> bool {
        let Some(had) = had.filter(|h| !h.is_empty()) else {
            return true;
        };
        let to = self.new.path;
        let covered = note_like(to) || self.veil.inherits(to);
        let would = covered.then(|| self.veil.effective_set(to));
        had.iter().any(|h| match (&h.access, &would) {
            (Kept::Outside, _) => false,
            (Kept::Followed, _) => true,
            (Kept::Set(set), Some(would)) => narrower(set, would) || h.own && hides(set),
            (Kept::Set(set), None) => hides(set),
        })
    }

    /// Whether the new file reads like the one whose bytes were `hash`: by
    /// the folder's history, or a file of those bytes there. Where either
    /// cannot be read, a picture's among them, it is taken so.
    fn like(&self, hash: &str) -> bool {
        !self.blank() && self.reads_like(hash).unwrap_or(true)
    }

    /// The same, none where either cannot be read.
    fn reads_like(&self, hash: &str) -> Option<bool> {
        let old = || {
            let kept = self.server.history.with(|s| s.bytes(self.folder, hash));
            if let Ok(Some(kept)) = kept {
                return Some(kept);
            }
            let there = self.server.db.paths_of(self.folder, hash).ok()?;
            let found = there.iter().find_map(|p| self.text_at(p));
            found.filter(|b| crate::sync::sha256(b) == hash)
        };
        let new = self
            .says
            .get_or_init(|| self.bytes().and_then(|b| Pieces::of(b)));
        match (new, old().and_then(|b| Pieces::of(&b))) {
            (Some(new), Some(old)) => Some(old.alike(new)),
            _ => None,
        }
    }

    /// The new file's own bytes, read once.
    fn bytes(&self) -> Option<&Vec<u8>> {
        self.read.get_or_init(|| (self.new.bytes)()).as_ref()
    }

    fn blank(&self) -> bool {
        self.bytes()
            .is_some_and(|b| crate::alike::blank(self.new.path, b))
    }

    /// Every file that had the name `at`.
    fn anyone(&self, at: &str) -> Result<Vec<Had>, String> {
        let mut found = Vec::new();
        if self.on_disk(at) {
            found.push(self.now(at)?);
        }
        found.extend(self.in_bin(at, None)?);
        let renames = self.server.db.renames_from(self.folder, at, FOLLOWED + 1)?;
        if renames.len() > FOLLOWED {
            return Err("a name too many files had".to_owned());
        }
        for (seq, to) in renames {
            found.extend(self.followed(&to, seq)?);
        }
        Ok(found)
    }

    /// The file that was at `at` in change `seq` of the log, wherever it went
    /// since. Empty: gone from the bin too, or on its way — moved by a window
    /// whose step is not recorded yet.
    fn followed(&self, at: &str, mut seq: i64) -> Result<Vec<Had>, String> {
        let (db, folder) = (&self.server.db, self.folder);
        let mut at = at.to_owned();
        // A chain of renames, not followed for ever.
        for _ in 0..FOLLOWED {
            let gone = match db.left_at(folder, &at, seq)? {
                Some((next, Some(to))) => {
                    (at, seq) = (to, next);
                    continue;
                }
                Some((gone, None)) => gone,
                None if self.on_disk(&at) => return Ok(vec![self.now(&at)?]),
                None => i64::MAX,
            };
            // The bin may keep others of the name: this one by its bytes.
            let last = db.bytes_before(folder, &at, gone)?;
            return self.in_bin(&at, last.as_deref());
        }
        Ok(Vec::new())
    }

    /// What the bin keeps of the files deleted at `path`.
    fn binned(&self, path: &str) -> Option<Vec<Had>> {
        self.those_told(self.in_bin(path, None))
    }

    fn those_told(&self, read: Result<Vec<Had>, String>) -> Option<Vec<Had>> {
        match read {
            Ok(mut found) => {
                found.retain(|h| self.told(h));
                Some(found)
            }
            Err(e) => {
                crate::log::warn(&format!("the access of a file a new one may be: {e}"));
                None
            }
        }
    }

    /// The name the folder keeps for `path`, which may be in the other
    /// Unicode form.
    fn spelled(&self, path: &str) -> Result<String, String> {
        if path.is_ascii() || self.server.db.known(self.folder, path)?.is_some() {
            return Ok(path.to_owned());
        }
        if self.kept.get().is_none() {
            let all = self.server.db.manifest_paths(self.folder)?;
            let all = all.into_iter().filter(|p| !p.is_ascii());
            let _ = self.kept.set(all.map(|p| (folded_form(&p), p)).collect());
        }
        let kept = self.kept.get().and_then(|k| k.get(&folded_form(path)));
        Ok(kept.cloned().unwrap_or_else(|| path.to_owned()))
    }

    /// What the bin holds of the file at `path`: every one deleted there, and
    /// the one in each folder deleted above it; of the bytes `hash` names
    /// alone, where they are known.
    fn in_bin(&self, path: &str, hash: Option<&str>) -> Result<Vec<Had>, String> {
        if self.bin.get().is_none() {
            let mut all: HashMap<String, Vec<String>> = HashMap::new();
            for r in self.server.db.trash_records(self.folder)? {
                if !r.replaced {
                    let at = folded(&r.original);
                    all.entry(at).or_default().push(r.path);
                }
            }
            let _ = self.bin.set(all);
        }
        let Some(bin) = self.bin.get().filter(|b| !b.is_empty()) else {
            return Ok(Vec::new());
        };
        let disk = |at: &str| self.disk.borrow().trash_hash(at);
        // One that cannot be read may be it.
        let it =
            |at: &str| hash.is_none_or(|h| disk(at).map_or(true, |now| now.as_deref() == Some(h)));
        let mut found = Vec::new();
        for entry in bin.get(&folded(path)).into_iter().flatten() {
            if it(entry) {
                found.push(of_bin(
                    (self.server, self.folder),
                    self.veil,
                    (path, entry, ""),
                )?);
            }
        }
        let mut above = path;
        while let Some((dir, _)) = above.rsplit_once('/') {
            let rest = &path[dir.len()..];
            for entry in bin.get(&folded(dir)).into_iter().flatten() {
                let whole = format!("{entry}{rest}");
                if self.bin_holds(&whole)? && it(&whole) {
                    let of = (self.server, self.folder);
                    found.push(of_bin(of, self.veil, (path, entry, rest))?);
                }
            }
            above = dir;
        }
        Ok(found)
    }

    /// Whether the bin holds something at `path`, inside one of its folders.
    fn bin_holds(&self, path: &str) -> Result<bool, String> {
        if self.inside.get().is_none() {
            let found = self.disk.borrow().trash_found();
            let found = found.map_err(|e| e.to_string())?;
            let all = found.iter().map(|b| folded(&b.path)).collect();
            let _ = self.inside.set(all);
        }
        let all = self.inside.get();
        Ok(all.is_some_and(|all| all.contains(&folded(path))))
    }

    /// What the table keeps of the file at `path` now.
    fn now(&self, path: &str) -> Result<Had, String> {
        let covered = |p| note_like(p) || self.veil.own_set(p).is_some() || self.veil.inherits(p);
        let access = match self.veil.table(path) {
            None => Kept::Outside,
            Some(t) if !t.open && !self.same_table(path) => Kept::Set(NodeSet::default()),
            Some(_) if covered(path) => Kept::Set(self.veil.effective_set(path)),
            Some(_) => Kept::Followed,
        };
        Ok(Had {
            at: path.to_owned(),
            access,
            own: self.veil.own_set(path).is_some(),
            secret_name: self.server.db.name_is_secret(self.folder, path)?,
        })
    }

    fn same_table(&self, path: &str) -> bool {
        let root = |p: &str| self.veil.table(p).map(|t| t.root.as_str());
        root(path) == root(self.new.path)
    }

    /// Whether who makes the new file may be told, by what it is given, of
    /// a file that was `had` so: a player, only of one they see; a
    /// co-game-master, of every one of the table they run.
    fn told(&self, had: &Had) -> bool {
        let Some(who) = self.new.player else {
            return true;
        };
        if self.veil.facts().co_master_of(who, &had.at) {
            return true;
        }
        match &had.access {
            Kept::Outside => true,
            Kept::Followed => false,
            Kept::Set(set) => set.of(who) >= Level::See,
        }
    }
}

/// What the bin's `entry` keeps of the file once at `path`, which is
/// `rest` inside it (empty: the entry itself).
fn of_bin(
    (server, folder): (&Server, &str),
    veil: &Veil,
    (path, entry, rest): (&str, &str, &str),
) -> Result<Had, String> {
    let db = &server.db;
    let whole = format!("{entry}{rest}");
    // The nearest set, as in the folder it was.
    let mut set = None;
    let mut at = whole.as_str();
    while set.is_none() && at.len() >= entry.len() {
        set = db.access_of(folder, at)?;
        at = at.rsplit_once('/').map_or("", |(dir, _)| dir);
    }
    let access = match set {
        Some(set) => Kept::Set(set),
        None if !veil.in_table(path) => Kept::Outside,
        // An attachment no set covered (`campaign_cmds::after_write`).
        None if !note_like(path) => Kept::Followed,
        // A file deleted by itself keeps what it had, unless it was in no
        // table; one of a folder that no set covered was hidden.
        None if rest.is_empty() => Kept::Outside,
        None => Kept::Set(NodeSet::default()),
    };
    // One deleted by itself took along what it followed: not its own,
    // where that is what its folder gives still.
    let own = matches!(&access, Kept::Set(set)
        if veil.inherited_set(path).as_ref() != Some(&set.clone().normalized()));
    Ok(Had {
        at: path.to_owned(),
        access,
        own,
        secret_name: db.name_is_secret(folder, &whole)?,
    })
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
    veil: &Veil,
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
                    found.push(of_bin((server, folder), veil, (path, &entry.path, rest))?);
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
    let born = if over {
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
        like: &[],
        hash: Some(&hash),
        bytes: &|| Some(bytes.to_vec()),
        player,
        away: false,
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
        like: &[],
        hash: None,
        bytes: &|| None,
        player: Some(who),
        away: false,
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
