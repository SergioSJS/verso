// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Secret pins: ADR 0087's projection applied to a board (ADR 0090 item 5,
//! decided 2026-10-14). A node of a `.canvas` marked
//! `"verso": {"secret": true}` is hidden from whoever may only read the
//! board on a UniVerso: the reader is served the board **without** it — and
//! without the edges that touch it and the drawn elements that belong to
//! it — so that no byte of its id, its text, its file, its address or its
//! place ever reaches the reader. In Obsidian, and for whoever holds the
//! file, the node is an ordinary card.
//!
//! One pure function, [`project`]: text in, text out, no IO. It
//!
//! - leaves a board with nothing a reader is not served **as it is, byte
//!   for byte**, so a reader's hash, size and time are the file's;
//! - leaves every other node, edge and drawn element exactly as read (the
//!   file is written back in Obsidian's layout with every token that did
//!   not change kept, `canvas.rs`);
//! - is idempotent: the projection of a projection is itself;
//! - **fails closed**: a board it cannot read as JSON that mentions a
//!   `secret` anywhere is served as an empty board, and a flag it does not
//!   understand (`"secret": "yes"`) counts as set.
//!
//! What is hidden along with a secret node, because it would place it:
//!
//! - the edges whose `fromNode` or `toNode` names it;
//! - the drawn elements (`verso.drawing`) that lie `under` it, that are
//!   bound to it (an arrow's `startBinding`/`endBinding`), that name it as
//!   their container or frame, that are bound text of one of these, or that
//!   carry a group shared **only** with secret nodes. A group that also
//!   holds a node that is not secret — the map a pin is grouped with
//!   (ADR 0090 item 3) — is the map's, not the pin's, and hides nothing.
//!
//! A secret **group** (a scene kept from the players) hides the nodes that
//! stand in it too, by their place (`secret_scene`): the file says nothing
//! else of what a group holds.
//!
//! The index flags the same nodes (`index_split`) so that a reader's
//! search, backlinks and counts do not see a secret pin either.
//!
//! What else a reader is not served (fix of 2026-11-15, ADR 0120 "As
//! built"): the projection is an **allowlist** of the board's keys, not a
//! denylist. A reader is served `nodes`, `edges` and, of the top-level
//! `verso`, only `version`, `drawing` and `background` ([`PUBLIC_KEYS`],
//! [`PUBLIC_VERSO_KEYS`]); any other key — the walls an imported map keeps
//! (`verso.walls`, ADR 0120 item 3, its secret doors named), a key of a
//! later Verso or of a plugin — is left out (fails closed). And a drawn
//! element that is secret itself ([`drawn_is_secret`]: marked
//! `"verso": {"secret": …}` on it or in its `customData`, or the secret door
//! the dungeon import drew before it marked them) is left out with its bound
//! text and what is bound to it; its groups hide nothing else.
//!
//! Of a node's own `verso`, a scene's `verso.scene` (ADR 0121 T1) is served
//! only through the sub-allowlist of `canvas_scene`: its grid, never its
//! map, its drift record nor a key a later step writes (fog, walls, lights);
//! and a token's `verso.token` (ADR 0121 T4) only through `canvas_token`'s:
//! its public face, never a key a later step writes there.
//!
//! And of every node, edge and drawn element only the keys the inventory
//! of `canvas_keys` classes (ADR 0121 T0's second half, decided
//! 2026-11-16): a key of its `verso` the inventory does not list, and a key
//! of a node or an edge outside `verso` that JSON Canvas does not define
//! (another program's data on a card), are left out (fails closed). The
//! player's projection in the server (`board_sight`) cuts by the same
//! lists.

use std::borrow::Cow;
use std::collections::BTreeSet;

use crate::canvas::{Canvas, Json};

/// The board a reader is served when the file cannot be read and may hold
/// a secret.
const EMPTY: &str = "{\"nodes\":[],\"edges\":[]}\n";

/// Whether `value` is a `verso` object that marks its owner secret: a
/// `secret` key holding anything but `false` or `null`.
fn flags_secret(verso: &Json) -> bool {
    match verso {
        Json::Object(entries) => entries
            .iter()
            .any(|(k, v)| k == "secret" && !matches!(v, Json::Bool(false) | Json::Null)),
        _ => false,
    }
}

/// Every value of `key` in the object `of`, a key written twice included
/// (`JSON.parse` keeps the last; a flag in the first is not trusted away).
fn all<'a>(of: &'a Json, key: &'a str) -> impl Iterator<Item = &'a Json> {
    let entries: &[(String, Json)] = match of {
        Json::Object(e) => e,
        _ => &[],
    };
    entries
        .iter()
        .filter(move |(k, _)| k == key)
        .map(|(_, v)| v)
}

/// Whether the node is marked secret.
#[must_use]
pub fn node_is_secret(node: &Json) -> bool {
    all(node, "verso").any(flags_secret)
}

/// A node's place, `[x, y, width, height]`; none without an `x` and a `y`.
fn place_of(node: &Json) -> Option<[f64; 4]> {
    let at = |key: &str| match all(node, key).last() {
        Some(Json::Number(n)) => n.parse::<f64>().ok(),
        _ => None,
    };
    let size = |key: &str| at(key).unwrap_or(0.0);
    Some([at("x")?, at("y")?, size("width"), size("height")])
}

fn is_group(node: &Json) -> bool {
    all(node, "type").any(|t| t.as_str() == Some("group"))
}

/// The boxes of the secret groups among `nodes`.
fn boxes_of(nodes: &[&Json]) -> crate::secret_scene::SecretBoxes {
    let mut out = crate::secret_scene::SecretBoxes::default();
    for n in nodes {
        if is_group(n)
            && node_is_secret(n)
            && let Some(place) = place_of(n)
        {
            out.push(place);
        }
    }
    out
}

/// Whether the node is hidden: marked secret, or standing in a secret group.
fn node_is_hidden(node: &Json, boxes: &crate::secret_scene::SecretBoxes) -> bool {
    node_is_secret(node)
        || (!boxes.is_empty()
            && place_of(node).is_some_and(|p| boxes.hold(p, is_group(node)))
            && !crate::canvas_over::stands_in_file(node))
}

/// The top-level keys of a board a reader is served (the rest is left out).
pub const PUBLIC_KEYS: [&str; 3] = ["nodes", "edges", "verso"];

/// The keys of a board's top-level `verso` a reader is served: the version
/// of the key, the drawing (cut as the module says) and the board's
/// background. Not `walls` (ADR 0120 item 3: an imported map's walls and
/// doors, secret ones named), nor any key this build does not know.
pub const PUBLIC_VERSO_KEYS: [&str; 3] = ["version", "drawing", "background"];

/// Whether `n`, a JSON number, is `want`.
fn number_is(n: &Json, want: f64) -> bool {
    matches!(n, Json::Number(s) if s.parse::<f64>().is_ok_and(|x| (x - want).abs() < 1e-9))
}

/// Whether the drawn element is the secret door the dungeon import of ADR
/// 0120 drew before it marked its secret doors (0.9.0-beta.2 and before):
/// a line, dashed, of stroke 3 — a width Excalidraw's own menu never gives
/// (1, 2, 4), so the import is the only one that draws it. Read the way
/// [`all`] reads: any value of a key written twice counts (fails closed).
fn imported_secret_door(element: &Json) -> bool {
    let is = |key: &str, want: &str| all(element, key).any(|v| v.as_str() == Some(want));
    is("type", "line")
        && is("strokeStyle", "dashed")
        && all(element, "strokeWidth").any(|w| number_is(w, 3.0))
}

/// Whether a drawn element of the board is secret itself: marked
/// `"verso": {"secret": …}` on it, or in its `customData` (where Excalidraw
/// keeps what is not its own, and where the dungeon import marks a secret
/// door), or the secret door an earlier import drew unmarked; or a stroke of
/// a scene's painted fog ([`drawn_is_fog`]), never served.
#[must_use]
pub fn drawn_is_secret(element: &Json) -> bool {
    node_is_secret(element)
        || all(element, "customData")
            .any(|cd| node_is_secret(cd) || all(cd, "canvas").any(node_is_secret))
        || imported_secret_door(element)
        || drawn_is_fog(element)
}

/// Whether a drawn element is a fog item (ADR 0121 T11a′,
/// `board_fog_items.rs`): a `fog` key in its `verso` or its
/// `customData.verso`, whatever it holds — read the way [`all`] reads, any
/// value of a key written twice counting (fails closed).
#[must_use]
pub fn drawn_is_fog(element: &Json) -> bool {
    let fog = |verso: &Json| all(verso, "fog").next().is_some();
    all(element, "verso").any(fog) || all(element, "customData").any(|cd| all(cd, "verso").any(fog))
}

/// Whether the root holds a key a reader is not served: outside
/// [`PUBLIC_KEYS`], a `verso` that is no object, or a key of `verso`
/// outside [`PUBLIC_VERSO_KEYS`].
fn holds_unserved_key(root: &Json) -> bool {
    let Json::Object(entries) = root else {
        return false;
    };
    entries.iter().any(|(k, v)| {
        !PUBLIC_KEYS.contains(&k.as_str())
            || (k == "verso"
                && match v {
                    Json::Object(inner) => inner
                        .iter()
                        .any(|(ik, _)| !PUBLIC_VERSO_KEYS.contains(&ik.as_str())),
                    _ => true,
                })
    })
}

/// The drawn elements of every `verso.drawing` of the root (a key written
/// twice included).
fn drawn_of(root: &Json) -> Vec<&Json> {
    let mut out = Vec::new();
    for verso in all(root, "verso") {
        for list in all(verso, "drawing") {
            if let Json::Array(items) = list {
                out.extend(items.iter());
            }
        }
    }
    out
}

/// The secret callouts of a text node's `text`: none for any other node.
/// A node's text is Markdown, so the note's projection applies to it as it
/// stands (`verso_dialect::Secrets`); a file node's note is served by its
/// own path, projected on its own.
#[must_use]
pub fn text_secrets(node: &Json) -> verso_dialect::Secrets {
    if node.get("type").and_then(Json::as_str) != Some("text") {
        return verso_dialect::Secrets::default();
    }
    all(node, "text")
        .filter_map(Json::as_str)
        .map(verso_dialect::Secrets::of)
        .find(|s| !s.is_empty())
        .unwrap_or_default()
}

fn id_of(node: &Json) -> Option<&str> {
    node.get("id").and_then(Json::as_str)
}

fn groups_of(item: &Json) -> Vec<&str> {
    let mut out = Vec::new();
    for verso in all(item, "verso") {
        for list in all(verso, "groups") {
            if let Json::Array(items) = list {
                out.extend(items.iter().filter_map(Json::as_str));
            }
        }
    }
    out
}

/// The nodes of every `nodes` array of the root (a key written twice
/// included).
fn nodes_of(root: &Json) -> Vec<&Json> {
    let mut out = Vec::new();
    for list in all(root, "nodes") {
        if let Json::Array(items) = list {
            out.extend(items.iter());
        }
    }
    out
}

/// The edges of every `edges` array of the root (a key written twice
/// included).
fn edges_of(root: &Json) -> Vec<&Json> {
    let mut out = Vec::new();
    for list in all(root, "edges") {
        if let Json::Array(items) = list {
            out.extend(items.iter());
        }
    }
    out
}

/// What a canvas hides from a reader.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct Hidden {
    /// The ids of the secret nodes, those in a secret group with them.
    pub nodes: BTreeSet<String>,
    /// The boxes of the secret groups.
    pub boxes: crate::secret_scene::SecretBoxes,
    /// Whether some secret node has no id to name it by.
    pub anonymous: bool,
    /// The groups only secret nodes carry.
    pub groups: BTreeSet<String>,
    /// Whether some text node that is not secret holds a `> [!secret]`
    /// callout: a Markdown card on a board is a Markdown card (ADR 0087,
    /// decided 2026-10-15), so a reader is served the card's text as a
    /// note's projection.
    pub texts: bool,
    /// Whether the board holds a key a reader is not served (the module's
    /// allowlist): `verso.walls`, any key this build does not know — at the
    /// top, or on a node, an edge or a drawn element (`canvas_keys`) — or a
    /// scene's key outside its own (`canvas_scene`).
    pub keys: bool,
    /// Whether some drawn element is secret itself ([`drawn_is_secret`]).
    pub drawn: bool,
    /// The nodes, edges and drawn elements a reader is not served for the
    /// fog (ADR 0121 T11a, `board_fog`: what touches a covered square of a
    /// scene it lies in, and what belongs to that).
    pub fogged: BTreeSet<String>,
    /// The fog each fogged scene is served as, by the scene's id: its
    /// covered squares, never its strokes.
    pub fog_served: Vec<(String, String)>,
    /// The shown teleport points each fogged scene keeps, by the scene's
    /// id: those whose square the reader is shown (ADR 0121 item 21; the
    /// gate of 2026-11-18, B2). A point of a fogged scene not listed is
    /// left out.
    pub fog_points: Vec<(String, BTreeSet<String>)>,
    /// The board writes a key twice and holds a fog: it is served as an
    /// empty board (the fog read one way could be another the other way).
    pub fog_unreadable: bool,
}

impl Hidden {
    /// Whether nothing is hidden.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.nodes.is_empty()
            && !self.anonymous
            && !self.texts
            && !self.keys
            && !self.drawn
            && self.fogged.is_empty()
            && self.fog_served.is_empty()
            && !self.fog_unreadable
    }
}

/// What the root of a canvas hides.
#[must_use]
pub fn hidden_of(root: &Json) -> Hidden {
    hidden_of_own(root, &|_| false)
}

/// [`hidden_of`] for a player who has tokens: a token of a note `own` says
/// is theirs is never hidden by the fog (ADR 0121 item 8, I3), as
/// `board_sight::see_own` judges it.
#[must_use]
pub fn hidden_of_own(root: &Json, own: &dyn Fn(&str) -> bool) -> Hidden {
    let nodes = nodes_of(root);
    let mut hidden = Hidden::default();
    let mut open: BTreeSet<&str> = BTreeSet::new();
    let mut shut: BTreeSet<&str> = BTreeSet::new();
    hidden.boxes = boxes_of(&nodes);
    for node in &nodes {
        let secret = node_is_hidden(node, &hidden.boxes);
        if !secret && !text_secrets(node).is_empty() {
            hidden.texts = true;
        }
        if secret {
            match id_of(node) {
                Some(id) => {
                    hidden.nodes.insert(id.to_owned());
                }
                None => hidden.anonymous = true,
            }
        }
        for g in groups_of(node) {
            if secret {
                shut.insert(g);
            } else {
                open.insert(g);
            }
        }
    }
    hidden.groups = shut.difference(&open).map(|g| (*g).to_owned()).collect();
    // A scene's keys (ADR 0121 T1) are cut to their own allowlist.
    let scenes = nodes
        .iter()
        .any(|n| crate::canvas_scene::needs_cut(n) || crate::canvas_token::needs_cut(n));
    // Of every node, edge and drawn element, the inventory's keys alone.
    use crate::canvas_keys::{Kind, needs_cut};
    let items = nodes.iter().any(|n| needs_cut(Kind::Node, n))
        || edges_of(root).into_iter().any(|e| needs_cut(Kind::Edge, e))
        || drawn_of(root)
            .into_iter()
            .any(|d| needs_cut(Kind::Drawn, d));
    // A token whose number on the board (`token_number`, counted over every
    // token of its name) is not the one written: the projection gives it.
    let numbers = crate::token_number::json_numbers(nodes.iter().copied());
    let unnumbered = nodes
        .iter()
        .any(|n| !crate::token_number::json_carries(&numbers, n));
    hidden.keys = holds_unserved_key(root) || scenes || items || unnumbered;
    hidden.drawn = drawn_of(root).into_iter().any(drawn_is_secret);
    fog_of(root, &mut hidden, own);
    hidden
}

/// A string's value.
fn text(j: &Json) -> Option<&str> {
    match j {
        Json::String(s) => Some(s.value.as_str()),
        _ => None,
    }
}

/// What the fog hides of `root` (ADR 0121 T11a): read by the player's
/// projection itself (`board_sight`, the fog's one reading), only when some
/// scene holds one.
fn fog_of(root: &Json, hidden: &mut Hidden, own: &dyn Fn(&str) -> bool) {
    // A scene naming a map that is not on the board: a copy of its node
    // made outside the window, covered whole (`board_fog::Fogs::of`).
    let nodes = nodes_of(root);
    let dangling = || {
        let ids: std::collections::BTreeSet<&str> = nodes
            .iter()
            .filter_map(|n| all(n, "id").next().and_then(text))
            .collect();
        nodes.iter().any(|n| {
            all(n, "verso").any(|v| {
                all(v, "scene").any(|s| all(s, "map").filter_map(text).any(|m| !ids.contains(m)))
            })
        })
    };
    let holds_fog = nodes.iter().any(|n| {
        all(n, "verso").any(|v| {
            // A scene with vision (ADR 0121 T12) is a fogged one: a reader
            // has no token, so it is covered whole but its node.
            all(v, "scene").any(|s| {
                all(s, "fog").next().is_some()
                    || all(s, "fogged").next().is_some()
                    || all(s, "players").next().is_some()
                    || all(s, "vision").next().is_some()
            })
        })
    }) || drawn_of(root).into_iter().any(drawn_is_fog)
        || dangling()
        || cropped_map(&nodes);
    if !holds_fog {
        return;
    }
    if root.writes_a_key_twice() {
        hidden.fog_unreadable = true;
        return;
    }
    let Ok(value) = serde_json::from_str::<serde_json::Value>(&crate::canvas::write_value(root, 0))
    else {
        hidden.fog_unreadable = true;
        return;
    };
    let sight = crate::board_sight::classes_of_own(
        &crate::board_sight::entries_of_canvas(&value),
        &|_| None,
        own,
    );
    hidden.fogged = sight.fogged;
    let fogs = crate::board_fog::Fogs::of_canvas(&value);
    for f in &fogs.scenes {
        let served = f.made.served.to_string();
        hidden.fog_served.push((f.id.clone(), served));
        let points = value["nodes"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|n| n.get("id").and_then(serde_json::Value::as_str) == Some(f.id.as_str()))
            .filter_map(|n| n.pointer("/verso/scene/teleports")?.as_array())
            .flatten()
            .filter(|p| f.point_kept(p))
            .filter_map(|p| p.get("id")?.as_str().map(str::to_owned))
            .collect();
        hidden.fog_points.push((f.id.clone(), points));
    }
}

/// Whether a scene names a map card that carries a crop (`verso.crop`):
/// such a card is withheld from a reader as a fogged map is (the
/// maintainer's decision of 2026-12-06, `board_fog::Fogs::cropped`), so the
/// projection is read whole.
fn cropped_map(nodes: &[&Json]) -> bool {
    let maps: std::collections::BTreeSet<&str> = nodes
        .iter()
        .flat_map(|n| all(n, "verso"))
        .flat_map(|v| all(v, "scene"))
        .flat_map(|s| all(s, "map"))
        .filter_map(text)
        .collect();
    !maps.is_empty()
        && nodes.iter().any(|n| {
            all(n, "id").filter_map(text).any(|id| maps.contains(id))
                && all(n, "verso").any(|v| all(v, "crop").any(|c| !matches!(c, Json::Null)))
        })
}

/// A scene node's `verso.scene` given a key made for who reads it (the fog
/// it is served, `served`).
fn put_in_scene(node: &mut Json, key: &str, served: &Json) {
    let Json::Object(fields) = node else { return };
    for (k, verso) in fields.iter_mut() {
        if k != "verso" {
            continue;
        }
        let Json::Object(inner) = verso else { continue };
        for (k, scene) in inner.iter_mut() {
            if let (true, Json::Object(parts)) = (k == "scene", scene) {
                parts.retain(|(k, _)| k != key);
                parts.push((key.to_owned(), served.clone()));
            }
        }
    }
}

/// Whether the drawn element is bound to a secret node, lies under one,
/// or shares a group only secret nodes hold.
fn drawn_is_hidden(element: &Json, hidden: &Hidden) -> bool {
    let named = |key: &str| {
        all(element, key)
            .filter_map(Json::as_str)
            .any(|id| hidden.nodes.contains(id))
    };
    if named("under") || named("containerId") || named("frameId") {
        return true;
    }
    for binding in ["startBinding", "endBinding"] {
        if all(element, binding).any(|b| {
            all(b, "elementId")
                .filter_map(Json::as_str)
                .any(|id| hidden.nodes.contains(id))
        }) {
            return true;
        }
    }
    all(element, "groupIds").any(|list| match list {
        Json::Array(items) => items
            .iter()
            .filter_map(Json::as_str)
            .any(|g| hidden.groups.contains(g)),
        _ => false,
    })
}

/// The drawn elements to hide: those [`drawn_is_hidden`] names, the secret
/// ones ([`drawn_is_secret`]), and — to a fixed point — the bound text and
/// members of what is hidden, and what is bound to it.
fn hidden_drawing(drawing: &[Json], hidden: &Hidden) -> Vec<bool> {
    let mut gone: Vec<bool> = drawing
        .iter()
        .map(|e| {
            drawn_is_hidden(e, hidden)
                || drawn_is_secret(e)
                || id_of(e).is_some_and(|id| hidden.fogged.contains(id))
        })
        .collect();
    loop {
        let ids: BTreeSet<&str> = drawing
            .iter()
            .zip(&gone)
            .filter(|(_, g)| **g)
            .filter_map(|(e, _)| id_of(e))
            .collect();
        let mut changed = false;
        for (i, e) in drawing.iter().enumerate() {
            if gone[i] {
                continue;
            }
            let by = |key: &str| {
                all(e, key)
                    .filter_map(Json::as_str)
                    .any(|id| ids.contains(id))
            };
            let bound = ["startBinding", "endBinding"].iter().any(|b| {
                all(e, b).any(|b| {
                    all(b, "elementId")
                        .filter_map(Json::as_str)
                        .any(|id| ids.contains(id))
                })
            });
            if by("containerId") || by("frameId") || by("under") || bound {
                gone[i] = true;
                changed = true;
            }
        }
        if !changed {
            return gone;
        }
    }
}

/// A text node's `text` as a note's projection has it. A card whose text
/// is all secret stays, empty, with its place and its edges: a wholly
/// secret note is served the same way (an empty note that exists), and
/// removing the card instead would show the edges that ended at it
/// ending nowhere, which says more.
fn project_text(node: &mut Json) {
    if node.get("type").and_then(Json::as_str) != Some("text") {
        return;
    }
    let Json::Object(entries) = node else {
        return;
    };
    for (key, value) in entries.iter_mut() {
        if key != "text" {
            continue;
        }
        if let Json::String(s) = value {
            let secrets = verso_dialect::Secrets::of(&s.value);
            if !secrets.is_empty() {
                let projected = secrets.project(&s.value).into_owned();
                *value = Json::String(crate::canvas::Str::new(projected));
            }
        }
    }
}

/// `root` without the secret nodes and what belongs to them, and without
/// the keys a reader is not served.
fn project_root(root: &mut Json, hidden: &Hidden) {
    let Json::Object(entries) = root else {
        return;
    };
    entries.retain(|(k, v)| {
        PUBLIC_KEYS.contains(&k.as_str()) && (k != "verso" || matches!(v, Json::Object(_)))
    });
    for (key, value) in entries.iter_mut() {
        match (key.as_str(), value) {
            ("nodes", Json::Array(items)) => {
                // Each token's number, over every token of the board, a
                // hidden one too (`token_number`, decided 2026-12-06).
                let numbers = crate::token_number::json_numbers(items.iter());
                let adrift = crate::scene_anchor::adrift_in_file(items);
                items.retain(|n| {
                    !node_is_hidden(n, &hidden.boxes)
                        && !id_of(n).is_some_and(|id| hidden.fogged.contains(id))
                });
                for node in items.iter_mut() {
                    crate::canvas_over::unstamp_in_file(node);
                    project_text(node);
                    crate::canvas_scene::cut(node);
                    if id_of(node).is_some_and(|id| adrift.contains(id)) {
                        put_in_scene(node, crate::scene_anchor::ADRIFT, &Json::Bool(true));
                    }
                    if let Some(served) = id_of(node)
                        .and_then(|id| hidden.fog_served.iter().find(|(s, _)| s == id))
                        .and_then(|(_, f)| Canvas::parse(f).ok())
                    {
                        put_in_scene(node, "fog", &served.root);
                    }
                    if let Some((_, kept)) =
                        id_of(node).and_then(|id| hidden.fog_points.iter().find(|(s, _)| s == id))
                    {
                        crate::canvas_scene::keep_points(node, &|p| kept.contains(p));
                    }
                    crate::canvas_token::cut(node);
                    crate::canvas_keys::cut(crate::canvas_keys::Kind::Node, node);
                    crate::token_number::json_serve(&numbers, node);
                }
            }
            ("edges", Json::Array(items)) => {
                items.retain(|e| {
                    let touches = |side: &str| {
                        all(e, side)
                            .filter_map(Json::as_str)
                            .any(|id| hidden.nodes.contains(id))
                    };
                    // An edge marked secret itself is left out, as a
                    // player's projection leaves it (fail closed).
                    !(node_is_secret(e)
                        || touches("fromNode")
                        || touches("toNode")
                        || id_of(e).is_some_and(|id| hidden.fogged.contains(id)))
                });
                for edge in items.iter_mut() {
                    crate::canvas_over::unstamp_in_file(edge);
                    crate::canvas_keys::cut(crate::canvas_keys::Kind::Edge, edge);
                }
            }
            ("verso", Json::Object(inner)) => {
                inner.retain(|(k, _)| PUBLIC_VERSO_KEYS.contains(&k.as_str()));
                for (k, v) in inner.iter_mut() {
                    if k != "drawing" {
                        continue;
                    }
                    if let Json::Array(drawing) = v {
                        let gone = hidden_drawing(drawing, hidden);
                        let mut at = 0;
                        drawing.retain(|_| {
                            let keep = !gone[at];
                            at += 1;
                            keep
                        });
                        for element in drawing.iter_mut() {
                            crate::canvas_over::unstamp_drawn_in_file(element);
                            crate::canvas_keys::cut(crate::canvas_keys::Kind::Drawn, element);
                        }
                    }
                }
            }
            _ => {}
        }
    }
}

impl Canvas {
    /// What this canvas hides from a reader.
    #[must_use]
    pub fn hidden(&self) -> Hidden {
        hidden_of(&self.root)
    }

    /// The canvas as a reader is served it: without its secret nodes and
    /// what belongs to them. Unchanged when it has none.
    #[must_use]
    pub fn projected(&self) -> Self {
        self.projected_own(&|_| false)
    }

    /// [`Self::projected`] for a player who has tokens (as
    /// [`hidden_of_own`]): their own tokens stay, whatever the fog.
    #[must_use]
    pub fn projected_own(&self, own: &dyn Fn(&str) -> bool) -> Self {
        let hidden = hidden_of_own(&self.root, own);
        if hidden.is_empty() {
            return self.clone();
        }
        if hidden.fog_unreadable
            && let Ok(empty) = Canvas::parse(EMPTY)
        {
            return empty;
        }
        let mut root = self.root.clone();
        project_root(&mut root, &hidden);
        Self {
            root,
            trailing: self.trailing.clone(),
        }
    }
}

/// Whether an unreadable canvas may hold a secret: it names one. A word
/// is enough; the cost of a false alarm is a reader seeing an empty board
/// where there was a board nobody could read.
fn may_hold_secret(text: &str) -> bool {
    text.to_ascii_lowercase().contains("secret")
}

/// `text`, a `.canvas` file, as a UniVerso serves a reader (see the
/// module's documentation): the text itself when the board holds nothing
/// a reader is not served.
#[must_use]
pub fn project(text: &str) -> Cow<'_, str> {
    project_own(text, &|_| false)
}

/// [`project`] for a player who has tokens: a token of a note `own` says is
/// theirs is never hidden by the fog (ADR 0121 item 8, I3).
#[must_use]
pub fn project_own<'t>(text: &'t str, own: &dyn Fn(&str) -> bool) -> Cow<'t, str> {
    match Canvas::parse(text) {
        Ok(canvas) => {
            if hidden_of_own(&canvas.root, own).is_empty() {
                Cow::Borrowed(text)
            } else {
                Cow::Owned(canvas.projected_own(own).write())
            }
        }
        Err(_) if may_hold_secret(text) => Cow::Borrowed(EMPTY),
        Err(_) => Cow::Borrowed(text),
    }
}

/// Whether the board `text` holds a secret node (or may, being unreadable).
#[must_use]
pub fn has_secret(text: &str) -> bool {
    match Canvas::parse(text) {
        Ok(canvas) => !canvas.hidden().is_empty(),
        Err(_) => may_hold_secret(text),
    }
}

/// What the index keeps of a board with secret nodes (ADR 0087 item 6,
/// applied to ADR 0090 item 5): the text a reader's search may find it
/// by, the text it may not, and the nodes whose links a reader does not
/// have.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IndexSplit {
    /// The board's searchable text as a reader's projection holds it.
    pub public: String,
    /// The searchable text of what the projection took out.
    pub secret: String,
    /// The positions, in [`Canvas::nodes`], of the secret nodes.
    pub nodes: BTreeSet<usize>,
    /// What a reader is served: its length and FNV-1a hash.
    pub served: (usize, u64),
    /// The lines (1-based, first and last) the secret nodes take in the
    /// file, so a reader's line numbers are the projection's, not the
    /// file's: a count that included them would say how many there are.
    pub lines: Vec<(u32, u32)>,
}

/// The split of `text`; `None` when it holds nothing a reader is not
/// served (and when it cannot be read, which the index holds as empty).
#[must_use]
pub fn index_split(text: &str) -> Option<IndexSplit> {
    let canvas = Canvas::parse(text).ok()?;
    let hidden = canvas.hidden();
    if hidden.is_empty() {
        return None;
    }
    let shown = canvas.projected();
    let served = shown.write();
    let nodes = canvas
        .nodes()
        .iter()
        .enumerate()
        .filter(|(_, n)| {
            node_is_hidden(n, &hidden.boxes)
                || id_of(n).is_some_and(|id| hidden.fogged.contains(id))
        })
        .map(|(i, _)| i)
        .collect();
    let whole = canvas.searchable_text();
    let public = shown.searchable_text();
    // What the projection took out: the lines of the whole not in the
    // public text, once each as many times as they are gone.
    let mut left: Vec<&str> = public.lines().collect();
    let mut gone = String::new();
    for line in whole.lines() {
        if let Some(at) = left.iter().position(|l| *l == line) {
            left.swap_remove(at);
        } else {
            gone.push_str(line);
            gone.push('\n');
        }
    }
    let lines = secret_lines(text, &canvas, &nodes);
    Some(IndexSplit {
        public,
        secret: gone,
        nodes,
        served: (served.len(), crate::reader::fnv(served.as_bytes())),
        lines,
    })
}

/// The first string field a node holds at its own level, where it is
/// written: a point inside the node's object.
fn point_in(node: &Json) -> Option<usize> {
    match node {
        Json::Object(entries) => entries.iter().find_map(|(_, v)| match v {
            Json::String(s) => s.at,
            _ => None,
        }),
        _ => None,
    }
}

/// The lines of `text` taken by the objects of the secret nodes at
/// `secret` (positions in `canvas.nodes()`), merged. One pass over the
/// text, tracking the objects it opens, skipping strings.
fn secret_lines(text: &str, canvas: &Canvas, secret: &BTreeSet<usize>) -> Vec<(u32, u32)> {
    let points: BTreeSet<usize> = canvas
        .nodes()
        .iter()
        .enumerate()
        .filter(|(i, _)| secret.contains(i))
        .filter_map(|(_, n)| point_in(n))
        .collect();
    if points.is_empty() {
        return Vec::new();
    }
    let bytes = text.as_bytes();
    let newlines: Vec<usize> = bytes
        .iter()
        .enumerate()
        .filter(|(_, b)| **b == b'\n')
        .map(|(i, _)| i)
        .collect();
    // The line of a byte offset: the newlines before it, and one.
    let line_at = |pos: usize| -> u32 {
        u32::try_from(newlines.partition_point(|n| *n < pos) + 1).unwrap_or(u32::MAX)
    };
    // (start of the object, whether the point of a secret node is in it).
    let mut stack: Vec<(usize, bool)> = Vec::new();
    let mut spans: Vec<(usize, usize)> = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'"' => {
                if points.contains(&i)
                    && let Some(top) = stack.last_mut()
                {
                    top.1 = true;
                }
                i += 1;
                while i < bytes.len() && bytes[i] != b'"' {
                    i += if bytes[i] == b'\\' { 2 } else { 1 };
                }
            }
            b'{' | b'[' => stack.push((i, false)),
            b'}' | b']' => {
                if let Some((start, marked)) = stack.pop()
                    && marked
                {
                    spans.push((start, i));
                }
            }
            _ => {}
        }
        i += 1;
    }
    let mut lines: Vec<(u32, u32)> = spans
        .iter()
        .map(|(a, b)| (line_at(*a), line_at(*b)))
        .collect();
    lines.sort_unstable();
    let mut merged: Vec<(u32, u32)> = Vec::new();
    for (a, b) in lines {
        match merged.last_mut() {
            Some(last) if a <= last.1 + 1 => last.1 = last.1.max(b),
            _ => merged.push((a, b)),
        }
    }
    merged
}

#[cfg(test)]
mod tests {
    use super::*;

    const BOARD: &str = r#"{
	"nodes":[
		{"id":"map","type":"file","file":"Mapa.png","x":0,"y":0,"width":1000,"height":800,"verso":{"map":true,"locked":true,"groups":["g1"]}},
		{"id":"open","type":"file","file":"Taverna.md","x":100,"y":100,"width":24,"height":24,"verso":{"pin":true,"groups":["g1"]}},
		{"id":"hid","type":"file","file":"Cripta.md","x":7001,"y":7002,"width":24,"height":24,"verso":{"pin":true,"secret":true,"groups":["g1","g2"]}}
	],
	"edges":[
		{"id":"e1","fromNode":"open","toNode":"map"},
		{"id":"e2","fromNode":"hid","toNode":"open","label":"tunel"}
	],
	"verso":{"version":1,"drawing":[
		{"id":"d1","type":"rectangle","x":5,"y":5,"groupIds":["g1"]},
		{"id":"d2","type":"text","x":8000,"y":8001,"text":"portao","groupIds":["g2"]},
		{"id":"d3","type":"arrow","x":1,"y":1,"endBinding":{"elementId":"hid"}},
		{"id":"d4","type":"line","x":2,"y":2,"under":"hid"},
		{"id":"d5","type":"text","x":3,"y":3,"containerId":"d3","text":"rota"}
	]}
}
"#;

    #[test]
    fn a_board_with_no_secret_is_served_as_it_is() {
        let text = BOARD.replace("\"secret\":true,", "");
        assert!(matches!(project(&text), Cow::Borrowed(_)));
        assert!(!has_secret(&text));
    }

    #[test]
    fn the_secret_pin_and_all_that_places_it_are_taken_out() {
        let shown = project(BOARD).into_owned();
        for word in [
            "hid", "Cripta", "7001", "7002", "tunel", "portao", "8000", "rota",
        ] {
            assert!(!shown.contains(word), "{word} reached the reader: {shown}");
        }
        for word in ["map", "open", "Taverna.md", "e1", "d1"] {
            assert!(shown.contains(word), "{word} was lost: {shown}");
        }
        let read = Canvas::parse(&shown).unwrap();
        assert_eq!(read.nodes().len(), 2);
    }

    #[test]
    fn it_is_idempotent_and_leaves_the_rest_untouched() {
        let once = project(BOARD).into_owned();
        assert_eq!(project(&once), once);
        let whole = Canvas::parse(BOARD).unwrap();
        let shown = Canvas::parse(&once).unwrap();
        assert_eq!(shown.nodes()[0], whole.nodes()[0]);
        assert_eq!(shown.nodes()[1], whole.nodes()[1]);
    }

    #[test]
    fn a_group_the_map_holds_hides_nothing() {
        let shown = project(BOARD).into_owned();
        // d1 is in g1, which the map and the open pin hold too.
        assert!(shown.contains("\"d1\""));
        assert!(!shown.contains("\"d2\""));
    }

    #[test]
    fn it_fails_closed() {
        assert_eq!(project("{\"nodes\": [ {\"secret\"").as_ref(), EMPTY);
        assert_eq!(project("not json at all").as_ref(), "not json at all");
        let odd = r#"{"nodes":[{"id":"a","type":"text","text":"x","x":1,"y":1,"width":1,"height":1,"verso":{"secret":"yes"}}]}"#;
        assert!(!project(odd).contains("\"a\""));
        // A key written twice: neither is trusted away.
        let twice = r#"{"nodes":[{"id":"a","type":"text","x":1,"y":1,"width":1,"height":1,"verso":{"secret":true},"verso":{}}]}"#;
        assert!(!project(twice).contains("\"a\""));
        let anonymous = r#"{"nodes":[{"type":"text","text":"sigilo","verso":{"secret":true}}]}"#;
        assert!(!project(anonymous).contains("sigilo"));
    }

    const CARD: &str = "{\"nodes\":[\
		{\"id\":\"a\",\"type\":\"text\",\"text\":\"aberto\\n\\n> [!secret]\\n> zqcallout\\n\\nfim\",\"x\":1,\"y\":2,\"width\":9,\"height\":9},\
		{\"id\":\"b\",\"type\":\"text\",\"text\":\"> [!secret]\\n> tudo zqtudo\",\"x\":3,\"y\":4,\"width\":9,\"height\":9}\
	],\"edges\":[{\"id\":\"e\",\"fromNode\":\"a\",\"toNode\":\"b\"}]}";

    #[test]
    fn a_secret_callout_in_a_text_card_is_hidden_as_in_a_note() {
        assert!(has_secret(CARD));
        let shown = project(CARD).into_owned();
        assert!(
            !shown.contains("zqcallout") && !shown.contains("zqtudo"),
            "{shown}"
        );
        assert!(!shown.contains("[!secret]"), "{shown}");
        let read = Canvas::parse(&shown).unwrap();
        // Both cards stay, with their geometry and the edge between them;
        // a card that was all secret is an empty card, as a note is an
        // empty note (the projection says no more than a note's does).
        assert_eq!(read.nodes().len(), 2);
        let text = |i: usize| {
            read.nodes()[i]
                .get("text")
                .and_then(Json::as_str)
                .unwrap()
                .to_owned()
        };
        assert_eq!(
            text(0),
            verso_dialect::project("aberto\n\n> [!secret]\n> zqcallout\n\nfim")
        );
        assert!(text(0).contains("aberto") && text(0).contains("fim"));
        assert_eq!(text(1), "");
        assert!(
            shown.contains("\"fromNode\"") && shown.contains("\"x\": 3")
                || shown.contains("\"x\":3")
        );
        assert_eq!(project(&shown), shown);
        let split = index_split(CARD).unwrap();
        assert!(split.secret.contains("zqcallout") && !split.public.contains("zqcallout"));
        assert!(split.public.contains("aberto"));
    }

    #[test]
    fn a_scene_is_served_its_grid_and_never_a_key_of_a_later_step() {
        let board = r#"{"nodes":[
            {"id":"s","type":"group","x":0,"y":0,"width":800,"height":600,
             "verso":{"scene":{"version":1,"grid":{"type":"square","size":50,"sizeY":40,"angle":12,"zqgridkey":1},"map":"zqmapid","anchor":{"size":[800,600],"box":[0,0,9,9],"hash":"zqhash"},"fog":"zqfog"}}},
            {"id":"hid","type":"file","file":"zqmapa.png","x":0,"y":0,"width":9,"height":9,"verso":{"secret":true}}
        ]}"#;
        assert!(has_secret(board));
        let shown = project(board).into_owned();
        for word in [
            "zqgridkey",
            "zqfog",
            "zqmapa",
            "zqmapid",
            "zqhash",
            "\"hid\"",
        ] {
            assert!(!shown.contains(word), "{word} reached the reader: {shown}");
        }
        assert!(
            shown.contains("\"square\"")
                && shown.contains("\"size\"")
                && shown.contains("\"sizeY\"")
                && shown.contains("\"angle\""),
            "{shown}"
        );
        assert_eq!(project(&shown), shown);
        // Only public keys: the board is served as it is.
        let fine = r#"{"nodes":[{"id":"s","type":"group","x":0,"y":0,"width":8,"height":6,"verso":{"scene":{"version":1,"grid":{"type":"hex-flat","size":50,"sizeY":44,"angle":-30}}}}]}"#;
        assert!(matches!(project(fine), Cow::Borrowed(_)));
    }

    /// ADR 0121 T0's second half (decided 2026-11-16): of a node, an edge
    /// and a drawn element a reader is served only the keys the inventory
    /// (`canvas_keys`) classes, and JSON Canvas's own.
    /// An edge marked secret itself reaches no reader, as it reaches no
    /// player (fail closed; Verso writes no such edge today).
    #[test]
    fn an_edge_marked_secret_is_left_out_for_a_reader() {
        let board = r#"{"nodes":[{"id":"a","type":"text","text":"a","x":0,"y":0,"width":9,"height":9},{"id":"b","type":"text","text":"b","x":20,"y":0,"width":9,"height":9}],"edges":[{"id":"zqedge","fromNode":"a","toNode":"b","verso":{"secret":true}},{"id":"open","fromNode":"b","toNode":"a"}]}"#;
        let shown = project(board);
        assert!(!shown.contains("zqedge"), "{shown}");
        assert!(shown.contains("\"open\""), "{shown}");
    }

    /// A drawn element the game master hid (ADR 0121 T5) — marked
    /// `customData.verso.secret` — is not served to a reader, nor its
    /// label; one marked `false` is.
    #[test]
    fn a_drawn_element_marked_secret_is_left_out_for_a_reader() {
        let board = r#"{"nodes":[],"edges":[],"verso":{"version":1,"drawing":[
{"id":"zqhidden","type":"rectangle","x":3,"y":4,"customData":{"verso":{"secret":true}}},
{"id":"zqlabel","type":"text","text":"zqlabeltext","containerId":"zqhidden"},
{"id":"shown","type":"rectangle","x":9,"y":9,"customData":{"verso":{"secret":false}}}]}}"#;
        assert!(has_secret(board));
        let shown = project(board);
        for word in ["zqhidden", "zqlabel", "zqlabeltext"] {
            assert!(!shown.contains(word), "{word}: {shown}");
        }
        assert!(shown.contains("\"shown\""), "{shown}");
    }

    #[test]
    fn a_reader_is_served_only_the_keys_the_inventory_knows() {
        use crate::canvas_keys::{EDGE_CANVAS, EDGE_SERVED, NODE_CANVAS, NODE_SERVED};
        let listed = |keys: &[&str]| -> String {
            keys.iter()
                .map(|k| format!("\"{k}\":\"zk{k}\""))
                .collect::<Vec<_>>()
                .join(",")
        };
        let node_out: Vec<&str> = NODE_CANVAS
            .iter()
            .copied()
            .filter(|k| !["id", "type"].contains(k))
            .collect();
        let edge_out: Vec<&str> = EDGE_CANVAS
            .iter()
            .copied()
            .filter(|k| !["id", "fromNode", "toNode"].contains(k))
            .collect();
        let board = format!(
            r#"{{"nodes":[
            {{"id":"a","type":"text",{},"zqoutside":{{"plugin":1}},"verso":{{{},"zqversokey":1}}}},
            {{"id":"b","type":"file","file":"B.md","x":0,"y":0,"width":9,"height":9}}
            ],"edges":[
            {{"id":"e","fromNode":"a","toNode":"b",{},"zqedgeout":1,"verso":{{{},"zqedgeverso":1}}}}
            ],"verso":{{"version":1,"drawing":[
            {{"id":"d","type":"line","x":0,"y":0,"zkexcalidraw":1,"customData":{{"zkother":1,"verso":{{"traced":true,"zqdrawnkey":1}}}}}}
            ]}}}}"#,
            listed(&node_out),
            listed(&NODE_SERVED),
            listed(&edge_out),
            listed(&EDGE_SERVED),
        );
        assert!(
            has_secret(&board),
            "a board with an unknown key is projected"
        );
        let shown = project(&board).into_owned();
        for word in [
            "zqoutside",
            "zqversokey",
            "zqedgeout",
            "zqedgeverso",
            "zqdrawnkey",
        ] {
            assert!(!shown.contains(word), "{word} reached the reader: {shown}");
        }
        for k in node_out
            .iter()
            .chain(&NODE_SERVED)
            .chain(&edge_out)
            .chain(&EDGE_SERVED)
        {
            assert!(shown.contains(&format!("zk{k}")), "{k} was lost: {shown}");
        }
        for word in ["zkexcalidraw", "zkother", "\"traced\"", "\"B.md\""] {
            assert!(shown.contains(word), "{word} was lost: {shown}");
        }
        assert_eq!(project(&shown), shown);
    }

    #[test]
    fn the_index_splits_what_a_reader_may_search() {
        let board = r#"{"nodes":[
			{"id":"a","type":"text","text":"praça","x":0,"y":0,"width":9,"height":9},
			{"id":"b","type":"text","text":"cripta","x":0,"y":0,"width":9,"height":9,"verso":{"secret":true}}
		]}"#;
        let split = index_split(board).unwrap();
        assert!(split.public.contains("praça") && !split.public.contains("cripta"));
        assert!(split.secret.contains("cripta") && !split.secret.contains("praça"));
        assert_eq!(split.nodes.into_iter().collect::<Vec<_>>(), vec![1]);
        assert!(index_split(&board.replace("true", "false")).is_none());
    }

    #[test]
    fn a_reader_is_served_a_token_cut_to_its_face() {
        // ADR 0121 T4: of a token only its public face's keys, each of its
        // own type; the bar's state only while the bar is on.
        let board = r#"{"nodes":[
            {"id":"t","type":"file","file":"Barao.md","x":0,"y":0,"width":70,"height":70,
             "verso":{"token":{"size":1,"name":"Vulto","image":"Rostos/v.webp","bar":false,"state":"hurt",
                "light":{"zqlight":6},"zqtokenkey":1}}}
        ],"edges":[]}"#;
        let shown = project(board).into_owned();
        for word in ["zqlight", "zqtokenkey", "\"state\""] {
            assert!(!shown.contains(word), "{word} reached the reader: {shown}");
        }
        for word in ["Vulto", "Rostos/v.webp", "Barao.md", "\"size\""] {
            assert!(shown.contains(word), "{word} lost: {shown}");
        }
        assert!(has_secret(board));
        let fine = r#"{"nodes":[{"id":"t","type":"file","file":"B.md","verso":{"token":{"size":1,"name":"V"}}}],"edges":[]}"#;
        assert!(matches!(project(fine), Cow::Borrowed(_)));
    }
}
