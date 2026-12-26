// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Solo play's pause (ADR 0121 item 20; the maintainer's answer B2 of
// 2026-11-19, "pause also in solo"), with no DOM: where it is kept, and
// what is read back. A board's paused scenes, by the folder and the board,
// in this app's own storage, never in the board's file (0012).

/** Most scenes kept paused on one board (a table keeps 2,000 per table). */
export const SOLO_PAUSE_MOST = 500;

/** The key of a board's paused scenes in a folder. */
export const soloPauseKey = (folder: string, board: string): string => `verso.board.pause:${folder}\u0000${board}`;

/** The scenes kept, from what storage holds: anything else is none. */
export function soloPausedOf(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    const out = v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 256);
    return [...new Set(out)].slice(0, SOLO_PAUSE_MOST);
  } catch {
    return [];
  }
}

/** The scenes paused after one is paused or goes on. */
export function soloPauseNext(was: readonly string[], scene: string, paused: boolean): string[] {
  const rest = was.filter((s) => s !== scene);
  return paused ? [...rest, scene].slice(-SOLO_PAUSE_MOST) : rest;
}
