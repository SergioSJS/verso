// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The edge of sight drawn straight (the maintainer, 2026-11-18: "essa visão
// de escada não dá pra ser linha reta?"). Pure: numbers in, pixels out; it
// changes only how a viewer's picture (`softMask.ts`) is drawn along the
// edge of the squares in sight, never what is served.
//
// - **A player** (and anyone drawn only what a server sends): her picture
//   may show nothing her squares in sight do not hold — the tiles under
//   the rest are blank. So the edge is drawn along *chords* of her squares'
//   staircase: each run of the staircase replaced by the longest straight
//   line that stays inside her squares (a closed region: a chord may touch
//   a corner, never cross a square not in sight) and within a square and
//   a half of every corner it skips (a corridor seen through a door is
//   never cut off), its corners cut; the clear starts a pixel and a half
//   inside it. Between a chord and the staircase she is drawn what lies beyond
//   (solid next to what is covered, dimmed next to what she explored):
//   less than she sees, never more. Every pixel of a covered square, and
//   the pixel round it, stays solid, as before.
// - **The game master and solo play**: the window holds the walls, and
//   sweeps the token's sight itself (`sightShape.ts`, the core's own
//   sweep): the edge is drawn along that polygon, cut by the range's disc
//   and the cone — the true line of sight — over the squares the host or
//   the server answered; a square in sight no polygon holds keeps the
//   chords.
//
// Only the pixels near the edge (two squares each side) are looked at, so
// the cost is the edge's, not the scene's.

import { type Look, PX, SOLID, padEdge } from "./softMask";

/** A sight in the raster's squares (`x`, `y` from its corner, a square a
 *  unit): the visibility polygon, its origin, and the range and cone that
 *  cut it (`range` null: unlimited; `angle`, `facing` in degrees). */
export type EdgeShape = { poly: Float64Array; o: [number, number]; range: number | null; angle: number; facing: number };

/** A corner a chord may pass by at most this far (in squares). */
const TOL = 1.5;
/** A chord spans at most this many corners of the staircase. */
const LOOK = 96;
/** Straight runs this many squares long or more on both sides make a
 *  corner a wall's: kept, never cut (the real-Mac review of 2026-11-23). */
const RUN = 8;
/** A light's reach in the raster's squares (its centre and dim radius). */
export type Reach = { x: number; y: number; dim: number };
/** How near a light's reach (in squares) a wall's run must end to be kept. */
const REACH_NEAR = 1.5;
/** The squares each side of an edge whose pixels are looked at. */
const BAND = 2;
/** The fade across the edge, and how far inside a chord the clear starts
 *  (pixels of the picture). */
const FEATHER = 1.5;
const INSET = 1.5;
const EPS = 1e-9;

/* ---------------------------------------------------------------- loops -- */

/** The outlines of the squares that are on (1), round each region: corners
 *  only, as flat x, y pairs in squares. Past the raster a square is the
 *  edge's own, one ring out (the outline runs outside the picture there,
 *  so no edge is drawn along the scene's frame). Squares that touch only
 *  at a corner are separate. */
export function loopsOf(cols: number, rows: number, on: Uint8Array): Float64Array[] {
  const at = (q: number, r: number): boolean => {
    if (q < -1 || r < -1 || q > cols || r > rows) return false;
    return on[Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, q))] === 1;
  };
  const stride = cols + 3;
  const vid = (x: number, y: number): number => (y + 1) * stride + (x + 1);
  const nv = stride * (rows + 3);
  const out1 = new Int32Array(nv).fill(-1);
  const out2 = new Int32Array(nv).fill(-1);
  const ex: number[] = [];
  const add = (x0: number, y0: number, x1: number, y1: number): void => {
    const i = ex.length / 4;
    ex.push(x0, y0, x1, y1);
    const v = vid(x0, y0);
    if (out1[v] === -1) out1[v] = i;
    else out2[v] = i;
  };
  for (let r = -1; r <= rows; r++)
    for (let q = -1; q <= cols; q++) {
      if (!at(q, r)) continue;
      // Clockwise on screen (y down): the square on the right.
      if (!at(q, r - 1)) add(q, r, q + 1, r);
      if (!at(q + 1, r)) add(q + 1, r, q + 1, r + 1);
      if (!at(q, r + 1)) add(q + 1, r + 1, q, r + 1);
      if (!at(q - 1, r)) add(q, r + 1, q, r);
    }
  const n = ex.length / 4;
  const used = new Uint8Array(n);
  const loops: Float64Array[] = [];
  for (let s = 0; s < n; s++) {
    if (used[s]) continue;
    const pts: number[] = [];
    let e = s;
    let pdx = 0;
    let pdy = 0;
    while (!used[e]) {
      used[e] = 1;
      const x0 = ex[4 * e]!;
      const y0 = ex[4 * e + 1]!;
      const dx = ex[4 * e + 2]! - x0;
      const dy = ex[4 * e + 3]! - y0;
      if (dx !== pdx || dy !== pdy) pts.push(x0, y0);
      pdx = dx;
      pdy = dy;
      const v = vid(ex[4 * e + 2]!, ex[4 * e + 3]!);
      const a = out1[v]!;
      const b = out2[v]!;
      if (b === -1 || used[b]) e = a;
      else if (used[a]) e = b;
      else {
        // A corner two regions share: turn right, into the square on the
        // right, so that each region keeps its own outline.
        const ta = dx * (ex[4 * a + 3]! - ex[4 * a + 1]!) - dy * (ex[4 * a + 2]! - ex[4 * a]!);
        e = ta > 0 ? a : b;
      }
      if (e < 0) break;
    }
    // The first corner again when the walk began mid-side.
    if (pts.length >= 4) {
      const fx = ex[4 * s + 2]! - ex[4 * s]!;
      const fy = ex[4 * s + 3]! - ex[4 * s + 1]!;
      if (fx === pdx && fy === pdy) pts.splice(0, 2);
    }
    if (pts.length >= 6) loops.push(Float64Array.from(pts));
  }
  return loops;
}

/** Whether the segment a→b lies in the closed region of the squares that
 *  are on (past the raster as `loopsOf` reads it). */
export function insideOn(cols: number, rows: number, on: Uint8Array, ax: number, ay: number, bx: number, by: number): boolean {
  const at = (q: number, r: number): boolean => {
    if (q < -1 || r < -1 || q > cols || r > rows) return false;
    return on[Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, q))] === 1;
  };
  const ts: number[] = [0, 1];
  const dx = bx - ax;
  const dy = by - ay;
  if (Math.abs(dx) > EPS) for (let x = Math.ceil(Math.min(ax, bx)); x <= Math.floor(Math.max(ax, bx)); x++) ts.push((x - ax) / dx);
  if (Math.abs(dy) > EPS) for (let y = Math.ceil(Math.min(ay, by)); y <= Math.floor(Math.max(ay, by)); y++) ts.push((y - ay) / dy);
  ts.sort((p, q) => p - q);
  for (let i = 0; i + 1 < ts.length; i++) {
    const t0 = ts[i]!;
    const t1 = ts[i + 1]!;
    if (t1 - t0 < EPS) continue;
    const t = (t0 + t1) / 2;
    const mx = ax + dx * t;
    const my = ay + dy * t;
    const ix = Math.abs(mx - Math.round(mx)) < EPS;
    const iy = Math.abs(my - Math.round(my)) < EPS;
    if (ix) {
      const x = Math.round(mx);
      const r = Math.floor(my);
      if (!at(x - 1, r) && !at(x, r)) return false;
    } else if (iy) {
      const y = Math.round(my);
      const q = Math.floor(mx);
      if (!at(q, y - 1) && !at(q, y)) return false;
    } else if (!at(Math.floor(mx), Math.floor(my))) return false;
  }
  return true;
}

const lineDist = (ax: number, ay: number, bx: number, by: number, px: number, py: number): number => {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  return len < EPS ? Math.hypot(px - ax, py - ay) : Math.abs((px - ax) * dy - (py - ay) * dx) / len;
};

/** A staircase outline made of chords (see the top): each the longest that
 *  stays in the squares and passes within `TOL` of every corner it skips. */
export function chordsOf(cols: number, rows: number, on: Uint8Array, loop: Float64Array, smooth = true, reach: readonly Reach[] = []): Float64Array {
  const n = loop.length / 2;
  // Begun at an inner corner (a turn away from the squares), where a chord
  // of the staircase starts.
  let s0 = 0;
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n;
    const b = (i + 1) % n;
    const turn = (loop[2 * i]! - loop[2 * a]!) * (loop[2 * b + 1]! - loop[2 * i + 1]!) - (loop[2 * i + 1]! - loop[2 * a + 1]!) * (loop[2 * b]! - loop[2 * i]!);
    if (turn < 0) {
      s0 = i;
      break;
    }
  }
  const X = (i: number): number => loop[2 * ((i + s0) % n)]!;
  const Y = (i: number): number => loop[2 * ((i + s0) % n) + 1]!;
  // A wall's corner (the real-Mac review of 2026-11-23: a room's corners
  // and its doorways drawn as slanted cuts): a corner of the staircase with
  // a straight run of `RUN` squares or more on both sides is a corner of
  // the room, kept where it is: no chord passes it, no cut rounds it. A
  // round edge (a light's reach, a cone) has a long run on one side at most,
  // at its flattest, and still goes to chords and cuts: round.
  const run = (a: number, b: number): number => Math.abs(X(b) - X(a)) + Math.abs(Y(b) - Y(a));
  // And where a wall's straight run meets a light's round reach (the
  // real-Mac review of 2026-11-23: the torch's circle met the room's floor
  // wall and the chord between them drew the dark as a ramp over the lit
  // floor): the run is the wall's, kept straight to its end.
  const onReach = (x: number, y: number): boolean => reach.some((g) => Math.abs(Math.hypot(x - g.x, y - g.y) - g.dim) <= REACH_NEAR);
  const hardAt = (m: number): boolean => {
    const a = run((m + n - 1) % n, m % n);
    const b = run(m % n, (m + 1) % n);
    return (a >= RUN && b >= RUN) || (reach.length > 0 && (a >= RUN || b >= RUN) && onReach(X(m), Y(m)));
  };
  const out: number[] = [];
  const hard: boolean[] = [];
  let i = 0;
  while (i < n) {
    out.push(X(i), Y(i));
    hard.push(hardAt(i));
    let best = i + 1;
    // The longest that holds: a chord that leaves the squares may be
    // followed by a longer one that does not (it passes the next inner
    // corner); one too far from a corner it skips, or passing a wall's
    // corner, ends the search.
    for (let j = i + 2; j <= Math.min(i + LOOK, n); j++) {
      let near = !hardAt(j - 1);
      for (let m = i + 1; m < j && near; m++) near = lineDist(X(i), Y(i), X(j), Y(j), X(m), Y(m)) <= TOL + EPS;
      if (!near) break;
      if (insideOn(cols, rows, on, X(i), Y(i), X(j), Y(j))) best = j;
    }
    i = best;
  }
  return smooth ? smoothed(Float64Array.from(out), hard) : Float64Array.from(out);
}

/** A closed outline's corners cut (Chaikin, twice): a round edge drawn
 *  round, a long straight one left straight. An inner corner (a turn away
 *  from the squares: the end of a wall, where its shadow begins) is kept:
 *  cut, the outline left the squares there and their own steps were drawn
 *  beside the wall's end (the review of 2026-12-22). */
function smoothed(p: Float64Array, hard: readonly boolean[] = []): Float64Array {
  let cur = Array.from(p);
  const m = cur.length / 2;
  let keep = Array.from({ length: m }, (_, i) => {
    if (m === hard.length && hard[i]) return true;
    const a = (i + m - 1) % m;
    const b = (i + 1) % m;
    return (cur[2 * i]! - cur[2 * a]!) * (cur[2 * b + 1]! - cur[2 * i + 1]!) - (cur[2 * i + 1]! - cur[2 * a + 1]!) * (cur[2 * b]! - cur[2 * i]!) < -EPS;
  });
  for (let pass = 0; pass < 2; pass++) {
    const n = cur.length / 2;
    if (n < 3) break;
    const next: number[] = [];
    const nextKeep: boolean[] = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = cur[2 * i]!;
      const ay = cur[2 * i + 1]!;
      const bx = cur[2 * j]!;
      const by = cur[2 * j + 1]!;
      // A wall's corner stays itself; the other corners are cut.
      if (keep[i]) {
        next.push(ax, ay);
        nextKeep.push(true);
      } else {
        next.push(0.75 * ax + 0.25 * bx, 0.75 * ay + 0.25 * by);
        nextKeep.push(false);
      }
      if (!keep[j]) {
        next.push(0.25 * ax + 0.75 * bx, 0.25 * ay + 0.75 * by);
        nextKeep.push(false);
      }
    }
    cur = next;
    keep = nextKeep;
  }
  return Float64Array.from(cur);
}

/** How near a light's reach an on square must lie for the reach to bound
 *  it, and how far past it the squares off are taken as on (in squares). */
const REACH_AT = 1.5;
const REACH_PAST = 2.5;

/** The squares that are on, and past a light's reach those off beyond it
 *  (the real-Mac review of 2026-11-23: a torch's circle cut by chords, a
 *  notch in its arc and a corner where it met a wall): where the squares
 *  end because the light does, the edge is the light's circle, drawn from
 *  its radius, and no chord is made there; a wall's edge keeps its own,
 *  straight past the circle. The very `on` with no reach. Only the chords
 *  read it: what is drawn stays the squares that are on. */
export function reachOpen(cols: number, rows: number, on: Uint8Array, reach: readonly Reach[]): Uint8Array {
  if (reach.length === 0) return on;
  const total = cols * rows;
  // Near: by a light's circle (either side). Past: off, beyond every light.
  const past = new Uint8Array(total);
  let front: number[] = [];
  const inAny = (x: number, y: number): boolean => reach.some((o) => Math.hypot(x - o.x, y - o.y) < o.dim);
  for (const g of reach) {
    const far = g.dim + REACH_PAST;
    for (let r = Math.max(0, Math.floor(g.y - far)); r <= Math.min(rows - 1, Math.ceil(g.y + far)); r++)
      for (let q = Math.max(0, Math.floor(g.x - far)); q <= Math.min(cols - 1, Math.ceil(g.x + far)); q++) {
        const i = r * cols + q;
        const d = Math.hypot(q + 0.5 - g.x, r + 0.5 - g.y) - g.dim;
        if (Math.abs(d) > REACH_PAST) continue;
        if (on[i] === 1) {
          if (Math.abs(d) <= REACH_AT && past[i] === 0) {
            past[i] = 2;
            front.push(i);
          }
          continue;
        }
        if (d >= 0 && past[i] === 0 && !inAny(q + 0.5, r + 0.5)) past[i] = 1;
      }
  }
  const out = on.slice();
  for (let pass = 0; pass < 3 && front.length > 0; pass++) {
    const next: number[] = [];
    for (const i of front) {
      const q0 = i % cols;
      const r0 = (i - q0) / cols;
      for (let r = Math.max(0, r0 - 1); r <= Math.min(rows - 1, r0 + 1); r++)
        for (let q = Math.max(0, q0 - 1); q <= Math.min(cols - 1, q0 + 1); q++) {
          const j = r * cols + q;
          if (past[j] !== 1 || out[j] === 1) continue;
          out[j] = 1;
          next.push(j);
        }
    }
    front = next;
  }
  return out;
}

/* ---------------------------------------------------- distances, insides -- */

/** Segments by the square they pass through, to find those near a point. */
class Near {
  private readonly cells = new Map<number, number[]>();
  readonly segs: number[] = [];
  readonly owner: number[] = [];
  constructor(private readonly stride: number) {}
  add(ax: number, ay: number, bx: number, by: number, who: number): void {
    const i = this.owner.length;
    this.segs.push(ax, ay, bx, by);
    this.owner.push(who);
    const len = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(len * 2));
    let last = -1;
    for (let s = 0; s <= steps; s++) {
      const x = Math.floor(ax + ((bx - ax) * s) / steps);
      const y = Math.floor(ay + ((by - ay) * s) / steps);
      const c = (y + 4) * this.stride + (x + 4);
      if (c === last) continue;
      last = c;
      let l = this.cells.get(c);
      if (!l) this.cells.set(c, (l = []));
      if (l[l.length - 1] !== i) l.push(i);
    }
  }
  /** The least distance from (x, y) to each owner's segments within a
   *  square or so (Infinity past it), into `best`. */
  near(x: number, y: number, best: Float64Array): void {
    best.fill(Infinity);
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const l = this.cells.get((cy + dy + 4) * this.stride + (cx + dx + 4));
        if (!l) continue;
        for (const i of l) {
          const ax = this.segs[4 * i]!;
          const ay = this.segs[4 * i + 1]!;
          const bx = this.segs[4 * i + 2]!;
          const by = this.segs[4 * i + 3]!;
          const vx = bx - ax;
          const vy = by - ay;
          const ll = vx * vx + vy * vy;
          const t = ll < EPS ? 0 : Math.min(1, Math.max(0, ((x - ax) * vx + (y - ay) * vy) / ll));
          const d = Math.hypot(x - ax - vx * t, y - ay - vy * t);
          const o = this.owner[i]!;
          if (d < best[o]!) best[o] = d;
        }
      }
  }
}

/** Per row of pixels, where polygons' sides cross its middle (even-odd). */
class Rows {
  private readonly cache = new Map<number, Float64Array>();
  constructor(
    private readonly polys: readonly Float64Array[],
    private readonly k: number,
  ) {}
  inside(px: number, py: number): boolean {
    let xs = this.cache.get(py);
    if (!xs) {
      const y = (py + 0.5) / this.k;
      const got: number[] = [];
      for (const p of this.polys) {
        const n = p.length / 2;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const yi = p[2 * i + 1]!;
          const yj = p[2 * j + 1]!;
          if (yi > y !== yj > y) got.push(p[2 * i]! + ((y - yi) * (p[2 * j]! - p[2 * i]!)) / (yj - yi));
        }
      }
      xs = Float64Array.from(got).sort();
      this.cache.set(py, xs);
    }
    const x = (px + 0.5) / this.k;
    let lo = 0;
    let hi = xs.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (xs[m]! < x) lo = m + 1;
      else hi = m;
    }
    return (lo & 1) === 1;
  }
}

/** The signed distance (squares; inside positive) to a range's disc and a
 *  cone, `Infinity` where neither cuts. */
function cutDistance(s: EdgeShape, x: number, y: number): number {
  const vx = x - s.o[0];
  const vy = y - s.o[1];
  const r = Math.hypot(vx, vy);
  let d = s.range === null ? Infinity : s.range - r;
  if (s.angle < 360) {
    const half = (s.angle * Math.PI) / 360;
    const mid = (s.facing * Math.PI) / 180;
    let delta = Math.atan2(vy, vx) - mid;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    const side = (a: number): number => {
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const along = vx * ux + vy * uy;
      return along > 0 ? Math.abs(vx * uy - vy * ux) : r;
    };
    const toSide = Math.min(side(mid - half), side(mid + half));
    d = Math.min(d, Math.abs(delta) <= half ? toSide : -toSide);
  }
  return d;
}

/* --------------------------------------------------------------- pixels -- */

const smooth = (t: number): number => {
  const u = Math.min(1, Math.max(0, t + 0.5));
  return u * u * (3 - 2 * u);
};

/** Draws the edge of sight straight into a viewer's picture (`softPixels`'
 *  `pic`, `k` pixels a square, its edge one pixel out): `layer` per square
 *  (0 in sight, 1 covered, 2 explored), `shapes` the true sight where the
 *  window sweeps it (null: a player's, by chords alone). The picture's
 *  pixels change only near the edge of the squares in sight (and, with
 *  shapes, near the shapes' edge). Returns how many squares were looked at. */
export function straightEdge(pic: { width: number; height: number; data: Uint8ClampedArray }, cols: number, rows: number, layer: Uint8Array, k: number, shapes: readonly EdgeShape[] | null, tone: Look = SOLID, reach: readonly Reach[] = []): number {
  const total = cols * rows;
  const sight = new Uint8Array(total);
  let any = false;
  for (let i = 0; i < total; i++)
    if (layer[i] === 0) {
      sight[i] = 1;
      any = true;
    }
  if (!any && !shapes?.length) return 0;
  // The squares looked at: two each side of a change of in sight.
  const band = new Uint8Array(total);
  const mark = (q: number, r: number, reach: number): void => {
    for (let y = Math.max(0, r - reach); y <= Math.min(rows - 1, r + reach); y++) for (let x = Math.max(0, q - reach); x <= Math.min(cols - 1, q + reach); x++) band[y * cols + x] = 1;
  };
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const v = sight[r * cols + q];
      if ((q + 1 < cols && sight[r * cols + q + 1] !== v) || (r + 1 < rows && sight[(r + 1) * cols + q] !== v)) mark(q, r, BAND);
    }
  const stride = cols + 9;
  const near = new Near(stride);
  const open = reachOpen(cols, rows, sight, reach);
  const loops = any ? loopsOf(cols, rows, open).map((l) => chordsOf(cols, rows, open, l, true, reach)) : [];
  for (const l of loops) {
    const n = l.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) near.add(l[2 * j]!, l[2 * j + 1]!, l[2 * i]!, l[2 * i + 1]!, 0);
  }
  const chords = new Rows(loops, k);
  const polys: Rows[] = [];
  if (shapes) {
    shapes.forEach((s, si) => {
      const p = s.poly;
      const n = p.length / 2;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        near.add(p[2 * j]!, p[2 * j + 1]!, p[2 * i]!, p[2 * i + 1]!, 1 + si);
        // The squares the shape's side crosses are looked at too.
        const len = Math.hypot(p[2 * i]! - p[2 * j]!, p[2 * i + 1]! - p[2 * j + 1]!);
        const steps = Math.max(1, Math.ceil(len * 2));
        for (let t = 0; t <= steps; t++) mark(Math.floor(p[2 * j]! + ((p[2 * i]! - p[2 * j]!) * t) / steps), Math.floor(p[2 * j + 1]! + ((p[2 * i + 1]! - p[2 * j + 1]!) * t) / steps), 1);
      }
      polys.push(new Rows([p], k));
      // And those the range's circle crosses.
      if (s.range !== null) {
        const [ox, oy] = s.o;
        for (let r = Math.max(0, Math.floor(oy - s.range - 2)); r <= Math.min(rows - 1, Math.ceil(oy + s.range + 2)); r++)
          for (let q = Math.max(0, Math.floor(ox - s.range - 2)); q <= Math.min(cols - 1, Math.ceil(ox + s.range + 2)); q++)
            if (Math.abs(Math.hypot(q + 0.5 - ox, r + 0.5 - oy) - s.range) < 1.5) mark(q, r, 1);
      }
    });
  }
  const best = new Float64Array(1 + (shapes?.length ?? 0));
  const PW = pic.width;
  const out = new Uint32Array(pic.data.buffer, pic.data.byteOffset, pic.data.byteLength >> 2);
  // A pixel's opacity: its fourth byte (the picture is R, G, B, A bytes).
  const alphaOf = (at: number): number => pic.data[(at << 2) + 3]!;
  const kindAt = (q: number, r: number): number => layer[Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, q))]!;
  let looked = 0;
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const i = r * cols + q;
      if (!band[i]) continue;
      looked++;
      const inS = sight[i] === 1;
      if (!inS && !shapes) continue;
      for (let yy = 0; yy < k; yy++)
        for (let xx = 0; xx < k; xx++) {
          const X = q * k + xx;
          const Y = r * k + yy;
          const at = (Y + 1) * PW + X + 1;
          const x = (X + 0.5) / k;
          const y = (Y + 0.5) / k;
          near.near(x, y, best);
          let covP = 0;
          if (shapes) {
            let sd = -Infinity;
            shapes.forEach((s, si) => {
              const dPoly = Math.min(best[1 + si]!, 1) * (polys[si]!.inside(X, Y) ? 1 : -1);
              sd = Math.max(sd, Math.min(dPoly, cutDistance(s, x, y)));
            });
            covP = smooth((sd * k) / FEATHER);
          }
          if (!inS) {
            if (covP > 0) out[at] = PX[Math.round((1 - covP) * alphaOf(at))]!;
            continue;
          }
          // In sight: what lies beyond the edge, by the nearest square not
          // in sight (covered wins a tie).
          let look = 0;
          let far = Infinity;
          let ringed = false;
          for (let dy = -BAND; dy <= BAND; dy++)
            for (let dx = -BAND; dx <= BAND; dx++) {
              const kind = kindAt(q + dx, r + dy);
              if (kind === 0) continue;
              const bx = Math.max(q + dx - x, 0, x - (q + dx + 1));
              const by = Math.max(r + dy - y, 0, y - (r + dy + 1));
              const d = Math.hypot(bx, by);
              // The pixel round a covered square stays solid.
              if (kind === 1 && d * k < 1) ringed = true;
              if (d < far - EPS || (Math.abs(d - far) <= EPS && kind === 1)) {
                far = d;
                look = kind;
              }
            }
          let a = look === 1 ? tone.covered : look === 2 ? tone.explored : 0;
          if (ringed && !shapes) a = tone.covered;
          else {
            const dQ = Math.min(best[0]!, 1) * (chords.inside(X, Y) ? 1 : -1);
            const covQ = smooth((dQ * k - INSET) / FEATHER);
            a = Math.round((1 - Math.max(covP, covQ)) * a);
          }
          out[at] = PX[a]!;
        }
    }
  padEdge(out, PW, pic.height);
  return looked;
}

/** The edge of a region of squares drawn straight into a viewer's picture
 *  (`softPixels`' `pic`, `k` pixels a square, its edge one pixel out): the
 *  squares `on` (what is not covered, or what is lit) cut along the chords
 *  of their staircase (see the top), each pixel of theirs outside the
 *  chords (a pixel and a half in) made at least `beyond` opaque. Only
 *  darker, never lighter: nothing a square off shows is drawn, and the
 *  pixel round an off square stays as `softPixels` drew it. Only the
 *  pixels of squares near the region's edge are looked at. Returns how
 *  many squares were looked at. */
export function straightRegion(pic: { width: number; height: number; data: Uint8ClampedArray }, cols: number, rows: number, on: Uint8Array, k: number, beyond: number, reach: readonly Reach[] = []): number {
  const total = cols * rows;
  let some = false;
  let all = true;
  for (let i = 0; i < total; i++) {
    if (on[i] === 1) some = true;
    else all = false;
  }
  if (!some || all) return 0;
  const band = new Uint8Array(total);
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const v = on[r * cols + q];
      if ((q + 1 < cols && on[r * cols + q + 1] !== v) || (r + 1 < rows && on[(r + 1) * cols + q] !== v))
        for (let y = Math.max(0, r - BAND); y <= Math.min(rows - 1, r + BAND + 1); y++) for (let x = Math.max(0, q - BAND); x <= Math.min(cols - 1, q + BAND + 1); x++) band[y * cols + x] = 1;
    }
  const near = new Near(cols + 9);
  // Chords with their corners cut, as the sight's are (the real-Mac review
  // of 2026-11-23: a torch's reach drawn with corners): a wall's corner is
  // kept (`chordsOf`'s straight runs on both sides), so a room's corner no
  // longer loses a quarter of its side to the dark, and a light's round
  // reach is drawn round.
  const open = reachOpen(cols, rows, on, reach);
  const loops = loopsOf(cols, rows, open).map((l) => chordsOf(cols, rows, open, l, true, reach));
  for (const l of loops) {
    const n = l.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) near.add(l[2 * j]!, l[2 * j + 1]!, l[2 * i]!, l[2 * i + 1]!, 0);
  }
  const chords = new Rows(loops, k);
  const best = new Float64Array(1);
  const PW = pic.width;
  const out = new Uint32Array(pic.data.buffer, pic.data.byteOffset, pic.data.byteLength >> 2);
  let looked = 0;
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const i = r * cols + q;
      if (!band[i] || on[i] !== 1) continue;
      looked++;
      for (let yy = 0; yy < k; yy++)
        for (let xx = 0; xx < k; xx++) {
          const X = q * k + xx;
          const Y = r * k + yy;
          const at = (Y + 1) * PW + X + 1;
          near.near((X + 0.5) / k, (Y + 0.5) / k, best);
          const d = Math.min(best[0]!, 1) * (chords.inside(X, Y) ? 1 : -1);
          const a = Math.round((1 - smooth((d * k - INSET) / FEATHER)) * beyond);
          if (a > pic.data[(at << 2) + 3]!) out[at] = PX[a]!;
        }
    }
  padEdge(out, PW, pic.height);
  return looked;
}
