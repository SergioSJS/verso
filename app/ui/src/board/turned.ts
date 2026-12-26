// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A phone or a tablet turned over the map: what was in the middle of the
// board stays in the middle. Excalidraw keeps the view's top left corner, so
// a token in the middle of a phone held upright was under the foot of the
// screen once it lay down (on a real phone, 2026-12-23). A window resized or
// a panel opened moves nothing, as before.

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject, useEffect } from "react";

type Size = { w: number; h: number };
type Move = { x: number; y: number };

/** How long a size has to hold before it is the one a turn starts from. */
const REST_MS = 1000;

/** How far the view goes, in screen pixels, from a board of `was` to one of
 *  `now`; null when it was not turned, or is out of sight. A turn makes one
 *  side longer and the other shorter: a keyboard over the foot or a panel at
 *  the side changes one of them only. */
export function turnedBy(was: Size, now: Size): Move | null {
  if (!was.w || !was.h || !now.w || !now.h) return null;
  if (was.w > was.h === now.w > now.h) return null;
  if ((now.w - was.w) * (now.h - was.h) >= 0) return null;
  return { x: (now.w - was.w) / 2, y: (now.h - was.h) / 2 };
}

/** A turn as a phone gives it: in steps. Android puts the insets of the new
 *  side on first and the size after, so a board of 901 × 297 goes through
 *  450 × 72 on its way to 421 × 806. Each step is counted from the size the
 *  board had at rest, less what was already given. */
export class Turning {
  private given: Move = { x: 0, y: 0 };
  constructor(private rested: Size) {}

  /** What the view still has to move at this size. */
  to(now: Size): Move {
    const all = turnedBy(this.rested, now) ?? { x: 0, y: 0 };
    const more = { x: all.x - this.given.x, y: all.y - this.given.y };
    this.given = all;
    return more;
  }

  rest(at: Size): void {
    this.rested = at;
    this.given = { x: 0, y: 0 };
  }
}

export function useTurnedView(board: RefObject<HTMLElement | null>, api: RefObject<ExcalidrawImperativeAPI | null>): void {
  useEffect(() => {
    const c = board.current;
    if (!c) return;
    const turning = new Turning({ w: c.clientWidth, h: c.clientHeight });
    let still = 0;
    const ro = new ResizeObserver(() => {
      const now: Size = { w: c.clientWidth, h: c.clientHeight };
      // A tab behind has no size: turned meanwhile, it is seen when it shows.
      if (!now.w || !now.h) return;
      clearTimeout(still);
      still = window.setTimeout(() => turning.rest(now), REST_MS);
      const by = turning.to(now);
      if ((!by.x && !by.y) || !matchMedia("(pointer: coarse)").matches) return;
      const b = api.current;
      const st = b?.getAppState();
      if (!b || !st) return;
      const z = st.zoom.value;
      b.updateScene({ appState: { scrollX: st.scrollX + by.x / z, scrollY: st.scrollY + by.y / z } as never });
    });
    ro.observe(c);
    return () => {
      clearTimeout(still);
      ro.disconnect();
    };
  }, [board, api]);
}
