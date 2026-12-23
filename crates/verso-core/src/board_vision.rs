// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Token vision (ADR 0121 item 10, step T12). Pure: JSON in, squares out;
//! no IO, the same code in the server and the app-as-server (0117, Q5).
//!
//! **A scene with vision** is a scene whose `verso.scene.vision` is set by
//! the game master: `{"scope": "player"|"party"|"token", "live": true,
//! "ghosts": "off"}` — the fog's scope (Q4: per player by default), sight
//! updated during a drag (Q5b: on drop when absent), ghosts (Q18: on when
//! absent). A player is served these three as they are (item 1: they shape
//! only her own view; `canvas_scene`).
//!
//! **A token's vision** is its `verso.token.vision`: `{"range": units,
//! "angle": degrees, "facing": degrees}` — the range in the grid's units
//! (`grid.distance` units a cell of `grid.size` board units; board units
//! with no grid), absent for unlimited (decided 2026-11-17: no forced
//! range); the cone's width (360, all around, when absent) and its middle
//! (0 is east, 90 south). A token with no `vision` sees all around without
//! limit; a range of 0 sees nothing. Never served (`canvas_token`).
//! `darkvision` is T13's (item 11, `board_light`): its sight in the dark.
//!
//! **What a player is shown** (Status 11, decided 2026-11-18 by the
//! maintainer, replacing 2026-11-17's *painted fog wins over sight*: *"a
//! névoa pintada vencer a visão não faz sentido"*): *shown = in sight now
//! or explored or what the game master's painted fog leaves revealed*;
//! painted cover hides only what no token sees nor explored. A scene with
//! vision that he never painted starts covered (`Fogs::of_seen`), so out of
//! sight only what he painted revealed is shown. Worked out per viewer by
//! the server into [`Eyes`] and applied by the projection (`board_fog`'s
//! `Fogs::of_seen`):
//!
//! - the scene's squares served uncovered: in sight, explored, or not
//!   painted (the map's tiles are masked by the same squares, item 9;
//!   [`covered_of`]);
//! - a token (not her own): only while its centre's square is in sight now,
//!   painted or not — explored keeps the map, never a token (Q18), nor does
//!   an area he revealed; a token that leaves her sight leaves a **ghost**;
//! - a players' annotation (T10b's, the server's author stamp): while it lies
//!   wholly in what she is shown (sight or explored);
//! - anything else of the game master's in the scene: only while it lies
//!   wholly in sight now, painted or not (item 15: an explored area serves
//!   nothing that may have changed since);
//! - with no eyes (a path that does not ask the server for them: a share's
//!   reader, a link, the index, a version of the past) nothing of a scene
//!   with vision but its own node and the map he painted revealed (fails
//!   closed: no sight, no memory).
//!
//! **Ghosts** ([`Ghost`]): a token's id, its box where it was last served
//! (relative to the scene's corner) and its public face frozen then (name,
//! picture, size; never the note's path or name, its bar or its state) —
//! made by the server when a token it served leaves the sight of a scope's
//! unit; never moved, renamed or removed by what the token does later.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use serde_json::{Map, Value, json};

use crate::board_fog::{Bits, Made, Raster, Rect, place_of, rect_of, served};
use crate::board_move::Scene;

#[path = "board_vision_sweep.rs"]
mod sweep;
pub use sweep::{
    Patch, Reach, SIGHT_BYTES, SIGHTS_KEPT, Walls, compute, light_of, sight_of, squares_in,
    squares_lit,
};

/// The key of a scene's vision settings under `verso.scene`.
pub const VISION: &str = "vision";

/// The fog's scope (Q4): whose tokens reveal, and whose memory keeps it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Scope {
    /// Each player by their own tokens (the default).
    Player,
    /// The table's players together.
    Party,
    /// Each token its own memory; an account the union of its tokens'.
    Token,
}

impl Scope {
    /// The word the scene keeps.
    #[must_use]
    pub fn word(self) -> &'static str {
        match self {
            Self::Player => "player",
            Self::Party => "party",
            Self::Token => "token",
        }
    }

    /// The scope a word names.
    #[must_use]
    pub fn of_word(w: &str) -> Option<Self> {
        match w {
            "player" => Some(Self::Player),
            "party" => Some(Self::Party),
            "token" => Some(Self::Token),
            _ => None,
        }
    }
}

/// A scene's vision settings.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Settings {
    pub scope: Scope,
    /// Sight follows a drag at most 5 times a second (Q5b); else on drop.
    pub live: bool,
    /// Ghosts are kept and served.
    pub ghosts: bool,
}

impl Settings {
    /// What a scene with vision is when it says nothing more.
    pub const DEFAULT: Self = Self {
        scope: Scope::Player,
        live: false,
        ghosts: true,
    };
}

/// The vision settings of a scene (its `verso.scene`); `None` when the
/// scene has no vision. A `vision` that is no object, or a word this build
/// does not know, reads as the narrowest (fails closed): per player, on
/// drop, and ghosts off for anything but absent.
#[must_use]
pub fn settings_of(scene: &Value) -> Option<Settings> {
    let v = scene.get(VISION)?;
    let Some(o) = v.as_object() else {
        return Some(Settings::DEFAULT);
    };
    Some(Settings {
        scope: o
            .get("scope")
            .and_then(Value::as_str)
            .and_then(Scope::of_word)
            .unwrap_or(Scope::Player),
        live: o.get("live") == Some(&Value::Bool(true)),
        ghosts: o.get("ghosts").is_none(),
    })
}

/// A token's vision, in board units.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Vision {
    /// The range's radius; `None` is unlimited.
    pub range: Option<f64>,
    /// The cone's width in degrees, 360 all around.
    pub angle: f64,
    /// The cone's middle in degrees (0 east, 90 south).
    pub facing: f64,
}

impl Vision {
    /// All around, no limit: a token that says nothing.
    pub const WHOLE: Self = Self {
        range: None,
        angle: 360.0,
        facing: 0.0,
    };
    /// Nothing at all.
    pub const BLIND: Self = Self {
        range: Some(0.0),
        angle: 360.0,
        facing: 0.0,
    };
}

/// How many board units one unit of the grid's measure is: a cell of
/// `size` board units is `distance` units (1 with no grid). A stretched
/// cell (`sizeY`, A11 of 2026-11-19) counts as the geometric mean of its
/// two sides, `sqrt(size · sizeY)` — *chosen in the code*: a range is a
/// circle, and that mean keeps the cell's area (the window's `scaleOf`).
#[must_use]
pub fn scale_of(scene: &Value) -> f64 {
    let g = scene.get("grid");
    let num = |k: &str| {
        g.and_then(|g| g.get(k))
            .and_then(Value::as_f64)
            .filter(|x| x.is_finite() && *x > 0.0)
    };
    match (num("size"), num("distance"), g) {
        (Some(size), Some(distance), Some(g)) => {
            let y = crate::board_teleport::size_y_of(g, size);
            let cell = if y == size { size } else { (size * y).sqrt() };
            cell / distance
        }
        _ => 1.0,
    }
}

/// A token's vision from its node (`verso.token.vision`), its range turned
/// into board units by `scale`. Something it cannot read sees nothing
/// (fails closed).
#[must_use]
pub fn vision_of(node: &Value, scale: f64) -> Vision {
    let Some(v) = node.pointer("/verso/token/vision") else {
        return Vision::WHOLE;
    };
    let Some(o) = v.as_object() else {
        return Vision::BLIND;
    };
    let range = match o.get("range") {
        None | Some(Value::Null) => None,
        Some(r) => match r.as_f64().filter(|x| x.is_finite() && *x >= 0.0) {
            Some(r) => Some(r * scale),
            None => return Vision::BLIND,
        },
    };
    let angle = match o.get("angle") {
        None | Some(Value::Null) => 360.0,
        Some(a) => match a.as_f64().filter(|x| x.is_finite() && *x > 0.0) {
            Some(a) => a.min(360.0),
            None => return Vision::BLIND,
        },
    };
    let facing = o
        .get("facing")
        .and_then(Value::as_f64)
        .filter(|x| x.is_finite())
        .unwrap_or(0.0);
    Vision {
        range,
        angle,
        facing,
    }
}

/// Who sees through a token (decided by the maintainer 2026-11-18: set on
/// the token by the game master): its `verso.token.vision.who`. The game
/// master sees every token's sight whatever it says; it names which
/// players do. Never served (the token's `vision` is not, `canvas_token`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Through {
    /// Absent: the players who edit the token's note (the rule before it).
    Editors,
    /// `"players"`: every player of the table.
    Players,
    /// `"gm"`: no player, the game master alone.
    Master,
    /// An array of account ids: those players only.
    Chosen(Vec<String>),
}

/// The most accounts a token's `who` names; more reads as no player.
pub const WHO_MOST: usize = 256;
/// The longest account id a token's `who` names.
const WHO_ID_MOST: usize = 128;

/// Who sees through a token, from its node. Something it cannot read is
/// the game master alone (fails closed): a word this build does not know,
/// a list with anything but account ids in it, or too long a list.
#[must_use]
pub fn through_of(node: &Value) -> Through {
    let Some(w) = node.pointer("/verso/token/vision/who") else {
        return match node.pointer("/verso/token/vision") {
            // A vision that is no object: the token sees nothing anyway.
            Some(v) if !v.is_object() => Through::Master,
            _ => Through::Editors,
        };
    };
    match w {
        Value::String(s) if s == "players" => Through::Players,
        Value::Array(list) if list.len() <= WHO_MOST => {
            let mut ids = Vec::with_capacity(list.len());
            for x in list {
                match x.as_str() {
                    Some(id)
                        if !id.is_empty()
                            && id.len() <= WHO_ID_MOST
                            && !id.chars().any(char::is_control) =>
                    {
                        ids.push(id.to_owned());
                    }
                    _ => return Through::Master,
                }
            }
            ids.sort();
            ids.dedup();
            Through::Chosen(ids)
        }
        _ => Through::Master,
    }
}

impl Through {
    /// Whether the player `account` sees through the token, `edits`
    /// saying whether she edits its note.
    #[must_use]
    pub fn lets(&self, account: &str, edits: bool) -> bool {
        match self {
            Self::Editors => edits,
            Self::Players => true,
            Self::Master => false,
            Self::Chosen(ids) => ids.binary_search_by(|x| x.as_str().cmp(account)).is_ok(),
        }
    }
}

/// A token in a scene with vision, as sight needs it.
#[derive(Debug, Clone)]
pub struct TokenAt {
    pub id: String,
    /// The note its card names.
    pub note: Option<String>,
    /// Its box on the board.
    pub rect: Rect,
    pub vision: Vision,
    /// Its public face as a ghost keeps it (name, picture, size); `None`
    /// with no face (it leaves no ghost).
    pub face: Option<Map<String, Value>>,
    /// Marked secret by the game master (never served, never a ghost).
    pub secret: bool,
    /// Which players see through it.
    pub through: Through,
    /// The light it carries (T13).
    pub light: Option<crate::board_light::Carried>,
    /// Its darkvision's range in board units (T13).
    pub darkvision: Option<f64>,
}

impl TokenAt {
    /// Its centre.
    #[must_use]
    pub fn centre(&self) -> [f64; 2] {
        centre(&self.rect)
    }
}

fn centre(r: &Rect) -> [f64; 2] {
    [(r[0] + r[2]) / 2.0, (r[1] + r[3]) / 2.0]
}

/// A scene with vision: its box, raster, settings, walls and tokens.
#[derive(Debug, Clone)]
pub struct VisionScene {
    pub id: String,
    pub rect: Rect,
    pub raster: Raster,
    pub settings: Settings,
    /// Board units per unit of the grid's measure.
    pub scale: f64,
    pub walls: Arc<Walls>,
    /// The tokens whose centre lies in it (the smallest scene with vision
    /// that holds it).
    pub tokens: Vec<TokenAt>,
    /// Its light level (T13, `board_light`).
    pub level: crate::board_light::Level,
    /// The lights placed in it, on the board.
    pub lights: Vec<crate::board_light::Lamp>,
    /// The walls that stop light, read only when the scene is dim or dark.
    pub light_walls: Option<Arc<Walls>>,
    /// Its lights drawn for players in their own colours
    /// (`board_light::HUES`, decided 2026-11-21).
    pub hues: bool,
}

/// The walls kept by the scene they were read of (held, so it is the same
/// scene while kept).
static WALLS: Mutex<Vec<(Arc<Scene>, Arc<Walls>)>> = Mutex::new(Vec::new());
/// How many scenes' walls are kept.
const WALLS_KEPT: usize = 24;

/// A scene's walls that stop sight, kept while the same scene is asked.
#[must_use]
pub fn walls_of(scene: &Arc<Scene>) -> Arc<Walls> {
    if let Ok(mut kept) = WALLS.lock()
        && let Some(i) = kept.iter().position(|(s, _)| Arc::ptr_eq(s, scene))
    {
        let hit = kept.remove(i);
        let out = Arc::clone(&hit.1);
        kept.push(hit);
        return out;
    }
    let made = Arc::new(Walls::of(scene));
    if let Ok(mut kept) = WALLS.lock() {
        if kept.len() >= WALLS_KEPT {
            kept.remove(0);
        }
        kept.push((Arc::clone(scene), Arc::clone(&made)));
    }
    made
}

/// The face a ghost keeps of a token's node: its public face's name,
/// picture and size only.
#[must_use]
pub fn ghost_face(node: &Value) -> Option<Map<String, Value>> {
    let face = crate::canvas_token::face_value(node)?;
    Some(
        face.into_iter()
            .filter(|(k, _)| matches!(k.as_str(), "name" | "image" | "size"))
            .collect(),
    )
}

/// The scenes with vision of a board, and their tokens: `els` is each
/// element's id, its JSON (a room's latest, or a file's node wrapped as
/// the room holds it) and the scene it is, when it is one (`scene_cache`).
pub fn scenes_of<'a>(
    els: impl Iterator<Item = (&'a str, &'a Value, Option<Arc<Scene>>)>,
) -> Vec<VisionScene> {
    let mut scenes: Vec<VisionScene> = Vec::new();
    let mut tokens: Vec<(String, &'a Value)> = Vec::new();
    for (id, v, scene) in els {
        let node = v.pointer("/customData/canvas").unwrap_or(v);
        if let Some(sc) = node.get("verso").and_then(|x| x.get("scene")) {
            let (Some(settings), Some(scene)) = (settings_of(sc), scene) else {
                continue;
            };
            let Some(p) = place_of(v) else { continue };
            let rect = rect_of(p);
            let Some(raster) = Raster::of(&rect) else {
                continue;
            };
            let scale = scale_of(sc);
            let level = crate::board_light::level_of(sc);
            let dark = level != crate::board_light::Level::Daylight;
            scenes.push(VisionScene {
                id: id.to_owned(),
                rect,
                raster,
                settings,
                scale,
                walls: walls_of(&scene),
                tokens: Vec::new(),
                level,
                lights: if dark {
                    crate::board_light::lights_of(sc, [p[0], p[1]], &rect, scale)
                } else {
                    Vec::new()
                },
                light_walls: dark.then(|| crate::board_light::light_walls_of(&scene)),
                hues: crate::board_light::hues_of(sc),
            });
        } else if crate::canvas_token::is_token_value(node) {
            tokens.push((id.to_owned(), v));
        }
    }
    for (id, v) in tokens {
        let node = v.pointer("/customData/canvas").unwrap_or(v);
        let Some(p) = place_of(v) else { continue };
        let rect = rect_of(p);
        let c = centre(&rect);
        let home = scenes
            .iter_mut()
            .filter(|s| {
                c[0] >= s.rect[0] && c[0] <= s.rect[2] && c[1] >= s.rect[1] && c[1] <= s.rect[3]
            })
            .min_by(|a, b| {
                let area = |r: &Rect| (r[2] - r[0]) * (r[3] - r[1]);
                area(&a.rect).total_cmp(&area(&b.rect))
            });
        let Some(home) = home else { continue };
        let scale = home.scale;
        home.tokens.push(TokenAt {
            id,
            note: node.get("file").and_then(Value::as_str).map(str::to_owned),
            rect,
            vision: vision_of(node, scale),
            face: ghost_face(node),
            secret: crate::board_sight::is_secret(v),
            through: through_of(node),
            light: crate::board_light::carried_of(node, scale),
            darkvision: crate::board_light::darkvision_of(node, scale),
        });
    }
    scenes
}

impl VisionScene {
    /// The squares a token sees standing at `at` (its box; the room's
    /// accepted place, or a live drag's judged one), a door open as `door`
    /// says (the table's state, `None` for the file's start).
    #[must_use]
    pub fn sight(
        &self,
        t: &TokenAt,
        at: &Rect,
        door: &dyn Fn(&str, &str) -> Option<bool>,
    ) -> Option<Arc<Patch>> {
        let walls = &self.walls;
        let open = |i: u32| {
            walls
                .doors
                .get(i as usize)
                .is_some_and(|(id, start)| door(&self.id, id).unwrap_or(*start))
        };
        let reach = Reach {
            o: centre(at),
            range: t.vision.range,
            angle: t.vision.angle,
            facing: t.vision.facing,
        };
        sight_of(walls, &self.raster, &reach, &open)
    }

    /// The square of the raster a board point lies in, as `(col, row)`.
    #[must_use]
    pub fn square_at(&self, p: [f64; 2]) -> Option<(u32, u32)> {
        square_at(&self.raster, p)
    }
}

/// How many squares before a door are looked at: the squares wholly in sight
/// stop short of the wall the door lies in (measured: none of the eight
/// neighbours of a door seen from 300 units off).
const BEFORE: u32 = 3;

/// Whether one whose sight of `scene` is `insight` (on the squares `ra`) sees
/// the door or the wall `line` of it: a square straight before its middle, on
/// one side or the other, is in her sight, and nothing that stops sight
/// stands between the two (a door shut as `open` says, given how its file
/// starts it). Never a square beside it or past another wall: with small
/// cells the squares round a door reach into the next room, and a player
/// there was told of the door and opened it (the play test of 2026-12-22).
#[must_use]
pub fn faces(
    scene: &Scene,
    line: &[f64; 4],
    (ra, insight): (&Raster, &Bits),
    open: &dyn Fn(&str, bool) -> bool,
) -> bool {
    let (dx, dy) = (line[2] - line[0], line[3] - line[1]);
    let long = dx.hypot(dy);
    if !long.is_finite() || long <= 0.0 {
        return false;
    }
    let mid = [(line[0] + line[2]) / 2.0, (line[1] + line[3]) / 2.0];
    let far = ra.step * f64::from(BEFORE);
    let near: Vec<&crate::board_move::Wall> = scene
        .walls
        .iter()
        .filter(|w| w.sight && !w.door.is_some_and(|start| open(&w.id, start)))
        .filter(|w| {
            let (x, y) = (w.line[0].min(w.line[2]), w.line[1].min(w.line[3]));
            let (x2, y2) = (w.line[0].max(w.line[2]), w.line[1].max(w.line[3]));
            x <= mid[0] + far && x2 >= mid[0] - far && y <= mid[1] + far && y2 >= mid[1] - far
        })
        .collect();
    [1.0, -1.0].into_iter().any(|side| {
        (1..=BEFORE)
            .map(|k| {
                let d = side * ra.step * f64::from(k) / long;
                [mid[0] - dy * d, mid[1] + dx * d]
            })
            // The door's own line does not count: the way starts on it.
            .take_while(|p| {
                !near
                    .iter()
                    .any(|w| crate::board_move::crosses(mid, *p, &w.line))
            })
            .any(|p| square_at(ra, p).is_some_and(|(c, r)| insight.get(c, r)))
    })
}

/// Whether a token whose box is `body` touches the door `line` of `scene`:
/// it stands beside it, no further than a quarter of a cell and not only by
/// a corner, and no wall nor shut door stands between the two. In the dark,
/// where nothing is seen, its player is told of that door (the maintainer,
/// 2026-12-23): she would find it with her hand.
#[must_use]
pub fn touches(
    scene: &Scene,
    line: &[f64; 4],
    body: &Rect,
    open: &dyn Fn(&str, bool) -> bool,
) -> bool {
    let (dx, dy) = (line[2] - line[0], line[3] - line[1]);
    let long = dx.hypot(dy);
    let by = scene.cell.size.min(scene.cell.size_y) / 4.0;
    let boxed = body.iter().all(|v| v.is_finite()) && body[0] <= body[2] && body[1] <= body[3];
    if !(long.is_finite() && by.is_finite() && boxed) || long <= 0.0 || by <= 0.0 {
        return false;
    }
    // Its points a quarter of a cell apart, its ends left out; of a narrow
    // one, its middle.
    let points = ((long / by).floor() as usize).clamp(2, 256);
    // Beside it, never by a corner: what parts the two is square to the door.
    let beside = |on: [f64; 2]| {
        let gap = [
            on[0] - on[0].clamp(body[0], body[2]),
            on[1] - on[1].clamp(body[1], body[3]),
        ];
        let along = (gap[0] * dx + gap[1] * dy).abs() / long;
        gap[0].hypot(gap[1]) <= by + 1e-6 && along <= by / 10.0
    };
    // Its own middle part, for the way to start inside it.
    let inner = |v: f64, lo: f64, hi: f64| {
        let half = (hi - lo) / 2.0;
        let edge = by.min(half);
        v.clamp(lo + edge, hi - edge)
    };
    (1..points).any(|k| {
        let t = k as f64 / points as f64;
        let on = [line[0] + dx * t, line[1] + dy * t];
        if !beside(on) {
            return false;
        }
        let from = [
            inner(on[0], body[0], body[2]),
            inner(on[1], body[1], body[3]),
        ];
        // Up to the door, never onto it: its own line does not count.
        let short = |a: f64, b: f64| a + (b - a) * 0.98;
        let to = [short(from[0], on[0]), short(from[1], on[1])];
        !scene.walls.iter().any(|w| {
            !w.door.is_some_and(|start| open(&w.id, start))
                && crate::board_move::crosses(from, to, &w.line)
        })
    })
}

/// The square of `ra` a board point lies in.
#[must_use]
pub fn square_at(ra: &Raster, p: [f64; 2]) -> Option<(u32, u32)> {
    let (c, r) = ((p[0] - ra.x) / ra.step, (p[1] - ra.y) / ra.step);
    if !(c.is_finite() && r.is_finite()) || c < 0.0 || r < 0.0 {
        return None;
    }
    let (c, r) = (c.floor() as u32, r.floor() as u32);
    (c < ra.cols && r < ra.rows).then_some((c, r))
}

/// A ghost: where a token was last served, and its face then.
#[derive(Debug, Clone, PartialEq)]
pub struct Ghost {
    pub id: String,
    /// Its box relative to the scene's corner: `x, y, width, height`.
    pub at: [f64; 4],
    pub face: Map<String, Value>,
}

impl Ghost {
    /// As a player is served it.
    #[must_use]
    pub fn served(&self) -> Value {
        json!({ "id": self.id, "x": self.at[0], "y": self.at[1], "w": self.at[2], "h": self.at[3],
            "face": Value::Object(self.face.clone()) })
    }

    /// Its centre on the board, for the scene at `ra`.
    #[must_use]
    pub fn centre_on(&self, ra: &Raster) -> [f64; 2] {
        [
            ra.x + self.at[0] + self.at[2] / 2.0,
            ra.y + self.at[1] + self.at[3] / 2.0,
        ]
    }
}

/// What a viewer is shown of one scene with vision.
#[derive(Debug)]
pub struct SceneView {
    /// The squares wholly in sight now (of the viewer's tokens, by the scope).
    pub insight: Bits,
    /// In sight or explored.
    pub shown: Bits,
    pub ghosts: Vec<Ghost>,
    /// The boxes of the tokens it is the sight of: the doors they touch are
    /// told in the dark too ([`touches`]).
    pub bodies: Vec<Rect>,
    /// The light she sees (T13, C of 2026-11-20): drawn only.
    pub glow: Option<crate::board_light::Glow>,
    memo: Mutex<Option<Memo>>,
}

/// A view laid on a scene's painted fog, kept with the view.
#[derive(Debug, Clone)]
struct Memo {
    painted: Arc<Made>,
    seen: Arc<Seen>,
}

impl SceneView {
    /// A view of its squares in sight, explored, and its ghosts.
    #[must_use]
    pub fn new(insight: Bits, explored: Option<&Bits>, ghosts: Vec<Ghost>) -> Self {
        let mut shown = insight.clone();
        if let Some(e) = explored {
            shown.or(e);
        }
        Self {
            insight,
            shown,
            ghosts,
            bodies: Vec::new(),
            glow: None,
            memo: Mutex::new(None),
        }
    }

    /// The view with the scene's light she sees: `lit` (the scene's lit
    /// squares now) cut to her sight.
    #[must_use]
    pub fn with_glow(mut self, lit: Option<&crate::board_light::Lit>) -> Self {
        self.glow = lit.and_then(|l| l.seen_by(&self.insight));
        self
    }

    /// The view with the tokens it is the sight of.
    #[must_use]
    pub fn with_bodies(mut self, bodies: Vec<Rect>) -> Self {
        self.bodies = bodies;
        self
    }

    /// Whether two views show the same.
    #[must_use]
    pub fn same(&self, other: &Self) -> bool {
        self.insight == other.insight
            && self.shown == other.shown
            && self.ghosts == other.ghosts
            && self.bodies == other.bodies
            && self.glow == other.glow
    }
}

/// What one viewer sees of a board's scenes with vision, by scene id. Empty
/// for a path that does not ask: a scene with vision is then covered whole.
#[derive(Debug, Default, Clone)]
pub struct Eyes {
    pub scenes: BTreeMap<String, Arc<SceneView>>,
    /// The lit squares of the scenes without vision that are dim or dark
    /// (T13, rule A of 2026-11-20: visual only), by scene id: the same for
    /// every viewer, cut to what the painted fog leaves her when served.
    pub glows: BTreeMap<String, Arc<(Raster, crate::board_light::Lit)>>,
    /// The viewer's window is at no table (a share of a plain folder): no
    /// map is served it as tiles, so the map card of a scene whose picture
    /// it is not told stays the locked card (`board_sight::hidden_maps`).
    pub no_table: bool,
}

impl Eyes {
    /// No eyes: what a reader with no token sees.
    #[must_use]
    pub fn none() -> Arc<Self> {
        Arc::new(Self::default())
    }
}

/// A scene's painted fog and a viewer's view of it, put together.
#[derive(Debug)]
pub struct Seen {
    /// The painted squares (1 is covered).
    pub painted: Arc<Made>,
    /// Covered for this viewer: painted and neither in sight nor explored —
    /// what the scene's node and its tiles are served as ([`covered_of`]).
    pub covered: Arc<Made>,
    /// Not in sight now: what an element of the game master's must not
    /// touch (painted or not, Status 11 as decided 2026-11-18).
    pub strict: Bits,
    /// In sight now (empty with no view).
    pub insight: Bits,
    /// In sight now or explored (empty with no view): where a shown
    /// teleport point is served (ADR 0121 item 21; the gate of 2026-11-18,
    /// B2).
    pub shown: Bits,
    /// The light she sees, as served in `verso.scene.glow` (T13, C).
    pub glow: Option<Value>,
}

/// The viewer's `view` (none: covered whole) laid on the scene's `painted`
/// squares; kept with the view, so a projection made again for every
/// change of the board does not make it again.
#[must_use]
pub fn seen(view: Option<&Arc<SceneView>>, painted: &Arc<Made>) -> Arc<Seen> {
    let ra = painted.raster;
    let fits = |b: &Bits| b.cols == ra.cols && b.rows == ra.rows;
    let view = view.filter(|v| fits(&v.insight) && fits(&v.shown));
    if let Some(v) = view
        && let Ok(m) = v.memo.lock()
        && let Some(m) = m.as_ref()
        && Arc::ptr_eq(&m.painted, painted)
    {
        return Arc::clone(&m.seen);
    }
    let (insight, shown, ghosts) = match view {
        Some(v) => (v.insight.clone(), v.shown.clone(), v.ghosts.as_slice()),
        None => (
            Bits::new(ra.cols, ra.rows, false),
            Bits::new(ra.cols, ra.rows, false),
            &[][..],
        ),
    };
    let covered = covered_of(&painted.bits, &shown);
    let mut strict = insight.clone();
    strict.not();
    let mut out = served(&ra, &covered);
    if let Some(o) = out.as_object_mut() {
        if insight.any() {
            o.insert(
                "sight".to_owned(),
                json!(crate::board_fog::bits_text(&insight)),
            );
        }
        if !ghosts.is_empty() {
            o.insert(
                "ghosts".to_owned(),
                Value::Array(ghosts.iter().map(Ghost::served).collect()),
            );
        }
    }
    let seen = Arc::new(Seen {
        painted: Arc::clone(painted),
        covered: Arc::new(Made {
            raster: ra,
            bits: covered,
            served: out,
        }),
        strict,
        insight,
        shown,
        glow: view.and_then(|v| v.glow.as_ref()).map(|g| g.served(&ra)),
    });
    if let Some(v) = view
        && let Ok(mut m) = v.memo.lock()
    {
        *m = Some(Memo {
            painted: Arc::clone(painted),
            seen: Arc::clone(&seen),
        });
    }
    seen
}

/// The squares covered to a viewer shown `shown` (in sight or explored) of
/// a scene painted `painted` (Status 11, decided 2026-11-18): painted and
/// not shown — painted cover never hides what a token sees or saw.
#[must_use]
pub fn covered_of(painted: &Bits, shown: &Bits) -> Bits {
    let mut c = painted.clone();
    c.clear_where(shown);
    c
}

/// Whether the element `v` is a players' annotation (T10b): the server's
/// author stamp on it.
#[must_use]
pub fn is_annotation(v: &Value) -> bool {
    let by = |o: Option<&Value>| {
        o.and_then(|x| x.get(crate::canvas_keys::AUTHOR))
            .is_some_and(|b| !b.is_null())
    };
    match v.pointer("/customData/canvas") {
        Some(n) => by(n.get("verso")),
        None => by(v.pointer("/customData/verso")) || by(v.get("verso")),
    }
}

#[cfg(test)]
#[path = "board_vision_tests.rs"]
mod tests;
