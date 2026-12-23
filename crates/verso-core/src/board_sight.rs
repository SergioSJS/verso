// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The player's projection of a board, pure (ADR 0113 section H, step S7;
//! ADR 0121 T0b: moved here from `verso-server`, behaviour unchanged). Entries
//! in, entries out, no IO, no Yjs, no server state. The server's
//! `board_sight` re-exports it and keeps what needs a room: the judging of a
//! player's edit and the laying over of it.
//!
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use serde_json::{Map, Value, json};

/// The board's entries: `id\nversion\nversionNonce` → the element, JSON.
pub type Entries = BTreeMap<String, String>;

/// What a player sees of one element.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Class {
    Open,
    Locked,
    Gone,
}

/// What a player is shown of a room, and what they are not.
#[derive(Debug, Clone, Default)]
pub struct Sight {
    /// The entries shown: the key of an element's entry is the room's.
    pub shown: Entries,
    /// What each element of the room is to the player.
    pub class: BTreeMap<String, Class>,
    /// The groups only secret pins carry.
    pub shut: BTreeSet<String>,
    /// The elements Gone for the fog alone (ADR 0121 T11a, `board_fog`):
    /// what a change of the fog shows or hides, told as a change of the
    /// room, not as a change of what the player may see.
    pub fogged: BTreeSet<String>,
    /// What the viewer sees of the scenes with vision (ADR 0121 T12): the
    /// eyes this sight was made with, so that an edit judged against it
    /// is judged with the same.
    pub eyes: Arc<crate::board_vision::Eyes>,
    /// The fogged scenes as this viewer sees them: where another person's
    /// cursor is told her (`Fogs::shows_cursor`; the real-server round of
    /// 2026-11-20, F2).
    pub fogs: Arc<crate::board_fog::Fogs>,
    /// The tokens this viewer owns (a player's, of a note she moves): she
    /// is served the auras their owner sees (`token_aura`).
    pub owns: BTreeSet<String>,
    /// The boxes of the scenes whose game master's cursor is never told a
    /// player ([`CURSOR`] not on, the default: ADR 0124 I6, DECIDED
    /// 2026-11-21): every scene of the room, whatever she is shown of it.
    pub quiet: Vec<crate::board_fog::Rect>,
}

impl Sight {
    /// Whether the element is one the player does not see as it is: a
    /// locked card or nothing.
    #[must_use]
    pub fn unseen(&self, id: &str) -> bool {
        matches!(self.class.get(id), Some(Class::Locked | Class::Gone))
    }

    /// [`Sight::unseen`] of a room made of a file: an id the room holds no
    /// element of (no window drew it in) is what it is in the file, `disk`.
    /// The room's own word stands where it has one: the file it was made
    /// from is not made again as a token is shown or hidden, and the owner
    /// of one shown since was refused every move of it (2026-12-22).
    #[must_use]
    pub fn unseen_over(&self, id: &str, disk: &BTreeMap<String, Class>) -> bool {
        match self.class.get(id) {
            Some(c) => *c != Class::Open,
            None => matches!(disk.get(id), Some(Class::Locked | Class::Gone)),
        }
    }

    /// Whether the cursor of who runs the board (the game master, a
    /// co-game-master) at the board point `p` may be told this player: not
    /// inside a scene whose switch *Show my cursor to players* is off (the
    /// default; ADR 0124 I6, DECIDED 2026-11-21). Off every scene, and in
    /// a scene with the switch on, the F2 rule alone decides
    /// (`Fogs::shows_cursor`). A ping is no cursor.
    #[must_use]
    pub fn tells_masters_cursor(&self, p: [f64; 2]) -> bool {
        !self
            .quiet
            .iter()
            .any(|r| p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3])
    }
}

/// A scene's switch *Show my cursor to players* (`verso.scene.cursor:
/// true`; ADR 0124 I6, DECIDED 2026-11-21 by the maintainer): off (absent,
/// the default) the server never tells the players the cursor of who runs
/// the board inside the scene; on, it is told where she sees (F2). His
/// alone: not a public key (`canvas_scene`), so no player is served it.
pub const CURSOR: &str = "cursor";

/// Whether a scene (its `verso.scene`) shows its game master's cursor.
#[must_use]
pub fn cursor_shown(scene: &Value) -> bool {
    scene.get(CURSOR) == Some(&Value::Bool(true))
}

/// The boxes of the live scenes among `els` (a room's elements or a file's
/// nodes) whose game master's cursor is not told the players.
fn quiet_of<'a>(els: impl Iterator<Item = &'a Value>) -> Vec<crate::board_fog::Rect> {
    els.filter(|v| !is_deleted(v))
        .filter_map(|v| {
            let scene = node(v)?.get("verso")?.get("scene")?;
            if cursor_shown(scene) {
                return None;
            }
            crate::board_fog::place_of(v).map(crate::board_fog::rect_of)
        })
        .collect()
}

/// The `link` of a card's element: it names nothing on the network.
pub const LINK: &str = "https://verso.invalid/board-node";

pub fn truthy(v: Option<&Value>) -> bool {
    !matches!(v, None | Some(Value::Null | Value::Bool(false)))
}

pub fn at<'a>(v: &'a Value, path: &[&str]) -> Option<&'a Value> {
    path.iter().try_fold(v, |v, k| v.get(*k))
}

/// The canvas node an element carries, if any.
pub fn node(v: &Value) -> Option<&Value> {
    at(v, &["customData", "canvas"]).filter(|n| n.is_object())
}

/// Whether the element is a secret pin: its node is marked
/// `"verso": {"secret": …}` with anything but `false` or `null` (a flag it
/// does not understand counts as set, as the file's projection does).
pub fn is_secret(v: &Value) -> bool {
    // A stroke of a scene's painted fog (ADR 0121 T11a′): never served.
    crate::board_fog::is_item(v)
        || truthy(node(v).and_then(|n| at(n, &["verso", "secret"])))
        || truthy(at(v, &["verso", "secret"]))
        || truthy(at(v, &["customData", "verso", "secret"]))
}

/// Whether the element's JSON, read as the file's projection reads it (every
/// key written twice counted, not only the last), marks a node secret.
pub fn secret_as_the_file_reads_it(json: &str) -> bool {
    use crate::canvas::{Canvas, Json};
    // The flag is a key spelled `secret`, an imported secret door is
    // `dashed`, a fog item's key is `fog` (ADR 0121 T11a′): an element that
    // holds none of the words, and writes no escape that could spell one,
    // is none of them. The parse below (a copy of the whole
    // element) is for the rest.
    if !json.contains("secret")
        && !json.contains("dashed")
        && !json.contains("fog")
        && !json.contains('\\')
    {
        return false;
    }
    let Ok(c) = Canvas::parse(json) else {
        return false;
    };
    if crate::canvas_secret::drawn_is_secret(&c.root) {
        return true;
    }
    let each = |of: &Json, key: &str| -> Vec<Json> {
        match of {
            Json::Object(e) => e
                .iter()
                .filter(|(k, _)| k == key)
                .map(|(_, v)| v.clone())
                .collect(),
            _ => Vec::new(),
        }
    };
    if crate::canvas_secret::node_is_secret(&c.root) {
        return true;
    }
    each(&c.root, "customData").iter().any(|cd| {
        crate::canvas_secret::node_is_secret(cd)
            || each(cd, "canvas")
                .iter()
                .any(crate::canvas_secret::node_is_secret)
    })
}

/// The ids an element names: the ends of an edge, the container and the
/// frame, what an arrow is bound to, what a drawn element lies under.
pub fn refs(v: &Value) -> Vec<&str> {
    fn push<'a>(out: &mut Vec<&'a str>, x: Option<&'a Value>) {
        if let Some(s) = x.and_then(Value::as_str) {
            out.push(s);
        }
    }
    let mut out = Vec::new();
    if let Some(n) = node(v) {
        push(&mut out, n.get("fromNode"));
        push(&mut out, n.get("toNode"));
    }
    push(&mut out, at(v, &["startBinding", "elementId"]));
    push(&mut out, at(v, &["endBinding", "elementId"]));
    push(&mut out, v.get("containerId"));
    push(&mut out, v.get("frameId"));
    push(&mut out, v.get("under"));
    out
}

/// The groups an element is in.
pub fn groups(v: &Value) -> Vec<&str> {
    let mut out = Vec::new();
    for list in [
        node(v).and_then(|n| at(n, &["verso", "groups"])),
        v.get("groupIds"),
    ] {
        if let Some(items) = list.and_then(Value::as_array) {
            out.extend(items.iter().filter_map(Value::as_str));
        }
    }
    out
}

/// Whether the element is a canvas node (a card, a group), not an edge.
pub fn is_node(v: &Value) -> bool {
    node(v)
        .is_some_and(|n| n.get("type").is_some_and(Value::is_string) && n.get("fromNode").is_none())
}

/// The kind of a canvas item an element carries, for its keys: an edge
/// when it names an end, a node otherwise (`canvas_keys`).
pub fn kind_of(canvas: &Value) -> crate::canvas_keys::Kind {
    use crate::canvas_keys::Kind;
    if canvas.get("fromNode").is_some() || canvas.get("toNode").is_some() {
        Kind::Edge
    } else {
        Kind::Node
    }
}

/// An element of a room cut to the keys a player is served: its canvas
/// item's (a scene's to its own allowlist), and its own `verso` and
/// `customData.verso` (`canvas_keys`).
pub fn cut_element(v: &mut Value) {
    cut_element_for(v, false);
}

/// [`cut_element`] for a viewer who may own the token it is (`owner`: its
/// auras' owner's are hers too, `token_aura`).
pub fn cut_element_for(v: &mut Value, owner: bool) {
    use crate::canvas_keys::{Kind, cut_value};
    crate::canvas_over::unstamp(v);
    if let Some(n) = v.pointer_mut("/customData/canvas") {
        crate::canvas_scene::cut_value(n);
        crate::canvas_token::cut_value_for(n, owner);
        let kind = kind_of(n);
        cut_value(kind, n);
    }
    cut_value(Kind::Drawn, v);
}

/// Whether `now`, an element a player sent, brings a key they are not
/// served that `was` (the room's, `None` for a new one) does not hold as
/// it is.
pub fn element_brings(was: Option<&Value>, now: &Value) -> bool {
    use crate::canvas_keys::{Kind, brings_unserved};
    if brings_unserved(Kind::Drawn, was, now) {
        return true;
    }
    match now.pointer("/customData/canvas") {
        Some(n) => brings_unserved(
            kind_of(n),
            was.and_then(|w| w.pointer("/customData/canvas")),
            n,
        ),
        None => false,
    }
}

/// Whether an element of a room is off the board: its tombstone (the room
/// keeps the last version of what was removed, whole).
#[must_use]
pub fn is_deleted(v: &Value) -> bool {
    v.get("isDeleted").and_then(Value::as_bool) == Some(true)
}

/// The latest entry the room holds for `id`, read (of two of one version the
/// lower nonce, as every window settles them): its tombstone too, when it
/// was removed ([`is_deleted`]).
pub fn latest_of(room: &Entries, id: &str) -> Option<Value> {
    room.iter()
        .filter_map(|(k, e)| {
            key_of(k)
                .filter(|(i, _, _)| *i == id)
                .map(|(_, v, n)| ((v, std::cmp::Reverse(n)), e))
        })
        .max_by_key(|(at, _)| *at)
        .and_then(|(_, e)| serde_json::from_str(e).ok())
}

/// The file a card names, if it names one.
pub fn file_of(v: &Value) -> Option<&str> {
    node(v).and_then(|n| n.get("file")).and_then(Value::as_str)
}

/// An entry's key, taken apart: the element's id, its version, its nonce.
pub fn key_of(key: &str) -> Option<(&str, i64, i64)> {
    let mut parts = key.rsplitn(3, '\n');
    let nonce = parts.next()?.parse().ok()?;
    let version = parts.next()?.parse().ok()?;
    let id = parts.next()?;
    Some((id, version, nonce))
}

/// Whether `node` (a node of a board's file, or the one an element carries)
/// is a pin on a map (ADR 0090).
#[must_use]
pub fn is_pin(node: &Value) -> bool {
    node.pointer("/verso/pin") == Some(&Value::Bool(true))
}

/// The locked text card standing for `node`, a card of a file the window it
/// goes to is not told: its id, place and size, the words, and that a pin is
/// a pin (the window draws it as one, with a lock; it was a card with its
/// words cut, 2026-12-22). Nothing else: no name, no path, no room's key, no
/// colour.
#[must_use]
pub fn locked_node(node: &Value, words: &str) -> Value {
    let mut out = json!({
        "id": node["id"], "type": "text",
        "x": node["x"], "y": node["y"], "width": node["width"], "height": node["height"],
        "text": words, "verso": { "locked": true },
    });
    if is_pin(node) {
        out["verso"]["pin"] = json!(true);
    }
    out
}

/// The locked card an element is to a player who does not see `file`: the
/// same id, the same place and size, the words every veiled card has; a
/// pin's still says it is a pin, and its box shows nothing (`locked_node`).
pub fn marker(v: &Value, text: &str, gone: &BTreeSet<String>) -> Value {
    let mut m = Map::new();
    for k in [
        "id",
        "x",
        "y",
        "width",
        "height",
        "angle",
        "opacity",
        "seed",
        "version",
        "versionNonce",
        "index",
        "isDeleted",
    ] {
        if let Some(x) = v.get(k) {
            m.insert(k.to_owned(), x.clone());
        }
    }
    m.insert("type".to_owned(), json!("embeddable"));
    m.insert("link".to_owned(), json!(LINK));
    m.insert("locked".to_owned(), json!(true));
    m.insert("groupIds".to_owned(), json!([]));
    if let Some(f) = v.get("frameId").and_then(Value::as_str)
        && !gone.contains(f)
    {
        m.insert("frameId".to_owned(), json!(f));
    }
    if let Some(b) = bound(v, gone) {
        m.insert("boundElements".to_owned(), b);
    }
    let get = |k: &str| v.get(k).cloned().unwrap_or(Value::Null);
    m.insert(
        "customData".to_owned(),
        json!({ "canvas": {
            "id": get("id"), "type": "text",
            "x": get("x"), "y": get("y"), "width": get("width"), "height": get("height"),
            "text": text,
        } }),
    );
    if node(v).is_some_and(is_pin) {
        m["customData"]["canvas"]["verso"] = json!({ "pin": true });
        m.insert("strokeColor".to_owned(), json!("transparent"));
        m.insert("backgroundColor".to_owned(), json!("transparent"));
    }
    Value::Object(m)
}

/// The element a token is to a player who does not see its note: the
/// locked marker with the token's public face in place of the words
/// (`canvas_token::face_node`).
pub fn face_marker(v: &Value, face: &Map<String, Value>, gone: &BTreeSet<String>) -> Value {
    let mut m = marker(v, "", gone);
    let place = json!({ "id": v.get("id"), "x": v.get("x"), "y": v.get("y"),
        "width": v.get("width"), "height": v.get("height") });
    m["customData"]["canvas"] = crate::canvas_token::face_node(&place, face);
    m
}

/// The face of a token of a file the player does not see; `None` when
/// the element is no such token (`Some(None)`: a token with no face).
fn hidden_face(
    v: &Value,
    lock: &dyn Fn(&str) -> Option<String>,
) -> Option<Option<Map<String, Value>>> {
    let n = node(v)?;
    if !crate::canvas_token::is_token_value(n) {
        return None;
    }
    file_of(v).and_then(lock)?;
    Some(crate::canvas_token::face_value(n))
}

/// The element's `boundElements` without what the player does not see.
pub fn bound(v: &Value, gone: &BTreeSet<String>) -> Option<Value> {
    let list = v.get("boundElements")?.as_array()?;
    Some(Value::Array(
        list.iter()
            .filter(|b| {
                !b.get("id")
                    .and_then(Value::as_str)
                    .is_some_and(|i| gone.contains(i))
            })
            .cloned()
            .collect(),
    ))
}

/// What a player sees of `entries`. `lock` says, of the file a card names,
/// the words its locked card carries when the player does not see it
/// (`None`: they do).
#[must_use]
pub fn see(entries: &Entries, lock: &dyn Fn(&str) -> Option<String>) -> Sight {
    see_as(entries, lock, true, &|_| false, &Arc::default())
}

/// [`see`] for a player who has tokens: a token of a note `own` says is
/// theirs is never hidden by the fog (ADR 0121 item 8, I3).
#[must_use]
pub fn see_own(
    entries: &Entries,
    lock: &dyn Fn(&str) -> Option<String>,
    own: &dyn Fn(&str) -> bool,
) -> Sight {
    see_as(entries, lock, true, own, &Arc::default())
}

/// [`see_own`] for a viewer whose sight of the scenes with vision the
/// server worked out (`eyes`, ADR 0121 T12). With no eyes a scene with
/// vision shows nothing but its node.
#[must_use]
pub fn see_seen(
    entries: &Entries,
    lock: &dyn Fn(&str) -> Option<String>,
    own: &dyn Fn(&str) -> bool,
    eyes: &Arc<crate::board_vision::Eyes>,
) -> Sight {
    see_as(entries, lock, true, own, eyes)
}

/// [`classes_of_own`] for a viewer's `eyes` (as [`see_seen`]).
#[must_use]
pub fn classes_of_seen(
    entries: &Entries,
    lock: &dyn Fn(&str) -> Option<String>,
    own: &dyn Fn(&str) -> bool,
    eyes: &Arc<crate::board_vision::Eyes>,
) -> Sight {
    see_as(entries, lock, false, own, eyes)
}

/// [`classes_of`] for a player who has tokens (as [`see_own`]).
#[must_use]
pub fn classes_of_own(
    entries: &Entries,
    lock: &dyn Fn(&str) -> Option<String>,
    own: &dyn Fn(&str) -> bool,
) -> Sight {
    see_as(entries, lock, false, own, &Arc::default())
}

/// [`see`] for the classes alone (`Sight::class`, `Sight::shut`): the
/// elements' shown text is not made. For a board judged only to say what each
/// id is to the player, as a file's cards are.
#[must_use]
pub fn classes_of(entries: &Entries, lock: &dyn Fn(&str) -> Option<String>) -> Sight {
    see_as(entries, lock, false, &|_| false, &Arc::default())
}

/// Whether the element is a token of a note `own` says is the player's.
fn owned(v: &Value, own: &dyn Fn(&str) -> bool) -> bool {
    node(v).is_some_and(crate::canvas_token::is_token_value) && file_of(v).is_some_and(own)
}

/// What stands in a hidden group by its place (`secret_scene`): a card that
/// names no frame — every card of a file, and in a room one the window has
/// not given its scene yet — and a group, which never names one. A player's
/// own token in a room waits for its frame, as before.
fn stand_in_secret(
    parsed: &[(&str, &str, Arc<Value>)],
    gone: &mut BTreeSet<String>,
    own: &dyn Fn(&str) -> bool,
    over: &BTreeSet<&str>,
) {
    let live = |v: &Value| v.get("isDeleted").and_then(Value::as_bool) != Some(true);
    let group =
        |v: &Value| node(v).and_then(|n| n.get("type")).and_then(Value::as_str) == Some("group");
    let mut boxes = crate::secret_scene::SecretBoxes::default();
    for (_, id, v) in parsed {
        if gone.contains(*id)
            && live(v)
            && group(v)
            && let Some(place) = crate::board_fog::place_of(v)
        {
            boxes.push(place);
        }
    }
    if boxes.is_empty() {
        return;
    }
    for (_, id, v) in parsed {
        if gone.contains(*id) || !live(v) || !is_node(v) || over.contains(id) {
            continue;
        }
        let framed = v.get("frameId");
        let waits = framed.is_some_and(Value::is_string) || (framed.is_some() && owned(v, own));
        if (group(v) || !waits)
            && crate::board_fog::place_of(v).is_some_and(|p| boxes.hold(p, group(v)))
        {
            gone.insert((*id).to_owned());
        }
    }
}

/// What belongs to the ids in `gone`, to a fixed point: what names one, and
/// what lies only in a shut group. A card a player set down over a hidden
/// group (`over`) is not of it, though a window that read the file since
/// gave it that frame.
fn spread(
    parsed: &[(&str, &str, Arc<Value>)],
    gone: &mut BTreeSet<String>,
    shut: &BTreeSet<String>,
    over: &BTreeSet<&str>,
) {
    loop {
        let mut grew = false;
        for (_, id, v) in parsed {
            if gone.contains(*id) {
                continue;
            }
            let frame = v.get("frameId").and_then(Value::as_str);
            let arrow = v.get("type").and_then(Value::as_str) == Some("arrow");
            let free = frame.filter(|_| over.contains(id) && !arrow);
            let touches = refs(v)
                .iter()
                .any(|r| gone.contains(*r) && Some(*r) != free);
            let grouped = groups(v).iter().any(|g| shut.contains(*g));
            if touches || grouped {
                gone.insert((*id).to_owned());
                grew = true;
            }
        }
        if !grew {
            break;
        }
    }
}

/// The map card a scene names (`verso.scene.map`), of a scene's node or of
/// its element in a room.
#[must_use]
pub fn map_of_scene(v: &Value) -> Option<&str> {
    node(v)
        .unwrap_or(v)
        .pointer("/verso/scene/map")
        .and_then(Value::as_str)
}

/// The map cards of the scenes she is served whose picture's file she does
/// not see. Such a card is not shown her locked — the scene was a blank
/// sheet with a lock on it, and nobody was told why (2026-12-22): it is
/// withheld as a fogged map is (Gone, in `Sight::fogged`), and what she has
/// of the map is what the scene's own address answers (`table_fog_tiles`):
/// tiles of what the scene's vision or fog leaves her, or that it has not
/// been shown — never its file nor its name. A secret scene's, or a card
/// that is secret, is not told her at all.
fn hidden_maps(
    parsed: &[(&str, &str, Arc<Value>)],
    gone: &BTreeSet<String>,
    lock: &dyn Fn(&str) -> Option<String>,
) -> Vec<String> {
    let maps: BTreeSet<&str> = parsed
        .iter()
        .filter(|(_, id, _)| !gone.contains(*id))
        .filter_map(|(_, _, v)| map_of_scene(v))
        .collect();
    if maps.is_empty() {
        return Vec::new();
    }
    parsed
        .iter()
        .filter(|(_, id, v)| {
            maps.contains(id)
                && !gone.contains(*id)
                && !node(v).is_some_and(crate::canvas_token::is_token_value)
                && file_of(v).and_then(lock).is_some()
        })
        .map(|(_, id, _)| (*id).to_owned())
        .collect()
}

/// Each element's entry that stands: the latest version, of two of one
/// version the lowest nonce, as every window settles them. The entries it
/// outranks are places and looks the element had: one still in the room, in
/// a square the viewer does not see, hid the element where it stands now (the
/// play test of 2026-12-22: two players who walked apart never saw each
/// other again), and is not told either.
pub(crate) fn winners(
    entries: &Entries,
) -> std::collections::HashMap<&str, (i64, std::cmp::Reverse<i64>)> {
    let mut out = std::collections::HashMap::new();
    for key in entries.keys() {
        if let Some((id, version, nonce)) = key_of(key) {
            let rank = (version, std::cmp::Reverse(nonce));
            let top = out.entry(id).or_insert(rank);
            *top = (*top).max(rank);
        }
    }
    out
}

fn see_as(
    entries: &Entries,
    lock: &dyn Fn(&str) -> Option<String>,
    want_shown: bool,
    own: &dyn Fn(&str) -> bool,
    eyes: &Arc<crate::board_vision::Eyes>,
) -> Sight {
    // Taken apart; an entry that is no element of its key is read as none,
    // and its id is not shown at all (fails closed).
    let mut parsed: Vec<(&str, &str, Arc<Value>)> = Vec::new();
    let mut gone: BTreeSet<String> = BTreeSet::new();
    let mut ids: BTreeSet<String> = BTreeSet::new();
    let wins = winners(entries);
    for (key, json) in entries {
        let Some((id, version, nonce)) = key_of(key) else {
            continue;
        };
        ids.insert(id.to_owned());
        if wins.get(id) != Some(&(version, std::cmp::Reverse(nonce))) {
            continue;
        }
        // A scene's node, the heaviest, is parsed once per text
        // (`scene_cache`).
        match crate::scene_cache::parsed(json) {
            Some(v) if v.is_object() && v.get("id").and_then(Value::as_str) == Some(id) => {
                parsed.push((key, id, v));
            }
            _ => {
                gone.insert(id.to_owned());
            }
        }
    }
    // The secret pins, and the groups only they carry.
    let mut shut: BTreeSet<String> = BTreeSet::new();
    let mut open: BTreeSet<&str> = BTreeSet::new();
    for (key, id, v) in &parsed {
        if is_secret(v) || secret_as_the_file_reads_it(&entries[*key]) {
            gone.insert((*id).to_owned());
            // A pin shuts the groups only it holds; a secret drawn element
            // (a stroke of a drawing, as the import's secret door is) hides
            // itself, not the strokes it moves with.
            if is_node(v) {
                shut.extend(groups(v).into_iter().map(str::to_owned));
            }
        }
    }
    // The players' cards set down over what is hidden (`canvas_over`).
    let over: BTreeSet<&str> = parsed
        .iter()
        .filter(|(key, _, v)| entries[*key].contains("\"over\"") && crate::canvas_over::stands(v))
        .map(|(_, id, _)| *id)
        .collect();
    stand_in_secret(&parsed, &mut gone, own, &over);
    // A token of a file they do not see with no public face: Gone, not
    // Locked (a locked marker would say its place and its size).
    for (_, id, v) in &parsed {
        if is_node(v) && matches!(hidden_face(v, lock), Some(None)) {
            gone.insert((*id).to_owned());
        }
    }
    for (_, id, v) in &parsed {
        if is_node(v) && !gone.contains(*id) {
            open.extend(groups(v));
        }
    }
    shut.retain(|g| !open.contains(g.as_str()));
    // What belongs to them, to a fixed point.
    spread(&parsed, &mut gone, &shut, &over);
    // The fog (ADR 0121 item 8, T11a): what touches a covered square of a
    // scene it lies in, and what belongs to that, to a fixed point again.
    let fogs = crate::board_fog::Fogs::of_seen(parsed.iter().map(|(_, id, v)| (*id, &**v)), eyes);
    let mut fogged = BTreeSet::new();
    // A map whose picture's file she does not see goes with what the fog
    // hides: the scene's address answers for it.
    let unseen_maps = if eyes.no_table {
        Vec::new()
    } else {
        hidden_maps(&parsed, &gone, lock)
    };
    if !fogs.is_empty() || !unseen_maps.is_empty() {
        let before = gone.clone();
        gone.extend(unseen_maps);
        for (_, id, v) in &parsed {
            // An area is drawn over the fog and outside sight (ADR 0121
            // item 3, the maintainer's answer 5 of 2026-11-19): never hidden
            // by them.
            if !gone.contains(*id)
                && !crate::board_area::is_area(v)
                && fogs.hides_but(id, v, owned(v, own), &|s| {
                    over.contains(id) && before.contains(s)
                })
            {
                gone.insert((*id).to_owned());
            }
        }
        spread(&parsed, &mut gone, &shut, &over);
        fogged = gone.difference(&before).cloned().collect();
    }
    // An area is served only with its scene: one whose scene is not shown
    // (a secret scene, one gone, one removed, one the room does not hold) is
    // Gone (fails closed).
    let removed: BTreeSet<&str> = parsed
        .iter()
        .filter(|(_, _, v)| is_deleted(v))
        .map(|(_, id, _)| *id)
        .collect();
    for (_, id, v) in &parsed {
        if crate::board_area::is_area(v)
            && crate::board_area::scene_of(v)
                .is_none_or(|s| !ids.contains(s) || gone.contains(s) || removed.contains(s))
        {
            gone.insert((*id).to_owned());
        }
    }
    let mut sight = Sight {
        shut,
        fogged,
        eyes: Arc::clone(eyes),
        quiet: quiet_of(parsed.iter().map(|(_, _, v)| &**v)),
        ..Sight::default()
    };
    let fogs = Arc::new(fogs);
    sight.fogs = Arc::clone(&fogs);
    // Each token's number on the board, counted over every token of its
    // name, a hidden one too (`token_number`, ADR 0121 Q12 as decided
    // 2026-12-06): what the game master's window shows, so hers says the
    // same. Only for what is shown.
    let numbers = if want_shown {
        crate::token_number::room_numbers(parsed.iter().filter_map(|(key, id, v)| {
            let (_, version, nonce) = key_of(key)?;
            Some((*id, version, nonce, &**v))
        }))
    } else {
        std::collections::HashMap::new()
    };
    // A scene whose grid no longer lies on its map: said to her, who is
    // served no anchor (`scene_anchor::ADRIFT`).
    let live = |id: &str| {
        parsed
            .iter()
            .find(|(_, i, v)| *i == id && !is_deleted(v))
            .map(|(_, _, v)| &**v)
    };
    let adrift = |id: &str| {
        live(id).is_some_and(|s| {
            s.pointer("/customData/canvas/verso/scene").is_some()
                && crate::scene_anchor::adrift(s, map_of_scene(s).and_then(live))
        })
    };
    for id in &ids {
        let class = if gone.contains(id) {
            Class::Gone
        } else {
            Class::Open
        };
        sight.class.insert(id.clone(), class);
    }
    for (key, id, v) in &parsed {
        if gone.contains(*id) {
            continue;
        }
        let locked = file_of(v).and_then(lock);
        if locked.is_some() {
            sight.class.insert((*id).to_owned(), Class::Locked);
        }
        let mine = locked.is_none() && owned(v, own);
        if mine {
            sight.owns.insert((*id).to_owned());
        }
        if !want_shown {
            continue;
        }
        let shown = match locked {
            Some(text) => match hidden_face(v, lock) {
                Some(Some(mut face)) => {
                    if let Some(n) = node(v) {
                        crate::token_number::serve_face(&numbers, n, &mut face);
                    }
                    face_marker(v, &face, &gone)
                }
                _ => marker(v, &text, &gone),
            },
            None => {
                let mut v = clone_but_walls(v);
                if let Some(b) = bound(&v, &gone) {
                    v["boundElements"] = b;
                }
                if over.contains(id)
                    && v.get("frameId")
                        .and_then(Value::as_str)
                        .is_some_and(|f| gone.contains(f))
                {
                    v["frameId"] = Value::Null;
                }
                cut_element_for(&mut v, mine);
                if let Some(n) = v.pointer_mut("/customData/canvas") {
                    crate::token_number::serve(&numbers, n);
                }
                serve_fog(&fogs, &sight.eyes, id, v.pointer_mut("/customData/canvas"));
                if adrift(id) {
                    crate::scene_anchor::serve_adrift(v.pointer_mut("/customData/canvas"));
                }
                v
            }
        };
        sight.shown.insert((*key).to_owned(), shown.to_string());
    }
    sight
}

/// A copy of an element but for a scene's walls and painted fog, which no
/// player is served (`canvas_scene`'s allowlist cuts them anyway): the
/// scene's node is not copied whole to be cut (up to 0.28 MB).
fn clone_but_walls(v: &Value) -> Value {
    fn but(v: &Value, path: &[&str], last: &[&str]) -> Value {
        let Some(o) = v.as_object() else {
            return v.clone();
        };
        let mut out = Map::new();
        for (k, x) in o {
            match path.split_first() {
                Some((head, rest)) if k == head => {
                    out.insert(k.clone(), but(x, rest, last));
                }
                None if last.contains(&k.as_str()) => {}
                _ => {
                    out.insert(k.clone(), x.clone());
                }
            }
        }
        Value::Object(out)
    }
    if v.pointer("/customData/canvas/verso/scene").is_none() {
        return v.clone();
    }
    but(
        v,
        &["customData", "canvas", "verso", "scene"],
        &["walls", "fog"],
    )
}

/// A scene's node, cut, given the fog a player is served of it (ADR 0121
/// item 1: the covered squares, never the strokes), when it has a fog that
/// covers something.
fn serve_fog(
    fogs: &crate::board_fog::Fogs,
    eyes: &crate::board_vision::Eyes,
    id: &str,
    node: Option<&mut Value>,
) {
    let Some(scene) = node
        .and_then(|n| n.pointer_mut("/verso/scene"))
        .and_then(Value::as_object_mut)
    else {
        return;
    };
    let fog = fogs.scenes.iter().find(|s| s.id == id);
    if let Some(f) = fog {
        scene.insert("fog".to_owned(), f.made.served.clone());
        // A shown teleport point only where she is shown the floor (B2).
        f.keep_points(scene);
    }
    // The light she is drawn (ADR 0121 item 11, C of 2026-11-20): in a
    // scene with vision what her sight holds lit; in one without, its lit
    // squares the painted fog leaves her. Never a light.
    let glow = match fog.and_then(|f| f.seen.as_ref()) {
        Some(seen) => seen.glow.clone(),
        None => eyes.glows.get(id).and_then(|g| {
            let (ra, lit) = &**g;
            let mut open = crate::board_fog::Bits::new(ra.cols, ra.rows, true);
            match fog {
                Some(f) if f.made.raster == *ra => open.clear_where(&f.made.bits),
                Some(_) => return None,
                None => {}
            }
            lit.seen_by(&open).map(|x| x.served(ra))
        }),
    };
    if let Some(g) = glow {
        scene.insert("glow".to_owned(), g);
    }
}

/// A pseudo-room of a canvas file: its nodes, edges and drawn elements as
/// the entries [`see`] reads, so that the file's ids are classed by the same
/// rules as the room's.
#[must_use]
pub fn entries_of_canvas(canvas: &Value) -> Entries {
    let mut out = Entries::new();
    let mut put = |v: Value| {
        if let Some(id) = v.get("id").and_then(Value::as_str) {
            out.insert(format!("{id}\n0\n0"), v.to_string());
        }
    };
    for n in canvas["nodes"].as_array().into_iter().flatten() {
        if n.get("id").is_some() {
            put(json!({ "id": n["id"], "type": "embeddable", "customData": { "canvas": n } }));
        }
    }
    for e in canvas["edges"].as_array().into_iter().flatten() {
        if e.get("id").is_some() {
            put(json!({
                "id": e["id"], "type": "arrow", "customData": { "canvas": e },
                "startBinding": { "elementId": e["fromNode"] },
                "endBinding": { "elementId": e["toNode"] },
            }));
        }
    }
    for d in canvas["verso"]["drawing"].as_array().into_iter().flatten() {
        if d.is_object() {
            put(d.clone());
        }
    }
    out
}

/// `canvas`, a board file, as the player sees it: the secret pins and what
/// belongs to them left out, a card of a file they do not see a locked text
/// card. The text of every other node is whole.
#[must_use]
pub fn shape_canvas(canvas: &Value, lock: &dyn Fn(&str) -> Option<String>) -> Value {
    let sight = classes_of(&entries_of_canvas(canvas), lock);
    shape_canvas_seen(canvas, &sight, lock)
}

/// [`shape_canvas`] for a player who has tokens (as [`see_own`]).
#[must_use]
pub fn shape_canvas_own(
    canvas: &Value,
    lock: &dyn Fn(&str) -> Option<String>,
    own: &dyn Fn(&str) -> bool,
) -> Value {
    let sight = classes_of_own(&entries_of_canvas(canvas), lock, own);
    shape_canvas_seen(canvas, &sight, lock)
}

/// [`shape_canvas_own`] for a viewer's `eyes` (ADR 0121 T12).
#[must_use]
pub fn shape_canvas_eyes(
    canvas: &Value,
    lock: &dyn Fn(&str) -> Option<String>,
    own: &dyn Fn(&str) -> bool,
    eyes: &Arc<crate::board_vision::Eyes>,
) -> Value {
    let sight = classes_of_seen(&entries_of_canvas(canvas), lock, own, eyes);
    shape_canvas_seen(canvas, &sight, lock)
}

/// [`shape_canvas`] for a `sight` already made of `canvas`'s own entries
/// (`see(&entries_of_canvas(canvas), lock)`): the board is judged once.
#[must_use]
pub fn shape_canvas_seen(
    canvas: &Value,
    sight: &Sight,
    lock: &dyn Fn(&str) -> Option<String>,
) -> Value {
    let mut out = canvas.clone();
    let class = |v: &Value| {
        v.get("id")
            .and_then(Value::as_str)
            .map_or(Class::Gone, |id| {
                sight.class.get(id).copied().unwrap_or(Class::Gone)
            })
    };
    let fogs = crate::board_fog::Fogs::of_canvas_seen(canvas, &sight.eyes);
    // Each token's number, over every token of the board (`see_as`).
    let numbers = crate::token_number::numbers(canvas["nodes"].as_array().into_iter().flatten());
    // The scenes whose grid no longer lies on their map (`see_as`).
    let live = |id: &str| {
        canvas["nodes"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|n| n.get("id").and_then(Value::as_str) == Some(id))
    };
    if let Some(nodes) = out["nodes"].as_array_mut() {
        let mut kept = Vec::new();
        for n in nodes.drain(..) {
            match class(&n) {
                Class::Gone => {}
                Class::Open => {
                    let mut n = n;
                    let mine = n
                        .get("id")
                        .and_then(Value::as_str)
                        .is_some_and(|id| sight.owns.contains(id));
                    let adrift = crate::canvas_scene::is_scene_value(&n)
                        && crate::scene_anchor::adrift(&n, map_of_scene(&n).and_then(live));
                    crate::canvas_over::unstamp_item(&mut n);
                    crate::canvas_scene::cut_value(&mut n);
                    crate::canvas_token::cut_value_for(&mut n, mine);
                    crate::canvas_keys::cut_value(crate::canvas_keys::Kind::Node, &mut n);
                    crate::token_number::serve(&numbers, &mut n);
                    let id = n.get("id").and_then(Value::as_str).unwrap_or("").to_owned();
                    serve_fog(&fogs, &sight.eyes, &id, Some(&mut n));
                    if adrift {
                        crate::scene_anchor::serve_adrift(Some(&mut n));
                    }
                    kept.push(n);
                }
                Class::Locked => {
                    if crate::canvas_token::is_token_value(&n) {
                        // Locked only with a face (no face: Gone above).
                        if let Some(mut face) = crate::canvas_token::face_value(&n) {
                            crate::token_number::serve_face(&numbers, &n, &mut face);
                            kept.push(crate::canvas_token::face_node(&n, &face));
                        }
                        continue;
                    }
                    let text = n["file"].as_str().and_then(lock).unwrap_or_default();
                    kept.push(locked_node(&n, &text));
                }
            }
        }
        *nodes = kept;
    }
    use crate::canvas_keys::{Kind, cut_value};
    if let Some(Value::Array(items)) = out.get_mut("edges") {
        items.retain(|v| class(v) == Class::Open);
        for e in items.iter_mut() {
            crate::canvas_over::unstamp_item(e);
            cut_value(Kind::Edge, e);
        }
    }
    if let Some(Value::Array(items)) = out.pointer_mut("/verso/drawing") {
        items.retain(|v| class(v) == Class::Open);
        for d in items.iter_mut() {
            crate::canvas_over::unstamp(d);
            cut_value(Kind::Drawn, d);
        }
    }
    keep_public_keys(&mut out);
    out
}

/// `canvas` with only the keys a player may be served: an allowlist
/// (`canvas_secret::PUBLIC_KEYS`, `PUBLIC_VERSO_KEYS`), so that a key it does
/// not name — `verso.walls`, or one a later Verso or a plugin writes — is
/// left out (fails closed). A `verso` that is no object is left out too.
pub fn keep_public_keys(canvas: &mut Value) {
    use crate::canvas_secret::{PUBLIC_KEYS, PUBLIC_VERSO_KEYS};
    let Some(top) = canvas.as_object_mut() else {
        return;
    };
    top.retain(|k, v| PUBLIC_KEYS.contains(&k.as_str()) && (k != "verso" || v.is_object()));
    if let Some(verso) = top.get_mut("verso").and_then(Value::as_object_mut) {
        verso.retain(|k, _| PUBLIC_VERSO_KEYS.contains(&k.as_str()));
    }
}

#[cfg(test)]
mod cursor_tests {
    use super::*;

    /// A scene's frame as the room holds it, at x 0..800, y 0..600.
    fn scene(extra: Value, deleted: bool) -> (String, String) {
        let mut rec = json!({ "version": 1 });
        if let (Some(r), Some(e)) = (rec.as_object_mut(), extra.as_object()) {
            r.extend(e.clone());
        }
        let e = json!({ "id": "s", "type": "frame", "x": 0, "y": 0, "width": 800, "height": 600,
            "isDeleted": deleted, "customData": { "canvas": { "id": "s", "type": "group",
            "x": 0, "y": 0, "width": 800, "height": 600, "verso": { "scene": rec } } } });
        ("s\n1\n1".to_owned(), e.to_string())
    }

    fn told(extra: Value, deleted: bool, p: [f64; 2]) -> bool {
        let entries: Entries = [scene(extra, deleted)].into_iter().collect();
        see(&entries, &|_| None).tells_masters_cursor(p)
    }

    #[test]
    fn the_game_masters_cursor_is_kept_from_a_scene_unless_its_switch_is_on() {
        // ADR 0124 I6, DECIDED 2026-11-21: off (absent) by default.
        assert!(!told(json!({}), false, [100.0, 100.0]));
        assert!(!told(json!({ "cursor": "yes" }), false, [800.0, 600.0]));
        assert!(told(json!({ "cursor": true }), false, [100.0, 100.0]));
        // Off every scene, and a scene deleted: the switch does not speak.
        assert!(told(json!({}), false, [900.0, 100.0]));
        assert!(told(json!({}), true, [100.0, 100.0]));
    }

    /// A scene with its map card, a second card of the same picture off it,
    /// and an edge to the map; `secret` marks the scene's node so.
    fn hidden_map(secret: bool) -> Value {
        json!({ "nodes": [
            { "id": "s", "type": "group", "x": 0, "y": 0, "width": 800, "height": 600,
              "verso": { "secret": secret, "scene": { "version": 1, "map": "m" } } },
            { "id": "m", "type": "file", "file": "zqmapa.png", "x": 0, "y": 0, "width": 800, "height": 600 },
            { "id": "copy", "type": "file", "file": "zqmapa.png", "x": 900, "y": 0, "width": 80, "height": 60 },
            { "id": "lit", "type": "text", "text": "aberto", "x": 100, "y": 100, "width": 80, "height": 60 },
        ], "edges": [{ "id": "e", "fromNode": "lit", "toNode": "m" }] })
    }

    fn lock(f: &str) -> Option<String> {
        (f == "zqmapa.png").then(|| "trancado".to_owned())
    }

    #[test]
    fn a_scenes_map_whose_picture_she_does_not_see_is_withheld_as_a_fogged_one_is() {
        let entries = entries_of_canvas(&hidden_map(false));
        let sight = see(&entries, &lock);
        // As gone for the fog: the scene's address answers (`table_scene_seen`).
        assert_eq!(sight.class["m"], Class::Gone);
        assert!(sight.fogged.contains("m") && sight.fogged.contains("e"));
        // Any other card of it is the locked card it was.
        assert_eq!(sight.class["copy"], Class::Locked);
        assert_eq!(sight.class["s"], Class::Open);
        let all: String = sight.shown.values().map(String::as_str).collect();
        assert!(!all.contains("zqmapa") && all.contains("trancado"), "{all}");
        // Seen, the card is hers, nothing withheld.
        let open = see(&entries, &|_| None);
        assert_eq!(open.class["m"], Class::Open);
        assert!(open.fogged.is_empty());
    }

    #[test]
    fn a_secret_scenes_map_goes_with_it_and_a_window_at_no_table_keeps_its_card() {
        // Not served the scene, she is served nothing that stands in it
        // (`secret_scene`), its map with it, and no tiles of it.
        let sight = see(&entries_of_canvas(&hidden_map(true)), &lock);
        assert_eq!(sight.class["s"], Class::Gone);
        assert_eq!(sight.class["m"], Class::Gone);
        assert!(sight.fogged.is_empty());
        // At no table nothing is served as tiles.
        let eyes = Arc::new(crate::board_vision::Eyes {
            no_table: true,
            ..Default::default()
        });
        let sight = see_seen(
            &entries_of_canvas(&hidden_map(false)),
            &lock,
            &|_| false,
            &eyes,
        );
        assert_eq!(sight.class["m"], Class::Locked);
    }
}
