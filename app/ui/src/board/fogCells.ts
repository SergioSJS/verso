// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The fog's *Células* painted by a drag (the review of 2026-12-22: one
// press was one cell, so a corridor of twenty was twenty clicks): the cells
// the pointer passes over, and their outline as one stroke. One outline and
// not a stroke per cell: it is one item on the board, and a reveal opens
// only the squares wholly inside a stroke, so strokes side by side left a
// seam of fog along every line between them.

import { type Grid, type Pt, cellAt, cornersOf } from "./scene";

const idOf = (c: Pt): string => `${c[0]},${c[1]}`;

/** The cells a drag has passed over, in order, each once. */
export class CellTrail {
  readonly cells: Pt[] = [];
  private readonly has = new Set<string>();
  private last: Pt;

  constructor(private readonly grid: Grid, from: Pt) {
    this.last = from;
    this.add(cellAt(grid, from));
  }

  private add(c: Pt): boolean {
    const id = idOf(c);
    if (this.has.has(id)) return false;
    this.has.add(id);
    this.cells.push(c);
    return true;
  }

  /** The pointer at `p` (the scene's coordinates): the cells between the
   *  last place and this one too, as a quick hand skips them. Whether a
   *  cell was added. */
  to(p: Pt): boolean {
    const [ax, ay] = this.last;
    this.last = p;
    const step = Math.max(1, (this.grid.size ?? 50) / 4);
    const n = Math.min(400, Math.max(1, Math.ceil(Math.hypot(p[0] - ax, p[1] - ay) / step)));
    let more = false;
    for (let i = 1; i <= n; i++) more = this.add(cellAt(this.grid, [ax + ((p[0] - ax) * i) / n, ay + ((p[1] - ay) * i) / n])) || more;
    return more;
  }
}

const areaOf = (p: readonly Pt[]): number => p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * a[1], 0) / 2;
const at = (p: Pt): string => `${Math.round(p[0] * 50)},${Math.round(p[1] * 50)}`;

/** The outline of `cells` as polygons (flat `x, y, …`, as a stroke holds
 *  them): the sides two cells share are gone, points along a straight side
 *  too. Cells that ring one left out: each its own polygon, for an outline
 *  would open the one in the middle. */
export function outlineOf(grid: Grid, cells: readonly Pt[]): number[][] {
  const each = cells.map((c) => {
    const p = cornersOf(grid, c) as Pt[];
    return areaOf(p) < 0 ? [...p].reverse() : p;
  });
  const sides = new Map<string, [Pt, Pt]>();
  for (const p of each)
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length]!;
      if (!sides.delete(`${at(b)}>${at(a)}`)) sides.set(`${at(a)}>${at(b)}`, [a, b]);
    });
  const from = new Map<string, [Pt, Pt][]>();
  for (const s of sides.values()) from.set(at(s[0]), [...(from.get(at(s[0])) ?? []), s]);
  const loops: Pt[][] = [];
  for (const start of sides.values()) {
    const loop: Pt[] = [];
    let here = at(start[0]);
    for (let s = from.get(here)?.pop(); s; s = from.get(here)?.pop()) {
      loop.push(s[0]);
      here = at(s[1]);
    }
    if (loop.length >= 3) loops.push(loop);
  }
  if (loops.some((l) => areaOf(l) < 0)) return each.map((p) => p.flat());
  return loops.map((l) => straight(l).flat());
}

/** `p` with no point along a straight side. */
function straight(p: readonly Pt[]): Pt[] {
  return p.filter((b, i) => {
    const a = p[(i + p.length - 1) % p.length]!;
    const c = p[(i + 1) % p.length]!;
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    return Math.abs(cross) > 1e-3 * Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]);
  });
}
