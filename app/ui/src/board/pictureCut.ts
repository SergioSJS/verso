// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A large picture drawn for the view only (the triage of 2026-11-19, item
// 5). The real Mac app's web view painted the wrong pixels of a picture
// laid out very large — a map at 1400 % on the board, 1585 % in Jogar,
// about 25,800 × 19,400 device pixels — inside a box that was right to
// 0.02 px: the map stood off its walls, or showed another room. The
// picture is therefore never laid out larger than the view: the part of it
// the view shows is drawn into a canvas the size of that part, in device
// pixels, from the picture's own pixels (`drawImage` with a source and a
// destination rectangle). What is here is the arithmetic, with no page:
// where the canvas stands in its container, how many pixels it holds, and
// which part of the picture lands where in it.

/** A rectangle: its corner, width and height. */
export type Box = { x: number; y: number; w: number; h: number };

/** No tile of a picture (a map's, a player's fog map's) is laid out wider
 *  or taller than this many device pixels. The web view painted a picture
 *  right at 23,962 device pixels wide and wrong at 25,805: a third of that
 *  leaves room, and a tile this size is still a single draw. */
export const LAID_OUT_MAX = 8192;

/** The backing's size goes up in steps of this many device pixels, so a
 *  view panning past a picture's edge does not make the canvas anew each
 *  frame; what the steps add past the picture is left clear. */
export const BACKING_STEP = 64;

/** What to draw: the canvas's box in its container's own pixels (CSS px),
 *  its backing in device pixels, and the part of the picture (`s*`, in
 *  the picture's pixels) drawn where in the backing (`d*`, device px). */
export type Cut = {
  left: number;
  top: number;
  width: number;
  height: number;
  bw: number;
  bh: number;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
};

/** The picture `natural` (its pixels) shown in `pic`, cut to `clip`, both
 *  in the container's own pixels; `scale` is how many device pixels one of
 *  the container's pixels covers on the screen (the zoom the container is
 *  scaled by, times the screen's pixel ratio). `null` when nothing of the
 *  picture is in view. The canvas starts on the container's device-pixel
 *  grid: a view that only moves, with the whole picture in it, gives the
 *  same cut and draws nothing again. */
export function pictureCut(pic: Box, clip: Box, natural: { w: number; h: number }, scale: number, step = BACKING_STEP): Cut | null {
  if (!(pic.w > 0 && pic.h > 0 && natural.w > 0 && natural.h > 0 && scale > 0)) return null;
  const x0 = Math.max(pic.x, clip.x);
  const y0 = Math.max(pic.y, clip.y);
  const x1 = Math.min(pic.x + pic.w, clip.x + clip.w);
  const y1 = Math.min(pic.y + pic.h, clip.y + clip.h);
  if (!(x1 > x0 && y1 > y0)) return null;
  // The canvas's corner on the device-pixel grid, outward; its size up to
  // the next step (never under one pixel).
  const eps = 1e-6;
  const gx = Math.floor(x0 * scale + eps);
  const gy = Math.floor(y0 * scale + eps);
  const need = (a: number, b: number): number => Math.max(1, Math.ceil(b * scale - eps) - a);
  const up = (n: number): number => (step > 1 ? Math.ceil(n / step) * step : n);
  const bw = up(need(gx, x1));
  const bh = up(need(gy, y1));
  // The picture's pixels per container pixel, and the part in view.
  const kx = natural.w / pic.w;
  const ky = natural.h / pic.h;
  const clampTo = (n: number, hi: number): number => Math.max(0, Math.min(hi, n));
  const sx = clampTo((x0 - pic.x) * kx, natural.w);
  const sy = clampTo((y0 - pic.y) * ky, natural.h);
  const sw = clampTo((x1 - pic.x) * kx, natural.w) - sx;
  const sh = clampTo((y1 - pic.y) * ky, natural.h) - sy;
  if (!(sw > 0 && sh > 0)) return null;
  return {
    left: gx / scale,
    top: gy / scale,
    width: bw / scale,
    height: bh / scale,
    bw,
    bh,
    sx,
    sy,
    sw,
    sh,
    dx: x0 * scale - gx,
    dy: y0 * scale - gy,
    dw: (x1 - x0) * scale,
    dh: (y1 - y0) * scale,
  };
}

/** The same cut gives the same pixels: a key to draw again only on a
 *  change (with what is drawn from, told by the caller). */
export function cutKey(c: Cut): string {
  const r = (n: number): string => n.toFixed(3);
  return `${r(c.left)},${r(c.top)},${c.bw},${c.bh},${r(c.sx)},${r(c.sy)},${r(c.sw)},${r(c.sh)},${r(c.dx)},${r(c.dy)},${r(c.dw)},${r(c.dh)}`;
}

/** The picture fitted in a box, centred: `object-fit: contain`. */
export function contain(box: Box, natural: { w: number; h: number }): Box {
  if (!(natural.w > 0 && natural.h > 0 && box.w > 0 && box.h > 0)) return box;
  const k = Math.min(box.w / natural.w, box.h / natural.h);
  const w = natural.w * k;
  const h = natural.h * k;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** The coarsest level of a picture's tiles laid out no larger than
 *  `LAID_OUT_MAX`: a tile of level L spans `tile · 2^L` of the picture's
 *  pixels, laid out at `perPixel` device pixels each. Never finer than
 *  `level` (the zoom's own) nor coarser than `top` (the whole picture). */
export function coarseLevel(tile: number, perPixel: number, level: number, top: number, max = LAID_OUT_MAX): number {
  if (!(perPixel > 0 && tile > 0)) return top;
  const fits = Math.floor(Math.log2(max / (tile * perPixel)) + 1e-9);
  return Math.max(level, Math.min(top, fits));
}

/** Draw `c` from `src` into `canvas`, sized and placed for it (or hidden
 *  for nothing). Returns the milliseconds the draw took. */
export function drawCut(canvas: HTMLCanvasElement, src: CanvasImageSource | null, c: Cut | null): number {
  const t0 = performance.now();
  const st = canvas.style;
  if (!c || !src) {
    st.display = "none";
    return 0;
  }
  st.display = "";
  st.left = `${c.left}px`;
  st.top = `${c.top}px`;
  st.width = `${c.width}px`;
  st.height = `${c.height}px`;
  if (canvas.width !== c.bw || canvas.height !== c.bh) {
    canvas.width = c.bw;
    canvas.height = c.bh;
  }
  const g = canvas.getContext("2d");
  if (!g) return 0;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, c.bw, c.bh);
  g.imageSmoothingEnabled = true;
  // Shrunk, the picture's pixels are averaged; enlarged, they are spread
  // as an <img> spreads them (and as cheaply).
  g.imageSmoothingQuality = c.dw < c.sw ? "high" : "low";
  g.drawImage(src, c.sx, c.sy, c.sw, c.sh, c.dx, c.dy, c.dw, c.dh);
  return performance.now() - t0;
}
