// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! A board a table's player only sees, followed live in a read-only shadow
//! of its room (ADR 0121 item 6, Q8, step T2): what the shadow serves them
//! of the text cards, the board and its revision — the same as `read_text`
//! serves them the file — and the one place an edit of theirs would be let
//! through (`reader_may`, ADR 0121 steps T10 and T10c).

use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};

use serde_json::Value;
use verso_service::lock;

use super::key_id;
use crate::board_sight::{Class, Entries, Sight};
use crate::state::Server;

/// What a window in a read-only shadow is told of any edit of it.
pub const READS_ONLY: &str =
    "you only see this board: it follows the game master's live, and you change nothing of it";

/// Whether a window in a read-only shadow may make an edit: only a move of
/// a token's place (ADR 0121 step T10: a player who only sees the board
/// moves their own token, `MoveToken`, item 5, Q3) and, inside a scene, a
/// put the annotation judge is asked of (T10c, Status 17: she annotates
/// there too, `board_annotate::reader_annotates` — what she puts lies in a
/// scene, of an element new or lying there). Those, and nothing else, are
/// let through here, then judged as every edit is
/// (`board_sight::check_with`: whose token, the walls, the pause, the
/// switch, a player's annotation). No seeding, no removal but of the
/// entries her puts outrank, no fact but the count of edits and an undo's
/// (`board_undo`).
pub(super) fn reader_may(
    seeding: bool,
    (puts, dels): (&[(String, String)], &[String]),
    facts: &[(String, yrs::Any)],
    room: &Entries,
    unseen: &dyn Fn(&str) -> bool,
) -> bool {
    let facts: Vec<&str> = facts.iter().map(|(k, _)| k.as_str()).collect();
    !seeding && crate::board_moves::reader_edit(puts, dels, &facts, room, unseen)
}

/// The puts and the ops of an edit of one who only sees the board.
type ReaderEdit = (Vec<(String, String)>, Vec<crate::board_sight::Op>);

/// The text of a text card (a room's element), if it is one.
fn text_of(v: &Value) -> Option<&str> {
    let n = v.pointer("/customData/canvas")?;
    (n.get("type").and_then(Value::as_str) == Some("text"))
        .then(|| n.get("text").and_then(Value::as_str))
        .flatten()
}

/// The puts and ops of a window that only sees the board, as the room
/// judges and takes them (ADR 0121 T10c): a text card she was served cut
/// (`read_cards`: what she was `told` differs from the room's) has the
/// room's words laid back when she left the words she was shown as they
/// were — she moved it, resized it, recoloured it — and is refused
/// (`board_annotate::HELD_WORDS`) when she changed them: never would her
/// edit write the cut words over the ones she is not shown. A card whose
/// words she was shown whole is hers to change as any player's annotation.
/// Her own card is whole in her window until the shadow follows the room, a
/// moment after she makes it: moved then, its words are the room's already.
pub(super) fn reader_texts(
    (puts, ops): ReaderEdit,
    told: &Entries,
    room: &Entries,
    account: &str,
) -> Result<ReaderEdit, &'static str> {
    use crate::board_sight::{Op, key_of, latest_of};
    let fix = |k: &str, json: String| -> Result<String, &'static str> {
        let Some((id, _, _)) = key_of(k) else {
            return Ok(json);
        };
        let Ok(mut v) = serde_json::from_str::<Value>(&json) else {
            return Ok(json);
        };
        let (Some(was), Some(shown)) = (latest_of(room, id), latest_of(told, id)) else {
            return Ok(json);
        };
        let (Some(whole), Some(cut)) = (text_of(&was), text_of(&shown)) else {
            return Ok(json);
        };
        if whole == cut || text_of(&v).is_none() {
            return Ok(json);
        }
        let hers = crate::board_annotate::author_of(&was) == Some(account);
        if hers && text_of(&v) == Some(whole) {
            return Ok(json);
        }
        if text_of(&v) != Some(cut) {
            return Err(crate::board_annotate::HELD_WORDS);
        }
        v["customData"]["canvas"]["text"] = Value::from(whole);
        Ok(v.to_string())
    };
    let puts = puts
        .into_iter()
        .map(|(k, j)| fix(&k, j).map(|j| (k, j)))
        .collect::<Result<Vec<_>, _>>()?;
    let ops = ops
        .into_iter()
        .map(|o| match o {
            Op::Put(k, j) => fix(&k, j).map(|j| Op::Put(k, j)),
            Op::Del(k) => Ok(Op::Del(k)),
        })
        .collect::<Result<Vec<_>, _>>()?;
    Ok((puts, ops))
}

/// The room's entries the puts outrank: the older versions of their elements.
pub(super) fn outranked(puts: &[(String, String)], room: &Entries) -> Vec<String> {
    let ops: Vec<crate::board_sight::Op> = puts
        .iter()
        .map(|(k, v)| crate::board_sight::Op::Put(k.clone(), v.clone()))
        .collect();
    room.keys()
        .filter(|k| crate::board_moves::outranked(&ops, k))
        .cloned()
        .collect()
}

/// The puts of a window that only sees the board, as the room takes them:
/// each at a version above the room's latest entry of its element (her
/// window counts the shadow's own versions, `renumber`, which the room's
/// may have passed), so that her judged move is the room's winner.
pub(super) fn outrank(puts: Vec<(String, String)>, room: &Entries) -> Vec<(String, String)> {
    puts.into_iter()
        .map(|(k, json)| {
            let Some((id, v, n)) = crate::collab_board::parse_key(&k) else {
                return (k, json);
            };
            let top = room
                .keys()
                .filter_map(|rk| crate::collab_board::parse_key(rk))
                .filter(|(i, _, _)| *i == id)
                .map(|(_, rv, _)| rv)
                .max()
                .unwrap_or(0);
            if v > top {
                return (k, json);
            }
            let version = top + 1;
            let Ok(Value::Object(mut e)) = serde_json::from_str::<Value>(&json) else {
                return (k, json);
            };
            e.insert("version".to_owned(), Value::from(version));
            (
                format!("{id}\n{version}\n{n}"),
                Value::Object(e).to_string(),
            )
        })
        .collect()
}

/// How often, at most, the read-only shadows of a room follow it: a
/// change costs the whole board's judging per shadow (`board_sight::see`),
/// measured on 2026-11-15 at about 18 ms per shadow for a board of 600
/// elements (249 KB) on an M-series Mac in release, several times that on the
/// 1-core server (ADR 0121 item 6, "Measured"). Four times a second keeps a
/// stroke visible as it is drawn, and bounds the work per room whatever the
/// game master's pace. Players who edit are told at once (their edits are
/// judged against what they were told).
pub(super) const READERS_EVERY: Duration = Duration::from_millis(250);

/// When a room's read-only shadows last followed it, and whether a later
/// following is already on its way.
#[derive(Default)]
pub(super) struct Pace {
    at: Option<Instant>,
    due: bool,
}

impl Pace {
    /// Whether they follow now: the last time was long enough ago.
    pub(super) fn go(&mut self) -> bool {
        let now = Instant::now();
        if self
            .at
            .is_some_and(|at| now.duration_since(at) < READERS_EVERY)
        {
            return false;
        }
        self.at = Some(now);
        self.due = false;
        true
    }

    /// They follow later: how long to wait, the first time only (one later
    /// following carries every change made meanwhile).
    pub(super) fn defer(&mut self) -> Option<Duration> {
        if self.due {
            return None;
        }
        self.due = true;
        let since = self.at.map_or(READERS_EVERY, |at| at.elapsed());
        Some(READERS_EVERY.saturating_sub(since))
    }

    /// They followed now.
    pub(super) fn went(&mut self) {
        self.at = Some(Instant::now());
        self.due = false;
    }
}

/// The text of the text card `json` (an element of the room), if it is one.
fn card_text(json: &str) -> Option<String> {
    let v: Value = serde_json::from_str(json).ok()?;
    let n = v.pointer("/customData/canvas")?;
    (n.get("type").and_then(Value::as_str) == Some("text"))
        .then(|| n.get("text").and_then(Value::as_str).map(str::to_owned))
        .flatten()
}

/// The open text cards of `sight` as a player who only reads the board is
/// served them (`text`: `campaign_serve::reader_card_text`): whoever edits a
/// board sees its secret blocks (ADR 0087 item 5), a reader never does, in
/// the room as in the file (ADR 0121 T2). A locked card is the veil's words
/// already, and stays.
pub(super) fn read_cards(sight: &mut Sight, text: &mut dyn FnMut(&str) -> String) {
    for (key, json) in &mut sight.shown {
        let open = key_id(key).is_some_and(|id| sight.class.get(id) == Some(&Class::Open));
        let Some(was) = card_text(json).filter(|_| open) else {
            continue;
        };
        let shown = text(&was);
        if shown == was {
            continue;
        }
        if let Ok(mut v) = serde_json::from_str::<Value>(json)
            && let Some(n) = v.pointer_mut("/customData/canvas")
        {
            n["text"] = Value::String(shown);
            *json = v.to_string();
        }
    }
}

/// What a read-only shadow is made with, asked of the folder under its lock
/// (ADR 0121 T2): the reader's text of each text card the room holds, the
/// board they draw from — the room's base, as `read_text` serves a reader a
/// board — and the revision they are told of the file.
pub(super) struct ReaderView {
    pub(super) texts: HashMap<String, String>,
    pub(super) base: String,
    pub(super) rev: String,
}

/// The board file `text` at `path` as `read_text` serves a player who only
/// reads it: the reader's projection — a token of a note they edit kept,
/// whatever the fog (ADR 0121 item 8, I3) —, then the veil.
pub(super) fn reader_file(
    ws: &mut verso_core::Workspace,
    veil: &crate::campaign::Veil,
    path: &str,
    text: &str,
) -> String {
    let own = |n: &str| veil.moves_token(n);
    let projected = verso_core::canvas_secret::project_own(text, &own).into_owned();
    crate::campaign_serve::device_text(ws, veil, path, &projected).unwrap_or(projected)
}

/// The revision a read-only shadow tells of the file: a hash of the file as
/// they are shown it, so that a save of what they do not see is none to
/// them (no activity oracle, the second reading's N-I5).
pub(super) fn reader_rev(
    ws: &mut verso_core::Workspace,
    veil: &crate::campaign::Veil,
    path: &str,
    text: &str,
) -> String {
    crate::board_sight::revision_of(&reader_file(ws, veil, path, text))
}

pub(super) fn reader_view(
    ws: &mut verso_core::Workspace,
    veil: &crate::campaign::Veil,
    (path, base, file): (&str, &str, &str),
    entries: &Entries,
) -> ReaderView {
    let mut texts = HashMap::new();
    for json in entries.values() {
        if let Some(t) = card_text(json)
            && !texts.contains_key(&t)
        {
            let shown = crate::campaign_serve::reader_card_text(ws, veil, path, &t);
            texts.insert(t, shown);
        }
    }
    // And of each of the file's text cards: her window draws them from the
    // board it is served while no window drew the file into the room
    // ([`reader_base`]).
    for t in file_texts(base) {
        if let std::collections::hash_map::Entry::Vacant(at) = texts.entry(t) {
            let shown = crate::campaign_serve::reader_card_text(ws, veil, path, at.key());
            at.insert(shown);
        }
    }
    let base = reader_file(ws, veil, path, base);
    let rev = reader_rev(ws, veil, path, file);
    ReaderView { texts, base, rev }
}

/// The words of each text card of the board file `text`.
fn file_texts(text: &str) -> Vec<String> {
    let Ok(v) = serde_json::from_str::<Value>(text) else {
        return Vec::new();
    };
    v["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|n| n["type"] == "text")
        .filter_map(|n| n["text"].as_str().map(str::to_owned))
        .collect()
}

/// The board a reader's window draws of the file while no window of the
/// whole board drew it into the room (it draws the room's elements once
/// one did): `shaped`, the file as she is shown it with her eyes
/// (`fog::disk_classes`: her sight, her torch's glow, the darkness level,
/// what lies out of her sight gone), each open text card's words as the
/// file serves a reader (`text`: `campaign_serve::reader_card_text`, its
/// secret blocks out, ADR 0087 item 5). Served the file as `read_text`
/// serves her instead (`reader_file`), cut with no eyes, a dark scene with
/// vision was all covered and lit by nothing: her board all black (the
/// real-phone test of 2026-11-22).
/// `sight` says which cards are locked, never their `verso.locked`: that is
/// also the mark of a text card the game master locked in its place, whose
/// secret block went out whole (2026-12-22).
pub(super) fn reader_base(
    shaped: &Value,
    sight: &Sight,
    text: &mut dyn FnMut(&str) -> String,
) -> String {
    let mut v = shaped.clone();
    for n in v["nodes"].as_array_mut().into_iter().flatten() {
        let id = n["id"].as_str().unwrap_or_default();
        if sight.class.get(id) == Some(&Class::Locked) {
            // A locked card as `read_text` serves her one: its words, a pin
            // still a pin (`board_sight::locked_node`), and a token's public
            // face (`canvas_token::face_node`), or a creature she sees was a
            // plain card until the game master's window came, and after (the
            // review of 2026-12-22).
            if let Some(o) = n.get_mut("verso").and_then(Value::as_object_mut) {
                o.retain(|k, _| ["locked", "pin", "token"].contains(&k.as_str()));
            }
            continue;
        }
        if n["type"] != "text" {
            continue;
        }
        if let Some(t) = n["text"].as_str().map(str::to_owned) {
            n["text"] = Value::String(text(&t));
        }
    }
    v.to_string()
}

/// What a read-only shadow last showed of each element: its substance (the
/// element without the fields every edit bumps) and the highest version its
/// windows may hold of it. Kept for the shadow's life, so a version shown
/// only grows.
#[derive(Default)]
pub(super) struct Versions(HashMap<String, (String, i64)>);

impl Versions {
    /// An entry her window put (a move of her token, an annotation): the
    /// shadow counts from its version, and tells the element anew as the
    /// room took it. Counted from what the shadow told alone, a walk made
    /// faster than the shadow follows left her window versions ahead of it,
    /// and what the shadow told next lost to what she had (the review of
    /// 2026-12-22).
    pub(super) fn put_by_her(&mut self, key: &str) {
        let Some((id, version, _)) = crate::collab_board::parse_key(key) else {
            return;
        };
        let held = self.0.entry(id.to_owned()).or_default();
        held.0 = HERS.to_owned();
        held.1 = held.1.max(version);
    }
}

/// The substance of an element whose last entry is her own: like none the
/// shadow shows, so the next following tells it.
const HERS: &str = "hers";

/// The fields a change bumps whatever it changes: never what a player is
/// shown of it.
const BUMPED: [&str; 3] = ["version", "versionNonce", "updated"];

/// A nonce made of the element's substance: two versions shown alike are
/// one element to the window (`mergeScene` keeps its own object of the same
/// version and nonce), so a different substance must not share both.
pub(super) fn nonce_of(substance: &str) -> i64 {
    let mut h: u32 = 0x811c_9dc5;
    for b in substance.bytes() {
        h ^= u32::from(b);
        h = h.wrapping_mul(0x0100_0193);
    }
    i64::from(h & 0x7fff_ffff)
}

/// Where the nonces of a read-only shadow's own entries begin.
const NONCES: i64 = 1 << 31;

/// `sight`, as a read-only shadow tells it (ADR 0121 T2; the second
/// reading's N-I5, no activity oracle): one entry per element, the room's
/// winner, at a version of the shadow's own that moves only when what the
/// player is shown of the element moves. An edit of what they do not see —
/// a secret block of a text card, the colour of a hidden note's card, and
/// later a scene's walls or fog — leaves the entry as it was, so nothing is
/// sent, nor does a version count the game master's hidden edits. Readers
/// never write, so the room's versions are not theirs to keep.
pub(super) fn renumber(was: &mut Versions, sight: &mut Sight) {
    let mut winners: HashMap<String, (i64, i64, String)> = HashMap::new();
    for (key, json) in &sight.shown {
        let Some((id, v, n)) = crate::collab_board::parse_key(key) else {
            continue;
        };
        let better = winners
            .get(id)
            .is_none_or(|(bv, bn, _)| (v, -n) > (*bv, -*bn));
        if better {
            winners.insert(id.to_owned(), (v, n, json.clone()));
        }
    }
    let mut shown = Entries::new();
    for (id, (_, _, json)) in winners {
        let Ok(Value::Object(mut e)) = serde_json::from_str::<Value>(&json) else {
            continue;
        };
        for k in BUMPED {
            e.remove(k);
        }
        let substance = Value::Object(e.clone()).to_string();
        let version = match was.0.get(&id) {
            Some((s, v)) if *s == substance => *v,
            Some((_, v)) => v + 1,
            None => 1,
        };
        // Above every nonce a window makes (Excalidraw's are below 2^31), and
        // so the loser of a tie: her next step, put at this same version
        // before this one reached her, stands on her board until the room
        // answers it. Lost to it half the time, her token stepped back under
        // her hand and the next key counted from there.
        let nonce = NONCES + nonce_of(&substance);
        e.insert("version".to_owned(), Value::from(version));
        e.insert("versionNonce".to_owned(), Value::from(nonce));
        shown.insert(
            format!("{id}\n{version}\n{nonce}"),
            Value::Object(e).to_string(),
        );
        was.0.insert(id, (substance, version));
    }
    // An element told before and not shown now (hidden by the fog or out of
    // sight a moment, deleted): her window holds it deleted one version
    // above what it was told (`boardRoom.ts` `pullNow`). Shown again, it
    // must outrank that, or her board keeps it deleted until a reload (the
    // real-app test of 2026-11-21, I4: the game master's strokes in a scene
    // never reached one who only sees the board live): counted as gone
    // here, so that it comes back two versions on.
    let shown_ids: HashSet<&str> = shown.keys().filter_map(|k| k.split('\n').next()).collect();
    for (id, (substance, version)) in &mut was.0 {
        if !shown_ids.contains(id.as_str()) && !substance.is_empty() {
            substance.clear();
            *version += 1;
        }
    }
    sight.shown = shown;
}

/// What the server holds for the read-only shadows of every room: how many,
/// and the bytes of their documents and copies — a floor of their memory
/// (the measuring of T2, the second reading's N-I6).
#[cfg(test)]
pub fn held(server: &crate::state::Server) -> (usize, usize) {
    use yrs::{ReadTxn, StateVector, Transact};
    let rooms: Vec<_> = verso_service::lock(&server.rooms.map)
        .values()
        .map(std::sync::Arc::clone)
        .collect();
    let (mut count, mut bytes) = (0, 0);
    for room in rooms {
        let r = verso_service::lock(&room);
        for sh in r.readers.players.by.values().filter(|s| s.read_only) {
            count += 1;
            let size = |e: &Entries| e.iter().map(|(k, v)| k.len() + v.len()).sum::<usize>();
            bytes += sh
                .doc
                .transact()
                .encode_state_as_update_v1(&StateVector::default())
                .len();
            bytes += size(&sh.now.0) + size(&sh.told.0) + size(&sh.seeded) + size(&sh.sight.shown);
            bytes += sh
                .versions
                .0
                .iter()
                .map(|(k, (s, _))| k.len() + s.len())
                .sum::<usize>();
        }
    }
    (count, bytes)
}

/// The file of the picture a token wears for the players, asked by the name
/// `account` was told it by (`faces`), of the boards she has open now. An
/// access of the picture's own still wins.
pub(crate) fn face_file(server: &Server, key: &str, account: &str, name: &str) -> Option<String> {
    let path = server.rooms.of_folder(key).iter().find_map(|room| {
        let r = lock(room);
        let mut hers = r.readers.players.by.values();
        hers.find_map(|sh| {
            (sh.veiled && sh.account == account)
                .then(|| sh.faces.get(name).cloned())
                .flatten()
        })
    })?;
    let veil = crate::campaign::veil_for_key(server, key)?
        .view(account)
        .live();
    server
        .service
        .with_key(key, |ws| {
            let file = ws.reached_exact(&path);
            Ok(file.filter(|f| crate::campaign_serve::face_shown(ws, &veil, f)))
        })
        .ok()
        .flatten()
}

#[cfg(test)]
mod renumber_tests {
    use super::*;

    fn sight(entries: &[(&str, i64, &str)]) -> Sight {
        Sight {
            shown: entries
                .iter()
                .map(|(id, v, json)| (format!("{id}\n{v}\n1"), (*json).to_owned()))
                .collect(),
            ..Sight::default()
        }
    }

    fn version(s: &Sight, id: &str) -> i64 {
        s.shown
            .keys()
            .find_map(|k| {
                let mut p = k.split('\n');
                (p.next() == Some(id)).then(|| p.next()?.parse().ok())?
            })
            .expect("shown")
    }

    /// The real-app test of 2026-11-21, I4: an element shown, hidden a
    /// moment, then shown again as it was came back at the version it had,
    /// one below the deletion her window held — and stayed deleted there.
    #[test]
    fn an_element_shown_again_outranks_the_deletion_her_window_holds() {
        let mut was = Versions::default();
        let stroke = r#"{"type":"freedraw","x":1}"#;
        let mut s = sight(&[("dele", 7, stroke)]);
        renumber(&mut was, &mut s);
        let told = version(&s, "dele");
        // Hidden: her window deletes it at `told + 1`.
        let mut s = sight(&[]);
        renumber(&mut was, &mut s);
        // Shown again, the same substance.
        let mut s = sight(&[("dele", 9, stroke)]);
        renumber(&mut was, &mut s);
        assert!(version(&s, "dele") > told + 1, "{s:?}");
        // Shown on unchanged: its version stays (nothing to send).
        let again = version(&s, "dele");
        let mut s = sight(&[("dele", 10, stroke)]);
        renumber(&mut was, &mut s);
        assert_eq!(version(&s, "dele"), again);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// The board a reader's window draws before the game master's comes: a
    /// creature's public face stays a token's, a locked card keeps its
    /// words alone.
    #[test]
    fn a_reader_is_served_a_creatures_face_before_the_game_master_comes() {
        let shaped = json!({ "nodes": [
            { "id": "t", "type": "text", "text": "Ogro", "x": 0, "y": 0, "width": 50, "height": 50,
              "verso": { "locked": true, "token": { "size": 1, "name": "Ogro" }, "zqmore": 1 } },
            { "id": "c", "type": "text", "text": "Nota oculta", "x": 0, "y": 0, "width": 50, "height": 50,
              "verso": { "locked": true, "zqmore": 1 } },
            { "id": "o", "type": "text", "text": "aberta", "x": 0, "y": 0, "width": 50, "height": 50 },
            { "id": "p", "type": "text", "text": "presa", "x": 0, "y": 0, "width": 50, "height": 50, "verso": { "locked": true } },
        ], "edges": [] });
        let mut sight = Sight::default();
        for (id, class) in [
            ("t", Class::Locked),
            ("c", Class::Locked),
            ("o", Class::Open),
            ("p", Class::Open),
        ] {
            sight.class.insert(id.to_owned(), class);
        }
        let base = reader_base(&shaped, &sight, &mut |t| t.to_uppercase());
        let v: Value = serde_json::from_str(&base).unwrap();
        assert_eq!(
            v["nodes"][0]["verso"],
            json!({ "locked": true, "token": { "size": 1, "name": "Ogro" } })
        );
        assert_eq!(v["nodes"][1]["verso"], json!({ "locked": true }));
        assert_eq!(v["nodes"][1]["text"], "Nota oculta");
        assert_eq!(v["nodes"][2]["text"], "ABERTA");
        // An open text card locked in its place is cut as any other.
        assert_eq!(v["nodes"][3]["text"], "PRESA");
    }

    /// Her own card moved a moment after she made it, before her window was
    /// told it cut (under load, `tests_board_annotations_free`): hers still.
    /// Anyone else's is refused as before, a guess at its words not told
    /// from any other.
    #[test]
    fn her_own_card_moved_while_whole_in_her_window_is_taken() {
        let key = "c\n1\n5".to_owned();
        let card = |text: &str, by: &str| {
            json!({ "id": "c", "customData": { "canvas": {
                "id": "c", "type": "text", "text": text, "verso": { "by": by } } } })
            .to_string()
        };
        let whole = "a chave\n> [!secret] x";
        let of = |text: &str, by: &str| Entries::from([(key.clone(), card(text, by))]);
        let edit = |text: &str| (vec![("c\n2\n6".to_owned(), card(text, "bia"))], Vec::new());
        let (room, told) = (of(whole, "bia"), of("a chave", "bia"));
        let (puts, _) = reader_texts(edit(whole), &told, &room, "bia").unwrap();
        assert!(puts[0].1.contains("[!secret]"));
        let (puts, _) = reader_texts(edit("a chave"), &told, &room, "bia").unwrap();
        assert!(puts[0].1.contains("[!secret]"), "laid back");
        assert!(reader_texts(edit("outra"), &told, &room, "bia").is_err());
        let (room, told) = (of(whole, "ana"), of("a chave", "ana"));
        assert!(reader_texts(edit(whole), &told, &room, "bia").is_err());
    }
}
