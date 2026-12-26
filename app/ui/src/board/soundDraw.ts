// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The sound sources drawn for who runs the scene (ADR 0124 item 11), on the
// board's canvas, only while the Som mode is open: a disc with a speaker at
// one size on the screen whatever the zoom, and the radius it is heard
// within as a dashed ring (not colour alone). A player is never drawn a
// source: she is served none.

import { type BoardSound } from "./sounds";
import type { ViewNow } from "./sceneDraw";
import { iconPx } from "./playHit";

/** The editor's look: the source picked, the keyboard's crosshair. */
export type SoundLook = { picked: string | null; cursor: { x: number; y: number } | null };
export const NO_SOUND_LOOK: SoundLook = { picked: null, cursor: null };

/** The disc's nominal radius, in CSS pixels at zoom 1 (iconPx scales it with the view). */
export const SOUND_RADIUS = 10;
const INK = "#2563eb";
const EDGE = "rgba(255,255,255,0.95)";
const DARK = "rgba(12,18,32,0.9)";

/** A speaker and two waves, in a 16-unit box. */
export const SPEAKER = "M2.5 6h2.5l3.5-3v10l-3.5-3H2.5zM11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.6a6 6 0 0 1 0 8.8";

let glyph: Path2D | null = null;
const speaker = (): Path2D | null => {
  if (glyph === null && typeof Path2D !== "undefined") glyph = new Path2D(SPEAKER);
  return glyph;
};

/** The sources drawn for the view, `scale` giving a scene's board units per
 *  grid unit. How many were drawn. */
export function drawSounds(ctx: CanvasRenderingContext2D, list: readonly BoardSound[], v: ViewNow, dpr: number, opts: { scale: (scene: string) => number; look?: SoundLook | undefined }): number {
  const z = v.zoom;
  if (v.width <= 0 || z <= 0) return 0;
  const look = opts.look ?? NO_SOUND_LOOK;
  const X = (x: number): number => (x + v.scrollX) * z * dpr;
  const Y = (y: number): number => (y + v.scrollY) * z * dpr;
  const W = v.width * dpr;
  const H = v.height * dpr;
  const r = iconPx(SOUND_RADIUS, z) * dpr;
  const ik = iconPx(SOUND_RADIUS, z) / SOUND_RADIUS;
  let n = 0;
  ctx.save();
  for (const s of list) {
    const [sx, sy] = [X(s.x), Y(s.y)];
    const reach = s.radius * opts.scale(s.scene) * z * dpr;
    if (sx + reach < 0 || sy + reach < 0 || sx - reach > W || sy - reach > H) continue;
    ctx.beginPath();
    ctx.arc(sx, sy, reach, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(37,99,235,0.07)";
    ctx.fill();
    ctx.setLineDash([6 * dpr, 5 * dpr]);
    ctx.lineWidth = 1.5 * dpr;
    ctx.strokeStyle = "rgba(37,99,235,0.85)";
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const s of list) {
    const [sx, sy] = [X(s.x), Y(s.y)];
    if (sx < -r || sy < -r || sx > W + r || sy > H + r) continue;
    n++;
    const picked = look.picked === s.id;
    ctx.beginPath();
    ctx.arc(sx, sy, r + 2 * ik * dpr, 0, Math.PI * 2);
    ctx.fillStyle = DARK;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.lineWidth = (picked ? 3 : 1.5) * ik * dpr;
    ctx.strokeStyle = EDGE;
    ctx.stroke();
    const g = speaker();
    if (g) {
      ctx.save();
      const k = (r * 1.5) / 16;
      ctx.translate(sx - 8 * k, sy - 8 * k);
      ctx.scale(k, k);
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = EDGE;
      ctx.stroke(g);
      ctx.restore();
    }
    if (picked) {
      ctx.beginPath();
      ctx.arc(sx, sy, r + 6 * ik * dpr, 0, Math.PI * 2);
      ctx.lineWidth = 2 * ik * dpr;
      ctx.strokeStyle = DARK;
      ctx.stroke();
    }
  }
  const c = look.cursor;
  if (c) {
    const [sx, sy] = [X(c.x), Y(c.y)];
    ctx.lineWidth = 2 * dpr;
    ctx.strokeStyle = DARK;
    ctx.beginPath();
    ctx.moveTo(sx - 10 * dpr, sy);
    ctx.lineTo(sx + 10 * dpr, sy);
    ctx.moveTo(sx, sy - 10 * dpr);
    ctx.lineTo(sx, sy + 10 * dpr);
    ctx.stroke();
  }
  ctx.restore();
  return n;
}
