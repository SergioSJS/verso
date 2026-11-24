// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A player's light drawn with straight edges (the maintainer, 2026-11-22:
// "por que existe esse quadriculado se mandei tirar?" and "faz a luz bonita
// em linha reta e a porra da escuridão quadriculada"). What she is served of
// a dark scene is squares (`verso.scene.glow`: lit, and a bright core; her
// sight's squares in `fog`): drawn one pixel a square and scaled, a wall's
// shadow showed as a staircase of soft squares. Now each picture is made at
// `k` pixels a square (`edgePixels`), its edge along the chords of the
// squares' staircase (`sightEdge.ts` `straightRegion`: the longest straight
// lines inside the squares, a square and a half from every corner they
// skip), the falloff inside read smoothly between the lit squares alone.
// Never wider than what is served: a pixel is lit only inside the lit
// squares' chords, so the light never reaches a square she is not served
// lit (the old picture's smoothing spread it half a square out). Made once
// per served change, never per frame.

import { PX, padEdge } from "./softMask";
import { type Reach, straightRegion } from "./sightEdge";

/** How much of each pixel of a `k`-pixels-a-square picture lies inside the
 *  chords of the squares `on` (0…255), `(cols·k + 2) × (rows·k + 2)`, its
 *  edge one pixel out. */
export function chordCover(on: Uint8Array, cols: number, rows: number, k: number, reach: readonly Reach[] = []): Uint8ClampedArray {
  const PW = cols * k + 2;
  const PH = rows * k + 2;
  const data = new Uint8ClampedArray(PW * PH * 4);
  const out = new Uint32Array(data.buffer);
  // What is off, solid; then solid outside the chords of what is on.
  const solid = PX[255]!;
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      if (on[r * cols + q] === 1) continue;
      for (let y = 0; y < k; y++) out.fill(solid, (r * k + y + 1) * PW + q * k + 1, (r * k + y + 1) * PW + q * k + 1 + k);
    }
  padEdge(out, PW, PH);
  straightRegion({ width: PW, height: PH, data }, cols, rows, on, k, 255, reach);
  const cover = new Uint8ClampedArray(PW * PH);
  for (let i = 0; i < cover.length; i++) cover[i] = 255 - data[i * 4 + 3]!;
  return cover;
}

/** Pixels a square of a light's picture: 4, fewer on a large scene, so a
 *  picture holds at most about 1.5 million pixels (a phone's memory). */
export const edgePixels = (cols: number, rows: number): number => Math.max(1, Math.min(4, Math.floor(Math.sqrt(1_500_000 / Math.max(1, cols * rows)))));

/** A served picture as drawn: `k` pixels a square, one pixel of edge. */
export type EdgePicture = { image: HTMLCanvasElement; k: number };

/** The picture of `alpha` per square (in `rgb` per square, 3 bytes each),
 *  `k` pixels a square: each pixel read smoothly between the squares that
 *  are on around it, cut along the chords of those squares. */
/** A light's reach as served (`verso.scene.glow.rings`, the maintainer,
 *  2026-11-23): its centre, bright and dim radii in the raster's squares,
 *  its cone and the cone's middle in degrees. */
export type Ring = { x: number; y: number; bright: number; dim: number; angle: number; facing: number };

/** The served rings; none when the server sent none (an older one). */
export function ringsOf(v: unknown): Ring[] {
  if (!Array.isArray(v)) return [];
  const out: Ring[] = [];
  for (const r of v) {
    if (!Array.isArray(r) || r.length < 4 || !r.slice(0, 6).every((n) => typeof n === "number" && Number.isFinite(n))) continue;
    const [x, y, bright, dim, angle = 360, facing = 0] = r as number[];
    if (dim! <= 0) continue;
    out.push({ x: x!, y: y!, bright: Math.max(0, bright!), dim: dim!, angle: angle!, facing: facing! });
  }
  return out;
}

/** How light a point is under the rings (0…255): bright to the bright
 *  radius, falling to the dim radius and gone exactly at it — a round
 *  gradient from the radius, never the squares' steps. */
export function ringLight(rings: readonly Ring[], x: number, y: number): number {
  let best = 0;
  for (const r of rings) {
    const dx = x - r.x;
    const dy = y - r.y;
    const d = Math.hypot(dx, dy);
    if (d >= r.dim) continue;
    if (r.angle < 360) {
      let a = (Math.atan2(dy, dx) * 180) / Math.PI - r.facing;
      a = ((((a + 180) % 360) + 360) % 360) - 180;
      if (Math.abs(a) > r.angle / 2) continue;
    }
    let v: number;
    if (d <= r.bright) v = 1;
    else {
      const t = (d - r.bright) / Math.max(1e-6, r.dim - r.bright);
      v = 0.15 + 0.7 * (1 - t);
    }
    // The last stretch fades to nothing at the dim radius: a soft round edge.
    const edge = Math.min(1, (r.dim - d) / FADE);
    v *= edge * edge * (3 - 2 * edge);
    if (v > best) best = v;
  }
  return Math.round(255 * Math.min(1, best));
}

/** A scene's served lights' reach and her lit squares (`verso.scene.glow`
 *  `rings` and `lit`, base64 bits), or null when the server sent none. */
export function servedRound(rest: Record<string, unknown>): { rings: Ring[]; lit: string } | null {
  const g = rest["glow"] as Record<string, unknown> | undefined;
  const rings = ringsOf(g?.["rings"]);
  return rings.length > 0 && typeof g?.["lit"] === "string" ? { rings, lit: g["lit"] } : null;
}

/** The squares beyond the lit squares a ring's edge crosses: drawn by the
 *  ring (its round edge), not cut at the squares' staircase. Only beside a
 *  lit square, never inside a ring (a wall's shadow stays the squares'). */
function ringEdges(on: Uint8Array, cols: number, rows: number, rings: readonly Ring[]): Uint8Array {
  const out = on.slice();
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const i = r * cols + q;
      if (on[i]) continue;
      const beside = (q > 0 && on[i - 1]) || (q + 1 < cols && on[i + 1]) || (r > 0 && on[i - cols]) || (r + 1 < rows && on[i + cols]);
      if (!beside) continue;
      const cx = q + 0.5;
      const cy = r + 0.5;
      if (rings.some((g) => Math.abs(Math.hypot(cx - g.x, cy - g.y) - g.dim) <= 1.2)) out[i] = 1;
    }
  return out;
}

/** The last stretch of a ring, in squares, where its light fades to none. */
const FADE = 0.9;

/** Whether a point lies within a ring's reach (1), fading to 0 over the
 *  last `FADE` squares to its dim radius: the disc a light holds. */
export function ringDisc(rings: readonly Ring[], x: number, y: number): number {
  let best = 0;
  for (const r of rings) {
    const dx = x - r.x;
    const dy = y - r.y;
    const d = Math.hypot(dx, dy);
    if (d >= r.dim) continue;
    if (r.angle < 360) {
      let a = (Math.atan2(dy, dx) * 180) / Math.PI - r.facing;
      a = ((((a + 180) % 360) + 360) % 360) - 180;
      if (Math.abs(a) > r.angle / 2) continue;
    }
    const e = Math.min(1, (r.dim - d) / FADE);
    best = Math.max(best, e * e * (3 - 2 * e));
  }
  return Math.round(255 * best);
}

/** `edgePicture`'s ways with the rings: `light` draws a light's gradient
 *  (the glow); `disc` her sight in the squares the lights hold (`lit`),
 *  round at the lights' reach, as it is elsewhere (her darkvision). */
export type RingWay = { way: "light" } | { way: "disc"; lit: Uint8Array };

export function edgePicture(alpha: Uint8ClampedArray, rgb: Uint8ClampedArray, cols: number, rows: number, k: number = edgePixels(cols, rows), rings: readonly Ring[] = [], ringWay: RingWay = { way: "light" }): EdgePicture | null {
  if (typeof document === "undefined") return null;
  const lit = new Uint8Array(cols * rows);
  for (let i = 0; i < lit.length; i++) lit[i] = alpha[i]! > 0 ? 1 : 0;
  // With the lights' reach, the round edge is the rings': the squares their
  // edge crosses beside her lit squares are drawn too.
  const on = rings.length > 0 && ringWay.way === "light" ? ringEdges(lit, cols, rows, rings) : lit;
  // The light read smoothly across the squares that are on (the real-Mac
  // review of 2026-11-23: a torch's bright core was drawn square by square,
  // its edge in steps): each square's light the bell-weighted mean of the
  // lit squares about it (two squares each way), so the bright core fades
  // into the dim as a round gradient. A square off adds nothing.
  alpha = softened(alpha, lit, cols, rows);
  const cover = chordCover(on, cols, rows, k, rings);
  const PW = cols * k + 2;
  const PH = rows * k + 2;
  const data = new Uint8ClampedArray(PW * PH * 4);
  for (let Y = 0; Y < PH; Y++)
    for (let X = 0; X < PW; X++) {
      const p = Y * PW + X;
      const c = cover[p]!;
      if (c === 0) continue;
      // The square's centres around the pixel, weighted, the squares that
      // are on alone (a square off adds no darkness inside the chords).
      const fx = (X - 1 + 0.5) / k - 0.5;
      const fy = (Y - 1 + 0.5) / k - 0.5;
      const q0 = Math.floor(fx);
      const r0 = Math.floor(fy);
      const tx = fx - q0;
      const ty = fy - r0;
      let w = 0;
      let a = 0;
      let nearest = -1;
      let most = -1;
      for (let dy = 0; dy <= 1; dy++)
        for (let dx = 0; dx <= 1; dx++) {
          const q = Math.min(cols - 1, Math.max(0, q0 + dx));
          const r = Math.min(rows - 1, Math.max(0, r0 + dy));
          const i = r * cols + q;
          if (!on[i]) continue;
          const wt = (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty);
          w += wt;
          a += wt * alpha[i]!;
          if (wt > most) {
            most = wt;
            nearest = i;
          }
        }
      if (nearest < 0) {
        const q = Math.min(cols - 1, Math.max(0, Math.floor((X - 1) / k)));
        const r = Math.min(rows - 1, Math.max(0, Math.floor((Y - 1) / k)));
        nearest = r * cols + q;
        if (!on[nearest]) continue;
        w = 1;
        a = alpha[nearest]!;
      }
      data[p * 4] = rgb[nearest * 3]!;
      data[p * 4 + 1] = rgb[nearest * 3 + 1]!;
      data[p * 4 + 2] = rgb[nearest * 3 + 2]!;
      // From the rings when served: the light of the point by its distance
      // to each light's centre; else the squares' read smoothly.
      const px = (X - 1 + 0.5) / k;
      const py = (Y - 1 + 0.5) / k;
      const level =
        rings.length === 0
          ? a / w
          : ringWay.way === "light"
            ? ringLight(rings, px, py)
            : ringWay.lit[Math.min(rows - 1, Math.max(0, Math.floor(py))) * cols + Math.min(cols - 1, Math.max(0, Math.floor(px)))]
              ? Math.round((ringDisc(rings, px, py) * (a / w)) / 255)
              : a / w;
      data[p * 4 + 3] = Math.round((level * c) / 255);
    }
  const image = document.createElement("canvas");
  image.width = PW;
  image.height = PH;
  const g = image.getContext("2d");
  if (!g) return null;
  g.putImageData(new ImageData(data, PW, PH), 0, 0);
  return { image, k };
}

/** How far the light is mixed, in squares, each way, and its bell. */
const SOFT_REACH = 2;
const SOFT_SIGMA = 1.1;

/** `alpha` mixed over the squares that are `on`, by a bell `SOFT_SIGMA`
 *  squares wide, normalised by the weight of the lit squares alone (an
 *  edge does not darken). Separable: along the rows, then the columns. */
export function softened(alpha: Uint8ClampedArray, on: Uint8Array, cols: number, rows: number): Uint8ClampedArray {
  const w: number[] = [];
  for (let d = -SOFT_REACH; d <= SOFT_REACH; d++) w.push(Math.exp(-(d * d) / (2 * SOFT_SIGMA * SOFT_SIGMA)));
  const n = cols * rows;
  const a1 = new Float32Array(n);
  const w1 = new Float32Array(n);
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      let sa = 0;
      let sw = 0;
      for (let d = -SOFT_REACH; d <= SOFT_REACH; d++) {
        const x = q + d;
        if (x < 0 || x >= cols) continue;
        const i = r * cols + x;
        if (!on[i]) continue;
        const wt = w[d + SOFT_REACH]!;
        sa += wt * alpha[i]!;
        sw += wt;
      }
      a1[r * cols + q] = sa;
      w1[r * cols + q] = sw;
    }
  const out = new Uint8ClampedArray(n);
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const i = r * cols + q;
      if (!on[i]) continue;
      let sa = 0;
      let sw = 0;
      for (let d = -SOFT_REACH; d <= SOFT_REACH; d++) {
        const y = r + d;
        if (y < 0 || y >= rows) continue;
        const j = y * cols + q;
        const wt = w[d + SOFT_REACH]!;
        sa += wt * a1[j]!;
        sw += wt * w1[j]!;
      }
      out[i] = sw > 0 ? Math.max(1, Math.round(sa / sw)) : alpha[i]!;
    }
  return out;
}

/** Draws an edge picture over a scene's squares (x, y, w, h on the canvas):
 *  smoothly scaled, its edge pixel left out. */
export function drawEdgePicture(ctx: CanvasRenderingContext2D, p: EdgePicture, x: number, y: number, w: number, h: number): void {
  const c = p.image;
  ctx.drawImage(c, 1, 1, c.width - 2, c.height - 2, x, y, w, h);
}
