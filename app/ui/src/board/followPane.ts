// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { type RefObject, useEffect } from "react";
import { type View } from "./cards";
import { type Watch } from "./mapsView";
import { type Spot, fit, movedOff, spotOf } from "./util";
import { type Api } from "./view";

/** Until the user touches the board, it follows the size of its pane — a
 *  tab shown after being hidden, a window resized or maximized, the bars
 *  around it settling — with its whole content in view; not once its view
 *  was moved off the fit (a wheel, Play's camera handed back, a bring, a
 *  call).
 *
 *  Heard on the board's own view signal (`watch`), in the change Excalidraw
 *  draws with its new size, not on a timer of the pane's: Excalidraw takes a
 *  view set from outside a React event (a wheel's, a test's) only when React
 *  next draws, and a timer that ran in between read the view before it — not
 *  moved off — and fitted over it (2026-11-24, a phone's board under load:
 *  the scene's tokens drawn at 59 % instead of the 100 % just asked). In the
 *  change itself every view asked before is drawn, and one asked after comes
 *  after the fit. Only a size that really changed brings the board back
 *  whole: its first, at mount, is the opening fit's (view.tsx). */
export function useFollowPane(o: {
  api: RefObject<Api | null>;
  watch: Watch;
  /** The user acted on the board (view.tsx). */
  touched: RefObject<boolean>;
  /** The board opened where it was left: its view is kept. */
  restoredView: RefObject<boolean>;
  /** The view the board last fitted itself to. */
  fitted: RefObject<Spot | null>;
  /** The opening fit is done (view.tsx): until then the size is only noted. */
  viewReady: RefObject<boolean>;
}): void {
  const { api, watch, touched, restoredView, fitted, viewReady } = o;
  useEffect(() => {
    let was: { w: number; h: number } | null = null;
    return watch((v: View) => {
      const size = { w: v.width, h: v.height };
      if (was && was.w === size.w && was.h === size.h) return;
      const first = was === null;
      was = size;
      const a = api.current;
      if (first || !a || !viewReady.current || touched.current || restoredView.current) return;
      if (v.width === 0 || v.height === 0 || movedOff(v, fitted.current) || a.getSceneElements().length === 0) return;
      // Inside Excalidraw's own change: the fit is drawn at once after it
      // (a state set while React commits), and read once drawn.
      fit(a);
      queueMicrotask(() => {
        if (api.current === a) fitted.current = spotOf(a);
      });
    });
  }, [watch]);
}
