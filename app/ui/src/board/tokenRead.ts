// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token under one cell, read from the file (ADR 0121 item 4, the
// maintainer's decision of 2026-11-26, "corrected on read"): the window
// writes a moved card's box in whole numbers (`fromElements`, decided
// 2026-10-01), so a ¼ token in a cell of 70 (17.5 across, on multiples of
// 17.5) is in the file 18 across at 193. The board SHOWS it at its exact
// spot with its exact size (cell × size): 17.5 across at 192.5. Display
// only: opening a file never rewrites it (invariant 7) — the file keeps its
// numbers until the user moves the token, and `fromElements` takes the box
// shown (`SHOWN_AT`) for the box read, so an unmoved token writes nothing.
// Hex grids and scenes that do not snap are left as they are. Pure.

import { type Box, type Grid, sceneOf, snapBox } from "./scene";
import { sizeOf, tokenDims } from "./token";

/** The key of an element's `customData` holding the box it was shown at
 *  when read (the file's own box lies in `customData.canvas`). */
export const SHOWN_AT = "shownAt";

/** How far the file's box may be from the exact one to be taken for it
 *  written in whole numbers (a rounding is at most half a unit each). */
const ROUNDING = 1;

type Node = { type?: unknown; verso?: unknown; x: number; y: number; width: number; height: number };

const hundredth = (n: number): number => Math.round(n * 100) / 100;

/** The box a token under one cell is shown at, or null when it is shown as
 *  the file has it: not a token under one cell, a grid that is not a
 *  snapping square one, or a box that is not the rounding of the exact one
 *  (a token put elsewhere on purpose is never moved). `scene` is the box of
 *  the scene frame holding it, `grid` that scene's grid. */
export function shownBox(node: Node, grid: Grid | null | undefined, scene: Box): Box | null {
  const v = isObj(node.verso) ? node.verso["token"] : undefined;
  if (!isObj(v)) return null;
  const size = sizeOf(v["size"]);
  if (!(size < 1) || !grid || grid.type !== "square" || !grid.snap) return null;
  const { width, height } = tokenDims(size, grid);
  const to = snapBox(grid, { x: node.x - scene.x, y: node.y - scene.y, width, height }, size);
  const box = { x: hundredth(to.x + scene.x), y: hundredth(to.y + scene.y), width: hundredth(width), height: hundredth(height) };
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= ROUNDING;
  if (!near(box.x, node.x) || !near(box.y, node.y) || !near(box.width, node.width) || !near(box.height, node.height)) return null;
  if (box.x === node.x && box.y === node.y && box.width === node.width && box.height === node.height) return null;
  return box;
}

/** The grid and box of the scene a node lies in (the smallest group holding
 *  it that is a scene), or null. */
export function homeScene(groups: readonly { type?: unknown; verso?: unknown; x: number; y: number; width: number; height: number }[], node: Node): { grid: Grid | null; box: Box } | null {
  let best: { grid: Grid | null; box: Box } | null = null;
  for (const g of groups) {
    if (g === node || g.x > node.x || g.y > node.y || g.x + g.width < node.x + node.width || g.y + g.height < node.y + node.height) continue;
    const sc = sceneOf(g);
    if (!sc || (best && best.box.width * best.box.height <= g.width * g.height)) continue;
    best = { grid: sc.grid, box: { x: g.x, y: g.y, width: g.width, height: g.height } };
  }
  return best;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
