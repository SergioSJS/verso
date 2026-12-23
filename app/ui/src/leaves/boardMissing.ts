// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The board's own code did not come: the network failed, or the server was
// updated under the page, which then reloads by itself (web/staleBuild.ts).
// Said in the pane, with a way to try again, never "Opening the board…" for
// good (the play test of 2026-12-22).

import { button, h } from "../dom";
import { reloadWindow } from "../keys";
import { boardText, t } from "../strings";

/** The pane's words and the way to try again. From the second failure on,
 *  a server that answers means the piece itself is what is missing (or its
 *  failure is kept by the engine for as long as the page lives): the window
 *  is reloaded, once what is open is saved. */
export function boardMissing(tries: number, retry: () => void): HTMLElement {
  const again = button("ghost", t.tryAgain);
  const said = h("p", "", boardText.notLoaded);
  again.addEventListener("click", async () => {
    again.disabled = true;
    const answers = tries > 1 && (await fetch(location.href, { cache: "no-store" }).then((r) => r.ok, () => false));
    if (!answers) return retry();
    if (await reloadWindow()) return;
    said.textContent = t.reloadNotDone;
    again.disabled = false;
  });
  const box = h("div", "board-loading");
  box.setAttribute("role", "alert");
  box.append(said, again);
  dispatchEvent(new Event("verso:piece-missing"));
  return box;
}
