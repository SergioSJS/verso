// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The ruler (ADR 0121 item 3, step T3): a line of points measured on a
// scene's grid, in the grid's own units, around corners. Cell to cell: a
// point is the centre of the cell it lies in (the ruler snaps to cells,
// item 2), and each leg counts the cells between two cells' centres:
//
//   square  `5-10-5`  the longer side plus half the shorter (rounded down):
//                      a diagonal alternates one cell and two
//           `equal`   the longer side: a diagonal is one cell
//           `euclid`  the straight line between the centres, in cells
//   hex     the hex distance (the cube distance of the axial cells): `diagonals`
//           is for square grids only
//
// A ruler is a presence, never written to the file: the scene it measures
// on and its points in board units, told as the laser is. Pure: no DOM.

import { type Grid, type Pt, cellAt, centreOf, perCell } from "./scene";

// A stretched or turned grid (A11 of 2026-11-19) is measured in its own
// space: `cellAt` gives the cells as the grid lies, and an arrow steps a
// column or a row of the grid itself (*chosen in the code*: on a turned
// grid Right is the grid's next column, not the screen's right).

/** The most points one ruler holds: a start, waypoints, an end. The
 *  server's bound is the same (`presence.rs`, `RULER_POINTS_MOST`). */
export const RULER_POINTS_MOST = 32;

/** A ruler as it is told to the others: the scene it is measured on (the
 *  group's id) and its points, in board units. */
export type Ruler = { scene: string; points: Pt[] };

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A ruler as a presence told it, or null when it is not one: a scene id
 *  and one to `RULER_POINTS_MOST` finite points. */
export function rulerOf(v: unknown): Ruler | null {
  if (typeof v !== "object" || v === null) return null;
  const r = v as { scene?: unknown; points?: unknown };
  if (typeof r.scene !== "string" || r.scene === "" || r.scene.length > 128 || !Array.isArray(r.points)) return null;
  if (r.points.length < 1 || r.points.length > RULER_POINTS_MOST) return null;
  const points: Pt[] = [];
  for (const p of r.points) {
    if (!Array.isArray(p) || p.length !== 2 || !finite(p[0]) || !finite(p[1]) || Math.abs(p[0]) > 1e9 || Math.abs(p[1]) > 1e9) return null;
    points.push([p[0], p[1]]);
  }
  return { scene: r.scene, points };
}

/** The cells between two cells of the grid, as its `diagonals` count them. */
export function cellsBetween(g: Grid, a: Pt, b: Pt): number {
  const dq = b[0] - a[0];
  const dr = b[1] - a[1];
  if (g.type !== "square") return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
  const [long, short] = [Math.max(Math.abs(dq), Math.abs(dr)), Math.min(Math.abs(dq), Math.abs(dr))];
  if (g.diagonals === "equal") return long;
  if (g.diagonals === "euclid") return Math.hypot(dq, dr);
  return long + Math.floor(short / 2);
}

/** A point of the board's scene (relative to the scene's corner) moved to
 *  the centre of its cell. */
export const snapToCell = (g: Grid, p: Pt): Pt => centreOf(g, cellAt(g, p));

/** What a ruler measures: the cells of each leg, their sum and the sum as
 *  a distance in the grid's units (`distance` per cell). Points relative
 *  to the scene's corner. */
export function measure(g: Grid, points: readonly Pt[]): { legs: number[]; cells: number; distance: number } {
  const cells = points.map((p) => cellAt(g, p));
  const legs: number[] = [];
  for (let i = 1; i < cells.length; i++) legs.push(cellsBetween(g, cells[i - 1]!, cells[i]!));
  const total = legs.reduce((s, n) => s + n, 0);
  return { legs, cells: total, distance: total * g.distance };
}

/** The points with a waypoint more: the line's end fixed where it is, a
 *  new end on it to go on from. None on a single point, nor past the most. */
export function withWaypoint(points: readonly Pt[]): Pt[] | null {
  if (points.length < 2 || points.length >= RULER_POINTS_MOST) return null;
  const last = points[points.length - 1]!;
  const before = points[points.length - 2]!;
  if (last[0] === before[0] && last[1] === before[1]) return null;
  return [...points, last];
}

/** The points a released drag leaves: a waypoint made just before the
 *  release (an end on its own corner) dropped; a single point is nothing. */
export function released(points: readonly Pt[]): Pt[] | null {
  const out = [...points];
  while (out.length >= 2) {
    const a = out[out.length - 1]!;
    const b = out[out.length - 2]!;
    if (a[0] !== b[0] || a[1] !== b[1]) break;
    out.pop();
  }
  return out.length >= 2 ? out : null;
}

/** A distance as the scene writes it: "15 ft", "4,5 m". */
export function distanceText(g: Grid, distance: number, lang: string): string {
  const n = new Intl.NumberFormat(lang.toLowerCase().startsWith("pt") ? "pt-BR" : "en", { maximumFractionDigits: 2 }).format(distance);
  return g.unit ? `${n} ${g.unit}` : n;
}

/** The whole ruler's reading: "15 ft (3 cells of 5 ft)" is composed by the
 *  caller from these two. */
export function reading(g: Grid, points: readonly Pt[], lang: string): { total: string; cells: string; per: string } {
  const m = measure(g, points);
  const nf = new Intl.NumberFormat(lang.toLowerCase().startsWith("pt") ? "pt-BR" : "en", { maximumFractionDigits: 2 });
  return { total: distanceText(g, m.distance, lang), cells: nf.format(m.cells), per: perCell(g, lang) };
}

/** Where an arrow key takes the last point of a ruler (a point relative to
 *  the scene's corner): one cell on, five with Shift. A square grid has the
 *  four arrows. A hex grid has six directions: on a pointy grid Left and
 *  Right, and Up and Down to the right, to the left with Alt; on a flat one
 *  Up and Down, and Left and Right downward, upward with Alt. Null for any
 *  other key. */
export function stepKey(g: Grid, key: string, alt: boolean, shift: boolean, from: Pt): Pt | null {
  const n = shift ? 5 : 1;
  const s = g.size;
  const h = (s * Math.sqrt(3)) / 2;
  const sign = (k: string, neg: string, pos: string): number => (k === neg ? -1 : k === pos ? 1 : 0);
  let d: Pt | null = null;
  if (g.type === "square") {
    const dx = sign(key, "ArrowLeft", "ArrowRight");
    const dy = sign(key, "ArrowUp", "ArrowDown");
    if (dx || dy) d = [dx * s, dy * s];
  } else if (g.type === "hex-pointy") {
    if (key === "ArrowLeft" || key === "ArrowRight") d = [sign(key, "ArrowLeft", "ArrowRight") * s, 0];
    else if (key === "ArrowUp" || key === "ArrowDown") d = [alt ? -s / 2 : s / 2, sign(key, "ArrowUp", "ArrowDown") * h];
  } else if (key === "ArrowUp" || key === "ArrowDown") d = [0, sign(key, "ArrowUp", "ArrowDown") * s];
  else if (key === "ArrowLeft" || key === "ArrowRight") d = [sign(key, "ArrowLeft", "ArrowRight") * h, alt ? -s / 2 : s / 2];
  if (!d) return null;
  // Cell by cell, so that five steps are five cells whatever the snap; in
  // the grid's own space (the regular grid of origin 0), so a stretched or
  // turned grid steps its own columns and rows.
  const regular: Grid = { ...g, origin: [0, 0], sizeY: g.size, angle: 0 };
  let at = cellAt(g, from);
  for (let i = 0; i < n; i++) {
    const [cx, cy] = centreOf(regular, at);
    at = cellAt(regular, [cx + d[0], cy + d[1]]);
  }
  return centreOf(g, at);
}
