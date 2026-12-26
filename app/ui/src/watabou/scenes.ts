// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// An imported map's frame made a scene with its grid already on the map
// (ADR 0121 step T1, from ADR 0120's alignment): a dungeon's one frame, a
// house's frame per floor. The generator's cells are CELL board pixels a
// side, so the grid is square at CELL, starting where the cells start; a
// map the generator turned on its page has no grid that lies on it, and
// its scene is made without one (the note says the map is turned). Pure.

import { type Affine } from "./picture";
import { type Box, alignFromCells, aligned, defaultGrid, type Grid, sceneData } from "../board/scene";

/** What one cell of a grid is worth: `distance` in `unit`. */
export type Scale = { distance: number; unit: string };

/** The `verso.scene` of a frame at `group`, its grid's cells `cell` board
 *  pixels a side from `origin` (relative to the frame; null: no grid),
 *  aligned on the card `map` (its id and box on the board) whose picture's
 *  hash is `hash`. `scale`: what a cell is worth, when the import asked it
 *  (the Universal VTT import, 2026-11-26); else the language's usual. */
export function sceneFor(lang: string, group: Box, cell: number, origin: [number, number] | null, map: { id: string; box: Box } | null, hash: string | null, scale?: Scale): Record<string, unknown> {
  const grid: Grid | null = origin ? { ...defaultGrid(lang, "square", cell), ...(scale ? { distance: scale.distance, unit: scale.unit } : {}), origin } : null;
  return sceneData(aligned({ grid, map: null, anchor: null, rest: {} }, group, map, hash));
}

/** Where the cells of a transform from the generator's cells to the board
 *  start, relative to `corner`; null when the map is turned. */
export function originOf(cells: Affine, corner: [number, number]): [number, number] | null {
  const a = alignFromCells(cells, corner);
  return a ? a.origin : null;
}
