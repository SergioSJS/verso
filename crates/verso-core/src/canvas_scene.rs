// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a player is served of a scene (ADR 0121 item 1 and step T1). A
//! scene is a group node of the board carrying `"verso": {"scene": …}`: its
//! grid, the map node it names (`map`) and the record of what it was aligned
//! on (`anchor`: the group's size, the map card's box in it, the picture's
//! hash — the drift check, Q0 and the second reading's N-B5) now; its fog,
//! walls and lights in later steps. The projection of a board
//! (`canvas_secret` for a reader, `board_sight` in the server for a player
//! who edits) serves a node's `verso.scene` only through an **allowlist of
//! its own sub-keys**, so that a key of a later step or of a later Verso is
//! left out until the step that writes it says how a player is served it —
//! it fails closed.
//!
//! Served, because a player's window needs them to draw the grid and they
//! hold nothing of the game master's: `version`, and `grid` cut to
//! [`PUBLIC_GRID_KEYS`] (its type, size, origin, units, diagonals rule,
//! numbers, snap and look). Not served: the map's id and the drift record
//! (ADR 0121 item 1: the map reaches a player only as what it is on the
//! board), and anything else. A `scene` or `grid` that is no object is left
//! out whole. Every value of a key written twice counts, as `canvas_secret`
//! reads.

use serde_json::Value;

use crate::canvas::Json;

/// The keys of a node's `verso.scene` a reader is served.
pub const PUBLIC_SCENE_KEYS: [&str; 2] = ["version", "grid"];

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

/// Whether one `scene` value holds anything a reader is not served.
fn scene_needs_cut(scene: &Json) -> bool {
    !matches!(scene, Json::Object(_))
        || !only(scene, &PUBLIC_SCENE_KEYS)
        || values(scene, "grid")
            .any(|g| !matches!(g, Json::Object(_)) || !only(g, &PUBLIC_GRID_KEYS))
}

/// Whether the node's `verso.scene` holds anything a reader is not served.
#[must_use]
pub fn needs_cut(node: &Json) -> bool {
    values(node, "verso").any(|v| values(v, "scene").any(scene_needs_cut))
}

fn retain(of: &mut Json, keep: impl Fn(&str, &Json) -> bool) {
    if let Json::Object(e) = of {
        e.retain(|(k, v)| keep(k, v));
    }
}

/// The node's `verso.scene` cut to what a reader is served (the module's
/// allowlist). Nothing else of the node is touched.
pub fn cut(node: &mut Json) {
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
            if let Json::Object(parts) = scene {
                for (_, grid) in parts.iter_mut().filter(|(k, _)| k == "grid") {
                    retain(grid, |k, _| PUBLIC_GRID_KEYS.contains(&k));
                }
            }
        }
    }
}

/// [`cut`] for a node read by serde (the server's player cut,
/// `board_sight`): a key is written once there.
pub fn cut_value(node: &mut Value) {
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
         "verso":{"scene":{"version":1,"map":"zqmapid",
            "grid":{"type":"hex-pointy","size":70,"origin":[35,35],"unit":"ft","distance":5,"snap":true,"zqgrid":"x"},
            "anchor":{"size":[800,600],"box":[0,0,800,600],"hash":"zqhash"},
            "fog":{"zqfog":[[0,0,10,10]]},"walls":[["zqwall"]]}}},
        {"id":"m","type":"file","file":"Cripta.png","x":0,"y":0,"width":800,"height":600}
    ]}"#;

    fn node0(text: &str) -> Json {
        Canvas::parse(text).unwrap().nodes()[0].clone()
    }

    fn with_node0(text: &str, n: Json) -> String {
        let mut c = Canvas::parse(text).unwrap();
        if let Json::Object(e) = &mut c.root
            && let Some((_, Json::Array(nodes))) = e.iter_mut().find(|(k, _)| k == "nodes")
        {
            nodes[0] = n;
        }
        c.write()
    }

    #[test]
    fn a_scene_is_cut_to_its_grid() {
        let mut n = node0(SCENE);
        assert!(needs_cut(&n));
        cut(&mut n);
        assert!(!needs_cut(&n));
        let text = with_node0(SCENE, n);
        for word in [
            "zqgrid", "zqmapid", "zqhash", "anchor", "zqfog", "zqwall", "fog", "walls",
        ] {
            assert!(!text.contains(word), "{word} served: {text}");
        }
        for word in ["hex-pointy", "\"size\"", "\"origin\"", "\"unit\"", "Cripta"] {
            assert!(text.contains(word), "{word} lost: {text}");
        }
        let mut v: Value = serde_json::from_str(SCENE).unwrap();
        cut_value(&mut v["nodes"][0]);
        let sc = &v["nodes"][0]["verso"]["scene"];
        let mut keys: Vec<&String> = sc.as_object().unwrap().keys().collect();
        keys.sort();
        assert_eq!(keys, ["grid", "version"]);
        assert!(sc["grid"].get("zqgrid").is_none());
        assert_eq!(sc["grid"]["size"], 70);
    }

    #[test]
    fn it_fails_closed_on_what_is_no_object() {
        for odd in [
            r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":"zqodd"}}]}"#,
            r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"grid":["zqodd"]}}}]}"#,
            r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1},"scene":{"zqtwice":1}}}]}"#,
        ] {
            let mut n = node0(odd);
            assert!(needs_cut(&n), "{odd}");
            cut(&mut n);
            assert!(!needs_cut(&n), "{odd}");
            let text = with_node0(odd, n);
            assert!(
                !text.contains("zqodd") && !text.contains("zqtwice"),
                "{text}"
            );
            let mut v: Value = serde_json::from_str(odd).unwrap();
            cut_value(&mut v["nodes"][0]);
            assert!(!v.to_string().contains("zqodd"), "{v}");
        }
    }

    #[test]
    fn a_scene_with_only_public_keys_needs_no_cut() {
        let fine = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,"grid":{"type":"square","size":50}}}}]}"#;
        assert!(!needs_cut(&node0(fine)));
    }
}
