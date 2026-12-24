// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// How light a player's map is, read from the pieces she is served: her
// window has no file to read it from (`gridInk.ts` chooses the grid's
// automatic colour by it). Before, a map in pieces counted as dark whatever
// it was, and a video's still as the page: near-black lines over a dark
// blue map (the play test of 2026-12-22). A few pieces are read, once each,
// made 8 × 8 pixels; what is covered in them says nothing.

import { meanLuminance } from "./gridInk";

/** Pieces read of a scene: enough for its tone, whatever is explored next. */
const READ_MOST = 12;
const SIDE = 8;
/** The fog's own colour (`fogDraw.ts` FOG), as a covered part may be drawn. */
const FOG = [28, 30, 40] as const;

/** A scene's key here: its board, its frame and the picture it shows. */
export const toneKey = (board: string, scene: string, picture: string): string => `${board}\u0000${scene}\u0000${picture}`;

type Tone = { sum: number; n: number; seen: Set<string>; said: number | null };
const tones = new Map<string, Tone>();

/** The pixels of a small piece that are of the map: the covered ones
 *  (transparent, or of the fog's colour) made transparent. */
export function openPixels(px: Uint8ClampedArray): Uint8ClampedArray {
  const out = px.slice();
  for (let i = 0; i + 3 < out.length; i += 4) {
    if (FOG.every((c, k) => Math.abs((out[i + k] ?? 0) - c) <= 4)) out[i + 3] = 0;
  }
  return out;
}

/** A piece of the scene `key`'s map drawn: read once. True when the tone
 *  said until now is no longer right, and the grid is to be drawn again. */
export function hearTile(key: string, url: string, img: CanvasImageSource): boolean {
  let t = tones.get(key);
  if (!t) tones.set(key, (t = { sum: 0, n: 0, seen: new Set(), said: null }));
  if (t.n >= READ_MOST || t.seen.has(url)) return false;
  t.seen.add(url);
  const c = document.createElement("canvas");
  c.width = SIDE;
  c.height = SIDE;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return false;
  let l: number | null = null;
  try {
    g.drawImage(img, 0, 0, SIDE, SIDE);
    l = meanLuminance(openPixels(g.getImageData(0, 0, SIDE, SIDE).data));
  } catch {
    return false;
  }
  return l !== null && addTone(t, l);
}

function addTone(t: Tone, l: number): boolean {
  t.sum += l;
  t.n++;
  const now = t.sum / t.n;
  const far = t.said === null || Math.abs(now - t.said) > 0.05;
  if (far) t.said = now;
  return far;
}

/** The mean luminance of what this window was served of the scene's map;
 *  null before a piece came. */
export const toneOf = (key: string): number | null => tones.get(key)?.said ?? null;

/** A map that cannot be read here, or not yet: taken as a game map usually
 *  is, dark. */
const DARK_MAP = 0.06;

/** How light the ground under a scene's grid is: its map's picture, read here
 *  (`own`) or from the pieces served; the page's (`page`) where the scene has
 *  no map or is drawn. `own` is undefined for a scene with no map card here,
 *  null for one whose picture is not read yet. A map answered "none" is no
 *  dark map: a player's grid was white on the light page (the iPad at a
 *  table, 2026-12-23). */
export function groundLight(own: number | null | undefined, map: { state: string; drawn?: boolean | undefined; picture: string } | undefined, key: (picture: string) => string, page: number): number {
  const pieces = map && map.state !== "none" && map.drawn !== true ? (toneOf(key(map.picture)) ?? DARK_MAP) : null;
  return own !== undefined ? (own ?? pieces ?? DARK_MAP) : (pieces ?? page);
}

/** Every tone let go (signed out: `dropFogTiles`). */
export const dropTones = (): void => tones.clear();
