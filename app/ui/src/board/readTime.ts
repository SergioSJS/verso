// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A note over the map that tells what has just happened ("the game master
// moved your view", "called you to the Hall") goes by itself once there was
// time to read it and to press its way back: at a real table nobody closed
// it, and it lay over the map for the rest of the scene, with the next one
// drawn over it (the play test of 2026-12-23). Only seconds in which the
// window is seen count, and none while the pointer or the keyboard is in it.

import { useEffect } from "react";

/** How long such a note stays (ms). */
export const READ_MS = 20_000;
const BEAT = 1000;

/** `done` once the note `testId`, up since `on` came to be true, was up
 *  `READ_MS` before eyes. */
export function useReadTime(on: unknown, testId: string, done: () => void): void {
  useEffect(() => {
    if (!on) return;
    let left = READ_MS;
    const beat = window.setInterval(() => {
      const note = document.querySelector(`[data-testid="${testId}"]`);
      if (document.visibilityState !== "visible" || note?.matches(":hover, :focus-within")) return;
      left -= BEAT;
      if (left <= 0) {
        window.clearInterval(beat);
        done();
      }
    }, BEAT);
    return () => window.clearInterval(beat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
}
