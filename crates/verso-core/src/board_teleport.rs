// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! Teleport points between scenes (ADR 0121 item 21, step T14). Pure: the
//! scenes in, a landing out; no IO, the same code in the server and in the
//! app-as-server, mirrored in the window (`app/ui/src/board/teleports.ts`,
//! the same vectors: `board_teleport_vectors.json`).
//!
//! **Where a point lives** (chosen in the code in place of item 21's
//! `[PROPOSED]` pin node): in the scene's own record, beside its walls —
//! `verso.scene.teleports`, a list of `{"id": "tp-…", "at": [x, y], "to":
//! "<another point's id>", "shown": true}` — so the move's judge reads them
//! in the same cached pass as the walls (`scene_cache`), and the scene's
//! allowlist (`canvas_scene`) keeps them from players: a player is served
//! only the shown points, each cut to `id`, `at` and `shown`; where a point
//! leads and a hidden point never. `at` is relative to the scene group's
//! corner, in board units; `to` absent makes an arrival only (a one-way
//! link); `shown` absent hides the point. Ids are unique across the board;
//! the two ends lie in two scenes of the same board, or in one scene — or,
//! with `"board": "<path>"`, `to` names a point of another board
//! (`board_teleport_far`): such a point never lands on this one.
//!
//! **When it fires** (item 21's rules): a move that ends with the token's
//! box over a point that leads somewhere, not under it before — the box
//! holding the point, its left and top edges in, its right and bottom out,
//! so a point on a line between two cells belongs to one cell only — and
//! whose `to` names one point, lying inside some scene of the board. A
//! token of ½ or ¼ of a cell on a square grid that snaps is over the points
//! of the whole cell it stands in ([`foot`]: the point is that cell's
//! middle, and three of its quarters did nothing; the play test of
//! 2026-12-22). A point under the token already is not stepped onto: a big
//! token, or a small one, that shuffles where it arrived is not taken back.
//! Of several points under the box the one nearest its centre fires (of
//! two as near, the smaller id). **Never on an arrival**: the server's own
//! write (and the window's) is the teleport, never judged again, so a
//! two-way link or an arrival on a point never loops.
//!
//! **Where it lands**: the box of the token's size **in cells**
//! (`verso.token.size`) of the cell of the smallest scene holding that
//! point, there where there is room for it (`board_landing`: never across a
//! wall or out of the scene, off the other tokens when it can be) —
//! snapped as that scene snaps a token (a square grid's corner to a cell's
//! corner; a turned square grid's centre to its cell's centre; on a hex
//! grid, or with no snapping, centred on the point; a token of ½ or ¼ of
//! a cell on a square grid to the corner of one of its cell's quarters or
//! sixteenths, the decision of 2026-11-26). A stretched grid's
//! box is its cells of `size` wide and of `sizeY` high (A11 of
//! 2026-11-19). A
//! scene with no grid at all counts 70 units a cell, as the window does; a
//! *Sem grade* scene keeps its scale (its grid's `size`, neither drawn nor
//! snapped to). The maintainer's case of 2026-11-19: a token teleported
//! into a scene whose cells are three times bigger arrives three times
//! bigger, never at its old size in units. With no room for it there, the
//! token does not go ([`Landing::rect`]).

use serde_json::Value;

use crate::board_landing::{Ground, place};
use crate::board_move::{Rect, Scene};

/// How many points of one scene are read (more are left out: they do not
/// fire). Chosen in the code, the measured figure.
pub const POINTS_MOST: usize = 200;

/// A board's cell where no scene's grid says otherwise (the window's
/// `tokenSide`, `NO_GRID_CELL`).
pub const NO_GRID_CELL: f64 = 70.0;
/// The smallest and largest cell a grid may have (the window's `MIN_CELL`,
/// `MAX_CELL`): outside them the grid is read as none.
pub const MIN_CELL: f64 = 4.0;
pub const MAX_CELL: f64 = 4000.0;

/// The largest turn a grid is read with, either way, in degrees.
pub const MAX_ANGLE: f64 = 90.0;

/// A scene's cell as a token's box reads it.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Cell {
    /// Board units a cell along the grid's x axis (a square's side, a
    /// hex's width across its flats).
    pub size: f64,
    /// Board units a cell along the grid's y axis (`sizeY`; `size` when
    /// the grid is not stretched).
    pub size_y: f64,
    /// The grid's turn about its origin, in degrees, clockwise on the
    /// screen (`angle`; 0 when it has none).
    pub angle: f64,
    /// On a square grid that snaps: the corner of cell (0, 0) on the board
    /// (the grid's origin), to which a token's corner is held — or, on a
    /// turned grid, about which its cells turn. `None`: centred where it
    /// lands.
    pub square: Option<[f64; 2]>,
}

/// A grid's `sizeY` as the window reads it (`scene.ts`, `gridOf`): a
/// number held from [`MIN_CELL`] to [`MAX_CELL`], `size` when it is none or
/// within a thousandth of `size`.
#[must_use]
pub fn size_y_of(g: &Value, size: f64) -> f64 {
    match g.get("sizeY").and_then(finite) {
        Some(y) => {
            let y = y.clamp(MIN_CELL, MAX_CELL);
            if (y - size).abs() <= 0.001 { size } else { y }
        }
        None => size,
    }
}

/// A grid's `angle` as the window reads it: a number held to
/// ±[`MAX_ANGLE`], else 0.
#[must_use]
pub fn angle_of(g: &Value) -> f64 {
    g.get("angle")
        .and_then(finite)
        .map_or(0.0, |a| a.clamp(-MAX_ANGLE, MAX_ANGLE))
}

/// The cell of a scene's `verso.scene` whose group's corner is at
/// `(x, y)`, read as the window reads the grid (`scene.ts`, `gridOf`): a
/// grid of a known `type` and a `size` from [`MIN_CELL`] to [`MAX_CELL`],
/// snapping unless `snap` is `false`; anything else is no grid, a cell of
/// [`NO_GRID_CELL`].
#[must_use]
pub fn cell_of(scene: Option<&Value>, x: f64, y: f64) -> Cell {
    let none = Cell {
        size: NO_GRID_CELL,
        size_y: NO_GRID_CELL,
        angle: 0.0,
        square: None,
    };
    let Some(g) = scene.and_then(|s| s.get("grid")).filter(|g| g.is_object()) else {
        return none;
    };
    let kind = g.get("type").and_then(Value::as_str);
    let size = g
        .get("size")
        .and_then(finite)
        .filter(|s| (MIN_CELL..=MAX_CELL).contains(s));
    let (Some(kind @ ("square" | "hex-pointy" | "hex-flat")), Some(size)) = (kind, size) else {
        return none;
    };
    let snaps = g.get("snap") != Some(&Value::Bool(false));
    let origin = g
        .get("origin")
        .and_then(Value::as_array)
        .filter(|o| o.len() == 2)
        .and_then(|o| Some([finite(&o[0])?, finite(&o[1])?]))
        .unwrap_or([0.0, 0.0]);
    Cell {
        size,
        size_y: size_y_of(g, size),
        angle: angle_of(g),
        square: (kind == "square" && snaps).then_some([x + origin[0], y + origin[1]]),
    }
}

/// The smallest and largest size of a token, in cells: a quarter of a
/// cell (the maintainer's decision of 2026-11-26: a half and a quarter of a
/// cell beside 1 to 8) and eight.
pub const MIN_TOKEN_CELLS: f64 = 0.25;
pub const MAX_TOKEN_CELLS: f64 = 8.0;

/// A token's size in cells as a number reads (the window's `sizeOf`, the
/// decision of 2026-11-26): one of ¼, ½ and 1 to 8. Under one cell, the
/// nearest of ¼, ½ and 1 (halfway goes up: under ⅜ a quarter, under ¾ a
/// half); from one cell, rounded (halves up) and held to 8; nothing, zero
/// or below, or no number, 1 (as before: an older file reads the same).
#[must_use]
pub fn cells_of(n: f64) -> f64 {
    if !n.is_finite() || n <= 0.0 {
        1.0
    } else if n < 0.375 {
        MIN_TOKEN_CELLS
    } else if n < 0.75 {
        0.5
    } else {
        n.round().min(MAX_TOKEN_CELLS)
    }
}

/// A token's size in cells as its node's `verso.token.size` says (the
/// window's `tokenOf`): [`cells_of`], else 1.
#[must_use]
pub fn token_cells(node: &Value) -> f64 {
    node.pointer("/verso/token/size")
        .and_then(finite)
        .map_or(1.0, cells_of)
}

/// The cell a token of `cells` cells snaps to inside `cell`: on a square
/// grid a token under one cell snaps on the cell's parts its side cuts it
/// in (½: the 4 quarters of a cell, ¼: its 16 spots; the decision of
/// 2026-11-26), the cell itself otherwise (a hex grid's small token sits
/// at its hex's centre: no parts of a hex).
#[must_use]
pub fn snap_cell(cell: &Cell, cells: f64) -> Cell {
    if cell.square.is_none() || cells >= 1.0 {
        return *cell;
    }
    Cell {
        size: cell.size * cells,
        size_y: cell.size_y * cells,
        ..*cell
    }
}

/// The window's `Math.round`: halves go up, negative ones too.
fn round_half_up(n: f64) -> f64 {
    (n + 0.5).floor()
}

/// The window's rounding of a turned grid's box: to the hundredth.
fn hundredth(n: f64) -> f64 {
    round_half_up(n * 100.0) / 100.0
}

/// Whether a token of `cells` cells covers an even number of cells a side
/// (2, 4, 6, 8): its centre is a corner its cells share, never a cell's
/// centre (`scene.ts`, `evenCells`).
fn even_cells(cells: f64) -> bool {
    cells >= 2.0 && cells % 2.0 == 0.0
}

/// The centre of the cell of a turned square grid whose origin is `o` on
/// the board that holds `p`, or with `corner` the corner of its cells
/// nearest `p` (a token of an even number of cells) (`scene.ts`:
/// `snapPoint` and `cornerNear` through the grid's frame, the same
/// operations in the same order).
fn turned_centre(cell: &Cell, o: [f64; 2], p: [f64; 2], corner: bool) -> [f64; 2] {
    let (s, c) = cell.angle.to_radians().sin_cos();
    let (dx, dy) = (p[0] - o[0], p[1] - o[1]);
    let gx = dx * c + dy * s;
    let mut gy = -dx * s + dy * c;
    if cell.size_y != cell.size {
        gy = gy * cell.size / cell.size_y;
    }
    let (qx, qy) = if corner {
        (
            (gx / cell.size + 0.5).floor() * cell.size,
            (gy / cell.size + 0.5).floor() * cell.size,
        )
    } else {
        (
            ((gx / cell.size).floor() + 0.5) * cell.size,
            ((gy / cell.size).floor() + 0.5) * cell.size,
        )
    };
    let uy = if cell.size_y == cell.size {
        qy
    } else {
        qy * cell.size_y / cell.size
    };
    [o[0] + (qx * c - uy * s), o[1] + (qx * s + uy * c)]
}

/// A token's box of `cells` cells of `cell` (that many cells of `size`
/// wide and of `size_y` high; [`cells_of`]), centred on `at`, snapped as
/// the scene snaps a token (`scene.ts`, `snapBox`: a square grid's corner
/// to the nearest cell corner; a turned one's centre to its cell's centre,
/// an even number of cells' to the nearest corner of its cells, to the
/// hundredth; else centred) — a token under one cell on its cell's parts
/// ([`snap_cell`]).
#[must_use]
pub fn box_in(cell: &Cell, at: [f64; 2], cells: f64) -> Rect {
    let n = cells_of(cells);
    let (w, h) = (n * cell.size, n * cell.size_y);
    let (mut x, mut y) = (at[0] - w / 2.0, at[1] - h / 2.0);
    let step = snap_cell(cell, n);
    if let Some(o) = cell.square {
        if cell.angle == 0.0 {
            x = o[0] + round_half_up((x - o[0]) / step.size) * step.size;
            y = o[1] + round_half_up((y - o[1]) / step.size_y) * step.size_y;
        } else {
            let [cx, cy] = turned_centre(&step, o, at, even_cells(n));
            x = hundredth(cx - w / 2.0);
            y = hundredth(cy - h / 2.0);
        }
    }
    [x, y, x + w, y + h]
}

/// One teleport point, in board coordinates.
#[derive(Debug, Clone, PartialEq)]
pub struct Point {
    pub id: String,
    /// The point on the board (the scene's corner added).
    pub at: [f64; 2],
    /// The point it leads to; `None` for an arrival only.
    pub to: Option<String>,
    /// Shown to players (absent: hidden).
    pub shown: bool,
    /// The board its `to` lies on, when it is another board of the folder
    /// (`board_teleport_far`, the maintainer's "ambos!" of 2026-11-19): the
    /// path from the folder's root, as a card's `file` names a note. `None`:
    /// this board.
    pub board: Option<String>,
}

fn finite(v: &Value) -> Option<f64> {
    v.as_f64().filter(|x| x.is_finite())
}

/// The points of a scene's `verso.scene` whose group's corner is at
/// `(x, y)`. An entry with no id (a non-empty string) or no `at` of two
/// numbers is left out; a `to` that is no string is none.
#[must_use]
pub fn points_of(scene: Option<&Value>, x: f64, y: f64) -> Vec<Point> {
    let list = scene
        .and_then(|s| s.get("teleports"))
        .and_then(Value::as_array);
    let mut out = Vec::new();
    for p in list.into_iter().flatten() {
        if out.len() >= POINTS_MOST {
            break;
        }
        let Some(id) = p
            .get("id")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
        else {
            continue;
        };
        let Some(at) = p.get("at").and_then(Value::as_array) else {
            continue;
        };
        let n: Vec<f64> = at.iter().filter_map(finite).collect();
        if at.len() != 2 || n.len() != 2 {
            continue;
        }
        // Another board's point (`board_teleport_far`): a `board` that names
        // no board leaves the point leading nowhere, never to this board.
        let board = p.get("board").map(|b| {
            b.as_str()
                .filter(|b| crate::board_teleport_far::path_ok(b))
                .map(str::to_owned)
        });
        let to = p
            .get("to")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty() && !matches!(board, Some(None)))
            .map(str::to_owned);
        out.push(Point {
            id: id.to_owned(),
            at: [x + n[0], y + n[1]],
            to,
            shown: p.get("shown") == Some(&Value::Bool(true)),
            board: board.flatten(),
        });
    }
    out
}

/// Where a move that ends on a point takes the token.
#[derive(Debug, Clone, PartialEq)]
pub struct Landing {
    /// The point the move ended on.
    pub point: String,
    /// The point it leads to.
    pub to: String,
    /// The scene the token lands in (the smallest holding the point).
    pub scene: String,
    /// The token's box there: its size in cells of that scene's cell, by the
    /// point, where there is room for it (`board_landing::place`); `None`
    /// when there is none.
    pub rect: Option<Rect>,
    /// Whether the point the move ended on is shown to players. Its far
    /// end's scene paused (ADR 0121 Status 15, decided 2026-11-18), or with
    /// no room for the token: a shown point refuses the move, saying which
    /// scene is paused (`board_move::PAUSED_THERE`) or that there is no
    /// room (`board_move::NO_ROOM`); a hidden one lets the token stand on
    /// it, no teleport and no word.
    pub shown: bool,
}

/// Whether the box `r` holds the point `p`: left and top edges in, right
/// and bottom out.
fn holds(r: &Rect, p: [f64; 2]) -> bool {
    p[0] >= r[0] && p[0] < r[2] && p[1] >= r[1] && p[1] < r[3]
}

fn contains(r: &Rect, p: [f64; 2]) -> bool {
    p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3]
}

fn area(r: &Rect) -> f64 {
    (r[2] - r[0]) * (r[3] - r[1])
}

/// The box a token standing at `b` steps on the points of `scene` with: its
/// own; of one under a cell on a square grid that snaps, the whole cell it
/// stands in.
fn foot(scene: &Scene, b: &Rect) -> Rect {
    let c = [(b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0];
    let small = b[2] - b[0] < scene.cell.size * 0.75;
    if small && scene.cell.square.is_some() && contains(&scene.rect, c) {
        box_in(&scene.cell, c, 1.0)
    } else {
        *b
    }
}

/// The point a move whose box ends at `to` fires: of the points under the
/// box that lead somewhere, the one nearest its centre (of two as near, the
/// smaller id), on this board or another.
pub(crate) fn picked<'a, S: AsRef<Scene>>(scenes: &'a [S], to: &Rect) -> Option<&'a Point> {
    stepped(scenes, None, to)
}

/// [`picked`] of a move from `from`: never a point that was under the token
/// there already.
pub(crate) fn stepped<'a, S: AsRef<Scene>>(
    scenes: &'a [S],
    from: Option<&Rect>,
    to: &Rect,
) -> Option<&'a Point> {
    let c = [(to[0] + to[2]) / 2.0, (to[1] + to[3]) / 2.0];
    let mut best: Option<(&Point, f64)> = None;
    for s in scenes.iter().map(AsRef::as_ref) {
        if s.points.is_empty() {
            continue;
        }
        let (on, was) = (foot(s, to), from.map(|f| foot(s, f)));
        for p in &s.points {
            if p.to.is_none() || !holds(&on, p.at) || was.is_some_and(|w| holds(&w, p.at)) {
                continue;
            }
            let d = (p.at[0] - c[0]).hypot(p.at[1] - c[1]);
            let better = best.is_none_or(|(b, bd)| d < bd || (d == bd && p.id < b.id));
            if better {
                best = Some((p, d));
            }
        }
    }
    best.map(|(p, _)| p)
}

/// The scene holding `at`, the smallest of those that do.
pub(crate) fn scene_holding<S: AsRef<Scene>>(scenes: &[S], at: [f64; 2]) -> Option<&Scene> {
    scenes
        .iter()
        .map(AsRef::as_ref)
        .filter(|s| contains(&s.rect, at))
        .min_by(|a, b| area(&a.rect).total_cmp(&area(&b.rect)))
}

/// Where a move from `from` to `to` takes a token of `cells` cells
/// ([`token_cells`]), if it steps onto a point that leads somewhere (the
/// module's rules), as `ground` stands at the far end; `None` for a plain
/// move, and when the box stays where it was (no move, as the judge reads
/// it — the place the room accepted, the arrival itself, is never a move
/// onto a point).
#[must_use]
pub fn landing_after<S: AsRef<Scene>>(
    scenes: &[S],
    from: &Rect,
    to: &Rect,
    cells: f64,
    ground: &Ground<'_>,
) -> Option<Landing> {
    if from.iter().zip(to).all(|(a, b)| (a - b).abs() < 1e-6) {
        return None;
    }
    let from = stepped(scenes, Some(from), to)?;
    // A point that leads to another board lands nowhere on this one
    // (`board_teleport_far`), whatever ids this board holds.
    if from.board.is_some() {
        return None;
    }
    let want = from.to.as_deref()?;
    // The far end: one point of that id on the board (two would be a
    // guess), not the point itself.
    let mut found = scenes
        .iter()
        .flat_map(|s| s.as_ref().points.iter())
        .filter(|p| p.id == want);
    let end = found.next()?;
    if found.next().is_some() || end.id == from.id {
        return None;
    }
    let scene = scene_holding(scenes, end.at)?;
    Some(Landing {
        point: from.id.clone(),
        shown: from.shown,
        to: end.id.clone(),
        scene: scene.id.clone(),
        rect: place(scenes, scene, end.at, cells, ground),
    })
}

#[cfg(test)]
#[path = "board_teleport_tests.rs"]
mod tests;
