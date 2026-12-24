// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* ---------- A connection lost while nobody looked ----------
 * A phone and a tablet cut the network of what is not on the screen: each
 * time the person came back from another app the window said the server was
 * gone, then that it was back, and counted one more on the bell (an iPad's
 * browser, 2026-12-23). A loss met out of sight, or just after, is said only
 * if it lasts; the status line has said it meanwhile. One in front of the
 * person is said at once, as ever. */

/** How long such a loss may take to mend before it is said. */
export const GRACE_MS = 6000;
/** How long after the window is seen again a loss is still of the time away:
 *  the connection is looked at then, and a dead one takes a few seconds to
 *  be known as such (web/linkWatch.ts). */
export const JUST_BACK_MS = 15_000;
/** A timer this late was held with the page (a phone asleep). */
const HELD_MS = 1000;

let seenAt = -Infinity;
const waiting = new Map<string, { from: number; timer: ReturnType<typeof setTimeout> }>();

if (typeof document === "object") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") seenAt = Date.now();
  });
}

/** Say the loss of `key` by `say`: now, or after the grace, unless `mended`
 *  is told meanwhile. Said again of the same key meanwhile, the
 *  newest words are the ones said, no later. */
export function sayUnlessMended(key: string, say: () => void): void {
  const before = waiting.get(key);
  if (!before && document.visibilityState !== "hidden" && Date.now() - seenAt >= JUST_BACK_MS) return say();
  const from = before?.from ?? Date.now();
  mended(key);
  let held = false;
  const arm = (ms: number): void => {
    const due = Date.now() + ms;
    waiting.set(key, {
      from,
      timer: setTimeout(() => {
        const now = Date.now();
        // Asleep with the page: the connection is only being looked at now.
        // Once: a window left behind has its timers slowed, and is told.
        if (!held && now - due > HELD_MS) {
          held = true;
          return arm(GRACE_MS);
        }
        const left = Math.max(from, seenAt) + GRACE_MS - now;
        if (left > 0) return arm(left);
        waiting.delete(key);
        say();
      }, ms),
    });
  };
  arm(Math.max(0, from + GRACE_MS - Date.now()));
}

/** The connection of `key` is back, or something else is said of it. */
export function mended(key: string): void {
  clearTimeout(waiting.get(key)?.timer);
  waiting.delete(key);
}
