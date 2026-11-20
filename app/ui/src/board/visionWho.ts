// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Who sees through a token, and whether it gives sight at all (ADR 0121
// item 10; decided by the maintainer 2026-11-18: set on the token by the
// game master). Kept in the token's `verso.token.vision`, never served to a
// player (the core's `canvas_token` cuts the whole `vision`):
//
// - `who`: absent, the players who edit the token's note; `"players"`,
//   every player of the table; `"gm"`, no player (the game master alone);
//   an array of account ids, those players. What it cannot read is the game
//   master alone, as the core reads it (`board_vision::through_of`).
// - **Off** is `range: 0`, which the core already reads as "sees nothing"
//   (a token with no `vision` sees all around without limit). Turned on
//   again, its range is 12 cells of the scene's grid in its own units
//   (18 m at 1.5 m a cell), never "unlimited" by surprise.

import { type Grid, meanCell } from "./scene";
import type { Token } from "./token";
import { VISION } from "./vision";

export type Who = { kind: "editors" } | { kind: "players" } | { kind: "gm" } | { kind: "chosen"; ids: string[] };
export type WhoKind = Who["kind"];
export const WHO_KINDS: readonly WhoKind[] = ["editors", "players", "chosen", "gm"];
/** As the core: more ids than this read as no player. */
export const WHO_MOST = 256;
/** The cells a token sees when its sight is turned on. */
export const ON_CELLS = 12;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Who sees through the token, as the core reads it. */
export function whoOf(t: Token): Who {
  const v = t.rest[VISION];
  if (v === undefined) return { kind: "editors" };
  if (!isRecord(v)) return { kind: "gm" };
  const w = v["who"];
  if (w === undefined) return { kind: "editors" };
  if (w === "players") return { kind: "players" };
  if (Array.isArray(w) && w.length <= WHO_MOST && w.every((x) => typeof x === "string" && x !== "" && x.length <= 128 && !/\p{Cc}/u.test(x))) {
    return { kind: "chosen", ids: [...new Set(w as string[])].sort() };
  }
  return { kind: "gm" };
}

/** The token with `who` set; every other key of its vision kept, the key
 *  left out for the default (its note's editors). */
export function withWho(t: Token, w: Who): Token {
  const rest = { ...t.rest };
  const was = rest[VISION];
  const v: Record<string, unknown> = isRecord(was) ? { ...was } : {};
  if (w.kind === "editors") delete v["who"];
  else if (w.kind === "chosen") v["who"] = [...new Set(w.ids)].sort();
  else v["who"] = w.kind;
  if (Object.keys(v).length > 0) rest[VISION] = v;
  else delete rest[VISION];
  return { ...t, rest };
}

/** Whether the token gives sight: anything but a range of 0 (or a vision
 *  the core cannot read, which sees nothing). */
export function sightOn(t: Token): boolean {
  const v = t.rest[VISION];
  if (v === undefined) return true;
  if (!isRecord(v)) return false;
  return v["range"] !== 0;
}

/** The range a token is given when its sight is turned on: 12 cells, in
 *  the grid's units (a cell is `distance` of them); in board units with no
 *  grid's measure (70 a cell with no grid at all, as a token's box). */
export function onRange(grid: (Pick<Grid, "size" | "distance"> & { sizeY?: number }) | null): number {
  if (!grid) return ON_CELLS * 70;
  // With no measure, board units: a stretched cell's geometric mean.
  const d = Number.isFinite(grid.distance) && grid.distance > 0 ? grid.distance : meanCell(grid);
  return Math.round(ON_CELLS * d * 1000) / 1000;
}

/** The token with its sight turned on (12 cells, `range`) or off (0); its
 *  angle, facing and `who` kept. */
export function withSight(t: Token, on: boolean, range: number): Token {
  const rest = { ...t.rest };
  const was = rest[VISION];
  const v: Record<string, unknown> = isRecord(was) ? { ...was } : {};
  v["range"] = on ? range : 0;
  rest[VISION] = v;
  return { ...t, rest };
}

/** The ids of `who` as the checkboxes show them: the table's players
 *  chosen, in the table's order. */
export function chosenOf(w: Who): string[] {
  return w.kind === "chosen" ? w.ids : [];
}

/** `who` with the player `id` chosen or not. */
export function toggled(w: Who, id: string, on: boolean): Who {
  const ids = new Set(chosenOf(w));
  if (on) ids.add(id);
  else ids.delete(id);
  return { kind: "chosen", ids: [...ids].sort() };
}
