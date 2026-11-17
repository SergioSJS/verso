// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The fog drawn over the board (ADR 0121 item 8, step T11a), on the grid's
// canvas, once per frame and only when the view or the fog changed:
//
// - to the game master, his strokes as he painted them, half transparent
//   (he sees the map under them), on a canvas of the view's size;
// - to a player, the squares she is served, solid, as one small picture
//   (a pixel a square) scaled to the scene — never a shape per square.
//   Under them she was served nothing anyway: the fog drawn is the edge of
//   what reached her. Her own tokens stay drawn (I3).

import type { FogOp, Painted } from "./fog";
import type { Box } from "./scene";
import type { ViewNow } from "./sceneDraw";

/** A scene's fog as the canvas draws it. */
export type FogDrawn =
  | { box: Box; painted: Painted; preview: FogOp | null }
  | { box: Box; squares: { cols: number; rows: number; step: number; image: CanvasImageSource } | null; own: readonly Box[] };

const FOG = "rgb(28,30,40)";
/** How opaque the game master's fog is: he sees the map through it. */
const GM_ALPHA = 0.55;

let off: HTMLCanvasElement | null = null;

function path(c: CanvasRenderingContext2D, o: FogOp, X: (x: number) => number, Y: (y: number) => number, z: number): void {
  c.beginPath();
  if (o[0] === "rect") {
    c.rect(X(o[2]), Y(o[3]), o[4] * z, o[5] * z);
    c.fill();
    return;
  }
  const pts = o[0] === "poly" ? o[2] : o[3];
  for (let i = 0; i < pts.length; i += 2) {
    if (i === 0) c.moveTo(X(pts[0]!), Y(pts[1]!));
    else c.lineTo(X(pts[i]!), Y(pts[i + 1]!));
  }
  if (o[0] === "poly") {
    c.closePath();
    c.fill("evenodd");
    return;
  }
  if (pts.length === 2) c.lineTo(X(pts[0]!) + 0.01, Y(pts[1]!));
  c.lineWidth = o[2] * 2 * z;
  c.stroke();
}

/** The fog of `scenes` in the view `v`; the time it took, in ms. */
export function drawFogs(ctx: CanvasRenderingContext2D, scenes: readonly FogDrawn[], v: ViewNow, dpr: number): number {
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  const z = v.zoom * dpr;
  if (v.width <= 0 || z <= 0 || scenes.length === 0) return 0;
  const sx = (x: number): number => (x + v.scrollX) * z;
  const sy = (y: number): number => (y + v.scrollY) * z;
  const vx0 = -v.scrollX;
  const vy0 = -v.scrollY;
  const vx1 = vx0 + v.width / v.zoom;
  const vy1 = vy0 + v.height / v.zoom;
  const inView = (b: Box): boolean => b.x < vx1 && b.x + b.width > vx0 && b.y < vy1 && b.y + b.height > vy0;
  for (const s of scenes) {
    if (!inView(s.box)) continue;
    const b = s.box;
    if ("painted" in s) {
      // His strokes, composed on a canvas of their own: a reveal takes fog
      // away from what is under it there, never the grid's lines.
      off ??= document.createElement("canvas");
      if (off.width !== ctx.canvas.width || off.height !== ctx.canvas.height) {
        off.width = ctx.canvas.width;
        off.height = ctx.canvas.height;
      }
      const c = off.getContext("2d");
      if (!c) continue;
      c.clearRect(0, 0, off.width, off.height);
      c.save();
      c.beginPath();
      c.rect(sx(b.x), sy(b.y), b.width * z, b.height * z);
      c.clip();
      c.fillStyle = FOG;
      c.strokeStyle = FOG;
      c.lineCap = "round";
      c.lineJoin = "round";
      if (s.painted.base === "covered") c.fillRect(sx(b.x), sy(b.y), b.width * z, b.height * z);
      const X = (x: number): number => sx(b.x + x);
      const Y = (y: number): number => sy(b.y + y);
      for (const o of s.preview ? [...s.painted.ops, s.preview] : s.painted.ops) {
        c.globalCompositeOperation = o[1] === "reveal" ? "destination-out" : "source-over";
        path(c, o, X, Y, z);
      }
      c.restore();
      ctx.save();
      ctx.globalAlpha = GM_ALPHA;
      ctx.drawImage(off, 0, 0);
      ctx.restore();
      continue;
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx(b.x), sy(b.y), b.width * z, b.height * z);
    ctx.clip();
    if (!s.squares) {
      // Not read: the scene covered whole.
      ctx.fillStyle = FOG;
      ctx.fillRect(sx(b.x), sy(b.y), b.width * z, b.height * z);
    } else {
      const q = s.squares;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(q.image, sx(b.x), sy(b.y), q.cols * q.step * z, q.rows * q.step * z);
    }
    // Her own tokens: hers to see wherever they stand.
    for (const t of s.own) ctx.clearRect(sx(t.x), sy(t.y), t.width * z, t.height * z);
    ctx.restore();
  }
  return typeof performance !== "undefined" ? performance.now() - t0 : 0;
}

/** The small picture of a player's squares: a pixel a square, the covered
 *  ones the fog's colour, the rest clear. */
export function squaresImage(cols: number, rows: number, squares: Uint8Array): HTMLCanvasElement | null {
  const c = document.createElement("canvas");
  c.width = cols;
  c.height = rows;
  const g = c.getContext("2d");
  if (!g) return null;
  const img = g.createImageData(cols, rows);
  for (let i = 0; i < squares.length; i++) {
    if (!squares[i]) continue;
    img.data[i * 4] = 28;
    img.data[i * 4 + 1] = 30;
    img.data[i * 4 + 2] = 40;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
