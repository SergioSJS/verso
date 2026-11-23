// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The players' sight drawn smooth for the game master (ADR 0121 item 10;
// the maintainer, 2026-11-18: the game master's outline follows the line of
// sight, the real shape the walls cut; players keep their squares as served).
// Pure: no DOM.
//
// The game master's window holds the whole scene — its walls, its doors as
// played, its tokens and their vision — so it sweeps each token's sight as
// the core does (`verso_core::board_vision_sweep`, ported line for line:
// the walls cut where they cross and put in buckets, the angular sweep, the
// squares wholly in sight within the range's disc and the cone). **Which
// tokens** are the players' is the server's to say (who edits a note is
// not in this window), so the served squares choose them: a token whose
// squares wholly in sight all lie in the players' served sight is one of
// theirs (a few squares of slack for the last bit of a float); its shape is
// drawn. Any served square no such shape holds is drawn as a square, as
// before, so the outline never shows less than the players are served.
//
// Lightest first: the walls are read once per scene's walls (kept by the
// object the board holds), a sight reads only the buckets its range meets,
// and all of it runs only when the served squares, the scene, its tokens or
// its doors change — never per pointer move (`useVision.tsx`).

/** A box on the board: `[x0, y0, x1, y1]`. */
export type Rect = [number, number, number, number];

/** One region of sight: the visibility polygon (board units, flat x, y
 *  pairs), cut by the range's disc and the cone. */
export type Region = { poly: Float64Array; o: [number, number]; range: number | null; angle: number; facing: number };

/** A scene's fine raster as served: its corner, its square, its size. */
export type Raster = { x: number; y: number; step: number; cols: number; rows: number };

const PI = Math.PI;
const WALL = -1;
const BUCKETS_SIDE = 64;
const BUCKET_LEAST = 32;
const CUT_EDGE = 1e-9;
/** How far into a square (in squares) an edge must reach to pass through it. */
const INSIDE = 1e-6;

type Seg = { ax: number; ay: number; bx: number; by: number; door: number };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function segBox(s: Seg): Rect {
  return [Math.min(s.ax, s.bx), Math.min(s.ay, s.by), Math.max(s.ax, s.bx), Math.max(s.ay, s.by)];
}

/** Segments in a grid of buckets over the scene, each in every bucket its
 *  box meets (the core's `Buckets`). */
class Buckets {
  readonly side: number;
  readonly cols: number;
  readonly rows: number;
  readonly starts: Uint32Array;
  readonly items: Uint32Array;
  private stamp: Uint32Array;
  private mark = 0;

  constructor(
    readonly x: number,
    readonly y: number,
    w: number,
    h: number,
    segs: readonly Seg[],
  ) {
    w = Math.max(w, 1);
    h = Math.max(h, 1);
    this.side = Math.max(Math.max(w, h) / BUCKETS_SIDE, BUCKET_LEAST);
    this.cols = Math.max(Math.ceil(w / this.side), 1);
    this.rows = Math.max(Math.ceil(h / this.side), 1);
    const n = this.cols * this.rows;
    const counts = new Uint32Array(n);
    for (const s of segs) this.each(segBox(s), (i) => counts[i]!++);
    this.starts = new Uint32Array(n + 1);
    let at = 0;
    for (let i = 0; i < n; i++) {
      this.starts[i] = at;
      at += counts[i]!;
    }
    this.starts[n] = at;
    this.items = new Uint32Array(at);
    const fill = this.starts.slice();
    segs.forEach((s, k) => this.each(segBox(s), (i) => (this.items[fill[i]!++] = k)));
    this.stamp = new Uint32Array(segs.length);
  }

  private cell(v: number, o: number, most: number): number {
    const k = Math.floor((v - o) / this.side);
    return Number.isNaN(k) || k < 0 ? 0 : Math.min(k, most - 1);
  }

  each(r: Rect, f: (i: number) => void): void {
    const c0 = this.cell(r[0], this.x, this.cols);
    const c1 = this.cell(r[2], this.x, this.cols);
    const r0 = this.cell(r[1], this.y, this.rows);
    const r1 = this.cell(r[3], this.y, this.rows);
    for (let row = r0; row <= r1; row++) for (let c = c0; c <= c1; c++) f(row * this.cols + c);
  }

  /** The segments of the buckets `r` meets, each once. */
  query(r: Rect): number[] {
    if (++this.mark === 0xffffffff) {
      this.stamp.fill(0);
      this.mark = 1;
    }
    const m = this.mark;
    const out: number[] = [];
    this.each(r, (i) => {
      for (let j = this.starts[i]!; j < this.starts[i + 1]!; j++) {
        const k = this.items[j]!;
        if (this.stamp[k] !== m) {
          this.stamp[k] = m;
          out.push(k);
        }
      }
    });
    return out;
  }
}

/** A scene's walls that stop sight, cut where they cross, in buckets; the
 *  doors by wall id with how the file starts them. */
export type SightWalls = { rect: Rect; segs: Seg[]; doors: { id: string; open: boolean }[]; buckets: Buckets };

/** The walls of a scene (`scene` its `verso.scene`, its walls relative to
 *  the group's corner `origin`), read as the core reads them: every segment
 *  with a line of four numbers, a kind it does not know blocking (fails
 *  closed), `light` and `move` not stopping sight. */
export function wallsFrom(rect: Rect, origin: [number, number], scene: unknown): SightWalls {
  const doors: { id: string; open: boolean }[] = [];
  const raw: Seg[] = [];
  const walls = isRecord(scene) ? scene["walls"] : undefined;
  const segs = isRecord(walls) && Array.isArray(walls["segments"]) ? walls["segments"] : [];
  segs.forEach((seg: unknown, i: number) => {
    if (!isRecord(seg) || !Array.isArray(seg["line"])) return;
    const l = seg["line"] as unknown[];
    if (l.length !== 4 || !l.every(finite)) return;
    const blocks = seg["blocks"];
    if (blocks === "light" || blocks === "move") return;
    let door = WALL;
    if (isRecord(seg["door"])) {
      doors.push({ id: typeof seg["id"] === "string" ? seg["id"] : `#${i}`, open: seg["door"]["open"] === true });
      door = doors.length - 1;
    }
    const [x, y] = origin;
    const s = { ax: x + (l[0] as number), ay: y + (l[1] as number), bx: x + (l[2] as number), by: y + (l[3] as number), door };
    if (s.ax !== s.bx || s.ay !== s.by) raw.push(s);
  });
  const w = rect[2] - rect[0];
  const h = rect[3] - rect[1];
  // Cut where two walls cross (their insides).
  const first = new Buckets(rect[0], rect[1], w, h, raw);
  const cuts: number[][] = raw.map(() => []);
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i]!;
    for (const j of first.query(segBox(a))) {
      if (j <= i) continue;
      const b = raw[j]!;
      const rx = a.bx - a.ax;
      const ry = a.by - a.ay;
      const sx = b.bx - b.ax;
      const sy = b.by - b.ay;
      const d = rx * sy - ry * sx;
      if (Math.abs(d) < 1e-12) continue;
      const qx = b.ax - a.ax;
      const qy = b.ay - a.ay;
      const t = (qx * sy - qy * sx) / d;
      const u = (qx * ry - qy * rx) / d;
      if (t > CUT_EDGE && t < 1 - CUT_EDGE && u > CUT_EDGE && u < 1 - CUT_EDGE) {
        cuts[i]!.push(t);
        cuts[j]!.push(u);
      }
    }
  }
  const out: Seg[] = [];
  raw.forEach((s, i) => {
    const at = cuts[i]!;
    if (at.length === 0) {
      out.push(s);
      return;
    }
    at.sort((p, q) => p - q);
    let fx = s.ax;
    let fy = s.ay;
    for (const t of at) {
      const px = s.ax + (s.bx - s.ax) * t;
      const py = s.ay + (s.by - s.ay) * t;
      out.push({ ax: fx, ay: fy, bx: px, by: py, door: s.door });
      fx = px;
      fy = py;
    }
    out.push({ ax: fx, ay: fy, bx: s.bx, by: s.by, door: s.door });
  });
  return { rect, segs: out, doors, buckets: new Buckets(rect[0], rect[1], w, h, out) };
}

type Piece = { ax: number; ay: number; bx: number; by: number; s: number; e: number; line: number };

/** The pieces a segment (relative to the centre) is to the sweep: none on
 *  a line through the centre, else one or two (cut at the angle ±π). */
function piecesOf(ax: number, ay: number, bx: number, by: number, line: number, out: Piece[]): void {
  const c = ax * by - ay * bx;
  const scale = Math.max(ax * ax + ay * ay + bx * bx + by * by, 1);
  if (Math.abs(c) <= 1e-12 * scale) return;
  if (c < 0) [ax, ay, bx, by] = [bx, by, ax, ay];
  // No negative zero: the angle of a point on the cut is +π.
  if (ay === 0) ay = 0;
  if (by === 0) by = 0;
  const sa = Math.atan2(ay, ax);
  const sb = Math.atan2(by, bx);
  const push = (pax: number, pay: number, pbx: number, pby: number, s: number, e: number): void => {
    if (e > s) out.push({ ax: pax, ay: pay, bx: pbx, by: pby, s, e, line });
  };
  if (sb >= sa) push(ax, ay, bx, by, sa, sb);
  else {
    const t = ay / (ay - by);
    const px = ax + t * (bx - ax);
    push(ax, ay, px, 0, sa, PI);
    push(px, 0, bx, by, -PI, sb);
  }
}

/** How far along the ray `(dx, dy)` from the centre a piece lies. */
function along(p: Piece, dx: number, dy: number): number {
  const ex = p.bx - p.ax;
  const ey = p.by - p.ay;
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-300) return Infinity;
  return (p.ax * ey - p.ay * ex) / den;
}

/** The visibility polygon from `(ox, oy)` inside `bbox` (the core's
 *  `sweep`); a door open when `open` says so. Empty when the centre is not
 *  inside the box, or no wall bounds a direction (fails closed). */
export function sweep(walls: SightWalls, ox: number, oy: number, bbox: Rect, open: (door: number) => boolean): Float64Array {
  const none = new Float64Array(0);
  if (!(ox > bbox[0] && ox < bbox[2] && oy > bbox[1] && oy < bbox[3])) return none;
  const pieces: Piece[] = [];
  for (const k of walls.buckets.query(bbox)) {
    const s = walls.segs[k]!;
    const b = segBox(s);
    if (b[2] < bbox[0] || b[0] > bbox[2] || b[3] < bbox[1] || b[1] > bbox[3]) continue;
    if (s.door !== WALL && open(s.door)) continue;
    piecesOf(s.ax - ox, s.ay - oy, s.bx - ox, s.by - oy, k, pieces);
  }
  const corners: [number, number][] = [
    [bbox[0], bbox[1]],
    [bbox[2], bbox[1]],
    [bbox[2], bbox[3]],
    [bbox[0], bbox[3]],
  ];
  for (let i = 0; i < 4; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % 4]!;
    piecesOf(a[0] - ox, a[1] - oy, b[0] - ox, b[1] - oy, -2 - i, pieces);
  }
  const all = new Float64Array(pieces.length * 2 + 2);
  pieces.forEach((p, i) => {
    all[2 * i] = p.s;
    all[2 * i + 1] = p.e;
  });
  all[pieces.length * 2] = -PI;
  all[pieces.length * 2 + 1] = PI;
  all.sort();
  const angles: number[] = [];
  for (const a of all) if (angles.length === 0 || angles[angles.length - 1] !== a) angles.push(a);
  pieces.sort((a, b) => a.s - b.s);
  let active: number[] = [];
  let next = 0;
  const nearest: number[] = [];
  for (let k = 0; k < angles.length - 1; k++) {
    const lo = angles[k]!;
    const hi = angles[k + 1]!;
    while (next < pieces.length && pieces[next]!.s <= lo) active.push(next++);
    active = active.filter((i) => pieces[i]!.e > lo);
    const m = (lo + hi) / 2;
    const dx = Math.cos(m);
    const dy = Math.sin(m);
    let best = -1;
    let bt = Infinity;
    for (const i of active) {
      const t = along(pieces[i]!, dx, dy);
      if (Number.isFinite(t) && t > 0 && t < bt) {
        bt = t;
        best = i;
      }
    }
    if (best < 0) return none;
    nearest.push(best);
  }
  const n = nearest.length;
  const poly: number[] = [];
  const put = (x: number, y: number): void => {
    const l = poly.length;
    if (l === 0 || Math.abs(poly[l - 2]! - x) > 1e-9 || Math.abs(poly[l - 1]! - y) > 1e-9) poly.push(x, y);
  };
  const point = (i: number, th: number): void => {
    const dx = Math.cos(th);
    const dy = Math.sin(th);
    const t0 = along(pieces[i]!, dx, dy);
    const t = Number.isFinite(t0) ? t0 : 0;
    put(ox + dx * t, oy + dy * t);
  };
  for (let k = 0; k < n; k++) {
    const prev = nearest[(k + n - 1) % n]!;
    const cur = nearest[k]!;
    if (pieces[prev]!.line !== pieces[cur]!.line) {
      point(prev, angles[k]!);
      point(cur, angles[k]!);
    }
  }
  if (poly.length > 2) {
    const l = poly.length;
    if (Math.abs(poly[0]! - poly[l - 2]!) <= 1e-9 && Math.abs(poly[1]! - poly[l - 1]!) <= 1e-9) poly.length = l - 2;
  }
  return poly.length < 6 ? none : Float64Array.from(poly);
}

/** What limits a sight beside the walls (the core's `Reach`): the centre,
 *  the range in board units (null unlimited), the cone in degrees. */
export type Reach = { ox: number; oy: number; range: number | null; angle: number; facing: number };

/** Squares of a part of the raster: `whole` those wholly in sight (the
 *  core's `squares_in`, what a player is served), `centre` those whose
 *  centre is (what the shape covers); at row `r0`, column `c0`. */
export type Patch = { r0: number; c0: number; cols: number; rows: number; whole: Uint8Array; centre: Uint8Array };

function xInBand(ax: number, ay: number, bx: number, by: number, y0: number, y1: number): [number, number] | null {
  const lo = Math.min(ay, by);
  const hi = Math.max(ay, by);
  if (hi < y0 || lo > y1) return null;
  if (Math.abs(by - ay) < 1e-12) return [Math.min(ax, bx), Math.max(ax, bx)];
  const at = (y: number): number => ax + ((bx - ax) * (y - ay)) / (by - ay);
  const xa = at(Math.max(lo, y0));
  const xb = at(Math.min(hi, y1));
  return [Math.min(xa, xb), Math.max(xa, xb)];
}

const remEuclid = (a: number, m: number): number => ((a % m) + m) % m;

/** The squares of `ra` in `poly` and within `reach`; null when none. */
export function squaresIn(poly: Float64Array, ra: Raster, reach: Reach): Patch | null {
  const n = poly.length / 2;
  if (n < 3) return null;
  const s = ra.step;
  const rel = new Float64Array(poly.length);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = poly[2 * i]! - ra.x;
    const y = poly[2 * i + 1]! - ra.y;
    rel[2 * i] = x;
    rel[2 * i + 1] = y;
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const clamp = (v: number, most: number): number => Math.trunc(Math.min(Math.max(v, 0), most - 1));
  const c0 = clamp(Math.floor(x0 / s), ra.cols);
  const c1 = clamp(Math.floor(x1 / s), ra.cols);
  const r0 = clamp(Math.floor(y0 / s), ra.rows);
  const r1 = clamp(Math.floor(y1 / s), ra.rows);
  if (x1 < 0 || y1 < 0 || x0 > ra.cols * s || y0 > ra.rows * s) return null;
  const cols = c1 - c0 + 1;
  const rows = r1 - r0 + 1;
  const whole = new Uint8Array(cols * rows);
  const fill = (r: number, a: number, b: number, v: number): void => {
    whole.fill(v, r * cols + a, r * cols + b + 1);
  };
  // The squares whose centre is inside (even-odd), row by row.
  type Edge = [number, number, number, number];
  const edges: Edge[] = [];
  for (let i = 0; i < n; i++) {
    const ax = rel[2 * i]!;
    const ay = rel[2 * i + 1]!;
    const j = (i + 1) % n;
    const bx = rel[2 * j]!;
    const by = rel[2 * j + 1]!;
    if (Math.abs(ay - by) < 1e-12) continue;
    const [tx, ty, bx2, by2] = ay < by ? [ax, ay, bx, by] : [bx, by, ax, ay];
    edges.push([ty, by2, tx, (bx2 - tx) / (by2 - ty)]);
  }
  edges.sort((a, b) => a[0] - b[0]);
  let active: number[] = [];
  let next = 0;
  const xs: number[] = [];
  for (let r = r0; r <= r1; r++) {
    const yc = (r + 0.5) * s;
    while (next < edges.length && edges[next]![0] <= yc) active.push(next++);
    active = active.filter((i) => edges[i]![1] > yc);
    xs.length = 0;
    for (const i of active) {
      const [ytop, , xtop, slope] = edges[i]!;
      xs.push(xtop + (yc - ytop) * slope);
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const lo = Math.max(Math.ceil(xs[k]! / s - 0.5), c0);
      const hi = Math.min(Math.floor(xs[k + 1]! / s - 0.5), c1);
      if (hi >= lo) fill(r - r0, lo - c0, hi - c0, 1);
    }
  }
  const centre = whole.slice();
  // Every square an edge passes through is not whole; an edge along a
  // square's side does not pass through it (the core's `squares_by`, the
  // real-Mac review of 2026-11-23: the squares beside a wall on the
  // raster's lines are whole).
  for (let i = 0; i < n; i++) {
    const ax = rel[2 * i]!;
    const ay = rel[2 * i + 1]!;
    const j = (i + 1) % n;
    const bx = rel[2 * j]!;
    const by = rel[2 * j + 1]!;
    const ra0 = Math.max(Math.floor(Math.min(ay, by) / s - 1 + INSIDE) + 1, r0);
    const ra1 = Math.min(Math.ceil(Math.max(ay, by) / s - INSIDE) - 1, r1);
    for (let r = ra0; r <= ra1; r++) {
      const band = xInBand(ax, ay, bx, by, r * s, (r + 1) * s);
      if (!band) continue;
      const lo = Math.max(Math.floor(band[0] / s - 1 + INSIDE) + 1, c0);
      const hi = Math.min(Math.ceil(band[1] / s - INSIDE) - 1, c1);
      if (hi >= lo) fill(r - r0, lo - c0, hi - c0, 0);
    }
  }
  const ox = reach.ox - ra.x;
  const oy = reach.oy - ra.y;
  // The range: a square whose four corners lie in the disc; a centre in it.
  const rad = reach.range;
  if (rad !== null) {
    for (let r = r0; r <= r1; r++) {
      const ya = r * s;
      const yb = (r + 1) * s;
      const dy = Math.max(Math.abs(ya - oy), Math.abs(yb - oy));
      const row = (r - r0) * cols;
      const cy = (r + 0.5) * s - oy;
      for (let c = c0; c <= c1; c++) if (centre[row + c - c0] && Math.hypot((c + 0.5) * s - ox, cy) > rad) centre[row + c - c0] = 0;
      if (dy > rad) {
        fill(r - r0, 0, cols - 1, 0);
        continue;
      }
      const h = Math.sqrt(rad * rad - dy * dy);
      const lo = Math.ceil((ox - h) / s);
      const hi = Math.floor((ox + h) / s) - 1;
      if (lo > c0) {
        const upto = Math.min(lo - 1, c1);
        if (upto >= c0) fill(r - r0, 0, upto - c0, 0);
      }
      if (hi < c1) {
        const from = Math.max(hi + 1, c0);
        if (from <= c1) fill(r - r0, from - c0, cols - 1, 0);
      }
    }
  }
  // The cone: every corner inside it, neither side through the square,
  // the centre not in it; a square's centre inside it.
  if (reach.angle < 360) {
    const half = (Math.max(reach.angle, 0) * PI) / 180 / 2;
    const mid = (reach.facing * PI) / 180;
    const inside = (px: number, py: number): boolean => Math.abs(remEuclid(Math.atan2(py - oy, px - ox) - mid + PI, 2 * PI) - PI) <= half;
    const sides = [mid - half, mid + half].map((t) => [Math.cos(t), Math.sin(t)] as const);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const xa = (c + c0) * s;
        const ya = (r + r0) * s;
        if (centre[i] && !inside(xa + s / 2, ya + s / 2)) centre[i] = 0;
        if (!whole[i]) continue;
        const xb = xa + s;
        const yb = ya + s;
        const cs = [xa, ya, xb, ya, xb, yb, xa, yb];
        const centreIn = ox >= xa && ox <= xb && oy >= ya && oy <= yb;
        let crossed = false;
        for (const [dx, dy] of sides) {
          for (let k = 0; k < 4 && !crossed; k++) {
            const px = cs[2 * k]!;
            const py = cs[2 * k + 1]!;
            const ex = cs[(2 * k + 2) % 8]! - px;
            const ey = cs[(2 * k + 3) % 8]! - py;
            const den = dx * ey - dy * ex;
            if (Math.abs(den) < 1e-12) continue;
            const pox = px - ox;
            const poy = py - oy;
            const t = (pox * ey - poy * ex) / den;
            const u = (pox * dy - poy * dx) / den;
            if (t >= 0 && u >= -1e-12 && u <= 1 + 1e-12) crossed = true;
          }
        }
        let allIn = true;
        for (let k = 0; k < 4 && allIn; k++) allIn = inside(cs[2 * k]!, cs[2 * k + 1]!);
        if (centreIn || crossed || !allIn) whole[i] = 0;
      }
  }
  return { r0, c0, cols, rows, whole, centre };
}

/** A token's vision as the core reads it (`board_vision::vision_of`), its
 *  range in board units by `scale`; null when it sees nothing (a vision it
 *  cannot read, a range of 0). `has` says whether the token has the key. */
export function reachOf(has: boolean, v: unknown, scale: number): { range: number | null; angle: number; facing: number } | null {
  if (!has) return { range: null, angle: 360, facing: 0 };
  if (!isRecord(v)) return null;
  let range: number | null = null;
  if (v["range"] !== undefined && v["range"] !== null) {
    if (!finite(v["range"]) || v["range"] < 0) return null;
    range = v["range"] * scale;
  }
  let angle = 360;
  if (v["angle"] !== undefined && v["angle"] !== null) {
    if (!finite(v["angle"]) || v["angle"] <= 0) return null;
    angle = Math.min(v["angle"], 360);
  }
  const facing = finite(v["facing"]) ? v["facing"] : 0;
  if (range !== null && range <= 0) return null;
  return { range, angle, facing };
}

/** Board units per unit of the grid's measure (`board_vision::scale_of`):
 *  a stretched cell counts as the geometric mean of its two sides,
 *  `sqrt(size · sizeY)` (*chosen in the code*: a range is a circle, and the
 *  mean keeps the cell's area); `sizeY` read as `scene.ts` reads it. */
export function scaleOf(scene: unknown): number {
  const g = isRecord(scene) ? scene["grid"] : undefined;
  const num = (k: string): number | null => (isRecord(g) && finite(g[k]) && g[k] > 0 ? g[k] : null);
  const size = num("size");
  const distance = num("distance");
  if (size === null || distance === null || !isRecord(g)) return 1;
  const raw = g["sizeY"];
  const y = finite(raw) ? Math.min(4000, Math.max(4, raw)) : size;
  const cell = Math.abs(y - size) <= 0.001 ? size : Math.sqrt(size * y);
  return cell / distance;
}

/** The box a sight is swept in: the scene's a unit larger, cut to the
 *  range's (`bbox_of`). */
function bboxOf(rect: Rect, ox: number, oy: number, range: number | null): Rect {
  const b: Rect = [rect[0] - 1, rect[1] - 1, rect[2] + 1, rect[3] + 1];
  if (range === null) return b;
  const e = range + 2;
  return [Math.max(b[0], ox - e), Math.max(b[1], oy - e), Math.min(b[2], ox + e), Math.min(b[3], oy + e)];
}

/** A token as the outline reads it: its box on the board, and its vision
 *  (`has`: whether it has the key at all). */
export type SightToken = { id: string; rect: Rect; has: boolean; vision: unknown };

/** What the outline of a scene is made of. */
export type OutlineIn = {
  rect: Rect;
  /** The scene group's corner (its walls are relative to it). */
  origin: [number, number];
  /** Its `verso.scene`. */
  scene: unknown;
  /** The doors as played: wall id → open (absent: as the file starts it). */
  open: ReadonlyMap<string, boolean>;
  tokens: readonly SightToken[];
  /** The players' served sight: one byte a square of `raster`. */
  sight: Uint8Array;
  raster: Raster;
};

/** The smooth shapes of the players' sight, the tokens they are of, and the
 *  served squares no shape holds (null when none). */
export type Outline = { regions: Region[]; tokens: string[]; residual: Uint8Array | null };

const kept = new WeakMap<object, { key: string; walls: SightWalls }>();
/** The sights swept of a scene's walls, by place, vision and the doors open
 *  (a token not moved, nothing changed: not swept again). */
const swept = new WeakMap<SightWalls, Map<string, { poly: Float64Array; patch: Patch | null }>>();
/** How many sights a scene's walls keep. */
const SWEPT_KEPT = 64;

/** A scene's walls, read again only when the scene's object or box changes. */
function keptWalls(rect: Rect, origin: [number, number], scene: unknown): SightWalls {
  const key = `${rect.join(",")}|${origin.join(",")}`;
  if (!isRecord(scene)) return wallsFrom(rect, origin, scene);
  const k = kept.get(scene);
  if (k && k.key === key) return k.walls;
  const walls = wallsFrom(rect, origin, scene);
  kept.set(scene, { key, walls });
  return walls;
}

/** How many of a token's squares may fall outside the served sight and it
 *  still be the players' (the last bit of a float on an edge). */
const slackOf = (count: number): number => Math.max(2, Math.floor(count / 200));

/** Whether a scene's light lets a token see its whole line of sight, no
 *  range (`verso.scene.light` absent, `daylight` or `dim`; the core's
 *  `lit_sight`, the maintainer's daylight rule of 2026-11-21: by day only a
 *  wall hides). In the dark a token's range still bounds what is unlit. */
export function seesByDay(scene: unknown): boolean {
  const l = isRecord(scene) ? scene["light"] : undefined;
  return l === undefined || l === null || l === "daylight" || l === "dim";
}

/** The players' sight of a scene drawn smooth: each token's sight swept as
 *  the core sweeps it; a token whose squares lie in the served sight is the
 *  players' and its shape kept; the served squares no kept shape holds are
 *  the residual. */
export function outlineOf(i: OutlineIn): Outline {
  const ra = i.raster;
  const total = ra.cols * ra.rows;
  const walls = keptWalls(i.rect, i.origin, i.scene);
  const open = (d: number): boolean => {
    const door = walls.doors[d];
    return door ? (i.open.get(door.id) ?? door.open) : false;
  };
  const scale = scaleOf(i.scene);
  const opened = walls.doors.flatMap((d, k) => (open(k) ? [k] : [])).join(",");
  let mine = swept.get(walls);
  if (!mine) swept.set(walls, (mine = new Map()));
  const rk = `${ra.x},${ra.y},${ra.step},${ra.cols},${ra.rows}`;
  const covers = new Uint8Array(total);
  const regions: Region[] = [];
  const tokens: string[] = [];
  const day = seesByDay(i.scene);
  for (const t of i.tokens) {
    const r = reachOf(t.has, t.vision, scale);
    if (!r || r.angle <= 0) continue;
    const v = day ? { ...r, range: null } : r;
    const ox = (t.rect[0] + t.rect[2]) / 2;
    const oy = (t.rect[1] + t.rect[3]) / 2;
    const key = `${ox},${oy},${v.range},${v.angle},${v.facing}|${opened}|${rk}`;
    let got = mine.get(key);
    if (got) mine.delete(key);
    else {
      const poly = sweep(walls, ox, oy, bboxOf(walls.rect, ox, oy, v.range), open);
      got = { poly, patch: squaresIn(poly, ra, { ox, oy, ...v }) };
      if (mine.size >= SWEPT_KEPT) mine.delete(mine.keys().next().value as string);
    }
    mine.set(key, got);
    const { poly, patch: p } = got;
    if (!p) continue;
    let count = 0;
    let out = 0;
    for (let r = 0; r < p.rows; r++)
      for (let c = 0; c < p.cols; c++) {
        if (!p.whole[r * p.cols + c]) continue;
        count++;
        if (!i.sight[(r + p.r0) * ra.cols + c + p.c0]) out++;
      }
    if (count === 0 || out > slackOf(count)) continue;
    regions.push({ poly, o: [ox, oy], ...v });
    tokens.push(t.id);
    for (let r = 0; r < p.rows; r++) {
      const at = (r + p.r0) * ra.cols + p.c0;
      for (let c = 0; c < p.cols; c++) if (p.centre[r * p.cols + c]) covers[at + c] = 1;
    }
  }
  let residual: Uint8Array | null = null;
  for (let k = 0; k < total; k++)
    if (i.sight[k] && !covers[k]) {
      residual ??= new Uint8Array(total);
      residual[k] = 1;
    }
  return { regions, tokens, residual };
}

/** The window's own sweep of a scene's sight as the edge draws it
 *  (`sightEdge.ts`, the game master's token view and solo play): the
 *  shapes of `tokens` whose squares lie in `sight` (the squares answered),
 *  in the raster's squares. Empty when none is the answer's. */
export function edgeShapesOf(i: OutlineIn): { poly: Float64Array; o: [number, number]; range: number | null; angle: number; facing: number }[] {
  const ra = i.raster;
  const s = ra.step;
  return outlineOf(i).regions.map((r) => {
    const poly = new Float64Array(r.poly.length);
    for (let k = 0; k < r.poly.length; k += 2) {
      poly[k] = (r.poly[k]! - ra.x) / s;
      poly[k + 1] = (r.poly[k + 1]! - ra.y) / s;
    }
    return { poly, o: [(r.o[0] - ra.x) / s, (r.o[1] - ra.y) / s], range: r.range === null ? null : r.range / s, angle: r.angle, facing: r.facing };
  });
}
