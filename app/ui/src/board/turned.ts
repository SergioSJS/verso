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

/** How far the view goes, in screen pixels, from a board of `was` to one of
 *  `now`; null when it was not turned, or is out of sight. */
export function turnedBy(was: Size, now: Size): { x: number; y: number } | null {
  if (!was.w || !was.h || !now.w || !now.h) return null;
  if (was.w > was.h === now.w > now.h) return null;
  return { x: (now.w - was.w) / 2, y: (now.h - was.h) / 2 };
}

export function useTurnedView(board: RefObject<HTMLElement | null>, api: RefObject<ExcalidrawImperativeAPI | null>): void {
  useEffect(() => {
    const c = board.current;
    if (!c) return;
    let was: Size = { w: c.clientWidth, h: c.clientHeight };
    const ro = new ResizeObserver(() => {
      const now: Size = { w: c.clientWidth, h: c.clientHeight };
      // A tab behind has no size: turned meanwhile, it is seen when it shows.
      if (!now.w || !now.h) return;
      const by = turnedBy(was, now);
      was = now;
      if (!by || !matchMedia("(pointer: coarse)").matches) return;
      const b = api.current;
      const st = b?.getAppState();
      if (!b || !st) return;
      const z = st.zoom.value;
      b.updateScene({ appState: { scrollX: st.scrollX + by.x / z, scrollY: st.scrollY + by.y / z } as never });
    });
    ro.observe(c);
    return () => ro.disconnect();
  }, [board, api]);
}
