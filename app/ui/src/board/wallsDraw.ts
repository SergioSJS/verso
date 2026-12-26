// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The walls and doors drawn over the board for the game master while the
// editor is on (ADR 0121 step T8): on the same canvas as the grid, once per
// frame. Never drawn for anyone else: a player's window is never sent the
// key. A wall is a dark line with a light edge (seen over any map); a door
// is drawn thick, orange when shut and a green when open, violet with a
// ring on it when secret; an open one is dashed whatever its colour (the
// picked one too), and a locked one has a bar across, inside the ring of a
// secret one: its state is never hidden by its kind (2026-12-22). A wall's
// kind is told by its line's pattern (`DASH`), never by colour alone: solid
// for sight and light, long dashes for a half wall (movement only), dots
// for sight only, a dash and a dot for light only — on an unbroken light
// edge, in screen pixels, so it reads over a dark or a light map at any
// zoom. The picked ones are blue (the one picked alone with handles on its
// ends), still in their pattern; the box dragged to pick many is a dashed
// blue frame; the keyboard's crosshair is a plus.

import type { Box, Pt } from "./scene";
import type { ViewNow } from "./sceneDraw";
import type { Blocks, Line, Wall } from "./walls";

export type WallsDrawn = { box: Box; list: readonly Wall[] };
/** What the editor shows of itself: the one picked, the several picked
 *  (`many`, of the scene `scene`), the box being dragged to pick them
 *  (`band`, relative to the scene), the line being drawn, the crosshair. */
export type EditorLook = { scene: string | null; picked: string | null; end: 0 | 1 | null; cursor: Pt | null; preview: readonly Pt[]; ghost: Wall | null; many: ReadonlySet<string>; band: Line | null };

export const NO_LOOK: EditorLook = { scene: null, picked: null, end: null, cursor: null, preview: [], ghost: null, many: new Set(), band: null };

/** A wall's line by its kind, in screen pixels (a dash and its gap, …):
 *  the editor's and the game master's view outside it alike. */
export const DASH: Readonly<Record<Blocks, readonly number[]>> = { "sight+light": [], move: [10, 8], sight: [0.1, 8], light: [9, 7, 0.1, 7] };

/** An open door's line: a gap wider than the round ends that eat it. */
export const OPEN_DASH: readonly number[] = [7, 9];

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
  const one = (box: Box, w: Wall, picked: boolean, ends = true): void => {
    const [x1, y1, x2, y2] = [box.x + w.line[0], box.y + w.line[1], box.x + w.line[2], box.y + w.line[3]];
    if (Math.max(x1, x2) < vx0 || Math.min(x1, x2) > vx1 || Math.max(y1, y2) < vy0 || Math.min(y1, y2) > vy1) return;
    const d = w.door;
    if (picked) {
      line(x1, y1, x2, y2, "rgba(255,255,255,0.95)", 9);
      line(x1, y1, x2, y2, "#1d4ed8", 5, d ? (d.open ? [...OPEN_DASH] : []) : [...DASH[w.blocks]]);
    } else if (d) {
      const ink = d.secret ? "#7c3aed" : d.open ? "#15803d" : "#c2410c";
      line(x1, y1, x2, y2, EDGE, 8);
      line(x1, y1, x2, y2, ink, 5, d.open ? [...OPEN_DASH] : []);
    } else {
      line(x1, y1, x2, y2, EDGE, 6);
      line(x1, y1, x2, y2, DARK, w.blocks === "sight" ? 4 : 3, [...DASH[w.blocks]]);
    }
    if (d && (d.locked || d.secret)) {
      // A bar across for a lock, a ring for a secret, the bar in the ring
      // for both: told by shape, not by colour alone.
      const mx = X((x1 + x2) / 2);
      const my = Y((y1 + y2) / 2);
      ctx.setLineDash([]);
      ctx.lineWidth = 2 * px;
      ctx.strokeStyle = picked ? "#1d4ed8" : DARK;
      ctx.fillStyle = EDGE;
      const both = d.secret && d.locked;
      if (d.secret) {
        ctx.beginPath();
        ctx.arc(mx, my, (both ? 9 : 6) * px, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      if (d.locked) {
        const [w2, h2] = both ? [4, 2] : [6, 4];
        if (both) ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath();
        ctx.rect(mx - w2 * px, my - h2 * px, w2 * 2 * px, h2 * 2 * px);
        ctx.fill();
        if (!both) ctx.stroke();
      }
    }
    if (picked && ends) {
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
  const many = look.many;
  for (const s of scenes) {
    const home = look.scene === s.id;
    for (const w of s.list) if (!home || (w.id !== look.picked && !many.has(w.id))) one(s.box, w, false);
  }
  for (const s of scenes) if (look.scene === s.id && many.size > 0) for (const w of s.list) if (many.has(w.id)) one(s.box, w, true, false);
  for (const s of scenes) {
    const w = s.list.find((x) => x.id === look.picked);
    if (w && look.scene === s.id) one(s.box, look.ghost?.id === w.id ? look.ghost : w, true);
  }
  const home = scenes.find((s) => s.id === look.scene);
  if (home && look.band) {
    // The box being dragged: a dashed blue frame on a light edge, a faint fill.
    const [a, b, c, e] = look.band;
    const bx = X(home.box.x + Math.min(a, c));
    const by = Y(home.box.y + Math.min(b, e));
    const bw = Math.abs(c - a) * z * dpr;
    const bh = Math.abs(e - b) * z * dpr;
    ctx.fillStyle = "rgba(29,78,216,0.08)";
    ctx.fillRect(bx, by, bw, bh);
    for (const [color, w, dash] of [[EDGE, 3, []], ["#1d4ed8", 1.5, [6, 4]]] as const) {
      ctx.setLineDash(dash.map((x) => x * px));
      ctx.lineWidth = w * px;
      ctx.strokeStyle = color;
      ctx.strokeRect(bx, by, bw, bh);
    }
  }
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

/** A door's colour by its state, outside the editor (its button carries
 *  the same state as an icon and words: not by colour alone). */
export const DOOR_SEEN = { open: "#22c55e", shut: "#f97316", locked: "#ef4444", secret: "#a78bfa" } as const;
const WALL_SEEN = "#22d3ee";
const SHADE = "rgba(0,0,0,0.5)";

/** The walls and doors as the game master sees them outside the editor
 *  (ADR 0121 item 7): thin lines, a wall cyan, a door thicker in its
 *  state's colour; a wall's kind in the editor's patterns (`DASH`: long
 *  dashes for a half wall, dots for sight only, a dash and a dot for light
 *  only); each line on a thin dark edge so it reads over a light map too. Drawn only in the game master's window (a player is
 *  never sent a wall). */
export function drawWallsSeen(ctx: CanvasRenderingContext2D, scenes: readonly WallsDrawn[], v: ViewNow, dpr: number): void {
  const z = v.zoom;
  if (v.width <= 0 || z <= 0) return;
  const X = (x: number): number => (x + v.scrollX) * z * dpr;
  const Y = (y: number): number => (y + v.scrollY) * z * dpr;
  const vx0 = -v.scrollX;
  const vy0 = -v.scrollY;
  const vx1 = vx0 + v.width / z;
  const vy1 = vy0 + v.height / z;
  const px = Math.max(1, dpr / 2);
  ctx.save();
  ctx.lineCap = "round";
  for (const s of scenes) {
    for (const w of s.list) {
      const [x1, y1, x2, y2] = [s.box.x + w.line[0], s.box.y + w.line[1], s.box.x + w.line[2], s.box.y + w.line[3]];
      if (Math.max(x1, x2) < vx0 || Math.min(x1, x2) > vx1 || Math.max(y1, y2) < vy0 || Math.min(y1, y2) > vy1) continue;
      const d = w.door;
      const core = d ? 4 : 2;
      const ink = d ? DOOR_SEEN[d.secret && !d.open ? "secret" : d.open ? "open" : d.locked ? "locked" : "shut"] : WALL_SEEN;
      const dash = d ? (d.open ? [6, 4] : []) : DASH[w.blocks];
      for (const [color, width] of [[SHADE, core + 2], [ink, core]] as const) {
        ctx.beginPath();
        ctx.setLineDash(dash.map((x) => x * px));
        ctx.lineWidth = Math.round(width * px);
        ctx.strokeStyle = color;
        ctx.moveTo(X(x1), Y(y1));
        ctx.lineTo(X(x2), Y(y2));
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
