// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Light in a scene **without** character vision (ADR 0121 item 11, the
//! maintainer's rule A of 2026-11-20): visual only — the darkness and the
//! glow are drawn, nothing is hidden. A player's window is drawn the glow
//! from the squares the server serves (`verso.scene.glow`, [`Glow`]), never
//! from a light: so the lit squares of such a scene are made here, on the
//! server, as a scene with vision's are (`VisionScene::lit`), with the same
//! sweep over the walls that stop light, and served cut to what the painted
//! fog leaves her (`board_sight`).

use std::sync::Arc;

use serde_json::Value;

use super::{
    Carried, Lamp, Level, Lit, carried_of, hues_of, level_of, light_walls_of, lights_of, lit_hued,
    opener,
};
use crate::board_fog::{Raster, Rect, place_of, rect_of};
use crate::board_move::Scene;
use crate::board_vision::{Walls, scale_of, settings_of, vision_of};

/// A token carrying a light in a lit scene: its id, its box, its light and
/// the way its vision faces (a light turns with it).
#[derive(Debug, Clone)]
pub struct Bearer {
    pub id: String,
    pub rect: Rect,
    pub light: Carried,
    pub facing: f64,
    /// Withheld from every player (secret; the server also marks one under
    /// the painted fog): it lights nothing they are served (B1).
    pub withheld: bool,
}

/// A scene with no vision, dim or dark, and the lights in it.
#[derive(Debug, Clone)]
pub struct LitScene {
    pub id: String,
    pub rect: Rect,
    pub raster: Raster,
    pub level: Level,
    pub lights: Vec<Lamp>,
    pub bearers: Vec<Bearer>,
    pub light_walls: Arc<Walls>,
    /// Its lights drawn for players in their own colours (`HUES`).
    pub hues: bool,
}

fn centre(r: &Rect) -> [f64; 2] {
    [(r[0] + r[2]) / 2.0, (r[1] + r[3]) / 2.0]
}

/// The scenes of a board with no vision that are dim or dark and hold a
/// light (placed, or carried by a token whose centre lies in it — the
/// smallest such scene), as `board_vision::scenes_of` reads its elements.
pub fn lit_scenes_of<'a>(
    els: impl Iterator<Item = (&'a str, &'a Value, Option<Arc<Scene>>)>,
) -> Vec<LitScene> {
    let mut scenes: Vec<(LitScene, f64)> = Vec::new();
    let mut tokens: Vec<(String, &'a Value)> = Vec::new();
    for (id, v, scene) in els {
        let node = v.pointer("/customData/canvas").unwrap_or(v);
        if let Some(sc) = node.get("verso").and_then(|x| x.get("scene")) {
            let level = level_of(sc);
            if settings_of(sc).is_some() || level == Level::Daylight {
                continue;
            }
            let (Some(scene), Some(p)) = (scene, place_of(v)) else {
                continue;
            };
            let rect = rect_of(p);
            let Some(raster) = Raster::of(&rect) else {
                continue;
            };
            let scale = scale_of(sc);
            scenes.push((
                LitScene {
                    id: id.to_owned(),
                    rect,
                    raster,
                    level,
                    lights: lights_of(sc, [p[0], p[1]], &rect, scale),
                    bearers: Vec::new(),
                    light_walls: light_walls_of(&scene),
                    hues: hues_of(sc),
                },
                scale,
            ));
        } else if crate::canvas_token::is_token_value(node)
            && node.pointer("/verso/token/light").is_some()
        {
            tokens.push((id.to_owned(), v));
        }
    }
    for (id, v) in tokens {
        let node = v.pointer("/customData/canvas").unwrap_or(v);
        let Some(p) = place_of(v) else { continue };
        let rect = rect_of(p);
        let c = centre(&rect);
        let area = |r: &Rect| (r[2] - r[0]) * (r[3] - r[1]);
        let home = scenes
            .iter_mut()
            .filter(|(s, _)| {
                c[0] >= s.rect[0] && c[0] <= s.rect[2] && c[1] >= s.rect[1] && c[1] <= s.rect[3]
            })
            .min_by(|a, b| area(&a.0.rect).total_cmp(&area(&b.0.rect)));
        let Some((home, scale)) = home else { continue };
        if let Some(light) = carried_of(node, *scale) {
            home.bearers.push(Bearer {
                id,
                rect,
                light,
                facing: vision_of(node, *scale).facing,
                withheld: crate::board_sight::is_secret(v),
            });
        }
    }
    scenes
        .into_iter()
        .map(|(s, _)| s)
        .filter(|s| !s.lights.is_empty() || !s.bearers.is_empty())
        .collect()
}

impl LitScene {
    /// Its squares lit now, a bearer standing where `place` says (its id
    /// and its box in the file) and the doors as `door` says.
    #[must_use]
    pub fn lit(
        &self,
        place: &dyn Fn(&str, &Rect) -> Rect,
        door: &dyn Fn(&str, &str) -> Option<bool>,
    ) -> Lit {
        let mut lamps = self.lights.clone();
        lamps.extend(
            self.bearers
                .iter()
                .filter(|b| !b.withheld)
                .map(|b| b.light.at(&place(&b.id, &b.rect), b.facing)),
        );
        let open = opener(&self.light_walls, &self.id, door);
        lit_hued(&self.light_walls, &self.raster, &lamps, &open, self.hues)
    }
}
