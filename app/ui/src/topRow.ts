// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/** The arrows of the window's top row (the maintainer, 2026-12-06): back
 *  and forward beside the file list's toggle, at the top-left, acting on
 *  the focused pane's history — the steps ⌘[ and ⌘] take (keys.ts,
 *  `nav-back`, `nav-forward`). Where there is no step to take an arrow is
 *  dimmed and says so (`aria-disabled`), and stays in the tab order, so
 *  the focus is never dropped by a step that reached the end. The groups'
 *  places and the corners they keep are css/toprow.css and frame.ts. */

import { el } from "./dom";
import { icon } from "./icons";
import { keyHint } from "./keys";
import { layout } from "./layout/spaces";
import { t } from "./strings";
import { navState } from "./topRowCore";

/** The focused pane, else the first: where the keys take their steps. */
const pane = () => layout().focused ?? layout().panes()[0] ?? null;

function paint(back: HTMLButtonElement, forward: HTMLButtonElement): void {
  const can = navState(pane());
  back.setAttribute("aria-disabled", String(!can.back));
  forward.setAttribute("aria-disabled", String(!can.forward));
}

/** Wire the arrows, once, at start. */
export function installTopRow(): void {
  const back = el<HTMLButtonElement>("nav-back");
  const forward = el<HTMLButtonElement>("nav-forward");
  back.replaceChildren(icon("chevronLeft"));
  forward.replaceChildren(icon("chevronRight"));
  // One pair for the window, not one per pane (the maintainer, 2026-12-06):
  // the tip says which pane it walks — the one clicked last, its tools shown.
  for (const [b, label, hint, keys, d] of [
    [back, t.navBack, t.navBackPane, "nav-back", -1],
    [forward, t.navForward, t.navForwardPane, "nav-forward", 1],
  ] as const) {
    b.setAttribute("aria-label", label);
    keyHint(b, hint, keys);
    b.addEventListener("click", () => {
      if (b.getAttribute("aria-disabled") === "true") return;
      pane()?.go(d);
    });
  }
  // A pane's step, a pane focused, a workspace shown (layout.ts, pane.ts).
  document.addEventListener("verso:nav", () => paint(back, forward));
  paint(back, forward);
}
