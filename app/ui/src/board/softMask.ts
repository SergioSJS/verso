// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The edge of a viewer's squares drawn soft (the maintainer, 2026-11-18:
// "o raio de visão está todo quadriculado, tem opção de ser mais suave?").
// Pure: numbers in, pixels out. What is served is unchanged — the squares,
// the tiles blanked under them by the server; only how their edge is drawn:
//
// - each kind's squares (covered; explored) are grown by `GROW` pixels and
//   then blurred by a tent of `BLUR` pixels each side, `GROW > BLUR`: every
//   pixel of a served square, and the pixel round it, stays exactly as
//   opaque as before (the picture is then scaled up smoothly, and a scaled
//   pixel mixes at most its neighbours within one). The feather falls on
//   the side in sight only, about one fine square wide: it may shade a
//   little of what is clear, never lighten what is covered;
// - a square's pixels depend only on the 5 × 5 squares round it: away from
//   any edge a square is one value (filled, or left clear), and on an edge
//   its pixels are looked up by the pattern of its neighbours, worked out
//   once per pattern and kept (`patches`). The cost is the edge's, not the
//   scene's: no pass over the picture beyond writing it.
//
// The picture has one pixel more on each side, a copy of its edge, so that
// smoothing never mixes in the transparent outside (drawn with `drawMask`).

/** Pixels each kind's squares are grown by, and blurred by, per pixels a
 *  square gets (`k`: 4, or 2 on a very large scene). */
const GROW: Record<number, number> = { 4: 3, 2: 2, 1: 1 };
const BLUR: Record<number, number> = { 4: 2, 2: 1, 1: 0 };
/** The squares round a square its pixels depend on, each side. */
const RING = 2;
const SIDE = 2 * RING + 1;

/** One pattern's pixels, per `k`: 0…255, `k × k`, row by row. */
const patches = new Map<number, Map<number, Uint8Array>>();
/** Patterns kept at most per `k` (a few thousand in practice). */
const MOST = 1 << 16;

function tent(r: number): number[] {
  const w: number[] = [];
  for (let i = -r; i <= r; i++) w.push(r + 1 - Math.abs(i));
  return w;
}

/** The pixels of a square whose 5 × 5 neighbourhood is `bits` (bit
 *  `(dx + 2) * 5 + (dy + 2)` set: the square at (dx, dy) is on). */
export function patchOf(bits: number, k: number): Uint8Array {
  let byK = patches.get(k);
  if (!byK) patches.set(k, (byK = new Map()));
  const kept = byK.get(bits);
  if (kept) return kept;
  const g = GROW[k] ?? 1;
  const b = BLUR[k] ?? 0;
  const on = (dx: number, dy: number): boolean => ((bits >> ((dx + RING) * SIDE + dy + RING)) & 1) === 1;
  const sq = (u: number): number => Math.floor(u / k);
  // Grown: a pixel is on when any on square lies within `g` pixels of it.
  const n = k + 2 * b;
  const grown = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) {
    const py = y - b;
    const y0 = sq(py - g);
    const y1 = sq(py + g);
    for (let x = 0; x < n; x++) {
      const px = x - b;
      const x0 = sq(px - g);
      const x1 = sq(px + g);
      let hit = 0;
      for (let dy = y0; dy <= y1 && !hit; dy++) for (let dx = x0; dx <= x1; dx++) if (on(dx, dy)) { hit = 1; break; }
      grown[y * n + x] = hit;
    }
  }
  // Blurred by a tent, across then down; every weight an integer, so all on
  // is exactly 255.
  const w = tent(b);
  const sum = w.reduce((p, q) => p + q, 0);
  const across = new Uint32Array(n * k);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < k; x++) {
      let s = 0;
      for (let i = 0; i < w.length; i++) s += w[i]! * grown[y * n + x + i]!;
      across[y * k + x] = s;
    }
  const out = new Uint8Array(k * k);
  for (let y = 0; y < k; y++)
    for (let x = 0; x < k; x++) {
      let s = 0;
      for (let i = 0; i < w.length; i++) s += w[i]! * across[(y + i) * k + x]!;
      out[y * k + x] = Math.round((255 * s) / (sum * sum));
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
/** Explored: half transparent, and a diagonal hatch every `k` pixels. */
const DIM = 120;
const HATCH = 235;

/** A pixel as the picture's 32 bits hold it (bytes R, G, B, A in memory). */
const LITTLE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const px = (a: number): number => (a === 0 ? 0 : LITTLE ? ((a << 24) | (RGB[2] << 16) | (RGB[1] << 8) | RGB[0]) >>> 0 : ((RGB[0] << 24) | (RGB[1] << 16) | (RGB[2] << 8) | a) >>> 0);
const PX = Array.from({ length: 256 }, (_, a) => px(a));

/** A viewer's picture: RGBA of `(cols·k + 2) × (rows·k + 2)` pixels, its
 *  edge copied one pixel out. `layer` per square: 0 clear, 1 covered, 2
 *  explored (vision.ts `CLEAR`, `COVERED`, `EXPLORED`). Covered is solid;
 *  explored dimmed with a diagonal hatch (not by colour alone); each edge
 *  soft on its clear side. */
export function softPixels(cols: number, rows: number, layer: Uint8Array, k: number): { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> } {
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
  // An explored square's pixels: the hatch runs every k pixels, a square's
  // side, so each pixel row of explored squares is one pattern.
  const W = cols * k;
  const hatchRows: Uint32Array[] = [];
  for (let y = 0; y < k; y++) {
    const row = new Uint32Array(W);
    for (let x = 0; x < W; x++) row[x] = PX[(x + y) % k === 0 ? HATCH : DIM]!;
    hatchRows.push(row);
  }
  const solid = PX[255]!;
  for (let r = 0; r < rows; r++) {
    const base = (r * k + 1) * PW + 1;
    let q = 0;
    while (q < cols) {
      const i = r * cols + q;
      if (nc[i] !== 1 && (ne === null || ne[i] !== 1)) {
        // A run of squares away from every edge, of one value: written a
        // pixel row at a time (solid, the explored rows, or left clear).
        const kind = cov[i] ? 1 : exp[i] ? 2 : 0;
        let end = q + 1;
        while (end < cols) {
          const j = r * cols + end;
          if (nc[j] === 1 || (ne !== null && ne[j] === 1) || (cov[j] ? 1 : exp[j] ? 2 : 0) !== kind) break;
          end++;
        }
        if (kind === 1) for (let y = 0; y < k; y++) out.fill(solid, base + y * PW + q * k, base + y * PW + end * k);
        else if (kind === 2) for (let y = 0; y < k; y++) out.set(hatchRows[y]!.subarray(q * k, end * k), base + y * PW + q * k);
        q = end;
        continue;
      }
      const pc = nc[i] === 1 ? patchOf(patternAt(cols, vc, q, r), k) : null;
      const pe = ne !== null && ne[i] === 1 ? patchOf(patternAt(cols, ve!, q, r), k) : null;
      const c0 = cov[i] ? 255 : 0;
      const e0 = exp[i] ? 255 : 0;
      for (let y = 0, at = base + q * k, j = 0; y < k; y++, at += PW)
        for (let x = 0; x < k; x++, j++) {
          const a = pc ? pc[j]! : c0;
          const ev = pe ? pe[j]! : e0;
          const d = ev === 0 ? 0 : ((ev * ((x + y) % k === 0 ? HATCH : DIM) + 127) / 255) | 0;
          out[at + x] = PX[a > d ? a : d]!;
        }
      q++;
    }
  }
  // The edge copied one pixel out: the columns, then the rows (corners too).
  for (let y = 1; y < PH - 1; y++) {
    out[y * PW] = out[y * PW + 1]!;
    out[y * PW + PW - 1] = out[y * PW + PW - 2]!;
  }
  out.copyWithin(0, PW, 2 * PW);
  out.copyWithin((PH - 1) * PW, (PH - 2) * PW, (PH - 1) * PW);
  return { width: PW, height: PH, data };
}
