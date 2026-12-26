// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's move this window asked (useMoves.ts), drawn at once at the place
// asked until the board's elements have it, and let go then — or as soon
// as the room put the token anywhere else (a teleport, ADR 0121 item 21):
// a landing from the room always wins over the place asked. Pure.

/** A move this window asked, until the drawn elements have it: the place
 *  asked, its version, and where the token stood before. */
export type Asked = { x: number; y: number; version: number; before: readonly (readonly [number, number])[] };

/** Whether the drawn token `e` lets the ask `p` go: it is at the place asked,
 *  at a later version, or anywhere it was neither asked to nor stood before
 *  (the room put it there). */
export function releases(p: Asked, e: { x: number; y: number; version?: unknown }): boolean {
  if (p.x === e.x && p.y === e.y) return true;
  if (typeof e.version === "number" && e.version > p.version) return true;
  return !p.before.some(([x, y]) => x === e.x && y === e.y);
}
