// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's grid drawn on one canvas over the board (ADR 0121 item 2 and
// step T1): only the cells in view, one path stroked once per scene (a hex
// cell adds three of its six sides; its neighbours add the rest), never
// over a card that lies in the scene above its map, and not at all where
// the cells are too small on screen to be told apart. One thin line, put
// on the device's pixels (gridInk.ts), crisp at every zoom — a grid that is
// not turned; a turned square grid's lines are cut to the view as they lie
// (`gridLines`), a stretched or turned hex cell is drawn by its corners
// (A11 of 2026-11-19). Measured on a scene
// of 200 × 200 cells (e2e/board-scene.spec.mjs): the time of the last
// drawing is on the canvas, `data-draw-ms`.

import { type Box, type Grid, cellLabel, cellsIn, cornersOf, firstCell, gridLines, labelAt } from "./scene";
import { crisp, drawn, gridInk, lineWidth } from "./gridInk";

/** The view, as the board's layers have it. */
export type ViewNow = { scrollX: number; scrollY: number; zoom: number; width: number; height: number };

/** `light`: the mean luminance of the scene's map (its `auto` ink). */
/** `align`: the grid aligner's preview (decision A4 of 2026-11-19): drawn
 *  whatever the grid's look, one device pixel wide, as a two-tone dash —
 *  black and white alternating — that reads over any map, never dimming it
 *  and never hiding a line of it under a halo. */
export type Drawn = { box: Box; grid: Grid; holes: readonly Hole[]; light: number; align?: boolean };

/** Where a card of the scene lies above its map, so no line is drawn: its
 *  box; of a token, `round`, the disc in it. A token's box is its cell, and
 *  the lines of the cell went with it: a gap in the grid round every token
 *  (the live review of 2026-12-22). */
export type Hole = Box & { round?: boolean };

/** The alignment ink's dash, in device pixels. */
export const ALIGN_DASH = 4;

/** Below this many pixels a cell is not drawn. */
export const MIN_CELL_PX = 6;
/** Numbers are written in cells at least this wide on screen. */
const NUMBER_CELL_PX = 34;
/** At most this many cells are drawn per scene in one view. */
const MOST_CELLS = 30000;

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
  for (const { box, grid: g, holes, light, align } of scenes) {
    const down = g.sizeY || g.size;
    const least = Math.min(g.size, down);
    if ((!g.shown && !align) || least * z < MIN_CELL_PX) continue;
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
    const w = align ? 1 : lineWidth(g.width, dpr);
    if (g.type === "square" && !g.angle) {
      // Upright (stretched or not): on the device's pixels, crisp.
      const s = g.size;
      const c0 = Math.floor((rel[0] - g.origin[0]) / s);
      const c1 = Math.ceil((rel[2] - g.origin[0]) / s);
      const r0 = Math.floor((rel[1] - g.origin[1]) / down);
      const r1 = Math.ceil((rel[3] - g.origin[1]) / down);
      for (let c = c0; c <= c1; c++) {
        const x = crisp(px(g.origin[0] + c * s), w);
        path.moveTo(x, py(rel[1]));
        path.lineTo(x, py(rel[3]));
      }
      for (let r = r0; r <= r1; r++) {
        const y = crisp(py(g.origin[1] + r * down), w);
        path.moveTo(px(rel[0]), y);
        path.lineTo(px(rel[2]), y);
      }
    } else if (g.type === "square") {
      // Turned: each line cut to the view as it lies (no pixel to hold it to).
      const lines = gridLines(g, rel, MOST_CELLS);
      if (!lines) {
        ctx.restore();
        continue;
      }
      for (const [a, b] of lines) {
        path.moveTo(px(a[0]), py(a[1]));
        path.lineTo(px(b[0]), py(b[1]));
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
    if (align) {
      // Black dashes, then white ones in their gaps: full opacity, one pixel.
      ctx.lineWidth = w;
      ctx.lineCap = "butt";
      ctx.setLineDash([ALIGN_DASH, ALIGN_DASH]);
      ctx.strokeStyle = "rgb(0,0,0)";
      ctx.lineDashOffset = 0;
      ctx.stroke(path);
      ctx.strokeStyle = "rgb(255,255,255)";
      ctx.lineDashOffset = ALIGN_DASH;
      ctx.stroke(path);
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
    } else if (drawn(g)) {
      // One line, no halo (gridInk.ts); none at all at opacity 0.
      ctx.lineJoin = "round";
      ctx.strokeStyle = gridInk(g, light);
      ctx.lineWidth = w;
      ctx.stroke(path);
    }
    if (!align && g.numbers && least * z >= NUMBER_CELL_PX) numbers(ctx, g, rel, [box.width, box.height], cells, px, py, dpr);
    // Where a card of the scene lies above its map, no line.
    const discs = new Path2D();
    let round = false;
    for (const h of holes) {
      if (h.x >= x1 || h.y >= y1 || h.x + h.width <= x0 || h.y + h.height <= y0) continue;
      if (!h.round) {
        ctx.clearRect(sx(h.x), sy(h.y), h.width * z * dpr, h.height * z * dpr);
        continue;
      }
      // Inside the cell's own lines, which meet the disc's four ends.
      const [cx, cy] = [sx(h.x + h.width / 2), sy(h.y + h.height / 2)];
      const [rx, ry] = [Math.max(0, (h.width * z * dpr) / 2 - w), Math.max(0, (h.height * z * dpr) / 2 - w)];
      discs.moveTo(cx + rx, cy);
      discs.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      round = true;
    }
    if (round) {
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "#000";
      ctx.fill(discs);
    }
    ctx.restore();
  }
  return typeof performance !== "undefined" ? performance.now() - t0 : 0;
}

function numbers(
  ctx: CanvasRenderingContext2D,
  g: Grid,
  rel: readonly [number, number, number, number],
  area: readonly [number, number],
  hexCells: [number, number][] | null,
  px: (x: number) => number,
  py: (y: number) => number,
  dpr: number,
): void {
  const cells = hexCells ?? cellsIn(g, rel, MOST_CELLS);
  if (!cells) return;
  const first = firstCell(g, area);
  ctx.font = `${10 * dpr}px system-ui, sans-serif`;
  ctx.textBaseline = "top";
  ctx.textAlign = g.type === "square" ? "left" : "center";
  ctx.lineWidth = 3 * dpr;
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.fillStyle = "rgba(15,15,15,0.95)";
  for (const c of cells) {
    const label = cellLabel(g, c, first);
    if (!label) continue;
    const [x, y] = labelAt(g, c);
    ctx.strokeText(label, px(x), py(y));
    ctx.fillText(label, px(x), py(y));
  }
}
