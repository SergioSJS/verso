// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Token vision drawn (ADR 0121 item 10, T12; item 16: not by colour
// alone). One small picture per decoded mask, scaled to the scene with one
// `drawImage` (`fogDraw.ts`), made again only when the served fog or the
// view asked of the server changes, never per pointer move:
//
// - a viewer's squares (a player's served fog, the game master's token
//   view): covered solid; explored and remembered dimmed **and hatched**;
//   in sight clear. A few pixels a square, so the hatch reads at any zoom;
// - the players' sight for the game master: a light tint over the squares
//   in sight, a strong line along their edge.

import { CLEAR, COVERED, edgesOf, layerOf } from "./vision";
import { bitsOf } from "./fog";
import { squaresImage } from "./fogDraw";

/** Pixels a square's side gets: 4, or 2 past 512 × 512 squares (a picture
 *  of at most 4 million pixels). */
export const pixelsOf = (cols: number, rows: number): number => (cols * rows <= 512 * 512 ? 4 : 2);

function canvas(w: number, h: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D; img: ImageData } | null {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) return null;
  return { c, g, img: g.createImageData(w, h) };
}

/** The picture of a viewer's squares (see `layerOf`). */
export function layerImage(cols: number, rows: number, layer: Uint8Array): HTMLCanvasElement | null {
  const k = pixelsOf(cols, rows);
  const made = canvas(cols * k, rows * k);
  if (!made) return null;
  const { c, g, img } = made;
  const d = img.data;
  const w = cols * k;
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const kind = layer[r * cols + q]!;
      if (kind === CLEAR) continue;
      for (let y = 0; y < k; y++)
        for (let x = 0; x < k; x++) {
          const px = q * k + x;
          const py = r * k + y;
          const o = (py * w + px) * 4;
          d[o] = 28;
          d[o + 1] = 30;
          d[o + 2] = 40;
          // Explored: half transparent, with a diagonal hatch every k pixels.
          d[o + 3] = kind === COVERED ? 255 : (px + py) % k === 0 ? 235 : 120;
        }
    }
  g.putImageData(img, 0, 0);
  return c;
}

/** The picture of the players' sight: a light tint, a line on its edge. */
export function outlineImage(cols: number, rows: number, sight: Uint8Array): HTMLCanvasElement | null {
  const k = pixelsOf(cols, rows);
  const made = canvas(cols * k, rows * k);
  if (!made) return null;
  const { c, g, img } = made;
  const d = img.data;
  const w = cols * k;
  const edges = edgesOf(sight, cols, rows);
  const on = (q: number, r: number): boolean => q >= 0 && r >= 0 && q < cols && r < rows && sight[r * cols + q] === 1;
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const e = edges[r * cols + q]!;
      if (!e) continue;
      for (let y = 0; y < k; y++)
        for (let x = 0; x < k; x++) {
          const o = ((r * k + y) * w + q * k + x) * 4;
          const line = e === 2 && ((x === 0 && !on(q - 1, r)) || (x === k - 1 && !on(q + 1, r)) || (y === 0 && !on(q, r - 1)) || (y === k - 1 && !on(q, r + 1)));
          d[o] = 255;
          d[o + 1] = line ? 176 : 214;
          d[o + 2] = line ? 32 : 102;
          d[o + 3] = line ? 230 : 46;
        }
    }
  g.putImageData(img, 0, 0);
  return c;
}

/** A viewer's squares decoded and drawn: the covered bits, and the sight's
 *  in a scene with vision (`vision`), as one picture. Null: not read. */
export async function viewerImage(cols: number, rows: number, covered: string, sight: string | null, vision: boolean): Promise<{ image: HTMLCanvasElement; covered: Uint8Array } | null> {
  const total = cols * rows;
  const cov = covered === "" ? new Uint8Array(total) : await bitsOf(covered, total);
  if (!cov) return null;
  if (!vision) {
    // No vision: T11's picture, a pixel a square.
    const image = squaresImage(cols, rows, cov);
    return image ? { image, covered: cov } : null;
  }
  const s = sight ? await bitsOf(sight, total) : null;
  const image = layerImage(cols, rows, layerOf(cov, s));
  return image ? { image, covered: cov } : null;
}
