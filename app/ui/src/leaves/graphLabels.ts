// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* Which names a graph shows: as many as fit without one over another, the
 * busiest notes first, as a map names its towns (2026-12-22: at every zoom
 * every name was drawn, and a group of fifty was one knot of words). A name
 * keeps its size on the screen, so zooming in makes room for more. Pure. */

export type Named = {
  /** Where the note is and its radius, in pixels of the screen. */
  x: number;
  y: number;
  r: number;
  /** The name's width. */
  w: number;
};
/** Where a name stands: over its note, or under it. */
export type Side = "over" | "under";

const TALL = 13;
const PAD = 4;
/** From the note's edge to the middle of its name (css/panels.css says the
 *  same for both sides). */
export const LIFT = 10;
const CELL = 48;

type Box = readonly [number, number, number, number];
const meet = (a: Box, b: Box): boolean => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** What stands where, found by the squares of a grid. */
class Taken {
  private readonly cells = new Map<number, [number, Box][]>();
  private *at(b: Box): Iterable<number> {
    for (let c = Math.floor(b[0] / CELL); c <= Math.floor(b[2] / CELL); c++) for (let r = Math.floor(b[1] / CELL); r <= Math.floor(b[3] / CELL); r++) yield c * 1048576 + r;
  }
  put(of: number, b: Box): void {
    for (const k of this.at(b)) (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push([of, b]);
  }
  free(of: number, b: Box): boolean {
    for (const k of this.at(b)) for (const [o, other] of this.cells.get(k) ?? []) if (o !== of && meet(b, other)) return false;
    return true;
  }
}

/** The notes named, of those in `order`, first come first served, and the
 *  side each name stands on. `sure` of them are named whatever they cover:
 *  the note under the pointer, the one the graph is about. */
export function pickNames(nodes: readonly Named[], order: readonly number[], sure = 0): Map<number, Side> {
  const out = new Map<number, Side>();
  const taken = new Taken();
  // A name over another note hides it: every note keeps its middle clear.
  nodes.forEach((n, i) => {
    const r = Math.max(2, n.r * 0.7);
    taken.put(i, [n.x - r, n.y - r, n.x + r, n.y + r]);
  });
  order.forEach((i, k) => {
    const n = nodes[i]!;
    const box = (side: Side): Box => {
      const y = n.y + (side === "over" ? -1 : 1) * (n.r + LIFT);
      return [n.x - n.w / 2 - PAD, y - TALL / 2, n.x + n.w / 2 + PAD, y + TALL / 2];
    };
    const side = (["over", "under"] as const).find((s) => taken.free(-1, box(s))) ?? (k < sure ? "over" : null);
    if (!side) return;
    out.set(i, side);
    taken.put(-2, box(side));
  });
  return out;
}
