// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The painted fog as items of the board (ADR 0121 item 8, step T11a′;
//! DECIDED 2026-11-17 (b), the maintainer: each fog stroke a small item of
//! its own in the board file, grouped under its scene, so that a stroke
//! sends a few hundred bytes, not the scene's node with its walls).
//!
//! **An item** is a drawn element of the board (an entry of the room, an
//! element of the file's `verso.drawing`) that carries
//! `customData.verso.fog` (or its own `verso.fog`):
//!
//! ```json
//! { "of": "<the scene's id>", "n": 12, "op": ["rect", "reveal", x, y, w, h] }
//! ```
//!
//! `of` names the scene (not `scene`: the room's scans for a scene's node
//! look for that word before they parse, and would parse every item —
//! measured 1.2 ms each at the dungeon's 421 items). `op` is one stroke ([`stroke_of`]): `rect`, `poly`, `brush`, or `all`
//! ("cover all", "reveal all"), every place relative to the scene's corner.
//! **Order** is `n`, the game master's window giving each new stroke one
//! more than the scene's highest; equal `n` (two windows at once) are
//! ordered by the item's id, the same everywhere. An item deleted
//! (`isDeleted`, a tombstone of the room, an undo, a rectangle that dropped
//! the strokes it covers) paints nothing. Of an id held twice (the room's
//! versions) the one the room's rule picks counts: the higher `version`, on
//! a tie the lower `versionNonce`.
//!
//! **Never served** (item 14): an item is Gone to every reader who is not
//! the game master, on every path, as a secret drawn element is
//! (`canvas_secret::drawn_is_secret`, `canvas_keys::DRAWN_GONE`): a player is
//! served only the covered squares, on the scene's node ([`served`]).
//!
//! **Fails closed**: an item this build cannot read covers its scene whole,
//! and one that names no scene covers every scene of the board; strokes
//! past [`MOST_NUMBERS`] numbers for a scene (item 15) cover it whole; a
//! `verso.scene.fog` left on a scene's node by T11a (its painted fog, not
//! read any more; the app was not announced, so no migration) starts the
//! scene covered whole.
//!
//! **Light**: a scene's squares are kept ([`made_of`]) with the items they
//! were painted of; a new stroke at the end of the list is laid on a copy
//! of the kept squares, not painted again from the start.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Arc, Mutex};

use serde_json::Value;

use super::{
    MOST_NUMBERS, Made, Rect, SceneFog, Stroke, lay, paint, place_of, rect_of, served, stroke_of,
};

/// The key of an item's fog that names its scene.
pub const OF: &str = "of";

/// A scene's players' picture (Watabou's two pictures, ADR 0121 item 9,
/// T11b): `verso.scene.players`, the path of the picture the players are
/// served, of the same size and placement as the map node's (the game
/// master's, with the secret rooms). Never served to a player (not among
/// `canvas_scene::PUBLIC_SCENE_KEYS`); while it is set the map node is
/// withheld from players, fog or none.
pub const PLAYERS: &str = "players";

/// A scene whose fog was painted (`verso.scene.fogged: true`, written by
/// the game master's window with the scene's first fog item, in the same
/// change). Its items are drawn elements of their own that name the scene,
/// so a copy of the scene's node (a paste, a duplicate, a copy made in
/// another app) leaves them behind: a scene so marked with no live item of
/// its own is covered whole (fails closed; the copy and paste of a scene,
/// 2026-11-19). Never served to a player (not among
/// `canvas_scene::PUBLIC_SCENE_KEYS`).
pub const FOGGED: &str = "fogged";

/// Whether a scene's record says its fog was painted ([`FOGGED`]).
#[must_use]
pub fn painted(scene: &Value) -> bool {
    scene.get(FOGGED).and_then(Value::as_bool) == Some(true)
}

/// Whether the game master has said by fog what players see of the scene
/// `scene` (its record `record`) among `els`: painted, whatever is covered
/// now — with all of it revealed too.
pub fn is_painted<'a>(
    scene: &str,
    record: &Value,
    mut els: impl Iterator<Item = &'a Value>,
) -> bool {
    painted(record)
        || record.get("fog").is_some()
        || els.any(|v| {
            v.get("isDeleted").and_then(Value::as_bool) != Some(true)
                && item_fog(v).and_then(|f| f.get(OF)?.as_str()) == Some(scene)
        })
}

/// The fog an element carries as an item: its `customData.verso.fog`, or
/// its own `verso.fog`.
#[must_use]
pub fn item_fog(v: &Value) -> Option<&Value> {
    v.pointer("/customData/verso/fog")
        .or_else(|| v.pointer("/verso/fog"))
}

/// Whether the element is a fog item (whatever its fog holds).
#[must_use]
pub fn is_item(v: &Value) -> bool {
    item_fog(v).is_some()
}

/// A fog item read: its id, its place in the order, its stroke.
#[derive(Debug, Clone, PartialEq)]
pub struct Item {
    pub id: String,
    pub n: i64,
    pub stroke: Stroke,
}

/// What a scene's items are, read.
#[derive(Debug, Default)]
struct Read {
    items: Vec<Item>,
    numbers: usize,
    /// An item of it this build cannot read.
    bad: bool,
}

fn rank(v: &Value) -> (i64, i64) {
    let n = |k: &str| v.get(k).and_then(Value::as_i64).unwrap_or(0);
    (n("version"), -n("versionNonce"))
}

/// Of two elements of one id, the one the room's rule picks.
fn wins(a: &Value, b: &Value) -> bool {
    let (ra, rb) = (rank(a), rank(b));
    ra > rb || (ra == rb && serde_json::to_vec(a).ok() < serde_json::to_vec(b).ok())
}

/// The file a card names (a node's, or its element's node's).
#[must_use]
pub fn file_of(v: &Value) -> Option<&str> {
    v.pointer("/customData/canvas")
        .unwrap_or(v)
        .get("file")?
        .as_str()
}

/// A scene's record without its painted mark ([`FOGGED`]): what a copy of
/// it made outside the window, before the mark, still holds verbatim.
fn unmarked(scene: &Value) -> Value {
    let mut s = scene.clone();
    if let Some(o) = s.as_object_mut() {
        o.remove(FOGGED);
    }
    s
}

/// The scene a node (or a node's element) is, with its node's `verso.scene`.
fn scene_of(v: &Value) -> Option<&Value> {
    let node = v.pointer("/customData/canvas").unwrap_or(v);
    node.get("verso")?.get("scene")
}

impl super::Fogs {
    /// The fogged scenes among `els` (an element's id and its JSON: a
    /// room's entries, or a file's nodes and drawn elements), seen by no
    /// one: a scene with vision is covered whole (ADR 0121 T12, fails
    /// closed).
    pub fn of<'a>(els: impl Iterator<Item = (&'a str, &'a Value)>) -> Self {
        Self::of_seen(els, &crate::board_vision::Eyes::default())
    }

    /// [`Self::of`] for a viewer whose sight the server worked out
    /// (`eyes`, ADR 0121 T12): a scene with vision is covered where it is
    /// painted and neither in sight nor explored (Status 11, decided
    /// 2026-11-18); its painted fog starts covered, so out of sight only
    /// what the game master painted revealed is shown.
    pub fn of_seen<'a>(
        els: impl Iterator<Item = (&'a str, &'a Value)>,
        eyes: &crate::board_vision::Eyes,
    ) -> Self {
        let mut scenes: Vec<(&str, &Value, &Value)> = Vec::new();
        let mut winners: BTreeMap<&str, &Value> = BTreeMap::new();
        // The live elements' ids (a scene's map named but not there: a copy
        // made outside the window, below), and the file each card names
        // (the players' picture's map withheld by its path).
        let mut live: BTreeSet<&str> = BTreeSet::new();
        let mut files: BTreeMap<&str, &str> = BTreeMap::new();
        // The cards with a crop, any version of them (fails closed).
        let mut crops: BTreeSet<&str> = BTreeSet::new();
        for (id, v) in els {
            if v.get("isDeleted").and_then(Value::as_bool) != Some(true) {
                live.insert(id);
                if let Some(f) = file_of(v) {
                    files.insert(id, f);
                }
                if crate::scene_anchor::has_crop(v) {
                    crops.insert(id);
                }
            }
            if is_item(v) {
                match winners.entry(id) {
                    std::collections::btree_map::Entry::Vacant(e) => {
                        e.insert(v);
                    }
                    std::collections::btree_map::Entry::Occupied(mut e) => {
                        if wins(v, e.get()) {
                            e.insert(v);
                        }
                    }
                }
            } else if let Some(s) = scene_of(v)
                // A scene taken off the board is none, as in the file: with
                // vision it went on covering what stands where it was.
                && !crate::board_sight::is_deleted(v)
            {
                scenes.push((id, v, s));
            }
        }
        // Watabou's two pictures (item 9, T11b): a scene that names a
        // players' picture withholds its map node from every player, and
        // every card that names the same picture file, whatever its id (a
        // copy made outside the window names the original's map, its own
        // map card a new id: the gate of 2026-11-19 (c), B2 b).
        let withheld: Vec<String> = scenes
            .iter()
            .filter(|(_, _, s)| s.get(PLAYERS).is_some())
            .filter_map(|(_, _, s)| s.get("map").and_then(Value::as_str).map(str::to_owned))
            .collect();
        let mut withheld_files: Vec<String> = withheld
            .iter()
            .filter_map(|m| files.get(m.as_str()).map(|f| (*f).to_owned()))
            .collect();
        // A video map (item 9, "As built (a video map)"; the real-app test
        // of 2026-11-21, B1): its node, every card naming the same video and
        // its poster are withheld from every player, fog or none — the
        // video's path never reaches her; her window asks the scene's map
        // of the server (`table_fog_map`).
        let videos: Vec<String> = scenes
            .iter()
            .filter_map(|(_, _, s)| s.get("map").and_then(Value::as_str))
            .filter(|m| files.get(m).is_some_and(|f| crate::video_map::is_video(f)))
            .map(str::to_owned)
            .collect();
        for m in &videos {
            if let Some(f) = files.get(m.as_str()) {
                withheld_files.push((*f).to_owned());
            }
        }
        // A cropped map card (the maintainer's decision of 2026-12-06): its
        // node, and every cropped card of its picture, withheld from every
        // player, fog or none; she is served the crop's part as tiles.
        let cropped: Vec<String> = scenes
            .iter()
            .filter_map(|(_, _, s)| s.get("map").and_then(Value::as_str))
            .filter(|m| crops.contains(m))
            .map(str::to_owned)
            .collect();
        let mut cropped_files: Vec<String> = cropped
            .iter()
            .filter_map(|m| files.get(m.as_str()).map(|f| (*f).to_owned()))
            .collect();
        cropped_files.sort();
        cropped_files.dedup();
        // A video map's poster goes with it.
        let posters: Vec<String> = withheld_files
            .iter()
            .filter(|f| crate::video_map::is_video(f))
            .flat_map(|f| crate::video_map::posters_of(f))
            .collect();
        withheld_files.extend(posters);
        withheld_files.sort();
        withheld_files.dedup();
        let vision = |s: &Value| crate::board_vision::settings_of(s).is_some();
        // A scene whose record names a map that is not on the board: a copy
        // of its node made outside the window (Obsidian gives a pasted node
        // a new id, the record keeps the old one), pasted into another
        // board or cut and pasted (below).
        let dangling = |s: &Value| {
            s.get("map")
                .and_then(Value::as_str)
                .is_some_and(|m| !live.contains(m))
        };
        if winners.is_empty()
            && scenes.iter().all(|(_, _, s)| {
                s.get("fog").is_none() && !vision(s) && !painted(s) && !dangling(s)
            })
        {
            return Self {
                scenes: Vec::new(),
                withheld,
                withheld_files,
                videos,
                cropped,
                cropped_files,
            };
        }
        let mut by_scene: BTreeMap<&str, Read> = BTreeMap::new();
        let mut every = false;
        for (id, v) in winners {
            if v.get("isDeleted").and_then(Value::as_bool) == Some(true) {
                continue;
            }
            let Some(fog) = item_fog(v) else { continue };
            let Some(scene) = fog.get(OF).and_then(Value::as_str) else {
                every = true;
                continue;
            };
            let read = by_scene.entry(scene).or_default();
            match (
                fog.get("n").and_then(Value::as_i64),
                fog.get("op").and_then(stroke_of),
            ) {
                (Some(n), Some((stroke, numbers))) => {
                    read.numbers = read.numbers.saturating_add(numbers);
                    read.items.push(Item {
                        id: id.to_owned(),
                        n,
                        stroke,
                    });
                }
                _ => read.bad = true,
            }
        }
        // A copy made outside the window (Obsidian, an older client) keeps
        // its record verbatim, so it names its original's map: a scene with
        // no item of its own that names the map of another scene with fog
        // items is covered whole (fails closed; the gate of 2026-11-19, B2:
        // a scene painted before its record carried the mark).
        let mut fogged_maps: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
        // The records of the painted scenes with no map, without their
        // mark: a copy of one made outside the window keeps its record
        // verbatim (its walls, teleports, grid), and with no map to name
        // that is what tells it (the gate of 2026-11-19 (c), B2 a).
        let mut fogged_records: Vec<(&str, Value)> = Vec::new();
        for (id, _, s) in &scenes {
            let has = by_scene
                .get(id)
                .is_some_and(|r| !r.items.is_empty() || r.bad);
            if !has {
                continue;
            }
            match s.get("map").and_then(Value::as_str) {
                Some(map) => fogged_maps.entry(map).or_default().push(id),
                None => fogged_records.push((id, unmarked(s))),
            }
        }
        // Items that name a scene not on the board: their scene was cut
        // (and maybe pasted back under a new id) or deleted outside the
        // window. A scene with no map and no item of its own may be that
        // scene pasted back: covered whole (fails closed; the game master
        // uncovers it by painting it, which gives it items of its own).
        let ids: BTreeSet<&str> = scenes
            .iter()
            .map(|(id, _, _)| *id)
            .filter(|id| live.contains(id))
            .collect();
        let stray = by_scene
            .iter()
            .any(|(of, r)| !ids.contains(of) && (!r.items.is_empty() || r.bad));
        let mut out = Vec::new();
        for (id, v, scene) in scenes {
            let Some(p) = place_of(v) else { continue };
            let rect = rect_of(p);
            let read = by_scene.remove(id);
            let start = scene.get("fog");
            let sees = vision(scene);
            let marked = painted(scene);
            let bare = read.as_ref().is_none_or(|r| r.items.is_empty() && !r.bad);
            let map = scene.get("map").and_then(Value::as_str);
            let twin = bare
                && match map {
                    Some(m) => {
                        fogged_maps
                            .get(m)
                            .is_some_and(|ids| ids.iter().any(|o| *o != id))
                            || !live.contains(m)
                    }
                    None => {
                        stray
                            || !fogged_records.is_empty() && {
                                let mine = unmarked(scene);
                                fogged_records.iter().any(|(o, r)| *o != id && *r == mine)
                            }
                    }
                };
            if read.is_none() && start.is_none() && !every && !sees && !marked && !twin {
                continue;
            }
            let mut read = read.unwrap_or_default();
            // A painted scene with no live item of its own: a copy whose
            // items stayed behind (fails closed).
            let orphan = (marked || twin) && read.items.is_empty() && !read.bad;
            let whole = every || read.bad || read.numbers > MOST_NUMBERS || orphan;
            let null = Value::Null;
            // Covered whole: a start that is no served fog (`start_of`). A
            // scene with vision and no start begins covered too: out of
            // sight only what he painted revealed is shown (2026-11-18).
            let start = if whole || (sees && start.is_none()) {
                Some(&null)
            } else {
                start
            };
            if whole {
                read.items.clear();
            }
            read.items.sort_by(|a, b| (a.n, &a.id).cmp(&(b.n, &b.id)));
            let Some(painted) = made_of(id, &rect, start, read.items) else {
                continue;
            };
            let (made, seen) = if sees {
                let seen = crate::board_vision::seen(eyes.scenes.get(id), &painted);
                (Arc::clone(&seen.covered), Some(seen))
            } else {
                (painted, None)
            };
            let s = SceneFog {
                id: id.to_owned(),
                rect,
                corner: [p[0], p[1]],
                map: scene.get("map").and_then(Value::as_str).map(str::to_owned),
                drawn: crate::scene_drawing::is_drawn(scene),
                made,
                seen,
            };
            // The same scene twice (the room's versions of its node): each
            // box tested (fails closed).
            if s.covers() || s.seen.is_some() {
                out.push(s);
            }
        }
        Self {
            scenes: out,
            withheld,
            withheld_files,
            videos,
            cropped,
            cropped_files,
        }
    }

    /// The fogged scenes of a board file: its nodes and its drawn elements.
    #[must_use]
    pub fn of_canvas(canvas: &Value) -> Self {
        Self::of_canvas_seen(canvas, &crate::board_vision::Eyes::default())
    }

    /// [`Self::of_canvas`] for a viewer's `eyes` (ADR 0121 T12).
    #[must_use]
    pub fn of_canvas_seen(canvas: &Value, eyes: &crate::board_vision::Eyes) -> Self {
        let nodes = canvas["nodes"].as_array().into_iter().flatten();
        let drawn = canvas["verso"]["drawing"].as_array().into_iter().flatten();
        Self::of_seen(
            nodes
                .chain(drawn)
                .filter_map(|n| Some((n.get("id")?.as_str()?, n))),
            eyes,
        )
    }
}

/// One scene's squares kept: what they were painted of, and what was made.
struct Kept {
    scene: String,
    at: [u64; 4],
    start: String,
    items: Vec<Item>,
    made: Arc<Made>,
}

/// Scenes painted, kept by their scene, box, start and items: a player's
/// projection is made again on every change of the board, the fog rarely.
static MADE: Mutex<Vec<Kept>> = Mutex::new(Vec::new());
/// How many are kept (each at most 128 KiB of squares and its items).
const KEPT: usize = 32;

/// The squares of the scene `scene` of box `rect`, starting from `start`
/// (its node's `verso.scene.fog`, `start_of`) and painted with `items` in
/// their order; kept, so that the same are painted once, and items that
/// only add strokes at the end of kept ones are laid on a copy of those.
#[must_use]
pub fn made_of(
    scene: &str,
    rect: &Rect,
    start: Option<&Value>,
    items: Vec<Item>,
) -> Option<Arc<Made>> {
    let at = rect.map(f64::to_bits);
    let start_text = start.map_or_else(String::new, Value::to_string);
    let mut from: Option<(usize, Arc<Made>)> = None;
    if let Ok(mut kept) = MADE.lock() {
        let mut best: Option<usize> = None;
        for (i, k) in kept.iter().enumerate() {
            if k.scene != scene || k.at != at || k.start != start_text {
                continue;
            }
            if k.items == items {
                let hit = kept.remove(i);
                let out = Arc::clone(&hit.made);
                kept.push(hit);
                return Some(out);
            }
            let n = k.items.len();
            if n < items.len()
                && k.items[..] == items[..n]
                && best.is_none_or(|b| kept[b].items.len() < n)
            {
                best = Some(i);
            }
        }
        from = best.map(|b| (kept[b].items.len(), Arc::clone(&kept[b].made)));
    }
    let made = match from {
        Some((n, was)) => {
            let ra = was.raster;
            let mut bits = was.bits.clone();
            for it in &items[n..] {
                lay(&mut bits, &ra, &it.stroke);
            }
            let served = served(&ra, &bits);
            Made {
                raster: ra,
                bits,
                served,
            }
        }
        None => {
            let strokes: Vec<&Stroke> = items.iter().map(|i| &i.stroke).collect();
            let (raster, bits) = paint(start, &strokes, rect)?;
            let served = served(&raster, &bits);
            Made {
                raster,
                bits,
                served,
            }
        }
    };
    let made = Arc::new(made);
    if let Ok(mut kept) = MADE.lock() {
        if kept.len() >= KEPT {
            kept.remove(0);
        }
        kept.push(Kept {
            scene: scene.to_owned(),
            at,
            start: start_text,
            items,
            made: Arc::clone(&made),
        });
    }
    Some(made)
}
