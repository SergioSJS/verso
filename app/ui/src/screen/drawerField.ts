// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A drawer of a phone that closes takes its keyboard with it. The focus
// stayed in the search, out of sight, after a note was opened from it, and
// the keyboard covered half of that note (on a real phone, 2026-12-23).

import { drawer, narrow } from "../chrome";
import { typesText } from "./openFocus";

/** The field typed in is inside a drawer that is not out. */
function hidden(at: Element): boolean {
  const out = document.body.classList;
  if (at.closest("aside.side")) return drawer.matches && !out.contains("side-open");
  if (at.closest("aside.right")) return narrow.matches && !out.contains("right-open");
  return false;
}

/** Once, at start (screen/frame.ts). */
export function installDrawerField(): void {
  new MutationObserver(() => {
    const at = document.activeElement;
    if (at instanceof HTMLElement && typesText(at) && hidden(at)) at.blur();
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
}
