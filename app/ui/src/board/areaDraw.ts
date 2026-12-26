// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Area templates drawn on the scene canvas (ADR 0121 item 3, amended
// 2026-11-20), over the grid, the fog, the sight and the walls (answers 4
// and 5: "é gabarito, não vai estar fisicamente no mapa"), under the
// rulers: a light fill in the area's colour, a dashed outline on a pale
// edge (colour is never the only sign), a dot at the origin; the one
// chosen framed by a square in the theme's accent, as a selected token.
// Once a frame at most, only the areas in view; no cell is computed.

import type { Pt } from "./scene";
import type { ViewNow } from "./sceneDraw";

export type DrawnArea = {
  id: string;
  /** The outline and the origin, in board units. */
  points: readonly Pt[];
  origin: Pt;
  color: string;
  /** Chosen: framed in the accent. Aiming: drawn bolder, its size beside it. */
  picked?: boolean;
  aiming?: boolean;
  label?: string;
};

/** Draw `areas` on `ctx` for the view `v`; `accent` frames the chosen one,
 *  `paper` is the edge under its frame. How many were drawn (in view). */
export function drawAreas(ctx: CanvasRenderingContext2D, areas: readonly DrawnArea[], v: ViewNow, dpr: number, accent: string, paper: string): number {
  if (areas.length === 0 || v.width <= 0 || v.zoom <= 0) return 0;
  const px = (x: number): number => (x + v.scrollX) * v.zoom * dpr;
  const py = (y: number): number => (y + v.scrollY) * v.zoom * dpr;
  const W = v.width * dpr;
  const H = v.height * dpr;
  let drawn = 0;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.lineJoin = "round";
  for (const a of areas) {
    if (a.points.length < 3) continue;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const path = new Path2D();
    a.points.forEach((p, i) => {
      const x = px(p[0]);
      const y = py(p[1]);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
      if (i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    });
    path.closePath();
    // Out of view: nothing to draw.
    if (x1 < 0 || y1 < 0 || x0 > W || y0 > H) continue;
    drawn++;
    ctx.globalAlpha = a.aiming ? 0.32 : 0.22;
    ctx.fillStyle = a.color;
    ctx.fill(path);
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 4 * dpr;
    ctx.stroke(path);
    ctx.setLineDash([8 * dpr, 5 * dpr]);
    ctx.strokeStyle = a.color;
    ctx.lineWidth = 2 * dpr;
    ctx.stroke(path);
    ctx.setLineDash([]);
    // The origin: where it was placed, and where its author is told.
    const ox = px(a.origin[0]);
    const oy = py(a.origin[1]);
    ctx.beginPath();
    ctx.arc(ox, oy, 4.5 * dpr, 0, Math.PI * 2);
    ctx.fillStyle = a.color;
    ctx.fill();
    ctx.lineWidth = 2 * dpr;
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.stroke();
    if (a.picked) {
      const pad = 6 * dpr;
      ctx.lineWidth = 4 * dpr;
      ctx.strokeStyle = paper;
      ctx.strokeRect(x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad);
      ctx.lineWidth = 2 * dpr;
      ctx.strokeStyle = accent;
      ctx.strokeRect(x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad);
    }
    if (a.label) {
      ctx.font = `600 ${12 * dpr}px system-ui, sans-serif`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      const w = ctx.measureText(a.label).width + 12 * dpr;
      const h = 20 * dpr;
      const x = ox + 10 * dpr;
      const y = oy - 14 * dpr;
      ctx.fillStyle = "rgba(20,20,20,0.9)";
      ctx.beginPath();
      ctx.roundRect(x, y - h / 2, w, h, 5 * dpr);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillText(a.label, x + 6 * dpr, y);
    }
  }
  ctx.restore();
  return drawn;
}
