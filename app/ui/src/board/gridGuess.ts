// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* The order a scene map's grid is guessed in (the maintainer's decisions of
 * 2026-11-19, A2/A8/A9/A10/A11; the memo `grid-align-2026-11-19.md` §3.1):
 *
 *   1. a Universal VTT file's `pixels_per_grid` (read by `uvtt/read.ts`), exact;
 *   2. the file's name: `140px`, `150dpi`, `100ppi`; columns × rows `[22x30]`,
 *      `(22x30)`, `_22x30_`, ` 22x30 ` (× too), taken only when W/C and H/R
 *      agree within 1 % (a bare `22x30` may be inches); `gridless`,
 *      `sem grade`, `no grid` (no analysis); `gridded`;
 *   3. the picture's analysis (`gridDetect.ts`), seeded by 2 and 4;
 *   4. the picture's size against the usual cells (70, 100, 140, 200, 256,
 *      50, 72, 150, 300): never the guess itself, only suggestions (A9).
 *
 * Each guess carries a `reason` the strip words in either language. Pure:
 * no DOM, no IO. Lengths are the picture's pixels. */

import type { Uvtt } from "../uvtt/read";
import { MAX_CELL, MIN_CELL } from "./scene";
import type { Detected, GridHint, GridKind } from "./gridDetect";

/** The usual cells, in px, most often met first (the memo's §1.2). */
export const SIZE_PRIOR: readonly number[] = [70, 100, 140, 200, 256, 50, 72, 150, 300];

/** What a file's name says of its grid. */
export type NameRead = {
  /** A cell size, with the text it was read from (`70px`, `[22x30]`). */
  cell: { cellX: number; cellY: number; text: string; how: "px" | "cells" } | null;
  /** The text saying the picture has no grid drawn (`gridless`). */
  gridless: string | null;
  /** The name says the picture has its grid drawn (`gridded`). */
  gridded: boolean;
};

/** A guessed grid, in the picture's pixels (`gridDetect.ts`'s conventions). */
export type GuessedGrid = { type: GridKind; cellX: number; cellY: number; angle: number; origin: [number, number] };

/** Why the guess is what it is, for the strip's words. */
export type Reason =
  /** The Universal VTT file's own grid. */
  | { kind: "uvtt" }
  /** The file's name, not checked on the picture (the analysis found no grid, or could not run). */
  | { kind: "name"; text: string; checked: false }
  /** The picture's analysis: `support` (0..1) of its lines lie on the map's.
   *  `confirms`: the name's (or, seeded, the size's) cell agrees; `differs`:
   *  the name said another cell (`text`). */
  | { kind: "image"; support: number; confirms?: "name" | "size"; differs?: "name"; text?: string }
  /** The name says the picture has no grid: nothing was analysed. */
  | { kind: "gridless"; text: string }
  /** Nothing found; `timedOut` when the time budget ran out first. */
  | { kind: "none"; timedOut?: true }
  /** No worker could be made: nothing analysed (the main thread is never used). */
  | { kind: "noWorker" }
  /** The picture could not be decoded. */
  | { kind: "unreadable" }
  /** The guess was cancelled. */
  | { kind: "cancelled" };

export type ReasonKind = Reason["kind"];

export type Guess = {
  /** The guess; null when there is none (the strip opens on *Sem grade*). */
  grid: GuessedGrid | null;
  reason: Reason;
  /** Cells the picture's size is a whole multiple of, ranked: hints the
   *  person may apply, never the guess (A9). */
  suggestions: number[];
  /** The analysis's own result, with its times. */
  found?: Detected;
};

const PX = /(?<![\d.,])(\d{2,3})\s*(px|ppi|dpi)(?![a-z])/i;
const CELLS = /(?:^|([[(])|[_ ])(\d{1,3})\s*([x×])\s*(\d{1,3})(?=([\])])|[_ .]|$)/gi;
const GRIDLESS = /gridless|sem.?grade|(?<![a-z])no.?grid/i;
const GRIDDED = /gridded/i;

const baseName = (name: string): string => name.slice(Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\")) + 1);
const inBounds = (c: number): boolean => c >= MIN_CELL && c <= MAX_CELL;

/** What the file's name says (case-insensitive). `width` and `height` are
 *  the picture's, for columns × rows (0 when not known: those are not taken). */
export function readName(fileName: string, width: number, height: number): NameRead {
  const name = baseName(fileName);
  const gl = GRIDLESS.exec(name);
  const out: NameRead = { cell: null, gridless: gl ? gl[0] : null, gridded: GRIDDED.test(name) };
  const px = PX.exec(name);
  if (px) {
    const c = Number(px[1]);
    if (inBounds(c)) out.cell = { cellX: c, cellY: c, text: px[0].replace(/\s+/g, ""), how: "px" };
  }
  if (!out.cell && width > 0 && height > 0) {
    for (const m of name.matchAll(CELLS)) {
      const cols = Number(m[2]), rows = Number(m[4]);
      if (cols < 1 || rows < 1) continue;
      const a = width / cols, b = height / rows;
      if (Math.abs(a - b) > 0.01 * Math.max(a, b) || !inBounds(a) || !inBounds(b)) continue;
      out.cell = { cellX: a, cellY: b, text: `${m[1] ?? ""}${m[2]}${m[3]}${m[4]}${m[5] ?? ""}`, how: "cells" };
      break;
    }
  }
  return out;
}

/** The usual cells (`SIZE_PRIOR`) the picture's width and height are both
 *  whole multiples of (within 0.5 % of the cell, at least 1 px; at least two
 *  cells each way), in the prior's order. A picture of 6000 × 4000 fits 100,
 *  200 and 50 alike: hints, never a guess. */
export function sizeSuggestions(width: number, height: number): number[] {
  const out: number[] = [];
  for (const c of SIZE_PRIOR) {
    const tol = Math.max(1, 0.005 * c);
    const nx = Math.round(width / c), ny = Math.round(height / c);
    if (nx < 2 || ny < 2) continue;
    if (Math.abs(width - nx * c) <= tol && Math.abs(height - ny * c) <= tol) out.push(c);
  }
  return out;
}

/** The hints the analysis is seeded with: the name's cell, then the size's three first. */
export function hintsOf(name: NameRead, suggestions: readonly number[]): GridHint[] {
  const out: GridHint[] = [];
  if (name.cell) out.push({ cellX: name.cell.cellX, cellY: name.cell.cellY, from: "name" });
  for (const c of suggestions.slice(0, 3)) if (!name.cell || Math.abs(c - name.cell.cellX) > 0.02 * c) out.push({ cellX: c, from: "size" });
  return out;
}

/** The analysis is skipped: the name says there is no grid drawn. */
export const skipsAnalysis = (name: NameRead): boolean => name.gridless !== null;

const nameGrid = (n: NonNullable<NameRead["cell"]>): GuessedGrid => ({ type: "square", cellX: n.cellX, cellY: n.cellY, angle: 0, origin: [0, 0] });

/** The guess from what is known. `uvtt`: the Universal VTT file's reading
 *  (its grid is taken as the T9 import takes it: the file's cell from the
 *  picture's corner). `found`: the analysis's result. `failure`: why there is
 *  no analysis. */
export function decide(input: {
  name: NameRead;
  suggestions: number[];
  uvtt?: Pick<Uvtt, "cell"> | null;
  found?: Detected | null;
  failure?: "noWorker" | "unreadable" | "cancelled";
}): Guess {
  const { name, suggestions, uvtt, found, failure } = input;
  const base = { suggestions, ...(found ? { found } : {}) };
  if (uvtt) return { ...base, grid: { type: "square", cellX: uvtt.cell, cellY: uvtt.cell, angle: 0, origin: [0, 0] }, reason: { kind: "uvtt" } };
  if (name.gridless !== null) return { ...base, grid: null, reason: { kind: "gridless", text: name.gridless } };
  if (failure === "cancelled") return { ...base, grid: null, reason: { kind: "cancelled" } };
  if (found && found.type !== "none") {
    const grid: GuessedGrid = { type: found.type, cellX: found.cellX, cellY: found.cellY, angle: found.angle, origin: [found.origin[0], found.origin[1]] };
    const reason: Reason = { kind: "image", support: found.support };
    const n = name.cell;
    if (n && Math.abs(found.cellX - n.cellX) <= 0.02 * n.cellX && Math.abs(found.cellY - n.cellY) <= 0.02 * n.cellY) {
      reason.confirms = "name";
      reason.text = n.text;
    } else if (n) {
      reason.differs = "name";
      reason.text = n.text;
    } else if (found.path === "hint") reason.confirms = "size";
    return { ...base, grid, reason };
  }
  if (name.cell) return { ...base, grid: nameGrid(name.cell), reason: { kind: "name", text: name.cell.text, checked: false } };
  if (failure) return { ...base, grid: null, reason: { kind: failure } };
  return { ...base, grid: null, reason: found && "timedOut" in found && found.timedOut ? { kind: "none", timedOut: true } : { kind: "none" } };
}

/** The whole order, with the analysis given as `detect` (null: no worker). */
export async function guessGrid(input: {
  fileName: string;
  width: number;
  height: number;
  uvtt?: Pick<Uvtt, "cell"> | null;
  detect?: ((hints: GridHint[]) => Promise<Detected>) | null;
}): Promise<Guess> {
  const name = readName(input.fileName, input.width, input.height);
  const suggestions = sizeSuggestions(input.width, input.height);
  if (input.uvtt || skipsAnalysis(name)) return decide({ name, suggestions, uvtt: input.uvtt ?? null });
  if (!input.detect) return decide({ name, suggestions, failure: "noWorker" });
  let found: Detected;
  try {
    found = await input.detect(hintsOf(name, suggestions));
  } catch {
    return decide({ name, suggestions, failure: "unreadable" });
  }
  if (found.type === "none" && found.cancelled) return decide({ name, suggestions, found, failure: "cancelled" });
  return decide({ name, suggestions, found });
}
