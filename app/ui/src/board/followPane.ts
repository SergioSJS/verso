// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { type RefObject, useEffect } from "react";
import { type View } from "./cards";
import { type Watch } from "./mapsView";
import { type El } from "./model";
import { type Spot, fit, movedOff, spotOf } from "./util";
import { type Api } from "./view";

/** The one element selected, not one being written or dragged. */
function soleSelected(a: Api): El | null {
  const s = a.getAppState();
  const ids = Object.keys(s.selectedElementIds);
  if (ids.length !== 1 || s.editingTextElement || s.cursorButton === "down") return null;
  return (a.getSceneElements().find((e) => e.id === ids[0]) as El | undefined) ?? null;
}
/** Its middle inside the view, clear of the mode rail at the right. */
function holds(v: View, e: El): boolean {
  const x = (e.x + e.width / 2 + v.scrollX) * v.zoom;
  const y = (e.y + e.height / 2 + v.scrollY) * v.zoom;
  return x >= 0 && x <= v.width - RAIL && y >= 0 && y <= v.height;
}
const RAIL = 48;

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
 *  whole: its first, at mount, is the opening fit's (view.tsx).
 *
 *  A view the user moved is theirs, but for one thing: what they picked and
 *  had in sight stays in sight when the pane gets narrower. A pin clicked on
 *  the right half opened its note beside and went under it (2026-12-22). */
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
    let was: View | null = null;
    return watch((v: View) => {
      if (was && was.width === v.width && was.height === v.height) {
        was = v;
        return;
      }
      const before = was;
      was = v;
      const a = api.current;
      if (!before || !a || !viewReady.current) return;
      if (touched.current || restoredView.current) {
        const picked = v.width > 0 && v.width < before.width ? soleSelected(a) : null;
        if (picked && holds(before, picked) && !holds(v, picked)) a.setViewport({ target: picked as never, fit: "none", animation: false });
        return;
      }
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
