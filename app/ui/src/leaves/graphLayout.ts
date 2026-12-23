// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* Where the graph's notes stand, worked out before anything is drawn (the
 * maintainer, 2026-12-22: "it opens in chaos, everything moving madly until
 * it settles"). No chance in it: the same notes and links stand in the same
 * places every time, so a graph can be learnt.
 *
 * Notes that reach each other by links are laid out together by forces — a
 * link pulls to its length, every two notes push apart, by Barnes and Hut's
 * tree, so a vault of thousands costs n log n a step — from a start that is
 * already a tree drawn around its busiest note. Then the groups are packed,
 * the largest in the middle, and what is alone stands in rows under them,
 * folder by folder. Pure: no DOM. */

export type Arrange = {
  /** How much room each note takes, as a radius. */
  size: ArrayLike<number>;
  links: readonly (readonly [number, number])[];
  /** The graph's two sliders, 1 as shipped. */
  repel: number;
  distance: number;
  /** The note kept in the middle, or -1. Around it, each note on the ring of
   *  its distance, in links. */
  centre: number;
  depth: ArrayLike<number>;
  /** Notes alone stand by this order: their folder's. */
  group: ArrayLike<number>;
  /** The pane's width over its height: the groups are packed to fill it. */
  aspect: number;
  /** Where a note already stands on the screen: a graph open while the folder
   *  changes goes on from there, so one new link moves little. */
  was?: (i: number) => readonly [number, number] | null;
};
export type Places = { x: Float64Array; y: Float64Array };

/** A link's length and how hard notes push apart, both at 1. */
const REST = 62;
const PUSH = 260;
/** A cell of the tree seen smaller than this is taken as one note. */
const FAR = 0.9;
/** The largest groups are packed around the middle; more go in rows below. */
const PACKED = 60;
/** Between two groups. */
const GAP = 36;
/** Between two notes alone: wider than tall, as a name is. */
const LONE_X = 58;
const LONE_Y = 38;

/** One group of notes under the forces: settled out of sight, and stepped on
 *  screen only while one of its notes is dragged. */
export class Sim {
  readonly x: Float64Array;
  readonly y: Float64Array;
  private readonly vx: Float64Array;
  private readonly vy: Float64Array;
  private readonly pull: Float64Array;
  private readonly bias: Float64Array;
  private readonly tree: Tree;
  /** The note that does not move: the centre, or the one in the hand. */
  pin = -1;
  /** What the group is drawn towards: the middle it had. */
  mid = { x: 0, y: 0 };
  /** How far from the middle each note belongs, when the graph is one
   *  note's: held stronger than its links, which only turn it on its ring. */
  rings: Float64Array | null = null;
  constructor(readonly n: number, private readonly links: readonly (readonly [number, number])[], private readonly repel: number, private readonly distance: number) {
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.vx = new Float64Array(n);
    this.vy = new Float64Array(n);
    this.tree = new Tree(n);
    const degree = new Float64Array(n);
    for (const [a, b] of links) { degree[a]!++; degree[b]!++; }
    this.pull = Float64Array.from(links, ([a, b]) => 1 / Math.min(degree[a]!, degree[b]!));
    this.bias = Float64Array.from(links, ([a, b]) => degree[a]! / (degree[a]! + degree[b]!));
  }
  step(alpha: number): void {
    const { x, y, vx, vy, n } = this;
    const rest = REST * this.distance;
    const loose = this.rings ? 0.25 : 1;
    for (let i = 0; i < this.links.length; i++) {
      const [a, b] = this.links[i]!;
      const dx = x[b]! + vx[b]! - x[a]! - vx[a]!;
      const dy = y[b]! + vy[b]! - y[a]! - vy[a]!;
      const d = Math.max(Math.sqrt(dx * dx + dy * dy), 0.01);
      const f = ((d - rest) / d) * alpha * this.pull[i]! * loose;
      const k = this.bias[i]!;
      vx[b]! -= dx * f * k; vy[b]! -= dy * f * k;
      vx[a]! += dx * f * (1 - k); vy[a]! += dy * f * (1 - k);
    }
    this.tree.push(x, y, vx, vy, PUSH * this.repel * alpha);
    if (this.rings) for (let i = 0; i < n; i++) {
      const dx = x[i]! - this.mid.x || 0.01, dy = y[i]! - this.mid.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const f = ((this.rings[i]! - d) / d) * alpha * 0.9;
      vx[i]! += dx * f; vy[i]! += dy * f;
    }
    for (let i = 0; i < n; i++) {
      vx[i] = (vx[i]! + (this.mid.x - x[i]!) * 0.05 * alpha) * 0.6;
      vy[i] = (vy[i]! + (this.mid.y - y[i]!) * 0.05 * alpha) * 0.6;
      if (i === this.pin) { vx[i] = 0; vy[i] = 0; continue; }
      x[i]! += vx[i]!;
      y[i]! += vy[i]!;
    }
  }
}

/** Barnes and Hut's quadtree, its cells kept between steps. */
class Tree {
  private readonly cap: number;
  /** Four to a cell: 0 empty, above it a cell, under it a note (-1 - i). */
  private readonly kids: Int32Array;
  private readonly mass: Float64Array;
  private readonly cx: Float64Array;
  private readonly cy: Float64Array;
  /** Notes on one point, one behind the other. */
  private readonly same: Int32Array;
  private readonly stack: Int32Array;
  private readonly wide: Float64Array;
  constructor(private readonly n: number) {
    this.cap = 4 * n + 64;
    this.kids = new Int32Array(4 * this.cap);
    this.mass = new Float64Array(this.cap);
    this.cx = new Float64Array(this.cap);
    this.cy = new Float64Array(this.cap);
    this.same = new Int32Array(n);
    this.stack = new Int32Array(4 * 64 + 4);
    this.wide = new Float64Array(4 * 64 + 4);
  }
  push(x: Float64Array, y: Float64Array, vx: Float64Array, vy: Float64Array, strength: number): void {
    const { n, kids, mass, cx, cy, same, stack, wide } = this;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      x0 = Math.min(x0, x[i]!); x1 = Math.max(x1, x[i]!);
      y0 = Math.min(y0, y[i]!); y1 = Math.max(y1, y[i]!);
    }
    const side = Math.max(x1 - x0, y1 - y0, 1);
    let cells = 1;
    kids.fill(0, 0, 4);
    same.fill(-1);
    for (let i = 0; i < n; i++) {
      let cell = 0, w = side / 2, mx = x0 + w, my = y0 + w;
      for (let deep = 0; ; deep++) {
        const q = (x[i]! > mx ? 1 : 0) | (y[i]! > my ? 2 : 0);
        const at = cell * 4 + q;
        const k = kids[at]!;
        if (k === 0) { kids[at] = -1 - i; break; }
        w /= 2;
        mx += q & 1 ? w : -w;
        my += q & 2 ? w : -w;
        if (k > 0) { cell = k; continue; }
        const other = -1 - k;
        if (deep > 50 || cells >= this.cap) { same[i] = other; kids[at] = -1 - i; break; }
        const made = cells++;
        kids.fill(0, made * 4, made * 4 + 4);
        kids[at] = made;
        kids[made * 4 + ((x[other]! > mx ? 1 : 0) | (y[other]! > my ? 2 : 0))] = k;
        cell = made;
      }
    }
    // A cell is made after the one it is in: from the last to the first.
    for (let c = cells - 1; c >= 0; c--) {
      let m = 0, sx = 0, sy = 0;
      for (let q = 0; q < 4; q++) {
        const k = kids[c * 4 + q]!;
        if (k > 0) { m += mass[k]!; sx += cx[k]! * mass[k]!; sy += cy[k]! * mass[k]!; }
        else for (let p = -1 - k; k < 0 && p >= 0; p = same[p]!) { m++; sx += x[p]!; sy += y[p]!; }
      }
      mass[c] = m; cx[c] = sx / m; cy[c] = sy / m;
    }
    for (let i = 0; i < n; i++) {
      const xi = x[i]!, yi = y[i]!;
      let fx = 0, fy = 0, top = 1;
      stack[0] = 0; wide[0] = side;
      while (top > 0) {
        const c = stack[--top]!, w = wide[top]!;
        const dx = cx[c]! - xi, dy = cy[c]! - yi;
        const d2 = dx * dx + dy * dy;
        if (w * w < FAR * FAR * d2) { const f = mass[c]! / d2; fx += dx * f; fy += dy * f; continue; }
        for (let q = 0; q < 4; q++) {
          const k = kids[c * 4 + q]!;
          if (k > 0) { stack[top] = k; wide[top++] = w / 2; }
          else if (k < 0) for (let p = -1 - k; p >= 0; p = same[p]!) {
            if (p === i) continue;
            // Two on one point part by their numbers, never by chance.
            const ex = x[p]! - xi || (p - i) * 1e-3, ey = y[p]! - yi || (i - p) * 1e-3;
            const e2 = Math.max(ex * ex + ey * ey, 1);
            fx += ex / e2; fy += ey / e2;
          }
        }
      }
      vx[i]! -= fx * strength;
      vy[i]! -= fy * strength;
    }
  }
}

/** How many steps a group of `n` settles in: fewer for a very large one. */
const stepsFor = (n: number): number => Math.max(110, Math.min(300, Math.round(300 - (n - 400) / 12)));

/** The groups of notes that reach each other by links, the largest first;
 *  each lists its notes in the order given. */
export function groups(n: number, links: readonly (readonly [number, number])[]): number[][] {
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const root = (i: number): number => {
    while (up[i] !== i) { up[i] = up[up[i]!]!; i = up[i]!; }
    return i;
  };
  for (const [a, b] of links) { const ra = root(a), rb = root(b); if (ra !== rb) up[Math.max(ra, rb)] = Math.min(ra, rb); }
  const by = new Map<number, number[]>();
  for (let i = 0; i < n; i++) (by.get(root(i)) ?? by.set(root(i), []).get(root(i))!).push(i);
  return [...by.values()].sort((a, b) => b.length - a.length || a[0]! - b[0]!);
}

/** The start: a tree of the shortest ways from `hub`, each branch given the
 *  angle its leaves need, so the forces have little left to untangle. */
function seed(sim: Sim, near: readonly number[][], hub: number, step: number): void {
  const n = sim.n;
  const from = new Int32Array(n).fill(-1);
  const deep = new Int32Array(n);
  const order = [hub];
  from[hub] = hub;
  for (let i = 0; i < order.length; i++) for (const b of near[order[i]!]!) if (from[b] === -1) { from[b] = order[i]!; deep[b] = deep[order[i]!]! + 1; order.push(b); }
  const leaves = new Float64Array(n);
  for (let i = order.length - 1; i >= 0; i--) { const v = order[i]!; if (leaves[v] === 0) leaves[v] = 1; if (v !== hub) leaves[from[v]!]! += leaves[v]!; }
  const turn = new Float64Array(n);
  const next = new Float64Array(n);
  for (const v of order) {
    if (v !== hub) { const p = from[v]!; turn[v] = next[p]!; next[p]! += (leaves[v]! / leaves[hub]!) * 2 * Math.PI; }
    next[v] = turn[v]!;
    const a = turn[v]! + (leaves[v]! / leaves[hub]!) * Math.PI;
    sim.x[v] = v === hub ? 0 : Math.cos(a) * deep[v]! * step;
    sim.y[v] = v === hub ? 0 : Math.sin(a) * deep[v]! * step;
  }
}

/** How far each ring is from the middle: enough for its notes to stand side
 *  by side on it, and for a name between two rings. */
export function ringsOf(depth: readonly number[], distance: number): Float64Array {
  const far: number[] = [0];
  for (let d = 1; d <= Math.max(...depth); d++) far[d] = Math.max(far[d - 1]! + (d === 1 ? 1.7 : 1.15) * REST * distance, (depth.filter((x) => x === d).length * 40) / (2 * Math.PI));
  return Float64Array.from(depth, (d) => far[d]!);
}

/** The start of a group most of which already stands: from there, a new note
 *  beside one it is linked to. False when too few of its notes do. */
function resume(sim: Sim, near: readonly number[][], was: readonly (readonly [number, number] | null)[]): boolean {
  const known = was.filter((p) => p !== null);
  if (known.length < was.length * 0.6) return false;
  const pin = sim.pin >= 0 ? was[sim.pin] : null;
  const mx = pin ? pin[0] : known.reduce((m, p) => m + p[0], 0) / known.length;
  const my = pin ? pin[1] : known.reduce((m, p) => m + p[1], 0) / known.length;
  was.forEach((p, i) => {
    const by = p ?? near[i]!.map((b) => was[b]).find((q) => q) ?? [mx, my];
    const a = i * 2.4;
    sim.x[i] = by[0] - mx + (p ? 0 : Math.cos(a) * REST * 0.6);
    sim.y[i] = by[1] - my + (p ? 0 : Math.sin(a) * REST * 0.6);
  });
  return true;
}

/** Every note's place. A generator, one step of the forces at a time, so the
 *  window can work out a large vault between its frames. */
export function* arrange(o: Arrange): Generator<void, Places> {
  const n = o.size.length;
  const x = new Float64Array(n), y = new Float64Array(n);
  const all = groups(n, o.links);
  const at = new Int32Array(n);
  const of = new Int32Array(n);
  all.forEach((g, k) => g.forEach((i, j) => { at[i] = j; of[i] = k; }));
  const own: [number, number][][] = all.map(() => []);
  for (const [a, b] of o.links) own[of[a]!]!.push([at[a]!, at[b]!]);
  type Block = { ids: number[]; r: number; x: number; y: number };
  const blocks: Block[] = [];
  const single = all.filter((g) => g.length > 1).length === 1;
  for (let k = 0; k < all.length; k++) {
    const ids = all[k]!;
    if (ids.length === 1) { blocks.push({ ids, r: o.size[ids[0]!]!, x: 0, y: 0 }); continue; }
    const links = own[k]!;
    const near: number[][] = ids.map(() => []);
    for (const [a, b] of links) { near[a]!.push(b); near[b]!.push(a); }
    const sim = new Sim(ids.length, links, o.repel, o.distance);
    const held = ids.indexOf(o.centre);
    let hub = held;
    if (hub < 0) { hub = 0; near.forEach((v, i) => { if (v.length > near[hub]!.length) hub = i; }); }
    sim.pin = held;
    if (held >= 0) sim.rings = ringsOf(ids.map((i) => o.depth[i]!), o.distance);
    const kept = o.was ? resume(sim, near, ids.map(o.was)) : false;
    if (!kept) seed(sim, near, hub, REST * o.distance);
    const steps = stepsFor(ids.length);
    const cool = Math.pow(0.001, 1 / steps);
    for (let i = 0, alpha = kept ? 0.15 : 1; i < steps; i++, alpha *= cool) { sim.step(alpha); yield; }
    // The middle of its outline is the group's own: packed as a circle.
    let mx = 0, my = 0;
    if (held < 0) { for (let i = 0; i < ids.length; i++) { mx += sim.x[i]! / ids.length; my += sim.y[i]! / ids.length; } }
    let r = 0;
    // The only group lies along the pane: a chain of notes down a phone.
    const turn = single ? turned(sim, mx, my, held >= 0, o.aspect, kept) : 0;
    const cos = Math.cos(turn), sin = Math.sin(turn);
    ids.forEach((id, i) => {
      const dx = sim.x[i]! - mx, dy = sim.y[i]! - my;
      x[id] = dx * cos - dy * sin;
      y[id] = dx * sin + dy * cos;
      r = Math.max(r, Math.hypot(x[id]!, y[id]!) + o.size[id]!);
    });
    blocks.push({ ids, r, x: 0, y: 0 });
  }
  const linked = blocks.filter((b) => b.ids.length > 1).sort((a, b) => b.r - a.r);
  const packed = linked.slice(0, PACKED);
  const alone = blocks.filter((b) => b.ids.length === 1).map((b) => b.ids[0]!).sort((a, b) => o.group[a]! - o.group[b]! || a - b);
  // Side by side or one over another: whichever is drawn larger in the pane.
  let best = { zoom: -1, at: [] as [number, number][], rows: [] as [number, number][] };
  for (const lean of [1.6, 1, 0.6]) {
    pack(packed, lean);
    shelve(linked.slice(PACKED), packed);
    const under = rows(alone, linked, o.aspect);
    const all: Outline = [...linked, ...under.map(([ux, uy]) => ({ x: ux, y: uy, r: 0 }))];
    const e = edges(all);
    const zoom = Math.min(o.aspect / Math.max(e.right - e.left, 1), 1 / Math.max(e.bottom - e.top, 1));
    if (zoom <= best.zoom * 1.05) continue;
    // The middle of the whole is the graph's own, except around a chosen note.
    const mx = o.centre < 0 ? (e.left + e.right) / 2 : 0;
    const my = o.centre < 0 ? (e.top + e.bottom) / 2 : 0;
    best = { zoom, at: linked.map((b) => [b.x - mx, b.y - my]), rows: under.map(([ux, uy]) => [ux - mx, uy - my]) };
  }
  linked.forEach((b, k) => { [b.x, b.y] = best.at[k]!; });
  best.rows.forEach(([px, py], k) => { x[alone[k]!] = px; y[alone[k]!] = py; });
  for (const b of linked) for (const i of b.ids) { x[i]! += b.x; y[i]! += b.y; }
  return { x, y };
}

/** How far to turn a group so that it is drawn largest in a pane of this
 *  shape, about its middle or the note it is held by; one that goes on from
 *  where it stood turns only for much more room. */
function turned(sim: Sim, mx: number, my: number, held: boolean, aspect: number, kept: boolean): number {
  const zoomAt = (turn: number): number => {
    const cos = Math.cos(turn), sin = Math.sin(turn);
    let l = 0, r = 0, t = 0, b = 0;
    for (let i = 0; i < sim.x.length; i++) {
      const dx = sim.x[i]! - mx, dy = sim.y[i]! - my;
      const px = dx * cos - dy * sin, py = dx * sin + dy * cos;
      l = Math.min(l, px); r = Math.max(r, px); t = Math.min(t, py); b = Math.max(b, py);
    }
    const w = held ? 2 * Math.max(-l, r) : r - l, tall = held ? 2 * Math.max(-t, b) : b - t;
    return Math.min(aspect / Math.max(w, 1), 1 / Math.max(tall, 1));
  };
  const now = zoomAt(0);
  let best = now * (kept ? 1.25 : 1.05), turn = 0;
  for (let k = 1; k < 24; k++) {
    const z = zoomAt((k * Math.PI) / 12);
    if (z > best) { best = z; turn = (k * Math.PI) / 12; }
  }
  return turn;
}

type Outline = { r: number; x: number; y: number }[];

function edges(all: Readonly<Outline>): { left: number; right: number; top: number; bottom: number } {
  const e = { left: 0, right: 0, top: 0, bottom: 0 };
  all.forEach((b, i) => {
    e.left = i ? Math.min(e.left, b.x - b.r) : b.x - b.r;
    e.right = i ? Math.max(e.right, b.x + b.r) : b.x + b.r;
    e.top = i ? Math.min(e.top, b.y - b.r) : b.y - b.r;
    e.bottom = i ? Math.max(e.bottom, b.y + b.r) : b.y + b.r;
  });
  return e;
}

/** Circles side by side, the largest in the middle: each as near the middle
 *  as it fits, touching one already there. `lean` over 1 packs them wide,
 *  under it tall. */
function pack(blocks: Outline, lean: number): void {
  for (let i = 1; i < blocks.length; i++) {
    const c = blocks[i]!;
    let best = Infinity;
    for (let j = 0; j < i; j++) {
      const p = blocks[j]!;
      const d = p.r + c.r + GAP;
      for (let k = 0; k < 48; k++) {
        const x = p.x + Math.cos((k * Math.PI) / 24) * d;
        const y = p.y + Math.sin((k * Math.PI) / 24) * d;
        const far = Math.hypot(x, y * lean);
        if (far >= best - 0.01) continue;
        let free = true;
        for (let q = 0; q < i && free; q++) if (q !== j) { const o = blocks[q]!; free = Math.hypot(o.x - x, o.y - y) >= o.r + c.r + GAP - 0.01; }
        if (free) { best = far; c.x = x; c.y = y; }
      }
    }
  }
}

/** The groups past the largest ones, in rows under them. */
function shelve(more: Outline, over: Readonly<Outline>): void {
  if (more.length === 0) return;
  const { left, right, bottom } = edges(over);
  const wide = right - left;
  let top = bottom + GAP;
  for (let i = 0; i < more.length;) {
    const row = [more[i++]!];
    let w = 2 * row[0]!.r;
    while (i < more.length && w + 2 * more[i]!.r + GAP <= wide) { w += 2 * more[i]!.r + GAP; row.push(more[i++]!); }
    let x = (left + right - w) / 2;
    const r = row[0]!.r;
    for (const b of row) { b.x = x + b.r; b.y = top + r; x += 2 * b.r + GAP; }
    top += 2 * r + GAP;
  }
}

/** The notes alone, in rows under the groups, as wide as them; with no group,
 *  a block of the pane's own shape. */
function rows(alone: readonly number[], over: Readonly<Outline>, aspect: number): [number, number][] {
  if (alone.length === 0) return [];
  const { left, right, bottom } = edges(over);
  const square = Math.sqrt(alone.length * LONE_X * LONE_Y * aspect);
  const each = Math.max(1, Math.round(Math.max(right - left, square) / LONE_X));
  const deep = Math.ceil(alone.length / each);
  const even = Math.ceil(alone.length / deep);
  const top = over.length > 0 ? bottom + GAP + LONE_Y : (-(deep - 1) * LONE_Y) / 2;
  return alone.map((_, k) => {
    const row = Math.floor(k / even);
    const inRow = Math.min(even, alone.length - row * even);
    return [(left + right) / 2 + ((k % even) - (inRow - 1) / 2) * LONE_X, top + row * LONE_Y];
  });
}
