// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Sound per scene (ADR 0124 item 11; the maintainer's answers 3, 4 and 6
//! of 2026-11-19). Pure: JSON in, gains out; no IO, the same rule in the
//! server and, mirrored on the same vectors (`board_sound_vectors.json`),
//! in the window (`app/ui/src/board/sounds.ts`) for the game master and
//! solo play.
//!
//! - **The scene's ambience**: `verso.scene.sound`, `{"src", "loop",
//!   "volume", "call"}` — a sound file (or a note listing them) of the
//!   folder, relative to it; whether it repeats; its volume, 0 to 100;
//!   `call: false` when *Chamar todos para cá* does not start it (on when
//!   absent). The game master's window plays it on the table's *ambience*
//!   channel; nothing here reads it but [`SOUND`].
//! - **Positional sources**: `verso.scene.sounds`, an array of `{"id",
//!   "x", "y", "radius", "src", "volume"}` — the place relative to the
//!   scene's corner in board units, the radius in the grid's units (as a
//!   light's, `board_vision::scale_of`), the file, a volume of 0 to 100
//!   (100 when absent). One it cannot read is silent (fails closed); one
//!   placed outside its scene too.
//! - **What a listener hears** (`[PROPOSED]`, the author's, ADR 0124 item
//!   11 as built): a source is heard within its radius, its gain falling
//!   linearly from its volume at the source to nothing at the radius
//!   (`volume · (1 − d / r)`), halved by each wall between that stops sight
//!   (`blocks` `sight+light`, `sight`, or a kind this build does not know)
//!   and each shut door — muffled, never cut. A player's listeners are her
//!   own tokens in the scene; she hears each source by the nearest. The
//!   gains are rounded to hundredths and below one hundredth not heard.
//! - **Secrecy**: neither key is ever served (`canvas_scene`'s allowlist
//!   does not hold them); a player is told only a file she sees and how
//!   loud (`table_hear`): never a source's place, radius, id or name.

use serde_json::Value;

use crate::board_fog::Rect;
use crate::board_move::{Scene, crosses};

/// The key of a scene's ambience under `verso.scene`.
pub const SOUND: &str = crate::canvas::SCENE_SOUND;
/// The key of a scene's positional sources under `verso.scene`.
pub const SOUNDS: &str = crate::canvas::SCENE_SOUNDS;
/// What a wall between muffles a sound by: its gain is halved.
pub const MUFFLE: f64 = 0.5;
/// Below this gain, a sound is not heard (and not told).
pub const QUIET: f64 = 0.01;

/// A positional source as the rule needs it, in board units.
#[derive(Debug, Clone, PartialEq)]
pub struct Source {
    pub o: [f64; 2],
    /// Its radius in board units.
    pub radius: f64,
    /// Its file, as the scene's record writes it.
    pub path: String,
    /// Its volume, 0 to 1.
    pub volume: f64,
}

fn finite(v: Option<&Value>) -> Option<f64> {
    v?.as_f64().filter(|x| x.is_finite())
}

/// The positional sources of a scene (`verso.scene.sounds`) on the board:
/// `corner` the scene's corner, `rect` its box (a source outside it is
/// silent), `scale` board units per grid unit.
#[must_use]
pub fn sources_of(scene: &Value, corner: [f64; 2], rect: &Rect, scale: f64) -> Vec<Source> {
    let Some(all) = scene.get(SOUNDS).and_then(Value::as_array) else {
        return Vec::new();
    };
    all.iter()
        .filter_map(|s| {
            let x = finite(s.get("x"))?;
            let y = finite(s.get("y"))?;
            let r = finite(s.get("radius")).filter(|r| *r > 0.0)?;
            let path = s.get("src")?.as_str().filter(|p| !p.is_empty())?;
            let volume = match s.get("volume") {
                None | Some(Value::Null) => 1.0,
                v => finite(v)?.clamp(0.0, 100.0) / 100.0,
            };
            let o = [corner[0] + x, corner[1] + y];
            if o[0] < rect[0] || o[0] > rect[2] || o[1] < rect[1] || o[1] > rect[3] {
                return None;
            }
            Some(Source {
                o,
                radius: r * scale,
                path: path.to_owned(),
                volume,
            })
        })
        .collect()
}

/// How many walls between `a` and `b` muffle a sound: those that stop
/// sight, a door only while shut (`open` says, for a door, whether it is
/// open now: the table's state, else its file's).
#[must_use]
pub fn walls_between(
    scene: &Scene,
    a: [f64; 2],
    b: [f64; 2],
    open: &dyn Fn(&str) -> Option<bool>,
) -> u32 {
    let n = scene
        .walls
        .iter()
        .filter(|w| w.sight)
        .filter(|w| match w.door {
            Some(file) => !open(&w.id).unwrap_or(file),
            None => true,
        })
        .filter(|w| crosses(a, b, &w.line))
        .count();
    u32::try_from(n).unwrap_or(u32::MAX)
}

/// The gain of `source` heard at `at` through `walls` walls: rounded to
/// hundredths, 0 when out of its reach.
#[must_use]
pub fn gain_at(source: &Source, at: [f64; 2], walls: u32) -> f64 {
    let d = (source.o[0] - at[0]).hypot(source.o[1] - at[1]);
    if d >= source.radius {
        return 0.0;
    }
    let muffle = MUFFLE.powi(i32::try_from(walls.min(16)).unwrap_or(16));
    let g = source.volume * (1.0 - d / source.radius) * muffle;
    (g * 100.0).round() / 100.0
}

/// What `listeners` (board points: a player's tokens' centres, the game
/// master's view) hear of the scene's positional sources: each file once,
/// by its loudest, in the order first heard; nothing below [`QUIET`].
/// `scene` is the scene's walls (`Scene::of`), `value` its `verso.scene`.
#[must_use]
pub fn heard(
    scene: &Scene,
    value: &Value,
    listeners: &[[f64; 2]],
    scale: f64,
    open: &dyn Fn(&str) -> Option<bool>,
) -> Vec<(String, f64)> {
    let corner = [scene.rect[0], scene.rect[1]];
    let mut out: Vec<(String, f64)> = Vec::new();
    for s in sources_of(value, corner, &scene.rect, scale) {
        let g = listeners
            .iter()
            .map(|l| {
                let d = (s.o[0] - l[0]).hypot(s.o[1] - l[1]);
                if d >= s.radius {
                    0.0
                } else {
                    gain_at(&s, *l, walls_between(scene, *l, s.o, open))
                }
            })
            .fold(0.0, f64::max);
        if g < QUIET {
            continue;
        }
        match out.iter_mut().find(|(p, _)| *p == s.path) {
            Some((_, was)) => *was = was.max(g),
            None => out.push((s.path, g)),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    //! The rule's shared vectors (`board_sound_vectors.json`): the window's
    //! mirror (`app/ui/src/board/sounds.ts`) reads the same file.
    use super::*;

    #[test]
    fn the_shared_vectors_are_heard_as_they_say() {
        let v: Value = serde_json::from_str(include_str!("board_sound_vectors.json")).unwrap();
        let node = &v["scene"];
        let scene = Scene::of_node(node).unwrap();
        let value = &node["verso"]["scene"];
        let scale = crate::board_vision::scale_of(value);
        assert!((scale - v["scale"].as_f64().unwrap()).abs() < 1e-9);
        assert_eq!(
            sources_of(value, [scene.rect[0], scene.rect[1]], &scene.rect, scale).len() as u64,
            v["sources"].as_u64().unwrap()
        );
        for case in v["cases"].as_array().unwrap() {
            let name = case["name"].as_str().unwrap();
            let listeners: Vec<[f64; 2]> = case["listeners"]
                .as_array()
                .unwrap()
                .iter()
                .map(|p| [p[0].as_f64().unwrap(), p[1].as_f64().unwrap()])
                .collect();
            let open: Vec<String> = case
                .get("open")
                .and_then(Value::as_array)
                .map(|a| {
                    a.iter()
                        .filter_map(|x| x.as_str().map(str::to_owned))
                        .collect()
                })
                .unwrap_or_default();
            let door = |id: &str| open.iter().any(|o| o == id).then_some(true);
            let got = heard(&scene, value, &listeners, scale, &door);
            let want: Vec<(String, f64)> = case["heard"]
                .as_array()
                .unwrap()
                .iter()
                .map(|h| (h[0].as_str().unwrap().to_owned(), h[1].as_f64().unwrap()))
                .collect();
            assert_eq!(got, want, "{name}");
        }
    }

    #[test]
    fn a_source_it_cannot_read_is_silent() {
        let rect = [0.0, 0.0, 100.0, 100.0];
        let scene = serde_json::json!({ "sounds": [
            { "x": 10, "y": 10, "radius": 0, "src": "a.mp3" },
            { "x": 10, "y": 10, "radius": 5, "src": "" },
            { "x": "10", "y": 10, "radius": 5, "src": "a.mp3" },
            { "x": 500, "y": 10, "radius": 5, "src": "a.mp3" },
            { "x": 10, "y": 10, "radius": 5, "src": "a.mp3", "volume": "x" },
            { "x": 10, "y": 10, "radius": 5, "src": "a.mp3", "volume": 250 }
        ] });
        let all = sources_of(&scene, [0.0, 0.0], &rect, 2.0);
        assert_eq!(all.len(), 1);
        assert!((all[0].volume - 1.0).abs() < 1e-9 && (all[0].radius - 10.0).abs() < 1e-9);
        assert!(
            sources_of(&serde_json::json!({ "sounds": {} }), [0.0, 0.0], &rect, 1.0).is_empty()
        );
    }
}
