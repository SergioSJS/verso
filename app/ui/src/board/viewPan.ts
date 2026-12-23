// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The least the view moves so that a box stays on screen with room round
// it: the fog's cell by the arrows, a token stepped or walked (ADR 0121 item
// 5a). What already is in view moves nothing, so a view the person set is
// theirs until the box would leave it.

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

export type PanBox = { x: number; y: number; width: number; height: number };
export type PanView = { scrollX: number; scrollY: number; width: number; height: number; zoom: number };
/** What lies over the view at its edges, in px (the mode rail, its tools). */
export type Covered = { right: number; bottom: number };

/** The scroll that has `box` in `view` with `room` px round it, clear of
 *  what covers its edges; null when it is there already. A box with its
 *  room larger than what is seen stands in the middle. */
export function panFor(view: PanView, box: PanBox, room: number, covered: Covered = { right: 0, bottom: 0 }): { scrollX: number; scrollY: number } | null {
  const fit = (scroll: number, lo: number, size: number, seen: number): number => {
    const around = Math.min(room / view.zoom, Math.max(0, (seen - size) / 2));
    const [a, b] = [lo - around, lo + size + around];
    if (size >= seen) return seen / 2 - (lo + size / 2);
    return a + scroll < 0 ? -a : b + scroll > seen ? seen - b : scroll;
  };
  const scrollX = fit(view.scrollX, box.x, box.width, Math.max(1, view.width - covered.right) / view.zoom);
  const scrollY = fit(view.scrollY, box.y, box.height, Math.max(1, view.height - covered.bottom) / view.zoom);
  return Math.abs(scrollX - view.scrollX) < 0.01 && Math.abs(scrollY - view.scrollY) < 0.01 ? null : { scrollX, scrollY };
}

/** What the rail and its tools cover of the board `at`: a bar at its foot
 *  (a phone), a column at its right. */
export function coveredBy(at: HTMLElement | null | undefined): Covered {
  const out: Covered = { right: 0, bottom: 0 };
  if (!at) return out;
  const b = at.getBoundingClientRect();
  for (const e of at.querySelectorAll(".board-rail, .board-sub")) {
    const r = e.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.width > r.height) out.bottom = Math.max(out.bottom, b.bottom - r.top);
    else out.right = Math.max(out.right, b.right - r.left);
  }
  return out;
}

/** The board's view moved the least that keeps `box` in it. */
export function keepInView(a: ExcalidrawImperativeAPI | null, box: PanBox, room: number, covered?: Covered): void {
  if (!a) return;
  const st = a.getAppState();
  const to = panFor({ scrollX: st.scrollX, scrollY: st.scrollY, width: st.width, height: st.height, zoom: st.zoom.value }, box, room, covered);
  if (to) a.updateScene({ appState: to as never });
}
