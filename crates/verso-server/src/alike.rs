// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Whether a new file is one that another took the name of (ADR 0113 K.2).
//!
//! A hidden note renamed and edited, while another file took its old name
//! before the device's pass, left no deletion to name: to the plan its old
//! name was edited in place, as notes are all day long. A new note of the
//! same pass as an edited one is seldom that note, so it is taken for it
//! only where the words say it may be: it reads like what the old name had.
//!
//! In doubt it is the same. A new note of the template of a hidden one that
//! was written in on the same pass is hidden with it: what the old name has
//! now does not tell the two apart, since it may be the players' version of
//! that note, all its words but the secret (the fifth review, 2026-12-25).
//!
//! Told by the pieces the two share: three words in a row (one, of a text
//! shorter than that), and of a board each element's id and text. Where a
//! file cannot be read, it is taken for the same: hidden is the lesser harm.

use std::collections::{HashMap, HashSet};
use std::hash::{DefaultHasher, Hasher as _};

use serde_json::Value;

/// Past this a file is not read to be compared.
pub(crate) const MOST: u64 = 2 * 1024 * 1024;

/// The new file reads like the old one when they share at least one in this
/// many of the pieces of the shorter.
const ONE_IN: usize = 5;

/// What a file says, in pieces to compare.
#[derive(Default)]
pub(crate) struct Pieces {
    /// Its words, in their order; of a board, its elements.
    words: Vec<u64>,
    /// Their runs of three; of a board, its elements again.
    three: HashSet<u64>,
    /// Fewer than three words: told by them one by one.
    short: bool,
}

impl Pieces {
    /// None: it holds no text.
    pub fn of(bytes: &[u8]) -> Option<Self> {
        let text = std::str::from_utf8(bytes).ok()?;
        if let Some(all) = elements(text) {
            return Some(Self {
                words: all.iter().copied().collect(),
                three: all,
                short: false,
            });
        }
        let words = words(text);
        Some(Self {
            three: words.windows(3).map(piece).collect(),
            short: words.len() < 3,
            words,
        })
    }

    /// Its words, each once.
    fn one(&self) -> HashSet<u64> {
        self.words.iter().copied().collect()
    }

    /// The pieces the two share, and how many the shorter has.
    fn shared(&self, other: &Self) -> (usize, usize) {
        let one;
        let (a, b) = if self.short || other.short {
            one = (self.one(), other.one());
            (&one.0, &one.1)
        } else {
            (&self.three, &other.three)
        };
        let (a, b) = if a.len() < b.len() { (a, b) } else { (b, a) };
        (a.iter().filter(|p| b.contains(p)).count(), a.len())
    }

    /// Whether the two read alike. A file with no words is like none.
    pub fn alike(&self, other: &Self) -> bool {
        let (shared, least) = self.shared(other);
        shared * ONE_IN >= least && least > 0
    }

    /// Whether `new` has this whole text, but for a few words, and whatever
    /// else.
    pub fn is_in(&self, new: &Self) -> bool {
        let one;
        let (was, new) = if self.short || new.short {
            one = (self.one(), new.one());
            (&one.0, &one.1)
        } else {
            (&self.three, &new.three)
        };
        let kept = was.iter().filter(|p| new.contains(p)).count();
        kept * 4 >= was.len() * 3 && kept > 0
    }
}

/// Files changed in place on one step, each of whose names another file may
/// have taken: asked of every new one of the step, which may be as many.
#[derive(Default)]
pub(crate) struct Changed {
    /// As each was, and how many words it had, each once; none, not read.
    all: Vec<Option<(Pieces, usize)>>,
    by: HashMap<u64, Vec<usize>>,
}

impl Changed {
    /// One more, as it was: none, not read.
    pub fn add(&mut self, was: Option<Pieces>) {
        let read = was.map(|was| {
            let words = was.one();
            for piece in words.union(&was.three) {
                self.by.entry(*piece).or_default().push(self.all.len());
            }
            (was, words.len())
        });
        self.all.push(read);
    }

    /// Which of them, in the order they were added, `new` reads like
    /// ([`Pieces::alike`]); every one, when it was not read.
    pub fn those(&self, new: Option<&Pieces>) -> Vec<usize> {
        let Some(new) = new else {
            return (0..self.all.len()).collect();
        };
        let count = |pieces: &HashSet<u64>| {
            let mut shared = vec![0_usize; self.all.len()];
            for n in pieces.iter().filter_map(|p| self.by.get(p)).flatten() {
                shared[*n] += 1;
            }
            shared
        };
        let words = new.one();
        let (one, three) = (count(&words), count(&new.three));
        let is = |(n, was): (usize, &Option<(Pieces, usize)>)| {
            let Some((was, had)) = was else {
                return Some(n);
            };
            let (shared, least) = if was.short || new.short {
                (one[n], words.len().min(*had))
            } else {
                (three[n], was.three.len().min(new.three.len()))
            };
            (shared * ONE_IN >= least && least > 0).then_some(n)
        };
        self.all.iter().enumerate().filter_map(is).collect()
    }
}

/// Whether the file at `path` says nothing yet: no word of a text but its
/// own name, which a new note is born with; no element of a board. Every new
/// board, and every new note of a name, has the same bytes.
pub(crate) fn blank(path: &str, bytes: &[u8]) -> bool {
    let Ok(text) = std::str::from_utf8(bytes) else {
        return false;
    };
    match elements(text) {
        Some(all) => all.is_empty(),
        None => {
            let name = path.rsplit('/').next().unwrap_or(path);
            let stem = name.rsplit_once('.').map_or(name, |(stem, _)| stem);
            let said = words(text);
            said.is_empty() || said == words(stem)
        }
    }
}

fn piece(of: impl std::hash::Hash) -> u64 {
    let mut h = DefaultHasher::new();
    of.hash(&mut h);
    h.finish()
}

/// The words of a text in their order, each as its piece.
fn words(text: &str) -> Vec<u64> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(|w| {
            let mut h = DefaultHasher::new();
            for c in w.chars().flat_map(char::to_lowercase) {
                h.write_u32(u32::from(c));
            }
            h.finish()
        })
        .collect()
}

/// The ids and the texts of a board's elements; none, it is no board.
fn elements(text: &str) -> Option<HashSet<u64>> {
    if !text.trim_start().starts_with('{') {
        return None;
    }
    let board: Value = serde_json::from_str(text).ok()?;
    let lists = ["nodes", "edges", "elements"].map(|k| board[k].as_array());
    if lists.iter().all(Option::is_none) {
        return None;
    }
    let mut out = HashSet::new();
    for one in lists.into_iter().flatten().flatten() {
        for key in ["id", "text", "label"] {
            if let Some(s) = one[key].as_str().filter(|s| !s.is_empty()) {
                out.insert(piece((key, s)));
            }
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::{Changed, Pieces, blank};

    fn of(text: &str) -> Pieces {
        Pieces::of(text.as_bytes()).unwrap()
    }

    const BARON: &str = "# Barão\n\nEle é o vampiro que manda na torre.\n";

    #[test]
    fn a_note_edited_reads_like_itself_and_not_like_another() {
        for (new, is) in [
            ("# Barão verdadeiro\n\nEle é o vampiro da cripta.\n", true),
            (
                "# Conde\n\nEle é o vampiro que manda na torre, e mais.\n",
                true,
            ),
            ("# Barão\n\nUm nobre simpático, dono da estalagem.\n", false),
            ("# Praça\n\nA fonte está seca há dez anos.\n", false),
            ("", false),
        ] {
            assert_eq!(of(BARON).alike(&of(new)), is, "{new}");
        }
        // Too short for three words in a row.
        assert!(of("# Barao\n").alike(&of("# Barao\n\nele e o vampiro\n")));
        assert!(!of("").alike(&of("ele e o vampiro\n")));
        // The whole text and more, and no more than alike.
        let more = format!("{BARON}\nE mais, e muito mais do que se sabia dele.\n");
        assert!(of(BARON).is_in(&of(&more)) && !of(&more).is_in(&of(BARON)));
        assert!(!of(BARON).is_in(&of("# Barão verdadeiro\n\nEle é o vampiro da cripta.\n")));
        assert!(of("# Barao\n").is_in(&of("# Barao\n\nele e o vampiro\n")));
        assert!(!of("").is_in(&of("ele e o vampiro\n")));
        assert!(Pieces::of(&[0xff, 0xd8]).is_none());
    }

    /// Of many at once, as one by one: those it reads like, and those not
    /// read.
    #[test]
    fn of_many_changed_those_a_new_one_reads_like() {
        let mut all = Changed::default();
        assert!(all.those(Some(&of(BARON))).is_empty());
        let others = ["outra nota, de outro assunto\n", "# Barao\n", ""];
        all.add(Some(of(BARON)));
        others.iter().for_each(|o| all.add(Some(of(o))));
        for new in [
            "# Conde\n\nEle é o vampiro que manda na torre, e mais.\n",
            "a fonte da praça está seca\n",
            "barao\n",
            "",
        ] {
            let one = [BARON].iter().chain(&others).map(|o| of(o).alike(&of(new)));
            let one: Vec<usize> = one
                .enumerate()
                .filter_map(|(n, is)| is.then_some(n))
                .collect();
            assert_eq!(all.those(Some(&of(new))), one, "{new}");
        }
        all.add(None);
        assert_eq!(all.those(Some(&of("a fonte está seca\n"))), [4]);
        assert_eq!(all.those(None), [0, 1, 2, 3, 4]);
    }

    #[test]
    fn a_board_is_told_by_its_elements() {
        let board = |ids: &[&str]| {
            let nodes: Vec<_> = ids
                .iter()
                .map(|id| serde_json::json!({ "id": id, "type": "text", "text": format!("de {id}"), "color": "1" }))
                .collect();
            serde_json::json!({ "nodes": nodes, "edges": [] }).to_string()
        };
        let crypt = board(&["a1", "b2", "c3"]);
        assert!(of(&crypt).alike(&of(&board(&["a1", "z9"]))));
        assert!(!of(&crypt).alike(&of(&board(&["y8", "z9"]))));
        let blank = |bytes: &[u8]| blank("Praça/Conde Zq.md", bytes);
        assert!(blank(board(&[]).as_bytes()));
        assert!(!blank(crypt.as_bytes()));
        assert!(blank(b"# \n\n- \n") && blank(b"# Conde Zq\n\n"));
        assert!(!blank(b"# Conde\n") && !blank(b"{\"a\": 1}"));
    }
}
