// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A line the status bar must let be read: the board's word that a frame is
// now a scene ("the drawing inside it is its map, and fog and vision work
// over it") was overwritten within milliseconds by the background's "The
// map of … is ready for the players." (e2e/board-drawn-scene.spec.mjs raced
// on it), so a person could never read it. A held line stays its reading
// time; a background line said meanwhile waits for it, and is said then
// only if nothing newer took the bar. The routine "Saved." of the save the
// line's own change causes does not take its place either (quietStatus.ts's
// hold): it did, 0.7 s after, and the background line, finding no held line
// on the bar, followed at once (the same spec, 1 in 30 under load,
// 2026-11-24). The clock and the timer are the caller's.

import { holdSaid } from "../quietStatus";

/** The held line and when its reading time ends. */
let held = { text: "", until: 0 };

/** How long a line takes to read: 60 ms a character, 4 s at least, 10 s at most. */
export function readingMs(text: string): number {
  return Math.min(10_000, Math.max(4_000, text.length * 60));
}

/** Say a line that must be read: a background line waits for it. */
export function sayHeld(status: (text: string) => void, text: string, now: number = Date.now()): void {
  held = { text, until: now + readingMs(text) };
  status(text);
  holdSaid(text);
}

/** How much longer the bar's `current` line is held (0 when it is not a
 *  held line, or its reading time is over). */
export function heldFor(current: string, now: number = Date.now()): number {
  return current !== "" && current === held.text ? Math.max(0, held.until - now) : 0;
}

/** Say a background line (a map made ready for the players): at once, or,
 *  while a held line is being read, when its time is over — and then only
 *  if the bar still shows it (a newer line is never overwritten). */
export function sayAfterHeld(
  status: (text: string) => void,
  current: () => string,
  text: string,
  now: () => number = Date.now,
  later: (f: () => void, ms: number) => void = (f, ms) => void window.setTimeout(f, ms),
): void {
  const showing = current();
  const left = heldFor(showing, now());
  if (left === 0) return status(text);
  later(() => {
    if (current() === showing) status(text);
  }, left);
}
