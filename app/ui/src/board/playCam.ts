// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Play's camera on opening and as a token moves (ADR 0121 item 13; the
// gate's D2 and D10), with no DOM:
// - Play never opens with a cell under 32 px (a phone's fitted board gave
//   11 px tokens nothing could hit); when that raises the zoom it centres
//   on the tokens players move, else on every token, else the scene;
// - a player lands on a box round her tokens, 4 cells each way, her token
//   between 36 and 96 px across;
// - a token dropped within 48 px of the stage's edge (or past it) brings
//   the camera along, 96 px inside;
// - "Meu token" centres her token at no less than 44 px across;
// - a view resized just after a landing keeps the same place in its middle.
// Where the scene is larger than the view, the view is held on the scene.

import { type Box } from "./scene";
import { type Cam, fitRect } from "./play";

/** The least cell on screen when Play opens (px). */
export const OPEN_CELL = 32;
/** A player's token on landing, at least and at most (px across). */
export const LAND = { least: 36, most: 96, cells: 4 } as const;
/** A token nearer the edge than `edge` is brought `inside` the stage (px). */
export const KEEP = { edge: 48, inside: 96 } as const;
/** "Meu token": at least this many pixels across. */
export const MINE_PX = 44;

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** The camera centred on (x, y) at `zoom`. */
export const centred = (x: number, y: number, zoom: number, w: number, h: number): Cam => ({ zoom, scrollX: w / (2 * zoom) - x, scrollY: h / (2 * zoom) - y });

/** The camera that keeps the same place in the middle of a view resized
 *  from `was` to `now` (px): the scroll moves by half the change. */
export const resizedCam = (c: Cam, was: { w: number; h: number }, now: { w: number; h: number }): Cam => ({
  zoom: c.zoom,
  scrollX: c.scrollX + (now.w - was.w) / (2 * c.zoom),
  scrollY: c.scrollY + (now.h - was.h) / (2 * c.zoom),
});

/** The camera is still `c` (no pan or zoom since): half a unit of scroll. */
export const sameCam = (a: Cam, c: Cam): boolean => Math.abs(a.zoom - c.zoom) < 1e-6 && Math.abs(a.scrollX - c.scrollX) < 0.5 && Math.abs(a.scrollY - c.scrollY) < 0.5;

/** The view held on the scene along each axis where the scene is larger
 *  than it (no band of the board's paper beside the scene). */
export function holdOn(c: Cam, b: Box, w: number, h: number): Cam {
  const vw = w / c.zoom;
  const vh = h / c.zoom;
  const x0 = vw < b.width ? clamp(-c.scrollX, b.x, b.x + b.width - vw) : -c.scrollX;
  const y0 = vh < b.height ? clamp(-c.scrollY, b.y, b.y + b.height - vh) : -c.scrollY;
  return { zoom: c.zoom, scrollX: -x0, scrollY: -y0 };
}

/** The middle of some boxes; null for none. */
export function middleOf(boxes: readonly Box[]): { x: number; y: number } | null {
  if (boxes.length === 0) return null;
  let x = 0;
  let y = 0;
  for (const b of boxes) {
    x += b.x + b.width / 2;
    y += b.y + b.height / 2;
  }
  return { x: x / boxes.length, y: y / boxes.length };
}

/** The camera Play opens with, from `c` (the board's, or the scene fitted):
 *  its cell never under OPEN_CELL px; raised, centred on `players` (the
 *  tokens players move), else `all`, else the scene, held on it. */
export function openCam(c: Cam, scene: Box, cell: number | null, players: readonly Box[], all: readonly Box[], w: number, h: number): Cam {
  if (!cell || cell <= 0) return c;
  const least = OPEN_CELL / cell;
  if (c.zoom >= least) return c;
  const m = middleOf(players) ?? middleOf(all) ?? { x: scene.x + scene.width / 2, y: scene.y + scene.height / 2 };
  return holdOn(centred(m.x, m.y, least, w, h), scene, w, h);
}

/** A player's landing: her tokens' box grown by LAND.cells cells each way,
 *  fitted, her token between LAND.least and LAND.most px, held on the scene. */
export function landCam(mine: Box, side: number, cell: number, scene: Box, w: number, h: number): Cam {
  const g = LAND.cells * cell;
  const r = { x: mine.x - g, y: mine.y - g, width: mine.width + 2 * g, height: mine.height + 2 * g };
  const s = Math.max(1, side);
  const zoom = clamp(fitRect(r, w, h).zoom, LAND.least / s, LAND.most / s);
  return holdOn(centred(r.x + r.width / 2, r.y + r.height / 2, zoom, w, h), scene, w, h);
}

/** The camera moved so a token's box `b` lies KEEP.inside px within the
 *  stage, when it is nearer than KEEP.edge to an edge or past it; null
 *  when it is well inside. A stage too small for both margins centres it. */
export function keepIn(c: Cam, b: Box, w: number, h: number): Cam | null {
  const sx = (b.x + c.scrollX) * c.zoom;
  const sy = (b.y + c.scrollY) * c.zoom;
  const sw = b.width * c.zoom;
  const sh = b.height * c.zoom;
  const axis = (s: number, size: number, total: number): number => {
    if (s >= KEEP.edge && s + size <= total - KEEP.edge) return 0;
    if (total < 2 * KEEP.inside + size) return total / 2 - (s + size / 2);
    if (s < KEEP.edge) return KEEP.inside - s;
    return total - KEEP.inside - (s + size);
  };
  const dx = axis(sx, sw, w);
  const dy = axis(sy, sh, h);
  if (dx === 0 && dy === 0) return null;
  return { zoom: c.zoom, scrollX: c.scrollX + dx / c.zoom, scrollY: c.scrollY + dy / c.zoom };
}

/** "Meu token": her token in the middle, at least MINE_PX across. */
export function mineCam(c: Cam, b: Box, w: number, h: number): Cam {
  const zoom = Math.max(c.zoom, MINE_PX / Math.max(1, Math.min(b.width, b.height)));
  return centred(b.x + b.width / 2, b.y + b.height / 2, zoom, w, h);
}
