// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's words over its corner (a player's "O mestre precisa abrir esta
// cena…", sceneLayer.tsx) kept inside the view (the real-server round of
// 2026-11-20, F12: on a pasted copy near the view's right edge they ran off
// it). Pure.

/** Where a scene's waiting words lie in its badge (`x`, from the scene's
 *  corner `bx` on the screen) and how wide they may be (`w`), so that they
 *  stay inside a view `vw` wide (less `right`, the rail's room) while any
 *  of the scene (`sw` wide) is in it: from the scene's left edge or the
 *  view's, never past its right edge, moved left when less than `least`
 *  pixels are left there. */
export function waitFit(bx: number, sw: number, vw: number, right = 8, least = 240, most = 384, pad = 8): { x: number; w: number } {
  const end = vw - right;
  if (bx >= vw || bx + sw <= 0 || end <= pad) return { x: pad, w: most };
  const room = Math.min(most, end - pad);
  let x = Math.max(pad, pad - bx);
  if (end - (bx + x) < Math.min(least, room)) x = Math.max(pad - bx, end - Math.min(least, room) - bx);
  return { x, w: Math.max(0, Math.min(room, end - (bx + x))) };
}

/** How far under the scene's top edge (`by` on the screen) its words begin:
 *  in the view while the edge is above it, and under the board's ☰, in the
 *  view's corner, when they start (`x`) where it stands: a letter in from
 *  the corner and a finger's target or more, so it grows with the letters
 *  (`rem`, screen/size.ts). A phone has no ☰ on its canvas. */
export function waitDown(by: number, x: number, phone: boolean, rem = 15, pad = 8): number {
  const menu = Math.max(60, Math.ceil(rem + Math.max(44, 2.25 * rem)) + 4);
  const top = !phone && x < menu ? menu : pad;
  return Math.max(pad, top - by);
}
