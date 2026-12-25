// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The inventory of the keys a player is served of a board's nodes, edges
//! and drawn elements (ADR 0121 item 1 and step T0, N-I3; taken on
//! 2026-11-15 from the window's code: `board/model.ts`, `board/maps.ts`,
//! `board/scene.ts`, `watabou/draw.ts`, `watabou/trace.ts`, the edge's
//! relation in `board/view.tsx`). Each key Verso writes under a node's, an
//! edge's or a drawn element's `verso` (`customData.verso` for a drawn
//! element) is classed by what a player (a reader on a UniVerso, or a
//! table's player in a board's room) is served of it:
//!
//! - **served** as written: a card's look and kind, a pin, a map, a crop;
//! - **the node left out**: `secret` (the whole node is Gone, ADR 0090);
//! - **cut**: `scene`, served only through its own allowlist
//!   (`canvas_scene`, ADR 0121 T1); `token`, served only as its public
//!   face (`canvas_token`, ADR 0121 T4).
//!
//! **An allowlist, everywhere, failing closed** (decided by the maintainer
//! on 2026-11-16, ADR 0121 T0's second half): a key of a node's, an edge's
//! or a drawn element's `verso` that this inventory does not class — a
//! later Verso's, a plugin's — is **not served** to a player; nor is a key
//! of a node or an edge **outside** `verso` that JSON Canvas 1.0 does not
//! define ([`NODE_CANVAS`], [`EDGE_CANVAS`]: another program's data on a
//! card). Verso itself writes nothing else outside `verso` on a node or an
//! edge (`fromElements` in `board/model.ts`; the keys `versoExtra`,
//! `versoNote` and `versoRel` of `canvas.rs`'s tests are a probe of
//! another program's keys, which a write keeps, and which Verso never
//! writes). A drawn element's own keys are Excalidraw's and are served; of
//! it only its `verso` and its `customData.verso` are classed. The same
//! lists cut a reader's projection (`canvas_secret`) and a player's
//! (`board_sight` in the server), and the server refuses a player's edit
//! that brings a key outside them (`board_sight::check`, `lay_over`). A
//! key the window writes and these lists do not class fails the window's
//! test (`app/ui/test/scene.test.mjs`), which reads them from here.

use serde_json::Value;

use crate::canvas::Json;

/// The keys of a node's `verso` a player is served as written.
pub const NODE_SERVED: [&str; 16] = [
    "background",
    "fill",
    "map",
    "pin",
    "key",
    "page",
    "view",
    "crop",
    "corners",
    "strokeWidth",
    "roughness",
    "angle",
    "strokeStyle",
    "opacity",
    "locked",
    "groups",
];

/// The keys of a node's `verso` that make the node Gone for a player.
pub const NODE_GONE: [&str; 1] = ["secret"];

/// The keys of a node's `verso` served only through their own allowlist
/// (`canvas_scene`, `canvas_token`).
pub const NODE_CUT: [&str; 2] = ["scene", "token"];

/// Whether `bytes` — a board's file, or a message that carries some of its
/// elements — hold an object under one of the keys [`NODE_CUT`] names: a
/// scene, a token. A server of a release before these served a node's
/// `verso` whole, so what a scene hides reached its players: an app sends
/// it none (`compat.rs` of the app). Read from the bytes, not parsed: a
/// live edit carries an element's JSON inside a Yjs update, as it is. A
/// quote inside a card's text is escaped there and never matches.
#[must_use]
pub fn holds_a_cut(bytes: &[u8]) -> bool {
    NODE_CUT.iter().any(|key| {
        let name = format!("\"{key}\"");
        let mut found = bytes
            .windows(name.len())
            .enumerate()
            .filter(|(_, w)| *w == name.as_bytes());
        found.any(|(at, _)| {
            let after = bytes[at + name.len()..].iter();
            after.filter(|b| !b.is_ascii_whitespace()).take(2).eq(b":{")
        })
    })
}

/// The keys of an edge's `verso` a player is served as written (an edge
/// that touches a node left out is left out with it).
pub const EDGE_SERVED: [&str; 15] = [
    "relation",
    "fromPoint",
    "toPoint",
    "line",
    "strokeWidth",
    "roughness",
    "startHead",
    "endHead",
    "bends",
    "labelSize",
    "labelFont",
    "strokeStyle",
    "opacity",
    "locked",
    "groups",
];

/// The keys of a drawn element's `customData.verso`: `traced` is served
/// (the import's tracing, hidden in the game master's window as in the
/// player's); `area`, an area template (ADR 0121 item 3, amended
/// 2026-11-20, `board_area`), served through its own allowlist
/// (`board_area::KEYS`): a key of it outside that is not; `secret` leaves
/// the element out (`canvas_secret`), and so does `fog`, a stroke of a
/// scene's painted fog (ADR 0121 T11a′, `board_fog`: never served, whatever
/// it holds).
pub const DRAWN_SERVED: [&str; 2] = ["traced", "area"];
pub const DRAWN_GONE: [&str; 2] = ["secret", "fog"];

/// The keys of a node outside `verso` a player is served: JSON Canvas 1.0's
/// own (every node's, a text node's, a file node's, a link node's, a
/// group's). The only ones Verso writes there, with `verso` itself.
pub const NODE_CANVAS: [&str; 14] = [
    "id",
    "type",
    "x",
    "y",
    "width",
    "height",
    "color",
    "text",
    "file",
    "subpath",
    "url",
    "label",
    "background",
    "backgroundStyle",
];

/// The keys of an edge outside `verso` a player is served: JSON Canvas
/// 1.0's own, the only ones Verso writes there with `verso` itself.
pub const EDGE_CANVAS: [&str; 9] = [
    "id", "fromNode", "fromSide", "fromEnd", "toNode", "toSide", "toEnd", "color", "label",
];

/// The author of a player's annotation inside a scene (ADR 0121 T10b,
/// Status 17): the account id the server stamps, from the session, under a
/// card's `verso` and a drawn element's `customData.verso` — never from the
/// window. **Classed as never served**: it is in none of the lists above,
/// so every cut leaves it out (a player is told neither whose an annotation
/// is nor that it is theirs); the game master and a co-game-master, served
/// the board whole, read it ("Clear the players' annotations"); a player's
/// edit that brings it is refused and their honest edit has it laid back.
/// The window never writes it.
pub const AUTHOR: &str = "by";

/// Verso's own key on a node, an edge or a drawn element (and in a drawn
/// element's `customData`): served as an object, its keys classed above.
pub const VERSO: &str = "verso";

/// What an item of a board is, for the keys it is served.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// A node (a card, a group).
    Node,
    /// An edge.
    Edge,
    /// A drawn element (Excalidraw's, in `verso.drawing` or a room).
    Drawn,
}

impl Kind {
    /// Whether a key at the item's own level is served (`verso` aside).
    #[must_use]
    pub fn outside(self, key: &str) -> bool {
        match self {
            Self::Node => NODE_CANVAS.contains(&key),
            Self::Edge => EDGE_CANVAS.contains(&key),
            // Excalidraw's own keys: served as drawn.
            Self::Drawn => true,
        }
    }

    /// Whether a key of the item's `verso` is classed (served, cut or
    /// what leaves the item out — each judged where it is).
    #[must_use]
    pub fn in_verso(self, key: &str) -> bool {
        match self {
            Self::Node => {
                NODE_SERVED.contains(&key) || NODE_GONE.contains(&key) || NODE_CUT.contains(&key)
            }
            Self::Edge => EDGE_SERVED.contains(&key),
            Self::Drawn => DRAWN_SERVED.contains(&key) || DRAWN_GONE.contains(&key),
        }
    }
}

fn entries(of: &Json) -> &[(String, Json)] {
    match of {
        Json::Object(e) => e,
        _ => &[],
    }
}

/// Whether a `verso` object holds a key the inventory does not class (or
/// is no object at all).
fn verso_needs_cut(kind: Kind, verso: &Json) -> bool {
    !matches!(verso, Json::Object(_))
        || entries(verso)
            .iter()
            .any(|(k, v)| !kind.in_verso(k) || area_needs_cut(kind, k, v))
}

/// Whether a drawn element's `area` holds a key its allowlist does not
/// (`board_area::KEYS`), or is no object.
fn area_needs_cut(kind: Kind, key: &str, v: &Json) -> bool {
    kind == Kind::Drawn
        && key == crate::board_area::KEY
        && (!matches!(v, Json::Object(_))
            || entries(v)
                .iter()
                .any(|(k, _)| !crate::board_area::served(k)))
}

/// Whether the item (read as the file's projection reads it: every key
/// written twice counted) holds a key a player is not served.
#[must_use]
pub fn needs_cut(kind: Kind, item: &Json) -> bool {
    entries(item).iter().any(|(k, v)| {
        if k == VERSO {
            return verso_needs_cut(kind, v);
        }
        if !kind.outside(k) {
            return true;
        }
        kind == Kind::Drawn
            && k == "customData"
            && entries(v)
                .iter()
                .any(|(ck, cv)| ck == VERSO && verso_needs_cut(kind, cv))
    })
}

fn cut_verso_of(kind: Kind, of: &mut Json) {
    if let Json::Object(e) = of {
        e.retain(|(k, v)| k != VERSO || matches!(v, Json::Object(_)));
        for (k, v) in e.iter_mut() {
            if k == VERSO
                && let Json::Object(inner) = v
            {
                inner.retain(|(ik, iv)| {
                    kind.in_verso(ik)
                        && !(kind == Kind::Drawn
                            && ik == crate::board_area::KEY
                            && !matches!(iv, Json::Object(_)))
                });
                if kind == Kind::Drawn {
                    for (ik, iv) in inner.iter_mut() {
                        if ik == crate::board_area::KEY
                            && let Json::Object(area) = iv
                        {
                            area.retain(|(ak, _)| crate::board_area::served(ak));
                        }
                    }
                }
            }
        }
    }
}

/// The item cut to the keys a player is served (the module's lists).
pub fn cut(kind: Kind, item: &mut Json) {
    if let Json::Object(e) = item {
        e.retain(|(k, _)| k == VERSO || kind.outside(k));
    }
    cut_verso_of(kind, item);
    if kind == Kind::Drawn
        && let Json::Object(e) = item
    {
        for (k, v) in e.iter_mut() {
            if k == "customData" {
                cut_verso_of(kind, v);
            }
        }
    }
}

/// Where a key a player is not served sits in an item read by serde: its
/// path from the item (`["zq"]`, `["verso", "token"]`,
/// `["customData", "verso", "x"]`; a `verso` that is no object is
/// `["verso"]` whole), and its value.
pub type Unserved = Vec<(Vec<String>, Value)>;

fn unserved_verso(kind: Kind, path: &[&str], v: &Value, out: &mut Unserved) {
    let at = |k: &str| {
        let mut p: Vec<String> = path.iter().map(|s| (*s).to_owned()).collect();
        p.push(k.to_owned());
        p
    };
    match v {
        Value::Object(m) => {
            for (k, x) in m {
                if !kind.in_verso(k) {
                    out.push((at(k), x.clone()));
                } else if kind == Kind::Drawn && k == crate::board_area::KEY {
                    // An area through its own allowlist (`board_area`).
                    match x.as_object() {
                        Some(area) => {
                            for (ak, av) in area {
                                if !crate::board_area::served(ak) {
                                    let mut p = at(k);
                                    p.push(ak.clone());
                                    out.push((p, av.clone()));
                                }
                            }
                        }
                        None => out.push((at(k), x.clone())),
                    }
                }
            }
        }
        _ => out.push((path.iter().map(|s| (*s).to_owned()).collect(), v.clone())),
    }
}

/// The keys of an item read by serde that a player is not served.
#[must_use]
pub fn unserved(kind: Kind, item: &Value) -> Unserved {
    let mut out = Unserved::new();
    let Some(m) = item.as_object() else {
        return out;
    };
    for (k, v) in m {
        if k == VERSO {
            unserved_verso(kind, &[VERSO], v, &mut out);
        } else if !kind.outside(k) {
            out.push((vec![k.clone()], v.clone()));
        }
    }
    if kind == Kind::Drawn
        && let Some(v) = m
            .get("customData")
            .and_then(Value::as_object)
            .and_then(|c| c.get(VERSO))
    {
        unserved_verso(kind, &["customData", VERSO], v, &mut out);
    }
    out
}

fn value_at<'a>(item: &'a Value, path: &[String]) -> Option<&'a Value> {
    path.iter().try_fold(item, |v, k| v.as_object()?.get(k))
}

fn remove_at(v: &mut Value, path: &[String]) {
    let Some(m) = v.as_object_mut() else {
        return;
    };
    match path {
        [last] => {
            m.remove(last);
        }
        [first, rest @ ..] => {
            if let Some(next) = m.get_mut(first) {
                remove_at(next, rest);
            }
        }
        [] => {}
    }
}

/// [`cut`] for an item read by serde (a key is written once there).
pub fn cut_value(kind: Kind, item: &mut Value) {
    for (path, _) in unserved(kind, item) {
        remove_at(item, &path);
    }
}

/// Whether `now`, an item a player sent, brings a key they are not served
/// that `was` (the item as it is, `None` for a new one) does not hold as
/// it is: a key the game master wrote, carried back unchanged, is none.
#[must_use]
pub fn brings_unserved(kind: Kind, was: Option<&Value>, now: &Value) -> bool {
    unserved(kind, now)
        .iter()
        .any(|(path, v)| was.and_then(|w| value_at(w, path)) != Some(v))
}

/// `now`, an item a player sent, with the keys they are not served laid
/// back from `was`, the item as it is: what they were never shown is not
/// theirs to remove. A place that is no object in `now` is left as it is.
pub fn lay_back(kind: Kind, was: &Value, now: &mut Value) {
    for (path, v) in unserved(kind, was) {
        insert_at(now, &path, v);
    }
}

fn insert_at(at: &mut Value, path: &[String], v: Value) {
    let Some(m) = at.as_object_mut() else {
        return;
    };
    match path {
        [last] => {
            m.insert(last.clone(), v);
        }
        [first, rest @ ..] => {
            let next = m
                .entry(first.clone())
                .or_insert_with(|| Value::Object(serde_json::Map::new()));
            insert_at(next, rest, v);
        }
        [] => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::canvas::Canvas;
    use serde_json::json;

    #[test]
    fn a_key_is_classed_once() {
        let mut node: Vec<&str> = NODE_SERVED
            .iter()
            .chain(&NODE_GONE)
            .chain(&NODE_CUT)
            .copied()
            .collect();
        let n = node.len();
        node.sort_unstable();
        node.dedup();
        assert_eq!(node.len(), n);
        assert!(crate::canvas_scene::PUBLIC_SCENE_KEYS.contains(&"grid"));
        assert!(crate::canvas_token::PUBLIC_TOKEN_KEYS.contains(&"name"));
        assert!(!NODE_CANVAS.contains(&VERSO) && !EDGE_CANVAS.contains(&VERSO));
        // The author is never served: in no list, so no kind classes it
        // (a node's and an edge's own level serve only JSON Canvas's keys).
        for kind in [Kind::Node, Kind::Edge, Kind::Drawn] {
            assert!(!kind.in_verso(AUTHOR));
        }
        let mut drawn = serde_json::json!({ "id": "d", "type": "freedraw",
            "customData": { "verso": { "by": "zqaccount" } } });
        cut_value(Kind::Drawn, &mut drawn);
        assert!(!drawn.to_string().contains("zqaccount"));
    }

    #[test]
    fn an_item_is_cut_to_its_lists_by_both_readings() {
        let node = json!({ "id": "a", "type": "text", "text": "t", "x": 1, "y": 2, "width": 3,
            "height": 4, "color": "1", "zqout": 1,
            "verso": { "pin": true, "groups": ["g"], "zqtoken": { "hp": 3 } } });
        let edge = json!({ "id": "e", "fromNode": "a", "toNode": "b", "label": "l", "zqrel": 2,
            "verso": { "relation": "r", "zqteleport": "x" } });
        let drawn = json!({ "id": "d", "type": "line", "x": 0, "strokeStyle": "dashed",
            "customData": { "other": 1, "verso": { "traced": true, "zqwall": 1 } },
            "verso": { "zqmine": 1 } });
        for (kind, item, gone, kept) in [
            (
                Kind::Node,
                &node,
                &["zqout", "zqtoken"][..],
                &["\"pin\"", "\"groups\"", "\"color\"", "\"text\""][..],
            ),
            (
                Kind::Edge,
                &edge,
                &["zqrel", "zqteleport"][..],
                &["\"relation\"", "\"label\"", "\"fromNode\""][..],
            ),
            (
                Kind::Drawn,
                &drawn,
                &["zqwall", "zqmine"][..],
                &["\"traced\"", "\"other\"", "\"strokeStyle\""][..],
            ),
        ] {
            let mut v = item.clone();
            assert!(!unserved(kind, &v).is_empty());
            cut_value(kind, &mut v);
            assert!(unserved(kind, &v).is_empty());
            let mut j = Canvas::parse(&item.to_string()).unwrap().root;
            assert!(needs_cut(kind, &j));
            cut(kind, &mut j);
            assert!(!needs_cut(kind, &j));
            let written = Canvas {
                root: j,
                trailing: String::new(),
            }
            .write();
            for text in [v.to_string(), written] {
                for w in gone {
                    assert!(!text.contains(w), "{w}: {text}");
                }
                for w in kept {
                    assert!(text.contains(w), "{w}: {text}");
                }
            }
        }
        // A `verso` that is no object is left out whole.
        let odd = json!({ "id": "a", "type": "text", "verso": "zqodd" });
        let mut v = odd.clone();
        cut_value(Kind::Node, &mut v);
        assert_eq!(v, json!({ "id": "a", "type": "text" }));
    }

    #[test]
    fn an_area_is_served_through_its_own_allowlist() {
        let drawn = json!({ "id": "a", "type": "rectangle", "customData": { "verso": {
            "by": "zqaccount",
            "area": { "of": "s", "shape": "circle", "at": [1, 2], "size": 4, "who": "Ana",
                "zqarea": { "x": 1 } } } } });
        let un = unserved(Kind::Drawn, &drawn);
        let paths: Vec<Vec<String>> = un.iter().map(|(p, _)| p.clone()).collect();
        assert!(paths.contains(&vec!["customData".into(), "verso".into(), "by".into()]));
        assert!(paths.contains(&vec![
            "customData".into(),
            "verso".into(),
            "area".into(),
            "zqarea".into()
        ]));
        let mut v = drawn.clone();
        cut_value(Kind::Drawn, &mut v);
        let text = v.to_string();
        assert!(!text.contains("zqarea") && !text.contains("zqaccount"));
        assert!(text.contains("\"who\":\"Ana\"") && text.contains("\"shape\":\"circle\""));
        // The file's own reading cuts the same.
        let mut j = Canvas::parse(&drawn.to_string()).unwrap().root;
        assert!(needs_cut(Kind::Drawn, &j));
        cut(Kind::Drawn, &mut j);
        assert!(!needs_cut(Kind::Drawn, &j));
        let written = Canvas {
            root: j,
            trailing: String::new(),
        }
        .write();
        assert!(!written.contains("zqarea") && written.contains("\"who\""));
        // An area that is no object is not served at all.
        let odd =
            json!({ "id": "a", "type": "rectangle", "customData": { "verso": { "area": "zq" } } });
        let mut o = odd.clone();
        cut_value(Kind::Drawn, &mut o);
        assert!(!o.to_string().contains("zq"));
        let mut j = Canvas::parse(&odd.to_string()).unwrap().root;
        assert!(needs_cut(Kind::Drawn, &j));
        cut(Kind::Drawn, &mut j);
        assert!(
            !Canvas {
                root: j,
                trailing: String::new()
            }
            .write()
            .contains("zq")
        );
        // A player's put that brings a key outside it brings one unserved.
        let mut shown = drawn.clone();
        cut_value(Kind::Drawn, &mut shown);
        assert!(!brings_unserved(Kind::Drawn, Some(&drawn), &shown));
        let mut forged = shown.clone();
        forged["customData"]["verso"]["area"]["by"] = json!("acc-bia");
        assert!(brings_unserved(Kind::Drawn, Some(&drawn), &forged));
    }

    #[test]
    fn what_a_player_was_never_shown_is_laid_back_and_never_brought() {
        let was = json!({ "id": "a", "type": "text", "text": "t", "zqout": 1,
            "verso": { "pin": true, "zqtoken": 3 } });
        let mut shown = was.clone();
        cut_value(Kind::Node, &mut shown);
        // An honest edit of what they see: nothing brought, the rest laid back.
        let mut edited = shown.clone();
        edited["text"] = json!("novo");
        assert!(!brings_unserved(Kind::Node, Some(&was), &edited));
        lay_back(Kind::Node, &was, &mut edited);
        assert_eq!(edited["zqout"], 1);
        assert_eq!(edited["verso"]["zqtoken"], 3);
        assert_eq!(edited["text"], "novo");
        // Carried back unchanged: none brought; changed or new: brought.
        assert!(!brings_unserved(Kind::Node, Some(&was), &was));
        let mut teleport = shown.clone();
        teleport["verso"]["teleport"] = json!({ "to": "b" });
        assert!(brings_unserved(Kind::Node, Some(&was), &teleport));
        let mut changed = was.clone();
        changed["verso"]["zqtoken"] = json!(4);
        assert!(brings_unserved(Kind::Node, Some(&was), &changed));
        assert!(brings_unserved(Kind::Node, None, &was));
        // Laid back where the player dropped `verso` whole.
        let mut bare = json!({ "id": "a", "type": "text" });
        lay_back(Kind::Node, &was, &mut bare);
        assert_eq!(bare["verso"], json!({ "zqtoken": 3 }));
    }

    #[test]
    fn a_scene_or_a_token_is_found_in_a_file_and_in_a_message_and_a_text_about_one_is_not() {
        for held in [
            r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1}}}]}"#,
            "{\"verso\": {\n\t\"token\" : {\n \"hp\": 3}}}",
            "\u{1}\u{8f}garbage{\"customData\":{\"canvas\":{\"verso\":{\"scene\":{}}}}}\u{2}",
        ] {
            assert!(holds_a_cut(held.as_bytes()), "{held}");
        }
        let about =
            json!({ "nodes": [{ "id": "a", "type": "text", "text": r#"{"scene":{"a":1}}"# }] });
        for plain in [
            about.to_string(),
            r#"{"scene":"day","token":null}"#.to_owned(),
            r#"{"scenes":{"a":1}}"#.to_owned(),
            r#"{"verso":{"scene""#.to_owned(),
            String::new(),
        ] {
            assert!(!holds_a_cut(plain.as_bytes()), "{plain}");
        }
    }
}
