// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The map picture under fog, as tiles (ADR 0121 item 9, step T11b), the
// window's part: which tiles the view wants and at what level, when a tile
// must be asked for again (only when its own squares change), the tiles
// kept (keyed by the account's name of the tiles, dropped at sign-out), and
// the game master's device cutting the picture into the pyramid of
// 256-pixel tiles it uploads. Pure but for the canvas and the cache.

import type { FogMap as Served, FogTileAt } from "../bindings";
import { dropPictureBlobs } from "./pictureBlob";
import { smallDevice } from "./pictureCache";
import { dropTones } from "./tileTone";

/** A scene's map as tiles, as the server answers it, its box on the board
 *  read as numbers (a box that is none: the tiles are missing). */
export type FogMap = Omit<Served, "x" | "y" | "w" | "h"> & { x: number; y: number; w: number; h: number };

export function fogMapOf(m: Served): FogMap {
  const n = (v: number | null): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const [x, y, w, h] = [n(m.x), n(m.y), n(m.w), n(m.h)];
  if (x === null || y === null || w === null || h === null) return { ...m, state: m.state === "ready" ? "missing" : m.state, x: 0, y: 0, w: 0, h: 0 };
  return { ...m, x, y, w, h };
}

const rec = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Whether a scene's map card (its element) is drawn turned (the element's
 *  `angle`; its node's `verso.angle` when it has none) or flipped
 *  (`scale`). The server serves no tile of such a map while something is
 *  covered (fails closed: its tiles are laid upright in the box, review
 *  2026-12-06), by the same rule (`scene_anchor::card_turned`); the game
 *  master's window says why and cuts nothing. A crop is no turn: its part
 *  is cut ({@link cropRect}). */
export function mapTurned(el: { angle?: unknown; scale?: unknown; customData?: unknown } | null | undefined): boolean {
  if (!el) return false;
  const node = rec(rec(el.customData)?.["canvas"]) ?? rec(el);
  const verso = rec(node?.["verso"]);
  const angle = el.angle !== undefined && el.angle !== null ? el.angle : verso?.["angle"];
  if (angle !== undefined && angle !== null && angle !== 0) return true;
  const scale = el.scale;
  return scale !== undefined && scale !== null && !(Array.isArray(scale) && scale.every((n) => n === 1));
}

/** Whether a scene's map card carries a crop (`verso.crop`, readable or
 *  not): its players are served only the crop's part, as tiles (the
 *  maintainer's decision of 2026-12-06, `scene_anchor::has_crop`). */
export function mapCropped(el: { customData?: unknown } | null | undefined): boolean {
  if (!el) return false;
  const node = rec(rec(el.customData)?.["canvas"]) ?? rec(el);
  const crop = rec(node?.["verso"])?.["crop"];
  return crop !== undefined && crop !== null;
}

/** The part of a `w` × `h` picture a crop (fractions, as the card keeps
 *  them) names, in whole pixels; null when it names none. */
export function cropRect(w: number, h: number, crop: { x: number | null; y: number | null; w: number | null; h: number | null }): { x: number; y: number; w: number; h: number } | null {
  const [x, y, cw, ch] = [crop.x, crop.y, crop.w, crop.h];
  if (x === null || y === null || cw === null || ch === null) return null;
  const c = { x, y, w: cw, h: ch };
  if (![c.x, c.y, c.w, c.h].every(Number.isFinite) || c.x < 0 || c.y < 0 || c.w <= 0 || c.h <= 0) return null;
  const x0 = Math.round(c.x * w);
  const y0 = Math.round(c.y * h);
  const x1 = Math.min(w, Math.round((c.x + c.w) * w));
  const y1 = Math.min(h, Math.round((c.y + c.h) * h));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** What the game master's window does with a scene's map, from the
 *  server's state of its tiles (`table_fog_tiles`) and how his card is
 *  drawn: nothing (not needed, or ready), say it is turned (no tile is
 *  served of it while something is covered), say the server is too old to
 *  serve a cropped map as its crop (its state names no crop: it would take
 *  the whole picture's tiles), or cut — the crop's part when the server
 *  names one. */
export function cutPlan(st: { needed: boolean; ready: boolean; crop?: unknown }, card: { turned?: boolean | undefined; cropped?: boolean | undefined }): "none" | "turned" | "old-server" | "cut" {
  if (!st.needed) return "none";
  if (card.turned) return "turned";
  if (card.cropped && st.crop === undefined) return "old-server";
  return st.ready ? "none" : "cut";
}

export const TILE = 256;
/** The longest side of a map this window makes as one picture before it is
 *  cut (a drawn scene's drawing, a video's poster): it is drawn whole on a
 *  canvas, so it stays within what every device's canvas holds. */
export const SIDE_MOST = 8192;
/** The longest side of a fogged map's picture a computer cuts (ADR 0121
 *  item 15, raised 2026-12-06; the server's `fog_tiles::SIDE_MOST`): the
 *  picture is decoded whole once, and 16,384 × 16,384 (268 megapixels) is
 *  the most a computer's web view holds as one picture on a canvas
 *  (Chromium, Edge and Safari on a Mac; WebView2 and WKWebView are those). */
export const CUT_SIDE_MOST = 16384;
/** The longest side of a fogged map's picture a phone or tablet cuts
 *  (`smallDevice`): kept at 8,192 — such a web view holds far less picture
 *  memory (an iPad's canvas: 16 megapixels), and a larger cut there is not
 *  measured. */
export const SMALL_CUT_SIDE_MOST = 8192;

/** The longest side this device cuts a fogged map at. */
export function cutSideMost(small: boolean = smallDevice()): number {
  return small ? SMALL_CUT_SIDE_MOST : CUT_SIDE_MOST;
}

/** Whether a picture of `w` × `h` pixels is refused as a fogged map: past
 *  `most` on its longest side (this device's, {@link cutSideMost}), or of
 *  no size. */
export function sideRefused(w: number, h: number, most: number = cutSideMost()): boolean {
  return !(w > 0 && h > 0) || Math.max(w, h) > most;
}

/** A picture refused for its size, its size said, and the longest side that
 *  was refused it: this device's, or the server's when it is older and
 *  takes less (review 2026-12-06, render-fog-light 2: the message said "try
 *  again", which never could). */
export class PictureTooLarge extends Error {
  constructor(
    readonly width: number,
    readonly height: number,
    readonly most: number = cutSideMost(),
    /** The server refused its tiles' bytes, at most this many MB, not
     *  its side (0: its side). */
    readonly mb: number = 0,
    /** This web view could not decode it whole (blank, or refused). */
    readonly here: boolean = false,
  ) {
    super(here ? `not decoded whole here` : mb > 0 ? `tiles past ${mb} MB` : `side ${Math.max(width, height)} past ${most}`);
  }
}

/** The longest side a server's refusal of an upload names ("a fogged map
 *  is at most N pixels on its longest side"): a server older than this
 *  window takes less than it cuts; null for any other refusal. */
export function serverSideMost(message: string): number | null {
  const m = /fogged map is at most (\d+) pixels on its longest side/.exec(message);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** The MB a server's refusal of an upload says a picture's tiles may hold
 *  ("a picture's tiles hold at most N MB together": its tiles, lossless for
 *  a PNG, weigh more than the server keeps for a picture of its size);
 *  null for any other refusal. */
export function serverBytesMost(message: string): number | null {
  const m = /tiles hold at most (\d+) MB together/.exec(message);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** What the game master is told of a picture refused for its size: past
 *  the side (this device's or the server's), past the bytes its tiles may
 *  hold on the server, or more than this web view decodes whole. */
export function refusedWords(
  words: { tooLarge: (s: string, w: number, h: number, most: number) => string; tooHeavy: (s: string, mb: number) => string; tooLargeHere: (s: string, w: number, h: number) => string },
  name: string,
  e: { width: number; height: number; most: number; mb: number; here: boolean },
): string {
  if (e.here) return words.tooLargeHere(name, e.width, e.height);
  if (e.mb > 0) return words.tooHeavy(name, e.mb);
  return words.tooLarge(name, e.width, e.height, e.most);
}

/** The pictures refused for their size, by hash (the server's, of the
 *  picture's bytes): the game master's window decodes such a picture once,
 *  not again after each fog stroke; a picture made smaller has another
 *  hash and is cut. A few kept, the oldest let go. */
const tooLarge = new Map<string, { width: number; height: number; most: number; mb: number; here: boolean }>();
const TOO_LARGE_MOST = 64;

export function keepTooLarge(hash: string, e: PictureTooLarge): void {
  if (!hash) return;
  tooLarge.delete(hash);
  tooLarge.set(hash, { width: e.width, height: e.height, most: e.most, mb: e.mb, here: e.here });
  while (tooLarge.size > TOO_LARGE_MOST) {
    const first = tooLarge.keys().next().value;
    if (first === undefined) break;
    tooLarge.delete(first);
  }
}

export function tooLargeOf(hash: string): { width: number; height: number; most: number; mb: number; here: boolean } | undefined {
  return hash ? tooLarge.get(hash) : undefined;
}

/** A picture's size read from its header, before its pixels are decoded
 *  (loaded as an image, never drawn, as `sceneMaps.ts` reads it); null when
 *  it cannot be read so. */
async function pictureSide(blob: Blob): Promise<{ width: number; height: number } | null> {
  if (typeof Image === "undefined") return null;
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = "async";
  try {
    await new Promise<void>((ok, no) => {
      img.onload = () => ok();
      img.onerror = () => no(new Error("unread"));
      img.src = url;
    });
    return img.naturalWidth > 0 && img.naturalHeight > 0 ? { width: img.naturalWidth, height: img.naturalHeight } : null;
  } catch {
    return null;
  } finally {
    img.onload = null;
    img.onerror = null;
    img.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

/** The quality a painted map's tiles are encoded at, lossy WebP (item 9:
 *  "lossy at a stated quality for painted art"). */
export const PAINTED_QUALITY = 0.82;

/** The size of a level of the pyramid: each half the one below, rounded up
 *  (the core's `fog_tiles::level_size`). */
export function levelSize(w: number, h: number, level: number): [number, number] {
  let [a, b] = [Math.max(1, w), Math.max(1, h)];
  for (let i = 0; i < level; i++) [a, b] = [Math.ceil(a / 2), Math.ceil(b / 2)];
  return [a, b];
}

/** How many levels and tiles a picture's pyramid has (`maptiles::pyramid`). */
export function pyramid(w: number, h: number): { levels: number; total: number } {
  let [a, b] = [Math.max(1, w), Math.max(1, h)];
  let levels = 1;
  let total = Math.ceil(a / TILE) * Math.ceil(b / TILE);
  while (a > TILE || b > TILE) {
    [a, b] = [Math.ceil(a / 2), Math.ceil(b / 2)];
    levels++;
    total += Math.ceil(a / TILE) * Math.ceil(b / TILE);
  }
  return { levels, total };
}

/** A tile's place in the pyramid and its box on the board. */
export type TileOnBoard = FogTileAt & { box: { x: number; y: number; w: number; h: number } };

/** The level whose pixel is about one screen pixel: `scale` is screen
 *  pixels per board unit (zoom times the device's pixel ratio). */
export function levelFor(map: FogMap, scale: number): number {
  const perPixel = (scale * map.w) / Math.max(1, map.width);
  if (!(perPixel > 0)) return map.levels - 1;
  const level = Math.floor(Math.log2(1 / perPixel) + 1e-9);
  return Math.max(0, Math.min(map.levels - 1, level));
}

/** The columns and rows of `level`'s tiles that meet `view` (a box on the
 *  board, `[x0, y0, x1, y1]`), widened by `margin` tiles each way, as
 *  `[c0, c1, r0, r1]`; null when the view misses the picture. */
export function spanOf(map: FogMap, level: number, view: readonly [number, number, number, number], margin = 0): [number, number, number, number] | null {
  const k = map.w / Math.max(1, map.width);
  const span = TILE * 2 ** level;
  const cols = Math.ceil(map.width / span);
  const rows = Math.ceil(map.height / span);
  const px = (n: number): number => (n - map.x) / k;
  const py = (n: number): number => (n - map.y) / k;
  if (px(view[2]) < 0 || py(view[3]) < 0 || px(view[0]) > map.width || py(view[1]) > map.height) return null;
  const clamp = (n: number, hi: number): number => Math.max(0, Math.min(hi - 1, n));
  return [clamp(Math.floor(px(view[0]) / span) - margin, cols), clamp(Math.floor(px(view[2]) / span) + margin, cols), clamp(Math.floor(py(view[1]) / span) - margin, rows), clamp(Math.floor(py(view[3]) / span) + margin, rows)];
}

/** Whether the view `now` meets only tiles of `level` that the view `asked`
 *  wanted (its own and `margin` more each way): a view that pans within
 *  them needs no other tile; one that leaves them asks for the tiles of
 *  where it is (the view a player's tiles were asked for is the one of the
 *  last zoom, which a pan alone never changes). */
export function spanHolds(map: FogMap, level: number, asked: readonly [number, number, number, number], now: readonly [number, number, number, number], margin: number): boolean {
  const a = spanOf(map, level, asked, margin);
  const b = spanOf(map, level, now, 0);
  if (!b) return true;
  if (!a) return false;
  return b[0] >= a[0] && b[1] <= a[1] && b[2] >= a[2] && b[3] <= a[3];
}

/** The tiles of `level` that meet `view` (a box on the board, `[x0, y0, x1,
 *  y1]`), widened by `margin` tiles each way. */
export function tilesIn(map: FogMap, level: number, view: readonly [number, number, number, number], margin = 0): TileOnBoard[] {
  const at = spanOf(map, level, view, margin);
  if (!at) return [];
  const [c0, c1, r0, r1] = at;
  const k = map.w / Math.max(1, map.width);
  const span = TILE * 2 ** level;
  const out: TileOnBoard[] = [];
  for (let y = r0; y <= r1; y++) {
    for (let x = c0; x <= c1; x++) {
      const pw = Math.min(span, map.width - x * span);
      const ph = Math.min(span, map.height - y * span);
      out.push({ level, x, y, box: { x: map.x + x * span * k, y: map.y + y * span * k, w: pw * k, h: ph * k } });
    }
  }
  return out;
}

/** The squares a player is served of a scene: their grid on the board and
 *  which are covered (one byte each, `fog.ts` `squaresOf`). */
export type Squares = { x: number; y: number; step: number; cols: number; rows: number; covered: Uint8Array | null };

/** What a tile's own squares are now, as a short key: a tile is asked for
 *  again only when it changes (item 9: "a tile is re-requested only where
 *  its own mask changed"). Every square its box reaches, and which of them
 *  are covered; no fog: "clear". */
export function tileSig(sq: Squares | null, box: TileOnBoard["box"]): string {
  if (!sq || !sq.covered) return "clear";
  const c0 = Math.max(0, Math.floor((box.x - sq.x) / sq.step));
  const r0 = Math.max(0, Math.floor((box.y - sq.y) / sq.step));
  const c1 = Math.min(sq.cols - 1, Math.ceil((box.x + box.w - sq.x) / sq.step) - 1);
  const r1 = Math.min(sq.rows - 1, Math.ceil((box.y + box.h - sq.y) / sq.step) - 1);
  // FNV-1a over the covered squares' indices, and their count.
  let hash = 0x811c9dc5;
  let count = 0;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (sq.covered[r * sq.cols + c] !== 1) continue;
      count++;
      const i = r * sq.cols + c;
      hash = Math.imul(hash ^ (i & 0xff), 0x01000193);
      hash = Math.imul(hash ^ (i >>> 8), 0x01000193);
    }
  }
  return count === 0 ? "clear" : `${count}.${(hash >>> 0).toString(36)}`;
}

/** The tiles kept, as data URLs, by the account's name of the tiles (the
 *  server's `picture`, made of the picture and the account), the board,
 *  the scene, the tile and its squares' key: another account on the same
 *  device never finds them (item 14). In memory only; dropped at sign-out
 *  ({@link dropFogTiles}) and with the page. */
const held = new Map<string, string>();
const HELD_MOST = 400;

export function tileKey(map: FogMap, board: string, scene: string, t: FogTileAt, sig: string): string {
  return `${map.picture}|${board}|${scene}|${t.level}/${t.x}/${t.y}|${sig}`;
}

export function heldTile(key: string): string | undefined {
  const url = held.get(key);
  if (url !== undefined) {
    held.delete(key);
    held.set(key, url);
  }
  return url;
}

export function keepTile(key: string, url: string): void {
  held.set(key, url);
  while (held.size > HELD_MOST) {
    const oldest = held.keys().next().value;
    if (oldest === undefined) break;
    held.delete(oldest);
  }
}

/** Whether every square `box` reaches is covered in `sq`, the squares this
 *  window was served: a tile the server then does not serve is as it should
 *  be, kept as none until its squares change. */
export function tileCovered(sq: Squares | null, box: TileOnBoard["box"]): boolean {
  if (!sq || !sq.covered) return false;
  const c0 = Math.max(0, Math.floor((box.x - sq.x) / sq.step));
  const r0 = Math.max(0, Math.floor((box.y - sq.y) / sq.step));
  const c1 = Math.min(sq.cols - 1, Math.ceil((box.x + box.w - sq.x) / sq.step) - 1);
  const r1 = Math.min(sq.rows - 1, Math.ceil((box.y + box.h - sq.y) / sq.step) - 1);
  if (c1 < c0 || r1 < r0) return false;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (sq.covered[r * sq.cols + c] !== 1) return false;
  return true;
}

/** What of `box` a tile cut for the squares `was` leaves bare in `now`: the
 *  squares covered then (blank in the tile) and open now, as runs along the
 *  rows, clipped to the box (board units); the box whole when nothing was
 *  drawn there before (`was` null). Told so that they are painted the fog's
 *  dark until the tile of the new squares comes, never the board's paper
 *  (the review of 2026-12-22: cream stairs in a dark map at every step). */
export function bareRuns(was: Squares | null, now: Squares | null, box: TileOnBoard["box"]): TileOnBoard["box"][] {
  if (!was) return [box];
  if (!was.covered) return [];
  const same = now !== null && now.covered !== null && now.cols === was.cols && now.rows === was.rows && now.step === was.step;
  const out: TileOnBoard["box"][] = [];
  const c0 = Math.max(0, Math.floor((box.x - was.x) / was.step));
  const r0 = Math.max(0, Math.floor((box.y - was.y) / was.step));
  const c1 = Math.min(was.cols - 1, Math.ceil((box.x + box.w - was.x) / was.step) - 1);
  const r1 = Math.min(was.rows - 1, Math.ceil((box.y + box.h - was.y) / was.step) - 1);
  for (let r = r0; r <= r1; r++) {
    let from = -1;
    for (let c = c0; c <= c1 + 1; c++) {
      const i = r * was.cols + c;
      const bare = c <= c1 && was.covered[i] === 1 && !(same && now.covered![i] === 1);
      if (bare && from < 0) from = c;
      else if (!bare && from >= 0) {
        const x0 = Math.max(box.x, was.x + from * was.step);
        const y0 = Math.max(box.y, was.y + r * was.step);
        out.push({ x: x0, y: y0, w: Math.min(box.x + box.w, was.x + c * was.step) - x0, h: Math.min(box.y + box.h, was.y + (r + 1) * was.step) - y0 });
        from = -1;
      }
    }
  }
  return out;
}

/** `box` less the `holes` in it, as a CSS clip: the coarse tile beneath, left
 *  out where the zoom's own tile lies over it. A tile is transparent where
 *  nothing is drawn (a drawn scene, a picture with no paper of its own), so
 *  the coarse one stretched beneath showed through as a dark smudge along
 *  every line (the review of 2026-12-22). Undefined with no hole in it. */
export function lessHoles(box: TileOnBoard["box"], holes: readonly TileOnBoard["box"][]): string | undefined {
  const pct = (n: number, of: number): string => `${Math.min(100, Math.max(0, (n / of) * 100))}%`;
  const ring = (b: TileOnBoard["box"]): string => {
    const [x0, y0, x1, y1] = [pct(b.x - box.x, box.w), pct(b.y - box.y, box.h), pct(b.x + b.w - box.x, box.w), pct(b.y + b.h - box.y, box.h)];
    return `${x0} ${y0},${x1} ${y0},${x1} ${y1},${x0} ${y1},${x0} ${y0}`;
  };
  const inside = holes.filter((h) => h.x < box.x + box.w && h.x + h.w > box.x && h.y < box.y + box.h && h.y + h.h > box.y);
  // Each hole is reached from the corner and left the same way, so the way there encloses nothing.
  return inside.length === 0 ? undefined : `polygon(evenodd,${[ring(box), ...inside.map((h) => `${ring(h)},0% 0%`)].join(",")})`;
}

/** Tiles the server did not serve though this window's own squares leave
 *  some of them open (the real-app test of 2026-11-21, I2: a player's map
 *  went white for good after "Trazer todos" and a change of scene — her
 *  window asked while the server's fog or sight for her was a moment
 *  behind, was answered "none", and kept that as the tile's answer until a
 *  reload). Such a tile is asked again, later each time (1, 2, 4, 8, then
 *  every 15 s), never kept as none. */
const missed = new Map<string, { at: number; tries: number }>();
export const MISS_WAIT_MOST = 15000;

export function missTile(key: string, now = Date.now()): void {
  const was = missed.get(key);
  missed.set(key, { at: now, tries: (was?.tries ?? 0) + 1 });
  while (missed.size > HELD_MOST) {
    const oldest = missed.keys().next().value;
    if (oldest === undefined) break;
    missed.delete(oldest);
  }
}

/** How long before a missed tile is asked again (0: now, or never missed). */
export function missWait(key: string, now = Date.now()): number {
  const m = missed.get(key);
  if (!m) return 0;
  const wait = Math.min(MISS_WAIT_MOST, 1000 * 2 ** (m.tries - 1));
  return Math.max(0, m.at + wait - now);
}

export function wasMissed(key: string): boolean {
  return missed.has(key);
}

/** Tiles the server answered "later" (its pace, MASKINGS_PER_SECOND), each
 *  with the time before which it is not asked again: asked again at once,
 *  the same answer came back as fast as the server gave it (I1 of
 *  2026-11-22). Not "missed": a paced tile still counts as on its way. */
const paced = new Map<string, number>();
export const LATER_WAIT = 1000;

export function laterTile(key: string, now = Date.now()): void {
  paced.set(key, now + LATER_WAIT);
  while (paced.size > HELD_MOST) {
    const oldest = paced.keys().next().value;
    if (oldest === undefined) break;
    paced.delete(oldest);
  }
}

/** How long before a tile may be asked again: the longer of its miss wait
 *  and its pace (0: now). */
export function tileWait(key: string, now = Date.now()): number {
  const until = paced.get(key);
  return Math.max(missWait(key, now), until === undefined ? 0 : Math.max(0, until - now));
}

/** A tile served at last: no longer missed. */
export function servedTile(key: string): void {
  missed.delete(key);
  paced.delete(key);
}

/** A scene looked at anew (picked on the chip, landed on): its tiles'
 *  waits forgotten, so what it still lacks is asked at once, not after the
 *  wait a scene out of view had grown to (N2 of the real-app retest of
 *  2026-11-22: a player's map stayed white after a change of scene). The
 *  tiles kept stay. */
export function freshScene(board: string, scene: string): void {
  const mark = `|${board}|${scene}|`;
  for (const k of [...missed.keys()]) if (k.includes(mark)) missed.delete(k);
  for (const k of [...paced.keys()]) if (k.includes(mark)) paced.delete(k);
}

/** Every tile kept, dropped: at sign-out, so the next account on a shared
 *  device finds none; the pictures held for a moment too (`pictureBlob`). */
export function dropFogTiles(): void {
  held.clear();
  missed.clear();
  paced.clear();
  // The tiles decoded for drawing too (the Atlas bug hunt of 2026-12-03:
  // up to 1200 kept after sign-out, for the page's life).
  for (const img of tileImgs.values()) img.removeAttribute("src");
  tileImgs.clear();
  dropPictureBlobs();
  dropTones();
}

/** The tiles read for drawing (`fogMapView.tsx`), by their url, the latest last. */
const tileImgs = new Map<string, HTMLImageElement>();
const TILE_IMGS_MOST = 1200;
/** A tile read for drawing; null while it loads. */
export function tileImg(url: string, ready: () => void): HTMLImageElement | null {
  const was = tileImgs.get(url);
  if (was) {
    tileImgs.delete(url);
    tileImgs.set(url, was);
    return was.complete && was.naturalWidth > 0 ? was : null;
  }
  const img = new Image();
  img.decoding = "async";
  img.onload = ready;
  img.src = url;
  tileImgs.set(url, img);
  while (tileImgs.size > TILE_IMGS_MOST) {
    const first = tileImgs.keys().next().value;
    if (first === undefined) break;
    tileImgs.delete(first);
  }
  return null;
}

/** How many tiles are kept decoded for drawing (a test's measure). */
export function tileImgCount(): number {
  return tileImgs.size;
}

export function heldCount(): number {
  return held.size;
}

/** Whether a picture's tiles are cut lossy (painted art: a photo-like
 *  JPEG or WebP) or lossless (a drawn map: PNG) — item 9's two kinds, told
 *  by the picture's format (*chosen in the code*). */
export const isPainted = (path: string): boolean => /\.(jpe?g|webp|avif)$/i.test(path);

const toBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result);
      resolve(s.slice(s.indexOf(",") + 1));
    };
    r.onerror = () => reject(r.error ?? new Error("read"));
    r.readAsDataURL(blob);
  });

const encode = (c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> => new Promise((resolve) => c.toBlob(resolve, type, quality));

/** The most of tiles' base64 in one upload: the server takes 1 MiB a
 *  message (`verso-server::inflight::SMALL`); the rest is the message's
 *  JSON (the scene, the hash, the sizes). */
export const PUT_MOST = 880_000;
/** A tile's own JSON round its bytes (`{"level":…,"x":…,"y":…,"data":""}`). */
const TILE_OVERHEAD = 64;

/** One tile cut: its place and its bytes (WebP or PNG) in base64. */
export type CutTile = { level: number; x: number; y: number; data: string };

/** Where a cut's time went, in milliseconds (the window's measure, read
 *  by a test from `__VERSO_TEST__.fogCuts`): the picture decoded, the tiles
 *  drawn, encoded, made base64, and the cutting held up waiting for the
 *  upload before it; and the whole. */
export type CutTimes = { decode: number; draw: number; encode: number; base64: number; waited: number; total: number; tiles: number; bytes: number };

/** The most pixels of a picture a cut decodes without checking what it
 *  got: 8,192 × 8,192, what a cut always decoded (ADR 0121 item 15). A
 *  larger picture is looked at in a few points once decoded: WebKit (the
 *  Linux app's, measured 2026-12-06) decodes a picture of 134 megapixels
 *  or more into a bitmap of the right size with every pixel blank (11,000²
 *  decodes), and its tiles would go up blank. Such a picture is refused on
 *  that device, its size said, never cut blank. (Cutting it in bands of
 *  rows decoded one at a time works there, but held 5 GB for a 12,288²
 *  picture, against 1.7 GB for 8,192² whole: not taken.) */
export const CHECKED_PIXELS = 8192 * 8192;

/** Whether `bmp`, a picture decoded whole, came out blank though the
 *  picture is not: every one of nine points transparent, and the middle
 *  one not, decoded on its own from `blob`. */
async function decodedBlank(bmp: ImageBitmap, blob: Blob): Promise<boolean> {
  const c = document.createElement("canvas");
  c.width = 3;
  c.height = 3;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  const at = (n: number, of: number): number => Math.min(of - 1, Math.floor(((2 * n + 1) * of) / 6));
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) ctx.drawImage(bmp, at(i, bmp.width), at(j, bmp.height), 1, 1, i, j, 1, 1);
  const px = ctx.getImageData(0, 0, 3, 3).data;
  for (let k = 3; k < px.length; k += 4) if (px[k] !== 0) return false;
  const one = await createImageBitmap(blob, at(1, bmp.width), at(1, bmp.height), 1, 1);
  try {
    ctx.clearRect(0, 0, 3, 3);
    ctx.drawImage(one, 0, 0);
    return ctx.getImageData(0, 0, 1, 1).data[3] !== 0;
  } finally {
    one.close();
    c.width = 0;
    c.height = 0;
  }
}


/** The picture `blob` cut by this device into the pyramid of 256-pixel
 *  tiles (ADR 0121 item 9, Q6 (b2)): decoded once by the browser, each tile
 *  drawn from it at its level and encoded — lossy WebP at
 *  {@link PAINTED_QUALITY} for painted art where the webview encodes WebP,
 *  else PNG (a drawn map, or a webview that encodes no WebP: the server
 *  keeps a PNG tile as lossless WebP). `each` is given the tiles a few at a
 *  time, never more than {@link PUT_MOST} of base64 at once, coarsest level
 *  last, one part at a time and in order; the next part is cut while the
 *  one before is being uploaded (the cutting and the network overlap).
 *  A picture of more than {@link CHECKED_PIXELS} this web view decodes
 *  blank, or will not decode, is refused ({@link PictureTooLarge}, `here`).
 *  Refused past `most` on its longest side (this device's,
 *  {@link cutSideMost}), read from the picture's header before its pixels
 *  are decoded. A canvas is cut as a picture is: a drawn scene's drawing,
 *  made one picture by the window (`drawnMap.ts`).
 *  With `crop` (a cropped map card, the maintainer's decision of
 *  2026-12-06), only that part of the picture is cut: the decoded picture
 *  is copied to a bitmap of the part's pixels alone ({@link cropRect}) and
 *  let go before a tile is drawn, so no pixel outside the crop reaches a
 *  tile, its smoothing at the edge included; the tiles' pyramid and the
 *  size said are the part's. The side refused is still the whole
 *  picture's: it is decoded whole here. */
export async function cutPicture(
  blob: Blob | HTMLCanvasElement,
  painted: boolean,
  each: (tiles: CutTile[], done: number, total: number) => Promise<void>,
  sized: (width: number, height: number) => void = () => undefined,
  most: number = cutSideMost(),
  crop: { x: number | null; y: number | null; w: number | null; h: number | null } | null = null,
): Promise<{ width: number; height: number; times: CutTimes }> {
  const t0 = performance.now();
  const times: CutTimes = { decode: 0, draw: 0, encode: 0, base64: 0, waited: 0, total: 0, tiles: 0, bytes: 0 };
  // Its size first, from its header: a picture past the side is refused
  // before its pixels are decoded (hundreds of MB for a large map).
  const side = blob instanceof Blob ? await pictureSide(blob) : { width: blob.width, height: blob.height };
  if (side && sideRefused(side.width, side.height, most)) throw new PictureTooLarge(side.width, side.height, most);
  let bmp: ImageBitmap;
  if (!(blob instanceof Blob) || side === null || side.width * side.height <= CHECKED_PIXELS) bmp = await createImageBitmap(blob);
  else {
    // Past 8,192²: refused on a web view that cannot decode it whole.
    const here = new PictureTooLarge(side.width, side.height, most, 0, true);
    try {
      bmp = await createImageBitmap(blob);
    } catch {
      throw here;
    }
    let blank = true;
    try {
      blank = await decodedBlank(bmp, blob);
    } catch {
      // Not to be told from a blank decode: refused, never cut blank.
    }
    if (blank) {
      bmp.close();
      throw here;
    }
  }
  if (crop) {
    const r = cropRect(bmp.width, bmp.height, crop);
    if (!r) {
      bmp.close();
      throw new Error("the map card's crop names no part of the picture");
    }
    let part: ImageBitmap;
    try {
      part = await createImageBitmap(bmp, r.x, r.y, r.w, r.h);
    } finally {
      bmp.close();
    }
    bmp = part;
  }
  times.decode = performance.now() - t0;
  const { width, height } = bmp;
  // The part being uploaded: awaited before the next is handed over, so
  // the parts reach the server in order and the last one last.
  let sending: Promise<void> = Promise.resolve();
  const send = async (tiles: CutTile[], done: number, total: number): Promise<void> => {
    const w = performance.now();
    await sending;
    times.waited += performance.now() - w;
    sending = each(tiles, done, total);
  };
  try {
    if (sideRefused(width, height, most)) throw new PictureTooLarge(width, height, most);
    sized(width, height);
    const { levels, total } = pyramid(width, height);
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.imageSmoothingQuality = "high";
    let done = 0;
    let batch: CutTile[] = [];
    let bytes = 0;
    /** The tile canvas made `tw` × `th` and cleared. */
    const fresh = (tw: number, th: number): void => {
      if (c.width !== tw || c.height !== th) {
        c.width = tw;
        c.height = th;
      } else ctx.clearRect(0, 0, tw, th);
    };
    /** The tile drawn on the canvas, encoded and put in the part sent. */
    const put = async (level: number, x: number, y: number): Promise<void> => {
      let t = performance.now();
      let out = painted ? await encode(c, "image/webp", PAINTED_QUALITY) : null;
      if (!out || out.type !== "image/webp") out = await encode(c, "image/png");
      if (!out) throw new Error("encode");
      times.encode += performance.now() - t;
      t = performance.now();
      const data = await toBase64(out);
      times.base64 += performance.now() - t;
      times.bytes += out.size;
      // Each upload stays under the server's 1 MB a message (a
      // command's arguments, `verso-server::inflight::SMALL`): sent
      // before the tile that would carry it past.
      if (batch.length > 0 && (batch.length >= 48 || bytes + data.length + TILE_OVERHEAD > PUT_MOST)) {
        await send(batch, done, total);
        batch = [];
        bytes = 0;
      }
      batch.push({ level, x, y, data });
      bytes += data.length + TILE_OVERHEAD;
      done++;
    };
    /** The levels from `first` cut from `src`, the picture at `sw` × `sh`
     *  pixels. */
    const levelsFrom = async (src: CanvasImageSource, sw: number, sh: number, first: number): Promise<void> => {
      for (let level = first; level < levels; level++) {
        const [lw, lh] = levelSize(width, height, level);
        const k = sw / lw;
        for (let y = 0; y * TILE < lh; y++) {
          for (let x = 0; x * TILE < lw; x++) {
            const tw = Math.min(TILE, lw - x * TILE);
            const th = Math.min(TILE, lh - y * TILE);
            const t = performance.now();
            fresh(tw, th);
            const sx = x * TILE * k;
            const sy = y * TILE * k;
            ctx.drawImage(src, sx, sy, Math.min(sw - sx, tw * k), Math.min(sh - sy, th * (sh / lh)), 0, 0, tw, th);
            times.draw += performance.now() - t;
            await put(level, x, y);
          }
        }
      }
    };
    await levelsFrom(bmp, width, height, 0);
    await send(batch, done, total);
    const w = performance.now();
    await sending;
    times.waited += performance.now() - w;
    times.tiles = done;
    times.total = performance.now() - t0;
    return { width, height, times };
  } catch (e) {
    // A part still being uploaded when the cutting failed: its own failure
    // is not left unheard.
    sending.catch(() => undefined);
    throw e;
  } finally {
    bmp.close();
  }
}
