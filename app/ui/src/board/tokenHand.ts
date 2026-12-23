// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a hand does to a token in the Tokens mode, told to who follows it
// on the same board (the review of 2026-12-22). The mode has a drag of its
// own (`tokensMode.tsx`): the element stays where it was until the drop, so
// the board's own news say nothing of a drag, and a click on the token
// already selected changes nothing either. The sight waited for both.

/** A token held at a place (its box's corner, on the cell a drop would take
 *  it to), the hand let go (dropped or given up), or a token clicked. */
export type HandNews = { kind: "drag"; id: string; x: number; y: number } | { kind: "end" } | { kind: "click"; id: string };
type Hears = (n: HandNews) => void;

/** By the board they are on (its api's ref, one per board). */
const heard = new WeakMap<object, Set<Hears>>();

export function tellHand(board: object, n: HandNews): void {
  for (const h of [...(heard.get(board) ?? [])]) h(n);
}

/** Told of each; returns the way to stop hearing. */
export function onHand(board: object, h: Hears): () => void {
  const all = heard.get(board) ?? new Set<Hears>();
  heard.set(board, all);
  all.add(h);
  return () => void all.delete(h);
}
