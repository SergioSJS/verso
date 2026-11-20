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
//   grid     { type, size, origin: [x, y], unit, distance, diagonals,
//              numbers, snap, shown, color, opacity, width }
//   anchor   { size: [w, h], map: "<node id>", box: [x, y, w, h], hash }
//
// `size` is the distance between the centres of two neighbouring cells (a
// square's side; a hex's width across its flats). `origin` is a corner of
// cell (0, 0) on a square grid and the centre of cell (0, 0) on a hex one.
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
  size: number;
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

const SQRT3 = Math.sqrt(3);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pair = (v: unknown): [number, number] | null => (Array.isArray(v) && v.length === 2 && finite(v[0]) && finite(v[1]) ? [v[0], v[1]] : null);
const round = (n: number): number => Math.round(n * 1000) / 1000;

/** A new grid, in the interface's language's usual units: 1.5 m a cell in
 *  Portuguese, 5 ft in English (ADR 0121 item 2). */
export function defaultGrid(lang: string, type: GridType = "square", size = 50): Grid {
  const pt = lang.toLowerCase().startsWith("pt");
  return { type, size, origin: [0, 0], unit: pt ? "m" : "ft", distance: pt ? 1.5 : 5, diagonals: "5-10-5", numbers: false, snap: true, shown: true, color: "auto", opacity: 0.35, width: 1 };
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
  return {
    type,
    size,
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
    out["grid"] = {
      type: g.type,
      size: round(g.size),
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

/** The cell (column and row; on a hex grid its axial `q` and `r`) that
 *  holds the point `p`, given relative to the scene's corner. */
export function cellAt(g: Grid, p: Pt): Pt {
  const [x, y] = [p[0] - g.origin[0], p[1] - g.origin[1]];
  const s = g.size;
  if (g.type === "square") return [Math.floor(x / s), Math.floor(y / s)];
  const h = (s * SQRT3) / 2;
  const [q, r] = g.type === "hex-pointy" ? [x / s - y / h / 2, y / h] : [x / h, y / s - x / h / 2];
  return hexRound(q, r);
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
  const s = g.size;
  const [ox, oy] = g.origin;
  if (g.type === "square") return [ox + (c[0] + 0.5) * s, oy + (c[1] + 0.5) * s];
  const h = (s * SQRT3) / 2;
  if (g.type === "hex-pointy") return [ox + s * (c[0] + c[1] / 2), oy + c[1] * h];
  return [ox + c[0] * h, oy + s * (c[1] + c[0] / 2)];
}

/** The corners of a cell, clockwise from the top (relative to the scene). */
export function cornersOf(g: Grid, c: Pt): Pt[] {
  const [cx, cy] = centreOf(g, c);
  if (g.type === "square") {
    const h = g.size / 2;
    return [[cx - h, cy - h], [cx + h, cy - h], [cx + h, cy + h], [cx - h, cy + h]];
  }
  const R = g.size / SQRT3;
  const start = g.type === "hex-pointy" ? -90 : -120;
  return Array.from({ length: 6 }, (_, k) => {
    const a = ((start + 60 * k) * Math.PI) / 180;
    return [cx + R * Math.cos(a), cy + R * Math.sin(a)] as Pt;
  });
}

/** The centre of the cell nearest `p`. */
export function snapPoint(g: Grid, p: Pt): Pt {
  return centreOf(g, cellAt(g, p));
}

/** Where a card whose box is `b` (relative to the scene) snaps: on a square
 *  grid its corner to the nearest corner of a cell, so a card of one cell
 *  fills one; on a hex grid its centre to the nearest cell's centre. */
export function snapBox(g: Grid, b: Box): { x: number; y: number } {
  if (g.type === "square") {
    const s = g.size;
    return { x: g.origin[0] + Math.round((b.x - g.origin[0]) / s) * s, y: g.origin[1] + Math.round((b.y - g.origin[1]) / s) * s };
  }
  const [cx, cy] = snapPoint(g, [b.x + b.width / 2, b.y + b.height / 2]);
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
 *  whose centre lies inside it. */
export function firstCell(g: Grid): Pt {
  let col = Infinity;
  let row = Infinity;
  for (const c of cellsIn(g, [0, 0, 3 * g.size, 3 * g.size]) ?? []) {
    const [cx, cy] = centreOf(g, c);
    if (cx <= 1e-6 || cy <= 1e-6) continue;
    const [i, j] = offsetOf(g, c);
    col = Math.min(col, i);
    row = Math.min(row, j);
  }
  return [Number.isFinite(col) ? col : 0, Number.isFinite(row) ? row : 0];
}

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

/** The cells of `g` whose shape may meet `view` (a rectangle relative to
 *  the scene, `[x0, y0, x1, y1]`), in rows; at most `most` of them (null
 *  past that: too many to draw at this zoom). */
export function cellsIn(g: Grid, view: readonly [number, number, number, number], most = 20000): Pt[] | null {
  const s = g.size;
  const out: Pt[] = [];
  if (g.type === "square") {
    const [c0, r0] = cellAt(g, [view[0], view[1]]);
    const [c1, r1] = cellAt(g, [view[2], view[3]]);
    if ((c1 - c0 + 1) * (r1 - r0 + 1) > most) return null;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push([c, r]);
    return out;
  }
  const h = (s * SQRT3) / 2;
  // In offset columns and rows, one cell of margin all round.
  const [ox, oy] = g.origin;
  if (g.type === "hex-pointy") {
    const r0 = Math.floor((view[1] - oy) / h) - 1;
    const r1 = Math.ceil((view[3] - oy) / h) + 1;
    const c0 = Math.floor((view[0] - ox) / s) - 1;
    const c1 = Math.ceil((view[2] - ox) / s) + 1;
    if ((c1 - c0 + 1) * (r1 - r0 + 1) > most) return null;
    for (let r = r0; r <= r1; r++) for (let col = c0; col <= c1; col++) out.push([col - (r - (r & 1)) / 2, r]);
    return out;
  }
  const q0 = Math.floor((view[0] - ox) / h) - 1;
  const q1 = Math.ceil((view[2] - ox) / h) + 1;
  const w0 = Math.floor((view[1] - oy) / s) - 1;
  const w1 = Math.ceil((view[3] - oy) / s) + 1;
  if ((q1 - q0 + 1) * (w1 - w0 + 1) > most) return null;
  for (let row = w0; row <= w1; row++) for (let q = q0; q <= q1; q++) out.push([q, row - (q - (q & 1)) / 2]);
  return out;
}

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
  const a = scene.anchor;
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
 *  the map card moved and scaled inside the group since it was aligned
 *  ("Follow the map"). The grid as it is when there is no map to follow. */
export function followMap(scene: Scene, group: Box, map: { id: string; box: Box } | null, hash: string | null): Scene {
  const g = scene.grid;
  const a = scene.anchor;
  if (!g || !a || !a.box || !map) return aligned(scene, group, map, hash);
  const [bx, by, bw] = a.box;
  const k = bw > 0 ? map.box.width / bw : 1;
  const nx = map.box.x - group.x;
  const ny = map.box.y - group.y;
  const grid: Grid = { ...g, size: round(g.size * k), origin: [round(nx + (g.origin[0] - bx) * k), round(ny + (g.origin[1] - by) * k)] };
  return aligned({ ...scene, grid }, group, map, hash);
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
