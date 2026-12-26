// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The edge of a viewer's squares drawn soft (the maintainer, 2026-11-18:
// "o raio de visão está todo quadriculado, tem opção de ser mais suave?").
// Pure: numbers in, pixels out. What is served is unchanged — the squares,
// the tiles blanked under them by the server; only how their edge is drawn:
//
// - each kind's squares (covered; explored) are blurred, both sides, by a
//   bell about a square wide (`SIGMA`), and the blur read
//   through a soft step from `LOW` to `HIGH`: the edge then runs along the
//   middle of a staircase of squares, not round its corners (2026-11-18:
//   the round edge of a token's sight showed its steps in the Torre under
//   the earlier feather of half a square — a straight edge was soft, a
//   round one stepped; the steps now move by a twentieth of a square). Every
//   pixel of a served square of the kind, and the pixel round it (what a
//   smooth scale mixes in), stays exactly as opaque as before: the fade
//   falls on the side in sight only, it may shade a little of what is clear
//   (at most two squares from it), never lighten what is covered;
// - a square's pixels depend only on the 5 × 5 squares round it: away from
//   any edge a square is one value (filled, or left clear), and on an edge
//   its pixels are looked up by the pattern of its neighbours, worked out
//   once per pattern and kept (`patches`). The cost is the edge's, not the
//   scene's: no pass over the picture beyond writing it.
//
// The picture has one pixel more on each side, a copy of its edge, so that
// smoothing never mixes in the transparent outside (drawn with `drawMask`).

/** The bell's width (its sigma) in squares, and the soft step the blur is
 *  read through: under `LOW` clear, over `HIGH` as the kind. */
const SIGMA = 1;
const LOW = 0.02;
const HIGH = 0.3;
/** The squares round a square its pixels depend on, each side. */
const RING = 2;
const SIDE = 2 * RING + 1;

/** One pattern's pixels, per `k`: 0…255, `k × k`, row by row. */
const patches = new Map<number, Map<number, Uint8Array>>();
/** Patterns kept at most per `k` (a few thousand in practice). */
const MOST = 1 << 16;

/** Per `k`: how much of the bell round pixel `x` (of a square's `k`) falls
 *  on the square `dx` squares across (`x * 5 + dx + 2`), the bell cut at
 *  two squares (what the 5 × 5 pattern holds). */
const shares = new Map<number, Float64Array>();
function sharesOf(k: number): Float64Array {
  const kept = shares.get(k);
  if (kept) return kept;
  const reach = RING * k;
  const s = SIGMA * k;
  const w: number[] = [];
  let sum = 0;
  for (let i = -reach; i <= reach; i++) {
    const v = Math.exp(-(i * i) / (2 * s * s));
    w.push(v);
    sum += v;
  }
  const out = new Float64Array(k * SIDE);
  for (let x = 0; x < k; x++)
    for (let i = -reach; i <= reach; i++) {
      const dx = Math.floor((x + i) / k);
      if (dx >= -RING && dx <= RING) out[x * SIDE + dx + RING]! += w[i + reach]! / sum;
    }
  shares.set(k, out);
  return out;
}

/** The pixels of a square whose 5 × 5 neighbourhood is `bits` (bit
 *  `(dx + 2) * 5 + (dy + 2)` set: the square at (dx, dy) is on). */
export function patchOf(bits: number, k: number): Uint8Array {
  let byK = patches.get(k);
  if (!byK) patches.set(k, (byK = new Map()));
  const kept = byK.get(bits);
  if (kept) return kept;
  const on = (dx: number, dy: number): boolean => ((bits >> ((dx + RING) * SIDE + dy + RING)) & 1) === 1;
  const sq = (u: number): number => Math.floor(u / k);
  const share = sharesOf(k);
  const out = new Uint8Array(k * k);
  for (let y = 0; y < k; y++)
    for (let x = 0; x < k; x++) {
      // A pixel next to a square of the kind (and one in it) stays as the kind.
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (on(sq(x + dx), sq(y + dy))) { near = true; break; }
      if (near) {
        out[y * k + x] = 255;
        continue;
      }
      let b = 0;
      for (let dx = -RING; dx <= RING; dx++) for (let dy = -RING; dy <= RING; dy++) if (on(dx, dy)) b += share[x * SIDE + dx + RING]! * share[y * SIDE + dy + RING]!;
      const u = Math.min(1, Math.max(0, (b - LOW) / (HIGH - LOW)));
      out[y * k + x] = Math.round(255 * u * u * (3 - 2 * u));
    }
  if (byK.size >= MOST) byK.clear();
  byK.set(bits, out);
  return out;
}

/** Per square: whether it lies within two squares of a change of `on` (a
 *  square away from every change is one value, its pixels uniform). */
function nearEdge(cols: number, rows: number, on: Uint8Array): Uint8Array {
  const edge = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const i = r * cols + q;
      const v = on[i];
      if (q + 1 < cols && on[i + 1] !== v) edge[i] = edge[i + 1] = 1;
      if (r + 1 < rows && on[i + cols] !== v) edge[i] = edge[i + cols] = 1;
    }
  // Grown by two squares, across then down.
  const tmp = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const o = r * cols;
    for (let q = 0; q < cols; q++) {
      if (!edge[o + q]) continue;
      for (let d = Math.max(0, q - RING); d <= Math.min(cols - 1, q + RING); d++) tmp[o + d] = 1;
    }
  }
  const near = new Uint8Array(cols * rows);
  for (let q = 0; q < cols; q++)
    for (let r = 0; r < rows; r++) {
      if (!tmp[r * cols + q]) continue;
      for (let d = Math.max(0, r - RING); d <= Math.min(rows - 1, r + RING); d++) near[d * cols + q] = 1;
    }
  return near;
}

/** Per square, the five squares from two above to two below it as bits
 *  (past the scene's edge a square is the edge's own: no feather along the
 *  scene's frame). */
function columnsOf(cols: number, rows: number, on: Uint8Array): Uint8Array {
  const out = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let dy = -RING; dy <= RING; dy++) {
      const from = Math.min(rows - 1, Math.max(0, r + dy)) * cols;
      const bit = 1 << (dy + RING);
      const to = r * cols;
      for (let q = 0; q < cols; q++) if (on[from + q]) out[to + q]! |= bit;
    }
  return out;
}

/** The 5 × 5 pattern round (q, r), from its columns. */
function patternAt(cols: number, colsOf: Uint8Array, q: number, r: number): number {
  const o = r * cols;
  let bits = 0;
  for (let dx = -RING; dx <= RING; dx++) bits |= colsOf[o + Math.min(cols - 1, Math.max(0, q + dx))]! << ((dx + RING) * SIDE);
  return bits;
}

/** The fog's colour (fogDraw.ts `FOG`). */
const RGB = [28, 30, 40] as const;
/** Explored: an even half shade, no hatch (the maintainer, 2026-11-19:
 *  "fazer tudo ficar ruim de enxergar e ter essas linhas diagonais"). The
 *  map under it still reads; it is told from what is unseen (solid) and
 *  from what is in sight (clear) by how dark it is, not by colour. */
export const DIM = 128;

/** How opaque each kind is drawn, covered and explored (0…255; clear is
 *  clear). A viewer's own squares are `SOLID`: a player's, and the game
 *  master's token view in fog mode ("como se eu estivesse controlando o
 *  token selecionado"). His other views are translucent, the map read
 *  through them (the maintainer, 2026-11-19): fog mode with no token, the
 *  players' fog (`SHADE`); a token picked with fog mode off, how far it
 *  sees (`REACH`, one shade outside its sight). */
export type Look = { covered: number; explored: number };
export const SOLID: Look = { covered: 255, explored: DIM };
export const SHADE: Look = { covered: 153, explored: 77 };
export const REACH: Look = { covered: 102, explored: 102 };

/** A pixel as the picture's 32 bits hold it (bytes R, G, B, A in memory). */
const LITTLE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const px = (a: number): number => (a === 0 ? 0 : LITTLE ? ((a << 24) | (RGB[2] << 16) | (RGB[1] << 8) | RGB[0]) >>> 0 : ((RGB[0] << 24) | (RGB[1] << 16) | (RGB[2] << 8) | a) >>> 0);
export const PX = Array.from({ length: 256 }, (_, a) => px(a));

/** A viewer's picture: RGBA of `(cols·k + 2) × (rows·k + 2)` pixels, its
 *  edge copied one pixel out. `layer` per square: 0 clear, 1 covered, 2
 *  explored (vision.ts `CLEAR`, `COVERED`, `EXPLORED`), each drawn as
 *  `look` says (by default covered solid, explored an even shade, `DIM`,
 *  the map readable under it); each edge soft on its clear side. */
export function softPixels(cols: number, rows: number, layer: Uint8Array, k: number, look: Look = SOLID): { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> } {
  const n = cols * rows;
  const cov = new Uint8Array(n);
  const exp = new Uint8Array(n);
  let explored = false;
  for (let i = 0; i < n; i++) {
    const v = layer[i];
    if (v === 1) cov[i] = 1;
    else if (v === 2) {
      exp[i] = 1;
      explored = true;
    }
  }
  const nc = nearEdge(cols, rows, cov);
  const ne = explored ? nearEdge(cols, rows, exp) : null;
  const vc = columnsOf(cols, rows, cov);
  const ve = explored ? columnsOf(cols, rows, exp) : null;
  const PW = cols * k + 2;
  const PH = rows * k + 2;
  const data = new Uint8ClampedArray(PW * PH * 4);
  const out = new Uint32Array(data.buffer);
  const C = look.covered;
  const E = look.explored;
  const solid = PX[C]!;
  const dim = PX[E]!;
  for (let r = 0; r < rows; r++) {
    const base = (r * k + 1) * PW + 1;
    let q = 0;
    while (q < cols) {
      const i = r * cols + q;
      if (nc[i] !== 1 && (ne === null || ne[i] !== 1)) {
        // A run of squares away from every edge, of one value: written a
        // pixel row at a time (solid, the explored shade, or left clear).
        const kind = cov[i] ? 1 : exp[i] ? 2 : 0;
        let end = q + 1;
        while (end < cols) {
          const j = r * cols + end;
          if (nc[j] === 1 || (ne !== null && ne[j] === 1) || (cov[j] ? 1 : exp[j] ? 2 : 0) !== kind) break;
          end++;
        }
        if (kind === 1) for (let y = 0; y < k; y++) out.fill(solid, base + y * PW + q * k, base + y * PW + end * k);
        else if (kind === 2) for (let y = 0; y < k; y++) out.fill(dim, base + y * PW + q * k, base + y * PW + end * k);
        q = end;
        continue;
      }
      const pc = nc[i] === 1 ? patchOf(patternAt(cols, vc, q, r), k) : null;
      const pe = ne !== null && ne[i] === 1 ? patchOf(patternAt(cols, ve!, q, r), k) : null;
      const c0 = cov[i] ? 255 : 0;
      const e0 = exp[i] ? 255 : 0;
      for (let y = 0, at = base + q * k, j = 0; y < k; y++, at += PW)
        for (let x = 0; x < k; x++, j++) {
          const cv = pc ? pc[j]! : c0;
          const a = C === 255 ? cv : ((cv * C + 127) / 255) | 0;
          const ev = pe ? pe[j]! : e0;
          const d = ev === 0 ? 0 : ((ev * E + 127) / 255) | 0;
          out[at + x] = PX[a > d ? a : d]!;
        }
      q++;
    }
  }
  padEdge(out, PW, PH);
  return { width: PW, height: PH, data };
}

/** The picture's edge copied one pixel out: the columns, then the rows
 *  (corners too). */
export function padEdge(out: Uint32Array, PW: number, PH: number): void {
  for (let y = 1; y < PH - 1; y++) {
    out[y * PW] = out[y * PW + 1]!;
    out[y * PW + PW - 1] = out[y * PW + PW - 2]!;
  }
  out.copyWithin(0, PW, 2 * PW);
  out.copyWithin((PH - 1) * PW, (PH - 2) * PW, (PH - 1) * PW);
}
