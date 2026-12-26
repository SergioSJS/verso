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
//   again, the 0 is taken away: in light it sees its whole line of sight
//   (ADR 0121 item 11, 2026-11-21), in the dark what its darkvision gives.
//   The range is no longer offered (decided 2026-11-21: one field,
//   darkvision); an old range a file holds is kept as it is.

import type { Token } from "./token";
import { VISION } from "./vision";

export type Who = { kind: "editors" } | { kind: "players" } | { kind: "gm" } | { kind: "chosen"; ids: string[] };
export type WhoKind = Who["kind"];
export const WHO_KINDS: readonly WhoKind[] = ["editors", "players", "chosen", "gm"];
/** As the core: more ids than this read as no player. */
export const WHO_MOST = 256;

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

/** The token with its sight turned off (`range: 0`) or on again (the 0
 *  taken away); its angle, facing, darkvision, `who` and any other range
 *  kept. `kept`: an old range the file held when the dialog opened, put
 *  back when sight is on again — off and on never drop it (ADR 0121's "one
 *  field"; Fable 2026-11-21 board-ui M9). */
export function withSight(t: Token, on: boolean, kept: number | null = null): Token {
  const rest = { ...t.rest };
  const was = rest[VISION];
  const v: Record<string, unknown> = isRecord(was) ? { ...was } : {};
  if (!on) v["range"] = 0;
  else if (v["range"] === 0) {
    if (kept !== null && Number.isFinite(kept) && kept > 0) v["range"] = kept;
    else delete v["range"];
  }
  if (Object.keys(v).length > 0) rest[VISION] = v;
  else delete rest[VISION];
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
