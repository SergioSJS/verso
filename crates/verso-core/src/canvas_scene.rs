// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a player is served of a scene (ADR 0121 item 1 and step T1). A
//! scene is a group node of the board carrying `"verso": {"scene": …}`: its
//! grid now, its fog, walls and lights in later steps. The projection of a
//! board (`canvas_secret` for a reader, `board_sight` in the server for a
//! player who edits) serves a node's `verso.scene` only through an
//! **allowlist of its own sub-keys**, so that a key of a later step (`fog`,
//! `walls`, `lights`, `vision`) or of a later Verso is left out until the
//! step that writes it says how a player is served it — it fails closed.
//!
//! Served, because a player's window needs them to draw the grid and they
//! hold nothing of the game master's:
//!
//! - `version`;
//! - `grid`, cut to [`PUBLIC_GRID_KEYS`] (its type, size, origin, units,
//!   diagonals rule, numbers, snap and look);
//! - `anchor`, cut to [`PUBLIC_ANCHOR_KEYS`]: the box the grid was aligned
//!   on (the drift check, ADR 0121 Q0 and the second reading's N-B5: the
//!   group's size, the map card's id and box inside it, the picture's
//!   hash), whose `map`, `box` and `hash` are left out when that card is not
//!   served to the reader as it is.
//!
//! A `scene`, `grid` or `anchor` that is no object is left out whole.
//! Every value of a key written twice counts, as `canvas_secret` reads.

use serde_json::Value;

use crate::canvas::Json;

/// The keys of a node's `verso.scene` a reader is served.
pub const PUBLIC_SCENE_KEYS: [&str; 3] = ["version", "grid", "anchor"];

/// The keys of `verso.scene.grid` a reader is served.
pub const PUBLIC_GRID_KEYS: [&str; 12] = [
    "type",
    "size",
    "origin",
    "unit",
    "distance",
    "diagonals",
    "numbers",
    "snap",
    "shown",
    "color",
    "opacity",
    "width",
];

/// The keys of `verso.scene.anchor` a reader is served.
pub const PUBLIC_ANCHOR_KEYS: [&str; 4] = ["size", "map", "box", "hash"];

fn entries(of: &Json) -> &[(String, Json)] {
    match of {
        Json::Object(e) => e,
        _ => &[],
    }
}

fn values<'a>(of: &'a Json, key: &'a str) -> impl Iterator<Item = &'a Json> {
    entries(of)
        .iter()
        .filter(move |(k, _)| k == key)
        .map(|(_, v)| v)
}

/// Whether an object holds only `allowed` keys.
fn only(of: &Json, allowed: &[&str]) -> bool {
    entries(of)
        .iter()
        .all(|(k, _)| allowed.contains(&k.as_str()))
}

/// Whether the anchor names a map the reader is not served (or names it by
/// something that is no string).
fn anchor_hides(anchor: &Json, hidden: &dyn Fn(&str) -> bool) -> bool {
    values(anchor, "map").any(|m| m.as_str().is_none_or(hidden))
}

/// Whether one `scene` value holds anything a reader is not served.
fn scene_needs_cut(scene: &Json, hidden: &dyn Fn(&str) -> bool) -> bool {
    if !matches!(scene, Json::Object(_)) || !only(scene, &PUBLIC_SCENE_KEYS) {
        return true;
    }
    values(scene, "grid").any(|g| !matches!(g, Json::Object(_)) || !only(g, &PUBLIC_GRID_KEYS))
        || values(scene, "anchor").any(|a| {
            !matches!(a, Json::Object(_))
                || !only(a, &PUBLIC_ANCHOR_KEYS)
                || anchor_hides(a, hidden)
        })
}

/// Whether the node's `verso.scene` holds anything a reader is not served;
/// `hidden` says of an id whether its node is left out for them.
#[must_use]
pub fn needs_cut(node: &Json, hidden: &dyn Fn(&str) -> bool) -> bool {
    values(node, "verso").any(|v| values(v, "scene").any(|s| scene_needs_cut(s, hidden)))
}

fn retain(of: &mut Json, keep: impl Fn(&str, &Json) -> bool) {
    if let Json::Object(e) = of {
        e.retain(|(k, v)| keep(k, v));
    }
}

/// The node's `verso.scene` cut to what a reader is served (the module's
/// allowlist). Nothing else of the node is touched.
pub fn cut(node: &mut Json, hidden: &dyn Fn(&str) -> bool) {
    let Json::Object(fields) = node else {
        return;
    };
    for (key, verso) in fields.iter_mut() {
        if key != "verso" {
            continue;
        }
        retain(verso, |k, v| k != "scene" || matches!(v, Json::Object(_)));
        let Json::Object(inner) = verso else {
            continue;
        };
        for (k, scene) in inner.iter_mut() {
            if k != "scene" {
                continue;
            }
            retain(scene, |k, v| {
                PUBLIC_SCENE_KEYS.contains(&k) && (k == "version" || matches!(v, Json::Object(_)))
            });
            let Json::Object(parts) = scene else {
                continue;
            };
            for (k, part) in parts.iter_mut() {
                match k.as_str() {
                    "grid" => retain(part, |k, _| PUBLIC_GRID_KEYS.contains(&k)),
                    "anchor" => {
                        let hides = anchor_hides(part, hidden);
                        retain(part, |k, _| {
                            PUBLIC_ANCHOR_KEYS.contains(&k)
                                && !(hides && matches!(k, "map" | "box" | "hash"))
                        });
                    }
                    _ => {}
                }
            }
        }
    }
}

/// [`cut`] for a node read by serde (the server's player cut,
/// `board_sight`): a key is written once there.
pub fn cut_value(node: &mut Value, hidden: &dyn Fn(&str) -> bool) {
    let Some(verso) = node.get_mut("verso").and_then(Value::as_object_mut) else {
        return;
    };
    match verso.get_mut("scene") {
        None => {}
        Some(Value::Object(scene)) => {
            scene.retain(|k, v| {
                PUBLIC_SCENE_KEYS.contains(&k.as_str()) && (k == "version" || v.is_object())
            });
            if let Some(Value::Object(grid)) = scene.get_mut("grid") {
                grid.retain(|k, _| PUBLIC_GRID_KEYS.contains(&k.as_str()));
            }
            if let Some(Value::Object(anchor)) = scene.get_mut("anchor") {
                let hides = anchor
                    .get("map")
                    .is_some_and(|m| m.as_str().is_none_or(hidden));
                anchor.retain(|k, _| {
                    PUBLIC_ANCHOR_KEYS.contains(&k.as_str())
                        && !(hides && matches!(k.as_str(), "map" | "box" | "hash"))
                });
            }
        }
        Some(_) => {
            verso.remove("scene");
        }
    }
}

/// Whether a node read by serde is a scene: its `verso` holds a `scene`.
#[must_use]
pub fn is_scene_value(node: &Value) -> bool {
    node.get("verso").and_then(|v| v.get("scene")).is_some()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::canvas::Canvas;

    const SCENE: &str = r#"{"nodes":[
        {"id":"s","type":"group","x":0,"y":0,"width":800,"height":600,"label":"Cripta",
         "verso":{"scene":{"version":1,
            "grid":{"type":"hex-pointy","size":70,"origin":[35,35],"unit":"ft","distance":5,"snap":true,"zqgrid":"x"},
            "anchor":{"size":[800,600],"map":"m","box":[0,0,800,600],"zqanchor":1},
            "fog":{"zqfog":[[0,0,10,10]]},"walls":[["zqwall"]]}}},
        {"id":"m","type":"file","file":"Cripta.png","x":0,"y":0,"width":800,"height":600}
    ]}"#;

    fn node0(text: &str) -> Json {
        Canvas::parse(text).unwrap().nodes()[0].clone()
    }

    #[test]
    fn a_scene_is_cut_to_its_allowlist() {
        let mut n = node0(SCENE);
        let none = |_: &str| false;
        assert!(needs_cut(&n, &none));
        cut(&mut n, &none);
        assert!(!needs_cut(&n, &none));
        let mut c = Canvas::parse(SCENE).unwrap();
        if let Json::Object(e) = &mut c.root
            && let Some((_, Json::Array(nodes))) = e.iter_mut().find(|(k, _)| k == "nodes")
        {
            nodes[0] = n;
        }
        let text = c.write();
        for word in ["zqgrid", "zqanchor", "zqfog", "zqwall", "fog", "walls"] {
            assert!(!text.contains(word), "{word} served: {text}");
        }
        for word in [
            "hex-pointy",
            "\"size\"",
            "\"origin\"",
            "\"unit\"",
            "\"map\"",
            "Cripta",
        ] {
            assert!(text.contains(word), "{word} lost: {text}");
        }
    }

    #[test]
    fn a_map_the_reader_is_not_served_is_not_named_by_the_anchor() {
        let mut n = node0(SCENE);
        let hidden = |id: &str| id == "m";
        cut(&mut n, &hidden);
        assert!(!needs_cut(&n, &hidden));
        let anchor = n
            .get("verso")
            .and_then(|v| v.get("scene"))
            .and_then(|s| s.get("anchor"))
            .unwrap();
        assert!(anchor.get("map").is_none() && anchor.get("box").is_none());
        assert!(anchor.get("size").is_some());
        let mut v: Value = serde_json::from_str(SCENE).unwrap();
        cut_value(&mut v["nodes"][0], &hidden);
        let anchor = &v["nodes"][0]["verso"]["scene"]["anchor"];
        assert!(
            anchor.get("map").is_none() && anchor.get("box").is_none(),
            "{anchor}"
        );
        assert_eq!(anchor["size"], serde_json::json!([800, 600]));
        let shown = |_: &str| false;
        let mut w: Value = serde_json::from_str(SCENE).unwrap();
        cut_value(&mut w["nodes"][0], &shown);
        assert_eq!(w["nodes"][0]["verso"]["scene"]["anchor"]["map"], "m");
        assert!(w["nodes"][0]["verso"]["scene"].get("fog").is_none());
        assert!(
            w["nodes"][0]["verso"]["scene"]["grid"]
                .get("zqgrid")
                .is_none()
        );
    }

    #[test]
    fn it_fails_closed_on_what_is_no_object() {
        let none = |_: &str| false;
        for odd in [
            r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":"zqodd"}}]}"#,
            r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"grid":["zqodd"]}}}]}"#,
            r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"anchor":"zqodd"}}}]}"#,
            r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"anchor":{"map":7}},"scene":{"zqtwice":1}}}]}"#,
        ] {
            let mut n = node0(odd);
            assert!(needs_cut(&n, &none), "{odd}");
            cut(&mut n, &none);
            assert!(!needs_cut(&n, &none), "{odd}");
            let mut c = Canvas::parse(odd).unwrap();
            if let Json::Object(e) = &mut c.root
                && let Some((_, Json::Array(nodes))) = e.iter_mut().find(|(k, _)| k == "nodes")
            {
                nodes[0] = n;
            }
            let text = c.write();
            assert!(
                !text.contains("zqodd") && !text.contains("zqtwice"),
                "{text}"
            );
            let mut v: Value = serde_json::from_str(odd).unwrap();
            cut_value(&mut v["nodes"][0], &none);
            assert!(!v.to_string().contains("zqodd"), "{v}");
        }
    }

    #[test]
    fn a_scene_with_only_public_keys_needs_no_cut() {
        let fine = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,"grid":{"type":"square","size":50},"anchor":{"size":[10,10]}}}}]}"#;
        assert!(!needs_cut(&node0(fine), &|_| false));
    }
}
