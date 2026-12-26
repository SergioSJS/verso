// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's size is in cells, never in units (ADR 0121 item 4; the
// maintainer's rule of 2026-11-19, after a token teleported into a pasted
// Torre of bigger cells arrived tiny: "tem que dar uma adaptada nesse
// tamanho"). Wherever a token is set down, its box becomes `verso.token.size`
// cells of the cell of the scene it lands in — the grid's `size` across and
// `sizeY` down, a "Sem grade" scene's kept scale, 70 units with no grid at
// all (`tokenDims`) —
// and its place snaps as that scene snaps a token. The same rule as the
// core's teleport landing (`board_teleport::box_in`, `teleports.ts`), for
// the moves the window makes: a drag let go on the board, a paste, a move
// or an undo across scenes (useMoves.ts, sceneLayer.tsx). Pure.

import { type Box, type Grid, snapBox } from "./scene";
import { tokenDims } from "./token";

export type FitScene = { box: Box; grid: Grid | null };

const holds = (b: Box, p: { x: number; y: number }): boolean => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.width && p.y <= b.y + b.height;
const area = (b: Box): number => b.width * b.height;
const round = (n: number): number => Math.round(n * 100) / 100;
const same = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

/** The smallest scene whose box holds the point (as the judge's `sceneAt`). */
export function sceneHolding<S extends { box: Box }>(scenes: readonly S[], p: { x: number; y: number }): S | null {
  let best: S | null = null;
  for (const s of scenes) if (holds(s.box, p) && (best === null || area(s.box) < area(best.box))) best = s;
  return best;
}

/** A token's box of `cells` cells of the scene `s`, centred on `centre`,
 *  snapped as the scene snaps (`snap`: false keeps it where it is, as a
 *  grid that needs aligning again). */
export function boxAt(s: FitScene, centre: { x: number; y: number }, cells: number, snap = true): Box {
  const { width, height } = tokenDims(cells, s.grid);
  const box = { x: centre.x - width / 2, y: centre.y - height / 2, width, height };
  if (!snap || !s.grid?.snap) return { ...box, x: round(box.x), y: round(box.y) };
  const to = snapBox(s.grid, { ...box, x: box.x - s.box.x, y: box.y - s.box.y }, cells);
  return { ...box, x: round(to.x + s.box.x), y: round(to.y + s.box.y) };
}

/** The point a token let go with its box at `b` is set down about: the
 *  pointer `at`, where it lies in the box and the token takes a new size
 *  there (`cells` of `grid`'s cell); else the box's centre. A token of the
 *  wrong size dropped by a drag lands in the cell under the pointer (the
 *  gate of 2026-11-19 (d): its box's centre put it a cell off). */
export function dropCentre(b: Box, at: { x: number; y: number } | null | undefined, cells: number, grid: Grid | null): { x: number; y: number } {
  const centre = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  if (!at || !holds(b, at)) return centre;
  const d = tokenDims(cells, grid);
  return same(d.width, b.width) && same(d.height, b.height) ? centre : { x: at.x, y: at.y };
}

/** A token set down with its box at `asked` (its size as it has it now):
 *  its box at its size in the scene it lands in, or null when that is the
 *  size it has (or it lands in no scene). `keep` "centre" keeps the asked
 *  box's centre, snapped as that scene snaps; "corner" keeps the asked
 *  corner exactly (an undo: the very square it stood on), the scene being
 *  the one holding the centre of the box of its own side there. */
export function fitToken(scenes: readonly FitScene[], asked: Box, cells: number, keep: "centre" | "corner"): Box | null {
  if (keep === "corner") {
    const order = [...scenes].sort((a, b) => area(a.box) - area(b.box));
    for (const s of order) {
      const d = tokenDims(cells, s.grid);
      if (!holds(s.box, { x: asked.x + d.width / 2, y: asked.y + d.height / 2 })) continue;
      if (same(d.width, asked.width) && same(d.height, asked.height)) return null;
      return { x: asked.x, y: asked.y, ...d };
    }
    return null;
  }
  const centre = { x: asked.x + asked.width / 2, y: asked.y + asked.height / 2 };
  const s = sceneHolding(scenes, centre);
  if (!s) return null;
  const d = tokenDims(cells, s.grid);
  if (same(d.width, asked.width) && same(d.height, asked.height)) return null;
  return boxAt(s, centre, cells);
}
