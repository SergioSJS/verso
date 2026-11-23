// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's map drawn on the table's own canvas (decided 2026-11-23: the
// table is one picture, drawn from one camera — the map, the grid, the
// walls, the light and the fog in the same frame from the same numbers).
// The map was a card of the board laid out again after each zoom (CSS
// `zoom`, a canvas cut to the view past the screen's size, a low copy
// first): each switch a chance to be drawn off its walls, black, or
// blurred. Here the picture is read once; its halves are made once (a
// pyramid, so a map seen small is not drawn from its full pixels, which
// shimmers), and each frame draws the part of the right level that is in
// view, where the board has the map card. A zoom is only a new rectangle.

/** A picture read for the table: its levels, the full one first, each half
 *  the one before. */
export type MapPicture = { w: number; h: number; levels: readonly CanvasImageSource[]; sizes: readonly { w: number; h: number }[] };

/** The smallest level's longer side. */
const SMALLEST = 256;

type Entry = { state: "loading" } | { state: "ready"; pic: MapPicture } | { state: "failed" };
const pictures = new Map<string, Entry>();
const waiting = new Map<string, Set<() => void>>();

/** The picture at `src` read for the table, or null while it loads (or
 *  could not be read); `ready` is called once when it can be drawn. */
export function mapPicture(src: string, ready: () => void): MapPicture | null {
  const was = pictures.get(src);
  if (was?.state === "ready") return was.pic;
  if (was?.state === "failed") return null;
  const cbs = waiting.get(src) ?? new Set();
  cbs.add(ready);
  waiting.set(src, cbs);
  if (was) return null;
  pictures.set(src, { state: "loading" });
  void readPicture(src).then((pic) => {
    pictures.set(src, pic ? { state: "ready", pic } : { state: "failed" });
    const all = waiting.get(src);
    waiting.delete(src);
    for (const cb of all ?? []) cb();
  });
  return null;
}

/** Whether the picture at `src` could not be read. */
export function mapFailed(src: string): boolean {
  return pictures.get(src)?.state === "failed";
}

/** Forget a picture (its file changed). */
export function forgetPicture(src: string): void {
  pictures.delete(src);
}

async function readPicture(src: string): Promise<MapPicture | null> {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  try {
    await img.decode();
  } catch {
    return null;
  }
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!(w > 0 && h > 0)) return null;
  const levels: CanvasImageSource[] = [img];
  const sizes = [{ w, h }];
  let prev: CanvasImageSource = img;
  let pw = w;
  let ph = h;
  while (Math.max(pw, ph) > SMALLEST) {
    const nw = Math.max(1, Math.round(pw / 2));
    const nh = Math.max(1, Math.round(ph / 2));
    const c = document.createElement("canvas");
    c.width = nw;
    c.height = nh;
    const ctx = c.getContext("2d");
    if (!ctx) break;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(prev, 0, 0, nw, nh);
    levels.push(c);
    sizes.push({ w: nw, h: nh });
    prev = c;
    pw = nw;
    ph = nh;
  }
  return { w, h, levels, sizes };
}

type Box = { x: number; y: number; width: number; height: number };
type View = { scrollX: number; scrollY: number; zoom: number; width: number; height: number };

/** The picture's place in `box`, kept whole and centred (as a picture
 *  card shows it), in the board's units. */
export function containIn(box: Box, w: number, h: number): Box {
  const s = Math.min(box.width / w, box.height / h);
  const cw = w * s;
  const ch = h * s;
  return { x: box.x + (box.width - cw) / 2, y: box.y + (box.height - ch) / 2, width: cw, height: ch };
}

/** The level to draw a picture `pic` shown `shown` device pixels wide: the
 *  smallest still as wide as it is shown (never drawn from fewer pixels
 *  than the screen has). */
export function levelFor(sizes: readonly { w: number }[], shown: number): number {
  let best = 0;
  for (let i = 0; i < sizes.length; i++) if ((sizes[i]?.w ?? 0) >= shown) best = i;
  return best;
}

/** Draw `pic` into `box` (board units) on `ctx` (the view's size at
 *  `dpr`): only the part in view, from the level its size on screen asks.
 *  The level drawn (0: the full picture), or -1 when none of it is in view. */
export function drawMap(ctx: CanvasRenderingContext2D, pic: MapPicture, box: Box, v: View, dpr: number): number {
  const at = containIn(box, pic.w, pic.h);
  const k = v.zoom * dpr;
  // On the screen, in device pixels, as the grid and the walls are drawn.
  const sx0 = (at.x + v.scrollX) * k;
  const sy0 = (at.y + v.scrollY) * k;
  const sw = at.width * k;
  const sh = at.height * k;
  const vw = v.width * dpr;
  const vh = v.height * dpr;
  // The part in view.
  const x0 = Math.max(0, sx0);
  const y0 = Math.max(0, sy0);
  const x1 = Math.min(vw, sx0 + sw);
  const y1 = Math.min(vh, sy0 + sh);
  if (x1 <= x0 || y1 <= y0 || sw <= 0 || sh <= 0) return -1;
  const li = levelFor(pic.sizes, sw);
  const src = pic.levels[li];
  const size = pic.sizes[li];
  if (!src || !size) return -1;
  const fx = size.w / sw;
  const fy = size.h / sh;
  ctx.drawImage(src, (x0 - sx0) * fx, (y0 - sy0) * fy, (x1 - x0) * fx, (y1 - y0) * fy, x0, y0, x1 - x0, y1 - y0);
  return li;
}
