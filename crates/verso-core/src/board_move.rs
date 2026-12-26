// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Whether a token's move is taken (ADR 0121 item 5, step T10): the one
//! judge every write path of a token's position ends in — the board's room
//! (a drop, a key press), a board file laid over from a player's window, a
//! device's move that arrives late — so that no path writes a position the
//! room's drop would refuse. Pure: numbers in, an answer out; no IO, the
//! same code in the server and in the app-as-server (0117).
//!
//! **What a move is** (N-B2): a token's box goes from where it was last
//! accepted to a new place of the same size. It is taken when
//!
//! - the token stands in a scene (its centre inside a scene's box; the
//!   smallest when scenes overlap), and the move **ends inside the box of
//!   that same scene** (the scene's bounds block; only the server moves a
//!   token between scenes, item 21);
//! - that scene is not **paused** (item 20);
//! - the straight segment from the old centre to the new one crosses **no
//!   wall** of any scene it passes over (Q14b: every wall blocks, seen or
//!   not, of whatever kind; a door blocks while it is shut, as the table
//!   keeps it, else as its file starts it). A segment that touches a wall,
//!   an end of one included, is crossing it (the joints of a wall leave no
//!   gap); the old centre itself does not count, so a token the game master
//!   left on a wall's line can step off it.
//!
//! **Tokens never block tokens** (N-M6): a refusal because a cell is taken
//! would tell of a hidden token. And a refusal says only [`Refused::Blocked`]
//! or [`Refused::Paused`], never where the wall is (Q14b).
//!
//! **Light** (the maintainer's rule, every algorithm the lightest and
//! fastest): a scene's walls are read once into absolute segments with
//! their boxes; a move scans them once, rejecting by box before the exact
//! test (a bounded scan, no allocation per move). Measured in
//! `tests/board_move.rs` (`measured_judge_at_four_thousand_walls`).

use serde_json::Value;

/// A box: left, top, right, bottom.
pub type Rect = [f64; 4];

/// Why a move is refused: the only two answers a player is given.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Refused {
    /// A wall, a shut door or the scene's bounds stand in the way, or the
    /// token is in no scene: said as one word, never where.
    Blocked,
    /// The game master paused the scene (item 20).
    Paused,
}

/// What the room tells a window of a move refused by a wall or the bounds.
pub const BLOCKED: &str = "blocked: the token cannot go there";
/// What the room tells a window of a move refused by the pause.
pub const PAUSED: &str = "paused: the game master paused the scene";
/// What the room tells a window of a move onto a shown teleport point whose
/// far end's scene is paused (ADR 0121 Status 15, decided 2026-11-18),
/// followed by that scene's id: the token stays, and she is told which
/// scene is paused. A hidden point is never answered so: the token stands
/// on it (`board_teleport::Landing::shown`). Starts as [`PAUSED`] does, so
/// an older window says its plain "paused".
pub const PAUSED_THERE: &str = "paused there: ";

/// What the room tells a window of a move onto a shown teleport point with
/// no room for the token at its far end (`board_landing`): the token stays.
/// Starts as [`BLOCKED`] does, so an older window says its plain "blocked".
pub const NO_ROOM: &str = "blocked there: no room for the token";

impl Refused {
    /// The answer as the window is told it.
    #[must_use]
    pub fn words(self) -> &'static str {
        match self {
            Self::Blocked => BLOCKED,
            Self::Paused => PAUSED,
        }
    }
}

/// One wall of a scene, in board coordinates.
#[derive(Debug, Clone)]
pub struct Wall {
    pub id: String,
    /// `x1, y1, x2, y2`.
    pub line: [f64; 4],
    /// `Some(open)` for a door: how its file starts it.
    pub door: Option<bool>,
    /// Whether it stops sight (ADR 0121 T12): its `blocks` is `sight+light`
    /// (absent), `sight`, or a kind this build does not know (fails
    /// closed); `light` and `move` do not. Every wall blocks a move.
    pub sight: bool,
    /// Whether it stops light (ADR 0121 T13, item 11): its `blocks` is
    /// `sight+light` (absent), `light`, or a kind this build does not know
    /// (fails closed: less light, less shown); `sight` and `move` do not.
    pub light: bool,
    /// The segment's box, for the scan's quick rejection.
    bbox: Rect,
}

impl Wall {
    #[must_use]
    pub fn new(id: &str, line: [f64; 4], door: Option<bool>) -> Self {
        let bbox = [
            line[0].min(line[2]),
            line[1].min(line[3]),
            line[0].max(line[2]),
            line[1].max(line[3]),
        ];
        Self {
            id: id.to_owned(),
            line,
            door,
            sight: true,
            light: true,
            bbox,
        }
    }

    /// The wall with whether it stops sight.
    #[must_use]
    pub fn seeing(mut self, sight: bool) -> Self {
        self.sight = sight;
        self
    }

    /// The wall with whether it stops light.
    #[must_use]
    pub fn lighting(mut self, light: bool) -> Self {
        self.light = light;
        self
    }
}

/// A scene as the judge needs it: its id, its box on the board, its walls
/// and its teleport points (ADR 0121 item 21, T14) in board coordinates.
#[derive(Debug, Clone)]
pub struct Scene {
    pub id: String,
    pub rect: Rect,
    pub walls: Vec<Wall>,
    pub points: Vec<crate::board_teleport::Point>,
    /// Its cell, for a token's box landing in it (`board_teleport::box_in`).
    pub cell: crate::board_teleport::Cell,
    /// Its grid, for a way walked on it (`board_route`); `None`: played
    /// without one.
    pub lattice: Option<crate::board_route::Lattice>,
}

fn finite(v: &Value) -> Option<f64> {
    v.as_f64().filter(|x| x.is_finite())
}

impl Scene {
    /// A scene from its group's id, its box (`x, y, width, height` as it
    /// stands now) and its `verso.scene` (`scene`): the walls are relative
    /// to the group's corner. Every segment with a line of four numbers is
    /// a wall, whatever else it says (fails closed: a kind this build does
    /// not know still blocks); a `door` object makes it a door, open when
    /// its `open` is `true`. Its teleport points are read beside them
    /// (`board_teleport::points_of`).
    #[must_use]
    pub fn of(id: &str, (x, y, w, h): (f64, f64, f64, f64), scene: Option<&Value>) -> Self {
        let rect = [x.min(x + w), y.min(y + h), x.max(x + w), y.max(y + h)];
        let mut walls = Vec::new();
        let segs = scene
            .and_then(|s| s.get("walls"))
            .and_then(|w| w.get("segments"))
            .and_then(Value::as_array);
        for (i, seg) in segs.into_iter().flatten().enumerate() {
            let Some(l) = seg.get("line").and_then(Value::as_array) else {
                continue;
            };
            let n: Vec<f64> = l.iter().filter_map(finite).collect();
            if l.len() != 4 || n.len() != 4 {
                continue;
            }
            let wid = seg
                .get("id")
                .and_then(Value::as_str)
                .map_or_else(|| format!("#{i}"), str::to_owned);
            let door = seg
                .get("door")
                .filter(|d| d.is_object())
                .map(|d| d.get("open") == Some(&Value::Bool(true)));
            let blocks = seg.get("blocks").and_then(Value::as_str);
            let sight = !matches!(blocks, Some("light" | "move"));
            let light = !matches!(blocks, Some("sight" | "move"));
            walls.push(
                Wall::new(&wid, [x + n[0], y + n[1], x + n[2], y + n[3]], door)
                    .seeing(sight)
                    .lighting(light),
            );
        }
        Self {
            id: id.to_owned(),
            rect,
            walls,
            points: crate::board_teleport::points_of(scene, x, y),
            cell: crate::board_teleport::cell_of(scene, x, y),
            lattice: crate::board_route::Lattice::of(scene, x, y),
        }
    }

    /// The scene of a board file's node, `None` when the node is no scene
    /// or has no place.
    #[must_use]
    pub fn of_node(node: &Value) -> Option<Self> {
        let scene = node.get("verso")?.get("scene")?;
        let id = node.get("id")?.as_str()?;
        let b = (
            finite(node.get("x")?)?,
            finite(node.get("y")?)?,
            node.get("width").and_then(finite).unwrap_or(0.0),
            node.get("height").and_then(finite).unwrap_or(0.0),
        );
        Some(Self::of(id, b, Some(scene)))
    }

    fn area(&self) -> f64 {
        (self.rect[2] - self.rect[0]) * (self.rect[3] - self.rect[1])
    }
}

/// A scene is itself, so the judge reads a list of scenes or of scenes kept
/// (`scene_cache`, ADR 0121 T11a) alike.
impl AsRef<Scene> for Scene {
    fn as_ref(&self) -> &Scene {
        self
    }
}

/// What the table says of the scenes at the moment of the move: a door's
/// state as it keeps it, and which scenes are paused.
pub struct Play<'a> {
    /// Whether the door (scene, wall) is open as the table keeps it; `None`
    /// when the table keeps nothing for it (its file's start holds).
    pub door: &'a dyn Fn(&str, &str) -> Option<bool>,
    /// Whether the scene is paused.
    pub paused: &'a dyn Fn(&str) -> bool,
}

fn no_door(_: &str, _: &str) -> Option<bool> {
    None
}

fn not_paused(_: &str) -> bool {
    false
}

impl Play<'_> {
    /// No door kept, nothing paused (a board outside a table: the file's
    /// doors hold).
    pub const FILE: Play<'static> = Play {
        door: &no_door,
        paused: &not_paused,
    };
}

/// A token's box as `x, y, width, height`.
#[must_use]
pub fn rect_of(x: f64, y: f64, w: f64, h: f64) -> Rect {
    [x, y, x + w, y + h]
}

fn centre(r: &Rect) -> [f64; 2] {
    [(r[0] + r[2]) / 2.0, (r[1] + r[3]) / 2.0]
}

fn contains(r: &Rect, p: [f64; 2]) -> bool {
    p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3]
}

/// How far a box may stick out of the scene's (rounding, a half unit).
const EDGE: f64 = 0.5;

pub(crate) fn inside(inner: &Rect, outer: &Rect) -> bool {
    inner[0] >= outer[0] - EDGE
        && inner[1] >= outer[1] - EDGE
        && inner[2] <= outer[2] + EDGE
        && inner[3] <= outer[3] + EDGE
}

/// The scene a token stands in: the smallest whose box holds its centre.
#[must_use]
pub fn scene_at<'s, S: AsRef<Scene>>(scenes: &'s [S], token: &Rect) -> Option<&'s Scene> {
    let c = centre(token);
    scenes
        .iter()
        .map(AsRef::as_ref)
        .filter(|s| contains(&s.rect, c))
        .min_by(|a, b| a.area().total_cmp(&b.area()))
}

fn cross(a: [f64; 2], b: [f64; 2]) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}

/// Whether the move `p → q` touches the wall `a → b` anywhere but at `p`.
pub(crate) fn crosses(p: [f64; 2], q: [f64; 2], w: &[f64; 4]) -> bool {
    let (a, b) = ([w[0], w[1]], [w[2], w[3]]);
    let d = [q[0] - p[0], q[1] - p[1]];
    let e = [b[0] - a[0], b[1] - a[1]];
    let ap = [a[0] - p[0], a[1] - p[1]];
    let len2 = d[0] * d[0] + d[1] * d[1];
    let scale = (len2.sqrt() + e[0].hypot(e[1])).max(1.0);
    let eps = 1e-9 * scale * scale;
    let denom = cross(d, e);
    // Past `p` along the move: a token standing on a wall may step off it.
    let past = 1e-9;
    if denom.abs() <= eps {
        // Parallel: only a wall on the move's own line can be met.
        if cross(ap, d).abs() > eps || len2 == 0.0 {
            return false;
        }
        let ta = (ap[0] * d[0] + ap[1] * d[1]) / len2;
        let tb = ((b[0] - p[0]) * d[0] + (b[1] - p[1]) * d[1]) / len2;
        let (lo, hi) = (ta.min(tb), ta.max(tb));
        return hi > past && lo <= 1.0 + past;
    }
    let t = cross(ap, e) / denom;
    let u = cross(ap, d) / denom;
    let slack = 1e-9;
    t > past && t <= 1.0 + slack && u >= -slack && u <= 1.0 + slack
}

/// Whether a box `r` meets the box `s`.
pub(crate) fn meets(r: &Rect, s: &Rect) -> bool {
    r[0] <= s[2] && s[0] <= r[2] && r[1] <= s[3] && s[1] <= r[3]
}

/// The judge (item 5): whether a token's box may go from `from` (its last
/// accepted place) to `to`, as the scenes stand now and as the table plays
/// them (`play`). A move to where it already is is no move: taken.
///
/// # Errors
/// [`Refused::Paused`] when its scene is paused; [`Refused::Blocked`] when
/// it is in no scene, changes size, ends outside its scene, or its path
/// meets a wall or a shut door.
pub fn judge_move<S: AsRef<Scene>>(
    scenes: &[S],
    from: &Rect,
    to: &Rect,
    play: &Play<'_>,
) -> Result<(), Refused> {
    judge(scenes, from, to, play, false)
}

/// [`judge_move`] of a move that may also change the token's size (its
/// size in cells of the scene it ends in, which the CALLER asks: a token
/// whose box is not its cells of its scene's cell, set down by a plain
/// move, takes that size, the gate of 2026-11-19, I2). Judged as any move:
/// its scene, its pause, the box it ends in inside that scene, its path
/// from centre to centre against the walls and shut doors.
///
/// # Errors
/// As [`judge_move`], but for the size.
pub fn judge_move_resized<S: AsRef<Scene>>(
    scenes: &[S],
    from: &Rect,
    to: &Rect,
    play: &Play<'_>,
) -> Result<(), Refused> {
    judge(scenes, from, to, play, true)
}

fn judge<S: AsRef<Scene>>(
    scenes: &[S],
    from: &Rect,
    to: &Rect,
    play: &Play<'_>,
    resize: bool,
) -> Result<(), Refused> {
    let same = |a: f64, b: f64| (a - b).abs() < 1e-6;
    if from.iter().zip(to).all(|(a, b)| same(*a, *b)) {
        return Ok(());
    }
    if !to.iter().all(|v| v.is_finite())
        || (resize && (to[2] <= to[0] || to[3] <= to[1]))
        || (!resize
            && (!same(from[2] - from[0], to[2] - to[0]) || !same(from[3] - from[1], to[3] - to[1])))
    {
        return Err(Refused::Blocked);
    }
    let Some(home) = scene_at(scenes, from) else {
        return Err(Refused::Blocked);
    };
    if (play.paused)(&home.id) {
        return Err(Refused::Paused);
    }
    if !inside(to, &home.rect) {
        return Err(Refused::Blocked);
    }
    let (p, q) = (centre(from), centre(to));
    let path = [
        p[0].min(q[0]),
        p[1].min(q[1]),
        p[0].max(q[0]),
        p[1].max(q[1]),
    ];
    for s in scenes
        .iter()
        .map(AsRef::as_ref)
        .filter(|s| meets(&path, &s.rect))
    {
        for w in &s.walls {
            if !meets(&path, &w.bbox) {
                continue;
            }
            if let Some(start) = w.door
                && (play.door)(&s.id, &w.id).unwrap_or(start)
            {
                continue;
            }
            if crosses(p, q, &w.line) {
                return Err(Refused::Blocked);
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod vectors {
    //! The judge's shared vectors (`board_move_vectors.json`): the window's
    //! mirror (`app/ui/src/board/moveJudge.ts`) reads the same file.
    use super::*;

    #[test]
    fn the_shared_vectors_are_judged_as_they_say() {
        let v: Value = serde_json::from_str(include_str!("board_move_vectors.json")).unwrap();
        let scenes: Vec<Scene> = v["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(Scene::of_node)
            .collect();
        for s in &scenes {
            assert_eq!(s.walls.len() as u64, v["walls"][&s.id].as_u64().unwrap());
        }
        let n = |x: &Value| x.as_f64().unwrap();
        for case in v["cases"].as_array().unwrap() {
            let name = case["name"].as_str().unwrap();
            let (w, h) = case
                .get("size")
                .map_or((70.0, 70.0), |s| (n(&s[0]), n(&s[1])));
            let from = rect_of(n(&case["from"][0]), n(&case["from"][1]), 70.0, 70.0);
            let to = rect_of(n(&case["to"][0]), n(&case["to"][1]), w, h);
            let doors: Vec<(String, String, bool)> = case["doors"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|d| {
                    (
                        d[0].as_str().unwrap().to_owned(),
                        d[1].as_str().unwrap().to_owned(),
                        d[2].as_bool().unwrap(),
                    )
                })
                .collect();
            let paused: Vec<&str> = case["paused"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .collect();
            let door = |s: &str, w: &str| {
                doors
                    .iter()
                    .find(|(ds, dw, _)| ds == s && dw == w)
                    .map(|d| d.2)
            };
            let pause = |s: &str| paused.contains(&s);
            let play = Play {
                door: &door,
                paused: &pause,
            };
            let judged = if case["resize"].as_bool() == Some(true) {
                judge_move_resized(&scenes, &from, &to, &play)
            } else {
                judge_move(&scenes, &from, &to, &play)
            };
            let got = match judged {
                Ok(()) => "ok",
                Err(Refused::Blocked) => "blocked",
                Err(Refused::Paused) => "paused",
            };
            assert_eq!(got, case["answer"], "{name}");
        }
    }
}
