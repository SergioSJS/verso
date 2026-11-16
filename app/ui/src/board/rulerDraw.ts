// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Rulers drawn on the scene canvas, over the grid (ADR 0121 item 3): a line
// through the points with a light edge, a dot at each, and the reading
// ("15 ft") in a label by the last point. Your own and each other person's,
// each in its colour.

import type { Pt } from "./scene";
import type { ViewNow } from "./sceneDraw";

export type DrawnRuler = { points: readonly Pt[]; color: string; label: string };

/** Draw `rulers` on `ctx` over what is there (the grids), for the view `v`. */
export function drawRulers(ctx: CanvasRenderingContext2D, rulers: readonly DrawnRuler[], v: ViewNow, dpr: number): void {
  if (rulers.length === 0 || v.width <= 0 || v.zoom <= 0) return;
  const px = (x: number): number => (x + v.scrollX) * v.zoom * dpr;
  const py = (y: number): number => (y + v.scrollY) * v.zoom * dpr;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.font = `600 ${13 * dpr}px system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  for (const r of rulers) {
    if (r.points.length === 0) continue;
    const path = new Path2D();
    r.points.forEach((p, i) => (i === 0 ? path.moveTo(px(p[0]), py(p[1])) : path.lineTo(px(p[0]), py(p[1]))));
    ctx.strokeStyle = "rgba(255,255,255,0.92)";
    ctx.lineWidth = 6 * dpr;
    ctx.stroke(path);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 3 * dpr;
    ctx.stroke(path);
    for (const p of r.points) {
      ctx.beginPath();
      ctx.arc(px(p[0]), py(p[1]), 5 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = r.color;
      ctx.fill();
      ctx.lineWidth = 2 * dpr;
      ctx.strokeStyle = "rgba(255,255,255,0.95)";
      ctx.stroke();
    }
    if (r.label && r.points.length > 1) {
      const end = r.points[r.points.length - 1]!;
      const w = ctx.measureText(r.label).width + 14 * dpr;
      const h = 22 * dpr;
      const x = px(end[0]) + 10 * dpr;
      const y = py(end[1]) - 16 * dpr - h / 2;
      ctx.fillStyle = "rgba(20,20,20,0.9)";
      ctx.beginPath();
      ctx.roundRect(x, y - h / 2, w, h, 6 * dpr);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.fillText(r.label, x + 7 * dpr, y);
    }
  }
  ctx.restore();
}
