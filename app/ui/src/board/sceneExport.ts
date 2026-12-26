// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's grid in the board's picture (ADR 0121 step T1; ADR 0090 item
// 6): lines Excalidraw draws, put just above the scene's map (or its frame,
// when it has none), so the cards above the map stay above the grid. A
// scene that no longer lies as it was aligned exports no grid, as the
// board shows none. Pure.

import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { type El, nodeData } from "./model";
import { type Grid, type Pt, cellsIn, cornersOf, driftOf, gridLines, isPlain, sceneOf } from "./scene";

/** At most this many cells of one scene go into a picture. */
const MOST = 20000;

function inkOf(g: Grid): string {
  if (g.color === "light") return "#ffffff";
  if (g.color.startsWith("#")) return g.color;
  return "#141414";
}

/** The polylines of a grid over `box`, in the board's units. */
export function gridPolylines(g: Grid, box: { x: number; y: number; width: number; height: number }): Pt[][] {
  const out: Pt[][] = [];
  if (g.type === "square" && !isPlain(g)) {
    // Stretched or turned: the grid's lines as they lie, cut to the frame.
    const lines = gridLines(g, [0, 0, box.width, box.height], MOST) ?? [];
    return lines.map(([a, b]) => [[box.x + a[0], box.y + a[1]], [box.x + b[0], box.y + b[1]]]);
  }
  if (g.type === "square") {
    const s = g.size;
    const c0 = Math.ceil(-g.origin[0] / s);
    const c1 = Math.floor((box.width - g.origin[0]) / s);
    const r0 = Math.ceil(-g.origin[1] / s);
    const r1 = Math.floor((box.height - g.origin[1]) / s);
    if ((c1 - c0 + 1) * (r1 - r0 + 1) > MOST) return [];
    for (let c = c0; c <= c1; c++) out.push([[box.x + g.origin[0] + c * s, box.y], [box.x + g.origin[0] + c * s, box.y + box.height]]);
    for (let r = r0; r <= r1; r++) out.push([[box.x, box.y + g.origin[1] + r * s], [box.x + box.width, box.y + g.origin[1] + r * s]]);
    return out;
  }
  const cells = cellsIn(g, [0, 0, box.width, box.height], MOST);
  for (const c of cells ?? []) {
    const k = cornersOf(g, c);
    if (!k.every(([x, y]) => x >= -0.5 && y >= -0.5 && x <= box.width + 0.5 && y <= box.height + 0.5)) continue;
    out.push([...k, k[0]!].map(([x, y]) => [box.x + x, box.y + y] as Pt));
  }
  return out;
}

/** The grids of the scenes among `all`, as element skeletons to convert,
 *  by the id of the element they go above. */
export function gridSkeletons(all: readonly ExcalidrawElement[]): Map<string, unknown[]> {
  const out = new Map<string, unknown[]>();
  for (const f of all) {
    if (f.type !== "frame" || f.isDeleted) continue;
    const scene = sceneOf(nodeData(f as unknown as El));
    const g = scene?.grid;
    // At opacity 0 no line (zero is zero, 2026-11-19).
    if (!scene || !g || !g.shown || !(g.opacity > 0)) continue;
    const box = { x: f.x, y: f.y, width: f.width, height: f.height };
    const mapId = scene.map;
    const map = mapId ? all.find((e) => e.id === mapId && !e.isDeleted) : undefined;
    if (driftOf(scene, box, mapId ? (map ? { x: map.x, y: map.y, width: map.width, height: map.height } : null) : null) !== "ok") continue;
    const ink = inkOf(g);
    const lines = gridPolylines(g, box).map((pts) => {
      const [x0, y0] = pts[0]!;
      return { type: "line", x: x0, y: y0, points: pts.map(([x, y]) => [x - x0, y - y0]), strokeColor: ink, strokeWidth: g.width, opacity: Math.round(g.opacity * 100), roughness: 0 };
    });
    out.set(map ? map.id : f.id, lines);
  }
  return out;
}
