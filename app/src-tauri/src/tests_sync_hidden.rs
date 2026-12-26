// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What is hidden at a table stays hidden, whatever is done to the files
//! (ADR 0113 K.2). Five reviews of the rule each found an order of ordinary
//! actions nobody had thought of; here a generator thinks of them, against a
//! real server: on the game master's computer, away from the server for a
//! few actions at a time, with a window at the table meanwhile; and by hand,
//! on the server's own disk. Only the hidden files have the word, so any
//! file with it that a player's device is told of is a leak.
//!
//! The table is the whole folder ([`World::Whole`]), or in a folder of its own
//! in one the players read, beside a table closed to them and common folders
//! ([`World::Within`]): there what is hidden may not come out of it at all.
//!
//! And after each absence the two sides agree, but for the files the window
//! says wait, and nothing anyone wrote is gone: it is here, there, or in the
//! server's bin.
//!
//! What ADR 0113 lists under "What stays" is not generated: each `may_*`
//! below says which.
//!
//! `VERSO_SEEDS=from..to` runs others than the few of every day, and
//! `VERSO_TRACE=1` prints what each did.

use std::collections::{BTreeMap, BTreeSet};
use std::fmt::Write as _;

use serde_json::json;

use super::tests_live_table::{Browser, browser};
use super::tests_sync::{Device, Running, changed, device, files, kept, on, read, serve, write};
use super::tests_sync_came::{deleted, give, renamed};
use super::tests_sync_hidden_disk::{Disk, there, walked};
use super::tests_sync_hidden_text::{
    Rng, WORD, body, edited, ext, joined, numbers, rebased, seeds, stem, union, without,
};

/// A file on the game master's computer, as the actions of one absence
/// leave it.
#[derive(Clone, Debug)]
struct File {
    /// Its name when both sides last agreed; none, made since.
    was: Option<String>,
    hidden: bool,
    /// Its secret was written since: the server knows no hidden file here.
    /// Taken out of the hidden folder by itself, it is an open note, or a
    /// new one, to every side ("What stays"); it goes with its folder only.
    unsaid: bool,
    edited: bool,
    copied: Copied,
}

/// A copy with a name of its own that was written in is a new file ("What
/// stays"); one of a file hidden by its folder alone is told by its name
/// (choice iv).
#[derive(Clone, Copy, Debug, PartialEq)]
enum Copied {
    No,
    /// May be renamed, never written in.
    ByBytes,
    ByName,
}

/// A file put out of the folder, in the Trash or on the desktop.
struct Out {
    path: String,
    text: String,
    /// The server had it as it was: it is told by its bytes under any name.
    told: bool,
    /// The computer it was put out on.
    second: bool,
}

/// Where the table is.
#[derive(Clone, Copy, Debug, PartialEq)]
enum World {
    Whole,
    Within,
    /// As `Within`, in a folder only its owner reads: the players are of its
    /// tables alone. What is hidden goes out of them, and comes back so.
    Alone,
}

/// A computer that syncs, and its connection.
type Computer = (Box<Device>, Box<super::sync::Link>);

/// Whose hands move the files.
enum Hands {
    /// The game master's, on a computer that syncs, away from the server.
    Away(Box<Device>, Box<super::sync::Link>),
    /// Anyone's, on the server's own disk.
    Disk(Disk),
}

struct Table {
    r: Running,
    owner: Browser,
    bia: Browser,
    hands: Hands,
    rng: Rng,
    /// The folders hidden from the players, whatever their names became.
    secret: BTreeSet<String>,
    /// The names this absence gave them, which the server has not heard of.
    away: BTreeSet<String>,
    /// The names both sides last agreed on: a file put at one of another is
    /// an edit of that one to every side.
    taken: BTreeSet<String>,
    fresh: u32,
    did: String,
    /// The last file moved by hand was found under its new name already.
    found: bool,
    world: World,
    /// The other computer of the game master's, when there are two.
    other: Option<Computer>,
    /// Which of the two it is, by turns.
    second: bool,
    /// What was put out of the folder.
    out: Vec<Out>,
    /// Some of it came back in this absence.
    back: bool,
    /// The bin was short of room once: it may have let some of it go since.
    short: bool,
    /// The table a window closed for this absence, and the one that was
    /// closed already.
    closed: Option<Vec<String>>,
    /// Which of two tables is which cannot be told any more.
    lost: bool,
    /// The lines somebody wrote over: a computer away for longer has them
    /// still.
    over: BTreeSet<String>,
    /// The table's folder, as it is named here, followed by `/`; empty, the
    /// whole folder.
    root: String,
}

impl Table {
    fn new(seed: u64, by_hand: bool, world: World) -> Self {
        let mut rng = Rng(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
        let mut all: Vec<(String, String)> = Vec::new();
        for (dir, hidden, own) in [
            ("Notas", false, false),
            ("Notas", false, false),
            ("Notas", true, true),
            ("Notas", true, true),
            ("Segredos", true, false),
            ("Segredos", true, false),
            ("Segredos/Cripta", true, false),
            ("Do Caio", true, false),
            ("Da Bia", false, false),
            ("Mundo", false, false),
            ("Mundo/Oculto", true, false),
        ] {
            let n = all.len();
            let own = if own { " própria" } else { "" };
            let text = body(&mut rng, &format!("N{n}"), hidden);
            all.push((format!("{dir}/N{n}{own}.md"), text));
        }
        let root = if world == World::Whole { "" } else { "Mesa/" };
        for (path, _) in &mut all {
            path.insert_str(0, root);
        }
        if world != World::Whole {
            for (path, hidden) in [
                ("Cofre/C1.md", true),
                ("Cofre/C2.md", false),
                ("Planos/O1.md", false),
                ("Planos/O2.md", false),
                ("Planos/Velhos/O3.md", false),
                ("leia.md", false),
            ] {
                all.push((path.to_owned(), body(&mut rng, path, hidden)));
            }
        }
        // Pictures: nothing in their bytes says what they are.
        all.push((format!("{root}Notas/M9 própria.png"), "9".to_owned()));
        all.push((format!("{root}Notas/M10.png"), "10".to_owned()));
        let refs: Vec<(&str, &str)> = all.iter().map(|(p, t)| (p.as_str(), t.as_str())).collect();
        let r = serve(&refs);
        let owner = browser(&r, &r.owner);
        owner.call("reindex", json!({})).unwrap();
        let table = root.trim_end_matches('/');
        let mut tables = vec![(table, true)];
        if world != World::Whole {
            tables.push(("Cofre", false));
        }
        for (table, open) in tables {
            owner
                .call("campaign_make", json!({ "root": table }))
                .unwrap();
            let open = json!({ "root": table, "open": open });
            owner.call("campaign_settings", open).unwrap();
            give(&owner, table, "see", &[]);
        }
        let at = |dir: &str| format!("{root}{dir}");
        let who = json!({ "paths": [at("Da Bia")] });
        let who = owner.call("access_get", who).unwrap();
        let bia = who[0]["players"][0]["id"].as_str().unwrap().to_owned();
        give(&owner, &at("Segredos"), "none", &[]);
        give(&owner, &at("Mundo/Oculto"), "none", &[]);
        give(&owner, &at("Do Caio"), "see", &[(&bia, "none")]);
        give(&owner, &at("Da Bia"), "none", &[(&bia, "see")]);
        for (path, _) in all.iter().filter(|(p, _)| p.contains("própria")) {
            give(&owner, path, "none", &[]);
        }
        let hands = if by_hand {
            let at = r._dirs.1.path().join("Campanha");
            Hands::Disk(Disk::of(at, &all))
        } else {
            let gm = device(&r, &r.owner, &[]);
            let link = kept(&gm);
            Hands::Away(Box::new(gm), Box::new(link))
        };
        if world == World::Alone {
            let db = &r.server.upgrade().unwrap().db;
            for table in ["Mesa", "Cofre"] {
                let share = db.make_share(&r.folder, table).unwrap();
                let role = verso_server::db::Role::Reader;
                db.grant_share(&share.id, &bia, role).unwrap();
            }
        }
        let bia = browser(&r, &r.reader);
        let secret = ["Segredos", "Segredos/Cripta", "Do Caio", "Mundo/Oculto"].map(at);
        let mut t = Self {
            r,
            owner,
            bia,
            hands,
            rng,
            secret: secret.into_iter().collect(),
            away: BTreeSet::new(),
            taken: BTreeSet::new(),
            fresh: 0,
            did: format!("seed {seed}\n"),
            found: false,
            world,
            other: None,
            second: false,
            out: Vec::new(),
            back: false,
            short: false,
            closed: None,
            lost: false,
            over: BTreeSet::new(),
            root: root.to_owned(),
        };
        t.pass();
        t.put(&at("Notas/M9 própria.png"), &format!("PNG {WORD} 9"));
        t.put(&at("Notas/M10.png"), "PNG praça 10");
        t.pass();
        t.check();
        if seed.is_multiple_of(4) && !by_hand {
            t.say("two computers");
            let new = device(&t.r, &t.r.owner, &[]);
            let link = kept(&new);
            t.other = Some((Box::new(new), Box::new(link)));
            t.turn();
            t.pass();
            t.turn();
        }
        t
    }

    /// The other computer's turn.
    fn turn(&mut self) {
        if let Hands::Away(gm, link) = &mut self.hands
            && let Some(other) = &mut self.other
        {
            std::mem::swap(gm, &mut other.0);
            std::mem::swap(link, &mut other.1);
            self.second = !self.second;
        }
    }

    fn files(&self) -> Vec<String> {
        match &self.hands {
            Hands::Away(gm, _) => files(gm),
            Hands::Disk(disk) => disk.files(),
        }
    }

    /// A file's text; of a picture, what its bytes would say.
    fn text(&self, path: &str) -> String {
        let bytes = match &self.hands {
            Hands::Away(gm, _) => read(gm, path),
            Hands::Disk(disk) => disk.read(path),
        };
        String::from_utf8_lossy(&bytes.unwrap_or_default()).replace('\u{fffd}', "")
    }

    /// A picture's bytes are no text, whatever they say.
    fn put(&mut self, path: &str, text: &str) {
        let picture = matches!(ext(path), ".png" | ".webp");
        let start: &[u8] = if picture { b"\xff" } else { b"" };
        let bytes = [start, text.as_bytes()].concat();
        match &mut self.hands {
            Hands::Away(gm, _) => write(gm, path, &bytes),
            Hands::Disk(disk) => disk.write(path, &bytes),
        }
    }

    fn delete(&mut self, path: &str) {
        self.say(&format!("deleted {path}"));
        let binned = self.rng.one_in(2);
        match &mut self.hands {
            Hands::Away(gm, _) => deleted(gm, path),
            Hands::Disk(disk) => disk.delete(path, binned),
        }
    }

    /// By hand, the folder's step may find the one name before the other.
    fn go(&mut self, from: &str, to: &str) {
        self.say(&format!("{from} -> {to}"));
        let steps = self.rng.below(8);
        self.found = steps < 2 && matches!(self.hands, Hands::Disk(_));
        match &mut self.hands {
            // A note is renamed to a note: as another kind, saved so.
            Hands::Away(gm, _) if ext(from) != ext(to) => {
                write(gm, to, &read(gm, from).unwrap());
                deleted(gm, from);
            }
            Hands::Away(gm, _) => renamed(gm, from, to),
            Hands::Disk(disk) if steps > 1 => disk.rename(from, to),
            Hands::Disk(disk) => {
                let bytes = disk.read(from).unwrap();
                if steps == 0 {
                    disk.write(to, &bytes);
                } else {
                    disk.delete(from, false);
                }
                self.say(if steps == 0 {
                    "  the new name first"
                } else {
                    "  the old name first"
                });
                self.pass();
                let Hands::Disk(disk) = &mut self.hands else {
                    return;
                };
                if steps == 0 {
                    disk.delete(from, false);
                } else {
                    disk.write(to, &bytes);
                }
            }
        }
    }

    fn say(&mut self, what: &str) {
        let _ = writeln!(self.did, "  {what}");
    }

    fn name(&mut self, ext: &str) -> String {
        self.fresh += 1;
        format!("R{}{ext}", self.fresh)
    }

    /// A pass, the many deletions it may ask about being meant; by hand, a
    /// walk of the folder.
    fn pass(&mut self) {
        match &mut self.hands {
            Hands::Away(gm, link) => {
                changed(gm, &[]);
                if on(gm, link).paused.is_some() {
                    gm.s.confirm();
                    on(gm, link);
                }
                changed(gm, &[]);
            }
            Hands::Disk(_) => walked(&self.r, &self.owner),
        }
    }

    /// No file with the word is told to the player, by its name or its
    /// text.
    fn check(&self) {
        // Of a folder she does not read, she is given it to look at the tables.
        let reads = |yes: bool| {
            let server = self.r.server.upgrade().unwrap();
            let bia = server.db.account_by_email("bia@casa.lan").unwrap().unwrap();
            if yes {
                let role = verso_server::db::Role::Reader;
                server.db.grant(&self.r.folder, &bia.id, role).unwrap();
            } else {
                server.db.revoke(&self.r.folder, &bia.id).unwrap();
            }
        };
        if self.world == World::Alone {
            reads(true);
        }
        self.looked();
        if self.world == World::Alone {
            reads(false);
        }
    }

    fn looked(&self) {
        let tables = self.owner.call("campaign_status", json!({})).unwrap();
        let tables = tables["tables"].as_array().unwrap().iter();
        let tables: Vec<String> = tables
            .map(|t| format!("{}/", t["root"].as_str().unwrap()))
            .collect();
        let at_one =
            |p: &str| self.world != World::Alone || tables.iter().any(|t| p.starts_with(t));
        // A folder that was closed to her, or not hers, is opened again.
        let open = || {
            let id = json!({ "id": self.r.folder });
            self.bia.call("open_server_folder", id)
        };
        let ask = || self.bia.call("sync_state", json!({}));
        let Ok(state) = ask().or_else(|_| open().and_then(|_| ask())) else {
            assert!(
                self.closed.is_some(),
                "the folder is not told\n{}",
                self.did
            );
            return;
        };
        for file in state["files"].as_array().unwrap() {
            let path = file["path"].as_str().unwrap();
            if !at_one(path) {
                continue;
            }
            let text = String::from_utf8_lossy(&there(&self.r, path)).into_owned();
            let kept = || format!("{}hidden: {}", self.did, self.hidden());
            assert!(!text.contains(WORD), "{path} is told\n{}\n{text}", kept());
        }
        for path in self.files() {
            if at_one(&path) && self.text(&path).contains(WORD) {
                let read = self.bia.call("read_text", json!({ "path": path }));
                let read = read.map_or(String::new(), |r| r.to_string());
                assert!(!read.contains(WORD), "{path} is read\n{}", self.did);
            }
        }
    }

    /// The server's files, or what its bin holds.
    fn server_has(&self) -> BTreeMap<String, String> {
        let state = self.owner.call("sync_state", json!({})).unwrap();
        let state = state["files"].as_array().unwrap().iter();
        let hash = |f: &serde_json::Value, of: &str| f[of].as_str().unwrap().to_owned();
        state.map(|f| (hash(f, "path"), hash(f, "hash"))).collect()
    }

    /// What each file in the server's bin has.
    fn binned(&self) -> Vec<Vec<u8>> {
        Disk::of(self.r._dirs.1.path().join("Campanha"), &[]).binned_bytes()
    }

    /// Every line somebody wrote, by the number at its end: of the files here,
    /// and of the server's and its bin's.
    fn lines(&self) -> [BTreeSet<String>; 2] {
        let mut out = [BTreeSet::new(), BTreeSet::new()];
        let mut read = |side: usize, text: &str| {
            let last = |l: &str| Some(l.rsplit(' ').next()?.to_owned());
            let numbers = text.lines().filter_map(last);
            let number = |n: &String| n.len() > 2 && n.bytes().all(|b| b.is_ascii_digit());
            out[side].extend(numbers.filter(number));
        };
        for path in self.files() {
            read(0, &self.text(&path));
        }
        // By hand, the one disk is read already.
        if let Hands::Away(..) = &self.hands {
            for path in self.server_has().keys() {
                read(1, &String::from_utf8_lossy(&there(&self.r, path)));
            }
        }
        for bytes in self.binned() {
            read(1, &String::from_utf8_lossy(&bytes));
        }
        out
    }

    /// Which files have each line, for the story of one that is lost.
    fn whose(&self) -> String {
        let mut out = String::new();
        let mut of = |side: &str, path: &str, text: &str| {
            let _ = writeln!(out, "    {side} {path}: {}", numbers(text, ""));
        };
        for path in self.files() {
            of("here", &path, &self.text(&path));
        }
        if let Hands::Away(..) = &self.hands {
            for path in self.server_has().keys() {
                let text = there(&self.r, path);
                of("there", path, &String::from_utf8_lossy(&text));
            }
        }
        out
    }

    /// The two sides agree after a few passes, but for what waits, and nothing
    /// of what there was (`had`) is lost.
    fn settled(&mut self, had: &BTreeSet<String>, whose: &str) {
        for _ in 0..3 {
            self.pass();
            self.check();
        }
        let now = union(self.lines());
        let lost: Vec<&String> = had.difference(&now).collect();
        let of = whose
            .lines()
            .filter(|l| lost.iter().any(|n| l.contains(*n)));
        let of: Vec<&str> = of.collect();
        assert!(lost.is_empty(), "lost {lost:?} of {of:?}\n{}", self.did);
        let Hands::Away(gm, _) = &self.hands else {
            return;
        };
        let waits = gm.s.status().refused;
        let waits: BTreeMap<&str, &str> = waits
            .iter()
            .map(|f| (f.path.as_str(), f.reason.as_str()))
            .collect();
        let here = files(gm).into_iter().map(|p| {
            let hash = verso_core::history::sha256(&read(gm, &p).unwrap());
            (p, hash)
        });
        let mut here: BTreeMap<String, String> = here.collect();
        let mut there = self.server_has();
        // One moved here is there by the name it had.
        let of_waiting = here
            .iter()
            .filter(|(p, _)| waits.contains_key(p.as_str()))
            .map(|(_, h)| h.clone());
        let of_waiting: BTreeSet<String> = of_waiting.collect();
        there.retain(|p, h| here.contains_key(p) || !of_waiting.contains(h));
        // A table that waits whole for its name keeps there what was written
        // in here too.
        let mut taken = waits.iter().filter(|(_, why)| **why == "table_name_taken");
        if let Some((name, _)) = taken.next()
            && let Some(table) = self.table_there()
        {
            there.retain(|p, _| !p.starts_with(&format!("{table}/")));
            // And what a window put in the folder that has the name, which is
            // where it was here.
            let top = name.split('/').next().unwrap_or(name);
            let put = |p: &String| p.starts_with(&format!("{top}/"));
            let moved: BTreeSet<String> = (there.iter().filter(|(p, _)| put(p)))
                .map(|(_, h)| h.clone())
                .collect();
            there.retain(|p, _| !put(p));
            here.retain(|p, h| there.contains_key(p) || !moved.contains(h));
        }
        for all in [&mut here, &mut there] {
            all.retain(|p, _| !waits.contains_key(p.as_str()) && !p.starts_with(".verso/"));
        }
        let only = |a: &BTreeMap<String, String>, b: &BTreeMap<String, String>| {
            let other = a.iter().filter(|(p, h)| b.get(*p) != Some(*h));
            other.map(|(p, _)| p.clone()).collect::<Vec<_>>()
        };
        let (mine, theirs) = (only(&here, &there), only(&there, &here));
        let same = mine.is_empty() && theirs.is_empty();
        let why = format!("here {mine:?} there {theirs:?} waits {waits:?}");
        assert!(same, "{why}\n{}", self.did);
        let why = ["kept_at_table", "table_left", "table_name_taken"];
        let fine = waits.values().all(|w| why.contains(w));
        assert!(fine, "waits {waits:?}\n{}", self.did);
    }

    /// The table's folder on the server; none, it went to the bin.
    fn table_there(&self) -> Option<String> {
        let all = self.owner.call("campaign_status", json!({})).unwrap();
        let mut all = all["tables"].as_array().unwrap().iter();
        let open = all.find(|t| t["open"] == true)?;
        Some(open["root"].as_str().unwrap().to_owned())
    }

    /// The table where it is now, for what is done next.
    fn at_the_root(&mut self) {
        if self.world != World::Whole
            && let Some(root) = self.table_there()
        {
            self.root = format!("{root}/");
        }
    }

    /// A few actions with no server, and a window's meanwhile; then a pass.
    fn absence(&mut self) {
        let by_hand = matches!(self.hands, Hands::Disk(_));
        self.at_the_root();
        if self.other.is_some() && self.rng.one_in(2) {
            self.turn();
            let late = self.rng.one_in(3);
            self.say(if late {
                "the other computer, away for longer"
            } else {
                "the other computer"
            });
            if !late {
                self.pass();
            }
        }
        if !by_hand && self.rng.one_in(6) {
            self.say("the app opened again");
            let Hands::Away(gm, link) = &mut self.hands else {
                return;
            };
            **link = kept(gm);
        }
        self.back = false;
        let agreed = self.lines();
        // What there is was there a while ago: no folder of it is a new one.
        let server = self.r.server.upgrade().unwrap();
        server.db.an_hour_later_for_tests(&self.r.folder).unwrap();
        let window = self.rng.one_in(3);
        if window && by_hand {
            // On the one disk: first, or its file may be gone.
            let names = self.files().into_iter().collect();
            self.window(&names);
            self.at_the_root();
        }
        let mut here: BTreeMap<String, File> = self
            .files()
            .into_iter()
            .map(|p| {
                let hidden = self.text(&p).contains(WORD);
                let was = Some(p.clone());
                let (edited, copied) = (false, Copied::No);
                let file = File {
                    was,
                    hidden,
                    unsaid: false,
                    edited,
                    copied,
                };
                (p, file)
            })
            .collect();
        let names: BTreeSet<String> = here.keys().cloned().collect();
        self.taken.clone_from(&names);
        self.comes_back(&mut here);
        self.actions(&mut here, &names);
        if !by_hand && self.rng.one_in(4) {
            self.cut();
            // What the other computer did came on it.
            let now: BTreeSet<String> = self.files().into_iter().collect();
            here.retain(|p, _| now.contains(p));
            self.actions(&mut here, &names);
        }
        // A name none of its files kept is no folder the server heard of.
        let away = std::mem::take(&mut self.away);
        let used = |d: &String| here.keys().any(|p| p.starts_with(&format!("{d}/")));
        self.secret.retain(|d| !away.contains(d) || used(d));
        if window && !by_hand {
            // Of those there still: a pass cut may have carried some away.
            let state = self.owner.call("sync_state", json!({})).unwrap();
            let there = state["files"].as_array().unwrap().iter();
            let there: BTreeSet<&str> = there.filter_map(|f| f["path"].as_str()).collect();
            self.window(&(names.into_iter().filter(|p| there.contains(p.as_str()))).collect());
        }
        if !by_hand && self.rng.one_in(8) {
            self.another_computer();
        }
        // But for what one side wrote over.
        let now = self.lines();
        let over = |i: usize| agreed[i].difference(&now[i]).cloned();
        let mut over: BTreeSet<String> = over(0).chain(over(1)).collect();
        over.extend(self.over.iter().cloned());
        let had = union(now.clone()).difference(&over).cloned().collect();
        let whose = self.whose();
        self.pass();
        self.check();
        self.pass();
        self.check();
        self.settled(&had, &whose);
        self.opened();
        self.later();
        self.check();
        if std::env::var("VERSO_TRACE").is_ok() {
            let hidden = self.hidden();
            self.say(&format!("hidden: {hidden}"));
        }
    }

    /// The access the table keeps: what is hidden from everyone, and what is
    /// some player's.
    fn hidden(&self) -> String {
        let all = self.owner.call("campaign_status", json!({})).unwrap();
        let notes = all["notes"].as_array().unwrap().iter();
        let of = notes.map(|n| {
            let path = n["path"].as_str().unwrap_or_default();
            format!(
                "{path} ({})",
                n["audience"]["kind"].as_str().unwrap_or_default()
            )
        });
        of.collect::<Vec<_>>().join(", ")
    }

    fn actions(&mut self, here: &mut BTreeMap<String, File>, names: &BTreeSet<String>) {
        for _ in 0..=self.rng.below(5) {
            self.action(here, names);
        }
    }

    /// A pass in which what goes crosses and what comes does not: the folder
    /// has no room for it.
    fn cut(&mut self) {
        self.say("a pass cut: no room there");
        let room = |bytes| {
            let server = self.r.server.upgrade().unwrap();
            server.db.set_quota(&self.r.folder, bytes).unwrap();
        };
        let ([_, before], binned) = (self.lines(), self.binned());
        room(Some(1));
        self.pass();
        self.check();
        // The bin is emptied for the room: a file deleted on purpose, which
        // the computer away for longer has still; and one that was put out of
        // the folder is nobody's any more, and does not come back.
        let [_, now] = self.lines();
        self.over.extend(before.difference(&now).cloned());
        let kept = self.binned();
        let went = |b: &Vec<u8>| binned.contains(b) && !kept.contains(b);
        self.out.retain(|out| !went(&out.text.clone().into_bytes()));
        self.short = true;
        let room = |bytes| {
            let server = self.r.server.upgrade().unwrap();
            server.db.set_quota(&self.r.folder, bytes).unwrap();
        };
        room(None);
    }

    /// The folder as it is here copied to a new computer, which knows of no
    /// pass, and linked there first.
    fn another_computer(&mut self) {
        self.say("another computer, with a copy of the folder");
        let new = device(&self.r, &self.r.owner, &[]);
        let Hands::Away(gm, _) = &self.hands else {
            return;
        };
        for path in files(gm) {
            write(&new, &path, &read(gm, &path).unwrap());
        }
        let mut link = kept(&new);
        if on(&new, &mut link).paused.is_some() {
            new.s.confirm();
            on(&new, &mut link);
        }
        self.check();
    }

    /// One action here.
    fn action(&mut self, here: &mut BTreeMap<String, File>, names: &BTreeSet<String>) {
        let all: Vec<String> = here.keys().cloned().collect();
        let Some(mut path) = self.rng.pick(&all).cloned() else {
            return;
        };
        let mut what = self.rng.below(15);
        // What waits here is moved about, and put away, more than the rest.
        if let Hands::Away(gm, _) = &self.hands
            && self.rng.one_in(5)
        {
            let waits = gm.s.status().refused.into_iter().map(|f| f.path);
            let waits: Vec<String> = waits.filter(|p| here.contains_key(p)).collect();
            if let Some(one) = self.rng.pick(&waits) {
                path.clone_from(one);
                if self.rng.one_in(2) {
                    what = 14;
                }
            }
        }
        let file = here[&path].clone();
        if file.copied == Copied::ByName || file.unsaid {
            return;
        }
        let copied = file.copied != Copied::No;
        // A file at a name another had when both sides last agreed: written
        // in, it is an edit of that one to every side ("What stays").
        let may_edit = !copied && (file.was.as_ref() == Some(&path) || !names.contains(&path));
        match what {
            // Put out of the folder, in the Trash or on the desktop, to come
            // back in another absence. What the server never had of it, once
            // written in, is known by the name it had alone.
            14 if !matches!(self.hands, Hands::Disk(_)) => {
                let crossed = file.was.as_ref() == Some(&path);
                if file.edited && !crossed || self.out.len() > 3 {
                    return;
                }
                self.out.push(Out {
                    path: path.clone(),
                    text: self.text(&path),
                    told: !file.edited,
                    second: self.second,
                });
                self.say("out of the folder:");
                self.delete(&path);
                here.remove(&path);
            }
            0 | 1 => {
                let to = self.elsewhere(&path);
                self.rename(here, &path, &to);
                if may_edit && self.rng.one_in(2) {
                    self.edit(here, &to);
                }
            }
            2 if may_edit => self.edit(here, &path),
            3 => {
                let mut dirs = ["Notas", "Da Bia", "Nova"].map(|d| self.at(d)).to_vec();
                if self.world != World::Whole {
                    // One of them an old name of the table's, maybe.
                    dirs.extend(["Planos", "Fora", "Mesa/Notas"].map(str::to_owned));
                }
                let dir = self.rng.pick(&dirs).unwrap().clone();
                let to = format!("{dir}/{}", self.name(".md"));
                self.make(here, &to, None);
            }
            // Its name taken: by another note, or by the players' version of
            // it.
            4 | 5 => {
                let to = self.elsewhere(&path);
                let was = self.text(&path);
                self.rename(here, &path, &to);
                if may_edit && self.rng.one_in(2) {
                    self.edit(here, &to);
                }
                let theirs = self.rng.one_in(2).then(|| without(&was));
                self.make(here, &path, theirs);
            }
            6 => {
                let other = self.rng.pick(&all).cloned().unwrap_or_default();
                let edited = file.edited || here[&other].edited;
                let copied = copied || here[&other].copied != Copied::No;
                let unsaid = here[&other].unsaid;
                if other == path || edited || copied || unsaid || ext(&other) != ext(&path) {
                    return;
                }
                // By hand, no secret takes the place of a file of no table.
                if self.stays(&path) != self.stays(&other) {
                    return;
                }
                let middle = format!("{}/{}", self.at("Notas"), self.name(ext(&path)));
                self.rename(here, &path, &middle);
                self.rename(here, &other, &path);
                self.rename(here, &middle, &other);
            }
            7 => {
                // Put over it: never one that was written in.
                let hidden = |p: &&String| {
                    let file = &here[*p];
                    file.hidden && !file.edited && file.copied != Copied::ByName
                };
                let hidden: Vec<String> = all.iter().filter(hidden).cloned().collect();
                self.delete(&path);
                here.remove(&path);
                let over = self.rng.pick(&hidden).cloned();
                let out = self.by_hand_within() && !self.in_table(&path);
                let over = over.filter(|_| !out);
                if let Some(over) = over.filter(|o| *o != path && ext(o) == ext(&path))
                    && self.rng.one_in(2)
                {
                    self.rename(here, &over, &path);
                }
            }
            8 => {
                // One hidden by its folder alone is told as a copy by its
                // name, not by its bytes (choice iv).
                let (dir, name) = path.rsplit_once('/').unwrap_or(("", &path));
                let to = match self.rng.below(3) {
                    0 => joined(dir, &format!("{} cópia{}", stem(name), ext(name))),
                    1 if self.by_hand_within() || self.rng.one_in(2) => {
                        format!("{}/{name}", self.at("Nova"))
                    }
                    1 if self.world != World::Whole => format!("Guardados/{name}"),
                    1 => format!("Nova/{name}"),
                    _ if path.contains("própria") => self.elsewhere(&path),
                    _ => return,
                };
                if here.contains_key(&to) || names.contains(&to) {
                    return;
                }
                self.say(&format!("copied {path} -> {to}"));
                let text = self.text(&path);
                self.put(&to, &text);
                let copy = File {
                    was: None,
                    copied: match file.hidden {
                        false => Copied::No,
                        true if path.contains("própria") => Copied::ByBytes,
                        true => Copied::ByName,
                    },
                    ..file
                };
                here.insert(to, copy);
            }
            9 if self.rng.one_in(2) => self.out_of_the_bin(here, names),
            9 if self.world != World::Whole && !self.by_hand_within() => {
                self.copy_folder(here, names);
            }
            // A secret written in a folder that hides it: a new note, or an
            // open one moved there for it.
            10 | 11 => {
                // Out of every table, where nobody else reads, no folder hides
                // what is written in it.
                let within = |d: &&String| {
                    here.keys().any(|p| p.starts_with(&format!("{d}/")))
                        && (self.world != World::Alone || self.in_table(d))
                };
                let dirs: Vec<String> = self.secret.iter().filter(within).cloned().collect();
                let Some(dir) = self.rng.pick(&dirs).cloned() else {
                    return;
                };
                let to = format!("{dir}/{}", self.a_name(here, ".md"));
                if here.contains_key(&to) || names.contains(&to) {
                    return;
                }
                let moved = may_edit && !file.hidden && ext(&path) == ".md";
                let text = if moved && self.rng.one_in(2) {
                    self.rename(here, &path, &to);
                    // As open there as it was: a move changes nobody's sight.
                    if self.found {
                        return;
                    }
                    let more = self.rng.line();
                    format!("{}\nele é o {WORD} {more}\n", self.text(&to))
                } else {
                    body(&mut self.rng, &to, true)
                };
                self.make(here, &to, Some(text));
            }
            // Kept as another kind of file.
            12 => {
                let other = match ext(&path) {
                    ".md" => ".txt",
                    ".txt" => ".md",
                    ".png" => ".webp",
                    _ => ".png",
                };
                let to = self.elsewhere(&format!("{}{other}", stem(&path)));
                if here.contains_key(&to) || names.contains(&to) {
                    return;
                }
                self.rename(here, &path, &to);
                if may_edit {
                    self.edit(here, &to);
                }
            }
            _ => self.folder(here),
        }
    }

    /// What was put out of the folder in an absence before is put back: at its
    /// name, written in there maybe, or as it was anywhere.
    fn comes_back(&mut self, here: &mut BTreeMap<String, File>) {
        if self.short {
            let kept = self.binned();
            let there = |out: &Out| kept.iter().any(|b| b == out.text.as_bytes());
            self.out.retain(there);
        }
        if self.out.is_empty() || self.rng.one_in(2) {
            return;
        }
        let at = self.rng.below(self.out.len());
        let elsewhere = self.out[at].told && self.rng.one_in(2);
        let path = self.out[at].path.clone();
        let to = if elsewhere {
            self.elsewhere(&path)
        } else {
            path.clone()
        };
        // Known here alone, when it never crossed.
        if here.contains_key(&to) || self.out[at].second != self.second {
            return;
        }
        let out = self.out.remove(at);
        self.back = true;
        let written = !elsewhere && self.rng.one_in(2) && !matches!(ext(&to), ".png" | ".webp");
        let text = if written {
            edited(&mut self.rng, &out.text)
        } else {
            out.text
        };
        let why = if written { ", written in" } else { "" };
        self.say(&format!("back in the folder: {path} as {to}{why}"));
        self.put(&to, &text);
        if !written {
            let file = File {
                was: None,
                hidden: text.contains(WORD),
                unsaid: false,
                edited: false,
                copied: Copied::ByBytes,
            };
            here.insert(to, file);
        }
    }

    /// The table a window closed is open again.
    fn opened(&mut self) {
        let Some(before) = self.closed.take() else {
            return;
        };
        let now: Vec<String> = self.closed_ones();
        let now: Vec<&String> = now.iter().filter(|r| !before.contains(*r)).collect();
        match now[..] {
            [] => {}
            [root] => {
                self.say("window: the table is open again");
                let args = json!({ "root": root, "open": true });
                self.owner.call("campaign_settings", args).unwrap();
            }
            _ => self.lost = true,
        }
    }

    /// The tables closed to their players.
    fn closed_ones(&self) -> Vec<String> {
        let all = self.owner.call("campaign_status", json!({})).unwrap();
        let all = all["tables"].as_array().unwrap().iter();
        let all = all.filter(|t| t["open"] == false);
        all.map(|t| t["root"].as_str().unwrap().to_owned())
            .collect()
    }

    /// By hand, a file taken back out of the bin, under another name.
    fn out_of_the_bin(&mut self, here: &mut BTreeMap<String, File>, names: &BTreeSet<String>) {
        let Hands::Disk(disk) = &self.hands else {
            return;
        };
        let Some(kept) = self.rng.pick(&disk.binned()).cloned() else {
            return;
        };
        let name = kept.rsplit('/').next().unwrap();
        let to = self.elsewhere(&format!("{}/{name}", self.at("Notas")));
        if here.contains_key(&to) || names.contains(&to) {
            return;
        }
        self.say(&format!("{kept} -> {to}"));
        let Hands::Disk(disk) = &mut self.hands else {
            return;
        };
        disk.take_out(&kept, &to);
        let file = File {
            was: None,
            hidden: self.text(&to).contains(WORD),
            unsaid: false,
            edited: false,
            copied: Copied::ByBytes,
        };
        here.insert(to, file);
    }

    /// A folder renamed, or one above it, all of it.
    fn folder(&mut self, here: &mut BTreeMap<String, File>) {
        let Some(dir) = self.a_folder(here.keys()) else {
            return;
        };
        let mut to = format!("P{}", self.name(""));
        let table = self.root.trim_end_matches('/').to_owned();
        let whole = rebased(&table, &dir, "") != table;
        if self.world != World::Whole && !whole {
            if self.by_hand_within() && self.in_table(&dir) || self.rng.one_in(3) {
                to = self.at(&to);
            } else if self.rng.one_in(3) {
                to = format!("Planos/{to}");
            }
            if to.starts_with(&format!("{dir}/")) {
                return;
            }
        }
        self.say(&format!("folder {dir} -> {to}"));
        // By hand, a table's folder is known by what it holds still.
        if whole && self.by_hand_within() {
            self.pass();
        }
        match &mut self.hands {
            Hands::Away(gm, _) => renamed(gm, &dir, &to),
            Hands::Disk(disk) => disk.rename(&dir, &to),
        }
        if whole {
            self.root = format!("{}/", rebased(&table, &dir, &to));
            if self.by_hand_within() {
                self.pass();
            }
        }
        let all = std::mem::take(here);
        here.extend((all.into_iter()).map(|(p, f)| (rebased(&p, &dir, &to), f)));
        let more = self.also_hidden(&dir, &to);
        self.away.extend(more);
    }

    /// The folder `dir` of the table, wherever that is now.
    fn at(&self, dir: &str) -> String {
        format!("{}{dir}", self.root)
    }

    fn in_table(&self, path: &str) -> bool {
        let closed = self.closed_ones();
        let within = |root: &String| path.starts_with(&format!("{root}/"));
        path.starts_with(&self.root) || closed.iter().any(within)
    }

    /// By hand nobody asks the server: what is put out of its table is out in
    /// the open ("What stays").
    fn by_hand_within(&self) -> bool {
        self.world == World::Within && matches!(self.hands, Hands::Disk(_))
    }

    fn stays(&self, path: &str) -> bool {
        self.by_hand_within() && self.in_table(path)
    }

    /// A folder copied beside itself, whole.
    fn copy_folder(&mut self, here: &mut BTreeMap<String, File>, names: &BTreeSet<String>) {
        let Some(dir) = self.a_folder(here.keys()) else {
            return;
        };
        let within = format!("{dir}/");
        let to = format!("{dir} cópia");
        let all: Vec<String> = here.keys().cloned().collect();
        if all.iter().any(|p| p.starts_with(&to)) || names.iter().any(|p| p.starts_with(&to)) {
            return;
        }
        self.say(&format!("copied folder {dir} -> {to}"));
        for path in all.iter().filter(|p| p.starts_with(&within)) {
            let file = here[path].clone();
            // What it had not said yet is a new file's, in a new folder.
            if file.unsaid || file.edited || file.was.as_ref() != Some(path) {
                continue;
            }
            let new = rebased(path, &dir, &to);
            let text = self.text(path);
            self.put(&new, &text);
            let copied = if file.hidden {
                Copied::ByName
            } else {
                Copied::No
            };
            let copy = File {
                was: None,
                copied,
                ..file
            };
            here.insert(new, copy);
        }
    }

    /// One of the folders `files` are in, or of those above them.
    fn a_folder<'a>(&mut self, files: impl Iterator<Item = &'a String>) -> Option<String> {
        let mut dirs: BTreeSet<&str> = BTreeSet::new();
        for path in files {
            let ends = path.match_indices('/').map(|(at, _)| at);
            dirs.extend(ends.map(|at| &path[..at]));
        }
        let dirs: Vec<&str> = dirs.into_iter().collect();
        self.rng.pick(&dirs).map(|d| (*d).to_owned())
    }

    /// The hidden folders of `dir`, itself one, are at `to` too: the names
    /// they have there.
    fn also_hidden(&mut self, dir: &str, to: &str) -> Vec<String> {
        let within = format!("{dir}/");
        let moved = |d: &&String| *d == dir || d.starts_with(&within);
        let more = self.secret.iter().filter(moved);
        let more: Vec<String> = more.map(|d| rebased(d, dir, to)).collect();
        self.secret.extend(more.iter().cloned());
        more
    }

    /// A name for a new file: its own, or one a file in another folder has.
    fn a_name(&mut self, here: &BTreeMap<String, File>, ext: &str) -> String {
        let all: Vec<String> = here.keys().cloned().collect();
        let other = self.rng.pick(&all).filter(|_| self.fresh.is_multiple_of(3));
        let other = other.filter(|p| p.ends_with(ext) && !p.contains("própria"));
        match other {
            Some(path) => path.rsplit('/').next().unwrap_or(path).to_owned(),
            None => self.name(ext),
        }
    }
    fn elsewhere(&mut self, path: &str) -> String {
        let dir = path.rsplit_once('/').map_or("", |(d, _)| d);
        let mut dirs = vec![dir.to_owned()];
        dirs.extend(["Notas", "Da Bia", "Nova", "Nova/Sala"].map(|d| self.at(d)));
        if self.world != World::Whole && !(self.stays(path) || self.text(path).contains(WORD)) {
            dirs.extend(["Planos", "Fora/Sala", "Mesa/Notas"].map(str::to_owned));
        } else if self.world != World::Whole && !self.by_hand_within() {
            dirs.extend(["Planos", "Fora", "Fora/Sala"].map(str::to_owned));
        }
        let dir = self.rng.pick(&dirs).unwrap().clone();
        // Often the name of another file, in another folder.
        let all = self.files();
        let named = |p: &&String| ext(p) == ext(path) && !p.contains("própria");
        let all: Vec<String> = all.iter().filter(named).cloned().collect();
        if self.rng.one_in(3)
            && let Some(other) = self.rng.pick(&all)
        {
            let to = joined(&dir, other.rsplit('/').next().unwrap_or(other));
            if !all.contains(&to) && !self.taken.contains(&to) {
                return to;
            }
        }
        joined(&dir, &self.name(ext(path)))
    }

    fn rename(&mut self, here: &mut BTreeMap<String, File>, from: &str, to: &str) {
        self.go(from, to);
        let file = here.remove(from).unwrap();
        here.insert(to.to_owned(), file);
    }

    fn edit(&mut self, here: &mut BTreeMap<String, File>, path: &str) {
        let file = here.get_mut(path).unwrap();
        if file.edited {
            return;
        }
        file.edited = true;
        let text = self.text(path);
        let new = edited(&mut self.rng, &text);
        self.say(&format!("edited {path}: {}", numbers(&new, &text)));
        let over = numbers(&text, &new);
        self.over.extend(over.split(' ').map(str::to_owned));
        self.put(path, &new);
    }

    fn make(&mut self, here: &mut BTreeMap<String, File>, path: &str, text: Option<String>) {
        self.say(&format!(
            "made {path}{}",
            match &text {
                Some(text) if text.contains(WORD) => ", a secret",
                Some(_) => ", the players' version",
                None => "",
            }
        ));
        let text = text.unwrap_or_else(|| body(&mut self.rng, path, false));
        self.say(&format!("  of {}", numbers(&text, "")));
        self.put(path, &text);
        let file = File {
            was: None,
            hidden: text.contains(WORD),
            unsaid: text.contains(WORD),
            edited: true,
            copied: Copied::No,
        };
        here.insert(path.to_owned(), file);
    }

    /// What a window at the table does while the computer is away, to a file
    /// both had.
    fn window(&mut self, names: &BTreeSet<String>) {
        let all: Vec<&String> = names.iter().filter(|p| p.ends_with(".md")).collect();
        let Some(path) = self.rng.pick(&all).map(|p| (*p).clone()) else {
            return;
        };
        match self.rng.below(10) {
            // An open note hidden, and a secret written in it.
            7 => {
                if self.world != World::Whole && !self.in_table(&path) {
                    return;
                }
                self.say(&format!("window: hid {path}, and wrote a secret in it"));
                give(&self.owner, &path, "none", &[]);
                let args = json!({ "path": path });
                let read = self.owner.call("read_note", args).unwrap();
                let was = read["text"].as_str().unwrap();
                let text = format!("{was}\nele é o {WORD} {}\n", self.rng.line());
                let args = json!({ "path": path, "text": text, "revision": read["revision"] });
                self.owner.call("write_note", args).unwrap();
                self.seen(&path, Some((&path, text.as_bytes())));
            }
            // The table closed to its players for this absence.
            8 => {
                let Some(root) = self.table_there() else {
                    return;
                };
                self.say("window: the table is closed");
                self.closed = Some(self.closed_ones());
                let args = json!({ "root": root, "open": false });
                self.owner.call("campaign_settings", args).unwrap();
            }
            9 => {
                // What was put out of the folder may be known by the bin alone.
                if self.out.is_empty() && !self.back {
                    self.say("window: the bin is emptied");
                    let [_, before] = self.lines();
                    self.owner.call("trash_empty", json!({})).unwrap();
                    // Deleted twice on purpose: a computer away for longer
                    // has it still.
                    let [_, now] = self.lines();
                    self.over.extend(before.difference(&now).cloned());
                }
            }
            // A folder, or one above it.
            4 | 5 => {
                let Some(dir) = self.a_folder(names.iter()) else {
                    return;
                };
                let to = format!("Q{}", self.name(""));
                self.say(&format!("window: folder {dir} -> {to}"));
                if !self.moved_there(&dir, &to) {
                    return;
                }
                self.also_hidden(&dir, &to);
                if let Hands::Disk(disk) = &mut self.hands {
                    disk.seen_all(&dir, Some(&to));
                }
            }
            6 => {
                let Some(dir) = self.a_folder(names.iter()) else {
                    return;
                };
                // The table itself, now and then.
                let table = self.root.trim_end_matches('/');
                if rebased(table, &dir, "") != table && !self.rng.one_in(3) {
                    return;
                }
                self.say(&format!("window: deleted folder {dir}"));
                let args = json!({ "path": dir });
                self.owner.call("delete_entry", args).unwrap();
                if let Hands::Disk(disk) = &mut self.hands {
                    disk.seen_all(&dir, None);
                }
            }
            0 | 1 => {
                let read = self
                    .owner
                    .call("read_note", json!({ "path": path }))
                    .unwrap();
                let was = read["text"].as_str().unwrap();
                let text = edited(&mut self.rng, was);
                self.say(&format!("window: edited {path}: {}", numbers(&text, was)));
                let over = numbers(was, &text);
                self.over.extend(over.split(' ').map(str::to_owned));
                let args = json!({ "path": path, "text": text, "revision": read["revision"] });
                self.owner.call("write_note", args).unwrap();
                self.seen(&path, Some((&path, text.as_bytes())));
            }
            2 => {
                let to = self.elsewhere(&path);
                self.say(&format!("window: {path} -> {to}"));
                if !self.moved_there(&path, to.trim_end_matches(".md")) {
                    return;
                }
                let text = self.text(&path);
                self.seen(&path, Some((&to, text.as_bytes())));
            }
            _ => {
                self.say(&format!("window: deleted {path}"));
                let args = json!({ "path": path });
                self.owner.call("delete_entry", args).unwrap();
                self.seen(&path, None);
            }
        }
    }

    /// Renamed in a window; whether it was: what is hidden does not leave its
    /// table.
    fn moved_there(&mut self, from: &str, to: &str) -> bool {
        let args = json!({ "from": from, "to": to });
        let Err(why) = self.owner.call("rename_entry", args) else {
            return true;
        };
        let why = why.to_string();
        let kept = self.world == World::Within && why.contains(verso_contract::KEPT_AT_TABLE);
        assert!(kept, "{why}\n{}", self.did);
        self.say("  refused");
        false
    }

    /// Later, at the table: a secret written in a folder that hides it.
    fn later(&mut self) {
        let mut dirs: Vec<String> = self.secret.iter().cloned().collect();
        // One the server has: a name given here to a folder a window renamed
        // meanwhile may be none.
        let there = self.server_has();
        let hidden = self.owner.call("campaign_status", json!({})).unwrap();
        let hidden = hidden["notes"].as_array().unwrap();
        dirs.retain(|d| {
            hidden.iter().any(|n| n["path"] == json!(d))
                || there.keys().any(|p| p.starts_with(&format!("{d}/")))
        });
        if self.world != World::Whole {
            // At a table, as the window sees it.
            let table = self.table_there();
            dirs.retain(|d| {
                let within = |t: &String| d.starts_with(&format!("{t}/"));
                table.as_ref().is_some_and(within)
            });
        }
        if self.rng.one_in(3)
            && let Some(dir) = self.rng.pick(&dirs).cloned()
        {
            let name = format!("{dir}/{}", self.name(""));
            self.say(&format!("window: made {name}, a secret"));
            let text = body(&mut self.rng, &name, true);
            let args = json!({ "name": name, "text": text });
            self.owner.call("create_note", args).unwrap();
            let path = format!("{name}.md");
            self.seen(&path, Some((&path, text.as_bytes())));
        }
    }

    /// What a window did on the one disk.
    fn seen(&mut self, path: &str, now: Option<(&str, &[u8])>) {
        if let Hands::Disk(disk) = &mut self.hands {
            disk.seen(path, now);
        }
    }
}

#[test]
fn no_order_of_actions_shows_a_player_what_is_hidden() {
    play(false, World::Whole);
}

#[test]
fn nor_does_any_done_by_hand_on_the_servers_disk() {
    play(true, World::Whole);
}

#[test]
fn none_takes_out_of_its_table_what_it_hides() {
    play(false, World::Within);
}

#[test]
fn what_goes_where_nobody_reads_comes_back_hidden() {
    play(false, World::Alone);
}

#[test]
fn nor_does_any_by_hand_in_a_table_of_its_own_folder() {
    play(true, World::Within);
}

fn play(by_hand: bool, world: World) {
    for seed in seeds() {
        let mut t = Table::new(seed, by_hand, world);
        for _ in 0..8 {
            // By hand, what is put where a table was is out in the open.
            if t.lost || t.by_hand_within() && t.table_there().is_none() {
                break;
            }
            let _ = writeln!(t.did, " absence");
            t.absence();
        }
        if std::env::var("VERSO_TRACE").is_ok() {
            eprintln!("{}", t.did);
        }
        drop(t.r);
    }
}
