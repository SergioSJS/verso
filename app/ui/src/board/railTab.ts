// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The mode rail's chosen button and its tools' column drawn as one tab (the
// maintainer, 2026-11-22: "devem parecer uma aba só"): the column stands so
// that it reaches past the chosen button on both sides, by the joins' curve
// (css/rail.css draws the tab), whichever of the modes is chosen. On a
// computer the column stays level with the rail's top unless the button lies
// lower than the column reaches, and stands level with the rail's foot when
// the button is the last (the maintainer, 2026-11-22: Som's tab ended in a
// step below the rail); on a phone the row of tools stands on the bar of
// modes, centred unless the chosen button lies beyond it. Pure: the boxes
// are measured by `subRail.tsx`.

/** A box in the window's pixels. */
export type Box = { left: number; top: number; right: number; bottom: number };

/** The joins' curve: the column reaches this far past the button (the
 *  rail's 4 px padding and its 1 px border: a first or last button's tab
 *  meets the rail's edge). */
export const JOIN = 5;
/** And a little more, so a curve never meets the column's own corner. */
const SPARE = 4;

export type TabPlace =
  /** A computer: the column level with the rail's top (`top`) or moved
   *  down by `shift` px (`mid`); `foot` when its bottom is level with the
   *  rail's; `end` when the chosen button is the rail's first (`head`) or
   *  last (`foot`), its tab then reaching the rail's own edge. */
  | { tab: "top" | "mid"; shift: number; foot: boolean; end: "head" | "foot" | null }
  /** A phone: the row's left edge and its bottom, from the containing box's left and bottom. */
  | { tab: "flat"; left: number; bottom: number };

/** Where the tools' column stands to make one tab with the chosen button
 *  `on` of the `rail`; `sub` is the column as laid out now, `inBox` the box
 *  its position is measured from. */
export function tabPlace(flat: boolean, rail: Box, on: Box, sub: Box, inBox: Box): TabPlace {
  if (!flat) {
    const height = sub.bottom - sub.top;
    const tall = rail.bottom - rail.top;
    const first = on.top - JOIN <= rail.top + 1;
    const last = on.bottom + JOIN >= rail.bottom - 1;
    // The last button: the column's bottom level with the rail's, where it
    // is not taller than the rail.
    const shift = last && height <= tall ? Math.max(0, tall - height) : Math.max(0, Math.ceil(on.bottom + JOIN + SPARE - (rail.top + height)));
    const foot = Math.abs(rail.top + shift + height - rail.bottom) <= 1;
    const end = first && shift === 0 ? "head" : last && foot ? "foot" : null;
    return { tab: shift === 0 ? "top" : "mid", shift, foot, end };
  }
  const width = sub.right - sub.left;
  const room = inBox.right - inBox.left;
  const centred = (room - width) / 2;
  // Past the button on both sides, then inside the board where it can be.
  const most = on.left - inBox.left - JOIN - SPARE;
  const least = on.right - inBox.left + JOIN + SPARE - width;
  let left = Math.min(most, Math.max(least, centred));
  left = Math.max(Math.min(left, room - width), 0);
  return { tab: "flat", left: Math.round(left), bottom: Math.round(inBox.bottom - rail.top) };
}
