// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The grid aligner's arithmetic (the maintainer's decisions of 2026-11-19,
// A1–A13; the design memo's §2.4 and §2.9). Every place is relative to the
// scene's corner, in the board's units, as `scene.ts` keeps a grid. The
// aligner works on a preview of the grid that is never written until
// *Pronto*: moving it, a new cell size that pivots on the last point the
// person placed (what is already aligned stays aligned), a turn about that
// point, *Medir N casas* (two intersections far apart: the error divided by
// N), the guess of the image analysis turned from the picture's pixels into
// the board's and back, the handles and the four corners. Pure: no DOM.

import { type Box, type Grid, type GridType, type Pt, MAX_ANGLE, MAX_CELL, MIN_CELL, cellAt, centreOf, fromGridSpace, toGridSpace } from "./scene";
import type { GuessedGrid } from "./gridGuess";
import type { GridIn } from "./gridDetect";

const RAD = Math.PI / 180;
const round = (n: number): number => Math.round(n * 1000) / 1000;
const clampCell = (n: number): number => Math.min(MAX_CELL, Math.max(MIN_CELL, n));
const ySize = (g: Grid): number => (Number.isFinite(g.sizeY) && g.sizeY > 0 ? g.sizeY : g.size);
const turn = (g: Grid): number => (Number.isFinite(g.angle) ? g.angle : 0);

/** A grid's place made tidy (three decimals) and its numbers held in bounds. */
export function tidy(g: Grid): Grid {
  const size = round(clampCell(g.size));
  const sizeY = round(clampCell(ySize(g)));
  const angle = round(Math.min(MAX_ANGLE, Math.max(-MAX_ANGLE, turn(g))));
  return { ...g, size, sizeY, angle, origin: [round(g.origin[0]), round(g.origin[1])] };
}

/** The grid moved by (dx, dy) board units. */
export function moved(g: Grid, dx: number, dy: number): Grid {
  return tidy({ ...g, origin: [g.origin[0] + dx, g.origin[1] + dy] });
}

/** Where the grid lies under `p`, in cells (fractional): what stays under a
 *  pivot while the cell or the turn changes. */
const cellsUnder = (g: Grid, p: Pt): Pt => {
  const q = toGridSpace(g, p);
  return [q[0] / g.size, q[1] / g.size];
};

/** The grid with `next`'s cell sizes and turn, laid so that the point of
 *  the grid under `pivot` stays under it. */
function about(g: Grid, pivot: Pt, next: { size: number; sizeY: number; angle: number }): Grid {
  const u = cellsUnder(g, pivot);
  const a = next.angle * RAD;
  const vx = u[0] * next.size;
  const vy = u[1] * next.sizeY;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const ox = pivot[0] - (vx * c - vy * s);
  const oy = pivot[1] - (vx * s + vy * c);
  return tidy({ ...g, size: next.size, sizeY: next.sizeY, angle: next.angle, origin: [ox, oy] });
}

/** The cell made `size` (and `sizeY`; linked, the grid's y keeps its ratio
 *  to x) about `pivot`. */
export function resized(g: Grid, pivot: Pt, size: number, sizeY?: number): Grid {
  const s = clampCell(size);
  const ratio = ySize(g) / g.size;
  const sy = clampCell(sizeY ?? s * ratio);
  return about(g, pivot, { size: s, sizeY: sy, angle: turn(g) });
}

/** The cell grown by `by` board units (both axes, their ratio kept). */
export const grown = (g: Grid, pivot: Pt, by: number): Grid => resized(g, pivot, g.size + by);

/** The grid turned to `angle` degrees about `pivot`. */
export function turned(g: Grid, pivot: Pt, angle: number): Grid {
  return about(g, pivot, { size: g.size, sizeY: ySize(g), angle: Math.min(MAX_ANGLE, Math.max(-MAX_ANGLE, angle)) });
}

/** Whether a key pressed in a control of the aligner's strip is the
 *  control's (`tag`, `type`: the element's; `key`: the key): a field of
 *  text or number takes every key; a slider, a checkbox and a list take
 *  every key but Esc (the aligner closes) and, on a slider or a checkbox,
 *  Enter (Pronto). Not the grid's: 60 presses of ← on the focused
 *  Opacidade slider moved the grid and left the slider where it was (the
 *  real-server round of 2026-11-20, F5). */
export function controlKeeps(tag: string, type: string, key: string): boolean {
  const t = tag.toUpperCase();
  if (t === "TEXTAREA") return key !== "Escape";
  if (t === "SELECT") return key !== "Escape";
  if (t !== "INPUT") return false;
  if (type !== "range" && type !== "checkbox" && type !== "radio" && type !== "color") return true;
  return key !== "Escape" && key !== "Enter";
}

/** The arrows' and +/−'s steps, in the picture's pixels (`k` board units
 *  each): arrows move 1 px, Shift 10, Alt 0.1; + and − change the cell by
 *  0.1 px, Shift 1 (the size step finer than the move: an error in it
 *  multiplies by the cell count). */
export function keyStep(key: string, shift: boolean, alt: boolean): { move?: Pt; grow?: number; turn?: number } | null {
  const m = alt ? 0.1 : shift ? 10 : 1;
  switch (key) {
    case "ArrowLeft":
      return { move: [-m, 0] };
    case "ArrowRight":
      return { move: [m, 0] };
    case "ArrowUp":
      return { move: [0, -m] };
    case "ArrowDown":
      return { move: [0, m] };
    case "+":
    case "=":
      return { grow: shift ? 1 : 0.1 };
    case "-":
    case "_":
      return { grow: shift ? -1 : -0.1 };
    case "[":
    case "{":
      return { turn: shift || key === "{" ? -1 : -0.1 };
    case "]":
    case "}":
      return { turn: shift || key === "}" ? 1 : 0.1 };
    default:
      return null;
  }
}

/* ------------------------------------------------------------- Medir -- */

/** How many columns and rows lie between two points on the grid now: the
 *  guess *Medir N casas* shows as its editable chips. */
export function cellsBetween(g: Grid, a: Pt, b: Pt): { n: number; m: number } {
  const qa = toGridSpace(g, a);
  const qb = toGridSpace(g, b);
  if (g.type !== "square") return { n: Math.max(1, Math.round(Math.hypot(qb[0] - qa[0], qb[1] - qa[1]) / g.size)), m: 0 };
  return { n: Math.round(Math.abs(qb[0] - qa[0]) / g.size), m: Math.round(Math.abs(qb[1] - qa[1]) / g.size) };
}

/** The grid measured over many cells (decision A13: it replaces the two
 *  clicks over one cell). Square: `a` and `b` are two intersections of the
 *  map's grid, `n` columns and `m` rows apart (either may be 0); the cell
 *  is their distance along the grid's axes divided by them, so a click's
 *  error is divided by N. `linked`: one size for both axes, the least
 *  squares one. Hex: `a` and `b` two centres `n` cells apart along a row of
 *  the grid. The grid is laid with an intersection (hex: a centre) on `a`;
 *  the turn kept. Null when the two points cannot make a grid. */
export function measured(g: Grid, a: Pt, b: Pt, n: number, m: number, linked: boolean): Grid | null {
  const t = turn(g) * RAD;
  const dx0 = b[0] - a[0];
  const dy0 = b[1] - a[1];
  // The distance along the grid's own axes (its turn undone).
  const dx = Math.abs(dx0 * Math.cos(t) + dy0 * Math.sin(t));
  const dy = Math.abs(-dx0 * Math.sin(t) + dy0 * Math.cos(t));
  let size = g.size;
  let sizeY = ySize(g);
  if (g.type !== "square") {
    if (!(n >= 1)) return null;
    const s = Math.hypot(dx0, dy0) / n;
    if (s < MIN_CELL || s > MAX_CELL) return null;
    const ratio = sizeY / size;
    size = s;
    sizeY = s * ratio;
  } else if (linked) {
    const nn = Math.max(0, n);
    const mm = Math.max(0, m);
    if (nn + mm === 0) return null;
    const s = (dx * nn + dy * mm) / (nn * nn + mm * mm);
    if (s < MIN_CELL || s > MAX_CELL) return null;
    const ratio = sizeY / size;
    size = s;
    sizeY = s * ratio;
  } else {
    if (n >= 1) size = dx / n;
    if (m >= 1) sizeY = dy / m;
    if (n < 1 && m < 1) return null;
    if (size < MIN_CELL || size > MAX_CELL || sizeY < MIN_CELL || sizeY > MAX_CELL) return null;
  }
  return tidy({ ...g, size, sizeY, origin: a });
}

/* ------------------------------------------- the picture and the board -- */

/** The map card inside the scene and its picture's size: what turns the
 *  picture's pixels into the board's units (§2.9). */
export type MapFrame = { box: Box; width: number; height: number };

const kOf = (f: MapFrame): [number, number] => [f.width > 0 ? f.box.width / f.width : 1, f.height > 0 ? f.box.height / f.height : 1];

/** The board units of one of the picture's pixels, across and down. */
export const pixelOf = (f: MapFrame | null): [number, number] => (f ? kOf(f) : [1, 1]);

/** A guessed grid (the picture's pixels) laid on the map card: the cell
 *  scaled by the card's scale, the origin put on the card. */
export function fromPicture(guess: GuessedGrid, f: MapFrame, base: Grid): Grid {
  const [kx, ky] = kOf(f);
  // A turned picture grid under an uneven card scale: its x axis scaled
  // (the card's scale is even for every map a scene makes).
  const size = guess.cellX * kx;
  const sizeY = guess.cellY * ky;
  return tidy({
    ...base,
    type: guess.type,
    size,
    sizeY,
    angle: guess.angle,
    origin: [f.box.x + guess.origin[0] * kx, f.box.y + guess.origin[1] * ky],
    shown: true,
    snap: true,
  });
}

/** The grid as the picture's pixels see it, for the live count of the
 *  map's lines it lies on (gridDetect's `support`). */
export function toPicture(g: Grid, f: MapFrame): GridIn {
  const [kx, ky] = kOf(f);
  return { type: g.type, cellX: g.size / kx, cellY: ySize(g) / ky, angle: turn(g), origin: [(g.origin[0] - f.box.x) / kx, (g.origin[1] - f.box.y) / ky] };
}

/** A cell size in the picture's pixels laid on the map (a size suggestion's
 *  chip, decision A9: never applied by itself), about `pivot`. */
export function withPictureCell(g: Grid, f: MapFrame, cell: number, pivot: Pt): Grid {
  const [kx, ky] = kOf(f);
  return resized(g, pivot, cell * kx, cell * ky);
}

/* ------------------------------------------------------------ handles -- */

/** The grid's intersection (hex: the cell's centre) nearest `p`. */
export function nodeNear(g: Grid, p: Pt): Pt {
  if (g.type !== "square") return centreOf(g, cellAt(g, p));
  const q = toGridSpace(g, p);
  return fromGridSpace(g, [Math.round(q[0] / g.size) * g.size, Math.round(q[1] / g.size) * g.size]);
}

/** How many cells the size handle stands from the move handle. */
export const SIZE_HANDLE_CELLS = 3;

/** The move handle (◯: the pivot, or the intersection nearest the map's
 *  middle) and the size handle (◇: SIZE_HANDLE_CELLS cells down and right
 *  of it along the grid's axes). */
export function handlesOf(g: Grid, pivot: Pt | null, area: Box): { move: Pt; size: Pt } {
  const move = pivot ?? nodeNear(g, [area.x + area.width / 2, area.y + area.height / 2]);
  const q = toGridSpace(g, move);
  const k = SIZE_HANDLE_CELLS * g.size;
  const size = g.type === "square" ? fromGridSpace(g, [q[0] + k, q[1] + k]) : fromGridSpace(g, [q[0] + k, q[1]]);
  return { move, size };
}

/** The grid with its size handle dragged to `p`: the cell such that the
 *  handle's cell stands under the pointer, pivoting on the move handle. */
export function sizeDragged(g: Grid, pivot: Pt, p: Pt, linked: boolean): Grid {
  const t = turn(g) * RAD;
  const dx0 = p[0] - pivot[0];
  const dy0 = p[1] - pivot[1];
  const dx = dx0 * Math.cos(t) + dy0 * Math.sin(t);
  const dy = -dx0 * Math.sin(t) + dy0 * Math.cos(t);
  const n = SIZE_HANDLE_CELLS;
  if (g.type !== "square") return resized(g, pivot, Math.max(MIN_CELL, Math.hypot(dx0, dy0) / n));
  if (linked) return resized(g, pivot, Math.max(MIN_CELL, (dx + dy) / (2 * n)));
  return resized(g, pivot, Math.max(MIN_CELL, dx / n), Math.max(MIN_CELL, dy / n));
}

/** The four corners' checks (*Cantos*, decision A6: behind one button): the
 *  intersection nearest each corner of the map, top-left, top-right,
 *  bottom-left, bottom-right. */
export function cornerNodes(g: Grid, map: Box): Pt[] {
  const inset = Math.min(map.width, map.height) * 0.02;
  return [
    [map.x + inset, map.y + inset],
    [map.x + map.width - inset, map.y + inset],
    [map.x + inset, map.y + map.height - inset],
    [map.x + map.width - inset, map.y + map.height - inset],
  ].map((p) => nodeNear(g, p as Pt));
}

/** The type the strip's first control offers, with "Sem grade". */
export type AlignType = GridType | "none";
