// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a drawer of a phone leaves when it closes, whoever closed it (a note
// opened from it, a tap beside it, Back). Both seen on a real phone on
// 2026-12-23, after a note was opened from the search:
// - its keyboard goes with it: the focus stayed in the search, out of sight,
//   and the keyboard covered half of the note;
// - its buttons say it is closed: Arquivos stayed marked as open.

import { drawer, narrow, paintExpanded, rightShown, sideShown, toggleRightButton, toggleSideButton } from "../chrome";
import { typesText } from "./openFocus";

/** The field typed in is inside a drawer that is not out. */
function hidden(at: Element): boolean {
  if (at.closest("aside.side")) return drawer.matches && !sideShown();
  if (at.closest("aside.right")) return narrow.matches && !rightShown();
  return false;
}

const says = (b: Element, shown: boolean): boolean => b.getAttribute("aria-expanded") === String(shown);

/** Once, at start (screen/frame.ts). */
export function installDrawerGone(): void {
  new MutationObserver(() => {
    const at = document.activeElement;
    if (at instanceof HTMLElement && typesText(at) && hidden(at)) at.blur();
    if (!says(toggleSideButton, sideShown()) || !says(toggleRightButton, rightShown())) paintExpanded();
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
}
