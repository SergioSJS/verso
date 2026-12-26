// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/** The window's top row (the maintainer, 2026-12-06): what of it is a rule,
 *  apart from the page, so a test reads it (test/topRow.test.mjs). The row
 *  itself is topRow.ts; the corners are kept clear by frame.ts. */

/** A pane as the arrows read it: whether it has a step back or forward. */
export type Trail = { canGo(d: -1 | 1): boolean };

/** What the arrows can do now: the focused pane's steps, none without a
 *  pane (a window with no pane yet, or a folder closed). */
export function navState(pane: Trail | null | undefined): { back: boolean; forward: boolean } {
  return { back: Boolean(pane?.canGo(-1)), forward: Boolean(pane?.canGo(1)) };
}

/** A box on the screen, in the page's pixels. */
export type Box = { left: number; right: number };

/** What the corners of the top row keep, in pixels from each edge: the
 *  system's buttons (macOS's at the left, out of full screen; Windows' and
 *  Linux's three at the right and the menu button at the left), and the
 *  row's own groups — the file list's toggle with the arrows at the left,
 *  the right panel's toggle at the right — wherever they are shown. A bar
 *  of the top row that reaches into a corner is pushed clear of it, so
 *  nothing sits under a group, whatever the layout. */
export function corners(o: {
  frame: "mac" | "windows" | null;
  fullscreen: boolean;
  width: number;
  /** The right edge of Windows' and Linux's menu button. */
  menuRight: number;
  leftGroup: Box | null;
  rightGroup: Box | null;
}): { left: number; right: number } {
  const MAC = 78;
  const WINDOWS = 138;
  let left = o.frame === "mac" && !o.fullscreen ? MAC : o.frame === "windows" ? o.menuRight : 0;
  let right = o.frame === "windows" ? WINDOWS : 0;
  if (o.leftGroup && o.leftGroup.right > o.leftGroup.left) left = Math.max(left, Math.ceil(o.leftGroup.right));
  if (o.rightGroup && o.rightGroup.right > o.rightGroup.left) right = Math.max(right, Math.ceil(o.width - o.rightGroup.left));
  return { left, right };
}
