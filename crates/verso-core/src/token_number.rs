// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A token's number among the tokens of its name on a board ("Goblin 1",
//! "Goblin 3"; ADR 0121 Q12 and item 8, as the maintainer decided on
//! 2026-12-06): **everyone at the table reads the same number** — the game
//! master's board, the board a player is served, the initiative list. It
//! is the number stored on the token (`verso.token.number`, written by the
//! game master's window with a write of his that touches the token,
//! `board/tokenNumbers.ts`), and for a token with none stored (an older
//! board, nothing written since) the number his window derives
//! (`board/token.ts` `numbersOf`, a window opened afresh), counted over
//! **every** token of the board, a hidden one too: so a player's "Goblin 3"
//! is his "Goblin 3", and a gap in her numbers (a hidden or a dead goblin)
//! is accepted. The hidden token itself is never served (`board_sight`).
//!
//! Numbers are given only where two or more tokens share a name (the name
//! the game master's window counts by: the note's file name, else the
//! token's own name), as his window labels them. A player is served the
//! number of a token whose note she sees, and of a face only when the face
//! says the name the number counts (`face_number`): a face named other
//! than its hidden note ("Vulto" for "Barão") is served none, so no number
//! is ever attached to a name she is not served. The shared vectors
//! (`token_number_vectors.json`) hold the window's rule and this one to
//! one answer (`app/ui/test/token.test.mjs`).

use std::collections::{BTreeSet, HashMap};

use serde_json::{Map, Value};

use crate::canvas::Json;

/// The most a token's stored number reads (the board's `NUMBER_MOST`).
pub const NUMBER_MOST: u32 = 9999;

/// The key of a node's `verso.token` that holds its number.
pub const KEY: &str = "number";

/// The number stored on a token node: a whole number from 1 to
/// [`NUMBER_MOST`], else none (`board/token.ts` `storedNumber`).
#[must_use]
pub fn stored(node: &Value) -> Option<u32> {
    whole(node.get("verso")?.get("token")?.get(KEY)?.as_f64()?)
}

fn whole(v: f64) -> Option<u32> {
    (v.fract() == 0.0 && v >= 1.0 && v <= f64::from(NUMBER_MOST)).then_some(v as u32)
}

/// A note's own name, from its path: the last part, `.md` left off
/// (`board/token.ts` `noteName`).
fn note_name(path: &str) -> &str {
    let last = path.rsplit('/').next().unwrap_or(path);
    match last.len().checked_sub(3) {
        Some(at) if last.is_char_boundary(at) && last[at..].eq_ignore_ascii_case(".md") => {
            &last[..at]
        }
        _ => last,
    }
}

/// A name as tokens are counted by it: trimmed, case aside
/// (`board/token.ts` `nameKey`); `None` when empty.
#[must_use]
pub fn fold(name: &str) -> Option<String> {
    let k = name.trim().to_lowercase();
    (!k.is_empty()).then_some(k)
}

/// The name a token node is counted by, as the game master's window counts
/// it (`board/token.ts` `shownName`): a note's card by the note's name,
/// else the token's own name. `None`: no token, or no name.
#[must_use]
pub fn name_key(node: &Value) -> Option<String> {
    let token = node.get("verso")?.get("token")?.as_object()?;
    let file = (node.get("type").and_then(Value::as_str) == Some("file"))
        .then(|| node.get("file").and_then(Value::as_str))
        .flatten();
    key_of(file, token.get("name").and_then(Value::as_str))
}

fn key_of(file: Option<&str>, name: Option<&str>) -> Option<String> {
    match file {
        Some(f) => fold(note_name(f)),
        None => fold(name.unwrap_or_default()),
    }
}

/// The number of each token of `nodes` (canvas nodes, in the board's
/// order), by id, where two or more share its name: the one stored on it —
/// of two holding one number, the first in the board's order —, and for a
/// token with none the lowest number no token of its name holds nor was
/// given before it, in the board's order (`board/token.ts` `numbersOf`
/// with no memory of its own). Every token of the board is counted, a
/// hidden one too; which of them a viewer is served is not decided here.
#[must_use]
pub fn numbers<'a>(nodes: impl IntoIterator<Item = &'a Value>) -> HashMap<String, u32> {
    count(
        nodes
            .into_iter()
            .filter_map(|n| Some((n.get("id")?.as_str()?, name_key(n)?, stored(n)))),
    )
}

/// [`numbers`] over tokens read as `(id, name key, number stored)`.
fn count<'a>(
    tokens: impl IntoIterator<Item = (&'a str, String, Option<u32>)>,
) -> HashMap<String, u32> {
    let mut at: HashMap<String, usize> = HashMap::new();
    let mut groups: Vec<Vec<(&str, Option<u32>)>> = Vec::new();
    for (id, key, number) in tokens {
        let i = *at.entry(key).or_insert_with(|| {
            groups.push(Vec::new());
            groups.len() - 1
        });
        if let Some(g) = groups.get_mut(i) {
            g.push((id, number));
        }
    }
    let mut out = HashMap::new();
    for group in groups.iter().filter(|g| g.len() >= 2) {
        let mut owner: HashMap<u32, &str> = HashMap::new();
        for (id, n) in group {
            if let Some(n) = n {
                owner.entry(*n).or_insert(id);
            }
        }
        let mut used: BTreeSet<u32> = owner.keys().copied().collect();
        for (n, id) in &owner {
            out.insert((*id).to_owned(), *n);
        }
        for (id, _) in group {
            if out.contains_key(*id) {
                continue;
            }
            let mut k = 1;
            while used.contains(&k) {
                k += 1;
            }
            used.insert(k);
            out.insert((*id).to_owned(), k);
        }
    }
    out
}

/// [`numbers`] of a room's elements (`(id, version, nonce, element)`), in
/// the order the game master's window draws them (Excalidraw's fractional
/// `index`, then the id; an element with none after them): each id's
/// latest entry, none deleted.
#[must_use]
pub fn room_numbers<'a>(
    entries: impl IntoIterator<Item = (&'a str, i64, i64, &'a Value)>,
) -> HashMap<String, u32> {
    let mut latest: HashMap<&str, ((i64, i64), &Value)> = HashMap::new();
    for (id, version, nonce, v) in entries {
        if v.pointer("/customData/canvas/verso/token").is_none() {
            continue;
        }
        match latest.get(id) {
            Some((at, _)) if *at >= (version, nonce) => {}
            _ => {
                latest.insert(id, ((version, nonce), v));
            }
        }
    }
    let mut live: Vec<(Option<&str>, &str, &Value)> = latest
        .into_iter()
        .filter(|(_, (_, v))| v.get("isDeleted").and_then(Value::as_bool) != Some(true))
        .filter_map(|(id, (_, v))| {
            let node = v.pointer("/customData/canvas")?;
            Some((v.get("index").and_then(Value::as_str), id, node))
        })
        .collect();
    live.sort_by(|a, b| match (a.0, b.0) {
        (Some(x), Some(y)) => x.cmp(y).then(a.1.cmp(b.1)),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => a.1.cmp(b.1),
    });
    numbers(live.into_iter().map(|(_, _, n)| n))
}

/// The last value under `key` of a canvas item read as written, as
/// `Json::get` reads it.
fn json_at<'a>(item: &'a Json, path: &[&str]) -> Option<&'a Json> {
    path.iter().try_fold(item, |v, k| v.get(k))
}

/// [`numbers`] of a board's nodes read as written (`canvas::Json`, the
/// reader's projection, `canvas_secret`).
#[must_use]
pub fn json_numbers<'a>(nodes: impl IntoIterator<Item = &'a Json>) -> HashMap<String, u32> {
    count(nodes.into_iter().filter_map(|n| {
        let token = json_at(n, &["verso", "token"]).filter(|t| matches!(t, Json::Object(_)))?;
        let file = (n.get("type").and_then(Json::as_str) == Some("file"))
            .then(|| n.get("file").and_then(Json::as_str))
            .flatten();
        let key = key_of(file, token.get("name").and_then(Json::as_str))?;
        let number = match token.get(KEY) {
            Some(Json::Number(v)) => v.parse::<f64>().ok().and_then(whole),
            _ => None,
        };
        Some((n.get("id")?.as_str()?, key, number))
    }))
}

/// Whether a node read as written carries, under its `verso.token`, the
/// number the board gives it (`numbers`): the reader's projection must
/// run when one does not (an older token's counted number to give).
#[must_use]
pub fn json_carries(numbers: &HashMap<String, u32>, node: &Json) -> bool {
    let Some(n) = node
        .get("id")
        .and_then(Json::as_str)
        .and_then(|id| numbers.get(id))
    else {
        return true;
    };
    matches!(json_at(node, &["verso", "token", KEY]), Some(Json::Number(v)) if v.parse::<f64>().ok() == Some(f64::from(*n)))
}

/// [`serve`] for a node read as written, its `verso.token` cut already.
pub fn json_serve(numbers: &HashMap<String, u32>, node: &mut Json) {
    let Some(n) = node
        .get("id")
        .and_then(Json::as_str)
        .and_then(|id| numbers.get(id))
        .copied()
    else {
        return;
    };
    let Json::Object(fields) = node else {
        return;
    };
    for (k, verso) in fields.iter_mut() {
        if k != "verso" {
            continue;
        }
        if let Json::Object(inner) = verso {
            for (k, token) in inner.iter_mut() {
                if k != "token" {
                    continue;
                }
                if let Json::Object(t) = token {
                    t.retain(|(k, _)| k != KEY);
                    t.push((KEY.to_owned(), Json::Number(n.to_string())));
                }
            }
        }
    }
}

/// A token's node, as a player who sees its note is served it (cut
/// already), given its number on the board, when it has one.
pub fn serve(numbers: &HashMap<String, u32>, node: &mut Value) {
    let Some(n) = node
        .get("id")
        .and_then(Value::as_str)
        .and_then(|id| numbers.get(id))
        .copied()
    else {
        return;
    };
    if let Some(t) = node
        .pointer_mut("/verso/token")
        .and_then(Value::as_object_mut)
    {
        t.insert(KEY.to_owned(), Value::from(n));
    }
}

/// A token's public face, as a player who does not see its note is served
/// it, given the token's number only when the face says the name the
/// number counts (its note's): a face named otherwise is served none, so
/// no number is attached to a name she is not served.
pub fn serve_face(numbers: &HashMap<String, u32>, node: &Value, face: &mut Map<String, Value>) {
    let Some(n) = node
        .get("id")
        .and_then(Value::as_str)
        .and_then(|id| numbers.get(id))
        .copied()
    else {
        return;
    };
    let said = face.get("name").and_then(Value::as_str).and_then(fold);
    if said.is_some() && said == name_key(node) {
        face.insert(KEY.to_owned(), Value::from(n));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// The shared vectors: each case a board's token nodes in its order,
    /// and the number of each (absent: none shown).
    #[test]
    fn the_windows_rule_and_this_one_give_one_answer() {
        let v: Value = serde_json::from_str(include_str!("token_number_vectors.json")).unwrap();
        for c in v["cases"].as_array().unwrap() {
            let nodes = c["nodes"].as_array().unwrap();
            let got = numbers(nodes);
            let want: HashMap<String, u32> = c["numbers"]
                .as_object()
                .unwrap()
                .iter()
                .map(|(k, n)| (k.clone(), u32::try_from(n.as_u64().unwrap()).unwrap()))
                .collect();
            assert_eq!(got, want, "{}", c["name"]);
        }
    }

    #[test]
    fn a_stored_number_is_a_whole_one_from_one() {
        let t = |n: Value| json!({ "verso": { "token": { "number": n } } });
        assert_eq!(stored(&t(json!(3))), Some(3));
        assert_eq!(stored(&t(json!(3.0))), Some(3));
        for odd in [
            json!(0),
            json!(-1),
            json!(2.5),
            json!("3"),
            json!(null),
            json!(10000),
        ] {
            assert_eq!(stored(&t(odd.clone())), None, "{odd}");
        }
    }

    #[test]
    fn a_face_is_served_the_number_only_of_the_name_it_says() {
        let nodes = [
            json!({ "id": "a", "type": "file", "file": "Monstros/Goblin.md", "verso": { "token": { "name": "goblin " } } }),
            json!({ "id": "b", "type": "file", "file": "Monstros/Goblin.md", "verso": { "token": { "name": "Vulto" } } }),
        ];
        let n = numbers(&nodes);
        let face = |node: &Value| {
            let mut f = crate::canvas_token::face_value(node).unwrap();
            serve_face(&n, node, &mut f);
            f.get(KEY).cloned()
        };
        assert_eq!(face(&nodes[0]), Some(json!(1)));
        assert_eq!(face(&nodes[1]), None);
        // A card of a note she sees: its number.
        let mut open = nodes[1].clone();
        serve(&n, &mut open);
        assert_eq!(open["verso"]["token"][KEY], 2);
    }

    #[test]
    fn a_rooms_tokens_are_counted_in_its_order_and_its_latest_entries() {
        let el = |id: &str, index: &str, deleted: bool, number: Option<u32>| {
            let mut t = json!({ "size": 1 });
            if let Some(n) = number {
                t["number"] = json!(n);
            }
            json!({ "id": id, "index": index, "isDeleted": deleted,
                "customData": { "canvas": { "id": id, "type": "file", "file": "Goblin.md", "verso": { "token": t } } } })
        };
        let (z, a, old, new, gone) = (
            el("z", "a0", false, None),
            el("a", "a1", false, None),
            el("m", "a2", false, None),
            el("m", "a2", false, Some(1)),
            el("g", "a3", true, None),
        );
        let n = room_numbers([
            ("a", 1, 1, &a),
            ("m", 1, 1, &old),
            ("m", 2, 1, &new),
            ("z", 1, 1, &z),
            ("g", 1, 1, &gone),
        ]);
        let want: HashMap<String, u32> = [("m", 1), ("z", 2), ("a", 3)]
            .into_iter()
            .map(|(k, v)| (k.to_owned(), v))
            .collect();
        assert_eq!(n, want);
    }
}
