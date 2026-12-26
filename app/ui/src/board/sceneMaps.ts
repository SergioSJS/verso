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
// The pictures are held within a budget and let go with the last board, a
// map larger than the device decodes is decoded smaller, and one that could
// not be read is tried again (`pictureCache.ts`, the Atlas bug hunt of
// 2026-12-03).

import { onCanvasesLost } from "./canvasLoss";
import { type Held, type Holder, PictureCache, smallDevice } from "./pictureCache";
import { pictureBlob } from "./pictureBlob";

/** A picture read for the table: its levels, the full one first, each half
 *  the one before. `w`, `h`: the picture's own size (where it lies in its
 *  card); the first level may be smaller (`decodeSize`). */
export type MapPicture = { w: number; h: number; levels: readonly CanvasImageSource[]; sizes: readonly { w: number; h: number }[] };

/** The smallest level's longer side. */
const SMALLEST = 256;

/** What the maps may hold on a device (the Atlas bug hunt of 2026-12-03,
 *  *chosen in the code*): `pixels`, the most a map is decoded at — a larger
 *  one is decoded smaller, never whole, in its same place; `bytes`, what
 *  the maps no board draws now may hold together. A map decoded whole with
 *  its halves holds about 5.3 bytes a pixel: a phone's web view is stopped
 *  long before a 100-megapixel photograph's 530 MB (the "bare paper" of
 *  2026-11-22). */
export type MapLimits = { pixels: number; bytes: number };
const MB = 1024 * 1024;
export const DESKTOP_MAPS: MapLimits = { pixels: 64_000_000, bytes: 640 * MB };
export const PHONE_MAPS: MapLimits = { pixels: 16_000_000, bytes: 192 * MB };
export const mapLimits = (small: boolean): MapLimits => (small ? PHONE_MAPS : DESKTOP_MAPS);

/** The size a picture `w` × `h` is decoded at: itself up to `most` pixels,
 *  else scaled down to fit them, its proportions kept. */
export function decodeSize(w: number, h: number, most: number): { w: number; h: number } {
  if (w * h <= most) return { w, h };
  const s = Math.sqrt(most / (w * h));
  return { w: Math.max(1, Math.floor(w * s)), h: Math.max(1, Math.floor(h * s)) };
}

let limits = DESKTOP_MAPS;
/** How each picture read lets its memory go. */
const freeing = new WeakMap<MapPicture, () => void>();
const cache = new PictureCache<MapPicture>({
  read: (src) => readPicture(src, limits.pixels),
  free: (pic) => freeing.get(pic)?.(),
  budget: () => limits.bytes,
});
// A canvas reset by the graphics process (canvasLoss.ts): the halves are blank.
onCanvasesLost(() => cache.drop());

/** A board's hold on the maps (released when the board closes: every map
 *  let go with the last board); `again` draws the board again. The limits
 *  are the device's (`smallDevice`), never the window's layout. */
export function holdMaps(again: () => void, small: boolean = smallDevice()): Holder {
  limits = mapLimits(small);
  return cache.hold(again);
}

/** The picture at `src` read for the table, or null while it loads (or
 *  could not be read); `ready` is called when it can be drawn. */
export function mapPicture(src: string, ready: () => void, by: Holder): MapPicture | null {
  return cache.get(src, ready, by);
}

/** The map at `src` for a frame of the view `v`, its card at `box`: one
 *  in or near the view is drawn by `by` this frame and never let go; one
 *  farther off may be let go past the budget, and is read ahead only while
 *  the budget allows (`PictureCache.ahead`). Null while it is read (a map
 *  coming back into view shows its card's copy meanwhile). */
export function mapFor(src: string, box: Box, v: View, ready: () => void, by: Holder): MapPicture | null {
  return nearView(box, v) ? cache.get(src, ready, by) : cache.ahead(src, ready);
}

/** Whether `box` (board units) lies in the view `v` or within half a view
 *  of it on any side, so a pan finds a map near the edge already read. A
 *  few comparisons, nothing made: it runs for every scene in every frame. */
export function nearView(box: Box, v: View): boolean {
  if (!(v.zoom > 0) || !(v.width > 0) || !(v.height > 0)) return true;
  const w = v.width / v.zoom;
  const h = v.height / v.zoom;
  const x0 = -v.scrollX - w / 2;
  const y0 = -v.scrollY - h / 2;
  return box.x < x0 + 2 * w && box.x + box.width > x0 && box.y < y0 + 2 * h && box.y + box.height > y0;
}

/** Whether the picture at `src` could not be read, and is no longer tried
 *  until the folder's files are listed again. */
export function mapGaveUp(src: string): boolean {
  return cache.gaveUp(src);
}

/** The picture's file changed: read it again (the one before drawn meanwhile). */
export function mapChanged(src: string): void {
  cache.refresh(src);
}

/** The folder's files were listed: every map that gave up is tried again. */
export function mapsRetry(): void {
  cache.retryGaveUp();
}

/** The bytes the maps hold now, decoded. */
export function mapBytes(): number {
  return cache.bytes();
}

const emptied = (c: CanvasImageSource): void => {
  if (typeof ImageBitmap !== "undefined" && c instanceof ImageBitmap) c.close();
  else if (typeof HTMLCanvasElement !== "undefined" && c instanceof HTMLCanvasElement) {
    c.width = 0;
    c.height = 0;
  }
};

/** The picture `blob` (shown by `img`, loaded, not decoded) at `size`,
 *  never decoded whole where the web view can decode it smaller. */
async function shrunk(blob: Blob, img: HTMLImageElement, size: { w: number; h: number }): Promise<CanvasImageSource | null> {
  const canvas = (from: CanvasImageSource): HTMLCanvasElement | null => {
    const c = document.createElement("canvas");
    c.width = size.w;
    c.height = size.h;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(from, 0, 0, size.w, size.h);
    return c;
  };
  try {
    const bmp = await createImageBitmap(blob, { resizeWidth: size.w, resizeHeight: size.h, resizeQuality: "high" });
    if (bmp.width === size.w && bmp.height === size.h) return bmp;
    // The size not taken (or the picture turned by its EXIF): drawn to it.
    const c = Math.abs(bmp.width / bmp.height - size.w / size.h) < 0.02 ? canvas(bmp) : canvas(img);
    bmp.close();
    return c;
  } catch {
    return canvas(img);
  }
}

async function readPicture(src: string, most: number): Promise<Held<MapPicture> | null> {
  // The bytes the card's copy, the anchor's hash and the brightness read
  // too: one download (pictureBlob.ts).
  const blob = await pictureBlob(src);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = "async";
  const letGo = (): void => {
    img.onload = null;
    img.onerror = null;
    img.removeAttribute("src");
    URL.revokeObjectURL(url);
  };
  try {
    // Loaded, not decoded: its size read before its pixels (the guard).
    await new Promise<void>((ok, no) => {
      img.onload = () => ok();
      img.onerror = () => no(new Error("unread"));
      img.src = url;
    });
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!(w > 0 && h > 0)) {
      letGo();
      return null;
    }
    const size = decodeSize(w, h, most);
    let top: CanvasImageSource;
    let release: () => void;
    if (size.w === w && size.h === h) {
      await img.decode();
      top = img;
      release = letGo;
    } else {
      const small = await shrunk(blob, img, size);
      letGo();
      if (!small) return null;
      top = small;
      release = () => emptied(small);
    }
    const levels: CanvasImageSource[] = [top];
    const sizes = [size];
    const made: HTMLCanvasElement[] = [];
    let prev: CanvasImageSource = top;
    let pw = size.w;
    let ph = size.h;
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
      made.push(c);
      sizes.push({ w: nw, h: nh });
      prev = c;
      pw = nw;
      ph = nh;
    }
    const pic: MapPicture = { w, h, levels, sizes };
    freeing.set(pic, () => {
      release();
      for (const c of made) emptied(c);
    });
    return { value: pic, bytes: sizes.reduce((n, s) => n + s.w * s.h * 4, 0) };
  } catch {
    letGo();
    return null;
  }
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

/** The paper of a map still being read: its card's place, so what
 *  Excalidraw writes on a card of its own does not show through (it said
 *  "Empty Web-Embed" there, in English, 2026-12-22). */
export function drawWaiting(ctx: CanvasRenderingContext2D, box: Box, v: View, dpr: number, paper: string): void {
  const k = v.zoom * dpr;
  ctx.fillStyle = paper;
  ctx.fillRect((box.x + v.scrollX) * k, (box.y + v.scrollY) * k, box.width * k, box.height * k);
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
