// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What is written in the orders of [`super::tests_sync_hidden`], and the
//! chance that picks it.

use std::collections::BTreeSet;
use std::fmt::Write as _;

/// Lines every note of the table shares: they are made from one template.
pub(super) const SHEET: &str =
    "## Aparência\n\n## Atributos\n\nforça dez, destreza doze, vida oito\n\n";

pub(super) const WORD: &str = "vampiro";

pub(super) struct Rng(pub(super) u64);

impl Rng {
    pub(super) fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    pub(super) fn below(&mut self, n: usize) -> usize {
        usize::try_from(self.next() % (n.max(1) as u64)).unwrap_or(0)
    }
    pub(super) fn one_in(&mut self, n: usize) -> bool {
        self.below(n) == 0
    }
    pub(super) fn pick<'a, T>(&mut self, of: &'a [T]) -> Option<&'a T> {
        of.get(self.below(of.len()))
    }
    /// A sentence nobody else wrote.
    pub(super) fn line(&mut self) -> String {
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

/// `path` with the folder `from` it is in, or is, named `to`.
pub(super) fn rebased(path: &str, from: &str, to: &str) -> String {
    match path.strip_prefix(from) {
        Some(rest) if rest.is_empty() || rest.starts_with('/') => format!("{to}{rest}"),
        _ => path.to_owned(),
    }
}

pub(super) fn joined(dir: &str, name: &str) -> String {
    let sep = if dir.is_empty() { "" } else { "/" };
    format!("{dir}{sep}{name}")
}

pub(super) fn union([mut a, b]: [BTreeSet<String>; 2]) -> BTreeSet<String> {
    a.extend(b);
    a
}

pub(super) fn ext(path: &str) -> &str {
    path.rfind('.').map_or("", |at| &path[at..])
}

pub(super) fn stem(path: &str) -> &str {
    path.rfind('.').map_or(path, |at| &path[..at])
}

pub(super) fn body(rng: &mut Rng, title: &str, hidden: bool) -> String {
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
pub(super) fn without(text: &str) -> String {
    let open = |l: &&str| !l.contains(WORD);
    text.lines()
        .filter(open)
        .map(|l| format!("{l}\n"))
        .collect()
}

/// One of its lines written again, or one more: always most of it stays.
/// A secret is written again as a secret.
pub(super) fn edited(rng: &mut Rng, text: &str) -> String {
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

/// The numbers of the lines one text has and another has not, to tell what was
/// written in an order that failed.
pub(super) fn numbers(new: &str, old: &str) -> String {
    let own = new.lines().filter(|l| !old.contains(*l));
    let own = own.filter_map(|l| l.rsplit(' ').next());
    own.collect::<Vec<_>>().join(" ")
}

pub(super) fn seeds() -> std::ops::Range<u64> {
    let asked = std::env::var("VERSO_SEEDS").ok();
    let range = asked.as_deref().and_then(|s| s.split_once(".."));
    let range = range.and_then(|(a, b)| Some(a.parse().ok()?..b.parse().ok()?));
    range.unwrap_or(1..7)
}
