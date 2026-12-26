// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* Guessing a scene map's grid from its picture (the grid aligner, the
 * maintainer's decisions of 2026-11-19 A2/A8/A9/A10/A11; the design memo
 * `grid-align-2026-11-19.md` §3). A port of the memo's own bench, which was
 * measured and accepted; no code of any other program (ADR 0009, the memo's
 * preamble). Pure: no DOM, no IO. The worker (`gridDetectWorker.ts`) gives it
 * the reduced picture and a reader of full-resolution rectangles.
 *
 *   1. Sobel gradients of the reduced picture (≤ 2048 px).
 *   2. Six oriented projections (0°, 30° … 150°): the response
 *      along the normal minus the one along the tangent, clipped at 4× the
 *      mean gradient, summed per line and divided by its length.
 *   3. Per angle: detrend, autocorrelation, each lag scored by its weakest
 *      harmonic (L, 2L, 3L); the smallest lag within 0.6 of the best wins.
 *   4. The type by the angles that agree: square 0° + 90° (each its own
 *      period: a stretched grid has two, A11), pointy hex 0° + 60° + 120°,
 *      flat hex 30° + 90° + 150°. Below 0.10: no grid.
 *   5. No grid at 0°: a turned one (a crooked scan, 0.3° to 5°), from the
 *      strongest edge angle. Still none: up to four full-resolution windows of 2048² where the
 *      straight-edge energy is highest (thin, faint lines average away).
 *   6. Refined at full resolution, read in strips of 512 rows: line
 *      centroids and weighted least squares (¼ → ⅛ → 1/16 cell), in eight
 *      bands across the lines, so a residual turn is measured too (the
 *      phase drifting from band to band). Hex: the origin is the one of six
 *      candidates with the most edge at the predicted vertices.
 *   7. Support: the share of predicted lines lying on a line of the map.
 *
 * Coordinates are the picture's pixels, x right, y down; a pixel spans
 * [i, i + 1). `angle` is in degrees, turning +x toward +y. A square grid's
 * `origin` is a corner of a cell, a hex grid's a centre (as `scene.ts`). */

export type GridKind = "square" | "hex-pointy" | "hex-flat";

/** A picture's pixels: RGBA (alpha laid over black) or grey. */
export type Picture = { w: number; h: number; data: Uint8Array | Uint8ClampedArray; channels: 1 | 4 };

/** The pixels of the rectangle (x, y, w, h) of the full-resolution picture. */
export type ReadRect = (x: number, y: number, w: number, h: number) => Picture | Promise<Picture>;

/** A grid in the picture's pixels. */
export type GridIn = { type: GridKind; cellX: number; cellY: number; angle: number; origin: readonly [number, number] };

export type Ms = Record<string, number>;

export type Found = {
  type: GridKind;
  cellX: number;
  cellY: number;
  angle: number;
  origin: [number, number];
  /** The live support's share (0..1) of the found grid ([`support`]): the figure the strip shows. */
  support: number;
  /** The bench's support at full resolution (0..1); the reduced picture's
   *  figure is lower for a faint grid of 1 px lines. */
  lineSupport: number;
  /** "hint": no grid was seen in the analysis, but a hint's cell size was
   *  confirmed on the full-resolution lines. */
  path: "whole" | "windows" | "hint";
  /** The index of the hint (as given) the found cell agrees with, within 2 %. */
  hint?: number;
  /** True when the full-resolution refinement was not made (no reader, or
   *  the budget was spent): the grid is the reduced picture's. */
  coarse?: boolean;
  ms: Ms;
};
export type Detected = Found | { type: "none"; ms: Ms; timedOut?: boolean; cancelled?: boolean };

/** A cell size the caller expects, in the picture's pixels: the file name's
 *  (strong) or the picture size's (weak). */
export type GridHint = { cellX: number; cellY?: number; from: "name" | "size" };

export type DetectInput = {
  /** The reduced picture (≤ 2048 px on its longest side). */
  small: Picture;
  /** The size of what `read` reads (the picture, or its copy at 8192 px). */
  fullW: number;
  fullH: number;
  /** The picture's own size, when `read` reads a smaller copy of it. */
  imageW?: number;
  imageH?: number;
  /** Full-resolution rectangles; null: the reduced picture only (or it is the picture). */
  read: ReadRect | null;
};

export type DetectOptions = {
  budgetMs?: number;
  hints?: readonly GridHint[];
  /** Look for a turn of 0.1° to 5° (default true). */
  rotation?: boolean;
  /** Look again in full-resolution windows when nothing is found (default true). */
  windows?: boolean;
  signal?: { readonly aborted: boolean };
  now?: () => number;
};

/** The gradients of the reduced picture kept for [`support`]: quantized to
 *  a byte each (the response is clipped at `capQ` anyway). */
export type Edges = { w: number; h: number; sx: number; sy: number; gx: Int8Array; gy: Int8Array; capQ: number };

export type Support = { hit: number; lines: number; share: number };

export type Detection = { result: Detected; edges: Edges };

const ANGLES = [0, 30, 60, 90, 120, 150];
const NONE = 0.1;
/** A square grid's two periods may differ this much (a stretched scan, A11).
 *  Looser (1.15 was tried) found false grids of two near periods of the art. */
const STRETCH = 1.06;
/** Past it, up to this (a map stretched a third, 80 × 60: the real-server
 *  round of 2026-11-20, F6) only when both periods are strong ([`WIDE_S`])
 *  and the grid found then lies on the map's lines at full resolution
 *  ([`WIDE_LINES`]): a false grid of two periods of the art does not. */
const WIDE = 1.6;
const WIDE_S = 0.3;
const WIDE_LINES = 0.5;
/** A residual turn measured by the refinement, larger than this (degrees),
 *  is refined again at it, at most [`TURN_PASSES`] times in all. */
const TURN_AGAIN = 0.1;
const TURN_PASSES = 3;
/** The hex angles must agree within this (the bench's). */
const AGREE = 1.04;
/** The clip of a full-resolution central difference (the bench's). */
const LINE_CAP = 40;
const STRIP = 512;
const BANDS = 8;
/** The largest turn looked for (degrees). */
const ROT_MAX = 5;
/** A reported turn smaller than this (degrees) is no turn. */
const ROT_SNAP = 0.01;
/** A family's lines drifting less than this (px) across the picture are not turned. */
const DRIFT_SNAP = 2;
const WINDOW = 2048;
const S3 = Math.sqrt(3);
const RAD = Math.PI / 180;

const realNow = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

// ---------- pictures ----------

/** A picture's grey, alpha laid over black. */
export function greyOf(p: Picture): Float32Array {
  const n = p.w * p.h;
  const out = new Float32Array(n);
  const d = p.data;
  if (p.channels === 1) {
    for (let i = 0; i < n; i++) out[i] = d[i]!;
    return out;
  }
  for (let i = 0, j = 0; i < n; i++, j += 4) out[i] = ((0.299 * d[j]! + 0.587 * d[j + 1]! + 0.114 * d[j + 2]!) * d[j + 3]!) / 255;
  return out;
}

/** A grey picture reduced by a whole factor to ≤ `maxSide` (a box filter):
 *  for Node, where there is no `createImageBitmap`. */
export function reduceGrey(src: Uint8Array | Uint8ClampedArray, W: number, H: number, maxSide = WINDOW): Picture {
  const f = Math.max(1, Math.ceil(Math.max(W, H) / maxSide));
  const w = Math.floor(W / f);
  const h = Math.floor(H / f);
  const acc = new Float32Array(w);
  const out = new Uint8Array(w * h);
  const inv = 1 / (f * f);
  for (let y = 0; y < h; y++) {
    acc.fill(0);
    for (let yy = 0; yy < f; yy++) {
      const row = (y * f + yy) * W;
      for (let x = 0; x < w; x++) {
        let s = 0;
        const base = row + x * f;
        for (let xx = 0; xx < f; xx++) s += src[base + xx]!;
        acc[x]! += s;
      }
    }
    for (let x = 0; x < w; x++) out[y * w + x] = Math.round(acc[x]! * inv);
  }
  return { w, h, data: out, channels: 1 };
}

// ---------- the core pass (the bench's) ----------

type Grads = { gx: Float32Array; gy: Float32Array; w: number; h: number; cap: number };

function sobel(img: Float32Array, w: number, h: number): Grads {
  const gx = new Float32Array(w * h);
  const gy = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const a = img[i - w - 1]!, b = img[i - w]!, c = img[i - w + 1]!, d = img[i - 1]!, f = img[i + 1]!, g = img[i + w - 1]!, hh = img[i + w]!, k = img[i + w + 1]!;
      gx[i] = c + 2 * f + k - a - 2 * d - g;
      gy[i] = g + 2 * hh + k - a - 2 * b - c;
    }
  let m = 0;
  let n = 0;
  for (let i = 0; i < gx.length; i += 7, n++) m += Math.abs(gx[i]!) + Math.abs(gy[i]!);
  return { gx, gy, w, h, cap: n ? (4 * m) / n : 1 };
}

type Prof = { prof: Float64Array; lo: number };

/** Oriented projection: the response along the normal at `deg` minus the
 *  tangential one, clipped, averaged per line. Bin p ↔ c·x + s·y = p + lo. */
function project(G: Grads, deg: number): Prof {
  const { gx, gy, w, h, cap } = G;
  const t = deg * RAD, c = Math.cos(t), s = Math.sin(t);
  const lo = Math.min(0, c * (w - 1)) + Math.min(0, s * (h - 1));
  const hi = Math.max(0, c * (w - 1)) + Math.max(0, s * (h - 1));
  const n = Math.ceil(hi - lo) + 1;
  const sum = new Float64Array(n), cnt = new Float64Array(n);
  for (let y = 1; y < h - 1; y++) {
    const base = s * y - lo;
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gxi = gx[i]!, gyi = gy[i]!;
      let v = Math.abs(gxi * c + gyi * s) - Math.abs(-gxi * s + gyi * c);
      if (v < 0) v = 0;
      else if (v > cap) v = cap;
      const p = Math.round(c * x + base);
      sum[p]! += v;
      cnt[p]!++;
    }
  }
  const prof = new Float64Array(n);
  for (let i = 0; i < n; i++) prof[i] = cnt[i]! > 50 ? sum[i]! / cnt[i]! : 0;
  return { prof, lo };
}

function detrend(p: Float64Array, win: number): Float64Array {
  const n = p.length, out = new Float64Array(n), pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pre[i + 1] = pre[i]! + p[i]!;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - win), b = Math.min(n, i + win + 1);
    out[i] = p[i]! - (pre[b]! - pre[a]!) / (b - a);
  }
  return out;
}

function autocorr(p: Float64Array, minL: number, maxL: number): Float64Array {
  const n = p.length, A = new Float64Array(maxL + 1);
  let e = 0;
  for (let i = 0; i < n; i++) e += p[i]! * p[i]!;
  const norm = e / n || 1;
  for (let L = minL; L <= maxL; L++) {
    let s = 0;
    for (let i = 0; i + L < n; i++) s += p[i]! * p[i + L]!;
    A[L] = s / (n - L) / norm;
  }
  return A;
}

type Period = { L: number; s: number };

/** The fundamental: local maxima scored by their weakest harmonic; the
 *  smallest within 0.6 of the best; parabolic sub-sample. */
function fundamental(A: Float64Array, minL: number, maxL: number): Period {
  const top = A.length - 2;
  const at = (x: number): number | null => {
    const i = Math.round(x);
    if (i + 1 > top) return null;
    return Math.max(A[i - 1]!, A[i]!, A[i + 1]!);
  };
  const harm = (L: number): number => {
    let m = Infinity;
    for (let k = 1; k <= 3; k++) {
      const v = at(k * L);
      if (v === null) break;
      m = Math.min(m, v);
    }
    return m === Infinity ? 0 : m;
  };
  const peaks: [number, number][] = [];
  let best = 0;
  for (let L = minL + 1; L < maxL; L++)
    if (A[L]! > A[L - 1]! && A[L]! >= A[L + 1]! && A[L]! > 0) {
      const hv = harm(L);
      peaks.push([L, hv]);
      best = Math.max(best, hv);
    }
  if (!peaks.length || best <= 0) return { L: 0, s: 0 };
  const [L, hv] = peaks.find(([, q]) => q >= 0.6 * best)!;
  const a = A[L - 1]!, b = A[L]!, c = A[L + 1]!;
  const off = (a - c) / (2 * (a - 2 * b + c) || 1);
  return { L: L + off, s: hv };
}

/** The phase of a comb of period L: a weighted circular mean. */
function fold(p: Float64Array, L: number): number {
  let sx = 0, sy = 0;
  for (let i = 0; i < p.length; i++) {
    const v = p[i]!;
    if (v <= 0) continue;
    const a = (2 * Math.PI * i) / L;
    sx += v * Math.cos(a);
    sy += v * Math.sin(a);
  }
  return ((((Math.atan2(sy, sx) / (2 * Math.PI)) * L) % L) + L) % L;
}

/** Period and phase by line centroids and weighted least squares (the bench's). */
function refine(prof: Float64Array, L: number, phi: number): { per: number; ph: number } {
  const n = prof.length;
  const p = detrend(prof, Math.max(4, Math.round(L)));
  let per = L, ph = phi;
  for (const fracWin of [0.25, 0.12, 0.06]) {
    const half = Math.max(2, per * fracWin);
    const pts: [number, number, number][] = [];
    const k0 = Math.ceil((half - ph) / per), k1 = Math.floor((n - 1 - half - ph) / per);
    for (let k = k0; k <= k1; k++) {
      const c = ph + k * per;
      let sw = 0, sx = 0;
      for (let i = Math.ceil(c - half); i <= Math.floor(c + half); i++) {
        const v = p[i]!;
        if (v > 0) {
          sw += v;
          sx += v * i;
        }
      }
      if (sw > 0) pts.push([k, sx / sw, sw]);
    }
    for (let pass = 0; pass < 2; pass++) {
      let S = 0, Sk = 0, Sx = 0, Skk = 0, Skx = 0;
      for (const [k, x, w] of pts) {
        if (pass && Math.abs(x - (ph + k * per)) > Math.max(1, half / 2)) continue;
        S += w; Sk += w * k; Sx += w * x; Skk += w * k * k; Skx += w * k * x;
      }
      const den = S * Skk - Sk * Sk;
      if (den <= 0) break;
      per = (S * Skx - Sk * Sx) / den;
      ph = (Sx - per * Sk) / S;
    }
  }
  ph = ((ph % per) + per) % per;
  return { per, ph };
}

/** The bench's support: the share of predicted lines whose centroid is within 1.5 px, chance-corrected. */
function lineSupport(prof: Float64Array, per: number, ph: number): number {
  const p = detrend(prof, Math.max(4, Math.round(per)));
  const half = per / 4, tol = 1.5;
  let hit = 0, all = 0;
  for (let c = ph; c < prof.length - half; c += per) {
    if (c < half) continue;
    let sw = 0, sx = 0;
    for (let i = Math.ceil(c - half); i <= Math.floor(c + half); i++)
      if (p[i]! > 0) {
        sw += p[i]!;
        sx += p[i]! * i;
      }
    all++;
    if (sw > 0 && Math.abs(sx / sw - c) <= tol) hit++;
  }
  if (!all) return 0;
  const chance = (2 * tol) / (2 * half);
  return Math.max(0, (hit / all - chance) / (1 - chance));
}

/** The strongest straight-edge angle modulo 30° (a square's and a hex's
 *  edges both repeat so), in (−15°, 15°]: a histogram of the structure
 *  tensor's angle over blocks of 3 × 3, weighted by coherence⁴. Measured on
 *  the synthetic maps it is within about 0.5° of the turn, short of it. */
function edgeAngle(G: Grads): number {
  const { gx, gy, w, h, cap } = G;
  const B = 3, NB = 600;
  const hist = new Float64Array(NB);
  const floor = (cap / 4) ** 2 * B * B * 0.25;
  for (let by = 1; by + B < h - 1; by += B)
    for (let bx = 1; bx + B < w - 1; bx += B) {
      let a = 0, b = 0, c = 0;
      for (let y = by; y < by + B; y++)
        for (let x = bx; x < bx + B; x++) {
          const i = y * w + x, u = gx[i]!, v = gy[i]!;
          a += u * u;
          b += u * v;
          c += v * v;
        }
      const e = a + c;
      if (e < floor) continue;
      const coh = Math.hypot(a - c, 2 * b) / e;
      let th = Math.atan2(2 * b, a - c) / 2 / RAD;
      th = ((th % 30) + 30) % 30;
      hist[Math.floor((th / 30) * NB) % NB]! += coh ** 4;
    }
  let bi = 0, bv = -1;
  for (let i = 0; i < NB; i++) {
    let s = 0;
    for (let k = -5; k <= 5; k++) s += hist[(i + k + NB) % NB]!;
    if (s > bv) {
      bv = s;
      bi = i;
    }
  }
  const d = ((bi + 0.5) / NB) * 30;
  return d > 15 ? d - 30 : d;
}

/** How periodic the picture is at a turn `th`: the best of a square's
 *  (th, th + 90), a pointy hex's (th, th + 60) and a flat hex's (th + 30,
 *  th + 90) weakest-harmonic scores. */
function turnScore(G: Grads, th: number): number {
  const minL = 6, maxL = Math.floor(Math.min(G.w, G.h) / 6);
  const per = [0, 30, 60, 90].map((a) => {
    const { prof } = project(G, a + th);
    const d = detrend(prof, maxL);
    const top = Math.min(Math.floor(d.length / 2), 3 * maxL + 2);
    return fundamental(autocorr(d, minL, top), minL, maxL);
  });
  const pair = (i: number, j: number, lim: number): number => {
    const a = per[i]!, b = per[j]!;
    return Math.min(a.L, b.L) > 0 && Math.max(a.L, b.L) / Math.min(a.L, b.L) < lim ? Math.min(a.s, b.s) : 0;
  };
  return Math.max(pair(0, 3, STRETCH), pair(0, 2, AGREE), pair(1, 3, AGREE));
}

/** The turn of a grid not seen at 0°: the strongest edge angle
 *  ([`edgeAngle`]), then the periodicity tried at it and 0.2° and 0.4°
 *  further from 0 (the estimate falls short), refined by ±0.1°. 0 when
 *  the edges are not turned by 0.3° to 5°, or nothing scores. */
function turnSearch(G: Grads, over: () => boolean): { theta: number; guess: number } {
  const c = edgeAngle(G);
  if (Math.abs(c) < 0.3 || Math.abs(c) > ROT_MAX) return { theta: 0, guess: 0 };
  const sg = Math.sign(c);
  let best = 0, bs = 0;
  const tryAt = (th: number): void => {
    if (over() || Math.abs(th) > ROT_MAX + 0.5) return;
    const s = turnScore(G, th);
    if (s > bs) {
      bs = s;
      best = th;
    }
  };
  for (const k of [0, 0.2, 0.4]) tryAt(c + sg * k);
  // not seen in the reduced picture: the windows are read at the guess
  const guess = c + sg * 0.2;
  if (bs < NONE) return { theta: 0, guess };
  const mid = best;
  tryAt(mid - 0.1);
  tryAt(mid + 0.1);
  return { theta: best, guess };
}

type Cand = { type: GridKind; score: number; Lx: number; Ly: number; wide?: boolean };
type Analysis = { best: Cand; per: Period[]; profs: Prof[]; theta: number };

function analyse(G: Grads, theta: number, t: Ms): Analysis {
  let t0 = realNow();
  const profs = ANGLES.map((a) => project(G, a + theta));
  t.project6 = (t.project6 ?? 0) + realNow() - t0;
  const minL = 6, maxL = Math.floor(Math.min(G.w, G.h) / 6);
  t0 = realNow();
  const per = profs.map(({ prof }) => {
    const d = detrend(prof, maxL);
    const top = Math.min(Math.floor(d.length / 2), 3 * maxL + 2);
    return fundamental(autocorr(d, minL, top), minL, maxL);
  });
  t.periodicity = (t.periodicity ?? 0) + realNow() - t0;
  const S = (i: number): number => per[i]!.s;
  const Lof = (i: number): number => per[i]!.L;
  const agree = (lim: number, ...ix: number[]): boolean => {
    const Ls = ix.map(Lof);
    return Math.min(...Ls) > 0 && Math.max(...Ls) / Math.min(...Ls) < lim;
  };
  const avg = (ix: number[]): number => ix.reduce((a, i) => a + Lof(i), 0) / ix.length;
  const cands: Cand[] = [
    agree(STRETCH, 0, 3) || !agree(WIDE, 0, 3) || Math.min(S(0), S(3)) < WIDE_S
      ? { type: "square", score: agree(STRETCH, 0, 3) ? Math.min(S(0), S(3)) : 0, Lx: Lof(0), Ly: Lof(3) }
      : { type: "square", score: Math.min(S(0), S(3)), Lx: Lof(0), Ly: Lof(3), wide: true },
    { type: "hex-pointy", score: agree(AGREE, 0, 2, 4) ? Math.min(S(0), S(2), S(4)) : 0, Lx: avg([0, 2, 4]), Ly: avg([0, 2, 4]) },
    { type: "hex-flat", score: agree(AGREE, 1, 3, 5) ? Math.min(S(1), S(3), S(5)) : 0, Lx: avg([1, 3, 5]), Ly: avg([1, 3, 5]) },
  ];
  cands.sort((a, b) => b.score - a.score);
  return { best: cands[0]!, per, profs, theta };
}

// ---------- lines and grids ----------

/** A family of parallel lines n̂·P = d + k·sp (P in pixel-centre coordinates). */
type Line = { nx: number; ny: number; d: number; sp: number };

/** The lines of a profile at normal (c, s) with bin offset lo: x_k(τ) = ph + k·per + m·(τ − τ̄). */
function lineOf(c: number, s: number, lo: number, ph: number, per: number, m: number, tbar: number): Line {
  const N = Math.hypot(1, m);
  const nx = (c + m * s) / N, ny = (s - m * c) / N;
  return { nx, ny, d: (lo + ph - m * tbar) / N + 0.5 * (nx + ny), sp: per / N };
}

/** A line family carried by P' = (P·sx + ox, P·sy + oy). */
function scaleLine(l: Line, sx: number, sy: number, ox: number, oy: number): Line {
  const ax = l.nx / sx, ay = l.ny / sy;
  const L = Math.hypot(ax, ay);
  const nx = ax / L, ny = ay / L;
  return { nx, ny, d: l.d / L + nx * ox + ny * oy, sp: l.sp / L };
}

const angleOf = (l: Line): number => Math.atan2(l.ny, l.nx) / RAD;
const wrap = (a: number, p: number): number => ((((a + p / 2) % p) + p) % p) - p / 2;

function meet(a: Line, ra: number, b: Line, rb: number): [number, number] {
  const det = a.nx * b.ny - a.ny * b.nx;
  return [(ra * b.ny - a.ny * rb) / det, (a.nx * rb - ra * b.nx) / det];
}

function squareFrom(u: Line, v: Line): GridIn {
  const au = angleOf(u), av = angleOf(v) - 90;
  const angle = au + wrap(av - au, 360) / 2;
  const i = Math.ceil(-u.d / u.sp - 1e-9), j = Math.ceil(-v.d / v.sp - 1e-9);
  const o = meet(u, u.d + i * u.sp, v, v.d + j * v.sp);
  return { type: "square", cellX: u.sp, cellY: v.sp, angle, origin: o };
}

type Lattice = { a1: [number, number]; a2: [number, number] };
function latticeOf(type: GridKind, cell: number, angle: number): Lattice {
  const t = angle * RAD, c = Math.cos(t), s = Math.sin(t);
  const r = (x: number, y: number): [number, number] => [c * x - s * y, s * x + c * y];
  return type === "hex-pointy" ? { a1: r(cell, 0), a2: r(cell / 2, (S3 / 2) * cell) } : { a1: r(0, cell), a2: r((S3 / 2) * cell, cell / 2) };
}

/** The centre nearest the picture's corner with both coordinates ≥ 0. */
function cornerCentre(c: [number, number], L: Lattice): [number, number] {
  const { a1, a2 } = L;
  const dd = a1[0] * a2[1] - a1[1] * a2[0];
  const p0 = (-c[0] * a2[1] + a2[0] * c[1]) / dd, q0 = (-a1[0] * c[1] + c[0] * a1[1]) / dd;
  let best: [number, number] | null = null, bd = Infinity, any: [number, number] = c, ad = Infinity;
  for (let p = Math.floor(p0) - 2; p <= Math.floor(p0) + 3; p++)
    for (let q = Math.floor(q0) - 2; q <= Math.floor(q0) + 3; q++) {
      const P: [number, number] = [c[0] + p * a1[0] + q * a2[0], c[1] + p * a1[1] + q * a2[1]];
      const d = P[0] * P[0] + P[1] * P[1];
      if (d < ad) { ad = d; any = P; }
      if (P[0] >= -1e-6 && P[1] >= -1e-6 && d < bd) { bd = d; best = P; }
    }
  return best ?? any;
}

type GreyWin = { g: Float32Array; x: number; y: number; w: number; h: number };

/** The hex grid from two of its edge directions; the origin by the edge
 *  energy at the vertices against the centres (the bench's six candidates). */
function hexFrom(l0: Line, l1: Line, pointy: boolean, win: GreyWin, spanCells: number): GridIn {
  const type: GridKind = pointy ? "hex-pointy" : "hex-flat";
  const dirs = pointy ? [0, 60] : [90, 150];
  const a0 = angleOf(l0) - dirs[0]!, a1x = angleOf(l1) - dirs[1]!;
  const angle = wrap(a0 + wrap(a1x - a0, 360) / 2, 60);
  const half = (l0.sp + l1.sp) / 2, wid = 2 * half, R = wid / S3;
  const L = latticeOf(type, wid, angle);
  const { g, w: W } = win;
  const mag = (X: number, Y: number): number => {
    const xi = Math.round(X - 0.5) - win.x, yi = Math.round(Y - 0.5) - win.y;
    if (xi < 2 || yi < 2 || xi >= win.w - 2 || yi >= win.h - 2) return -1;
    let s = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const i = (yi + dy) * W + xi + dx;
        s += Math.abs(g[i + 1]! - g[i - 1]!) + Math.abs(g[i + W]! - g[i - W]!);
      }
    return s;
  };
  const { a1, a2 } = L;
  const dd = a1[0] * a2[1] - a1[1] * a2[0];
  const mx = win.x + win.w / 2, my = win.y + win.h / 2;
  const n = spanCells;
  let bestO: { c: [number, number]; score: number } | null = null;
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 3; j++) {
      const c = meet(l0, l0.d + i * l0.sp, l1, l1.d + j * l1.sp);
      const dx = mx - c[0], dy = my - c[1];
      const i0 = Math.round((dx * a2[1] - a2[0] * dy) / dd), j0 = Math.round((a1[0] * dy - dx * a1[1]) / dd);
      let sv = 0, sc = 0, nn = 0, nc = 0;
      for (let p = i0 - n; p <= i0 + n; p++)
        for (let q = j0 - n; q <= j0 + n; q++) {
          const X = c[0] + p * a1[0] + q * a2[0], Y = c[1] + p * a1[1] + q * a2[1];
          const c0 = mag(X, Y);
          if (c0 < 0) continue;
          sc += c0;
          nc++;
          for (let v = 0; v < 6; v++) {
            const ang = (Math.PI / 3) * v + (pointy ? Math.PI / 6 : 0) + angle * RAD;
            const m1 = mag(X + R * Math.cos(ang), Y + R * Math.sin(ang));
            if (m1 >= 0) {
              sv += m1;
              nn++;
            }
          }
        }
      const score = sv / Math.max(1, nn) - sc / Math.max(1, nc);
      if (!bestO || score > bestO.score) bestO = { c, score };
    }
  return { type, cellX: wid, cellY: wid, angle, origin: cornerCentre(bestO!.c, L) };
}

/** How many lattice steps either side the hex pick reads, and the window it needs. */
function hexSpan(wid: number): { n: number; ext: number } {
  const R = wid / S3;
  const n = Math.max(1, Math.min(5, Math.floor((1000 - R - 4) / (2 * wid))));
  return { n, ext: Math.ceil(2 * n * wid + R + 6) };
}

function scaleGrid(g: GridIn, sx: number, sy: number, ox = 0, oy = 0): GridIn {
  const hex = g.type !== "square";
  const sh = Math.sqrt(sx * sy);
  return {
    type: g.type,
    cellX: g.cellX * (hex ? sh : sx),
    cellY: g.cellY * (hex ? sh : sy),
    angle: g.angle,
    origin: [ox + g.origin[0] * sx, oy + g.origin[1] * sy],
  };
}

// ---------- full resolution ----------

type Source = { W: number; H: number; rect(x: number, y: number, w: number, h: number): Promise<Float32Array> };

function memSource(g: Float32Array, W: number, H: number): Source {
  return {
    W,
    H,
    rect: async (x, y, w, h) => {
      if (x === 0 && w === W) return g.subarray(y * W, (y + h) * W);
      const out = new Float32Array(w * h);
      for (let r = 0; r < h; r++) out.set(g.subarray((y + r) * W + x, (y + r) * W + x + w), r * w);
      return out;
    },
  };
}

function readSource(read: ReadRect, W: number, H: number): Source {
  return { W, H, rect: async (x, y, w, h) => greyOf(await read(x, y, w, h)) };
}

/** A family's profiles at full resolution: in bands across the lines, and in total. */
type FamOut = { c: number; s: number; lo: number; tbar: number; total: Float64Array; bands: Float64Array[]; tc: number[] };

class Stop extends Error {}

/** One pass over the picture in strips, two line families at normal angles
 *  `degs`. [0, 90] has its own faster loop (the bench's `fullProfiles`). */
async function fullPass(src: Source, degs: [number, number], guard: () => void): Promise<[FamOut, FamOut]> {
  const { W, H } = src;
  const B = BANDS;
  const fast = degs[0] === 0 && degs[1] === 90;
  if (fast) {
    const pxB = new Float64Array(B * W), pyB = new Float64Array(B * H);
    const bandX = new Int32Array(W);
    for (let x = 0; x < W; x++) bandX[x] = Math.min(B - 1, Math.floor((x * B) / W));
    for (let y0 = 1; y0 < H - 1; y0 += STRIP) {
      guard();
      const y1 = Math.min(H - 1, y0 + STRIP);
      const top = y0 - 1;
      const g = await src.rect(0, top, W, y1 + 1 - top);
      for (let y = y0; y < y1; y++) {
        const r = (y - top) * W;
        const by = Math.min(B - 1, Math.floor((y * B) / H)) * W;
        for (let x = 1; x < W - 1; x++) {
          const i = r + x;
          const vx = Math.abs(g[i + 1]! - g[i - 1]!) - Math.abs(g[i + W]! - g[i - W]!);
          if (vx > 0) pxB[by + x]! += vx > LINE_CAP ? LINE_CAP : vx;
          else if (vx < 0) pyB[bandX[x]! * H + y]! += -vx > LINE_CAP ? LINE_CAP : -vx;
        }
      }
    }
    const split = (arr: Float64Array, n: number): { bands: Float64Array[]; total: Float64Array } => {
      const bands: Float64Array[] = [];
      const total = new Float64Array(n);
      for (let b = 0; b < B; b++) {
        const band = arr.subarray(b * n, (b + 1) * n);
        bands.push(band);
        for (let i = 0; i < n; i++) total[i]! += band[i]!;
      }
      return { bands, total };
    };
    const mid = (b: number, n: number): number => (Math.ceil((b * n) / B) + Math.ceil(((b + 1) * n) / B) - 1) / 2;
    const u = split(pxB, W), v = split(pyB, H);
    return [
      { c: 1, s: 0, lo: 0, tbar: (H - 1) / 2, ...u, tc: Array.from({ length: B }, (_, b) => mid(b, H) - (H - 1) / 2) },
      { c: 0, s: 1, lo: 0, tbar: -(W - 1) / 2, ...v, tc: Array.from({ length: B }, (_, b) => -mid(b, W) + (W - 1) / 2) },
    ];
  }
  const fam = degs.map((deg) => {
    const t = deg * RAD, c = Math.cos(t), s = Math.sin(t);
    const xs = [0, W - 1], ys = [0, H - 1];
    let lo = Infinity, hi = -Infinity, tlo = Infinity, thi = -Infinity;
    for (const x of xs)
      for (const y of ys) {
        lo = Math.min(lo, c * x + s * y);
        hi = Math.max(hi, c * x + s * y);
        tlo = Math.min(tlo, -s * x + c * y);
        thi = Math.max(thi, -s * x + c * y);
      }
    const n = Math.ceil(hi - lo) + 1;
    return { c, s, lo, n, tlo, blen: (thi - tlo) / B + 1e-9, thi, sum: new Float64Array(B * n), cnt: new Float64Array(B * n) };
  }) as [FamAcc, FamAcc];
  const [f0, f1] = fam;
  for (let y0 = 1; y0 < H - 1; y0 += STRIP) {
    guard();
    const y1 = Math.min(H - 1, y0 + STRIP);
    const top = y0 - 1;
    const g = await src.rect(0, top, W, y1 + 1 - top);
    for (let y = y0; y < y1; y++) {
      const r = (y - top) * W;
      let r0 = f0.c + f0.s * y - f0.lo, t0 = -f0.s + f0.c * y - f0.tlo;
      let r1 = f1.c + f1.s * y - f1.lo, t1 = -f1.s + f1.c * y - f1.tlo;
      for (let x = 1; x < W - 1; x++, r0 += f0.c, t0 -= f0.s, r1 += f1.c, t1 -= f1.s) {
        const i = r + x;
        const dx = g[i + 1]! - g[i - 1]!, dy = g[i + W]! - g[i - W]!;
        let v = Math.abs(dx * f0.c + dy * f0.s) - Math.abs(-dx * f0.s + dy * f0.c);
        if (v < 0) v = 0;
        else if (v > LINE_CAP) v = LINE_CAP;
        let k = Math.min(B - 1, (t0 / f0.blen) | 0) * f0.n + Math.round(r0);
        f0.sum[k]! += v;
        f0.cnt[k]!++;
        v = Math.abs(dx * f1.c + dy * f1.s) - Math.abs(-dx * f1.s + dy * f1.c);
        if (v < 0) v = 0;
        else if (v > LINE_CAP) v = LINE_CAP;
        k = Math.min(B - 1, (t1 / f1.blen) | 0) * f1.n + Math.round(r1);
        f1.sum[k]! += v;
        f1.cnt[k]!++;
      }
    }
  }
  return fam.map((f) => {
    const bands: Float64Array[] = [];
    const total = new Float64Array(f.n), tcnt = new Float64Array(f.n);
    for (let b = 0; b < B; b++) {
      const band = new Float64Array(f.n);
      for (let i = 0; i < f.n; i++) {
        const k = b * f.n + i;
        band[i] = f.cnt[k]! > 20 ? f.sum[k]! / f.cnt[k]! : 0;
        total[i]! += f.sum[k]!;
        tcnt[i]! += f.cnt[k]!;
      }
      bands.push(band);
    }
    for (let i = 0; i < f.n; i++) total[i] = tcnt[i]! > 50 ? total[i]! / tcnt[i]! : 0;
    const tbar = (f.tlo + f.thi) / 2;
    return { c: f.c, s: f.s, lo: f.lo, tbar, total, bands, tc: Array.from({ length: B }, (_, b) => f.tlo + (b + 0.5) * f.blen - tbar) };
  }) as [FamOut, FamOut];
}
type FamAcc = { c: number; s: number; lo: number; n: number; tlo: number; thi: number; blen: number; sum: Float64Array; cnt: Float64Array };

/** Period, phase and drift (m: bins per unit of τ) from the bands' line
 *  centroids: x = ph + k·per + m·τ, weighted least squares. */
function refineBanded(f: FamOut, per0: number, ph0: number): { per: number; ph: number; m: number } {
  const dets = f.bands.map((b) => detrend(b, Math.max(4, Math.round(per0))));
  let per = per0, ph = ph0, m = 0;
  for (const frac of [0.25, 0.12, 0.06]) {
    const half = Math.max(2, per * frac);
    const pts: number[] = [];
    for (let b = 0; b < dets.length; b++) {
      const p = dets[b]!, t = f.tc[b]!, n = p.length;
      const base = ph + m * t;
      const k0 = Math.ceil((half - base) / per), k1 = Math.floor((n - 1 - half - base) / per);
      for (let k = k0; k <= k1; k++) {
        const c = base + k * per;
        let sw = 0, sx = 0;
        for (let i = Math.ceil(c - half); i <= Math.floor(c + half); i++) {
          const v = p[i]!;
          if (v > 0) { sw += v; sx += v * i; }
        }
        if (sw > 0) pts.push(k, t, sx / sw, sw);
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      // normal equations of x = ph + per·k + m·t
      const M = [0, 0, 0, 0, 0, 0, 0, 0, 0], r = [0, 0, 0];
      for (let i = 0; i < pts.length; i += 4) {
        const k = pts[i]!, t = pts[i + 1]!, x = pts[i + 2]!, w = pts[i + 3]!;
        if (pass && Math.abs(x - (ph + k * per + m * t)) > Math.max(1, half / 2)) continue;
        const v = [1, k, t];
        for (let a = 0; a < 3; a++) {
          r[a]! += w * v[a]! * x;
          for (let b = 0; b < 3; b++) M[a * 3 + b]! += w * v[a]! * v[b]!;
        }
      }
      const sol = solve3(M, r);
      if (!sol) break;
      [ph, per, m] = sol;
    }
  }
  return { per, ph, m };
}

function solve3(M: number[], r: number[]): [number, number, number] | null {
  const d = (a: number[]): number => a[0]! * (a[4]! * a[8]! - a[5]! * a[7]!) - a[1]! * (a[3]! * a[8]! - a[5]! * a[6]!) + a[2]! * (a[3]! * a[7]! - a[4]! * a[6]!);
  const D = d(M);
  if (!Number.isFinite(D) || Math.abs(D) < 1e-12) return null;
  const col = (j: number): number[] => M.map((v, i) => (i % 3 === j ? r[Math.floor(i / 3)]! : v));
  return [d(col(0)) / D, d(col(1)) / D, d(col(2)) / D];
}

function lineSupportBanded(f: FamOut, per: number, ph: number, m: number): number {
  if (m === 0) return lineSupport(f.total, per, ph);
  let s = 0;
  for (let b = 0; b < f.bands.length; b++) s += lineSupport(f.bands[b]!, per, (((ph + m * f.tc[b]!) % per) + per) % per);
  return s / f.bands.length;
}

/** One family refined at full resolution, its turn measured when `turn`.
 *  `turned`: the pass was made at a found turn, whose own residual is
 *  always taken from the bands (both families alike, so the two agree). */
function famLine(f: FamOut, L: number, turn: boolean, turned = false): { line: Line; sup: number } {
  const p0 = refine(f.total, L, fold(detrend(f.total, Math.round(L)), L));
  let { per, ph } = p0, m = 0;
  if (turn) {
    // The bench's own fit unless the bands show the lines drifting
    // across the picture (a turn the pass was not made at).
    const b = refineBanded(f, per, ph);
    const fine = Number.isFinite(b.per) && Number.isFinite(b.m) && Math.abs(b.per - per) < per * 0.05;
    const span = f.tc.length > 1 ? Math.abs(f.tc[f.tc.length - 1]! - f.tc[0]!) * (f.tc.length / (f.tc.length - 1)) : 0;
    if (fine && (turned || Math.abs(b.m) * span >= DRIFT_SNAP)) ({ per, ph, m } = b);
  }
  return { line: lineOf(f.c, f.s, f.lo, ph, per, m, f.tbar), sup: lineSupportBanded(f, per, ph, m) };
}

// ---------- the live support ----------

/** Quantize the reduced picture's gradients for [`support`]. */
export function edgesOf(G: { gx: Float32Array; gy: Float32Array; w: number; h: number; cap: number }, imageW: number, imageH: number): Edges {
  const n = G.gx.length;
  const q = (2 * G.cap) / 127;
  const gx = new Int8Array(n), gy = new Int8Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.round(G.gx[i]! / q), b = Math.round(G.gy[i]! / q);
    gx[i] = a > 127 ? 127 : a < -127 ? -127 : a;
    gy[i] = b > 127 ? 127 : b < -127 ? -127 : b;
  }
  return { w: G.w, h: G.h, sx: imageW / G.w, sy: imageH / G.h, gx, gy, capQ: G.cap / q };
}

/** The edges of a picture alone (no detection): for a grid set by hand. */
export function edgesOfPicture(small: Picture, imageW: number, imageH: number): Edges {
  return edgesOf(sobel(greyOf(small), small.w, small.h), imageW, imageH);
}

/** The work [`support`] spends at most: perpendicular reads. */
const SUPPORT_READS = 600_000;

/** The share of a grid's predicted lines lying on a line of the map: per
 *  line, the edge response across it (± a quarter of the spacing) summed
 *  along it; a hit when its centroid is within 1.5 reduced px of the line.
 *  On a hex grid only the edges' own stretches of the lines are read.
 *  `share` is chance-corrected (a grid laid at random gets about 0). */
export function support(e: Edges, g: GridIn): Support {
  const hex = g.type !== "square";
  const th = g.angle * RAD;
  const W = e.w * e.sx, H = e.h * e.sy;
  const wid = g.cellX;
  if (!(g.cellX > 0) || !(g.cellY > 0) || (hex && wid < 4)) return { hit: 0, lines: 0, share: 0 };
  const normals = g.type === "square" ? [0, 90] : g.type === "hex-pointy" ? [0, 60, 120] : [30, 90, 150];
  const L = hex ? latticeOf(g.type, wid, g.angle) : null;
  const dd = L ? L.a1[0] * L.a2[1] - L.a1[1] * L.a2[0] : 1;
  const hn = normals.map((a) => [Math.cos(th + a * RAD), Math.sin(th + a * RAD)] as [number, number]);
  const ox = g.origin[0], oy = g.origin[1];
  const onEdge = (X: number, Y: number): boolean => {
    if (!L) return true;
    const dx = X - ox, dy = Y - oy;
    const q = (dx * L.a2[1] - L.a2[0] * dy) / dd, r = (L.a1[0] * dy - dx * L.a1[1]) / dd;
    // axial rounding to the nearest centre
    const s = -q - r;
    let rq = Math.round(q), rr = Math.round(r);
    const rs = Math.round(s);
    const eq = Math.abs(rq - q), er = Math.abs(rr - r), es = Math.abs(rs - s);
    if (eq > er && eq > es) rq = -rr - rs;
    else if (er > es) rr = -rq - rs;
    const cx = ox + rq * L.a1[0] + rr * L.a2[0], cy = oy + rq * L.a1[1] + rr * L.a2[1];
    let mm = 0;
    for (const [nx, ny] of hn) mm = Math.max(mm, Math.abs(nx * (X - cx) + ny * (Y - cy)));
    return mm >= wid / 2 - Math.max(0.75 * e.sx, 0.04 * wid);
  };
  type Fam = { nx: number; ny: number; tx: number; ty: number; d0: number; sp: number; J: number; kmin: number; kmax: number; c: number; s: number; Ls: number };
  const fams: Fam[] = [];
  let work = 0;
  normals.forEach((_, fi) => {
    const [inx, iny] = hn[fi]!;
    const spImg = hex ? wid / 2 : fi === 0 ? g.cellX : g.cellY;
    // the family in reduced coordinates
    const ax = inx * e.sx, ay = iny * e.sy;
    const Ls = Math.hypot(ax, ay);
    const nx = ax / Ls, ny = ay / Ls;
    const sp = spImg / Ls;
    const d0 = (inx * ox + iny * oy) / Ls;
    const J = Math.max(2, Math.floor(sp / 4));
    const proj = [0, e.w * nx, e.h * ny, e.w * nx + e.h * ny];
    const kmin = Math.ceil((Math.min(...proj) - d0) / sp), kmax = Math.floor((Math.max(...proj) - d0) / sp);
    const len = Math.hypot(e.w, e.h);
    work += (kmax - kmin + 1) * len * (2 * J + 1);
    fams.push({ nx, ny, tx: -ny, ty: nx, d0, sp, J, kmin, kmax, c: nx, s: ny, Ls });
  });
  const step = Math.max(1, work / SUPPORT_READS);
  const { gx, gy, w, h, capQ, sx, sy } = e;
  let hit = 0, lines = 0, chance = 0;
  for (const f of fams) {
    const prof = new Float64Array(2 * f.J + 1);
    for (let k = f.kmin; k <= f.kmax; k++) {
      const d = f.d0 + k * f.sp;
      // the line's stretch inside the picture, J + 1 px from its edges
      let t0 = -Infinity, t1 = Infinity;
      const m = f.J + 1;
      const px = d * f.nx, py = d * f.ny;
      const clip = (p: number, t: number, lo: number, hi: number): void => {
        if (Math.abs(t) < 1e-12) {
          if (p < lo || p > hi) { t0 = 1; t1 = 0; }
          return;
        }
        let a = (lo - p) / t, b = (hi - p) / t;
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a);
        t1 = Math.min(t1, b);
      };
      clip(px, f.tx, m, w - 1 - m);
      clip(py, f.ty, m, h - 1 - m);
      if (!(t1 > t0)) continue;
      prof.fill(0);
      let used = 0;
      for (let t = t0; t <= t1; t += step) {
        const X = px + t * f.tx, Y = py + t * f.ty;
        if (L && !onEdge(X * sx, Y * sy)) continue;
        used++;
        for (let j = -f.J; j <= f.J; j++) {
          const xi = Math.floor(X + j * f.nx), yi = Math.floor(Y + j * f.ny);
          const i = yi * w + xi;
          const a = gx[i]!, b = gy[i]!;
          let v = Math.abs(a * f.c + b * f.s) - Math.abs(-a * f.s + b * f.c);
          if (v <= 0) continue;
          if (v > capQ) v = capQ;
          prof[j + f.J]! += v;
        }
      }
      if (used < 4) continue;
      lines++;
      chance += (2 * 1.5) / (2 * Math.max(f.J, f.sp / 4));
      let mean = 0;
      for (let j = 0; j < prof.length; j++) mean += prof[j]!;
      mean /= prof.length;
      let sw = 0, sxw = 0;
      for (let j = 0; j < prof.length; j++) {
        const v = prof[j]! - mean;
        if (v > 0) { sw += v; sxw += v * (j - f.J); }
      }
      if (sw > 0 && Math.abs(sxw / sw) <= 1.5) hit++;
    }
  }
  if (!lines) return { hit: 0, lines: 0, share: 0 };
  const ch = Math.min(0.95, chance / lines);
  return { hit, lines, share: Math.max(0, (hit / lines - ch) / (1 - ch)) };
}

// ---------- the detection ----------

/** Guess the grid of a map's picture. */
export async function detectGrid(input: DetectInput, opts: DetectOptions = {}): Promise<Detection> {
  const now = opts.now ?? realNow;
  const T0 = now();
  const deadline = T0 + (opts.budgetMs ?? 3000);
  const ms: Ms = {};
  const lap = (k: string, t: number): number => {
    const n = now();
    ms[k] = (ms[k] ?? 0) + n - t;
    return n;
  };
  const over = (): boolean => now() > deadline;
  const aborted = (): boolean => opts.signal?.aborted === true;
  const guard = (): void => {
    if (aborted() || over()) throw new Stop();
  };
  const { small, fullW, fullH } = input;
  const imageW = input.imageW ?? fullW, imageH = input.imageH ?? fullH;
  const kx = imageW / fullW, ky = imageH / fullH;
  const sx = fullW / small.w, sy = fullH / small.h;
  const same = small.w === fullW && small.h === fullH;
  const turn = opts.rotation !== false;
  const hints = opts.hints ?? [];

  let t = now();
  const grey = greyOf(small);
  t = lap("grey", t);
  const G = sobel(grey, small.w, small.h);
  t = lap("sobel", t);
  const edges = edgesOf(G, imageW, imageH);
  t = lap("edges", t);
  const done = (r: Detected): Detection => {
    r.ms.total = now() - T0;
    return { result: r, edges };
  };
  const none = (): Detection => done({ type: "none", ms, ...(aborted() ? { cancelled: true } : over() ? { timedOut: true } : {}) });

  // the turn the windows are read at
  let wtheta = 0;
  let an = analyse(G, 0, ms);
  if (an.best.score < NONE && turn && !over()) {
    // no grid at 0°: a turned one (a crooked scan)
    t = now();
    const { theta: th, guess } = turnSearch(G, over);
    wtheta = th || guess;
    t = lap("rotation", t);
    if (th !== 0) {
      const a2 = analyse(G, th, ms);
      if (a2.best.score > an.best.score) an = a2;
    }
    ms.turn0 = th;
  }
  if (aborted()) return none();
  t = now();
  // where the analysis that won was made: the reduced picture, or a window
  let at = { an, grey, w: small.w, h: small.h, x: 0, y: 0, sx, sy };
  let path: "whole" | "windows" | "hint" = "whole";
  const src: Source | null = same ? memSource(grey, fullW, fullH) : input.read ? readSource(input.read, fullW, fullH) : null;

  if (an.best.score < NONE && opts.windows !== false && !same && src && !over()) {
    const side = Math.min(WINDOW, fullW, fullH);
    const bs = Math.max(8, Math.floor(side / Math.max(sx, sy)));
    const blocks: { bx: number; by: number; e: number }[] = [];
    const { w, h, gx, gy } = G;
    for (let by = 0; by + bs <= h; by += Math.floor(bs / 2))
      for (let bx = 0; bx + bs <= w; bx += Math.floor(bs / 2)) {
        let e = 0;
        for (let y = by; y < by + bs; y += 3)
          for (let x = bx; x < bx + bs; x += 3) {
            const i = y * w + x;
            e += Math.abs(Math.abs(gx[i]!) - Math.abs(gy[i]!));
          }
        blocks.push({ bx, by, e });
      }
    blocks.sort((p, q) => q.e - p.e);
    const chosen: typeof blocks = [];
    for (const b of blocks) {
      if (chosen.length >= 4) break;
      if (chosen.some((c) => Math.abs(c.bx - b.bx) < bs / 2 && Math.abs(c.by - b.by) < bs / 2)) continue;
      chosen.push(b);
    }
    let count = 0;
    for (const b of chosen) {
      if (over() || aborted()) break;
      const X = Math.max(0, Math.min(fullW - side, Math.round(b.bx * sx))), Y = Math.max(0, Math.min(fullH - side, Math.round(b.by * sy)));
      const wg = await src.rect(X, Y, side, side);
      const r = analyse(sobel(wg, side, side), wtheta, ms);
      count++;
      if (r.best.score > at.an.best.score) {
        at = { an: r, grey: wg, w: side, h: side, x: X, y: Y, sx: 1, sy: 1 };
        path = "windows";
      }
    }
    ms.windowCount = count;
    t = lap("windows", t);
  }
  if (aborted()) return none();

  const best = at.an.best;
  const turned = at.an.theta;
  const hintIndex = (cell: number): number | undefined => {
    const i = hints.findIndex((hh) => Math.abs(hh.cellX - cell) <= 0.02 * hh.cellX);
    return i < 0 ? undefined : i;
  };
  const finish = (g: GridIn, lineSup: number, coarse: boolean): Detection => {
    const gi = scaleGrid(g, kx, ky);
    if (Math.abs(gi.angle) < ROT_SNAP) gi.angle = 0;
    const t1 = now();
    const sup = support(edges, gi);
    lap("support", t1);
    const hi = hintIndex(gi.cellX);
    return done({
      type: gi.type,
      cellX: gi.cellX,
      cellY: gi.cellY,
      angle: gi.angle,
      origin: [gi.origin[0], gi.origin[1]],
      support: sup.share,
      lineSupport: lineSup,
      path,
      ...(hi !== undefined ? { hint: hi } : {}),
      ...(coarse ? { coarse: true } : {}),
      ms,
    });
  };

  // the reduced picture's (or window's) own grid, when full resolution cannot be read
  const coarse = (): Detection => {
    const { an: A, x, y } = at;
    const th = A.theta;
    const lineAt = (idx: number, L: number): Line => {
      const p = A.profs[idx]!;
      const r = refine(p.prof, L, fold(detrend(p.prof, Math.round(L)), L));
      const a = (ANGLES[idx]! + th) * RAD;
      return lineOf(Math.cos(a), Math.sin(a), p.lo, r.ph, r.per, 0, 0);
    };
    let g: GridIn;
    if (best.type === "square") g = squareFrom(lineAt(0, best.Lx), lineAt(3, best.Ly));
    else {
      const pointy = best.type === "hex-pointy";
      const l0 = lineAt(pointy ? 0 : 3, best.Lx), l1 = lineAt(pointy ? 2 : 5, best.Lx);
      g = hexFrom(l0, l1, pointy, { g: at.grey, x: 0, y: 0, w: at.w, h: at.h }, hexSpan(2 * best.Lx).n);
    }
    return finish(scaleGrid(g, at.sx, at.sy, x, y), 0, true);
  };

  if (best.score < NONE) {
    // seeded by the hints: the name's (or the size's) cell on the full-resolution lines
    if (!src || !hints.length || over()) return none();
    try {
      const fams = await fullPass(src, [turned, turned + 90] as [number, number], guard);
      t = lap("fullPass", t);
      for (let hi = 0; hi < hints.length; hi++) {
        const hh = hints[hi]!;
        const Lx = hh.cellX / kx, Ly = (hh.cellY ?? hh.cellX) / ky;
        const u = famLine(fams[0], Lx, turn, turned !== 0), v = famLine(fams[1], Ly, turn, turned !== 0);
        const sup = Math.min(u.sup, v.sup);
        const need = hh.from === "name" ? 0.25 : 0.5;
        if (sup >= need && Math.abs(u.line.sp - Lx) < 0.02 * Lx && Math.abs(v.line.sp - Ly) < 0.02 * Ly) {
          path = "hint";
          lap("refine", t);
          return finish(squareFrom(u.line, v.line), sup, false);
        }
      }
      lap("refine", t);
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
    }
    return none();
  }
  if (!src || over()) return coarse();

  try {
    if (best.type === "square") {
      // Refined at the turn measured, again while it measures one more
      // (a stretched grid turned 3° was first seen at 0°, its turn
      // measured half: F6), the pass whose lines lie best kept.
      let th = turned;
      let kept: { g: GridIn; sup: number } | null = null;
      for (let pass = 0; pass < TURN_PASSES; pass++) {
        const fams = await fullPass(src, [th, th + 90], guard);
        t = lap("fullPass", t);
        const u = famLine(fams[0], best.Lx * at.sx, turn, th !== 0), v = famLine(fams[1], best.Ly * at.sy, turn, th !== 0);
        t = lap("refine", t);
        const g = squareFrom(u.line, v.line);
        const sup = Math.min(u.sup, v.sup);
        if (!kept || sup > kept.sup) kept = { g, sup };
        if (!turn || sup >= WIDE_LINES || Math.abs(g.angle - th) < TURN_AGAIN || Math.abs(g.angle) > ROT_MAX + 0.5 || over()) break;
        th = g.angle;
        ms.turnAgain = (ms.turnAgain ?? 0) + 1;
      }
      if (!kept || (best.wide && kept.sup < WIDE_LINES)) return none();
      return finish(kept.g, kept.sup, false);
    }
    const pointy = best.type === "hex-pointy";
    const dirs: [number, number] = pointy ? [turned, turned + 60] : [turned + 90, turned + 150];
    const fams = await fullPass(src, dirs, guard);
    t = lap("fullPass", t);
    const L = best.Lx * Math.sqrt(at.sx * at.sy);
    const f0 = famLine(fams[0], L, turn, turned !== 0), f1 = famLine(fams[1], L, turn, turned !== 0);
    const wid = f0.line.sp + f1.line.sp;
    const { n, ext } = hexSpan(wid);
    const ww = Math.min(fullW, 2 * ext), wh = Math.min(fullH, 2 * ext);
    const wx = Math.max(0, Math.round(fullW / 2 - ww / 2)), wy = Math.max(0, Math.round(fullH / 2 - wh / 2));
    const wg = await src.rect(wx, wy, ww, wh);
    const g = hexFrom(f0.line, f1.line, pointy, { g: wg, x: wx, y: wy, w: ww, h: wh }, n);
    t = lap("refine", t);
    return finish(g, Math.min(f0.sup, f1.sup), false);
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    if (aborted()) return none();
    return coarse();
  }
}
