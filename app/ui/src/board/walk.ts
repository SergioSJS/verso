// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token moved by a finger (ADR 0121 item 5a; the maintainer, 2026-11-21:
// "às vezes vai um clique errado"), the window's half with no DOM and no
// IO: the arrows round a token (eight on a square grid or with none, six on
// a hex one), and how far a way is, step by step, as the scene's grid
// counts it. The way itself is worked out where the walls are
// (`verso_core::board_route`: the server's at a table, the app's host in
// solo play), as the middles the token stands on.

import { fromGridSpace, type Grid, type Pt, toGridSpace } from "./scene";
import { NO_GRID_CELL } from "./tokenMove";

/** The eight winds, clockwise from the east (y grows down the screen). */
export const WINDS = ["e", "se", "s", "sw", "w", "nw", "n", "ne"] as const;
export type Wind = (typeof WINDS)[number];

export type PadStep = {
  wind: Wind;
  /** The step, in board units. */
  d: [number, number];
  /** Its direction on the screen, in radians, clockwise from the east. */
  turn: number;
};

const SQRT3 = Math.sqrt(3);

/** The steps the arrows round a token make, clockwise from the east-most:
 *  a cell each way as the grid lies, stretched and turned as it is. */
export function padSteps(grid: Grid | null): PadStep[] {
  const s = grid?.size ?? NO_GRID_CELL;
  const h = (s * SQRT3) / 2;
  const regular: Pt[] =
    grid?.type === "hex-pointy"
      ? [[s, 0], [s / 2, h], [-s / 2, h], [-s, 0], [-s / 2, -h], [s / 2, -h]]
      : grid?.type === "hex-flat"
        ? [[h, s / 2], [0, s], [-h, s / 2], [-h, -s / 2], [0, -s], [h, -s / 2]]
        : [[s, 0], [s, s], [0, s], [-s, s], [-s, 0], [-s, -s], [0, -s], [s, -s]];
  const zero = grid ? fromGridSpace(grid, [0, 0]) : [0, 0];
  return regular.map((v) => {
    const p = grid ? fromGridSpace(grid, v) : v;
    const d: [number, number] = [p[0] - zero[0]!, p[1] - zero[1]!];
    const turn = Math.atan2(d[1], d[0]);
    return { wind: WINDS[(Math.round(turn / (Math.PI / 4)) + 8) % 8]!, d, turn };
  });
}

/** An arrow's side, in px: a finger's. */
export const PAD_BTN = 44;
/** How far from the token's middle the arrows stand, in px: clear of the
 *  token (`side` px on screen) and of one another. */
export function padRing(side: number, steps: number): number {
  return Math.max(side / 2 + PAD_BTN / 2 + 6, (steps * (PAD_BTN + 4)) / (2 * Math.PI));
}

/** The cells of a way of single steps, `points` the middles the token
 *  stands on from its own place (relative to the scene's corner): the
 *  grid's own count, where `5-10-5` alternates over the whole way (the
 *  ruler's, leg by leg, would count every slanted step as one). */
export function cellsOfWay(grid: Grid, points: readonly Pt[]): number {
  let straight = 0;
  let slanted = 0;
  for (let i = 1; i < points.length; i++) {
    const a = toGridSpace(grid, points[i - 1]!);
    const b = toGridSpace(grid, points[i]!);
    const dx = Math.abs(b[0] - a[0]) / grid.size;
    const dy = Math.abs(b[1] - a[1]) / grid.size;
    if (grid.type === "square" && dx > 0.5 && dy > 0.5) slanted++;
    else straight++;
  }
  if (grid.type !== "square" || grid.diagonals === "equal") return straight + slanted;
  if (grid.diagonals === "euclid") return straight + slanted * Math.SQRT2;
  return straight + slanted + Math.floor(slanted / 2);
}
