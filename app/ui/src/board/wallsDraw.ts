// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The walls and doors drawn over the board for the game master while the
// editor is on (ADR 0121 step T8): on the same canvas as the grid, once per
// frame. Never drawn for anyone else: a player's window is never sent the
// key. A wall is a dark line with a light edge (seen over any map); a door
// is drawn thick, orange when shut, a dashed green when open, a dashed
// violet with a mark when secret, and a bar across when locked; a wall that
// does not block sight is dotted. The picked one is blue with handles on
// its ends; the keyboard's crosshair is a plus.

import type { Box, Pt } from "./scene";
import type { ViewNow } from "./sceneDraw";
import type { Wall } from "./walls";

export type WallsDrawn = { box: Box; list: readonly Wall[] };
export type EditorLook = { scene: string | null; picked: string | null; end: 0 | 1 | null; cursor: Pt | null; preview: readonly Pt[]; ghost: Wall | null };

const DARK = "rgba(25,20,20,0.95)";
const EDGE = "rgba(255,255,255,0.85)";

export function drawWalls(ctx: CanvasRenderingContext2D, scenes: readonly (WallsDrawn & { id: string })[], look: EditorLook, v: ViewNow, dpr: number): number {
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  const z = v.zoom;
  if (v.width <= 0 || z <= 0) return 0;
  const X = (x: number): number => (x + v.scrollX) * z * dpr;
  const Y = (y: number): number => (y + v.scrollY) * z * dpr;
  const vx0 = -v.scrollX;
  const vy0 = -v.scrollY;
  const vx1 = vx0 + v.width / z;
  const vy1 = vy0 + v.height / z;
  const px = dpr;
  const line = (ax: number, ay: number, bx: number, by: number, color: string, w: number, dash: number[] = []): void => {
    ctx.beginPath();
    ctx.setLineDash(dash.map((d) => d * px));
    ctx.lineWidth = w * px;
    ctx.strokeStyle = color;
    ctx.moveTo(X(ax), Y(ay));
    ctx.lineTo(X(bx), Y(by));
    ctx.stroke();
  };
  ctx.save();
  ctx.lineCap = "round";
  const one = (box: Box, w: Wall, picked: boolean): void => {
    const [x1, y1, x2, y2] = [box.x + w.line[0], box.y + w.line[1], box.x + w.line[2], box.y + w.line[3]];
    if (Math.max(x1, x2) < vx0 || Math.min(x1, x2) > vx1 || Math.max(y1, y2) < vy0 || Math.min(y1, y2) > vy1) return;
    const d = w.door;
    if (picked) {
      line(x1, y1, x2, y2, "rgba(255,255,255,0.95)", 9);
      line(x1, y1, x2, y2, "#1d4ed8", 5);
    } else if (d) {
      const ink = d.secret ? "#7c3aed" : d.open ? "#15803d" : "#c2410c";
      line(x1, y1, x2, y2, EDGE, 8);
      line(x1, y1, x2, y2, ink, 5, d.open || d.secret ? [7, 4] : []);
    } else {
      line(x1, y1, x2, y2, EDGE, 6);
      line(x1, y1, x2, y2, w.blocks === "move" ? "#2563eb" : DARK, 3, w.blocks === "sight+light" ? [] : [2, 4]);
    }
    if (d && (d.locked || d.secret)) {
      // A bar across for a lock, a ring for a secret: told by shape, not by colour alone.
      const mx = X((x1 + x2) / 2);
      const my = Y((y1 + y2) / 2);
      ctx.setLineDash([]);
      ctx.lineWidth = 2 * px;
      ctx.strokeStyle = picked ? "#1d4ed8" : DARK;
      ctx.fillStyle = EDGE;
      ctx.beginPath();
      if (d.secret) ctx.arc(mx, my, 6 * px, 0, Math.PI * 2);
      else ctx.rect(mx - 6 * px, my - 4 * px, 12 * px, 8 * px);
      ctx.fill();
      ctx.stroke();
    }
    if (picked) {
      for (const [ex, ey] of [[x1, y1], [x2, y2]] as const) {
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(X(ex), Y(ey), 7 * px, 0, Math.PI * 2);
        ctx.fillStyle = "#fff";
        ctx.fill();
        ctx.lineWidth = 3 * px;
        ctx.strokeStyle = "#1d4ed8";
        ctx.stroke();
      }
    }
  };
  for (const s of scenes) for (const w of s.list) if (w.id !== look.picked || look.scene !== s.id) one(s.box, w, false);
  for (const s of scenes) {
    const w = s.list.find((x) => x.id === look.picked);
    if (w && look.scene === s.id) one(s.box, look.ghost?.id === w.id ? look.ghost : w, true);
  }
  const home = scenes.find((s) => s.id === look.scene);
  if (home) {
    const abs = (p: Pt): Pt => [home.box.x + p[0], home.box.y + p[1]];
    if (look.preview.length > 0) {
      const ps = [...look.preview, ...(look.preview.length === 1 && look.cursor ? [look.cursor] : [])].map(abs);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(X(ps[0]![0]), Y(ps[0]![1]), 5 * px, 0, Math.PI * 2);
      ctx.fillStyle = "#1d4ed8";
      ctx.fill();
      for (let i = 1; i < ps.length; i++) line(ps[i - 1]![0], ps[i - 1]![1], ps[i]![0], ps[i]![1], "#1d4ed8", 4, [6, 4]);
    }
    if (look.cursor) {
      const [cx, cy] = abs(look.cursor);
      ctx.setLineDash([]);
      for (const [c, w] of [[EDGE, 5], ["#1d4ed8", 2]] as const) {
        ctx.beginPath();
        ctx.lineWidth = w * px;
        ctx.strokeStyle = c;
        ctx.moveTo(X(cx) - 10 * px, Y(cy));
        ctx.lineTo(X(cx) + 10 * px, Y(cy));
        ctx.moveTo(X(cx), Y(cy) - 10 * px);
        ctx.lineTo(X(cx), Y(cy) + 10 * px);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
  return (typeof performance !== "undefined" ? performance.now() : 0) - t0;
}
