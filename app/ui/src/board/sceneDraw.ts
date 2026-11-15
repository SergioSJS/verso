// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's grid drawn on one canvas over the board (ADR 0121 item 2 and
// step T1): only the cells in view, one path stroked once per scene (a hex
// cell adds three of its six sides; its neighbours add the rest), never
// over a card that lies in the scene above its map, and not at all where
// the cells are too small on screen to be told apart. Measured on a scene
// of 200 × 200 cells (e2e/board-scene.spec.mjs): the time of the last
// drawing is on the canvas, `data-draw-ms`.

import { type Box, type Grid, cellLabel, cellsIn, cornersOf, firstCell, centreOf } from "./scene";

/** The view, as the board's layers have it. */
export type ViewNow = { scrollX: number; scrollY: number; zoom: number; width: number; height: number };

export type Drawn = { box: Box; grid: Grid; holes: readonly Box[] };

/** Below this many pixels a cell is not drawn. */
export const MIN_CELL_PX = 6;
/** Numbers are written in cells at least this wide on screen. */
const NUMBER_CELL_PX = 34;
/** At most this many cells are drawn per scene in one view. */
const MOST_CELLS = 30000;

function inks(g: Grid): { under: string | null; over: string } {
  const a = g.opacity;
  if (g.color === "light") return { under: null, over: `rgba(255,255,255,${a})` };
  if (g.color === "dark") return { under: null, over: `rgba(20,20,20,${a})` };
  if (g.color.startsWith("#")) return { under: null, over: hexA(g.color, a) };
  // Automatic: dark over a light edge, seen over a light map and a dark
  // one alike (the 3:1 floor of ADR 0109 against either).
  return { under: `rgba(255,255,255,${Math.min(1, a * 0.9)})`, over: `rgba(15,15,15,${a})` };
}

function hexA(hex: string, a: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Draw every scene's grid on `ctx` (sized to the view at `dpr`). The
 *  number of milliseconds it took. */
export function drawGrids(ctx: CanvasRenderingContext2D, scenes: readonly Drawn[], v: ViewNow, dpr: number): number {
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const z = v.zoom;
  if (v.width <= 0 || z <= 0) return 0;
  // The board's point (x, y) on the canvas, in its pixels.
  const sx = (x: number): number => (x + v.scrollX) * z * dpr;
  const sy = (y: number): number => (y + v.scrollY) * z * dpr;
  const vx0 = -v.scrollX;
  const vy0 = -v.scrollY;
  const vx1 = vx0 + v.width / z;
  const vy1 = vy0 + v.height / z;
  for (const { box, grid: g, holes } of scenes) {
    if (!g.shown || g.size * z < MIN_CELL_PX) continue;
    const x0 = Math.max(vx0, box.x);
    const y0 = Math.max(vy0, box.y);
    const x1 = Math.min(vx1, box.x + box.width);
    const y1 = Math.min(vy1, box.y + box.height);
    if (x1 <= x0 || y1 <= y0) continue;
    const rel = [x0 - box.x, y0 - box.y, x1 - box.x, y1 - box.y] as const;
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx(box.x), sy(box.y), box.width * z * dpr, box.height * z * dpr);
    ctx.clip();
    const path = new Path2D();
    const px = (x: number): number => sx(box.x + x);
    const py = (y: number): number => sy(box.y + y);
    let cells: [number, number][] | null = null;
    if (g.type === "square") {
      const s = g.size;
      const c0 = Math.floor((rel[0] - g.origin[0]) / s);
      const c1 = Math.ceil((rel[2] - g.origin[0]) / s);
      const r0 = Math.floor((rel[1] - g.origin[1]) / s);
      const r1 = Math.ceil((rel[3] - g.origin[1]) / s);
      for (let c = c0; c <= c1; c++) {
        const x = px(g.origin[0] + c * s);
        path.moveTo(x, py(rel[1]));
        path.lineTo(x, py(rel[3]));
      }
      for (let r = r0; r <= r1; r++) {
        const y = py(g.origin[1] + r * s);
        path.moveTo(px(rel[0]), y);
        path.lineTo(px(rel[2]), y);
      }
    } else {
      cells = cellsIn(g, rel, MOST_CELLS);
      if (!cells) {
        ctx.restore();
        continue;
      }
      // Three sides a cell: from its lower-left round to its top (point
      // up), or from its lower-left to its top's right end (flat top).
      const pick = g.type === "hex-pointy" ? [3, 4, 5, 0] : [4, 5, 0, 1];
      for (const c of cells) {
        const k = cornersOf(g, c);
        const first = k[pick[0]!]!;
        path.moveTo(px(first[0]), py(first[1]));
        for (let i = 1; i < pick.length; i++) {
          const p = k[pick[i]!]!;
          path.lineTo(px(p[0]), py(p[1]));
        }
      }
    }
    const ink = inks(g);
    const w = g.width * dpr;
    ctx.lineJoin = "round";
    if (ink.under) {
      ctx.strokeStyle = ink.under;
      ctx.lineWidth = w + 2 * dpr;
      ctx.stroke(path);
    }
    ctx.strokeStyle = ink.over;
    ctx.lineWidth = w;
    ctx.stroke(path);
    if (g.numbers && g.size * z >= NUMBER_CELL_PX) numbers(ctx, g, rel, cells, px, py, dpr);
    // Where a card of the scene lies above its map, no line.
    for (const h of holes) ctx.clearRect(sx(h.x), sy(h.y), h.width * z * dpr, h.height * z * dpr);
    ctx.restore();
  }
  return typeof performance !== "undefined" ? performance.now() - t0 : 0;
}

function numbers(
  ctx: CanvasRenderingContext2D,
  g: Grid,
  rel: readonly [number, number, number, number],
  hexCells: [number, number][] | null,
  px: (x: number) => number,
  py: (y: number) => number,
  dpr: number,
): void {
  const cells = hexCells ?? cellsIn(g, rel, MOST_CELLS);
  if (!cells) return;
  const first = firstCell(g);
  ctx.font = `${10 * dpr}px system-ui, sans-serif`;
  ctx.textBaseline = "top";
  ctx.textAlign = g.type === "square" ? "left" : "center";
  ctx.lineWidth = 3 * dpr;
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.fillStyle = "rgba(15,15,15,0.95)";
  for (const c of cells) {
    const label = cellLabel(g, c, first);
    if (!label) continue;
    const [cx, cy] = centreOf(g, c);
    const x = g.type === "square" ? cx - g.size * 0.44 : cx;
    const y = g.type === "square" ? cy - g.size * 0.46 : cy - g.size * 0.42;
    ctx.strokeText(label, px(x), py(y));
    ctx.fillText(label, px(x), py(y));
  }
}
