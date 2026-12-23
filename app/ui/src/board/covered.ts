// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/** Whether something of the window lies over the middle of `el` —
 *  a phone's drawer or the table's sheet over the board, a dialog — so that a
 *  question drawn in the board would not be seen. An element with no size (a
 *  board in a tab behind) is not covered: it is not shown at all. */
export function covered(el: HTMLElement | null | undefined): boolean {
  const r = el?.getBoundingClientRect();
  if (!el || !r || r.width <= 0 || r.height <= 0) return false;
  const at = el.ownerDocument.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return at !== null && !el.contains(at);
}
