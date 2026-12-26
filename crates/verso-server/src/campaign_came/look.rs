// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Where the files a new one may be are looked for, and what they give it
//! ([`super`]).

use super::*;

/// What the files a new one may be give it.
#[derive(Default)]
pub(super) struct From {
    /// One of them could not be found: whatever it had is not known.
    pub(super) unknown: bool,
    /// One was an attachment that followed the notes that show it.
    pub(super) followed: bool,
    /// One had an access of its own that kept someone out: it is the new
    /// file's own too, whatever its folder gives, for when the folder is
    /// shown.
    own: bool,
    pub(super) sets: Vec<NodeSet>,
    secret_name: bool,
    /// Where the hidden ones are, and the names the device knows them by: one
    /// moved since took what its folder gave along, as its own.
    pub(super) folders: Vec<String>,
}

impl From {
    /// The device knows one that was `had` by the name `path`.
    pub(super) fn moved_from(&mut self, path: &str, had: Option<&[Had]>) {
        let hidden = had.into_iter().flatten().filter(|h| h.hidden());
        self.folders.extend(hidden.map(|h| h.at.clone()));
        self.folders.push(path.to_owned());
    }

    /// The new file is one of `had`: with none, one nobody knows.
    pub(super) fn one_of(&mut self, had: Option<Vec<Had>>) {
        self.unknown |= had.as_ref().is_none_or(Vec::is_empty);
        self.maybe(had);
    }

    /// The new file may be one of `had` (none: they could not be read).
    pub(super) fn maybe(&mut self, had: Option<Vec<Had>>) {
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
    pub(super) fn narrowest(&self, would: &NodeSet) -> NodeSet {
        if self.unknown || self.followed {
            return NodeSet::default();
        }
        self.sets.iter().fold(would.clone(), |a, b| lowest(&a, b))
    }

    /// The set an attachment no set covers is given: only one that keeps it
    /// from someone, since with none it is seen where a note shows it. A
    /// player's own picture is hidden from the others by what the player
    /// saw alone: what is unknown is not told from what is kept from them.
    pub(super) fn uncovered(&self, player: Option<&str>) -> Option<NodeSet> {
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
pub(super) struct Had {
    /// Where it was.
    pub(super) at: String,
    pub(super) access: Kept,
    /// The access was its own, not its folder's.
    own: bool,
    secret_name: bool,
}

impl Had {
    pub(super) fn with(set: &NodeSet) -> Self {
        Self {
            at: String::new(),
            access: Kept::Set(set.clone()),
            own: false,
            secret_name: false,
        }
    }

    pub(super) fn hidden(&self) -> bool {
        matches!(&self.access, Kept::Set(set) if hides(set))
    }
}

pub(super) enum Kept {
    /// In no table: moved into one, a file follows its new folder.
    Outside,
    /// An attachment no set covered.
    Followed,
    Set(NodeSet),
}

/// The most files a name is followed to: past them, it cannot be told.
pub(super) const FOLLOWED: usize = 64;

/// The most changes that left the same bytes looked through: past them, as
/// many notes made from one template, which file had them cannot be told.
const ONCE: usize = 500;

/// Where the files a new one may be are looked for.
pub(super) struct Look<'a> {
    server: &'a Server,
    folder: &'a str,
    veil: &'a Veil,
    new: &'a New<'a>,
    /// Who makes the file, when a player who does not run its table.
    pub(super) player: Option<&'a str>,
    disk: RefCell<&'a mut Workspace>,
    /// The folder's files by their composed name, and what its bin holds by
    /// the name it had: read once, the first time either is asked for.
    kept: OnceCell<HashMap<String, String>>,
    bin: OnceCell<HashMap<String, Vec<String>>>,
    /// And the versions of a file that others were written over.
    past: OnceCell<HashMap<String, Vec<String>>>,
    /// Every path inside the bin, as names are compared: walked only for a
    /// file of a folder deleted whole.
    inside: OnceCell<HashSet<String>>,
    /// The new file's bytes ([`New::bytes`]), and what they say.
    read: OnceCell<Option<Vec<u8>>>,
    says: OnceCell<Option<Pieces>>,
}

impl<'a> Look<'a> {
    pub(super) fn new(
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
            past: OnceCell::new(),
            inside: OnceCell::new(),
            read: OnceCell::new(),
            says: OnceCell::new(),
        }
    }

    pub(super) fn drawing(&self, path: &str) -> bool {
        drawing_at(&mut self.disk.borrow_mut(), path)
    }

    /// The bytes of the file at `path` now, when they are few enough to
    /// compare.
    pub(super) fn text_at(&self, path: &str) -> Option<Vec<u8>> {
        let mut disk = self.disk.borrow_mut();
        let small = |n: &u64| *n <= crate::alike::MOST;
        disk.file_len(path).filter(small)?;
        disk.read_file(path).ok()
    }

    pub(super) fn has_folder(&self, dir: &str) -> bool {
        self.disk.borrow_mut().is_folder(dir)
    }

    pub(super) fn on_disk(&self, path: &str) -> bool {
        there(&mut self.disk.borrow_mut(), path)
    }

    /// The files the device named.
    pub(super) fn named(&self, from: &mut From) {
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

    /// [`was_a_tables`].
    pub(super) fn was_a_tables(&self, path: &str) -> bool {
        was_a_tables(self.server, self.folder, path)
    }

    /// Whether the device could not name all it may be: they are too many, or
    /// it was just given a copy of the folder.
    pub(super) fn unnamed(&self) -> bool {
        use verso_core::sync::{MOST, MOST_LIKE, TOO_MANY};
        let (like, waited) = (self.new.like, self.new.waited);
        like.len() > MOST_LIKE
            || like.iter().any(|(path, _)| path == TOO_MANY)
            || waited.len() > MOST
            || waited.iter().any(|(path, _)| path == TOO_MANY)
    }

    /// The new file, and all it was while it waited: each name with the bytes
    /// it had there.
    pub(super) fn all_it_was(&self) -> Vec<(&'a str, Option<&'a str>)> {
        let mut all = vec![(self.new.path, self.new.hash)];
        all.extend(self.new.waited.iter().map(|(at, hash)| {
            let hash = Some(hash.as_str()).filter(|h| !h.is_empty());
            (at.as_str(), hash)
        }));
        all
    }

    /// The files the one named `at` may be a copy of, and in a copy of a
    /// folder, what it would be given in the folder: a new note put there too.
    pub(super) fn copied(&self, at: &str, from: &mut From) {
        let dir = |p: &str| p.rsplit_once('/').map(|(dir, _)| folded(dir));
        for of in &copy_of(at) {
            from.maybe(self.had(of, self.new.hash));
            if dir(of) != dir(at) && self.veil.in_table(of) {
                from.maybe(self.those_told(self.now(of).map(|had| vec![had])));
            }
        }
    }

    /// What the names it waited under say of it: what the table gives there,
    /// and what it may be a copy of.
    pub(super) fn waited(&self, from: &mut From) {
        for (at, _) in self.new.waited {
            if self.veil.in_table(at) {
                from.maybe(self.those_told(self.now(at).map(|had| vec![had])));
            }
            self.copied(at, from);
        }
    }

    /// Whether the new one is words of the game master's, made away from the
    /// server, where something is hidden: nothing tells for sure that they are
    /// not of a hidden file, so it is hidden, whatever it says (ADR 0113 K.2,
    /// the maintainer, 2026-12-25). A picture or a sound is told by its bytes,
    /// and by what was touched on its pass.
    pub(super) fn words_brought(&self) -> bool {
        let brought = self.new.away && self.player.is_none() && says_words(self.new.path);
        brought && self.hides_something()
    }

    /// The files touched where the new one was made, on its pass: those that
    /// would keep it from someone do, and so does one nobody finds. Where the
    /// device can name none — they are too many, or it was just given a copy
    /// of the folder — whatever the table hides may be there.
    pub(super) fn touched(&self, from: &mut From) {
        let like = self.new.like;
        if self.unnamed() {
            from.unknown |= self.hides_something();
            return;
        }
        // What the folder is set up as is nobody's words.
        let files = like
            .iter()
            .filter(|(path, _)| !verso_fs::is_settings_path(path));
        for (path, hash) in files {
            let had = self.had(path, Some(hash.as_str()).filter(|h| !h.is_empty()));
            if self.would_hide(had.as_deref()) {
                from.moved_from(path, had.as_deref());
                from.one_of(had);
            }
        }
    }

    /// Whether any file of the folder's tables, or of its bin, may be kept
    /// from someone.
    pub(super) fn hides_something(&self) -> bool {
        hides_something((self.server, self.folder), self.veil, self.new.path)
    }

    /// What the file is given of all it may be.
    pub(super) fn given(&self, from: From) -> Option<(Option<NodeSet>, bool)> {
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
    pub(super) fn had(&self, path: &str, hash: Option<&str>) -> Option<Vec<Had>> {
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
    /// access of their own, or its name, or are in a table closed to its
    /// players; and with none there, those the bin keeps, and those that had
    /// them once ([`Self::had_once`]). A file hidden only by its folder does
    /// not count for its bytes alone: a note made from a template kept in a
    /// hidden folder is a new note. `all`: the names and the bytes it has and
    /// had.
    pub(super) fn same_bytes(&self, from: &mut From, all: &[(&str, Option<&str>)]) {
        let read = |hash: &str| -> Result<Vec<Had>, String> {
            let (db, folder, to) = (&self.server.db, self.folder, self.new.path);
            let mut there = db.paths_of(folder, hash)?;
            there.retain(|path| path != to);
            let mut found = Vec::new();
            let named = |path: &str| all.iter().any(|(at, _)| one_name(path, at));
            let counts = |path: &str| {
                self.veil.own_set(path).is_some()
                    || self.veil.set_aside(path).is_some()
                    || self.veil.shut_from(path, to)
                    || named(path)
            };
            for path in &there {
                if counts(path) && (self.new.player.is_none() || self.same_table(path)) {
                    found.push(self.now(path)?);
                }
            }
            if there.is_empty() {
                for path in db.deleted_with(folder, hash, FOLLOWED)? {
                    found.extend(self.in_bin(&path, Some(hash))?);
                }
            }
            // With one there that may be its original, only of those that count
            // by their bytes; and with one everybody reads, of none: what it
            // says is no secret.
            let seen = |path: &String| self.now(path).is_ok_and(|had| self.open(&had));
            if there.is_empty() || self.new.away && !there.iter().any(seen) {
                let had = self.had_once(hash)?.into_iter();
                let had = had.filter(|had| had.at != to && !there.contains(&had.at));
                found.extend(had.filter(|h| there.is_empty() || h.own || counts(&h.at)));
            }
            for had in &mut found {
                had.secret_name &= one_name(&had.at, to);
            }
            Ok(found)
        };
        for (_, hash) in all {
            let had = hash.map(|hash| self.those_told(read(hash)));
            let some = had.filter(|had| !had.as_ref().is_some_and(Vec::is_empty));
            if let Some(had) = some.filter(|_| !self.blank()) {
                from.maybe(had);
            }
        }
    }

    /// The files that had the bytes `hash` names once, wherever they are now,
    /// or as the bin keeps them: one written over since, whose old words come
    /// back from a backup, or from the desktop they were put on in the same
    /// pass that gave its name to another file.
    pub(super) fn had_once(&self, hash: &str) -> Result<Vec<Had>, String> {
        let db = &self.server.db;
        let all = db.once_with(self.folder, hash, ONCE + 1)?;
        if all.len() > ONCE {
            return Err("bytes too many files had".to_owned());
        }
        let mut found = Vec::new();
        for (seq, path) in all {
            found.extend(self.followed(&path, seq)?);
        }
        Ok(found)
    }

    /// Whether every player of the new file's table reads one that was `had`
    /// so.
    fn open(&self, had: &Had) -> bool {
        match &had.access {
            Kept::Outside => self.veil.table(self.new.path).is_none(),
            Kept::Followed => self.shown(&had.at, &self.players()),
            Kept::Set(set) => self.same_table(&had.at) && !hides(set),
        }
    }

    /// The files renamed from the new one's very name, where it reads like
    /// them: *Save again* in a window that missed the rename.
    pub(super) fn renamed_from_here(&self, from: &mut From) {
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
            if self.like(to, was.as_deref().unwrap_or_default()) {
                from.maybe(had);
            }
        }
    }

    /// Whether one of `had` would keep the new file from someone it would
    /// be shown to: a file not found may.
    pub(super) fn would_hide(&self, had: Option<&[Had]>) -> bool {
        let Some(had) = had.filter(|h| !h.is_empty()) else {
            return true;
        };
        let to = self.new.path;
        let covered = note_like(to) || self.veil.inherits(to);
        let would = covered.then(|| self.veil.effective_set(to));
        had.iter().any(|h| match (&h.access, &would) {
            (Kept::Outside, _) => false,
            // A picture the notes show to every player hides nothing.
            (Kept::Followed, _) => !self.shown(&h.at, &self.players()),
            (Kept::Set(set), Some(would)) => narrower(set, would) || h.own && hides(set),
            (Kept::Set(set), None) => hides(set),
        })
    }

    /// The players of the new file's table, and whoever is not told apart
    /// from them (none).
    pub(super) fn players(&self) -> Vec<Option<String>> {
        let seated = crate::campaign_cmds::players_of(self.server, self.folder, self.new.path);
        let seated = seated.unwrap_or_default().into_iter();
        seated.map(|p| Some(p.id)).chain([None]).collect()
    }

    /// Whether each of `who` sees the attachment at `path`, which no set
    /// covers, by a note that shows it (K.3). One that is gone is seen by
    /// nobody.
    pub(super) fn shown(&self, path: &str, who: &[Option<String>]) -> bool {
        let mut disk = self.disk.borrow_mut();
        there(&mut disk, path)
            && who.iter().all(|who| {
                let veil = who.as_ref().map(|who| self.veil.view(who));
                let veil = veil.as_deref().unwrap_or(self.veil);
                !crate::campaign_serve::is_hidden_in(&mut disk, veil, path)
            })
    }

    /// Whether the new file, in no table, may be the one touched on its pass
    /// at `path` (the `i`th of [`New::like`]), whose bytes were `hash`, by what
    /// the two say. Where that cannot be compared, a picture or a board too
    /// large, it may be it when it is of its kind and is not seen to have been
    /// changed where it is.
    pub(super) fn may_be(&self, i: usize, path: &str, hash: &str) -> bool {
        self.reads_like(path, hash).unwrap_or_else(|| {
            says_words(path) == says_words(self.new.path) && !self.in_place(i, path, hash)
        })
    }

    /// Whether the file touched there at `path` (the `i`th of
    /// [`New::like`]), whose bytes were `hash`, is itself still, there and
    /// here: renamed alone, or changed where it is, and reads like it did. A
    /// picture may be another one put at the name.
    pub(super) fn in_place(&self, i: usize, path: &str, hash: &str) -> bool {
        let known = || self.server.db.known(self.folder, path).ok().flatten();
        let now = || self.text_at(path).and_then(|b| Pieces::of(&b));
        self.new.still.contains(&i)
            && self.on_disk(path)
            && known().is_some_and(|k| {
                k.hash == hash
                    || matches!((self.said(path, hash), now()), (Some(old), Some(now)) if old.alike(&now))
            })
    }

    /// Whether the new file reads like the one of `path` whose bytes were
    /// `hash` ([`Self::said`]). Where either cannot be read, a picture's among
    /// them, it is taken so.
    pub(super) fn like(&self, path: &str, hash: &str) -> bool {
        !self.blank() && self.reads_like(path, hash).unwrap_or(true)
    }

    /// The same, none where either cannot be read.
    pub(super) fn reads_like(&self, path: &str, hash: &str) -> Option<bool> {
        let new = self
            .says
            .get_or_init(|| self.bytes().and_then(|b| Pieces::of(b)));
        match (new, self.said(path, hash)) {
            (Some(new), Some(old)) => Some(old.alike(new)),
            _ => None,
        }
    }

    /// What the file of `path` whose bytes were `hash` said: by the folder's
    /// history, which keeps no version of a few minutes, a file of those bytes
    /// there, or the version the bin has of one written over.
    pub(super) fn said(&self, path: &str, hash: &str) -> Option<Pieces> {
        let kept = self.server.history.with(|s| s.bytes(self.folder, hash));
        let there = || {
            let there = self.server.db.paths_of(self.folder, hash).ok()?;
            let found = there.iter().find_map(|p| self.text_at(p));
            found.filter(|b| crate::sync::sha256(b) == hash)
        };
        let kept = kept.ok().flatten().or_else(there);
        let kept = kept.or_else(|| self.written_over(path, hash));
        kept.and_then(|b| Pieces::of(&b))
    }

    /// The bytes `hash` names, of the versions the bin has of the file at
    /// `path`.
    pub(super) fn written_over(&self, path: &str, hash: &str) -> Option<Vec<u8>> {
        let past = self.past.get_or_init(|| {
            let mut all: HashMap<String, Vec<String>> = HashMap::new();
            let records = self.server.db.trash_records(self.folder);
            for r in records
                .unwrap_or_default()
                .into_iter()
                .filter(|r| r.replaced)
            {
                all.entry(folded(&r.original)).or_default().push(r.path);
            }
            all
        });
        let disk = self.disk.borrow();
        let mut of = past.get(&folded(path)).into_iter().flatten().rev();
        of.find_map(|at| {
            disk.trash_bytes(at, hash, crate::alike::MOST)
                .ok()
                .flatten()
        })
    }

    /// The new file's own bytes, read once.
    pub(super) fn bytes(&self) -> Option<&Vec<u8>> {
        self.read.get_or_init(|| (self.new.bytes)()).as_ref()
    }

    pub(super) fn blank(&self) -> bool {
        self.bytes()
            .is_some_and(|b| crate::alike::blank(self.new.path, b))
    }

    /// Every file that had the name `at`.
    pub(super) fn anyone(&self, at: &str) -> Result<Vec<Had>, String> {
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
    pub(super) fn followed(&self, at: &str, mut seq: i64) -> Result<Vec<Had>, String> {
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
    pub(super) fn binned(&self, path: &str) -> Option<Vec<Had>> {
        self.those_told(self.in_bin(path, None))
    }

    pub(super) fn those_told(&self, read: Result<Vec<Had>, String>) -> Option<Vec<Had>> {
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
    pub(super) fn spelled(&self, path: &str) -> Result<String, String> {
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
    pub(super) fn in_bin(&self, path: &str, hash: Option<&str>) -> Result<Vec<Had>, String> {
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
                let of = (self.server, self.folder);
                found.push(of_bin(of, (self.veil, self.new.path), (path, entry, ""))?);
            }
        }
        let mut above = path;
        while let Some((dir, _)) = above.rsplit_once('/') {
            let rest = &path[dir.len()..];
            for entry in bin.get(&folded(dir)).into_iter().flatten() {
                let whole = format!("{entry}{rest}");
                if self.bin_holds(&whole)? && it(&whole) {
                    let of = (self.server, self.folder);
                    found.push(of_bin(of, (self.veil, self.new.path), (path, entry, rest))?);
                }
            }
            above = dir;
        }
        Ok(found)
    }

    /// Whether the bin holds something at `path`, inside one of its folders.
    pub(super) fn bin_holds(&self, path: &str) -> Result<bool, String> {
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
    pub(super) fn now(&self, path: &str) -> Result<Had, String> {
        let covered = |p| note_like(p) || self.veil.own_set(p).is_some() || self.veil.inherits(p);
        // One taken out of a table keeps what it had there, but to another
        // file of no table once someone reads it where it is.
        let aside = self.veil.set_aside(path).filter(|_| {
            let readers = || crate::campaign_left::readers_outside(self.server, self.folder, path);
            self.veil.in_table(self.new.path) || readers().is_ok_and(|all| all.is_empty())
        });
        let access = match self.veil.table(path) {
            None => aside.map_or(Kept::Outside, Kept::Set),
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

    pub(super) fn same_table(&self, path: &str) -> bool {
        let root = |p: &str| self.veil.table(p).map(|t| t.root.as_str());
        root(path) == root(self.new.path)
    }

    /// Whether who makes the new file may be told, by what it is given, of
    /// a file that was `had` so: a player, only of one they see; a
    /// co-game-master, of every one of the table they run.
    pub(super) fn told(&self, had: &Had) -> bool {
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

/// Whether any file of the folder's tables, or of its bin, may be kept from
/// someone who sees what is at `path`.
pub(super) fn hides_something((server, folder): (&Server, &str), veil: &Veil, path: &str) -> bool {
    let facts = veil.facts();
    let here = |root: &str| veil.table(path).is_some_and(|t| t.root == root);
    facts.sets.values().any(hides)
        || (facts.tables.iter())
            .any(|t| !t.open && !here(&t.root) || veil.own_set(&t.root).is_none())
        || (server.db.access_under(folder, ".trash"))
            .map_or(true, |all| all.iter().any(|(_, set)| hides(set)))
}

/// Whether a table was in the folder of the file at `path`, or above it, that
/// has another name now, or is gone.
fn was_a_tables(server: &Server, folder: &str, path: &str) -> bool {
    let left = server.db.tables_left(folder);
    left.map_or(true, |all| {
        all.iter().any(|(root, _)| campaign::covers(root, path))
    })
}

/// What the bin's `entry` keeps of the file once at `path`, which is
/// `rest` inside it (empty: the entry itself), for a new one at `to`.
pub(super) fn of_bin(
    (server, folder): (&Server, &str),
    (veil, to): (&Veil, &str),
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
    // Of a table that went to the bin whole: as it was there.
    let table = db.table_in_bin(folder, &whole)?;
    // Of one that has another name now, or was taken off, nobody can tell:
    // closed to its players then, what the file kept says they saw it.
    let lost = || table.is_none() && !veil.in_table(path) && was_a_tables(server, folder, path);
    let shut = table == Some(false) || veil.shut_from(path, to) || lost();
    let access = match set {
        _ if shut => Kept::Set(NodeSet::default()),
        Some(set) => Kept::Set(set),
        None if table.is_none() && !veil.in_table(path) => Kept::Outside,
        // An attachment no set covered (`campaign_cmds::after_write`).
        None if !note_like(path) => Kept::Followed,
        // A file deleted by itself keeps what it had, unless it was in no
        // table; one of a folder that no set covered was hidden.
        None if rest.is_empty() => Kept::Outside,
        None => Kept::Set(NodeSet::default()),
    };
    // One deleted by itself took along what it followed: not its own, where
    // that is what its folder gives still.
    let own = matches!(&access, Kept::Set(set)
        if veil.inherited_set(path).as_ref() != Some(&set.clone().normalized())
            || db.access_was_own(folder, &whole)?);
    Ok(Had {
        at: path.to_owned(),
        access,
        own,
        secret_name: db.name_is_secret(folder, &whole)?,
    })
}
