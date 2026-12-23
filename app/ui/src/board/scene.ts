// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Scenes and their grid (ADR 0121 step T1; Q0 (a)). A scene is a group of
// the board — a JSON Canvas `group` node, a frame on Verso's board — that
// carries `"verso": {"scene": …}`; Obsidian shows it as the group it is. Its
// grid is square, hex with a point up, or hex with a flat top, every length
// in the board's units and every place relative to the group's corner, so
// the grid moves with the group. The scene records what it was aligned on
// (`anchor`: the group's size, its map card's box inside it and the
// picture's hash): when any of them no longer matches — the map moved or
// resized inside the group, the group resized, the picture changed, here or
// in Obsidian — the scene says it needs aligning again instead of drawing a
// grid that no longer lies on the map (fails closed, the second reading's
// N-B5). Pure: no DOM, no IO.
//
// What the file holds, under the group's `verso.scene` (the keys a player is
// served are the core's allowlist, `verso_core::canvas_scene`):
//
//   version  1
//   grid     { type, size, sizeY?, angle?, origin: [x, y], unit, distance,
//              diagonals, numbers, snap, shown, color, opacity, width }
//   anchor   { size: [w, h], map: "<node id>", box: [x, y, w, h], hash }
//
// `size` is the distance between the centres of two neighbouring cells (a
// square's side; a hex's width across its flats). `origin` is a corner of
// cell (0, 0) on a square grid and the centre of cell (0, 0) on a hex one.
// A stretched or turned grid (the maintainer's A11 of 2026-11-19) adds
// `sizeY`, the cell along the grid's own y axis (`size` stays the x one),
// and `angle`, its turn about the origin in degrees, clockwise on the
// screen; each is written only when it says something (a `sizeY` other
// than `size`, an `angle` other than 0), so a grid of before reads and
// writes back byte for byte. Such a grid is an affine frame: a point p of
// the scene is q = S⁻¹·R(−angle)·(p − origin) in the grid's own space,
// S = diag(1, sizeY / size), where it is the regular grid of origin 0.
// Any other key of the scene (a later step's fog or walls) is kept as read.

import type { Affine } from "../watabou/picture";
import { Sha256 } from "../web/offline/sha256";

export type GridType = "square" | "hex-pointy" | "hex-flat";
export type Diagonals = "5-10-5" | "equal" | "euclid";
/** How the lines are drawn: `auto` white or near-black, chosen against
 *  the map's mean brightness (gridInk.ts); or one colour. Either at the
 *  grid's opacity, linear (0: no line). */
export type GridColor = "auto" | "dark" | "light" | string;

export type Grid = {
  type: GridType;
  /** The cell along the grid's x axis. */
  size: number;
  /** The cell along the grid's y axis (`size` when not stretched). */
  sizeY: number;
  /** The grid's turn about its origin, degrees clockwise on the screen. */
  angle: number;
  origin: [number, number];
  unit: string;
  distance: number;
  diagonals: Diagonals;
  numbers: boolean;
  snap: boolean;
  shown: boolean;
  color: GridColor;
  opacity: number;
  width: number;
};

export type Anchor = { size: [number, number]; box?: [number, number, number, number]; hash?: string };

/** A scene: its grid, the map node it names (the file card of its
 *  picture), what it was aligned on, and the keys of later steps as read. */
export type Scene = { grid: Grid | null; map: string | null; anchor: Anchor | null; rest: Record<string, unknown> };

export type Box = { x: number; y: number; width: number; height: number };
export type Pt = [number, number];

export const GRID_TYPES: readonly GridType[] = ["square", "hex-pointy", "hex-flat"];
export const DIAGONALS: readonly Diagonals[] = ["5-10-5", "equal", "euclid"];
/** The smallest and largest cell, in the board's units. */
export const MIN_CELL = 4;
export const MAX_CELL = 4000;
/** The largest turn a grid is read with, either way, in degrees. */
export const MAX_ANGLE = 90;

const SQRT3 = Math.sqrt(3);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pair = (v: unknown): [number, number] | null => (Array.isArray(v) && v.length === 2 && finite(v[0]) && finite(v[1]) ? [v[0], v[1]] : null);
const round = (n: number): number => Math.round(n * 1000) / 1000;

/** A new grid, in the interface's language's usual units: 1.5 m a cell in
 *  Portuguese, 5 ft in English (ADR 0121 item 2). */
export function defaultGrid(lang: string, type: GridType = "square", size = 50): Grid {
  const pt = lang.toLowerCase().startsWith("pt");
  return { type, size, sizeY: size, angle: 0, origin: [0, 0], unit: pt ? "m" : "ft", distance: pt ? 1.5 : 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.35, width: 1 };
}

/** "Sem grade" / "No grid" (the polish round of 2026-11-19): a grid that
 *  is neither drawn nor snapped to, kept for its scale — what the ruler and
 *  vision ranges measure by. A region or city map is such a scene. */
export function gridless(lang: string, from?: Grid | null): Grid {
  return { ...(from ?? { ...defaultGrid(lang), diagonals: "euclid" as Diagonals }), shown: false, snap: false };
}

/** Whether a grid is "Sem grade": neither drawn nor snapped to. */
export const isGridless = (g: Grid | null): boolean => g === null || (!g.shown && !g.snap);

function gridOf(v: unknown, lang: string): Grid | null {
  if (!isRecord(v)) return null;
  const type = GRID_TYPES.includes(v["type"] as GridType) ? (v["type"] as GridType) : null;
  const size = finite(v["size"]) && v["size"] >= MIN_CELL && v["size"] <= MAX_CELL ? v["size"] : null;
  if (!type || size === null) return null;
  const d = defaultGrid(lang, type, size);
  // Held to the cell's bounds; as good as `size` (a thousandth, what the
  // file keeps) is `size`, so it is not written back.
  const y = finite(v["sizeY"]) ? Math.min(MAX_CELL, Math.max(MIN_CELL, v["sizeY"])) : size;
  return {
    type,
    size,
    sizeY: Math.abs(y - size) <= 0.001 ? size : y,
    angle: finite(v["angle"]) ? Math.min(MAX_ANGLE, Math.max(-MAX_ANGLE, v["angle"])) + 0 : 0,
    origin: pair(v["origin"]) ?? d.origin,
    unit: typeof v["unit"] === "string" ? v["unit"].slice(0, 16) : d.unit,
    distance: finite(v["distance"]) && v["distance"] > 0 ? v["distance"] : d.distance,
    diagonals: DIAGONALS.includes(v["diagonals"] as Diagonals) ? (v["diagonals"] as Diagonals) : d.diagonals,
    numbers: v["numbers"] === true,
    snap: v["snap"] !== false,
    shown: v["shown"] !== false,
    color: typeof v["color"] === "string" && /^(auto|dark|light|#[0-9a-f]{6})$/i.test(v["color"]) ? v["color"] : d.color,
    // Zero is zero (2026-11-19): no floor under the slider.
    opacity: finite(v["opacity"]) ? Math.min(1, Math.max(0, v["opacity"])) : d.opacity,
    width: finite(v["width"]) ? Math.min(4, Math.max(0.5, v["width"])) : d.width,
  };
}

function anchorOf(v: unknown): Anchor | null {
  if (!isRecord(v)) return null;
  const size = pair(v["size"]);
  if (!size) return null;
  const out: Anchor = { size };
  const b = Array.isArray(v["box"]) && v["box"].length === 4 && v["box"].every(finite) ? (v["box"] as [number, number, number, number]) : null;
  if (b) out.box = b;
  if (typeof v["hash"] === "string" && /^[0-9a-f]{16,128}$/.test(v["hash"])) out.hash = v["hash"];
  return out;
}

/** The scene a node is, or null: a group whose `verso.scene` is an object. */
export function sceneOf(node: { type?: unknown; verso?: unknown } | null | undefined, lang = "en"): Scene | null {
  if (!node || node.type !== "group" || !isRecord(node.verso) || !isRecord(node.verso["scene"])) return null;
  const raw = node.verso["scene"];
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) if (!["grid", "map", "anchor", "version"].includes(k)) rest[k] = v;
  const map = typeof raw["map"] === "string" && raw["map"] !== "" ? raw["map"] : null;
  return { grid: gridOf(raw["grid"], lang), map, anchor: anchorOf(raw["anchor"]), rest };
}

/** What the file holds of a scene. */
export function sceneData(s: Scene): Record<string, unknown> {
  const out: Record<string, unknown> = { version: 1, ...s.rest };
  if (s.grid) {
    const g = s.grid;
    const extra: Record<string, number> = {};
    if (Math.abs(ySize(g) - g.size) > 0.001) extra["sizeY"] = round(ySize(g));
    if (round(turnOf(g)) !== 0) extra["angle"] = round(turnOf(g));
    out["grid"] = {
      type: g.type,
      size: round(g.size),
      ...extra,
      origin: [round(g.origin[0]), round(g.origin[1])],
      unit: g.unit,
      distance: g.distance,
      diagonals: g.diagonals,
      numbers: g.numbers,
      snap: g.snap,
      shown: g.shown,
      color: g.color,
      opacity: round(g.opacity),
      width: g.width,
    };
  }
  if (s.map) out["map"] = s.map;
  if (s.anchor) out["anchor"] = { ...s.anchor };
  return out;
}

/** The node made a scene (or, with null, a plain group again); its other
 *  `verso` keys kept. */
export function withScene<T extends object>(node: T, scene: Scene | null): T {
  const was = (node as Record<string, unknown>)["verso"];
  const verso = isRecord(was) ? { ...was } : {};
  if (scene) verso["scene"] = sceneData(scene);
  else delete verso["scene"];
  const out = { ...node };
  if (Object.keys(verso).length > 0) (out as Record<string, unknown>)["verso"] = verso;
  else delete (out as Record<string, unknown>)["verso"];
  return out;
}

/* --------------------------------------------------------------- math -- */

/** Positive remainder. */
const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** Degrees to radians, as the core's `f64::to_radians` (the same product). */
const RAD = Math.PI / 180;

/** A grid's `sizeY` and `angle`, read defensively (a grid built by hand
 *  without them is plain). */
const ySize = (g: Pick<Grid, "size"> & { sizeY?: number }): number => (finite(g.sizeY) && g.sizeY > 0 ? g.sizeY : g.size);
const turnOf = (g: { angle?: number }): number => (finite(g.angle) ? g.angle : 0);

/** Whether the grid is neither stretched nor turned: today's arithmetic,
 *  exactly as it always was. */
export const isPlain = (g: Grid): boolean => ySize(g) === g.size && turnOf(g) === 0;

/** A point of the scene (relative to its corner) in the grid's own space:
 *  q = S⁻¹·R(−angle)·(p − origin), where the grid is the regular one of
 *  origin 0 and cell `size`. */
export function toGridSpace(g: Grid, p: Pt): Pt {
  const dx = p[0] - g.origin[0];
  const dy = p[1] - g.origin[1];
  const a = turnOf(g);
  let x = dx;
  let y = dy;
  if (a !== 0) {
    const c = Math.cos(a * RAD);
    const s = Math.sin(a * RAD);
    x = dx * c + dy * s;
    y = -dx * s + dy * c;
  }
  const sy = ySize(g);
  if (sy !== g.size) y = (y * g.size) / sy;
  return [x, y];
}

/** A point of the grid's own space back in the scene's. */
export function fromGridSpace(g: Grid, q: Pt): Pt {
  const sy = ySize(g);
  const ux = q[0];
  const uy = sy === g.size ? q[1] : (q[1] * sy) / g.size;
  const a = turnOf(g);
  if (a === 0) return [g.origin[0] + ux, g.origin[1] + uy];
  const c = Math.cos(a * RAD);
  const s = Math.sin(a * RAD);
  return [g.origin[0] + (ux * c - uy * s), g.origin[1] + (ux * s + uy * c)];
}

/** A square grid not turned (stretched or not): its cells are boxes. */
const upright = (g: Grid): boolean => g.type === "square" && turnOf(g) === 0;

/** The cell of the regular grid (origin 0, cell `s`) holding `q`. */
function regularCellAt(type: GridType, s: number, q: Pt): Pt {
  const [x, y] = q;
  if (type === "square") return [Math.floor(x / s), Math.floor(y / s)];
  const h = (s * SQRT3) / 2;
  const [cq, cr] = type === "hex-pointy" ? [x / s - y / h / 2, y / h] : [x / h, y / s - x / h / 2];
  return hexRound(cq, cr);
}

/** A cell's centre on the regular grid (origin 0, cell `s`). */
function regularCentre(type: GridType, s: number, c: Pt): Pt {
  if (type === "square") return [(c[0] + 0.5) * s, (c[1] + 0.5) * s];
  const h = (s * SQRT3) / 2;
  if (type === "hex-pointy") return [s * (c[0] + c[1] / 2), c[1] * h];
  return [c[0] * h, s * (c[1] + c[0] / 2)];
}

/** A cell's corners on the regular grid about its centre `cx, cy`,
 *  clockwise from the top. */
function regularCorners(type: GridType, s: number, cx: number, cy: number): Pt[] {
  if (type === "square") {
    const h = s / 2;
    return [[cx - h, cy - h], [cx + h, cy - h], [cx + h, cy + h], [cx - h, cy + h]];
  }
  const R = s / SQRT3;
  const start = type === "hex-pointy" ? -90 : -120;
  return Array.from({ length: 6 }, (_, k) => {
    const a = ((start + 60 * k) * Math.PI) / 180;
    return [cx + R * Math.cos(a), cy + R * Math.sin(a)] as Pt;
  });
}

/** The cell (column and row; on a hex grid its axial `q` and `r`) that
 *  holds the point `p`, given relative to the scene's corner. */
export function cellAt(g: Grid, p: Pt): Pt {
  if (isPlain(g)) return regularCellAt(g.type, g.size, [p[0] - g.origin[0], p[1] - g.origin[1]]);
  if (upright(g)) return [Math.floor((p[0] - g.origin[0]) / g.size), Math.floor((p[1] - g.origin[1]) / ySize(g))];
  return regularCellAt(g.type, g.size, toGridSpace(g, p));
}

/** The axial cell nearest fractional axial coordinates. */
function hexRound(q: number, r: number): Pt {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return [rq + 0, rr + 0];
}

/** The centre of a cell, relative to the scene's corner. */
export function centreOf(g: Grid, c: Pt): Pt {
  const [ox, oy] = g.origin;
  if (upright(g)) return [ox + (c[0] + 0.5) * g.size, oy + (c[1] + 0.5) * ySize(g)];
  const q = regularCentre(g.type, g.size, c);
  if (isPlain(g)) return [ox + q[0], oy + q[1]];
  return fromGridSpace(g, q);
}

/** The corners of a cell, clockwise from the top (relative to the scene). */
export function cornersOf(g: Grid, c: Pt): Pt[] {
  if (upright(g)) {
    const [cx, cy] = centreOf(g, c);
    const h = g.size / 2;
    const v = ySize(g) / 2;
    return [[cx - h, cy - v], [cx + h, cy - v], [cx + h, cy + v], [cx - h, cy + v]];
  }
  if (isPlain(g)) {
    const [cx, cy] = centreOf(g, c);
    return regularCorners(g.type, g.size, cx, cy);
  }
  const [qx, qy] = regularCentre(g.type, g.size, c);
  return regularCorners(g.type, g.size, qx, qy).map((q) => fromGridSpace(g, q));
}

/** The centre of the cell nearest `p`. */
export function snapPoint(g: Grid, p: Pt): Pt {
  return centreOf(g, cellAt(g, p));
}

/** The grid a token of `cells` cells snaps to (the maintainer's decision
 *  of 2026-11-26): on a square grid a token under one cell snaps on its
 *  cell's parts its side cuts it in — ½ to one of the 4 quarters of a cell,
 *  ¼ to one of its 16 spots — the same grid cut finer (its origin, turn and
 *  stretch kept); the grid itself otherwise (a hex grid's small token sits
 *  at its hex's centre). The core's `board_teleport::snap_cell`. */
export function snapGrid(g: Grid, cells: number): Grid {
  if (g.type !== "square" || !(cells > 0 && cells < 1)) return g;
  return { ...g, size: g.size * cells, sizeY: ySize(g) * cells };
}

/** Whether a token of `cells` cells covers an even number of cells a side
 *  (2, 4, 6, 8): its centre is a corner its cells share, never a cell's
 *  centre. The core's `board_teleport::even_cells`. */
export const evenCells = (cells: number): boolean => cells >= 2 && cells % 2 === 0;

/** The corner of a turned square grid's cells nearest `p` (relative to the
 *  scene): the centre of the grid shifted by half a cell. */
function cornerNear(g: Grid, p: Pt): Pt {
  const [x, y] = toGridSpace(g, p);
  return fromGridSpace(g, [Math.floor(x / g.size + 0.5) * g.size, Math.floor(y / g.size + 0.5) * g.size]);
}

/** Where a card whose box is `b` (relative to the scene) snaps: on a square
 *  grid not turned its corner to the nearest corner of a cell (a cell's
 *  width across, its height down), so a card of one cell fills one; on a
 *  turned square grid and on a hex grid its centre to the nearest cell's
 *  centre — a token of an even number of cells on a turned square grid to
 *  the nearest corner of its cells, where the upright rule puts it (review
 *  of 2026-12-06). A token of `cells` under one cell snaps on its cell's
 *  parts (`snapGrid`). */
export function snapBox(grid: Grid, b: Box, cells = 1): { x: number; y: number } {
  const g = snapGrid(grid, cells);
  if (upright(g)) {
    const s = g.size;
    const sy = ySize(g);
    return { x: g.origin[0] + Math.round((b.x - g.origin[0]) / s) * s, y: g.origin[1] + Math.round((b.y - g.origin[1]) / sy) * sy };
  }
  const centre: Pt = [b.x + b.width / 2, b.y + b.height / 2];
  const [cx, cy] = g.type === "square" && evenCells(cells) ? cornerNear(g, centre) : snapPoint(g, centre);
  return { x: cx - b.width / 2, y: cy - b.height / 2 };
}

/** The offset column and row of a cell (on a hex grid: rows of a pointy
 *  grid shifted every other row, columns of a flat one every other column). */
export function offsetOf(g: Grid, c: Pt): Pt {
  if (g.type === "square") return c;
  if (g.type === "hex-pointy") return [c[0] + (c[1] - (c[1] & 1)) / 2, c[1]];
  return [c[0], c[1] + (c[0] - (c[0] & 1)) / 2];
}

/** A column's letters: A … Z, AA, AB … */
function letters(n: number): string {
  let s = "";
  let k = n;
  do {
    s = String.fromCharCode(65 + (k % 26)) + s;
    k = Math.floor(k / 26) - 1;
  } while (k >= 0);
  return s;
}

/** The first column and row the scene numbers: those of the first cell
 *  whose centre lies inside it. Near the scene's corner on a grid that is
 *  not turned; on a turned one the least column and row of any cell whose
 *  centre lies in `area` (the scene's width and height), when it is given
 *  and not too many cells (*chosen in the code*: a turned grid's first
 *  column can lie anywhere along the scene's edges). */
export function firstCell(g: Grid, area?: readonly [number, number]): Pt {
  const turned = turnOf(g) !== 0;
  const key = turned && area ? JSON.stringify([g.type, g.size, ySize(g), turnOf(g), g.origin, area]) : null;
  if (key !== null && firstMemo?.key === key) return firstMemo.first;
  const scan = key !== null && area ? cellsIn(g, [0, 0, area[0], area[1]]) : null;
  let col = Infinity;
  let row = Infinity;
  for (const c of scan ?? cellsIn(g, [0, 0, 3 * g.size, 3 * ySize(g)]) ?? []) {
    const [cx, cy] = centreOf(g, c);
    if (cx <= 1e-6 || cy <= 1e-6) continue;
    if (scan && area && (cx >= area[0] || cy >= area[1])) continue;
    const [i, j] = offsetOf(g, c);
    col = Math.min(col, i);
    row = Math.min(row, j);
  }
  const first: Pt = [Number.isFinite(col) ? col : 0, Number.isFinite(row) ? row : 0];
  if (key !== null) firstMemo = { key, first };
  return first;
}

/** The last turned grid's first cell: the numbers are drawn every frame,
 *  the scene's cells scanned once. */
let firstMemo: { key: string; first: Pt } | null = null;

/** A cell's number as the scene shows it — "A1" on a square grid, "0101"
 *  on a hex grid (ADR 0121 item 2) — counted from `first`; null for a cell
 *  before it. */
export function cellLabel(g: Grid, c: Pt, first: Pt = firstCell(g)): string | null {
  const [col, row] = offsetOf(g, c);
  const i = col - first[0];
  const j = row - first[1];
  if (i < 0 || j < 0) return null;
  if (g.type === "square") return `${letters(i)}${j + 1}`;
  return `${String(i + 1).padStart(2, "0")}${String(j + 1).padStart(2, "0")}`;
}

/** The rectangle `view` (relative to the scene) in the grid's space: the
 *  box round its four corners there. */
function gridBounds(g: Grid, view: readonly [number, number, number, number]): [number, number, number, number] {
  const ps = [toGridSpace(g, [view[0], view[1]]), toGridSpace(g, [view[2], view[1]]), toGridSpace(g, [view[2], view[3]]), toGridSpace(g, [view[0], view[3]])];
  const xs = ps.map((p) => p[0]);
  const ys = ps.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** The cells of the regular grid (origin 0, cell `s`) whose shape may meet
 *  `v` (in the grid's space), in rows; null past `most`. */
function regularCellsIn(type: GridType, s: number, v: readonly [number, number, number, number], most: number): Pt[] | null {
  const out: Pt[] = [];
  if (type === "square") {
    const [c0, r0] = [Math.floor(v[0] / s), Math.floor(v[1] / s)];
    const [c1, r1] = [Math.floor(v[2] / s), Math.floor(v[3] / s)];
    if ((c1 - c0 + 1) * (r1 - r0 + 1) > most) return null;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push([c, r]);
    return out;
  }
  const h = (s * SQRT3) / 2;
  // In offset columns and rows, one cell of margin all round.
  if (type === "hex-pointy") {
    const r0 = Math.floor(v[1] / h) - 1;
    const r1 = Math.ceil(v[3] / h) + 1;
    const c0 = Math.floor(v[0] / s) - 1;
    const c1 = Math.ceil(v[2] / s) + 1;
    if ((c1 - c0 + 1) * (r1 - r0 + 1) > most) return null;
    for (let r = r0; r <= r1; r++) for (let col = c0; col <= c1; col++) out.push([col - (r - (r & 1)) / 2, r]);
    return out;
  }
  const q0 = Math.floor(v[0] / h) - 1;
  const q1 = Math.ceil(v[2] / h) + 1;
  const w0 = Math.floor(v[1] / s) - 1;
  const w1 = Math.ceil(v[3] / s) + 1;
  if ((q1 - q0 + 1) * (w1 - w0 + 1) > most) return null;
  for (let row = w0; row <= w1; row++) for (let q = q0; q <= q1; q++) out.push([q, row - (q - (q & 1)) / 2]);
  return out;
}

/** The cells of `g` whose shape may meet `view` (a rectangle relative to
 *  the scene, `[x0, y0, x1, y1]`), in rows; at most `most` of them (null
 *  past that: too many to draw at this zoom). A turned grid's are those
 *  of the box round the view's corners in the grid's space. */
export function cellsIn(g: Grid, view: readonly [number, number, number, number], most = 20000): Pt[] | null {
  if (upright(g)) {
    const [c0, r0] = cellAt(g, [view[0], view[1]]);
    const [c1, r1] = cellAt(g, [view[2], view[3]]);
    if ((c1 - c0 + 1) * (r1 - r0 + 1) > most) return null;
    const out: Pt[] = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push([c, r]);
    return out;
  }
  if (isPlain(g)) {
    const [ox, oy] = g.origin;
    return regularCellsIn(g.type, g.size, [view[0] - ox, view[1] - oy, view[2] - ox, view[3] - oy], most);
  }
  return regularCellsIn(g.type, g.size, gridBounds(g, view), most);
}

/** A line segment, relative to the scene. */
export type Segment = [Pt, Pt];

/** The segment a–b cut to the rectangle `r` (Liang–Barsky), or null. */
function clip(a: Pt, b: Pt, r: readonly [number, number, number, number]): Segment | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let t0 = 0;
  let t1 = 1;
  const sides: [number, number][] = [[-dx, a[0] - r[0]], [dx, r[2] - a[0]], [-dy, a[1] - r[1]], [dy, r[3] - a[1]]];
  for (const [p, q] of sides) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  if (t1 - t0 < 1e-12) return null;
  return [[a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy]];
}

/** The lines of a square grid over the rectangle `rel` (relative to the
 *  scene, `[x0, y0, x1, y1]`), each cut to it: its columns' lines, then its
 *  rows'. Null past `most` lines (too many to draw at this zoom). Any
 *  square grid, stretched or turned; empty for a hex one (drawn cell by
 *  cell, `cornersOf`). */
export function gridLines(g: Grid, rel: readonly [number, number, number, number], most = 20000): Segment[] | null {
  if (g.type !== "square") return [];
  const s = g.size;
  const [gx0, gy0, gx1, gy1] = gridBounds(g, rel);
  const c0 = Math.ceil(gx0 / s);
  const c1 = Math.floor(gx1 / s);
  const r0 = Math.ceil(gy0 / s);
  const r1 = Math.floor(gy1 / s);
  if (c1 - c0 + 1 + (r1 - r0 + 1) > most) return null;
  const out: Segment[] = [];
  for (let c = c0; c <= c1; c++) {
    const seg = clip(fromGridSpace(g, [c * s, gy0]), fromGridSpace(g, [c * s, gy1]), rel);
    if (seg) out.push(seg);
  }
  for (let r = r0; r <= r1; r++) {
    const seg = clip(fromGridSpace(g, [gx0, r * s]), fromGridSpace(g, [gx1, r * s]), rel);
    if (seg) out.push(seg);
  }
  return out;
}

/** Where a number is written in a cell: near its top-left corner on a
 *  square grid, near its top on a hex one (in the grid's space, so it
 *  turns and stretches with the cell). */
export function labelAt(g: Grid, c: Pt): Pt {
  const k = g.type === "square" ? [-0.44, -0.46] : [0, -0.42];
  if (upright(g)) {
    const [cx, cy] = centreOf(g, c);
    return [cx + k[0]! * g.size, cy + k[1]! * ySize(g)];
  }
  const [qx, qy] = regularCentre(g.type, g.size, c);
  return fromGridSpace(g, [qx + k[0]! * g.size, qy + k[1]! * g.size]);
}

/** The geometric mean of a cell's two sides: board units a cell stands
 *  for where one length is wanted (a range's circle, a vision's scale) —
 *  `size` itself on a grid that is not stretched. */
export function meanCell(g: Pick<Grid, "size"> & { sizeY?: number }): number {
  const sy = ySize(g);
  return sy === g.size ? g.size : Math.sqrt(g.size * sy);
}

/** The grid that lies on a picture whose box went from `from` to `to`
 *  (both relative to the scene): its origin carried with the picture, its
 *  cells scaled as the picture across (`kx`) and down (`ky`). Exact when
 *  the grid is not turned, or the picture kept its proportions. A turned
 *  grid on a picture stretched unevenly becomes a grid of skewed cells,
 *  which no grid is: *chosen in the code*, the closest grid — its x axis
 *  the picture's (the angle and length of the scaled x axis), its y side
 *  such that a cell keeps the scaled cell's area, so the count of cells
 *  across the picture stays. */
export function scaleGrid(g: Grid, from: Box, to: Box): Grid {
  const kx = from.width > 0 ? to.width / from.width : 1;
  const ky = from.height > 0 ? to.height / from.height : kx;
  const origin: Pt = [round(to.x + (g.origin[0] - from.x) * kx), round(to.y + (g.origin[1] - from.y) * ky)];
  const sy = ySize(g);
  const a = turnOf(g);
  let size = g.size * kx;
  let sizeY = sy * ky;
  let angle = a;
  if (a !== 0 && Math.abs(kx - ky) > 1e-9) {
    const c = Math.cos(a * RAD);
    const s = Math.sin(a * RAD);
    // The scaled x axis, and the scaled cell's area.
    const ux = g.size * kx * c;
    const uy = g.size * ky * s;
    size = Math.hypot(ux, uy);
    sizeY = (g.size * sy * kx * ky) / size;
    angle = Math.atan2(uy, ux) / RAD;
  }
  const bound = (n: number): number => Math.min(MAX_CELL, Math.max(MIN_CELL, round(n)));
  const x = bound(size);
  const y = bound(sizeY);
  return { ...g, size: x, sizeY: Math.abs(y - x) <= 0.001 ? x : y, angle: Math.min(MAX_ANGLE, Math.max(-MAX_ANGLE, round(angle))) + 0, origin };
}

/** A number as a field or a line writes it, its decimals after the
 *  language's own mark ("3,5" in Portuguese), and never grouped: what a
 *  field shows is read back from it. */
export const numberText = (n: number, lang: string): string => String(n).replace(".", lang.toLowerCase().startsWith("pt") ? "," : ".");

/** The distance a cell stands for, as the scene says it: "5 ft", "1,5 m". */
export function perCell(g: Grid, lang: string): string {
  const n = new Intl.NumberFormat(lang.toLowerCase().startsWith("pt") ? "pt-BR" : "en", { maximumFractionDigits: 2 }).format(g.distance);
  return g.unit ? `${n} ${g.unit}` : n;
}

/* ---------------------------------------------------------- alignment -- */

/** The grid lying on two clicks (relative to the scene): on a square grid
 *  two opposite corners of one cell; on a hex grid the centres of two
 *  neighbouring cells. Null when the two do not make a cell (too small,
 *  or, on a square grid, far from square). */
export function alignByClicks(type: GridType, a: Pt, b: Pt): { size: number; origin: Pt } | null {
  const dx = Math.abs(b[0] - a[0]);
  const dy = Math.abs(b[1] - a[1]);
  if (type === "square") {
    if (dx < MIN_CELL || dy < MIN_CELL || dx / dy > 1.25 || dy / dx > 1.25) return null;
    const size = (dx + dy) / 2;
    const corner: Pt = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
    return { size: round(size), origin: [round(mod(corner[0], size)), round(mod(corner[1], size))] };
  }
  const size = Math.hypot(dx, dy);
  if (size < MIN_CELL || size > MAX_CELL) return null;
  return { size: round(size), origin: [round(a[0]), round(a[1])] };
}

/** The square grid a generator's transform from its cells to the board
 *  gives (Watabou, ADR 0120 `align.ts`), for a scene whose corner is at
 *  `corner`: null when the map is turned or not square. */
export function alignFromCells(cells: Affine, corner: Pt): { size: number; origin: Pt } | null {
  const [a, b, c, d, e, f] = cells;
  if (!(a > 0) || Math.abs(b) > 1e-6 * a || Math.abs(c) > 1e-6 * a || Math.abs(a - d) > 1e-6 * a) return null;
  return { size: round(a), origin: [round(mod(e - corner[0], a)), round(mod(f - corner[1], a))] };
}

/* -------------------------------------------------------------- drift -- */

/** What the scene was aligned on, as it is now: the group's size, its map
 *  card's box inside it, the picture's hash. */
export function anchorNow(group: Box, map: { id: string; box: Box } | null, hash: string | null): Anchor {
  const out: Anchor = { size: [round(group.width), round(group.height)] };
  if (map) {
    out.box = [round(map.box.x - group.x), round(map.box.y - group.y), round(map.box.width), round(map.box.height)];
  }
  if (hash) out.hash = hash;
  return out;
}

/** The scene aligned on `map` (or on nothing) as things lie now: it names
 *  the map, and records the group's size, the map's box in it and the
 *  picture's hash (the second reading's N-B5). */
export function aligned(scene: Scene, group: Box, map: { id: string; box: Box } | null, hash: string | null): Scene {
  return { ...scene, map: map ? map.id : null, anchor: anchorNow(group, map, hash) };
}

/** Whether the scene still lies as it was aligned: `ok`; `resized` (the
 *  group); `moved` (its map card, inside it); `gone` (the map card is not
 *  there); `picture` (the picture's bytes are not those it was aligned on).
 *  `hash` is the picture's now, or undefined (null) while it is not known (could not be read). A
 *  scene with no grid or no anchor has nothing to drift from. */
export type Drift = "ok" | "resized" | "moved" | "gone" | "picture";
export function driftOf(scene: Scene, group: Box, map: Box | null, hash?: string | null): Drift {
  // A player is served no anchor: that the grid no longer lies on its map
  // is told her as a key of its own (`verso_core::scene_anchor::ADRIFT`).
  const a = scene.anchor;
  if (scene.grid && !a && scene.rest["adrift"] === true) return "moved";
  if (!scene.grid || !a) return "ok";
  const near = (x: number, y: number): boolean => Math.abs(x - y) <= 0.5;
  if (!near(a.size[0], group.width) || !near(a.size[1], group.height)) return "resized";
  if (scene.map) {
    if (!map || !a.box) return "gone";
    const [x, y, w, h] = a.box;
    if (!near(x, map.x - group.x) || !near(y, map.y - group.y) || !near(w, map.width) || !near(h, map.height)) return "moved";
    // A hash that could not be computed (null) says nothing: the grid is
    // never hidden for it.
    if (a.hash && typeof hash === "string" && hash !== a.hash) return "picture";
  }
  return "ok";
}

/** The grid laid again on its map as the map lies now: moved and scaled as
 *  the map card moved and scaled inside the group since it was aligned,
 *  across and down each by its own (`scaleGrid`; "Follow the map"). The grid as it is when there is no map to follow. */
export function followMap(scene: Scene, group: Box, map: { id: string; box: Box } | null, hash: string | null): Scene {
  const g = scene.grid;
  const a = scene.anchor;
  if (!g || !a || !a.box || !map) return aligned(scene, group, map, hash);
  const [bx, by, bw, bh] = a.box;
  const from: Box = { x: bx, y: by, width: bw, height: bh };
  const to: Box = { x: map.box.x - group.x, y: map.box.y - group.y, width: map.box.width, height: map.box.height };
  // Across and down apart: a picture stretched unevenly stretches its grid.
  return aligned({ ...scene, grid: scaleGrid(g, from, to) }, group, map, hash);
}

/** How much of a picture is hashed in plain code before the window is let
 *  go for a moment (about 15 ms of a laptop's time). */
const HASH_PART = 128 * 1024;

/** A moment the window has nothing else to do (a task's turn where the
 *  browser cannot say). */
const idle = (): Promise<void> =>
  new Promise((r) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => r(), { timeout: 250 }) : setTimeout(r, 0)));

/** A picture's bytes' hash, as the anchor keeps it: SHA-256, hex. */
export async function pictureHash(bytes: ArrayBuffer): Promise<string> {
  // `crypto.subtle` exists only in a secure context: a window served over
  // plain HTTP (a server's usual first setup) hashes in plain code, the
  // same digest (ADR 0073 item 6).
  // Measured 2026-11-18: a map of 4.8 MB took 0.7 s of plain code, which
  // held the window still while the board's maps were being drawn. It is
  // read a part at a time, the window free between parts.
  if (!globalThis.crypto?.subtle) {
    const h = new Sha256();
    const all = new Uint8Array(bytes);
    for (let at = 0; at < all.length; at += HASH_PART) {
      if (at > 0) await idle();
      h.update(all.subarray(at, at + HASH_PART));
    }
    return h.hex();
  }
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}
