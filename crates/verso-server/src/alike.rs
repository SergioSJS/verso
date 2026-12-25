// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Whether a new file reads like one that is still there (ADR 0113 K.2).
//!
//! A hidden note renamed and edited, while another file took its old name
//! before the device's pass, left no deletion to name: to the plan its old
//! name was edited in place, as notes are all day long. A new note of the
//! same pass as an edited one is seldom that note, so it is taken for it
//! only where the words say so.
//!
//! Told by the pieces the two share: three words in a row (one, of a text
//! shorter than that), and of a board each element's id and text. A copy
//! edited keeps most of them; two notes of one hand, few. Where either
//! cannot be read, it is taken for the same: hidden is the lesser harm.

use std::collections::HashSet;
use std::hash::{DefaultHasher, Hasher as _};

use serde_json::Value;

/// Past this a file is not read to be compared.
pub(crate) const MOST: u64 = 2 * 1024 * 1024;

/// The new file reads like the old one when they share at least one in this
/// many of the pieces of the shorter.
const ONE_IN: usize = 5;

/// Whether `new` reads like `old`. A file with no words is like none.
pub(crate) fn alike(old: &[u8], new: &[u8]) -> bool {
    let (Ok(old), Ok(new)) = (std::str::from_utf8(old), std::str::from_utf8(new)) else {
        return true;
    };
    let (a, b) = match (elements(old), elements(new)) {
        (Some(a), Some(b)) => (a, b),
        _ => {
            let (a, b) = (words(old), words(new));
            let run = if a.len().min(b.len()) < 3 { 1 } else { 3 };
            (runs(&a, run), runs(&b, run))
        }
    };
    let least = a.len().min(b.len());
    least > 0 && a.intersection(&b).count() * ONE_IN >= least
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

fn words(text: &str) -> Vec<String> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(str::to_lowercase)
        .collect()
}

fn runs(words: &[String], run: usize) -> HashSet<u64> {
    words.windows(run).map(piece).collect()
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
    use super::{alike, blank};

    #[test]
    fn a_note_edited_reads_like_itself_and_not_like_another() {
        let baron = "# Barão\n\nEle é o vampiro que manda na torre.\n";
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
            assert_eq!(alike(baron.as_bytes(), new.as_bytes()), is, "{new}");
        }
        // Too short for three words in a row.
        assert!(alike(b"# Barao\n", b"# Barao\n\nele e o vampiro\n"));
        assert!(!alike(b"", b"ele e o vampiro\n"));
        // No text: not told, so taken for the same.
        assert!(alike(&[0xff, 0xd8], b"x"));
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
        assert!(alike(crypt.as_bytes(), board(&["a1", "z9"]).as_bytes()));
        assert!(!alike(crypt.as_bytes(), board(&["y8", "z9"]).as_bytes()));
        let blank = |bytes: &[u8]| blank("Praça/Conde Zq.md", bytes);
        assert!(blank(board(&[]).as_bytes()));
        assert!(!blank(crypt.as_bytes()));
        assert!(blank(b"# \n\n- \n") && blank(b"# Conde Zq\n\n"));
        assert!(!blank(b"# Conde\n") && !blank(b"{\"a\": 1}"));
    }
}
