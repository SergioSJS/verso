// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Token vision on the server (ADR 0121 item 10, step T12; Q5: sight is
//! computed on the server). What a player is shown of a scene with vision
//! is worked out here, per viewer, into the `Eyes` the projection applies
//! (`verso_core::board_vision`): her tokens' sight (by the fog's scope: her
//! own tokens, the party's, or each of her tokens), the explored memory of
//! her scope's units (`table_explored`) and their ghosts (`table_ghosts`).
//!
//! - **Only judged positions feed sight** (N-B1): a token's place in the
//!   room is a place the room accepted; a live drag's place (Q5b, a scene
//!   whose `vision.live` is set) is fed only when the move from the room's
//!   place to it passes the move's judge (`judge_move`: walls, bounds, the
//!   pause), at most 5 times a second per account; anything else is
//!   ignored and sight stays where it was. A paused scene feeds nothing.
//! - **Explored memory and ghosts change** only when the room's shadows are
//!   made or follow a change (`write`), never on a read path; a square is
//!   explored only when wholly in sight (N-B4).
//! - **A ghost** is made when a token served to a unit (in its sight, its
//!   centre's square, painted or not — Status 11 as decided 2026-11-18; not
//!   secret; with a public face) leaves that sight while it still exists and is not secret: its
//!   id, its box then, its face then. It goes when its place comes into
//!   sight again, by a reset, or by the game master's hand.
//! - **The scopes' units**: `p:<account>` (per player), `party`, `t:<token
//!   id>` (per token: the account sees the union of its tokens' units, and
//!   one who is granted a token's sheet later inherits its memory — decided
//!   2026-11-17, Status 12).
//!
//! **Light** (the standing rule): a token's sight is kept by its place, its
//! vision, the walls and the doors that matter to it (`sight_of`), so a
//! door toggled or a token moved computes only the sights it changes; a
//! unit's memory is kept in memory after its first read; a viewer's view
//! is the same `Arc` while nothing of it changed, so the projection's
//! served squares are not made again.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde_json::{Map, Value};
use verso_core::board_fog::{Bits, Fogs, Made, Raster};
use verso_core::board_light::{Glow, Lit, LitScene};
use verso_core::board_move::{Rect, rect_of};
use verso_core::board_vision::{
    Eyes, Ghost, Patch, SceneView, Scope, Through, TokenAt, VisionScene,
};

use crate::board_sight::{Entries, key_of};
use crate::campaign::Veil;
use crate::state::Server;

/// A board's scenes with vision as the room (or a file) has them now, with
/// what the table keeps of them: enough to make any viewer's eyes.
pub(crate) struct Vision {
    pub(crate) scenes: Vec<VisionScene>,
    /// The scenes without vision that are dim or dark and hold a light
    /// (T13, rule A of 2026-11-20: their light is drawn, nothing hidden).
    lit_scenes: Vec<LitScene>,
    folder: String,
    root: String,
    board: String,
    /// The room's key and path, for the live places.
    key: String,
    /// The table's doors by (scene, wall); `None`: not read, every door
    /// shut (fails closed).
    doors: Option<BTreeMap<(String, String), bool>>,
    /// The painted squares of each scene, by its id.
    painted: HashMap<String, Arc<Made>>,
    /// The sights made this round, by token id.
    sights: Mutex<HashMap<String, Option<Arc<Patch>>>>,
    /// The squares lit this round, by scene id (T13; `None`: daylight).
    lit: Mutex<HashMap<String, Option<Arc<Lit>>>>,
    /// The scenes without vision lit this round, by scene id.
    glows: Mutex<HashMap<String, Arc<(Raster, Lit)>>>,
    /// The units worked out this round, by (scene, unit).
    units: Mutex<HashMap<(String, String), Arc<UnitNow>>>,
    /// Each scene's shape now (`scene_anchor::shape_of`): its memories hold
    /// only when they were made on it.
    shapes: HashMap<String, String>,
    /// The note of each token of the board, in a scene with vision or not.
    notes: HashMap<String, String>,
}

/// A unit of a scope as worked out now.
struct UnitNow {
    insight: Bits,
    explored: Bits,
    ghosts: Vec<Ghost>,
    /// The tokens in its sight now.
    seen: HashSet<String>,
}

/// What is kept of a unit between rounds: its explored area, its ghosts,
/// and the tokens it was served with their box and face (whence a ghost).
struct Mem {
    explored: Bits,
    ghosts: Vec<Ghost>,
    served: HashMap<String, ([f64; 4], Map<String, Value>)>,
}

type UnitKey = (String, String, String, String, String);

static UNITS: Mutex<Option<HashMap<UnitKey, Mem>>> = Mutex::new(None);
/// How many units are kept in memory (each one scene's squares).
const UNITS_KEPT: usize = 512;

/// The shape each scene's memories were made on (`table_shapes`), by
/// (folder, root, board, scene): read once, kept as written.
type ShapeKey = (String, String, String, String);
static SHAPES: Mutex<Option<HashMap<ShapeKey, Option<String>>>> = Mutex::new(None);
const SHAPES_KEPT: usize = 4096;

/// Since when each scene has been seen on another shape than its memories'.
/// A map moved with its scene can come in two steps — the card, then its
/// group and what stands in it (a window of an older version, a board
/// written by another program): for that moment the memories do not hold,
/// and are not served, but nobody's explored map is forgotten for it.
static MISFITS: Mutex<Option<HashMap<ShapeKey, Instant>>> = Mutex::new(None);
/// How long another shape stands before the memories are made anew on it.
const MISFIT_FOR: Duration = Duration::from_secs(10);

/// The last view of each viewer, by (room key, board, account, scene): the
/// same `Arc` while it shows the same.
/// (room key, board, account, scene).
type ViewKey = (String, String, String, String);
static VIEWS: Mutex<Option<HashMap<ViewKey, Arc<SceneView>>>> = Mutex::new(None);
const VIEWS_KEPT: usize = 2048;

/// The live places of tokens being dragged (Q5b), judged: by (room key,
/// board, token), the box and when it was fed.
/// (room key, board, token) → the box and when it was fed.
type LiveMap = HashMap<(String, String, String), (Rect, Instant)>;
static LIVE: Mutex<Option<LiveMap>> = Mutex::new(None);
/// How long a live place stands without another.
const LIVE_FOR: Duration = Duration::from_secs(3);

fn guard<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// The latest entry of each id of a room, read, of what stands on the board:
/// an element whose latest entry is its tombstone is off it, and is left out
/// (**after** the latest is chosen, or the older entry comes back). A token
/// taken off the board, or gone by a teleport to another, went on seeing,
/// lighting and being served to its player until the room was made again
/// (the play test of 2026-12-22).
pub(crate) fn latest(entries: &Entries) -> Vec<(String, Arc<Value>, String)> {
    // The room's rule: the higher version, on a tie the lower nonce, then
    // the lesser text (`collab_board::elements`).
    let mut best: BTreeMap<&str, ((i64, i64), &str)> = BTreeMap::new();
    for (k, json) in entries {
        let Some((id, v, n)) = key_of(k) else {
            continue;
        };
        let rank = (v, -n);
        match best.get(id) {
            Some((at, j)) if *at > rank || (*at == rank && *j <= json.as_str()) => {}
            _ => {
                best.insert(id, (rank, json.as_str()));
            }
        }
    }
    best.into_iter()
        .filter_map(|(id, (_, json))| {
            let v = verso_core::scene_cache::parsed(json)?;
            (!verso_core::board_sight::is_deleted(&v)).then(|| (id.to_owned(), v, json.to_owned()))
        })
        .collect()
}

/// Whether any entry may be a scene with vision, or one with a light
/// level (a quick look before any parse).
fn holds_vision(entries: &Entries) -> bool {
    entries.values().any(|j| may_hold_vision(j))
}

/// Whether the JSON `text` (an entry, or a whole board file) may hold a
/// scene with vision or light: the words its keys are written with. One
/// that does not is read as having none, as [`Vision::of`] reads it.
pub(crate) fn may_hold_vision(text: &str) -> bool {
    (text.contains("\"vision\"") || text.contains("\"light\"")) && text.contains("\"scene\"")
}

impl Vision {
    /// The scenes with vision of a room's `entries` (or a file's, made into
    /// entries), for the board `board` of the table `veil` sees it in;
    /// `None` when there is none, or no table.
    pub(crate) fn of(
        server: &Server,
        key: &str,
        board: &str,
        entries: &Entries,
        veil: Option<&Veil>,
    ) -> Option<Self> {
        if !holds_vision(entries) {
            return None;
        }
        let veil = veil?;
        let root = veil.table(board)?.root.clone();
        let els = latest(entries);
        let read = || {
            els.iter().map(|(id, v, json)| {
                (
                    id.as_str(),
                    &**v,
                    verso_core::scene_cache::scene_of_entry(json),
                )
            })
        };
        let mut scenes = verso_core::board_vision::scenes_of(read());
        let mut lit_scenes = verso_core::board_light::lit_scenes_of(read());
        if scenes.is_empty() && lit_scenes.is_empty() {
            return None;
        }
        let by_id: HashMap<&str, &Value> =
            els.iter().map(|(id, v, _)| (id.as_str(), &**v)).collect();
        // A secret as the file reads it (a key written twice) is secret too.
        let secret: HashSet<&str> = els
            .iter()
            .filter(|(_, _, json)| verso_core::board_sight::secret_as_the_file_reads_it(json))
            .map(|(id, _, _)| id.as_str())
            .collect();
        for t in scenes.iter_mut().flat_map(|s| s.tokens.iter_mut()) {
            t.secret |= secret.contains(t.id.as_str());
        }
        let notes = els
            .iter()
            .filter(|(_, v, _)| {
                crate::board_sight::node(v).is_some_and(verso_core::canvas_token::is_token_value)
            })
            .filter_map(|(id, v, _)| Some((id.clone(), crate::board_sight::file_of(v)?.to_owned())))
            .collect();
        let shapes = scenes
            .iter()
            .filter_map(|sc| {
                let el = *by_id.get(sc.id.as_str())?;
                let map = el
                    .pointer("/customData/canvas/verso/scene/map")
                    .or_else(|| el.pointer("/verso/scene/map"))
                    .and_then(Value::as_str)
                    .and_then(|m| by_id.get(m).copied());
                Some((sc.id.clone(), verso_core::scene_anchor::shape_of(el, map)))
            })
            .collect();
        let fogs = Fogs::of(els.iter().map(|(id, v, _)| (id.as_str(), &**v)));
        // A bearer withheld from every player lights nothing they are
        // served (Fable 2026-11-21 server B1): secret, or under the painted
        // fog of its scene without vision (the projection's own test).
        for b in lit_scenes.iter_mut().flat_map(|s| s.bearers.iter_mut()) {
            b.withheld |= secret.contains(b.id.as_str())
                || by_id
                    .get(b.id.as_str())
                    .is_some_and(|v| fogs.hides(&b.id, v, false));
        }
        let painted = fogs
            .scenes
            .iter()
            .filter_map(|s| Some((s.id.clone(), Arc::clone(&s.seen.as_ref()?.painted))))
            .collect();
        let doors = server
            .db
            .doors_of(&veil.folder, &root, board)
            .ok()
            .map(|rows| {
                rows.into_iter()
                    .map(|d| ((d.scene, d.wall), d.open))
                    .collect()
            });
        Some(Self {
            scenes,
            lit_scenes,
            folder: veil.folder.clone(),
            root,
            board: board.to_owned(),
            key: key.to_owned(),
            doors,
            painted,
            sights: Mutex::default(),
            lit: Mutex::default(),
            glows: Mutex::default(),
            units: Mutex::default(),
            shapes,
            notes,
        })
    }

    /// Whether the scene's memories were made on its shape now: kept on the
    /// server (`table_shapes`) as they were last written; another, and they
    /// do not hold (fails closed). None kept yet: the shape now is adopted.
    fn fits(&self, server: &Server, scene: &str) -> bool {
        let Some(now) = self.shapes.get(scene) else {
            return false;
        };
        let key: ShapeKey = (
            self.folder.clone(),
            self.root.clone(),
            self.board.clone(),
            scene.to_owned(),
        );
        let mut all = guard(&SHAPES);
        let map = all.get_or_insert_with(HashMap::new);
        if !map.contains_key(&key) {
            if map.len() >= SHAPES_KEPT {
                map.clear();
            }
            let Ok(kept) = server
                .db
                .scene_shape(&self.folder, &self.root, (&self.board, scene))
            else {
                return false;
            };
            // None kept (memories made before schema 33, or none yet): the
            // shape now is adopted, as no shape was checked before it.
            let kept = match kept {
                Some(k) => Some(k),
                None => {
                    if server
                        .db
                        .scene_shape_adopted(&self.folder, &self.root, (&self.board, scene), now)
                        .is_err()
                    {
                        return false;
                    }
                    Some(now.clone())
                }
            };
            map.insert(key.clone(), kept);
        }
        map.get(&key)
            .is_some_and(|k| k.as_deref() == Some(now.as_str()))
    }

    /// Whether the scene has stood on another shape long enough for its
    /// memories to be made anew on it; `fits`: it has its own again.
    fn misfit(&self, scene: &str, fits: bool) -> bool {
        let key: ShapeKey = (
            self.folder.clone(),
            self.root.clone(),
            self.board.clone(),
            scene.to_owned(),
        );
        let mut all = guard(&MISFITS);
        let map = all.get_or_insert_with(HashMap::new);
        if fits {
            map.remove(&key);
            return false;
        }
        if map.len() >= SHAPES_KEPT {
            map.clear();
        }
        let over = map
            .entry(key.clone())
            .or_insert_with(Instant::now)
            .elapsed()
            >= MISFIT_FOR;
        if over {
            map.remove(&key);
        }
        over
    }

    /// The scene's memories made anew on its shape now: its explored areas
    /// and ghosts forgotten (the map card was resized or moved inside its
    /// group: they lie over other pixels of it now), the shape kept.
    fn reshape(&self, server: &Server, scene: &str) {
        let Some(now) = self.shapes.get(scene) else {
            return;
        };
        if server
            .db
            .scene_reshaped(&self.folder, &self.root, (&self.board, scene), now)
            .is_err()
        {
            return;
        }
        forget_kept(&self.folder, &self.root, &self.board, scene);
        let key: ShapeKey = (
            self.folder.clone(),
            self.root.clone(),
            self.board.clone(),
            scene.to_owned(),
        );
        guard(&SHAPES)
            .get_or_insert_with(HashMap::new)
            .insert(key, Some(now.clone()));
    }

    pub(crate) fn door(&self, scene: &str, wall: &str) -> Option<bool> {
        match &self.doors {
            Some(d) => d.get(&(scene.to_owned(), wall.to_owned())).copied(),
            None => Some(false),
        }
    }

    /// The place a token's sight is taken from: a live drag's judged place
    /// while it stands, else the room's.
    fn place(&self, t: &TokenAt) -> Rect {
        self.live_place(&t.id).unwrap_or(t.rect)
    }

    /// A live drag's judged place of the token `id`, while it stands.
    fn live_place(&self, id: &str) -> Option<Rect> {
        let live = guard(&LIVE).as_ref().and_then(|m| {
            m.get(&(self.key.clone(), self.board.clone(), id.to_owned()))
                .copied()
        });
        match live {
            Some((r, at)) if at.elapsed() < LIVE_FOR => Some(r),
            _ => None,
        }
    }

    /// The squares of a dim or dark scene lit now (T13): every light,
    /// placed or carried, where the room (or a live drag) has it, the doors
    /// as the table keeps them; made once a round.
    fn lit(&self, sc: &VisionScene) -> Option<Arc<Lit>> {
        if let Some(hit) = guard(&self.lit).get(&sc.id) {
            return hit.clone();
        }
        let made = sc
            .lit(&|t| self.place(t), &|s, w| self.door(s, w))
            .map(Arc::new);
        guard(&self.lit).insert(sc.id.clone(), made.clone());
        made
    }

    fn sight(&self, sc: &VisionScene, t: &TokenAt) -> Option<Arc<Patch>> {
        if let Some(hit) = guard(&self.sights).get(&t.id) {
            return hit.clone();
        }
        let at = self.place(t);
        let lit = self.lit(sc);
        let made = sc.lit_sight(
            t,
            &at,
            &|s, w| self.door(s, w),
            lit.as_deref().map(|l| &l.any),
        );
        guard(&self.sights).insert(t.id.clone(), made.clone());
        made
    }

    /// Whether the token is served where it stands to one whose sight is
    /// `insight`: its centre's square in sight, painted or not (Status 11
    /// as decided 2026-11-18), not secret, with a face (a ghost carries no
    /// more).
    fn served(&self, sc: &VisionScene, t: &TokenAt, insight: &Bits) -> bool {
        if t.secret || t.face.is_none() {
            return false;
        }
        let at = self.place(t);
        let c = [(at[0] + at[2]) / 2.0, (at[1] + at[3]) / 2.0];
        sc.square_at(c)
            .is_some_and(|(col, row)| insight.get(col, row))
    }

    /// A unit of a scene's scope, its tokens `tokens`, worked out now; its
    /// memory written when `write`, no ghost of a token `mine` says is the
    /// unit's own.
    fn unit(
        &self,
        server: &Server,
        sc: &VisionScene,
        (unit, tokens): (&str, &[&TokenAt]),
        mine: &dyn Fn(&TokenAt) -> bool,
        write: bool,
    ) -> Arc<UnitNow> {
        let at = (sc.id.clone(), unit.to_owned());
        if let Some(hit) = guard(&self.units).get(&at) {
            return Arc::clone(hit);
        }
        let ra = &sc.raster;
        let mut insight = Bits::new(ra.cols, ra.rows, false);
        for t in tokens {
            if let Some(p) = self.sight(sc, t) {
                p.or_into(&mut insight);
            }
        }
        // Memories made on another shape of the scene: forgotten when sight
        // is written; on a read, not served (nothing is written then).
        let mut fits = self.fits(server, &sc.id);
        if write && self.misfit(&sc.id, fits) {
            self.reshape(server, &sc.id);
            fits = self.fits(server, &sc.id);
        }
        let mut scratch = (!fits).then(|| Mem {
            explored: Bits::new(ra.cols, ra.rows, false),
            ghosts: Vec::new(),
            served: HashMap::new(),
        });
        let write = write && fits;
        let key: UnitKey = (
            self.folder.clone(),
            self.root.clone(),
            self.board.clone(),
            sc.id.clone(),
            unit.to_owned(),
        );
        let mut all = guard(&UNITS);
        let map = all.get_or_insert_with(HashMap::new);
        if scratch.is_none() && !map.contains_key(&key) {
            if map.len() >= UNITS_KEPT {
                map.clear();
            }
            let spot = (self.board.as_str(), sc.id.as_str(), unit);
            let explored = server
                .db
                .explored_of(&self.folder, &self.root, spot)
                .ok()
                .flatten()
                .filter(|b| b.cols == ra.cols && b.rows == ra.rows)
                .unwrap_or_else(|| Bits::new(ra.cols, ra.rows, false));
            let ghosts = server
                .db
                .ghosts_of(&self.folder, &self.root, spot)
                .unwrap_or_default();
            map.insert(
                key.clone(),
                Mem {
                    explored,
                    ghosts,
                    served: HashMap::new(),
                },
            );
        }
        let Some(mem) = scratch.as_mut().or_else(|| map.get_mut(&key)) else {
            return Arc::new(UnitNow {
                explored: insight.clone(),
                insight,
                ghosts: Vec::new(),
                seen: HashSet::new(),
            });
        };
        if mem.explored.cols != ra.cols || mem.explored.rows != ra.rows {
            mem.explored = Bits::new(ra.cols, ra.rows, false);
        }
        let spot = (self.board.as_str(), sc.id.as_str(), unit);
        let explored = if write {
            if !mem.explored.or_new(&insight).is_empty() {
                let _ = server
                    .db
                    .explored_add(&self.folder, &self.root, spot, &mem.explored);
            }
            mem.explored.clone()
        } else {
            let mut e = mem.explored.clone();
            e.or(&insight);
            e
        };
        let seen: HashMap<&str, &TokenAt> = sc
            .tokens
            .iter()
            .filter(|t| self.served(sc, t, &insight))
            .map(|t| (t.id.as_str(), t))
            .collect();
        if write && sc.settings.ghosts {
            let rel = |r: &Rect| [r[0] - ra.x, r[1] - ra.y, r[2] - r[0], r[3] - r[1]];
            // Left sight: a ghost where it was last served, as it was.
            for (id, (at, face)) in &mem.served {
                if seen.contains_key(id.as_str()) {
                    continue;
                }
                let Some(t) = sc.tokens.iter().find(|t| &t.id == id) else {
                    continue;
                };
                if t.secret || mine(t) {
                    continue;
                }
                let g = Ghost {
                    id: id.clone(),
                    at: *at,
                    face: face.clone(),
                };
                if server
                    .db
                    .ghost_put(&self.folder, &self.root, spot, &g)
                    .unwrap_or(false)
                {
                    mem.ghosts.retain(|x| x.id != g.id);
                    mem.ghosts.push(g);
                }
            }
            // A ghost whose place is in sight again goes.
            let back: Vec<String> = mem
                .ghosts
                .iter()
                .filter(|g| {
                    sc.square_at(g.centre_on(ra))
                        .is_some_and(|(c, r)| insight.get(c, r))
                })
                .map(|g| g.id.clone())
                .collect();
            for id in &back {
                let _ = server.db.ghost_remove(
                    &self.folder,
                    &self.root,
                    (&self.board, &sc.id),
                    Some(unit),
                    id,
                );
            }
            mem.ghosts.retain(|g| !back.contains(&g.id));
            mem.served = seen
                .values()
                .filter_map(|t| Some((t.id.clone(), (rel(&self.place(t)), t.face.clone()?))))
                .collect();
        }
        let ghosts = if sc.settings.ghosts {
            mem.ghosts
                .iter()
                .filter(|g| !seen.contains_key(g.id.as_str()))
                .cloned()
                .collect()
        } else {
            Vec::new()
        };
        let now = Arc::new(UnitNow {
            insight,
            explored,
            ghosts,
            seen: seen.keys().map(|k| (*k).to_owned()).collect(),
        });
        drop(all);
        guard(&self.units).insert(at, Arc::clone(&now));
        now
    }

    /// The units of `account` in a scene, by its scope, with their tokens:
    /// only the tokens she sees through (each token's `who`, decided
    /// 2026-11-18: absent, the players who edit its note; `players`, every
    /// one; `gm`, none; a list, those accounts). Per party, a token whose
    /// `who` names chosen players keeps a unit of its own (`t:<id>`, as per
    /// token), seen by those players alone, so the party's shared memory
    /// never carries what it showed them.
    fn units_of<'a>(
        sc: &'a VisionScene,
        account: &str,
        view: &Veil,
        board: &str,
    ) -> Vec<(String, Vec<&'a TokenAt>)> {
        let hers = |t: &&TokenAt| sees_through(t, account, view, board);
        match sc.settings.scope {
            Scope::Player => vec![(
                format!("p:{account}"),
                sc.tokens.iter().filter(hers).collect(),
            )],
            Scope::Party => {
                let party = |t: &&TokenAt| match &t.through {
                    Through::Editors => t.note.as_deref().is_some_and(|n| view.party_moves(n)),
                    Through::Players => true,
                    Through::Master | Through::Chosen(_) => false,
                };
                let mut out = vec![("party".to_owned(), sc.tokens.iter().filter(party).collect())];
                out.extend(
                    sc.tokens
                        .iter()
                        .filter(|t| matches!(t.through, Through::Chosen(_)))
                        .filter(hers)
                        .map(|t| (format!("t:{}", t.id), vec![t])),
                );
                out
            }
            Scope::Token => sc
                .tokens
                .iter()
                .filter(hers)
                .map(|t| (format!("t:{}", t.id), vec![t]))
                .collect(),
        }
    }

    /// What `account` (its view of the table `view`) is shown of each scene
    /// with vision; its units' memory written when `write`.
    pub(crate) fn eyes(
        &self,
        server: &Server,
        account: &str,
        view: &Veil,
        write: bool,
    ) -> Arc<Eyes> {
        let mut eyes = Eyes::default();
        for sc in &self.scenes {
            let ra = &sc.raster;
            let mut insight = Bits::new(ra.cols, ra.rows, false);
            let mut explored = Bits::new(ra.cols, ra.rows, false);
            let mut ghosts: BTreeMap<String, Ghost> = BTreeMap::new();
            let mut seen: HashSet<String> = HashSet::new();
            let mut bodies = Vec::new();
            for (unit, tokens) in Self::units_of(sc, account, view, &self.board) {
                // The party's own are its other players' to have seen last.
                let mine = |t: &TokenAt| match unit.split_once(':') {
                    Some(("t", id)) => t.id == id,
                    Some(_) => t.note.as_deref().is_some_and(|n| view.moves_token(n)),
                    None => false,
                };
                let u = self.unit(server, sc, (&unit, &tokens), &mine, write);
                insight.or(&u.insight);
                explored.or(&u.explored);
                bodies.extend(tokens.iter().map(|t| t.rect));
                seen.extend(u.seen.iter().cloned());
                for g in &u.ghosts {
                    ghosts.entry(g.id.clone()).or_insert_with(|| g.clone());
                }
            }
            let ghosts: Vec<Ghost> = ghosts
                .into_values()
                .filter(|g| !seen.contains(&g.id) && !self.hers(&g.id, view))
                .collect();
            let made = SceneView::new(insight, Some(&explored), ghosts)
                .with_glow(self.lit(sc).as_deref())
                .with_bodies(bodies);
            let at = (
                self.key.clone(),
                self.board.clone(),
                account.to_owned(),
                sc.id.clone(),
            );
            let mut views = guard(&VIEWS);
            let map = views.get_or_insert_with(HashMap::new);
            let view = match map.get(&at) {
                Some(was) if was.same(&made) => Arc::clone(was),
                _ => {
                    if map.len() >= VIEWS_KEPT {
                        map.clear();
                    }
                    let v = Arc::new(made);
                    map.insert(at, Arc::clone(&v));
                    v
                }
            };
            eyes.scenes.insert(sc.id.clone(), view);
        }
        for ls in &self.lit_scenes {
            eyes.glows.insert(ls.id.clone(), self.lit_glow(ls));
        }
        Arc::new(eyes)
    }

    /// Whether the token `id` stands on the board and is moved by the viewer
    /// of `view`: she is served it wherever it stands, lit or in the dark, so
    /// it is never a thing she saw last (its ghost lay over it: the play test
    /// of 2026-12-22).
    fn hers(&self, id: &str, view: &Veil) -> bool {
        self.notes.get(id).is_some_and(|n| view.moves_token(n))
    }

    /// One token's sight alone, its scope's memory and ghosts as its
    /// player would be served them (the game master's token view, item 10;
    /// nothing is written).
    pub(crate) fn token_view(
        &self,
        server: &Server,
        scene: &str,
        token: &str,
        view: &Veil,
    ) -> Option<SceneView> {
        let sc = self.scenes.iter().find(|s| s.id == scene)?;
        let t = sc.tokens.iter().find(|t| t.id == token)?;
        let ra = &sc.raster;
        let mut insight = Bits::new(ra.cols, ra.rows, false);
        if let Some(p) = self.sight(sc, t) {
            p.or_into(&mut insight);
        }
        let player = first_player(server, view, t, &self.board);
        let unit = match (sc.settings.scope, &t.through) {
            // No player sees through it: no memory of anyone's.
            (_, Through::Master) => String::new(),
            (Scope::Party, Through::Chosen(_)) | (Scope::Token, _) => format!("t:{}", t.id),
            (Scope::Party, _) => "party".to_owned(),
            // Per player: the first player who sees through it (a token is
            // one player's in practice), else its own memory is none.
            (Scope::Player, _) => match &player {
                Some(a) => format!("p:{a}"),
                None => String::new(),
            },
        };
        // Memories made on another shape of the scene are not shown.
        let unit = if self.fits(server, &sc.id) {
            unit
        } else {
            String::new()
        };
        let spot = (self.board.as_str(), sc.id.as_str(), unit.as_str());
        let explored = if unit.is_empty() {
            None
        } else {
            server
                .db
                .explored_of(&self.folder, &self.root, spot)
                .ok()
                .flatten()
        }
        .filter(|b| b.cols == ra.cols && b.rows == ra.rows);
        let ghosts = if unit.is_empty() || !sc.settings.ghosts {
            Vec::new()
        } else {
            server
                .db
                .ghosts_of(&self.folder, &self.root, spot)
                .unwrap_or_default()
        };
        // Its player's own tokens are no ghosts of hers (`eyes`).
        let hers = player.map(|a| view.view(&a));
        let ghosts = ghosts
            .into_iter()
            .filter(|g| g.id != token && !hers.as_ref().is_some_and(|v| self.hers(&g.id, v)))
            .collect();
        Some(SceneView::new(insight, explored.as_ref(), ghosts).with_glow(self.lit(sc).as_deref()))
    }

    /// A scene without vision's lit squares now (T13, rule A: drawn only),
    /// the same for every viewer; made once a round.
    fn lit_glow(&self, ls: &LitScene) -> Arc<(Raster, Lit)> {
        if let Some(hit) = guard(&self.glows).get(&ls.id) {
            return Arc::clone(hit);
        }
        let live = |id: &str, r: &Rect| self.live_place(id).unwrap_or(*r);
        let made = Arc::new((ls.raster, ls.lit(&live, &|s, w| self.door(s, w))));
        guard(&self.glows).insert(ls.id.clone(), Arc::clone(&made));
        made
    }

    /// The light of the scene with vision `scene` over the squares `shown`
    /// (a token's sight, or every player's put together), by the rule a
    /// player's served glow is made by (`Lit::seen_by`), from the lit
    /// squares this round already made (no sweep again).
    pub(crate) fn glow_over(&self, scene: &str, shown: &Bits) -> Option<Glow> {
        let sc = self.scenes.iter().find(|s| s.id == scene)?;
        self.lit(sc)?.seen_by(shown)
    }

    /// The squares covered to a viewer whose view of `scene` is `v`: the
    /// scene's painted squares `v` neither sees nor explored (Status 11, as
    /// decided 2026-11-18).
    pub(crate) fn covered_of(&self, scene: &str, v: &SceneView) -> Option<Bits> {
        let painted = self.painted.get(scene)?;
        Some(verso_core::board_vision::covered_of(
            &painted.bits,
            &v.shown,
        ))
    }

    /// Every player's sight of a scene put together (the game master sees
    /// the players' sight outlined, item 10): the tokens some player of
    /// the table (`players`) sees through, by each token's `who`.
    pub(crate) fn players_sight(
        &self,
        scene: &str,
        view: &Veil,
        players: &[String],
    ) -> Option<Bits> {
        let sc = self.scenes.iter().find(|s| s.id == scene)?;
        let ra = &sc.raster;
        let mut all = Bits::new(ra.cols, ra.rows, false);
        let some = |t: &&TokenAt| match &t.through {
            Through::Editors => t.note.as_deref().is_some_and(|n| view.party_moves(n)),
            Through::Players => !players.is_empty(),
            Through::Master => false,
            Through::Chosen(ids) => ids.iter().any(|a| players.contains(a)),
        };
        for t in sc.tokens.iter().filter(some) {
            if let Some(p) = self.sight(sc, t) {
                p.or_into(&mut all);
            }
        }
        Some(all)
    }
}

/// Whether the player `account` (her view of the table, `view`) sees
/// through the token `t`: by its `who` (decided 2026-11-18), its note's
/// editors when it says none. Never one who runs the table of `board`: a
/// co-game-master edits every creature's note, and what they all saw was
/// written as her own memory, hers to keep once she was a player again (the
/// play test of 2026-12-22).
pub(crate) fn sees_through(t: &TokenAt, account: &str, view: &Veil, board: &str) -> bool {
    if view.runs(board) {
        return false;
    }
    let edits = t.note.as_deref().is_some_and(|n| view.moves_token(n));
    t.through.lets(account, edits)
}

/// The players of the table (by account id) who see through the token `t` of
/// `board`, sorted.
pub(crate) fn seers_of(players: &[String], view: &Veil, t: &TokenAt, board: &str) -> Vec<String> {
    let mut out: Vec<String> = players
        .iter()
        .filter(|a| sees_through(t, a, &view.view(a), board))
        .cloned()
        .collect();
    out.sort();
    out
}

/// The players of the table that holds the note of the token `t`.
pub(crate) fn players_of(server: &Server, view: &Veil, path: &str) -> Vec<String> {
    let Some(root) = view.table(path).map(|t| t.root.clone()) else {
        return Vec::new();
    };
    crate::campaign_cmds::players_in(server, &view.folder, &root)
        .map(|p| p.into_iter().map(|p| p.id).collect())
        .unwrap_or_default()
}

/// The first player of the table (by account id) who sees through the
/// token `t` of `board`.
fn first_player(server: &Server, view: &Veil, t: &TokenAt, board: &str) -> Option<String> {
    let players = players_of(server, view, t.note.as_deref()?);
    seers_of(&players, view, t, board).into_iter().next()
}

/// The scenes on another shape than their memories' have stood on it long
/// enough (`MISFIT_FOR`), as if the time had gone by.
#[cfg(test)]
pub(crate) fn misfits_over(folder: &str) {
    if let Some(m) = guard(&MISFITS).as_mut() {
        for (_, since) in m.iter_mut().filter(|((f, ..), _)| f == folder) {
            *since = since.checked_sub(MISFIT_FOR).unwrap_or(*since);
        }
    }
}

/// A unit's memory forgotten from what is kept in memory (after a reset, a
/// forgetting, a change of scope): read again from the database next time.
pub(crate) fn forget_kept(folder: &str, root: &str, board: &str, scene: &str) {
    if let Some(m) = guard(&UNITS).as_mut() {
        m.retain(|(f, r, b, s, _), _| !(f == folder && r == root && b == board && s == scene));
    }
}

/// The drags just ended, by (room key, board, token): a live place that
/// arrives after its drop is one already sent on the way (the paced drags
/// in flight), never fed (the real-Mac review of 2026-11-23: the game
/// master's goblin dropped in a player's light stood for her where his
/// drag had been a moment before, in the dark).
type EndedMap = HashMap<(String, String, String), Instant>;
static ENDED: Mutex<Option<EndedMap>> = Mutex::new(None);
/// How long after a drop a live place of the same token is not fed.
const ENDED_FOR: Duration = Duration::from_secs(1);

/// A live drag's judged place set (`None`: the drag ended). False when the
/// place was not fed (the token's drag ended a moment ago).
pub(crate) fn set_live(key: &str, board: &str, token: &str, at: Option<Rect>) -> bool {
    let k = (key.to_owned(), board.to_owned(), token.to_owned());
    {
        let mut ended = guard(&ENDED);
        let map = ended.get_or_insert_with(HashMap::new);
        map.retain(|_, t| t.elapsed() < ENDED_FOR);
        match at {
            Some(_) if map.contains_key(&k) => return false,
            Some(_) => {}
            None => {
                map.insert(k.clone(), Instant::now());
            }
        }
    }
    let mut live = guard(&LIVE);
    let map = live.get_or_insert_with(HashMap::new);
    map.retain(|_, (_, t)| t.elapsed() < LIVE_FOR);
    match at {
        Some(r) => {
            map.insert(k, (r, Instant::now()));
        }
        None => {
            map.remove(&k);
        }
    }
    true
}

/// How long after a live place the players' sight is worked out again from
/// the room's places: a live place stands `LIVE_FOR`, and nothing else
/// would make the shadows follow when it lapses.
pub(crate) const LIVE_LAPSES: Duration = Duration::from_millis(3_250);

/// The last lapse asked of each (room key, board): only the last asked
/// works the sight out again.
static LAPSES: Mutex<Option<HashMap<(String, String), u64>>> = Mutex::new(None);

/// A lapse asked of (room key, board) now: its number, the last one.
pub(crate) fn lapse_asked(key: &str, board: &str) -> u64 {
    let mut l = guard(&LAPSES);
    let n = l
        .get_or_insert_with(HashMap::new)
        .entry((key.to_owned(), board.to_owned()))
        .or_insert(0);
    *n += 1;
    *n
}

/// Whether lapse `n` of (room key, board) is still the last asked.
pub(crate) fn lapse_is_last(key: &str, board: &str, n: u64) -> bool {
    guard(&LAPSES)
        .as_ref()
        .and_then(|m| m.get(&(key.to_owned(), board.to_owned())))
        .copied()
        == Some(n)
}

/// The live drags' pace: 5 places a second per account (Q5b, Q19).
pub(crate) fn live_pace() -> &'static crate::pace::Pace {
    static PACE: OnceLock<crate::pace::Pace> = OnceLock::new();
    PACE.get_or_init(|| crate::pace::Pace::with(5.0, 1.0))
}

/// A box as `x, y, width, height`.
#[must_use]
pub(crate) fn rect(x: f64, y: f64, w: f64, h: f64) -> Rect {
    rect_of(x, y, w, h)
}
