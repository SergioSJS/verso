// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A player's shadow follows the room whatever an element became to them:
//! a token the game master showed or hid, a card whose note was released or
//! hidden, come and go in the shadow as what the fog hides does, one element
//! told, never the whole board made again (the review of 2026-12-22: the eye
//! on one goblin closed the room of every player who saw it, and her board
//! went black and was rebuilt). A shadow is closed only when the access
//! itself goes (`collab_readers`, no table any more), or when a window that
//! edits drew into it a file that is cut otherwise now.
//!
//! Three things a shadow made anew had for free are kept here: what the
//! window is told of an element never goes at or below the rank it was told
//! it at ([`above_told`]: at the same rank a window keeps its own drawing of
//! it); her edit of it still wins over the room's entry she was not told of
//! ([`over_untold`]); and the file a window that comes later draws first is
//! the board as it is now ([`base_now`]), never as it was when the room was
//! made — a creature hidden since stood in it, where it was.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use serde_json::Value;
use yrs::Any;

use super::Shadow;
use crate::board_sight::{self, Class, Entries, Sight};
use crate::collab_board::parse_key;

/// An entry's rank: the greater wins, as `collab_board::elements` reads it.
type Rank = (i64, i64);

/// The winning entry of each id in `entries`: its key and rank.
fn winners(entries: &Entries) -> HashMap<&str, (&String, Rank)> {
    let mut out: HashMap<&str, (&String, Rank)> = HashMap::new();
    for key in entries.keys() {
        let Some((id, v, n)) = parse_key(key) else {
            continue;
        };
        let rank = (v, -n);
        if out.get(id).is_none_or(|(_, best)| rank > *best) {
            out.insert(id, (key, rank));
        }
    }
    out
}

/// `sight`, as a shadow that edits is told it: an element that is another
/// one to them now (its card locked or opened, a scene's fog, a token's
/// number: the room's entry is the same, or an older one than the shadow
/// said) goes at a version above the one they were told, never at the same
/// rank, where a window keeps the drawing it has. What did not change was
/// kept as told before this (`board_scene::keep_told`).
pub(super) fn above_told(told: &Entries, sight: &mut Sight) {
    let was = winners(told);
    let mut anew: Vec<(String, String, String)> = Vec::new();
    for (id, (key, rank)) in winners(&sight.shown) {
        let Some((_, top)) = was.get(id) else {
            continue;
        };
        let json = &sight.shown[key];
        if rank > *top || told.get(key) == Some(json) {
            continue;
        }
        let Ok(Value::Object(mut e)) = serde_json::from_str::<Value>(json) else {
            continue;
        };
        let version = top.0.max(rank.0) + 1;
        let nonce = super::read::nonce_of(json);
        e.insert("version".to_owned(), Value::from(version));
        e.insert("versionNonce".to_owned(), Value::from(nonce));
        anew.push((
            key.clone(),
            format!("{id}\n{version}\n{nonce}"),
            Value::Object(e).to_string(),
        ));
    }
    for (old, key, json) in anew {
        sight.shown.remove(&old);
        sight.shown.insert(key, json);
    }
}

/// The ids among `puts` whose newest entry in the room the window was not
/// told of: it changed nothing she is shown, or she was told it at a rank of
/// the shadow's own ([`above_told`]).
pub(super) fn untold(
    puts: &[(String, String)],
    told: &Entries,
    room: &Entries,
) -> BTreeSet<String> {
    puts.iter()
        .filter_map(|(k, _)| parse_key(k).map(|(id, _, _)| id))
        .filter(|id| {
            room.keys()
                .filter_map(|k| parse_key(k).filter(|(i, _, _)| i == id).map(|p| (k, p)))
                .max_by_key(|(_, (_, v, n))| (*v, -*n))
                .is_some_and(|(k, _)| !told.contains_key(k))
        })
        .map(str::to_owned)
        .collect()
}

/// The puts of a window that edits, as the room takes them: one of an
/// `untold` element goes above the room's entry, or her edit would lose to a
/// change she cannot see and be taken back in silence. One she was told of
/// is ranked as ever (a deletion jumped ahead is not undone by a move).
pub(super) fn over_untold(
    puts: Vec<(String, String)>,
    untold: &BTreeSet<String>,
    room: &Entries,
) -> Vec<(String, String)> {
    if untold.is_empty() {
        return puts;
    }
    let (over, rest): (Vec<_>, Vec<_>) = puts
        .into_iter()
        .partition(|(k, _)| parse_key(k).is_some_and(|(id, _, _)| untold.contains(id)));
    let mut out = super::read::outrank(over, room);
    out.extend(rest);
    out
}

impl Shadow {
    /// The file a window that joins this shadow draws first.
    pub(super) fn base(&self) -> &str {
        match self.told.1.get("base") {
            Some(Any::String(b)) => b.as_ref(),
            _ => "",
        }
    }

    /// The file a window that joins this shadow draws first, made again as
    /// the room is to the account now ([`base_now`]): the update that
    /// says so, for the windows already in it, when it changed.
    pub(super) fn base_again(&mut self) -> Option<Vec<u8>> {
        if !self.told.1.contains_key("seeded") {
            return None;
        }
        let mut base: Value = serde_json::from_str(self.base()).ok()?;
        let old = base.clone();
        base_now(&mut base, &self.sight);
        if base == old {
            return None;
        }
        let fact = ("base".to_owned(), Any::String(base.to_string().into()));
        self.told.1.insert(fact.0.clone(), fact.1.clone());
        self.now.1.insert(fact.0.clone(), fact.1.clone());
        super::apply_ops(&self.doc, (&[], &[]), &[fact])
    }
}

/// `sight` without the tombstones of what the window was never told of: the
/// room keeps the last version of what was removed, whole, and a creature
/// the game master took away behind a wall was told her, name and place,
/// once she saw where it had been (2026-12-22). One of an element she holds
/// (`told`, or drawn from one of the files `bases` she is given) goes, for it
/// is what takes it off her board.
pub(super) fn no_untold_tombstones(told: &Entries, bases: &[&str], sight: &mut Sight) {
    let held: BTreeSet<&str> = told
        .keys()
        .filter_map(|k| parse_key(k).map(|(id, _, _)| id))
        .collect();
    let untold: Vec<(String, String)> = sight
        .shown
        .iter()
        .filter(|(_, j)| j.contains("\"isDeleted\":true"))
        .filter_map(|(k, j)| Some((k, parse_key(k)?.0, j)))
        .filter(|(_, id, _)| !held.contains(id))
        .filter(|(_, _, j)| {
            serde_json::from_str::<Value>(j).is_ok_and(|v| board_sight::is_deleted(&v))
        })
        .map(|(k, id, _)| (k.clone(), id.to_owned()))
        .collect();
    if untold.is_empty() {
        return;
    }
    let drawn: Vec<Value> = bases
        .iter()
        .filter_map(|b| serde_json::from_str(b).ok())
        .collect();
    for (key, id) in untold {
        if !drawn.iter().any(|b| draws(b, &id)) {
            sight.shown.remove(&key);
        }
    }
}

/// Whether the board file `base` has an element of the id `id`.
fn draws(base: &Value, id: &str) -> bool {
    ["/nodes", "/edges", "/verso/drawing"].iter().any(|at| {
        base.pointer(at).and_then(Value::as_array).is_some_and(|a| {
            a.iter()
                .any(|v| v.get("id").and_then(Value::as_str) == Some(id))
        })
    })
}

/// `base`, the file a room was made from as a player is served it, as the
/// room is to them now (`sight`): each node and drawn element the room
/// holds as it is shown them, what it no longer shows them gone. For a room
/// the file was drawn into: a window draws this first, then takes the
/// room's elements, so nothing new has to be in it.
pub(super) fn base_now(base: &mut Value, sight: &Sight) {
    let shown: BTreeMap<&str, &String> = winners(&sight.shown)
        .into_iter()
        .map(|(id, (key, _))| (id, &sight.shown[key]))
        .collect();
    let element = |v: &Value| -> Option<Option<Value>> {
        let id = v.get("id").and_then(Value::as_str)?;
        match sight.class.get(id)? {
            Class::Gone => Some(None),
            _ => Some(
                shown
                    .get(id)
                    .and_then(|j| serde_json::from_str::<Value>(j).ok())
                    .filter(|e| e.get("isDeleted") != Some(&Value::Bool(true))),
            ),
        }
    };
    if let Some(nodes) = base.get_mut("nodes").and_then(Value::as_array_mut) {
        nodes.retain_mut(|n| match element(n) {
            None => true,
            Some(None) => false,
            Some(Some(e)) => {
                let Some(mut now) = board_sight::node(&e).cloned() else {
                    return false;
                };
                for k in ["x", "y", "width", "height"] {
                    if let Some(v) = e.get(k) {
                        now[k] = v.clone();
                    }
                }
                // The fog of a scene is the room's to tell: a file cut
                // without it is no file with it now.
                if n.pointer("/verso/scene/fog").is_none()
                    && let Some(scene) = now
                        .pointer_mut("/verso/scene")
                        .and_then(Value::as_object_mut)
                {
                    scene.remove("fog");
                }
                *n = now;
                true
            }
        });
    }
    if let Some(edges) = base.get_mut("edges").and_then(Value::as_array_mut) {
        edges.retain(|e| !matches!(element(e), Some(None)));
    }
    if let Some(drawn) = base
        .pointer_mut("/verso/drawing")
        .and_then(Value::as_array_mut)
    {
        drawn.retain_mut(|d| match element(d) {
            None => true,
            Some(None) => false,
            Some(Some(e)) => {
                *d = e;
                true
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn entry(id: &str, v: i64, n: i64, extra: Value) -> (String, String) {
        let mut e = json!({ "id": id, "version": v, "versionNonce": n });
        if let (Some(o), Some(x)) = (e.as_object_mut(), extra.as_object()) {
            o.extend(x.clone());
        }
        (format!("{id}\n{v}\n{n}"), e.to_string())
    }

    fn sight(entries: Vec<(String, String)>, class: &[(&str, Class)]) -> Sight {
        Sight {
            shown: entries.into_iter().collect(),
            class: class.iter().map(|(i, c)| ((*i).to_owned(), *c)).collect(),
            ..Sight::default()
        }
    }

    #[test]
    fn an_element_that_became_another_is_told_above_the_rank_it_was_told_at() {
        let told: Entries = [entry("a", 3, 7, json!({ "x": 1 }))].into();
        // The room's entry is the same, what it is to her is not.
        let mut s = sight(vec![entry("a", 3, 7, json!({ "x": 2 }))], &[]);
        above_told(&told, &mut s);
        let (key, json) = s.shown.iter().next().unwrap();
        assert_eq!(parse_key(key).unwrap().1, 4);
        let v: Value = serde_json::from_str(json).unwrap();
        assert_eq!((v["version"].clone(), v["x"].clone()), (json!(4), json!(2)));
        assert_eq!(s.shown.len(), 1);
        // Told so, and changed once more in the same entry: above again.
        let told = s.shown.clone();
        let mut s = sight(vec![entry("a", 3, 7, json!({ "x": 5 }))], &[]);
        above_told(&told, &mut s);
        assert_eq!(parse_key(s.shown.keys().next().unwrap()).unwrap().1, 5);
        // The room's own newer entry is told as it is, and so is one she
        // was told of already.
        let mut s = sight(vec![entry("a", 9, 1, json!({ "x": 5 }))], &[]);
        above_told(&told, &mut s);
        assert!(s.shown.contains_key("a\n9\n1"));
        let mut same = sight(told.clone().into_iter().collect(), &[]);
        above_told(&told, &mut same);
        assert_eq!(same.shown, told);
    }

    #[test]
    fn her_edit_wins_over_a_change_of_the_room_she_was_not_told_of_and_no_other() {
        let told: Entries = [entry("a", 3, 7, json!({}))].into();
        let hidden: Entries = [entry("a", 8, 2, json!({ "hp": 1 }))].into();
        let put = || vec![entry("a", 4, 5, json!({ "x": 9 }))];
        let over =
            |told: &Entries, room: &Entries| over_untold(put(), &untold(&put(), told, room), room);
        assert_eq!(over(&told, &hidden)[0].0, "a\n9\n5");
        // A change she was told of keeps its rank: a deletion jumped ahead
        // is not undone by a move made without seeing it.
        let gone: Entries = [entry("a", 1_000_003, 2, json!({ "isDeleted": true }))].into();
        assert_eq!(over(&gone, &gone)[0].0, "a\n4\n5");
        assert_eq!(over(&told, &Entries::new())[0].0, "a\n4\n5");
    }

    #[test]
    fn the_file_a_later_window_draws_is_the_board_as_it_is_now() {
        let mut base = json!({ "nodes": [
            { "id": "a", "type": "text", "text": "zqold", "x": 0, "y": 0 },
            { "id": "b", "type": "file", "file": "zqhidden.md", "x": 0, "y": 0 },
            { "id": "c", "type": "text", "text": "never in the room", "x": 0, "y": 0 } ],
            "edges": [ { "id": "zqedge", "fromNode": "a", "toNode": "b" } ],
            "verso": { "version": 1, "drawing": [ { "id": "zqdraw", "type": "line" } ] } });
        let card = json!({ "x": 5, "y": 6, "customData": { "canvas": { "id": "a", "type": "text", "text": "new" } } });
        let s = sight(
            vec![entry("a", 2, 1, card)],
            &[
                ("a", Class::Open),
                ("b", Class::Gone),
                ("zqedge", Class::Gone),
                ("zqdraw", Class::Gone),
            ],
        );
        base_now(&mut base, &s);
        assert!(!base.to_string().contains("zq"), "{base}");
        assert_eq!(base["nodes"][0]["x"], 5);
        assert_eq!(base["nodes"].as_array().unwrap().len(), 2);
    }
}
