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
import { straightRegion } from "./sightEdge";

/** How much of each pixel of a `k`-pixels-a-square picture lies inside the
 *  chords of the squares `on` (0…255), `(cols·k + 2) × (rows·k + 2)`, its
 *  edge one pixel out. */
export function chordCover(on: Uint8Array, cols: number, rows: number, k: number): Uint8ClampedArray {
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
  straightRegion({ width: PW, height: PH, data }, cols, rows, on, k, 255);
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
export function edgePicture(alpha: Uint8ClampedArray, rgb: Uint8ClampedArray, cols: number, rows: number, k: number = edgePixels(cols, rows)): EdgePicture | null {
  if (typeof document === "undefined") return null;
  const on = new Uint8Array(cols * rows);
  for (let i = 0; i < on.length; i++) on[i] = alpha[i]! > 0 ? 1 : 0;
  const cover = chordCover(on, cols, rows, k);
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
      data[p * 4 + 3] = Math.round(((a / w) * c) / 255);
    }
  const image = document.createElement("canvas");
  image.width = PW;
  image.height = PH;
  const g = image.getContext("2d");
  if (!g) return null;
  g.putImageData(new ImageData(data, PW, PH), 0, 0);
  return { image, k };
}

/** Draws an edge picture over a scene's squares (x, y, w, h on the canvas):
 *  smoothly scaled, its edge pixel left out. */
export function drawEdgePicture(ctx: CanvasRenderingContext2D, p: EdgePicture, x: number, y: number, w: number, h: number): void {
  const c = p.image;
  ctx.drawImage(c, 1, 1, c.width - 2, c.height - 2, x, y, w, h);
}
