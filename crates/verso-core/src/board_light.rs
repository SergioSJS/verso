// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Dynamic lighting (ADR 0121 item 11, step T13). Pure: JSON in, squares
//! out; no IO, the same code in the server, the app-as-server and solo
//! play (Q5).
//!
//! - **The scene's light level** is its `verso.scene.light`: `"daylight"`
//!   (absent), `"dim"` or `"dark"`. Only `"dark"` narrows what a token
//!   sees; a level this build cannot read is dark (fails closed: less is
//!   shown). In daylight and dim every square is lit (dim light lets one
//!   see), so a scene that never set it is shown as T12 showed it.
//! - **Lights placed in the scene**: `verso.scene.lights`, an array of
//!   `{"id", "x", "y", "bright", "dim", "angle", "facing", "color"}` — the
//!   place relative to the scene's corner in board units, the two radii in
//!   the grid's units (as a token's range, `board_vision::scale_of`), the
//!   cone as a token's vision (360 all around when absent). One it cannot
//!   read gives no light (fails closed). No bound on their number (the
//!   maintainer, 2026-11-20: Verso caps neither walls nor lights; the cost
//!   is measured, `tests/board_light.rs`).
//! - **A light carried by a token**: its `verso.token.light`, `{"bright",
//!   "dim", "angle", "color"}`, centred on the token where it stands (a
//!   live drag's judged place too), its cone turned as the token's vision
//!   (`vision.facing`).
//! - **Darkvision**: a token's `verso.token.vision.darkvision`, a range in
//!   the grid's units within which darkness does not hide (its sight's own
//!   walls and cone; never past its range).
//! - **What a token sees in the dark** ([`VisionScene::lit_sight`]): its
//!   sight (item 10) narrowed to the squares lit — by any light of the
//!   scene, carried or placed, seen or not — or within its darkvision.
//!   Lit means wholly inside a light's reach among the walls that stop
//!   light (`blocks` of `sight+light`, `light`, or a kind this build does
//!   not know; `sight` and `move` do not), a square in part lit is not lit
//!   (N-B4's rule, as sight's). Bright and dim both light (the difference
//!   is drawn for the game master only).
//! - **Secrecy**: nothing here is served; the projection never serves
//!   `light`, `lights` nor a token's `light` (`canvas_scene`,
//!   `canvas_token`: allowlists). A player is served only the squares her
//!   tokens see, which this narrows.
//!
//! **Light** (the standing rule, measured in T13 first,
//! `tests/board_light.rs`): each light is a sight of its own (`sight_of`,
//! kept by its place, reach, walls and the doors that matter), so a torch
//! carried one cell computes only that light again; the lit squares are the
//! lights' squares put together once per round, and a token's sight is
//! narrowed by one word-wise `and` over its own window.

use std::sync::{Arc, Mutex};

use serde_json::Value;

use crate::board_fog::{Bits, Raster, Rect};
use crate::board_move::Scene;
use crate::board_vision::{Patch, Reach, TokenAt, VisionScene, Walls, sight_of};

/// A scene's light level.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Level {
    Daylight,
    Dim,
    Dark,
}

impl Level {
    /// Its word in the file.
    #[must_use]
    pub fn word(self) -> &'static str {
        match self {
            Self::Daylight => "daylight",
            Self::Dim => "dim",
            Self::Dark => "dark",
        }
    }
}

/// A scene's light level from its `verso.scene` (`light`): absent is
/// daylight, a word this build does not know is dark (fails closed).
#[must_use]
pub fn level_of(scene: &Value) -> Level {
    match scene.get("light") {
        None | Some(Value::Null) => Level::Daylight,
        Some(v) => match v.as_str() {
            Some("daylight") => Level::Daylight,
            Some("dim") => Level::Dim,
            _ => Level::Dark,
        },
    }
}

/// A light's reach: its larger radius (bright or dim) in board units, its
/// cone; `None` when it lights nothing or cannot be read.
fn reach_of(o: &Value, scale: f64) -> Option<(f64, f64)> {
    let o = o.as_object()?;
    let radius = |k: &str| match o.get(k) {
        None | Some(Value::Null) => Some(0.0),
        Some(v) => v.as_f64().filter(|x| x.is_finite() && *x >= 0.0),
    };
    let r = radius("bright")?.max(radius("dim")?) * scale;
    let angle = match o.get("angle") {
        None | Some(Value::Null) => 360.0,
        Some(a) => a.as_f64().filter(|x| x.is_finite() && *x > 0.0)?.min(360.0),
    };
    (r > 0.0).then_some((r, angle))
}

/// The lights placed in a scene (`verso.scene.lights`), as reaches on the
/// board: `corner` is the scene's corner, `rect` its box (a light outside
/// it gives none), `scale` board units per grid unit.
#[must_use]
pub fn lights_of(scene: &Value, corner: [f64; 2], rect: &Rect, scale: f64) -> Vec<Reach> {
    let Some(all) = scene.get("lights").and_then(Value::as_array) else {
        return Vec::new();
    };
    all.iter()
        .filter_map(|l| {
            let (range, angle) = reach_of(l, scale)?;
            let x = l.get("x")?.as_f64().filter(|x| x.is_finite())?;
            let y = l.get("y")?.as_f64().filter(|x| x.is_finite())?;
            let o = [corner[0] + x, corner[1] + y];
            if o[0] < rect[0] || o[0] > rect[2] || o[1] < rect[1] || o[1] > rect[3] {
                return None;
            }
            let facing = l
                .get("facing")
                .and_then(Value::as_f64)
                .filter(|x| x.is_finite())
                .unwrap_or(0.0);
            Some(Reach {
                o,
                range: Some(range),
                angle,
                facing,
            })
        })
        .collect()
}

/// A light carried by a token (`verso.token.light`): its radius in board
/// units and its cone's width; `None` for none.
#[must_use]
pub fn carried_of(node: &Value, scale: f64) -> Option<(f64, f64)> {
    reach_of(node.pointer("/verso/token/light")?, scale)
}

/// A token's darkvision (`verso.token.vision.darkvision`) in board units;
/// `None` for none or one it cannot read.
#[must_use]
pub fn darkvision_of(node: &Value, scale: f64) -> Option<f64> {
    node.pointer("/verso/token/vision/darkvision")?
        .as_f64()
        .filter(|x| x.is_finite() && *x > 0.0)
        .map(|d| d * scale)
}

/// The walls that stop light kept by the scene they were read of.
static LIGHT_WALLS: Mutex<Vec<(Arc<Scene>, Arc<Walls>)>> = Mutex::new(Vec::new());
const LIGHT_WALLS_KEPT: usize = 24;

/// A scene's walls that stop light, kept while the same scene is asked.
#[must_use]
pub fn light_walls_of(scene: &Arc<Scene>) -> Arc<Walls> {
    if let Ok(mut kept) = LIGHT_WALLS.lock()
        && let Some(i) = kept.iter().position(|(s, _)| Arc::ptr_eq(s, scene))
    {
        let hit = kept.remove(i);
        let out = Arc::clone(&hit.1);
        kept.push(hit);
        return out;
    }
    let made = Arc::new(Walls::of_light(scene));
    if let Ok(mut kept) = LIGHT_WALLS.lock() {
        if kept.len() >= LIGHT_WALLS_KEPT {
            kept.remove(0);
        }
        kept.push((Arc::clone(scene), Arc::clone(&made)));
    }
    made
}

/// The squares of `ra` lit by `lights` among `walls`, a door open as
/// `open` says.
#[must_use]
pub fn lit(walls: &Walls, ra: &Raster, lights: &[Reach], open: &dyn Fn(u32) -> bool) -> Bits {
    let mut on = Bits::new(ra.cols, ra.rows, false);
    for r in lights {
        if let Some(p) = sight_of(walls, ra, r, open) {
            p.or_into(&mut on);
        }
    }
    on
}

/// `sight` narrowed to the squares of `lit` (a whole raster's bits) or of
/// `dark` (the token's darkvision, a sight of the same token): `None` when
/// nothing is left.
#[must_use]
pub fn narrow(sight: &Patch, lit: &Bits, dark: Option<&Patch>) -> Option<Patch> {
    let mut bits = sight.bits.clone();
    bits.and(&lit.window(sight.r0, sight.c0, bits.cols, bits.rows));
    if let Some(d) = dark
        && d.r0 >= sight.r0
        && d.c0 >= sight.c0
    {
        bits.or_at(d.r0 - sight.r0, d.c0 - sight.c0, &d.bits);
    }
    bits.any().then_some(Patch {
        r0: sight.r0,
        c0: sight.c0,
        bits,
    })
}

fn centre(r: &Rect) -> [f64; 2] {
    [(r[0] + r[2]) / 2.0, (r[1] + r[3]) / 2.0]
}

/// A door of `walls` open as `door` says for the scene `scene`.
fn opener<'a>(
    walls: &'a Walls,
    scene: &'a str,
    door: &'a dyn Fn(&str, &str) -> Option<bool>,
) -> impl Fn(u32) -> bool + 'a {
    move |i: u32| {
        walls
            .doors
            .get(i as usize)
            .is_some_and(|(id, start)| door(scene, id).unwrap_or(*start))
    }
}

impl VisionScene {
    /// The squares lit now, the tokens standing where `place` says and the
    /// doors as `door` says; `None` when the scene is not dark (every
    /// square lit).
    #[must_use]
    pub fn lit(
        &self,
        place: &dyn Fn(&TokenAt) -> Rect,
        door: &dyn Fn(&str, &str) -> Option<bool>,
    ) -> Option<Bits> {
        let walls = self.light_walls.as_ref()?;
        let mut reaches = self.lights.clone();
        for t in &self.tokens {
            if let Some((range, angle)) = t.light {
                reaches.push(Reach {
                    o: centre(&place(t)),
                    range: Some(range),
                    angle,
                    facing: t.vision.facing,
                });
            }
        }
        let open = opener(walls, &self.id, door);
        Some(lit(walls, &self.raster, &reaches, &open))
    }

    /// The squares a token standing at `at` sees, narrowed to `lit` (the
    /// scene's [`VisionScene::lit`]; `None`: every square lit) or its
    /// darkvision.
    #[must_use]
    pub fn lit_sight(
        &self,
        t: &TokenAt,
        at: &Rect,
        door: &dyn Fn(&str, &str) -> Option<bool>,
        lit: Option<&Bits>,
    ) -> Option<Arc<Patch>> {
        let seen = self.sight(t, at, door)?;
        let Some(lit) = lit else {
            return Some(seen);
        };
        let dark = t.darkvision.and_then(|d| {
            let reach = Reach {
                o: centre(at),
                range: Some(t.vision.range.map_or(d, |r| r.min(d))),
                angle: t.vision.angle,
                facing: t.vision.facing,
            };
            let open = opener(&self.walls, &self.id, door);
            sight_of(&self.walls, &self.raster, &reach, &open)
        });
        narrow(&seen, lit, dark.as_deref()).map(Arc::new)
    }
}

#[cfg(test)]
#[path = "board_light_tests.rs"]
mod tests;
