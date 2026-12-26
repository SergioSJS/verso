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
//!   see), and a token sees its whole line of sight there, past its range
//!   (the maintainer, 2026-11-21): only a wall hides, in a scene whose
//!   character vision is on.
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
//!   (`vision.facing`). A token withheld from every player (secret, or
//!   under the painted fog of a scene without vision) lights nothing they
//!   are served (Fable 2026-11-21 server B1, `[PROPOSED]`): the game
//!   master's window, served the file whole, still draws it.
//! - **Darkvision**: a token's `verso.token.vision.darkvision`, a range in
//!   the grid's units within which darkness does not hide (its sight's own
//!   walls and cone; never past its range).
//! - **What a token sees in the dark** ([`VisionScene::lit_sight`]): its
//!   sight (item 10) narrowed to the squares lit — by any light of the
//!   scene, carried or placed, seen or not — or within its darkvision.
//!   A square (of the fog's raster, 8 units) is lit by a light when the
//!   light's disc touches it — the square's nearest point strictly within
//!   the exact radius (the maintainer, 2026-11-23) — and its **centre** is
//!   inside the light's cone and its line of sight among the walls that
//!   stop light (`blocks` of `sight+light`, `light`, or a kind this build
//!   does not know; `sight` and `move` do not): `squares_lit`. From
//!   2026-11-21 to 2026-11-23 the radius too was judged by the centre;
//!   before that, a square had to be wholly inside. N-B4's rule (wholly in)
//!   stays the token's own sight's, which a lit square only narrows. Bright
//!   and dim both light; the bright core drawn ([`within`]) is still the
//!   lit squares whose centre is within the bright radius.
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
use crate::board_vision::{Patch, Reach, TokenAt, VisionScene, Walls, light_of, sight_of};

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

/// A light as the core reads it (placed or carried): its reach (the larger
/// radius, its cone), its bright radius in board units, and whether it
/// flickers (`"flicker": true`, drawn only: ADR 0121 item 11, D).
#[derive(Debug, Clone, Copy)]
pub struct Lamp {
    pub reach: Reach,
    pub bright: f64,
    pub waver: bool,
    /// Its colour (`"#rrggbb"`), drawn for a player only in a scene whose
    /// lights show in their own colours ([`HUES`]).
    pub hue: Option<[u8; 3]>,
}

/// A light's reach as a viewer's window draws it (the maintainer,
/// 2026-11-23: *"círculo, a gente precisa de raio só"*): its centre, its
/// bright and dim radii and its cone, in board units. Served only for a
/// light that lights a square she sees (`Glow::rings`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Ring {
    pub o: [f64; 2],
    pub bright: f64,
    pub dim: f64,
    pub angle: f64,
    pub facing: f64,
}

/// A scene's switch "each light in its own colour" (`verso.scene.hues:
/// true`; ADR 0121 item 11, DECIDED 2026-11-21): on, a player's glow is
/// drawn in the colour of the light nearest each of her lit squares; off
/// (absent), warm, and no light's colour is served. The game master's; not
/// a public key (`canvas_scene`), so no player is served the switch.
pub const HUES: &str = "hues";

/// Whether a scene (its `verso.scene`) shows its lights in their colours.
#[must_use]
pub fn hues_of(scene: &Value) -> bool {
    scene.get(HUES) == Some(&Value::Bool(true))
}

/// A colour written `#rrggbb`; `None` for anything else.
#[must_use]
pub fn hue_of(v: Option<&Value>) -> Option<[u8; 3]> {
    let s = v?.as_str()?.strip_prefix('#')?;
    if s.len() != 6 || !s.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let n = u32::from_str_radix(s, 16).ok()?;
    Some([(n >> 16) as u8, (n >> 8) as u8, n as u8])
}

/// A light carried by a token, before it stands anywhere: its larger
/// radius and cone's width, its bright radius (board units), its flicker.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Carried {
    pub range: f64,
    pub angle: f64,
    pub bright: f64,
    pub waver: bool,
    pub hue: Option<[u8; 3]>,
}

/// A light's radii and cone from its record; `None` when it lights nothing
/// or cannot be read.
fn carried(o: &Value, scale: f64) -> Option<Carried> {
    let o = o.as_object()?;
    // Put out (`off`, the game master's flame on the token, 2026-11-23): its
    // radii kept for when it is lit again, lighting nothing meanwhile.
    if o.get("off") == Some(&Value::Bool(true)) {
        return None;
    }
    let radius = |k: &str| match o.get(k) {
        None | Some(Value::Null) => Some(0.0),
        Some(v) => v.as_f64().filter(|x| x.is_finite() && *x >= 0.0),
    };
    let bright = radius("bright")? * scale;
    let r = bright.max(radius("dim")? * scale);
    let angle = match o.get("angle") {
        None | Some(Value::Null) => 360.0,
        Some(a) => a.as_f64().filter(|x| x.is_finite() && *x > 0.0)?.min(360.0),
    };
    (r > 0.0).then_some(Carried {
        range: r,
        angle,
        bright,
        waver: o.get("flicker") == Some(&Value::Bool(true)),
        hue: hue_of(o.get("color")),
    })
}

/// The lights placed in a scene (`verso.scene.lights`), on the board:
/// `corner` is the scene's corner, `rect` its box (a light outside it
/// gives none), `scale` board units per grid unit.
#[must_use]
pub fn lights_of(scene: &Value, corner: [f64; 2], rect: &Rect, scale: f64) -> Vec<Lamp> {
    let Some(all) = scene.get("lights").and_then(Value::as_array) else {
        return Vec::new();
    };
    all.iter()
        .filter_map(|l| {
            let c = carried(l, scale)?;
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
            Some(Lamp {
                reach: Reach {
                    o,
                    range: Some(c.range),
                    angle: c.angle,
                    facing,
                },
                bright: c.bright,
                waver: c.waver,
                hue: c.hue,
            })
        })
        .collect()
}

/// A light carried by a token (`verso.token.light`); `None` for none, or
/// for one put out (`off`).
#[must_use]
pub fn carried_of(node: &Value, scale: f64) -> Option<Carried> {
    carried(node.pointer("/verso/token/light")?, scale)
}

impl Carried {
    /// The lamp it is standing at `at` (a box), turned as `facing`.
    #[must_use]
    pub fn at(&self, at: &Rect, facing: f64) -> Lamp {
        Lamp {
            reach: Reach {
                o: centre(at),
                range: Some(self.range),
                angle: self.angle,
                facing,
            },
            bright: self.bright,
            waver: self.waver,
            hue: self.hue,
        }
    }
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
        if let Some(p) = light_of(walls, ra, r, open) {
            p.or_into(&mut on);
        }
    }
    on
}

/// A scene's lit squares now (ADR 0121 item 11): `any` lit by some light
/// (bright or dim: what sight is narrowed to in the dark), `core` within
/// some light's bright radius, `waver` lit by a light that flickers — the
/// last two drawn only (the glow, C and D of 2026-11-20).
#[derive(Debug, Clone, PartialEq)]
pub struct Lit {
    pub any: Bits,
    pub core: Bits,
    pub waver: Bits,
    /// Each light that lights a square, its reach and the squares it lights'
    /// box (`r0, c0, r1, c1`): what a viewer is told of it when one of them
    /// is in her sight.
    pub rings: Vec<(Ring, [u32; 4])>,
    /// In a scene whose lights show in their colours ([`HUES`]): each
    /// colour and the squares whose nearest light has it (a square whose
    /// nearest light has none stays warm, in none). Empty otherwise.
    pub hues: Vec<([u8; 3], Bits)>,
}

/// The most colours a scene's lit squares are drawn in (a light of a
/// further colour is drawn warm): the message stays small.
pub const HUES_MAX: usize = 16;

/// [`lit`] of `lamps`, with their bright cores and their flicker.
#[must_use]
pub fn lit_of(walls: &Walls, ra: &Raster, lamps: &[Lamp], open: &dyn Fn(u32) -> bool) -> Lit {
    lit_hued(walls, ra, lamps, open, false)
}

/// [`lit_of`], and with `hues` each lit square's nearest light's colour.
#[must_use]
pub fn lit_hued(
    walls: &Walls,
    ra: &Raster,
    lamps: &[Lamp],
    open: &dyn Fn(u32) -> bool,
    hues: bool,
) -> Lit {
    let mut any = Bits::new(ra.cols, ra.rows, false);
    let mut core = Bits::new(ra.cols, ra.rows, false);
    let mut waver = Bits::new(ra.cols, ra.rows, false);
    let mut near = hues.then(|| Nearest::new(ra));
    let mut rings = Vec::new();
    for l in lamps {
        let Some(p) = light_of(walls, ra, &l.reach, open) else {
            continue;
        };
        rings.push((
            Ring {
                o: l.reach.o,
                bright: l.bright,
                dim: l.reach.range.unwrap_or(l.bright),
                angle: l.reach.angle,
                facing: l.reach.facing,
            },
            [
                p.r0,
                p.c0,
                p.r0 + p.bits.rows.saturating_sub(1),
                p.c0 + p.bits.cols.saturating_sub(1),
            ],
        ));
        p.or_into(&mut any);
        if l.waver {
            p.or_into(&mut waver);
        }
        if l.bright > 0.0 {
            within(&p, ra, l.reach.o, l.bright).or_into(&mut core);
        }
        if let Some(n) = near.as_mut() {
            n.take(&p, ra, l);
        }
    }
    Lit {
        any,
        core,
        waver,
        rings,
        hues: near.map(Nearest::hues).unwrap_or_default(),
    }
}

/// Each square's nearest light so far, and its colour's index (0: none).
struct Nearest {
    d2: Vec<f64>,
    of: Vec<u8>,
    palette: Vec<[u8; 3]>,
    cols: u32,
    rows: u32,
}

impl Nearest {
    fn new(ra: &Raster) -> Self {
        let n = ra.cols as usize * ra.rows as usize;
        Self {
            d2: vec![f64::INFINITY; n],
            of: vec![0; n],
            palette: Vec::new(),
            cols: ra.cols,
            rows: ra.rows,
        }
    }

    fn take(&mut self, p: &Patch, ra: &Raster, l: &Lamp) {
        let idx = match l.hue {
            None => 0,
            Some(h) => match self.palette.iter().position(|x| *x == h) {
                Some(i) => i + 1,
                None if self.palette.len() < HUES_MAX => {
                    self.palette.push(h);
                    self.palette.len()
                }
                None => 0,
            },
        };
        let s = ra.step;
        for r in 0..p.bits.rows {
            let gr = p.r0 + r;
            let dy = ra.y + (f64::from(gr) + 0.5) * s - l.reach.o[1];
            for c in 0..p.bits.cols {
                if !p.bits.get(c, r) {
                    continue;
                }
                let gc = p.c0 + c;
                let dx = ra.x + (f64::from(gc) + 0.5) * s - l.reach.o[0];
                let i = gr as usize * self.cols as usize + gc as usize;
                let d = dx * dx + dy * dy;
                if d < self.d2[i] {
                    self.d2[i] = d;
                    self.of[i] = idx as u8;
                }
            }
        }
    }

    fn hues(self) -> Vec<([u8; 3], Bits)> {
        let mut out: Vec<([u8; 3], Bits)> = self
            .palette
            .iter()
            .map(|h| (*h, Bits::new(self.cols, self.rows, false)))
            .collect();
        for r in 0..self.rows {
            for c in 0..self.cols {
                let k = self.of[r as usize * self.cols as usize + c as usize] as usize;
                if k > 0
                    && let Some((_, b)) = out.get_mut(k - 1)
                {
                    b.fill(r, c, c, true);
                }
            }
        }
        out.retain(|(_, b)| b.any());
        out
    }
}

/// The squares of `p` whose centre is within `r` of `o`: a light's bright
/// core cut from its reach, with no second sweep. The core keeps the
/// centre's rule of 2026-11-21; the reach itself holds every square its
/// disc touches since 2026-11-23 (`squares_lit`).
#[must_use]
pub fn within(p: &Patch, ra: &Raster, o: [f64; 2], r: f64) -> Patch {
    let mut disc = Bits::new(p.bits.cols, p.bits.rows, false);
    let s = ra.step;
    for pr in 0..p.bits.rows {
        let yc = ra.y + (f64::from(p.r0 + pr) + 0.5) * s;
        let dy = (yc - o[1]).abs();
        if dy > r {
            continue;
        }
        let half = (r * r - dy * dy).sqrt();
        // Columns whose centre lies within o.x ± half, relative to the patch.
        let lo = ((o[0] - half - ra.x) / s - 0.5).ceil() - f64::from(p.c0);
        let hi = ((o[0] + half - ra.x) / s - 0.5).floor() - f64::from(p.c0);
        let last = f64::from(p.bits.cols) - 1.0;
        let (lo, hi) = (lo.max(0.0), hi.min(last));
        if hi >= lo {
            disc.fill(pr, lo as u32, hi as u32, true);
        }
    }
    disc.and(&p.bits);
    Patch {
        r0: p.r0,
        c0: p.c0,
        bits: disc,
    }
}

/// What one viewer is drawn of a scene's light (C, 2026-11-20): only the
/// squares she sees — lit, within a bright core — whether any of them
/// flickers, and the reach of each light that lights one of them (the
/// maintainer, 2026-11-23: drawn round from its radius). Never a light's
/// name or colour.
#[derive(Debug, Clone, PartialEq)]
pub struct Glow {
    pub lit: Bits,
    pub core: Bits,
    pub waver: bool,
    pub rings: Vec<Ring>,
    /// Her lit squares by their nearest light's colour, only in a scene
    /// whose lights show in their colours ([`HUES`]); empty otherwise.
    pub hues: Vec<([u8; 3], Bits)>,
}

impl Lit {
    /// Its squares within `shown` (a viewer's sight, or a scene's squares
    /// not covered); `None` when none is lit there.
    #[must_use]
    pub fn seen_by(&self, shown: &Bits) -> Option<Glow> {
        let mut lit = self.any.clone();
        lit.and(shown);
        if !lit.any() {
            return None;
        }
        let mut core = self.core.clone();
        core.and(&lit);
        let mut waver = self.waver.clone();
        waver.and(&lit);
        let hues = self
            .hues
            .iter()
            .filter_map(|(h, b)| {
                let mut b = b.clone();
                b.and(&lit);
                b.any().then_some((*h, b))
            })
            .collect();
        // The lights that light a square she sees: their reach, to draw.
        let rings = self
            .rings
            .iter()
            .filter(|(_, [r0, c0, r1, c1])| {
                (*r0..=*r1).any(|r| {
                    r < lit.rows && lit.any_in(r, *c0, (*c1).min(lit.cols.saturating_sub(1)))
                })
            })
            .map(|(ring, _)| *ring)
            .collect();
        Some(Glow {
            lit,
            core,
            waver: waver.any(),
            rings,
            hues,
        })
    }
}

impl Glow {
    /// Its lit squares packed as a served fog's (`board_fog::bits_text`):
    /// the `lit` of [`Glow::served`].
    #[must_use]
    pub fn lit_text(&self) -> String {
        crate::board_fog::bits_text(&self.lit)
    }

    /// Each light that lights what she sees, as its reach (the maintainer,
    /// 2026-11-23): `[x, y, b, d, a, f]` in the raster's squares from its
    /// corner — centre, bright and dim radii, cone and its middle in
    /// degrees, to the hundredth. The `rings` of [`Glow::served`], and of
    /// the game master's view of her (`table_sight_view`): one encoding.
    #[must_use]
    pub fn rings_on(&self, ra: &Raster) -> Vec<[f64; 6]> {
        let q = |v: f64| (v * 100.0).round() / 100.0;
        self.rings
            .iter()
            .map(|r| {
                [
                    q((r.o[0] - ra.x) / ra.step),
                    q((r.o[1] - ra.y) / ra.step),
                    q(r.bright / ra.step),
                    q(r.dim / ra.step),
                    q(r.angle),
                    q(r.facing),
                ]
            })
            .collect()
    }

    /// As a player is served it, in `verso.scene.glow`: the squares packed
    /// as a served fog's (`board_fog::bits_text`), its keys words of no
    /// light's record (`lit`, `core`, `waver`; never `light`, `bright` nor
    /// `dim`, the canaries' words).
    #[must_use]
    pub fn served(&self, ra: &Raster) -> Value {
        let mut o = serde_json::json!({ "v": 1, "step": ra.step, "cols": ra.cols, "rows": ra.rows,
            "lit": self.lit_text() });
        if self.core.any() {
            o["core"] = Value::String(crate::board_fog::bits_text(&self.core));
        }
        if self.waver {
            o["waver"] = Value::Bool(true);
        }
        // Each light that lights what she sees, as its reach ([`Glow::rings_on`]).
        // Drawn round; the walls' shadows stay the squares'.
        if !self.rings.is_empty() {
            o["rings"] = serde_json::json!(self.rings_on(ra));
        }
        // Each light in its own colour (the scene's switch, DECIDED
        // 2026-11-21): her squares by colour, never a light, its place nor
        // its radius; with the switch off nothing of a colour.
        if !self.hues.is_empty() {
            o["tint"] = Value::Array(
                self.hues
                    .iter()
                    .map(|(h, b)| {
                        serde_json::json!({
                            "c": format!("#{:02x}{:02x}{:02x}", h[0], h[1], h[2]),
                            "on": crate::board_fog::bits_text(b),
                        })
                    })
                    .collect(),
            );
        }
        o
    }
}

/// How dark a scene is drawn (B, 2026-11-20: the level is no secret): 0
/// daylight, 1 dim, 2 dark — served as `verso.scene.gloom` (a number; the
/// level's own key and words stay the game master's).
#[must_use]
pub fn gloom_of(level: Level) -> u8 {
    match level {
        Level::Daylight => 0,
        Level::Dim => 1,
        Level::Dark => 2,
    }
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
pub(crate) fn opener<'a>(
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
    /// doors as `door` says; `None` in daylight (every square lit, nothing
    /// drawn).
    #[must_use]
    pub fn lit(
        &self,
        place: &dyn Fn(&TokenAt) -> Rect,
        door: &dyn Fn(&str, &str) -> Option<bool>,
    ) -> Option<Lit> {
        let walls = self.light_walls.as_ref()?;
        let mut lamps = self.lights.clone();
        // A secret token's light lights nothing a player is served (Fable
        // 2026-11-21 server B1, `[PROPOSED]` in ADR 0121 item 11): its
        // squares, and its bright core centred on it, would say its place.
        for t in self.tokens.iter().filter(|t| !t.secret) {
            if let Some(c) = &t.light {
                lamps.push(c.at(&place(t), t.vision.facing));
            }
        }
        let open = opener(walls, &self.id, door);
        Some(lit_hued(walls, &self.raster, &lamps, &open, self.hues))
    }

    /// The squares a token standing at `at` sees (the maintainer's rule A
    /// of 2026-11-20, replacing *sight narrowed to lit ∩ range*): in a dark
    /// scene, whatever is lit (`lit`, the scene's [`VisionScene::lit`]) in
    /// its line of sight — walls and its cone only, **beyond its range**
    /// (a torch-lit room seen down a corridor) — and what is unlit only
    /// within its darkvision (never past its range). In daylight (the
    /// maintainer, 2026-11-21: *"ver tudo, mas se tiver com visão de tokens
    /// ativo e tiver uma parede, aí tampa"*) and in dim, which shows what
    /// daylight shows, its whole line of sight: walls and its cone only,
    /// **no range**. A token that sees nothing (a range of 0, a vision this
    /// build cannot read: `Vision::BLIND`) sees nothing in any light (fails
    /// closed).
    #[must_use]
    pub fn lit_sight(
        &self,
        t: &TokenAt,
        at: &Rect,
        door: &dyn Fn(&str, &str) -> Option<bool>,
        lit: Option<&Bits>,
    ) -> Option<Arc<Patch>> {
        if t.vision.range.is_some_and(|r| r <= 0.0) {
            return None;
        }
        let open = opener(&self.walls, &self.id, door);
        let far = Reach {
            o: centre(at),
            range: None,
            angle: t.vision.angle,
            facing: t.vision.facing,
        };
        let lit = match (self.level, lit) {
            (Level::Dark, Some(l)) => l,
            // Dark with no lit squares made (no caller asks so): T12's
            // sight, bounded by its range, as before.
            (Level::Dark, None) => return self.sight(t, at, door),
            (Level::Daylight | Level::Dim, _) => {
                return sight_of(&self.walls, &self.raster, &far, &open);
            }
        };
        let dark = t.darkvision.and_then(|d| {
            let reach = Reach {
                o: centre(at),
                range: Some(t.vision.range.map_or(d, |r| r.min(d))),
                angle: t.vision.angle,
                facing: t.vision.facing,
            };
            sight_of(&self.walls, &self.raster, &reach, &open)
        });
        if !lit.any() {
            // Nothing lit: only the darkvision (no sweep without limit).
            return dark;
        }
        let seen = sight_of(&self.walls, &self.raster, &far, &open)?;
        narrow(&seen, lit, dark.as_deref()).map(Arc::new)
    }
}

#[path = "board_light_glow.rs"]
mod glow;
pub use glow::*;

#[cfg(test)]
#[path = "board_light_tests.rs"]
mod tests;
