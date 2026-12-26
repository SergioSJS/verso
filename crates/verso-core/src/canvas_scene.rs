// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! What a player is served of a scene (ADR 0121 item 1 and step T1). A
//! scene is a group node of the board carrying `"verso": {"scene": …}`: its
//! grid, the map node it names (`map`) and the record of what it was aligned
//! on (`anchor`: the group's size, the map card's box in it, the picture's
//! hash — the drift check, Q0 and the second reading's N-B5) now; its fog,
//! walls and lights in later steps; its sound, `sound` and `sounds` (ADR
//! 0124 item 11, `board_sound`), never served. The projection of a board
//! (`canvas_secret` for a reader, `board_sight` in the server for a player
//! who edits) serves a node's `verso.scene` only through an **allowlist of
//! its own sub-keys**, so that a key of a later step or of a later Verso is
//! left out until the step that writes it says how a player is served it —
//! it fails closed.
//!
//! Served, because a player's window needs them to draw the grid and they
//! hold nothing of the game master's: `version`, and `grid` cut to
//! [`PUBLIC_GRID_KEYS`] (its type, size, stretch and turn, origin, units,
//! diagonals rule, numbers, snap and look); and `annotate` (ADR 0121 T10b), the game
//! master's switch "Players may annotate here", only as `"off"`
//! ([`annotates`]: absent is on, `"off"` is off, anything else is off too
//! and not served). Not `false`: the projection takes a `false` for an
//! absent key (Excalidraw writes `locked: false` and leaves it out alike),
//! so a player's window would never be told the switch went off. Not served: the map's id and the drift record
//! (ADR 0121 item 1: the map reaches a player only as what it is on the
//! board), and anything else. A `scene` or `grid` that is no object is left
//! out whole. Every value of a key written twice counts, as `canvas_secret`
//! reads.
//!
//! **Teleport points** (ADR 0121 item 21, step T14, `board_teleport`): the
//! scene's `teleports` are served only as the points the game master shows
//! (`"shown": true`), each cut to [`PUBLIC_POINT_KEYS`] — its id, its place
//! and that it is shown; where a point leads (`to`) and a hidden point never
//! (item 1's row, item 14's: a player learns the destination only by
//! arriving). A point that is not an object with a string id and a place of
//! two numbers is left out (fails closed).

use serde_json::Value;

use crate::canvas::Json;

/// The keys of a node's `verso.scene` a reader is served.
pub const PUBLIC_SCENE_KEYS: [&str; 7] = [
    "version", "grid", "annotate", "vision", TELEPORTS, WEATHER, DARKNESS,
];

/// How dark the scene is drawn for the players in the dark (ADR 0121 item
/// 11, DECIDED 2026-11-21: the darkness's tone per scene, in its settings):
/// a number from 0 to 1, the players' darkness at *Escuro* (absent, the
/// window's default 0.86; dim and the game master's tones follow it in
/// proportion). Not secret, as the level is not (B of 2026-11-20): served
/// only as such a number, any other value cut.
pub const DARKNESS: &str = "darkness";

/// Whether a served darkness is a number from 0 to 1.
fn unit_number(n: Option<f64>) -> bool {
    n.is_some_and(|x| x.is_finite() && (0.0..=1.0).contains(&x))
}

/// The scene's weather (ADR 0121 item 11, "As built (weather)"): rain,
/// snow or mist over its map, which every reader is served (it is not
/// secret), cut to [`PUBLIC_WEATHER_KEYS`].
pub const WEATHER: &str = "weather";

/// The keys of `verso.scene.weather` a reader is served.
pub const PUBLIC_WEATHER_KEYS: [&str; 2] = ["kind", "strength"];

/// The words each weather key is served with (the window's
/// `WEATHER_KINDS`, `STRENGTHS`): any other value is not served, as an
/// aura's are typed (Fable 2026-11-21 server M6).
fn weather_word(key: &str, word: &str) -> bool {
    match key {
        "kind" => matches!(word, "rain" | "snow" | "mist"),
        "strength" => matches!(word, "light" | "medium" | "strong"),
        _ => false,
    }
}

/// The scene's teleport points (ADR 0121 T14): served as the shown ones
/// only, each cut to [`PUBLIC_POINT_KEYS`].
pub const TELEPORTS: &str = "teleports";

/// The keys of a shown teleport point a reader is served: never `to`.
pub const PUBLIC_POINT_KEYS: [&str; 3] = ["id", "at", "shown"];

/// The keys of `verso.scene.vision` a reader is served (ADR 0121 T12, item
/// 1: settings that shape only the player's own view): the fog's scope,
/// whether sight follows a drag, ghosts off. Not the tokens' vision, which
/// lives on the tokens and is never served.
pub const PUBLIC_VISION_KEYS: [&str; 3] = ["scope", "live", "ghosts"];

/// The scene's switch "Players may annotate here" (ADR 0121 T10b), the
/// one key of [`PUBLIC_SCENE_KEYS`] that is neither the version nor an
/// object: served only as [`OFF`].
pub const ANNOTATE: &str = "annotate";

/// The one value of [`ANNOTATE`] the game master's window writes: the
/// switch off. Absent, it is on.
pub const OFF: &str = "off";

/// Whether a scene (its `verso.scene`, read by serde) lets players annotate
/// inside it (ADR 0121 T10b, Status 17): on by default — absent is on —,
/// [`OFF`] off; any other value is off too (fails closed: the projection
/// does not serve it, and the server refuses as when it is off).
#[must_use]
pub fn annotates(scene: Option<&Value>) -> bool {
    scene.and_then(|s| s.get(ANNOTATE)).is_none()
}

/// How dark a scene is drawn, served as [`GLOOM`] (ADR 0121 item 11, B of
/// 2026-11-20: the level is no secret, its key and words are the game
/// master's): its `light` read as `board_light::level_of` reads it — 1
/// dim, 2 dark (a word this build does not know is dark), none in
/// daylight. Never the light's own key nor its words (the canaries).
pub const GLOOM: &str = "gloom";

fn gloom_of(light: Option<&Value>) -> Option<u8> {
    let level = crate::board_light::level_of(&match light {
        Some(l) => serde_json::json!({ "light": l }),
        None => serde_json::json!({}),
    });
    Some(crate::board_light::gloom_of(level)).filter(|g| *g > 0)
}

/// What a value of `verso.scene` is, to [`kept`].
#[derive(Clone, Copy)]
struct Shape {
    object: bool,
    array: bool,
    off: bool,
    /// A number from 0 to 1 ([`DARKNESS`]).
    unit: bool,
}

/// Whether a value of `verso.scene` at `key` is served as it is: the
/// version whatever it is, the switch only as [`OFF`], the points only as
/// a list, the rest only as an object (their own allowlists cut them).
fn kept(key: &str, v: Shape) -> bool {
    PUBLIC_SCENE_KEYS.contains(&key)
        && match key {
            "version" => true,
            ANNOTATE => v.off,
            TELEPORTS => v.array,
            DARKNESS => v.unit,
            _ => v.object,
        }
}

fn shape_of(v: &Json) -> Shape {
    Shape {
        object: matches!(v, Json::Object(_)),
        array: matches!(v, Json::Array(_)),
        off: matches!(v, Json::String(s) if s.value == OFF),
        unit: matches!(v, Json::Number(n) if unit_number(n.parse::<f64>().ok())),
    }
}

/// Whether a teleport point is served (shown, with a string id and a place
/// of two numbers): every value of a key written twice counts.
fn point_served(p: &Json) -> bool {
    matches!(p, Json::Object(_))
        && values(p, "shown").count() > 0
        && values(p, "shown").all(|v| matches!(v, Json::Bool(true)))
        && values(p, "id").count() == 1
        && values(p, "id").all(|v| matches!(v, Json::String(_)))
        && values(p, "at").count() == 1
        && values(p, "at").all(
            |v| matches!(v, Json::Array(a) if a.len() == 2 && a.iter().all(|n| matches!(n, Json::Number(_)))),
        )
}

/// Whether a served point holds only what a reader is served.
fn point_clean(p: &Json) -> bool {
    point_served(p) && only(p, &PUBLIC_POINT_KEYS)
}

/// [`point_served`] for a point read by serde.
fn point_served_value(p: &Value) -> bool {
    p.get("shown") == Some(&Value::Bool(true))
        && p.get("id").is_some_and(Value::is_string)
        && p.get("at").and_then(Value::as_array).is_some_and(|a| {
            a.len() == 2 && a.iter().all(|n| n.as_f64().is_some_and(f64::is_finite))
        })
}

/// The keys of `verso.scene.grid` a reader is served.
pub const PUBLIC_GRID_KEYS: [&str; 14] = [
    "type",
    "size",
    "sizeY",
    "angle",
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

/// A light level's value as serde reads it (a word, or anything else:
/// dark, fails closed).
fn json_value(j: &Json) -> Value {
    match j {
        Json::String(s) => Value::String(s.value.clone()),
        Json::Null => Value::Null,
        _ => Value::Bool(true),
    }
}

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
        || values(scene, ANNOTATE).any(|a| !matches!(a, Json::String(s) if s.value == OFF))
        || values(scene, DARKNESS).any(|d| !shape_of(d).unit)
        || values(scene, "grid")
            .any(|g| !matches!(g, Json::Object(_)) || !only(g, &PUBLIC_GRID_KEYS))
        || values(scene, "vision")
            .any(|g| !matches!(g, Json::Object(_)) || !only(g, &PUBLIC_VISION_KEYS))
        || values(scene, WEATHER).any(|w| {
            !matches!(w, Json::Object(_))
                || !entries(w)
                    .iter()
                    .all(|(k, v)| matches!(v, Json::String(s) if weather_word(k, &s.value)))
        })
        || values(scene, TELEPORTS).any(|t| match t {
            Json::Array(points) => !points.iter().all(point_clean),
            _ => true,
        })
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
            let gloom = gloom_of(values(scene, "light").last().map(json_value).as_ref());
            retain(scene, |k, v| kept(k, shape_of(v)));
            if let (Json::Object(parts), Some(g)) = (&mut *scene, gloom) {
                parts.push((GLOOM.to_owned(), Json::Number(g.to_string())));
            }
            if let Json::Object(parts) = scene {
                for (_, grid) in parts.iter_mut().filter(|(k, _)| k == "grid") {
                    retain(grid, |k, _| PUBLIC_GRID_KEYS.contains(&k));
                }
                for (_, vision) in parts.iter_mut().filter(|(k, _)| k == "vision") {
                    retain(vision, |k, _| PUBLIC_VISION_KEYS.contains(&k));
                }
                for (_, weather) in parts.iter_mut().filter(|(k, _)| k == WEATHER) {
                    retain(
                        weather,
                        |k, v| matches!(v, Json::String(s) if weather_word(k, &s.value)),
                    );
                }
                for (_, points) in parts.iter_mut().filter(|(k, _)| k == TELEPORTS) {
                    if let Json::Array(list) = points {
                        list.retain(point_served);
                        for p in list.iter_mut() {
                            retain(p, |k, _| PUBLIC_POINT_KEYS.contains(&k));
                        }
                    }
                }
            }
        }
    }
}

/// The node's `verso.scene.teleports` kept to the points whose id `keep`
/// says (after [`cut`]: the per-viewer cut of a fogged scene, ADR 0121
/// item 21; the gate of 2026-11-18, B2). A point with no single string id
/// is left out.
pub fn keep_points(node: &mut Json, keep: &dyn Fn(&str) -> bool) {
    let Json::Object(fields) = node else {
        return;
    };
    for (_, verso) in fields.iter_mut().filter(|(k, _)| k == "verso") {
        let Json::Object(inner) = verso else { continue };
        for (_, scene) in inner.iter_mut().filter(|(k, _)| k == "scene") {
            let Json::Object(parts) = scene else { continue };
            for (_, points) in parts.iter_mut().filter(|(k, _)| k == TELEPORTS) {
                if let Json::Array(list) = points {
                    list.retain(|p| {
                        let mut ids = values(p, "id");
                        matches!((ids.next(), ids.next()), (Some(Json::String(s)), None) if keep(&s.value))
                    });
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
            let gloom = gloom_of(scene.get("light"));
            scene.retain(|k, v| {
                kept(
                    k,
                    Shape {
                        object: v.is_object(),
                        array: v.is_array(),
                        off: v.as_str() == Some(OFF),
                        unit: unit_number(v.as_f64()),
                    },
                )
            });
            if let Some(g) = gloom {
                scene.insert(GLOOM.to_owned(), Value::from(g));
            }
            if let Some(Value::Object(grid)) = scene.get_mut("grid") {
                grid.retain(|k, _| PUBLIC_GRID_KEYS.contains(&k.as_str()));
            }
            if let Some(Value::Object(vision)) = scene.get_mut("vision") {
                vision.retain(|k, _| PUBLIC_VISION_KEYS.contains(&k.as_str()));
            }
            if let Some(Value::Object(weather)) = scene.get_mut(WEATHER) {
                weather.retain(|k, v| v.as_str().is_some_and(|w| weather_word(k, w)));
            }
            if let Some(Value::Array(points)) = scene.get_mut(TELEPORTS) {
                points.retain(point_served_value);
                for p in points.iter_mut() {
                    if let Value::Object(o) = p {
                        o.retain(|k, _| PUBLIC_POINT_KEYS.contains(&k.as_str()));
                    }
                }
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

    /// A stretched and turned grid (A11 of 2026-11-19): `sizeY` and
    /// `angle` are served with the rest of the grid; an unknown key is cut.
    #[test]
    fn a_stretched_turned_grid_is_served_its_two_keys() {
        let board = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,
            "grid":{"type":"square","size":50,"sizeY":30,"angle":-15,"zqgridnew":1}}}}]}"#;
        let mut n = node0(board);
        assert!(needs_cut(&n));
        cut(&mut n);
        let text = with_node0(board, n);
        assert!(
            text.contains("\"sizeY\"") && text.contains("\"angle\""),
            "{text}"
        );
        assert!(!text.contains("zqgridnew"), "{text}");
        let mut v: Value = serde_json::from_str(board).unwrap();
        cut_value(&mut v["nodes"][0]);
        let g = &v["nodes"][0]["verso"]["scene"]["grid"];
        assert_eq!(g["sizeY"], 30);
        assert_eq!(g["angle"], -15);
        assert!(g.get("zqgridnew").is_none());
        let fine = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,"grid":{"type":"square","size":50,"sizeY":30,"angle":-15}}}}]}"#;
        assert!(!needs_cut(&node0(fine)));
    }

    /// The game master's map lock (ADR 0124 fork 1, 2026-11-20): his own
    /// switch, never served — a player never moves a map.
    #[test]
    fn the_map_lock_is_never_served() {
        let board = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,
            "grid":{"type":"square","size":50},"mapLock":"off"}}}]}"#;
        let mut n = node0(board);
        assert!(needs_cut(&n));
        cut(&mut n);
        let text = with_node0(board, n);
        assert!(!text.contains("mapLock"), "{text}");
        let mut v: Value = serde_json::from_str(board).unwrap();
        cut_value(&mut v["nodes"][0]);
        assert!(v["nodes"][0]["verso"]["scene"].get("mapLock").is_none());
    }

    /// Sound per scene (ADR 0124 item 11): the scene's ambience and its
    /// positional sources are the game master's, never served — a file's
    /// name can be a spoiler, a source's place says where something is.
    #[test]
    fn the_scene_sound_and_its_sources_are_never_served() {
        let board = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,
            "grid":{"type":"square","size":50},
            "sound":{"src":"Sons/zqdragao.mp3","loop":true,"volume":70},
            "sounds":[{"id":"zqfonte","x":10,"y":20,"radius":30,"src":"Sons/zqrugido.mp3","volume":90}]}}}]}"#;
        let mut n = node0(board);
        assert!(needs_cut(&n));
        cut(&mut n);
        let text = with_node0(board, n);
        for word in [
            "zqdragao",
            "zqfonte",
            "zqrugido",
            "\"sound\"",
            "\"sounds\"",
            "radius",
        ] {
            assert!(!text.contains(word), "{word} served: {text}");
        }
        let mut v: Value = serde_json::from_str(board).unwrap();
        cut_value(&mut v["nodes"][0]);
        let sc = &v["nodes"][0]["verso"]["scene"];
        assert!(
            sc.get(crate::board_sound::SOUND).is_none()
                && sc.get(crate::board_sound::SOUNDS).is_none(),
            "{sc}"
        );
        assert!(
            !PUBLIC_SCENE_KEYS.contains(&crate::board_sound::SOUND)
                && !PUBLIC_SCENE_KEYS.contains(&crate::board_sound::SOUNDS)
        );
    }

    #[test]
    fn the_darkness_is_served_as_a_number_never_the_level_nor_a_light() {
        // B of 2026-11-20: Penumbra and Escuro drawn for the players too.
        for (level, gloom) in [
            (Some("\"dark\""), Some(2_u64)),
            (Some("\"dim\""), Some(1)),
            (Some("\"zqdusk\""), Some(2)),
            (Some("\"daylight\""), None),
            (None, None),
        ] {
            let light = level.map_or(String::new(), |l| format!(r#""light":{l},"#));
            let board = format!(
                r##"{{"nodes":[{{"id":"s","type":"group","verso":{{"scene":{{"version":1,{light}"gloom":7,
                "lights":[{{"id":"zqlamp","x":10,"y":20,"bright":2,"dim":4,"color":"#a1b2c3","flicker":true}}]}}}}}}]}}"##
            );
            let mut n = node0(&board);
            assert!(needs_cut(&n));
            cut(&mut n);
            let text = with_node0(&board, n);
            let mut v: Value = serde_json::from_str(&board).unwrap();
            cut_value(&mut v["nodes"][0]);
            let sc = &v["nodes"][0]["verso"]["scene"];
            assert_eq!(
                sc.get(GLOOM).and_then(Value::as_u64),
                gloom,
                "{level:?}: {sc}"
            );
            let want = gloom.map_or(String::new(), |g| format!(r#""gloom":{g}"#));
            assert_eq!(text.contains(r#""gloom""#), gloom.is_some(), "{text}");
            assert!(gloom.is_none() || text.contains(&want), "{text}");
            for t in [text, sc.to_string()] {
                for word in [
                    "zqlamp",
                    "a1b2c3",
                    "\"light\"",
                    "\"lights\"",
                    "\"bright\"",
                    "\"dim\"",
                    "zqdusk",
                    "flicker",
                    "\"gloom\":7",
                ] {
                    assert!(!t.contains(word), "{word} served: {t}");
                }
            }
        }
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
    fn the_switch_is_served_only_as_off_and_absent_is_on() {
        let off = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,"annotate":"off"}}}]}"#;
        assert!(!needs_cut(&node0(off)));
        let mut v: Value = serde_json::from_str(off).unwrap();
        cut_value(&mut v["nodes"][0]);
        assert_eq!(v["nodes"][0]["verso"]["scene"]["annotate"], "off");
        assert!(!annotates(v["nodes"][0].pointer("/verso/scene")));
        assert!(annotates(Some(&serde_json::json!({ "version": 1 }))));
        assert!(annotates(None));
        // Anything else is off, and not served (a `false` would read as absent).
        for other in [serde_json::json!(false), serde_json::json!(true)] {
            assert!(!annotates(Some(&serde_json::json!({ "annotate": other }))));
            let mut n = serde_json::json!({ "verso": { "scene": { "annotate": other } } });
            cut_value(&mut n);
            assert!(n["verso"]["scene"].get("annotate").is_none(), "{n}");
        }
        let odd = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,"annotate":"zqodd"}}}]}"#;
        let mut n = node0(odd);
        assert!(needs_cut(&n));
        cut(&mut n);
        assert!(!with_node0(odd, n).contains("zqodd"));
        let mut v: Value = serde_json::from_str(odd).unwrap();
        assert!(!annotates(v["nodes"][0].pointer("/verso/scene")));
        cut_value(&mut v["nodes"][0]);
        assert!(!v.to_string().contains("zqodd"), "{v}");
    }

    #[test]
    fn only_shown_points_are_served_and_never_where_they_lead() {
        let text = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,"teleports":[
            {"id":"tp-shown","at":[35,35],"to":"zqdest","shown":true,"zqnote":"x"},
            {"id":"zqhidden","at":[105,35],"to":"tp-shown"},
            {"id":"zqoff","at":[105,105],"shown":false},
            {"id":"zqodd","at":"x","shown":true},
            {"id":"zqtwice","at":[1,1],"shown":true,"shown":false},
            "zqstring",
            {"id":"tp-arrival","at":[175,35],"shown":true}]}}}]}"#;
        let mut n = node0(text);
        assert!(needs_cut(&n));
        cut(&mut n);
        assert!(!needs_cut(&n));
        let served = with_node0(text, n);
        for word in [
            "zqdest", "zqhidden", "zqoff", "zqodd", "zqtwice", "zqstring", "zqnote", "\"to\"",
        ] {
            assert!(!served.contains(word), "{word} served: {served}");
        }
        assert!(
            served.contains("tp-shown") && served.contains("tp-arrival"),
            "{served}"
        );
        let mut v: Value = serde_json::from_str(
            text.replace("\"shown\":true,\"shown\":false", "\"shown\":false")
                .as_str(),
        )
        .unwrap();
        cut_value(&mut v["nodes"][0]);
        let pts = &v["nodes"][0]["verso"]["scene"]["teleports"];
        assert_eq!(
            pts,
            &serde_json::json!([{ "id": "tp-shown", "at": [35, 35], "shown": true },
                { "id": "tp-arrival", "at": [175, 35], "shown": true }])
        );
        // Not a list: left out whole.
        let mut odd = serde_json::json!({ "verso": { "scene": { "teleports": { "zqodd": 1 } } } });
        cut_value(&mut odd);
        assert!(odd["verso"]["scene"].get("teleports").is_none(), "{odd}");
        let odd =
            r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"teleports":"zqodd"}}}]}"#;
        let mut n = node0(odd);
        assert!(needs_cut(&n));
        cut(&mut n);
        assert!(!with_node0(odd, n).contains("zqodd"));
        // Only shown points, as served: no cut.
        let fine = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"teleports":[{"id":"a","at":[1,2],"shown":true}]}}}]}"#;
        assert!(!needs_cut(&node0(fine)));
    }

    /// A scene's weather (ADR 0121 item 11) is not secret: every reader is
    /// served it, cut to its two keys; what is no object is not served.
    #[test]
    fn the_weather_is_served_cut_to_its_keys() {
        let board = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,
            "weather":{"kind":"rain","strength":"strong","zqextra":"x"}}}}]}"#;
        let mut n = node0(board);
        assert!(needs_cut(&n));
        cut(&mut n);
        let text = with_node0(board, n);
        assert!(
            text.contains(r#""kind":"rain""#) && text.contains("strong"),
            "{text}"
        );
        assert!(!text.contains("zqextra"), "{text}");
        let mut v: Value = serde_json::from_str(board).unwrap();
        cut_value(&mut v["nodes"][0]);
        let w = &v["nodes"][0]["verso"]["scene"]["weather"];
        assert_eq!(
            w,
            &serde_json::json!({ "kind": "rain", "strength": "strong" })
        );
        let fine = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,"weather":{"kind":"snow","strength":"light"}}}}]}"#;
        assert!(!needs_cut(&node0(fine)));
        let odd = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,"weather":"zqrain"}}}]}"#;
        let mut n = node0(odd);
        assert!(needs_cut(&n));
        cut(&mut n);
        assert!(!with_node0(odd, n).contains("zqrain"));
        // Fable 2026-11-21 server M6: its values typed, as the window
        // knows them; any other value is not served.
        let typed = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,
            "weather":{"kind":{"zqobject":1},"strength":"zqhuge"}}}}]}"#;
        let mut n = node0(typed);
        assert!(needs_cut(&n));
        cut(&mut n);
        let text = with_node0(typed, n);
        assert!(
            !text.contains("zqobject") && !text.contains("zqhuge"),
            "{text}"
        );
        let mut v: Value = serde_json::from_str(typed).unwrap();
        cut_value(&mut v["nodes"][0]);
        assert_eq!(
            v["nodes"][0]["verso"]["scene"]["weather"],
            serde_json::json!({})
        );
    }

    #[test]
    fn the_darkness_of_a_scene_is_served_only_as_a_number_from_0_to_1() {
        let at = |d: &str| {
            format!(
                r#"{{"nodes":[{{"id":"s","type":"group","verso":{{"scene":{{"version":1,"darkness":{d}}}}}}}]}}"#
            )
        };
        let fine = at("0.6");
        assert!(!needs_cut(&node0(&fine)));
        let mut v: Value = serde_json::from_str(&fine).unwrap();
        cut_value(&mut v["nodes"][0]);
        assert_eq!(v["nodes"][0]["verso"]["scene"]["darkness"], 0.6);
        for bad in ["1.5", "-0.1", r#""zqdark""#, r#"{"zq":1}"#] {
            let board = at(bad);
            let mut n = node0(&board);
            assert!(needs_cut(&n), "{bad}");
            cut(&mut n);
            assert!(!with_node0(&board, n).contains("darkness"), "{bad}");
            let mut v: Value = serde_json::from_str(&board).unwrap();
            cut_value(&mut v["nodes"][0]);
            assert!(
                v["nodes"][0]["verso"]["scene"].get("darkness").is_none(),
                "{bad}"
            );
        }
    }

    #[test]
    fn a_scene_with_only_public_keys_needs_no_cut() {
        let fine = r#"{"nodes":[{"id":"s","type":"group","verso":{"scene":{"version":1,"grid":{"type":"square","size":50}}}}]}"#;
        assert!(!needs_cut(&node0(fine)));
    }
}
