// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Area templates, *Área* / *Area* (ADR 0121 item 3, amended 2026-11-20;
// the maintainer's answers of 2026-11-19). Pure: no DOM.
//
// An area is a drawn element of the board no one sees (a rectangle,
// opacity 0, locked, in its scene's frame) carrying `customData.verso.area`:
//
//   { of: "<scene id>", shape: "circle"|"square"|"cone"|"line",
//     at: [x, y], size: 4, width?: 1, dir?: 45, angle?: 53.13,
//     from?: "corner"|"centre"|"token"|"free", color?: "#e8590c", who?: "Ana" }
//
// `at` is the origin, relative to the scene's corner (as the fog items'
// places are); `size` in cells of the scene's grid (a circle's radius, a
// square's side, a cone's and a line's length), `width` a line's; `dir` in
// degrees in the grid's own axes (0 along its rows), so a turned or
// stretched grid turns and stretches the area with it; `angle` a cone's
// opening. The scene's canvas draws it over everything, the fog too
// (answers 4 and 5): it only marks (answer 3), no cell is counted. `who`
// names the one who placed it, shown on hover over its origin (answer 7);
// the server stamps her account apart (`verso.by`, never served) and judges
// that each changes only her own (answer 1). The core's twin is
// `verso_core::board_area`.

import { type Grid, type Pt, cellAt, centreOf, cornersOf, fromGridSpace, toGridSpace } from "./scene";
import { distanceText } from "./ruler";

export type AreaShape = "circle" | "square" | "cone" | "line";
export type AreaFrom = "corner" | "centre" | "token" | "free";
export type Area = {
  of: string;
  shape: AreaShape;
  at: Pt;
  size: number;
  width?: number;
  dir?: number;
  angle?: number;
  from?: AreaFrom;
  color?: string;
  who?: string;
};
/** An area as the board holds it: its element's id, whether deleted. */
export type AreaItem = { id: string; area: Area; deleted: boolean };

export const SHAPES: readonly AreaShape[] = ["circle", "square", "cone", "line"];
export const FROMS: readonly AreaFrom[] = ["corner", "centre", "token"];
/** The core's bounds (`board_area`): 60 cells, a line 20 wide, 64 letters of a name. */
export const MOST_CELLS = 60;
export const MOST_WIDTH = 20;
const MOST_WHO = 64;
/** The keys an area holds: the core's allowlist (`board_area::KEYS`). */
export const KEYS = ["of", "shape", "at", "size", "width", "dir", "angle", "from", "color", "who"] as const;
/** The colours offered, the first the default: seen over dark and light maps. */
export const COLORS = ["#e8590c", "#e03131", "#1971c2", "#2f9e44", "#9c36b5"] as const;
/** Each shape's first size, in cells: 20 ft round, 15 ft square and cone, 30 ft line (at 5 ft a cell). */
export const FIRST_SIZE: Record<AreaShape, number> = { circle: 4, square: 3, cone: 3, line: 6 };
/** A cone's openings offered: D&D's (its width its length) and a quarter circle (PF2e). */
export const CONE_ANGLES = [53.13, 90] as const;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const RAD = Math.PI / 180;

/** The area an element's `customData` carries, raw. */
function areaKey(e: { customData?: unknown }): unknown {
  const cd = e.customData;
  const verso = isRecord(cd) ? cd["verso"] : undefined;
  return isRecord(verso) && "area" in verso ? verso["area"] : undefined;
}

/** Whether the element is an area: never drawn, picked or counted as the
 *  board's other elements are. */
export const isArea = (e: { customData?: unknown }): boolean => areaKey(e) !== undefined;

/** The area an element is, read in the core's bounds; null for none or one
 *  this window cannot read (then not drawn). */
export function areaOf(e: { customData?: unknown }): Area | null {
  const a = areaKey(e);
  if (!isRecord(a) || Object.keys(a).some((k) => !(KEYS as readonly string[]).includes(k))) return null;
  const of = a["of"];
  const shape = a["shape"];
  const at = a["at"];
  const size = a["size"];
  if (typeof of !== "string" || of === "" || of.length > 128) return null;
  if (!SHAPES.includes(shape as AreaShape)) return null;
  if (!Array.isArray(at) || at.length !== 2 || !finite(at[0]) || !finite(at[1]) || Math.abs(at[0]) > 1e7 || Math.abs(at[1]) > 1e7) return null;
  if (!finite(size) || size <= 0 || size > MOST_CELLS) return null;
  const out: Area = { of, shape: shape as AreaShape, at: [at[0], at[1]], size };
  const width = a["width"];
  if (width !== undefined) {
    if (!finite(width) || width <= 0 || width > MOST_WIDTH) return null;
    out.width = width;
  }
  const dir = a["dir"];
  if (dir !== undefined) {
    if (!finite(dir) || Math.abs(dir) > 360) return null;
    out.dir = dir;
  }
  const angle = a["angle"];
  if (angle !== undefined) {
    if (!finite(angle) || angle < 1 || angle > 180) return null;
    out.angle = angle;
  }
  const from = a["from"];
  if (from !== undefined) {
    if (from !== "free" && !FROMS.includes(from as AreaFrom)) return null;
    out.from = from as AreaFrom;
  }
  const color = a["color"];
  if (color !== undefined) {
    if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return null;
    out.color = color;
  }
  const who = a["who"];
  if (who !== undefined) {
    if (typeof who !== "string" || who === "" || [...who].length > MOST_WHO) return null;
    out.who = who;
  }
  return out;
}

/** The board's areas, read once (deleted ones kept, marked). */
export function areasIn(els: readonly { id: string; isDeleted?: boolean; customData?: unknown }[]): AreaItem[] {
  const out: AreaItem[] = [];
  for (const e of els) {
    if (!isArea(e)) continue;
    const a = areaOf(e);
    if (a) out.push({ id: e.id, area: a, deleted: e.isDeleted === true });
  }
  return out;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

/** An area as written: the keys of the core's allowlist, places to the hundredth. */
export function written(a: Area): Area {
  const out: Area = { of: a.of, shape: a.shape, at: [r2(a.at[0]), r2(a.at[1])], size: r2(a.size) };
  if (a.shape === "line") out.width = r2(a.width ?? 1);
  if (a.shape !== "circle" && a.dir !== undefined) out.dir = r2(((a.dir % 360) + 360) % 360);
  if (a.shape === "cone") out.angle = r2(a.angle ?? CONE_ANGLES[0]);
  if (a.from) out.from = a.from;
  if (a.color) out.color = a.color;
  if (a.who) out.who = [...a.who].slice(0, MOST_WHO).join("");
  return out;
}

/** The element's `customData` with `a` as its area, the rest kept (the
 *  author the server stamped, laid back by it anyway). */
export function withArea(customData: unknown, a: Area): Record<string, unknown> {
  const cd = isRecord(customData) ? customData : {};
  const verso = isRecord(cd["verso"]) ? cd["verso"] : {};
  return { ...cd, verso: { ...verso, area: written(a) } };
}

/** A unit step of the grid's own space (the regular grid of cell `size`). */
const unit = (g: Grid): number => g.size;

/** The outline of an area, relative to its scene's corner: built in the
 *  grid's own space, so a stretched or turned grid stretches and turns it
 *  (a circle on a stretched grid is an ellipse of so many cells). */
export function outline(a: Area, g: Grid): Pt[] {
  const o = toGridSpace(g, a.at);
  const L = a.size * unit(g);
  const th = (a.dir ?? 0) * RAD;
  const back = (q: Pt): Pt => fromGridSpace(g, q);
  const pts: Pt[] = [];
  if (a.shape === "circle") {
    for (let k = 0; k < 64; k++) {
      const t = (k / 64) * Math.PI * 2;
      pts.push(back([o[0] + L * Math.cos(t), o[1] + L * Math.sin(t)]));
    }
    return pts;
  }
  if (a.shape === "square") {
    if (a.from === "corner") {
      // From an intersection: the square lies in the quarter the aim
      // points to (Foundry's rectangle from its corner).
      const sx = Math.cos(th) < -1e-9 ? -1 : 1;
      const sy = Math.sin(th) < -1e-9 ? -1 : 1;
      return [o, [o[0] + sx * L, o[1]], [o[0] + sx * L, o[1] + sy * L], [o[0], o[1] + sy * L]].map((q) => back(q as Pt));
    }
    const h = L / 2;
    return [
      [o[0] - h, o[1] - h],
      [o[0] + h, o[1] - h],
      [o[0] + h, o[1] + h],
      [o[0] - h, o[1] + h],
    ].map((q) => back(q as Pt));
  }
  if (a.shape === "cone") {
    // Its apex at the origin, its end round (the arc at its length).
    const half = ((a.angle ?? CONE_ANGLES[0]) / 2) * RAD;
    pts.push(back(o));
    const n = 24;
    for (let k = 0; k <= n; k++) {
      const t = th - half + (2 * half * k) / n;
      pts.push(back([o[0] + L * Math.cos(t), o[1] + L * Math.sin(t)]));
    }
    return pts;
  }
  const w = ((a.width ?? 1) * unit(g)) / 2;
  const dx = Math.cos(th);
  const dy = Math.sin(th);
  const px = -dy * w;
  const py = dx * w;
  return [
    [o[0] + px, o[1] + py],
    [o[0] + dx * L + px, o[1] + dy * L + py],
    [o[0] + dx * L - px, o[1] + dy * L - py],
    [o[0] - px, o[1] - py],
  ].map((q) => back(q as Pt));
}

/** The box of points. */
export function boundsOf(pts: readonly Pt[]): { x: number; y: number; width: number; height: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : { x: 0, y: 0, width: 0, height: 0 };
}

/** Whether a grid snaps nothing ("Sem grade"): the origin is free there. */
const free = (g: Grid): boolean => !g.snap;

/** Where an origin taken at `p` (relative to the scene) lies, as `from`
 *  says (answer 2): a grid intersection (a hex grid's nearest corner), a
 *  cell's centre, or the point itself (no snap on the scene, or Alt). */
export function snapOrigin(g: Grid, p: Pt, from: AreaFrom): Pt {
  if (from === "free" || from === "token" || free(g)) return p;
  if (from === "centre") return centreOf(g, cellAt(g, p));
  if (g.type === "square") {
    const q = toGridSpace(g, p);
    const s = unit(g);
    return fromGridSpace(g, [Math.round(q[0] / s) * s, Math.round(q[1] / s) * s]);
  }
  const corners = cornersOf(g, cellAt(g, p));
  let best = corners[0] ?? p;
  let d = Infinity;
  for (const c of corners) {
    const e = Math.hypot(c[0] - p[0], c[1] - p[1]);
    if (e < d) {
      d = e;
      best = c;
    }
  }
  return best;
}

/** The step the aim snaps to: the eight directions of a square grid, the
 *  twelve of a hex grid (its sides' and corners'), fifteen degrees with no
 *  snap; Alt frees it to a degree. */
export function aimStep(g: Grid, alt: boolean): number {
  if (alt) return 1;
  if (free(g)) return 15;
  return g.type === "square" ? 45 : 30;
}

/** The direction from the origin to `p` (both relative to the scene), in
 *  the grid's own axes, snapped (`aimStep`); null when `p` is the origin. */
export function aimAt(g: Grid, at: Pt, p: Pt, alt: boolean): number | null {
  const o = toGridSpace(g, at);
  const q = toGridSpace(g, p);
  const dx = q[0] - o[0];
  const dy = q[1] - o[1];
  if (Math.hypot(dx, dy) < 1e-6) return null;
  const step = aimStep(g, alt);
  const d = Math.round(Math.atan2(dy, dx) / RAD / step) * step;
  return ((d % 360) + 360) % 360;
}

/** An origin taken from a token (answer 2): its box's centre for a circle
 *  or a square; for a cone or a line the point of its edge the aim leaves
 *  by, so the template starts at the caster, not inside it. Boxes and
 *  points relative to the scene. */
export function tokenOrigin(g: Grid, box: { x: number; y: number; width: number; height: number }, shape: AreaShape, dir: number): Pt {
  const c: Pt = [box.x + box.width / 2, box.y + box.height / 2];
  if (shape === "circle" || shape === "square") return c;
  // The aim in the scene's axes.
  const o = toGridSpace(g, c);
  const far = fromGridSpace(g, [o[0] + Math.cos(dir * RAD), o[1] + Math.sin(dir * RAD)]);
  const dx = far[0] - c[0];
  const dy = far[1] - c[1];
  const n = Math.hypot(dx, dy) || 1;
  const ux = dx / n;
  const uy = dy / n;
  const t = Math.min(Math.abs(ux) > 1e-9 ? box.width / 2 / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-9 ? box.height / 2 / Math.abs(uy) : Infinity);
  return [c[0] + ux * t, c[1] + uy * t];
}

/** Whether `p` lies inside the polygon `pts` (even-odd). */
export function holds(pts: readonly Pt[], p: Pt): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!;
    const [xj, yj] = pts[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The origin moved one cell by an arrow key, in the grid's own axes
 *  (five with Shift); null for any other key. */
export function stepOrigin(g: Grid, at: Pt, key: string, shift: boolean): Pt | null {
  const n = (shift ? 5 : 1) * unit(g);
  const d: Pt | null = key === "ArrowLeft" ? [-n, 0] : key === "ArrowRight" ? [n, 0] : key === "ArrowUp" ? [0, -n] : key === "ArrowDown" ? [0, n] : null;
  if (!d) return null;
  const q = toGridSpace(g, at);
  return fromGridSpace(g, [q[0] + d[0], q[1] + d[1]]);
}

/** An area's size in the scene's units: "20 ft", "6 m". */
export const sizeText = (a: Pick<Area, "size">, g: Grid, lang: string): string => distanceText(g, a.size * g.distance, lang);

/** Which of the eight compass words a direction is (0 = east, clockwise on
 *  the screen as `vision.facing`), for what is said. */
export function compass(dir: number): number {
  return Math.round((((dir % 360) + 360) % 360) / 45) % 8;
}

/** The area this person may change (answer 1): who runs the scene any;
 *  anyone else her own, by her name — the server judges by her account. */
export function mayChange(a: Area, runs: boolean, me: string | null): boolean {
  return runs || (me !== null && me !== "" && a.who === me);
}
