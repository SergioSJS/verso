// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The lights drawn for who runs the scene (ADR 0121 item 11, step T13), on
// the board's canvas: an amber disc with a sun at one size on the screen
// whatever the zoom, and, while the Iluminação editor is open, its two
// radii — the bright light a filled disc, the dim light a fainter one
// with a dashed edge (not colour alone) — in the light's colour when it
// has one. A player is never drawn a light: she is served none.

import { type BoardLight } from "./lights";
import type { ViewNow } from "./sceneDraw";
import { iconPx } from "./playHit";

/** The editor's look: the light picked, the keyboard's crosshair. */
export type LightLook = { picked: string | null; cursor: { x: number; y: number } | null };
export const NO_LIGHT_LOOK: LightLook = { picked: null, cursor: null };

/** The disc's nominal radius, in CSS pixels at zoom 1 (iconPx scales it with the view). */
export const LIGHT_RADIUS = 10;
const INK = "#d97706";
const EDGE = "rgba(255,255,255,0.95)";
const DARK = "rgba(24,20,12,0.9)";

/** A sun: a disc and eight rays, in a 16-unit box. */
export const SUN = "M8 5.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1";

/** Dim: a disc half filled. Dark: a crescent. 16-unit box. */
/** A flame: a light that a token carries, and one that flickers. */
export const FLAME = "M8 1.8c.4 2.2 3.6 3.6 3.6 7.1A3.6 3.6 0 0 1 8 12.6a3.6 3.6 0 0 1-3.6-3.7c0-1.9 1.2-2.9 1.9-3.9.2 1 .7 1.6 1.3 1.9C7.4 5.3 7.4 3.4 8 1.8z";
export const HALF = "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8 2.5v11";
export const MOON = "M12.5 10.2A5.5 5.5 0 0 1 5.8 3.5a5.5 5.5 0 1 0 6.7 6.7z";

let glyph: Path2D | null = null;
const sun = (): Path2D | null => {
  if (glyph === null && typeof Path2D !== "undefined") glyph = new Path2D(SUN);
  return glyph;
};

const rgba = (hex: string, a: number): string => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/** The lights drawn for the view; `full` draws their radii too, `scale`
 *  gives a scene's board units per grid unit. How many were drawn. */
export function drawLights(ctx: CanvasRenderingContext2D, lights: readonly BoardLight[], v: ViewNow, dpr: number, opts: { full: boolean; scale: (scene: string) => number; look?: LightLook | undefined }): number {
  const z = v.zoom;
  if (v.width <= 0 || z <= 0) return 0;
  const look = opts.look ?? NO_LIGHT_LOOK;
  const X = (x: number): number => (x + v.scrollX) * z * dpr;
  const Y = (y: number): number => (y + v.scrollY) * z * dpr;
  const W = v.width * dpr;
  const H = v.height * dpr;
  const r = iconPx(LIGHT_RADIUS, z) * dpr;
  const ik = iconPx(LIGHT_RADIUS, z) / LIGHT_RADIUS;
  let n = 0;
  ctx.save();
  if (opts.full) {
    for (const l of lights) {
      const k = opts.scale(l.scene) * z * dpr;
      const [sx, sy] = [X(l.x), Y(l.y)];
      const dim = Math.max(l.dim, l.bright) * k;
      if (sx + dim < 0 || sy + dim < 0 || sx - dim > W || sy - dim > H) continue;
      const ink = l.color ?? INK;
      if (dim > 0) {
        ctx.beginPath();
        ctx.arc(sx, sy, dim, 0, Math.PI * 2);
        ctx.fillStyle = rgba(ink, 0.1);
        ctx.fill();
        ctx.setLineDash([6 * dpr, 5 * dpr]);
        ctx.lineWidth = 1.5 * dpr;
        ctx.strokeStyle = rgba(ink, 0.85);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (l.bright > 0) {
        ctx.beginPath();
        ctx.arc(sx, sy, l.bright * k, 0, Math.PI * 2);
        ctx.fillStyle = rgba(ink, 0.2);
        ctx.fill();
        ctx.lineWidth = 1.5 * dpr;
        ctx.strokeStyle = rgba(ink, 0.95);
        ctx.stroke();
      }
    }
  }
  for (const l of lights) {
    const [sx, sy] = [X(l.x), Y(l.y)];
    if (sx < -r || sy < -r || sx > W + r || sy > H + r) continue;
    n++;
    const picked = look.picked === l.id;
    ctx.beginPath();
    ctx.arc(sx, sy, r + 2 * ik * dpr, 0, Math.PI * 2);
    ctx.fillStyle = DARK;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = l.color ?? INK;
    ctx.fill();
    ctx.lineWidth = (picked ? 3 : 1.5) * ik * dpr;
    ctx.strokeStyle = EDGE;
    ctx.stroke();
    const g = sun();
    if (g) {
      ctx.save();
      const s = (r * 1.5) / 16;
      ctx.translate(sx - 8 * s, sy - 8 * s);
      ctx.scale(s, s);
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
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
