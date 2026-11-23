// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The teleport points drawn (ADR 0121 item 21, step T14), on the board's
// canvas and on Play's, at one size on the screen whatever the zoom: a
// violet disc with a staircase. For the game master, a point hidden from
// the players is dimmed, its ring dashed and an eye struck through beside
// it (not colour alone); a thin line joins two linked points of one scene,
// an arrow at the arrival when it is one-way; a point whose pair is in
// another scene carries that scene's name ("→ Torre", "↔ Torre" both ways,
// "← Cripta" for an arrival), beside the footprint a token standing on the
// point has (a cell of its scene), so that the token never hides it
// (2026-11-18: "ripta dos Sussurros" under a token), and never over another
// name (teleportLabels.ts; 2026-11-19, two near stairs in the Cripta). A player is drawn only the points she is
// served (the shown ones, with no destination): the disc alone.

import { boardName } from "./teleportFar";
import { type BoardPoint } from "./teleportEdit";
import type { ViewNow } from "./sceneDraw";
import { iconPx } from "./playHit";
import { type LabelBox, type LabelIn, placeLabels } from "./teleportLabels";
import { ICO } from "./tools";

/** What the editor adds: the point picked, the first end of a link being
 *  made, the keyboard's crosshair (board units). */
export type TpLook = { picked: string | null; pending: { x: number; y: number } | null; cursor: { x: number; y: number } | null };
export const NO_TP_LOOK: TpLook = { picked: null, pending: null, cursor: null };

/** The disc's nominal radius, in CSS pixels at zoom 1 (iconPx scales it with the view). */
export const TP_RADIUS = 11;
const INK = "#6d28d9";
const EDGE = "rgba(255,255,255,0.95)";
const DARK = "rgba(24,20,32,0.92)";
const FONT = (dpr: number, ik = 1): string => `600 ${12 * ik * dpr}px system-ui, -apple-system, "Segoe UI", sans-serif`;

let glyph: Path2D | null = null;
const stairs = (): Path2D | null => {
  if (glyph === null && typeof Path2D !== "undefined") glyph = new Path2D(ICO.teleport);
  return glyph;
};

/** Where a point's name goes, in screen pixels from the point's centre:
 *  right of the disc, and right of a token standing on the point (`half`:
 *  half its scene's cell, on the screen), its middle on the point's row. */
export function labelAt(r: number, half: number, gap: number): number {
  return Math.max(r, half) + gap;
}

/** The points of the board drawn for the view: `master` draws every point
 *  with its links and names, else only the shown ones as discs. `only`
 *  keeps one scene's (Play); `cell` gives a scene's cell (board units), the
 *  footprint a token on a point covers. How many were drawn. */
export function drawTeleports(ctx: CanvasRenderingContext2D, points: readonly BoardPoint[], v: ViewNow, dpr: number, opts: { master: boolean; only?: string | undefined; look?: TpLook | undefined; cell?: ((scene: string) => number | undefined) | undefined; orphan?: ((id: string) => boolean) | undefined; under?: readonly { x: number; y: number; width: number; height: number }[] | undefined }): number {
  const z = v.zoom;
  if (v.width <= 0 || z <= 0) return 0;
  const look = opts.look ?? NO_TP_LOOK;
  const X = (x: number): number => (x + v.scrollX) * z * dpr;
  const Y = (y: number): number => (y + v.scrollY) * z * dpr;
  const r = iconPx(TP_RADIUS, z) * dpr;
  const ik = iconPx(TP_RADIUS, z) / TP_RADIUS;
  const W = v.width * dpr;
  const H = v.height * dpr;
  const seen = (sx: number, sy: number, pad: number): boolean => sx > -pad && sy > -pad && sx < W + pad && sy < H + pad;
  const list = points.filter((p) => (opts.master || p.shown) && (opts.only === undefined || p.scene === opts.only));
  const byId = new Map(points.map((p) => [p.id, p]));
  ctx.save();
  // Under the tokens (lesson 26; a token landing on a point is drawn over
  // it, 2026-11-20): the canvas lies over the board's cards, so the points
  // are kept off each token's round face.
  const under = opts.under ?? [];
  if (under.length > 0) {
    const clip = new Path2D();
    clip.rect(0, 0, W, H);
    for (const t of under) {
      const rx = (t.width * z * dpr) / 2;
      const ry = (t.height * z * dpr) / 2;
      if (rx <= 0 || ry <= 0) continue;
      clip.moveTo(X(t.x + t.width / 2) + rx, Y(t.y + t.height / 2));
      clip.ellipse(X(t.x + t.width / 2), Y(t.y + t.height / 2), rx, ry, 0, 0, 2 * Math.PI, true);
    }
    ctx.clip(clip, "nonzero");
  }
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // The links first, under the discs: one line per pair in one scene.
  if (opts.master) {
    for (const p of list) {
      const q = p.to ? byId.get(p.to) : undefined;
      if (!q || q.scene !== p.scene) continue;
      const both = q.to === p.id;
      if (both && q.id < p.id) continue;
      const [ax, ay, bx, by] = [X(p.x), Y(p.y), X(q.x), Y(q.y)];
      const len = Math.hypot(bx - ax, by - ay);
      if (len <= 2 * r) continue;
      const ux = (bx - ax) / len;
      const uy = (by - ay) / len;
      const [sx, sy, ex, ey] = [ax + ux * r, ay + uy * r, bx - ux * r, by - uy * r];
      for (const [w, c] of [[4, EDGE], [2, INK]] as const) {
        ctx.beginPath();
        ctx.setLineDash([6 * ik * dpr, 4 * ik * dpr]);
        ctx.lineWidth = w * ik * dpr;
        ctx.strokeStyle = c;
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      if (!both) {
        // The arrow at the arrival: one-way.
        const a = 9 * ik * dpr;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - ux * a - uy * a * 0.6, ey - uy * a + ux * a * 0.6);
        ctx.lineTo(ex - ux * a + uy * a * 0.6, ey - uy * a - ux * a * 0.6);
        ctx.closePath();
        ctx.fillStyle = INK;
        ctx.strokeStyle = EDGE;
        ctx.lineWidth = 1.5 * ik * dpr;
        ctx.fill();
        ctx.stroke();
      }
    }
  }
  let drawn = 0;
  const g = stairs();
  const discs: LabelBox[] = [];
  const names: (LabelIn & { text: string })[] = [];
  for (const p of list) {
    const sx = X(p.x);
    const sy = Y(p.y);
    if (!seen(sx, sy, 160 * dpr)) continue;
    drawn++;
    const hidden = opts.master && !p.shown;
    if (look.picked === p.id) {
      ctx.beginPath();
      ctx.arc(sx, sy, r + 5 * ik * dpr, 0, Math.PI * 2);
      ctx.lineWidth = 3 * ik * dpr;
      ctx.strokeStyle = "#1d4ed8";
      ctx.stroke();
    }
    ctx.globalAlpha = hidden ? 0.6 : 1;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.setLineDash(hidden ? [3 * ik * dpr, 2.5 * ik * dpr] : []);
    ctx.lineWidth = 2 * ik * dpr;
    ctx.strokeStyle = EDGE;
    ctx.stroke();
    ctx.setLineDash([]);
    if (g) {
      // The staircase, 16 units scaled into the disc.
      const k = (r * 1.25) / 16;
      ctx.save();
      ctx.translate(sx - 8 * k, sy - 8 * k);
      ctx.scale(k, k);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke(g);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    if (hidden) {
      // An eye struck through, beside the disc.
      const [bx, by, br] = [sx + r * 0.85, sy - r * 0.85, 6 * ik * dpr];
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = DARK;
      ctx.fill();
      ctx.lineWidth = 1.2 * ik * dpr;
      ctx.strokeStyle = EDGE;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(bx, by, br * 0.62, br * 0.36, 0, 0, Math.PI * 2);
      ctx.moveTo(bx - br * 0.6, by + br * 0.6);
      ctx.lineTo(bx + br * 0.6, by - br * 0.6);
      ctx.stroke();
      discs.push({ x: bx - br, y: by - br, w: 2 * br, h: 2 * br });
    }
    discs.push({ x: sx - r - dpr, y: sy - r - dpr, w: 2 * (r + dpr), h: 2 * (r + dpr) });
    if (!opts.master) continue;
    // The name of the scene at the other end, when it is another; of the
    // board, when it leads to another board ("⇒ Torre", "⇒ Torre ?" when
    // that board or its point is no longer there).
    let text: string;
    if (p.board !== undefined) text = `⇒ ${boardName(p.board)}${opts.orphan?.(p.id) ? " ?" : ""}`;
    else {
      const q = p.to ? byId.get(p.to) : points.find((x) => x.to === p.id && x.board === undefined);
      if (!q || q.scene === p.scene || q.board !== undefined) continue;
      const mark = p.to === q.id ? (q.to === p.id ? "↔" : "→") : "←";
      text = `${mark} ${q.sceneName}`;
    }
    ctx.font = FONT(dpr, ik);
    const half = ((opts.cell?.(p.scene) ?? 0) * z * dpr) / 2;
    // Past its own struck-through eye, when hidden (the eye is in `discs`).
    const off = Math.max(labelAt(r, half, 5 * ik * dpr), hidden ? r * 0.85 + 9 * ik * dpr : 0);
    names.push({ text, x: sx, y: sy, w: ctx.measureText(text).width + 10 * ik * dpr, h: 18 * ik * dpr, off });
  }
  // The names last, laid out together so that two never cover each other
  // (teleportLabels.ts); one moved off its point's row is joined to it.
  const placed = placeLabels(names, discs, 2 * dpr);
  ctx.font = FONT(dpr, ik);
  ctx.textBaseline = "middle";
  names.forEach((n, i) => {
    const b = placed[i]!;
    if (b.shifted) {
      const tx = Math.max(b.x, Math.min(n.x, b.x + b.w));
      const ty = Math.max(b.y, Math.min(n.y, b.y + b.h));
      const len = Math.hypot(tx - n.x, ty - n.y);
      if (len > r) {
        ctx.beginPath();
        ctx.moveTo(n.x + ((tx - n.x) / len) * r, n.y + ((ty - n.y) / len) * r);
        ctx.lineTo(tx, ty);
        ctx.lineWidth = 1.5 * ik * dpr;
        ctx.strokeStyle = INK;
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.roundRect?.(b.x, b.y, b.w, b.h, 5 * ik * dpr);
    if (!ctx.roundRect) ctx.rect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = EDGE;
    ctx.fill();
    ctx.lineWidth = 1 * dpr;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = DARK;
    ctx.fillText(n.text, b.x + 5 * ik * dpr, b.y + b.h / 2);
  });
  if (opts.master) ctx.canvas.dataset["tpLabels"] = placed.map((b) => [b.x, b.y, b.w, b.h].map((v) => Math.round(v / dpr)).join(",")).join(" ");
  // The first end of a link being made, and the keyboard's crosshair.
  const pend = look.pending;
  if (pend) {
    const [sx, sy] = [X(pend.x), Y(pend.y)];
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(109,40,217,0.55)";
    ctx.fill();
    ctx.setLineDash([4 * ik * dpr, 3 * ik * dpr]);
    ctx.lineWidth = 2.5 * ik * dpr;
    ctx.strokeStyle = "#f59e0b";
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const cur = look.cursor;
  if (cur) {
    const [sx, sy, a] = [X(cur.x), Y(cur.y), 9 * dpr];
    for (const [w, c] of [[4, EDGE], [2, "#1d4ed8"]] as const) {
      ctx.beginPath();
      ctx.lineWidth = w * dpr;
      ctx.strokeStyle = c;
      ctx.moveTo(sx - a, sy);
      ctx.lineTo(sx + a, sy);
      ctx.moveTo(sx, sy - a);
      ctx.lineTo(sx, sy + a);
      ctx.stroke();
    }
  }
  ctx.restore();
  return drawn;
}
