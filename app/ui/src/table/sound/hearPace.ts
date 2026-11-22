// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// When a player's window asks the server what she hears of her scene's
// sound sources (`table_hear`, ADR 0124 item 11). What she hears changes
// only when her place changes, the board changes (her token moved, the game
// master's edit of a source, a door) or a sound starts: asked then, at most
// once a second, and otherwise once in a long while — it asked every two
// seconds all session long (the real-app retest of 2026-11-22; Verso must
// be light). Pure: the window's module (`ambience.ts`) keeps the clock.

/** The longest a player's window goes without asking (a change it was not
 *  told of: a source the server does not serve her the board's change of). */
export const HEAR_EVERY_MS = 10000;
/** The shortest between two asks after changes of the board. */
export const HEAR_AFTER_CHANGE_MS = 1000;
/** What the board's room says when its state changed (boardRoom.ts). */
export const BOARD_ROOM_CHANGED = "verso:board-room-changed";

/** How long after a change of the board the window asks: at once when the
 *  last ask is a second old, else when it will be. */
export function hearWait(now: number, lastAsk: number): number {
  return Math.max(0, lastAsk + HEAR_AFTER_CHANGE_MS - now);
}

/** Whether the slow round asks now: nothing asked for the long gap. */
export function hearDue(now: number, lastAsk: number): boolean {
  return now - lastAsk >= HEAR_EVERY_MS;
}
