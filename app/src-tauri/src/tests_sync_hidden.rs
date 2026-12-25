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
use super::tests_sync_hidden_disk::Disk;

const WORD: &str = "vampiro";

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn below(&mut self, n: usize) -> usize {
        usize::try_from(self.next() % (n.max(1) as u64)).unwrap_or(0)
    }
    fn one_in(&mut self, n: usize) -> bool {
        self.below(n) == 0
    }
    fn pick<'a, T>(&mut self, of: &'a [T]) -> Option<&'a T> {
        of.get(self.below(of.len()))
    }
    /// A sentence nobody else wrote.
    fn line(&mut self) -> String {
        const OF: [&str; 24] = [
            "torre", "fonte", "ponte", "mercado", "chave", "espada", "lanterna", "rio", "vento",
            "sino", "muro", "poeira", "barco", "corvo", "livro", "anel", "neve", "forja", "trigo",
            "mapa", "poço", "vela", "corda", "sombra",
        ];
        let mut out = String::new();
        for _ in 0..6 {
            let _ = write!(out, "{} ", OF[self.below(OF.len())]);
        }
        let _ = write!(out, "{}", self.next() % 100_000);
        out
    }
}

/// A file on the game master's computer, as the actions of one absence
/// leave it.
#[derive(Clone, Debug)]
struct File {
    /// Its name when both sides last agreed; none, made since.
    was: Option<String>,
    hidden: bool,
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
    fresh: u32,
    did: String,
}

/// Lines every note of the table shares: they are made from one template.
const SHEET: &str = "## Aparência\n\n## Atributos\n\nforça dez, destreza doze, vida oito\n\n";

impl Table {
    fn new(seed: u64, by_hand: bool) -> Self {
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
        ] {
            let n = all.len();
            let own = if own { " própria" } else { "" };
            let text = body(&mut rng, &format!("N{n}"), hidden);
            all.push((format!("{dir}/N{n}{own}.md"), text));
        }
        // Pictures: nothing in their bytes says what they are.
        all.push(("Notas/M9 própria.png".to_owned(), "9".to_owned()));
        all.push(("Notas/M10.png".to_owned(), "10".to_owned()));
        let refs: Vec<(&str, &str)> = all.iter().map(|(p, t)| (p.as_str(), t.as_str())).collect();
        let r = serve(&refs);
        let owner = browser(&r, &r.owner);
        owner.call("reindex", json!({})).unwrap();
        owner.call("campaign_make", json!({ "root": "" })).unwrap();
        let open = json!({ "root": "", "open": true });
        owner.call("campaign_settings", open).unwrap();
        give(&owner, "", "see", &[]);
        let who = json!({ "paths": ["Da Bia"] });
        let who = owner.call("access_get", who).unwrap();
        let bia = who[0]["players"][0]["id"].as_str().unwrap().to_owned();
        give(&owner, "Segredos", "none", &[]);
        give(&owner, "Do Caio", "see", &[(&bia, "none")]);
        give(&owner, "Da Bia", "none", &[(&bia, "see")]);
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
        let bia = browser(&r, &r.reader);
        let secret = ["Segredos", "Segredos/Cripta", "Do Caio"].map(str::to_owned);
        let mut t = Self {
            r,
            owner,
            bia,
            hands,
            rng,
            secret: secret.into_iter().collect(),
            fresh: 0,
            did: format!("seed {seed}\n"),
        };
        t.pass();
        t.put("Notas/M9 própria.png", &format!("PNG {WORD} 9"));
        t.put("Notas/M10.png", "PNG praça 10");
        t.pass();
        t.check();
        t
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
        let start: &[u8] = if ext(path) == ".png" { b"\xff" } else { b"" };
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
        match &mut self.hands {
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
            Hands::Disk(_) => {
                self.owner.call("reindex", json!({})).unwrap();
                let server = self.r.server.upgrade().unwrap();
                let of = |(k, f): (&String, &String)| (*f == self.r.folder).then(|| k.clone());
                let key = verso_service::lock(&server.keys).iter().find_map(of);
                let (folder, key) = (&self.r.folder, key.unwrap());
                verso_server::sync::reconcile(&server, folder, &key, None, &[]).unwrap();
            }
        }
    }

    /// No file with the word is told to the player, by its name or its
    /// text.
    fn check(&self) {
        let state = self.bia.call("sync_state", json!({})).unwrap();
        for file in state["files"].as_array().unwrap() {
            let path = file["path"].as_str().unwrap();
            let text = self.owner.call("read_text", json!({ "path": path }));
            let text = text.map(|t| t["text"].as_str().unwrap_or_default().to_owned());
            let text = text.unwrap_or_else(|_| self.text(path));
            assert!(!text.contains(WORD), "{path} is told\n{}\n{text}", self.did);
        }
        for path in self.files() {
            if self.text(&path).contains(WORD) {
                let read = self.bia.call("read_text", json!({ "path": path }));
                let read = read.map_or(String::new(), |r| r.to_string());
                assert!(!read.contains(WORD), "{path} is read\n{}", self.did);
            }
        }
    }

    /// A few actions with no server, and a window's meanwhile; then a pass.
    fn absence(&mut self) {
        let by_hand = matches!(self.hands, Hands::Disk(_));
        let window = self.rng.one_in(3);
        if window && by_hand {
            // On the one disk: first, or its file may be gone.
            let names = self.files().into_iter().collect();
            self.window(&names);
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
                    edited,
                    copied,
                };
                (p, file)
            })
            .collect();
        let names: BTreeSet<String> = here.keys().cloned().collect();
        let count = 1 + self.rng.below(5);
        for _ in 0..count {
            if !self.action(&mut here, &names) {
                break;
            }
        }
        if window && !by_hand {
            self.window(&names);
        }
        self.pass();
        self.check();
        self.pass();
        self.check();
        self.later();
        self.check();
    }

    /// One action here; false, the absence ends with it.
    fn action(&mut self, here: &mut BTreeMap<String, File>, names: &BTreeSet<String>) -> bool {
        let all: Vec<String> = here.keys().cloned().collect();
        let Some(path) = self.rng.pick(&all).cloned() else {
            return false;
        };
        let file = here[&path].clone();
        if file.copied == Copied::ByName {
            return true;
        }
        let copied = file.copied != Copied::No;
        // A file at a name another had when both sides last agreed: written
        // in, it is an edit of that one to every side ("What stays").
        let may_edit = !copied && (file.was.as_ref() == Some(&path) || !names.contains(&path));
        match self.rng.below(10) {
            0 | 1 => {
                let to = self.elsewhere(&path);
                self.rename(here, &path, &to);
                if may_edit && self.rng.one_in(2) {
                    self.edit(here, &to);
                }
            }
            2 if may_edit => self.edit(here, &path),
            3 => {
                let dir = self.rng.pick(&["Notas", "Da Bia", "Nova"]).unwrap();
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
                if other == path || edited || copied || ext(&other) != ext(&path) {
                    return true;
                }
                let middle = format!("Notas/{}", self.name(ext(&path)));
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
                    0 => format!("{dir}/{} cópia{}", stem(name), ext(name)),
                    1 => format!("Nova/{name}"),
                    _ if path.contains("própria") => self.elsewhere(&path),
                    _ => return true,
                };
                if here.contains_key(&to) || names.contains(&to) {
                    return true;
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
            _ => return self.folder(here),
        }
        true
    }

    /// By hand, a file taken back out of the bin, under another name.
    fn out_of_the_bin(&mut self, here: &mut BTreeMap<String, File>, names: &BTreeSet<String>) {
        let Hands::Disk(disk) = &self.hands else {
            return;
        };
        let Some(kept) = self.rng.pick(&disk.binned()).cloned() else {
            return;
        };
        let to = self.elsewhere(&format!("Notas/{}", kept.rsplit('/').next().unwrap()));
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
            edited: false,
            copied: Copied::ByBytes,
        };
        here.insert(to, file);
    }

    /// A folder renamed, all of it; the absence ends with it, so that a file
    /// of it still has its name (`campaign_folders`).
    fn folder(&mut self, here: &BTreeMap<String, File>) -> bool {
        let still = here.iter().filter(|(p, f)| f.was.as_ref() == Some(p));
        let dirs: BTreeSet<&str> = still
            .filter_map(|(p, _)| Some(p.rsplit_once('/')?.0))
            .collect();
        let dirs: Vec<&str> = dirs.into_iter().collect();
        let Some(dir) = self.rng.pick(&dirs).map(|d| (*d).to_owned()) else {
            return true;
        };
        let to = format!("P{}", self.name(""));
        self.say(&format!("folder {dir} -> {to}"));
        match &mut self.hands {
            Hands::Away(gm, _) => renamed(gm, &dir, &to),
            Hands::Disk(disk) => disk.rename(&dir, &to),
        }
        let within = format!("{dir}/");
        let moved = |d: &String| (*d == dir).then(|| to.clone());
        let deeper = |d: &String| Some(format!("{to}/{}", d.strip_prefix(&within)?));
        let more: Vec<String> = (self.secret.iter())
            .filter_map(|d| moved(d).or_else(|| deeper(d)))
            .collect();
        self.secret.extend(more);
        false
    }

    fn elsewhere(&mut self, path: &str) -> String {
        let dir = path.rsplit_once('/').map_or("", |(d, _)| d);
        let dirs = [dir, "Notas", "Da Bia", "Nova", "Nova/Sala"];
        let dir = (*self.rng.pick(&dirs).unwrap()).to_owned();
        format!("{dir}/{}", self.name(ext(path)))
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
        self.say(&format!("edited {path}"));
        self.put(path, &new);
    }

    fn make(&mut self, here: &mut BTreeMap<String, File>, path: &str, text: Option<String>) {
        self.say(&format!(
            "made {path}{}",
            if text.is_some() {
                ", the players' version"
            } else {
                ""
            }
        ));
        let text = text.unwrap_or_else(|| body(&mut self.rng, path, false));
        self.put(path, &text);
        let file = File {
            was: None,
            hidden: false,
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
        match self.rng.below(4) {
            0 | 1 => {
                self.say(&format!("window: edited {path}"));
                let read = self
                    .owner
                    .call("read_note", json!({ "path": path }))
                    .unwrap();
                let text = edited(&mut self.rng, read["text"].as_str().unwrap());
                let args = json!({ "path": path, "text": text, "revision": read["revision"] });
                self.owner.call("write_note", args).unwrap();
                self.seen(&path, Some((&path, text.as_bytes())));
            }
            2 => {
                let to = self.elsewhere(&path);
                self.say(&format!("window: {path} -> {to}"));
                let name = to.trim_end_matches(".md");
                let args = json!({ "from": path, "to": name });
                self.owner.call("rename_entry", args).unwrap();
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

    /// Later, at the table: a secret written in a folder that hides it.
    fn later(&mut self) {
        let dirs: Vec<String> = self.secret.iter().cloned().collect();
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

fn ext(path: &str) -> &str {
    path.rfind('.').map_or("", |at| &path[at..])
}

fn stem(path: &str) -> &str {
    path.rfind('.').map_or(path, |at| &path[..at])
}

fn body(rng: &mut Rng, title: &str, hidden: bool) -> String {
    let title = title.rsplit('/').next().unwrap_or(title);
    let mut out = format!("# {}\n\n{SHEET}", stem(title));
    for _ in 0..4 {
        let _ = writeln!(out, "{}\n", rng.line());
    }
    if hidden {
        let _ = writeln!(out, "ele é o {WORD} {}", rng.line());
    }
    out
}

/// Without its secret: what the players may read of it.
fn without(text: &str) -> String {
    let open = |l: &&str| !l.contains(WORD);
    text.lines()
        .filter(open)
        .map(|l| format!("{l}\n"))
        .collect()
}

/// One of its lines written again, or one more: always most of it stays.
/// A secret is written again as a secret.
fn edited(rng: &mut Rng, text: &str) -> String {
    let mut lines: Vec<String> = text.lines().map(str::to_owned).collect();
    let own = |l: &String| l.split(' ').count() > 6 && !l.contains(',');
    let of: Vec<usize> = (0..lines.len()).filter(|n| own(&lines[*n])).collect();
    let new = rng.line();
    match rng.pick(&of).copied().filter(|_| rng.one_in(2)) {
        Some(n) if lines[n].contains(WORD) => lines[n] = format!("foi {WORD} {new}"),
        Some(n) => lines[n] = new,
        None => lines.push(format!("\n{new}")),
    }
    lines.join("\n") + "\n"
}

fn seeds() -> std::ops::Range<u64> {
    let asked = std::env::var("VERSO_SEEDS").ok();
    let range = asked.as_deref().and_then(|s| s.split_once(".."));
    let range = range.and_then(|(a, b)| Some(a.parse().ok()?..b.parse().ok()?));
    range.unwrap_or(1..7)
}

#[test]
fn no_order_of_actions_shows_a_player_what_is_hidden() {
    play(false);
}

#[test]
fn nor_does_any_done_by_hand_on_the_servers_disk() {
    play(true);
}

fn play(by_hand: bool) {
    for seed in seeds() {
        let mut t = Table::new(seed, by_hand);
        for _ in 0..8 {
            let _ = writeln!(t.did, " absence");
            t.absence();
        }
        if std::env::var("VERSO_TRACE").is_ok() {
            eprintln!("{}", t.did);
        }
        drop(t.r);
    }
}
