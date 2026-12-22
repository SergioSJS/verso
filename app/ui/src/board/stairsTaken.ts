// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Which of the tokens gone from a board went to another by a teleport, and to
// which, with no DOM (tokenGone.tsx). No mark on the token says it: a
// player's window hears of the deletion too, and is never told where a point
// leads. Its last place says it to who has every point.

import type { El } from "./model";
import type { Rect } from "./moveJudge";
import { scenesOf } from "./playedScenes";
import { farAfter } from "./teleportFar";

/** How long a token this window sent is taken for the one seen gone (ms). */
const SENT_MS = 2000;
const sent = new Map<string, { board: string; at: number }>();
/** This window's own move took the token `id` to `board` (`useMoves.ts`). */
export function wentFar(id: string, board: string, now = performance.now()): void {
  sent.set(id, { board, at: now });
}

export const rectOf = (e: El): Rect => [e.x, e.y, e.x + e.width, e.y + e.height];

/** The board each of the tokens gone (`ids`) went to, by its id: sent there
 *  by this window, or gone from a point that leads there, not standing on it
 *  before (`stood`: where each was when last looked at). */
export function tookStairs(ids: readonly string[], stood: ReadonlyMap<string, Rect>, elements: readonly El[], now = performance.now()): Map<string, string> {
  const out = new Map<string, string>();
  for (const id of ids) {
    const mine = sent.get(id);
    sent.delete(id);
    const from = stood.get(id);
    const e = elements.find((x) => x.id === id);
    const board = mine && now - mine.at < SENT_MS ? mine.board : from && e ? farAfter(scenesOf(elements), from, rectOf(e))?.board : undefined;
    if (board !== undefined) out.set(id, board);
  }
  return out;
}
