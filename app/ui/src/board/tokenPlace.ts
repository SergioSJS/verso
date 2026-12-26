// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where a token goes (ADR 0121 item 4): the scene whose box holds a point,
// and a token's box there — its sides in cells of the scene's grid, centred
// on the point and snapped to the grid when the scene snaps. The same for
// "Tornar token" on a card (tokenLayer.tsx) and for a note dropped on a
// scene and made a token at once (dropActions.ts). Pure: no Excalidraw.

import { type CanvasNode, type El, nodeData } from "./model";
import { type Box, type Grid, sceneOf, snapBox } from "./scene";
import { type Token, tokenDims, withToken } from "./token";

type Frame = { type: string; isDeleted?: boolean; x: number; y: number; width: number; height: number };

const within = (p: { x: number; y: number }, b: Box): boolean => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.width && p.y <= b.y + b.height;

/** The scene frame whose box holds the point (the smallest, when scenes
 *  overlap: as the judge, the core and every snap read it), with its grid
 *  when it has one; null outside every scene. */
export function sceneAtPoint(els: readonly Frame[], p: { x: number; y: number }, lang: string): { id: string; grid: Grid | null; box: Box } | null {
  let best: { id: string; grid: Grid | null; box: Box } | null = null;
  for (const f of els) {
    if (f.isDeleted || f.type !== "frame") continue;
    const box = { x: f.x, y: f.y, width: f.width, height: f.height };
    if (!within(p, box) || (best && best.box.width * best.box.height <= box.width * box.height)) continue;
    const sc = sceneOf(nodeData(f as unknown as El), lang);
    if (sc) best = { id: String((f as unknown as El).id), grid: sc.grid, box };
  }
  return best;
}

/** The grid of the scene whose box holds the point (`sceneAtPoint`), if it has one. */
export function gridAt(els: readonly Frame[], p: { x: number; y: number }, lang: string): { grid: Grid; box: Box } | null {
  const s = sceneAtPoint(els, p, lang);
  return s?.grid ? { grid: s.grid, box: s.box } : null;
}

/** A token's box of `size` cells centred on `centre`: held to the cells of
 *  the scene's grid there when it snaps (one under a cell to its cell's
 *  quarters or sixteenths; rounded to the hundredth). */
export function tokenBox(els: readonly Frame[], centre: { x: number; y: number }, size: number, lang: string): Box {
  const at = gridAt(els, centre, lang);
  const { width, height } = tokenDims(size, at?.grid ?? null);
  let box = { x: centre.x - width / 2, y: centre.y - height / 2, width, height };
  if (at?.grid.snap) {
    const to = snapBox(at.grid, { ...box, x: box.x - at.box.x, y: box.y - at.box.y }, size);
    box = { ...box, x: Math.round((to.x + at.box.x) * 100) / 100, y: Math.round((to.y + at.box.y) * 100) / 100 };
  }
  return box;
}

/** The token "Tornar token" makes: one cell, no face yet. */
export const NEW_TOKEN: Token = { size: 1, rest: {} };

/** A note's card made a token where it lies, as "Tornar token" makes it:
 *  marked a token of one cell, its box sized and snapped to the scene's
 *  grid about the card's centre. */
export function asNewToken(node: CanvasNode, els: readonly Frame[], lang: string): CanvasNode {
  const centre = { x: node.x + node.width / 2, y: node.y + node.height / 2 };
  const box = tokenBox(els, centre, NEW_TOKEN.size, lang);
  return { ...withToken(node, { ...NEW_TOKEN, rest: {} }), ...box };
}
