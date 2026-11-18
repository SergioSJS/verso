// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where a token's panel goes (ADR 0121, the gate's D3): beside the token,
// on the board as in Play, with no DOM. To the right of the token, clear
// of its name plate (up to 9rem wide, centred under it); to its left when
// the right would leave the pane; held 8 px inside the pane. A phone keeps
// the sheet at its foot and never asks this.

/** The panel's width (16.5rem) and the height kept free under its top. */
export const PANEL = { width: 264, height: 380, inset: 8 } as const;

/** The panel's place in the pane's pixels for a token whose box on screen
 *  is `tok`, in a pane `w` × `h`. */
export function placePanel(tok: { left: number; top: number; width: number; height: number }, w: number, h: number, width: number = PANEL.width): { left: number; top: number } {
  const side = Math.min(tok.width, tok.height);
  const gap = Math.max(14, 76 - side / 2);
  const right = tok.left + tok.width + gap;
  const leftOf = tok.left - gap - width;
  let left = right + width <= w - PANEL.inset ? right : leftOf >= PANEL.inset ? leftOf : right;
  left = Math.max(PANEL.inset, Math.min(left, w - PANEL.inset - width));
  const top = Math.max(PANEL.inset, Math.min(tok.top, h - PANEL.height));
  return { left, top };
}
