// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Token vision with no server: solo or local play (ADR 0121 item 10; the
//! maintainer, 2026-11-18: *"Deveria funcionar sem servidor. E se eu tiver
//! jogando solo?"*). In a folder of this computer with no table the same
//! pure sight ([`crate::board_vision`]) runs in the app's host; the player
//! is also the game master. Pure: JSON in, squares out; the memory is the
//! caller's to keep (outside the tree, `solo_store`).
//!
//! - **The elements** are one scene's as the window holds them: a JSON
//!   array of Excalidraw elements, the scene's frame (its
//!   `customData.canvas` the group node with `verso.scene`), its token
//!   cards and its fog items — the form a room's entries have
//!   ([`crate::board_vision::scenes_of`], [`crate::board_fog::Fogs::of`]).
//! - **The party** (whose sight reveals): the tokens whose node says
//!   `verso.token.party: true`; when no token of the scene says so, every
//!   token with no public face's `name` (a player's character, not the
//!   game master's creatures, which carry one). A token's own `vision`
//!   applies as at a table; its `who` is a table's and is ignored here.
//!   Doors stand as the file says (a folder of this computer keeps a
//!   door's state in its file).
//! - **Explore** ([`Ask::Explore`]): in sight is the union of the party's
//!   sights; explored grows by it; ghosts by the server's rules
//!   (`table_sight`): a token not of the party, served (its centre's square
//!   in sight, painted or not, not secret) that leaves sight
//!   leaves a ghost — its box relative to the scene and its face (its
//!   public face, else its note's name) — gone when its place is in sight
//!   again; a scene whose `vision.ghosts` is `"off"` keeps none.
//! - **Outline** ([`Ask::Outline`]): the same, nothing written.
//! - **A token's view** ([`Ask::Token`]): its sight alone; the party's
//!   memory and ghosts when it is of the party, none otherwise; nothing
//!   written.
//!
//! What is covered is what a player would be covered (Status 11, decided
//! 2026-11-18): painted and neither in sight nor explored — painted cover
//! never hides what the party sees or saw; a scene with vision he never
//! painted starts covered, so out of sight only what he revealed shows.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use serde_json::value::RawValue;
use serde_json::{Map, Value, json};

use crate::board_fog::{Bits, Fogs, MOST_SIDE, Raster, Rect, bits_text};
use crate::board_light::Glow;
use crate::board_move::Scene;
use crate::board_vision::{Ghost, TokenAt, VisionScene, scenes_of};

/// The most bytes of elements a call reads.
pub const ELEMENTS_BYTES_MOST: usize = 4 * 1024 * 1024;
/// The most elements a call reads.
pub const ELEMENTS_MOST: usize = 20_000;
/// The most ghosts or served tokens a memory keeps (a scene holds far
/// fewer tokens; a memory past it reads as none).
pub const MEMORY_MOST: usize = 4096;

/// Why a solo view could not be made.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SoloError {
    /// More than [`ELEMENTS_BYTES_MOST`] bytes of elements.
    TooBig,
    /// More than [`ELEMENTS_MOST`] elements.
    TooMany,
    /// The elements are no JSON array of objects.
    NotElements,
    /// No scene with vision of that id among the elements.
    NoScene,
    /// No token of that id in the scene.
    NoToken,
}

impl std::fmt::Display for SoloError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::TooBig => "the elements are over 4 MB",
            Self::TooMany => "the elements are over 20,000",
            Self::NotElements => "the elements are not a JSON array of elements",
            Self::NoScene => "no scene with vision of that id",
            Self::NoToken => "no token of that id in the scene",
        })
    }
}

impl std::error::Error for SoloError {}

/// One element read: its id, its JSON, the scene it is (with its walls).
type Element = (String, Arc<Value>, Option<Arc<Scene>>);

/// A scene's elements as the window sent them, read once.
#[derive(Debug, Default)]
pub struct Elements {
    els: Vec<Element>,
}

impl Elements {
    /// The elements of `text`, a JSON array of Excalidraw elements. Each is
    /// read as a room's entry is: a big one (a scene with many walls) once
    /// per text (`scene_cache`), its walls with it. A deleted one, or one
    /// with no id, is left out.
    pub fn of(text: &str) -> Result<Self, SoloError> {
        if text.len() > ELEMENTS_BYTES_MOST {
            return Err(SoloError::TooBig);
        }
        let raws: Vec<&RawValue> =
            serde_json::from_str(text).map_err(|_| SoloError::NotElements)?;
        if raws.len() > ELEMENTS_MOST {
            return Err(SoloError::TooMany);
        }
        let mut els = Vec::with_capacity(raws.len());
        for raw in raws {
            let json = raw.get();
            let v = crate::scene_cache::parsed(json).ok_or(SoloError::NotElements)?;
            if !v.is_object() {
                return Err(SoloError::NotElements);
            }
            if v.get("isDeleted").and_then(Value::as_bool) == Some(true) {
                continue;
            }
            let Some(id) = v.get("id").and_then(Value::as_str).map(str::to_owned) else {
                continue;
            };
            let scene = crate::scene_cache::scene_of_entry(json);
            els.push((id, v, scene));
        }
        Ok(Self { els })
    }

    /// How many were read.
    #[must_use]
    pub fn len(&self) -> usize {
        self.els.len()
    }

    /// Whether none was read.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.els.is_empty()
    }
}

/// The way of the token `token` to the place `to` (ADR 0121 item 5a) in
/// solo play: the player is the game master too, so the whole scene is
/// seen; the walls and doors stand as the file says, nothing is paused.
/// `None`: no way.
///
/// # Errors
/// [`SoloError::NoToken`] when no element is a token of that id.
pub fn route(
    els: &Elements,
    token: &str,
    to: [f64; 2],
) -> Result<Option<Vec<[f64; 2]>>, SoloError> {
    let el = els
        .els
        .iter()
        .find(|(id, _, _)| id == token)
        .map(|(_, v, _)| v)
        .ok_or(SoloError::NoToken)?;
    let node = el
        .pointer("/customData/canvas")
        .filter(|n| crate::canvas_token::is_token_value(n))
        .ok_or(SoloError::NoToken)?;
    let at = crate::board_fog::place_of(el).ok_or(SoloError::NoToken)?;
    let scenes: Vec<Arc<Scene>> = els.els.iter().filter_map(|(_, _, s)| s.clone()).collect();
    let ask = crate::board_route::Ask {
        from: crate::board_move::rect_of(at[0], at[1], at[2], at[3]),
        cells: crate::board_teleport::token_cells(node),
        to,
        sees: &|_| true,
    };
    Ok(crate::board_route::route(&scenes, &ask, &crate::board_move::Play::FILE).ok())
}

/// A token that was served, as a ghost would keep it: its box relative to
/// the scene's corner (`x, y, width, height`) and its face.
#[derive(Debug, Clone, PartialEq)]
pub struct Served {
    pub id: String,
    pub at: [f64; 4],
    pub face: Map<String, Value>,
}

/// What a scene's solo play keeps between calls: what was explored, the
/// ghosts, and the tokens served at the last explore (whence a ghost, so
/// one survives a restart).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Memory {
    pub explored: Option<Bits>,
    pub ghosts: Vec<Ghost>,
    pub served: Vec<Served>,
}

/// What is asked.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Ask<'a> {
    /// The party's view, the memory written.
    Explore,
    /// The party's view, nothing written.
    Outline,
    /// One token's view, nothing written.
    Token(&'a str),
}

/// What of a memory is let go.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Clear<'a> {
    /// What was explored and the ghosts (and the tokens last served).
    Reset,
    /// What was explored only.
    Forget,
    /// The ghost of one token.
    Ghost(&'a str),
}

/// A solo view of one scene.
#[derive(Debug, Clone)]
pub struct SoloView {
    pub scene: String,
    pub raster: Raster,
    /// Painted, or neither in sight nor explored.
    pub covered: Bits,
    /// The squares wholly in sight now.
    pub insight: Bits,
    pub ghosts: Vec<Ghost>,
    /// The tokens to draw.
    pub seen: Vec<String>,
    /// Whether the memory changed (and is to be kept again).
    pub wrote: bool,
    /// The light over the squares in sight (a dark scene's), as a player's
    /// served glow is made.
    pub glow: Option<Glow>,
}

impl SoloView {
    /// The covered squares as a served fog's bits.
    #[must_use]
    pub fn covered_text(&self) -> String {
        bits_text(&self.covered)
    }

    /// The squares in sight as a served fog's bits.
    #[must_use]
    pub fn sight_text(&self) -> String {
        bits_text(&self.insight)
    }
}

/// Whether a token's node marks it of the party.
fn marked(node: &Value) -> bool {
    node.pointer("/verso/token/party") == Some(&Value::Bool(true))
}

/// Whether a token's node has a public face's name.
fn named(node: &Value) -> bool {
    crate::canvas_token::face_value(node).is_some_and(|f| {
        f.get("name")
            .and_then(Value::as_str)
            .is_some_and(|s| !s.trim().is_empty())
    })
}

/// The ids of the party's tokens of a scene, by its tokens' nodes.
fn party_of(sc: &VisionScene, nodes: &HashMap<&str, &Value>) -> HashSet<String> {
    let node = |t: &TokenAt| {
        nodes
            .get(t.id.as_str())
            .map(|v| v.pointer("/customData/canvas").unwrap_or(v))
    };
    let any_marked = sc.tokens.iter().any(|t| node(t).is_some_and(marked));
    sc.tokens
        .iter()
        .filter(|t| match node(t) {
            Some(n) if any_marked => marked(n),
            Some(n) => !named(n),
            None => false,
        })
        .map(|t| t.id.clone())
        .collect()
}

/// The face a ghost of `t` keeps: its public face, else its note's name.
fn face_of(t: &TokenAt) -> Map<String, Value> {
    if let Some(f) = &t.face {
        return f.clone();
    }
    let mut m = Map::new();
    if let Some(stem) = t.note.as_deref().and_then(|n| {
        let name = n.rsplit('/').next().unwrap_or(n);
        let stem = name.rsplit_once('.').map_or(name, |(s, _)| s);
        (!stem.is_empty()).then_some(stem)
    }) {
        m.insert("name".to_owned(), json!(stem));
    }
    m
}

fn centre(r: &Rect) -> [f64; 2] {
    [(r[0] + r[2]) / 2.0, (r[1] + r[3]) / 2.0]
}

/// Whether a token is served to one whose sight is `insight`: its centre's
/// square in sight, painted or not, not secret (`table_sight`'s rule; a
/// face is not asked, the player being the game master).
fn served(sc: &VisionScene, t: &TokenAt, insight: &Bits) -> bool {
    !t.secret
        && sc
            .square_at(centre(&t.rect))
            .is_some_and(|(c, r)| insight.get(c, r))
}

/// The squares of `tokens`' sights put together, doors as the file says,
/// each narrowed to what is lit in a dark scene (T13); and the light over
/// them, by the rule a player's served glow is made by (`Lit::seen_by`).
fn sight_of<'a>(
    sc: &VisionScene,
    tokens: impl Iterator<Item = &'a TokenAt>,
) -> (Bits, Option<Glow>) {
    let ra = &sc.raster;
    let mut insight = Bits::new(ra.cols, ra.rows, false);
    let lit = sc.lit(&|t| t.rect, &|_, _| None);
    for t in tokens {
        if let Some(p) = sc.lit_sight(t, &t.rect, &|_, _| None, lit.as_ref().map(|l| &l.any)) {
            p.or_into(&mut insight);
        }
    }
    let glow = lit.and_then(|l| l.seen_by(&insight));
    (insight, glow)
}

/// The solo view of the scene `scene` of `els`, as `ask` asks; `memory`
/// is the party's, changed only by [`Ask::Explore`].
pub fn view(
    els: &Elements,
    scene: &str,
    ask: Ask<'_>,
    memory: &mut Memory,
) -> Result<SoloView, SoloError> {
    let scenes = scenes_of(
        els.els
            .iter()
            .map(|(id, v, s)| (id.as_str(), &**v, s.clone())),
    );
    let sc = scenes
        .into_iter()
        .find(|s| s.id == scene)
        .ok_or(SoloError::NoScene)?;
    let ra = sc.raster;
    let fits = |b: &Bits| b.cols == ra.cols && b.rows == ra.rows;
    // The painted squares; a scene whose fog cannot be read is covered
    // whole (fails closed).
    let fogs = Fogs::of(els.els.iter().map(|(id, v, _)| (id.as_str(), &**v)));
    let painted = fogs
        .scenes
        .iter()
        .find(|s| s.id == scene)
        .and_then(|s| s.seen.as_ref())
        .map(|s| s.painted.bits.clone())
        .filter(fits)
        .unwrap_or_else(|| Bits::new(ra.cols, ra.rows, true));
    let nodes: HashMap<&str, &Value> = els
        .els
        .iter()
        .map(|(id, v, _)| (id.as_str(), &**v))
        .collect();
    let party = party_of(&sc, &nodes);
    let of_party = |t: &&TokenAt| party.contains(&t.id);

    let ((insight, glow), with_memory, viewer) = match ask {
        Ask::Explore | Ask::Outline => {
            (sight_of(&sc, sc.tokens.iter().filter(of_party)), true, None)
        }
        Ask::Token(id) => {
            let t = sc
                .tokens
                .iter()
                .find(|t| t.id == id)
                .ok_or(SoloError::NoToken)?;
            (
                sight_of(&sc, std::iter::once(t)),
                party.contains(id),
                Some(id),
            )
        }
    };
    let write = ask == Ask::Explore;
    let mut wrote = false;
    if write && memory.explored.as_ref().is_some_and(|e| !fits(e)) {
        // The scene changed size: what was explored no longer lies there.
        memory.explored = None;
        wrote = true;
    }
    let kept = memory.explored.as_ref().filter(|e| fits(e));
    let mut explored = match (with_memory, kept) {
        (true, Some(e)) => e.clone(),
        _ => Bits::new(ra.cols, ra.rows, false),
    };
    let grew = !explored.or_new(&insight).is_empty();

    // The tokens to draw: the party's always (a token's view of one not of
    // the party: that token), others while served.
    let drawn = |t: &TokenAt| match viewer {
        Some(v) if !party.contains(v) => t.id == v,
        _ => party.contains(&t.id),
    };
    let others: Vec<&TokenAt> = sc
        .tokens
        .iter()
        .filter(|t| !drawn(t) && served(&sc, t, &insight))
        .collect();
    let seen_now: HashSet<&str> = others.iter().map(|t| t.id.as_str()).collect();
    let seen: Vec<String> = sc
        .tokens
        .iter()
        .filter(|t| drawn(t) || seen_now.contains(t.id.as_str()))
        .map(|t| t.id.clone())
        .collect();

    if write {
        if grew {
            memory.explored = Some(explored.clone());
            wrote = true;
        }
        if sc.settings.ghosts {
            wrote |= ghosts_follow(&sc, memory, &others, &insight);
        }
    }
    let ghosts = if sc.settings.ghosts && with_memory {
        memory
            .ghosts
            .iter()
            .filter(|g| !seen.contains(&g.id))
            .cloned()
            .collect()
    } else {
        Vec::new()
    };
    let covered = crate::board_vision::covered_of(&painted, &explored);
    Ok(SoloView {
        scene: sc.id.clone(),
        raster: ra,
        covered,
        insight,
        ghosts,
        seen,
        wrote,
        glow,
    })
}

/// The ghosts follow an explore (`table_sight`'s rule): a token served at
/// the last explore and not now leaves a ghost where it was, as it was,
/// while it still stands in the scene and is not secret; a ghost whose
/// place is in sight goes; the tokens served now are kept. Whether the
/// memory changed.
fn ghosts_follow(sc: &VisionScene, memory: &mut Memory, now: &[&TokenAt], insight: &Bits) -> bool {
    let ra = &sc.raster;
    let was = (memory.ghosts.clone(), memory.served.clone());
    for s in &memory.served {
        if now.iter().any(|t| t.id == s.id) {
            continue;
        }
        let Some(t) = sc.tokens.iter().find(|t| t.id == s.id) else {
            continue;
        };
        if t.secret {
            continue;
        }
        memory.ghosts.retain(|g| g.id != s.id);
        memory.ghosts.push(Ghost {
            id: s.id.clone(),
            at: s.at,
            face: s.face.clone(),
        });
    }
    memory.ghosts.retain(|g| {
        !sc.square_at(g.centre_on(ra))
            .is_some_and(|(c, r)| insight.get(c, r))
    });
    let rel = |r: &Rect| [r[0] - ra.x, r[1] - ra.y, r[2] - r[0], r[3] - r[1]];
    memory.served = now
        .iter()
        .map(|t| Served {
            id: t.id.clone(),
            at: rel(&t.rect),
            face: face_of(t),
        })
        .collect();
    (memory.ghosts.clone(), memory.served.clone()) != was
}

impl Memory {
    /// The memory as kept: JSON, what was explored as a served fog's bits.
    #[must_use]
    pub fn to_bytes(&self) -> Vec<u8> {
        let place = |id: &str, at: &[f64; 4], face: &Map<String, Value>| json!({ "id": id, "x": at[0], "y": at[1], "w": at[2], "h": at[3], "face": face });
        let explored = self.explored.as_ref().map_or(
            Value::Null,
            |e| json!({ "cols": e.cols, "rows": e.rows, "bits": bits_text(e) }),
        );
        json!({
            "v": 1,
            "explored": explored,
            "ghosts": self.ghosts.iter().map(|g| place(&g.id, &g.at, &g.face)).collect::<Vec<_>>(),
            "served": self.served.iter().map(|s| place(&s.id, &s.at, &s.face)).collect::<Vec<_>>(),
        })
        .to_string()
        .into_bytes()
    }

    /// A memory of [`Self::to_bytes`]; what does not read whole is none
    /// (an empty memory: nothing explored, no ghost).
    #[must_use]
    pub fn of_bytes(bytes: &[u8]) -> Self {
        Self::read(bytes).unwrap_or_default()
    }

    fn read(bytes: &[u8]) -> Option<Self> {
        use base64::Engine;
        let v: Value = serde_json::from_slice(bytes).ok()?;
        if v.get("v")?.as_u64()? != 1 {
            return None;
        }
        let explored = match v.get("explored")? {
            Value::Null => None,
            e => {
                let side = |k: &str| {
                    e.get(k)?
                        .as_u64()
                        .and_then(|n| u32::try_from(n).ok())
                        .filter(|n| (1..=MOST_SIDE).contains(n))
                };
                let (cols, rows) = (side("cols")?, side("rows")?);
                let z = base64::engine::general_purpose::STANDARD
                    .decode(e.get("bits")?.as_str()?)
                    .ok()?;
                let want = (cols as usize * rows as usize).div_ceil(8);
                let raw = miniz_oxide::inflate::decompress_to_vec_zlib_with_limit(&z, want).ok()?;
                Some(Bits::from_packed(cols, rows, &raw)?)
            }
        };
        let places = |k: &str| -> Option<Vec<Served>> {
            let list = v.get(k)?.as_array()?;
            if list.len() > MEMORY_MOST {
                return None;
            }
            list.iter()
                .map(|p| {
                    let n = |k: &str| p.get(k)?.as_f64().filter(|x| x.is_finite());
                    Some(Served {
                        id: p.get("id")?.as_str()?.to_owned(),
                        at: [n("x")?, n("y")?, n("w")?, n("h")?],
                        face: p.get("face")?.as_object()?.clone(),
                    })
                })
                .collect()
        };
        Some(Self {
            explored,
            ghosts: places("ghosts")?
                .into_iter()
                .map(|s| Ghost {
                    id: s.id,
                    at: s.at,
                    face: s.face,
                })
                .collect(),
            served: places("served")?,
        })
    }

    /// The memory cleared as `clear` says: how many kept things went (what
    /// was explored counting one, each ghost one).
    pub fn clear(&mut self, clear: Clear<'_>) -> u32 {
        let explored = u32::from(self.explored.as_ref().is_some_and(Bits::any));
        match clear {
            Clear::Reset => {
                let n =
                    explored.saturating_add(u32::try_from(self.ghosts.len()).unwrap_or(u32::MAX));
                *self = Self::default();
                n
            }
            Clear::Forget => {
                self.explored = None;
                explored
            }
            Clear::Ghost(id) => {
                let before = self.ghosts.len();
                self.ghosts.retain(|g| g.id != id);
                u32::from(self.ghosts.len() != before)
            }
        }
    }

    /// Whether nothing is kept.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.explored.as_ref().is_none_or(|e| !e.any())
            && self.ghosts.is_empty()
            && self.served.is_empty()
    }
}

#[cfg(test)]
#[path = "board_solo_tests.rs"]
mod tests;
