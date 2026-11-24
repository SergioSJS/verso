// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The lights of a board as the game master's window holds them, and their
// reach as a player is served it (`verso.scene.glow`: `rings` and `lit`).
// A player's masks are drawn round at the lights' reach from what she is
// served; his masks (a token's view, the players' fog) are drawn by the
// same functions and are served no glow, so the same is worked out here
// from the lights and the walls he holds — without it his were cut along
// the squares' chords, a ramp where a torch's circle met a wall (the
// maintainer, 2026-11-23). Pure: numbers in, squares out.

import type { DoorPlay } from "../bindings";
import type { Ring } from "./lightEdge";
import { type BoardLight, boardLights, carriedOf, levelOf, scaleOf } from "./lights";
import { type Seg, lightPolygon } from "./lightSweep";
import type { El } from "./model";
import type { Box, Scene } from "./scene";
import { tokensOf } from "./token";
import { withPlay, wallsOf } from "./walls";

export type LightSrc = { id: string; name: string; box: Box; scene: Scene };
/** A light of the board: a scene's own or one a token carries. */
export type HeldLight = Pick<BoardLight, "id" | "scene" | "x" | "y" | "bright" | "dim" | "color" | "angle" | "facing" | "flicker">;

export const inBox = (b: Box, x: number, y: number): boolean => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;

/** The walls of a scene that stop light, on the board, doors as played. */
export function segsOf(s: LightSrc, doors: ReadonlyMap<string, DoorPlay>): Seg[] {
  const mine = new Map<string, { open: boolean; locked: boolean }>();
  for (const d of doors.values()) if (d.scene === s.id) mine.set(d.wall, d);
  const out: Seg[] = [];
  for (const w of withPlay(wallsOf(s.scene.rest["walls"]), mine).list) {
    if (w.blocks !== "sight+light" && w.blocks !== "light") continue;
    if (w.door?.open) continue;
    const [a, b, c, d] = w.line;
    out.push([s.box.x + a, s.box.y + b, s.box.x + c, s.box.y + d]);
  }
  return out;
}

/** Every light of the board: the scenes' own, and the tokens' carried ones,
 *  each in the smallest scene its token's centre lies in. */
export function heldLights(all: readonly LightSrc[], els: readonly El[]): HeldLight[] {
  const carried = tokensOf(els as El[]).flatMap(({ el, token }): HeldLight[] => {
    const c = carriedOf(token);
    if (!c) return [];
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const home = all.filter((s) => inBox(s.box, cx, cy)).sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)[0];
    const v = token.rest["vision"] as Record<string, unknown> | undefined;
    const facing = typeof v?.["facing"] === "number" && Number.isFinite(v["facing"]) ? v["facing"] : 0;
    return home ? [{ id: `tk:${el.id}`, scene: home.id, x: cx, y: cy, ...c, facing }] : [];
  });
  return [...boardLights(all), ...carried];
}

/** Marks the squares whose centre lies in a polygon (even-odd), in the
 *  raster's squares: a row's crossings, sorted, filled two by two. */
function fillPoly(poly: readonly number[], x0: number, y0: number, step: number, cols: number, rows: number, mark: (i: number) => void): void {
  const n = poly.length / 2;
  let top = Infinity;
  let end = -Infinity;
  for (let i = 0; i < n; i++) {
    const y = (poly[2 * i + 1]! - y0) / step;
    if (y < top) top = y;
    if (y > end) end = y;
  }
  const xs: number[] = [];
  for (let r = Math.max(0, Math.floor(top)); r <= Math.min(rows - 1, Math.ceil(end)); r++) {
    const y = r + 0.5;
    xs.length = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ay = (poly[2 * j + 1]! - y0) / step;
      const by = (poly[2 * i + 1]! - y0) / step;
      if (ay > y === by > y) continue;
      const ax = (poly[2 * j]! - x0) / step;
      const bx = (poly[2 * i]! - x0) / step;
      xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let q = Math.max(0, Math.ceil(xs[k]! - 0.5)); q < cols && q + 0.5 < xs[k + 1]!; q++) mark(r * cols + q);
  }
}

/** The reach of the lights that light a square of `sight` in scene `s`,
 *  and the squares in sight they light, as a player's glow says them; null
 *  where the scene is not dark (there sight is not the lights') or none
 *  does. `doors`: as the table plays them. */
export function heldRound(s: LightSrc, all: readonly LightSrc[], els: readonly El[], doors: ReadonlyMap<string, DoorPlay>, r: { cols: number; rows: number; step: number }, sight: Uint8Array): { rings: Ring[]; lit: Uint8Array } | null {
  if (levelOf(s.scene) !== "dark") return null;
  const { cols, rows, step } = r;
  const k = scaleOf(s.scene.grid);
  const segs = segsOf(s, doors);
  const lit = new Uint8Array(cols * rows);
  const rings: Ring[] = [];
  for (const l of heldLights(all, els)) {
    if (l.scene !== s.id) continue;
    const dim = Math.max(l.bright, l.dim) * k;
    if (!(dim > 0)) continue;
    let any = false;
    const cx = (l.x - s.box.x) / step;
    const cy = (l.y - s.box.y) / step;
    const reach = dim / step;
    // The core's rule (`squares_lit`): the centre in the light's sweep, the
    // disc touching the square.
    fillPoly(lightPolygon(l.x, l.y, dim + step, segs, l.angle, l.facing), s.box.x, s.box.y, step, cols, rows, (i) => {
      if (!sight[i]) return;
      const q = i % cols;
      const r0 = (i - q) / cols;
      const dx = Math.max(q - cx, 0, cx - (q + 1));
      const dy = Math.max(r0 - cy, 0, cy - (r0 + 1));
      if (dx * dx + dy * dy >= reach * reach) return;
      lit[i] = 1;
      any = true;
    });
    if (any) rings.push({ x: cx, y: cy, bright: (l.bright * k) / step, dim: reach, angle: l.angle, facing: l.facing });
  }
  return rings.length > 0 ? { rings, lit } : null;
}
