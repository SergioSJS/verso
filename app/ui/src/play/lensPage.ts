// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The page of *See as player* (ADR 0110 item 13), at `/v/<token>`: the
// window of a read link (ADR 0105) whose every answer is the server's for
// the chosen player (`crates/verso-server/src/lens.rs`). A banner that stays
// says whose eyes these are and that nothing here acts; when the view ends
// (an hour, or the player left the table) the window is replaced by a page
// that says so, and nothing read is left on it.

import { looksAs } from "../lensOn";
import { startVisitorBridge } from "../web/bridge";
import { lead, page } from "../web/form";
import { notice } from "../web/notice";
import { ps } from "./strings";
import { lensVerdict, playWindowOf } from "./words";

function ended(): void {
  document.body.replaceChildren();
  delete document.documentElement.dataset["visitor"];
  page(ps.seeAs, lead(ps.lensEnded));
}

/** Open the view of `token`, then the window (`start`). */
export async function lensPage(token: string, start: (board: string | null) => Promise<void>): Promise<void> {
  let status = 0;
  let body: { name?: unknown; account?: unknown } | null = null;
  try {
    const res = await fetch(`/v/${encodeURIComponent(token)}/state`, { credentials: "same-origin" });
    status = res.status;
    body = (await res.json().catch(() => null)) as { name?: unknown; account?: unknown } | null;
  } catch {
    status = 0;
  }
  const v = lensVerdict(status, body);
  if (!v) return ended();
  document.documentElement.dataset.host = "server";
  document.documentElement.dataset.visitor = "lens";
  // The player window (ADR 0121 T7b'; ADR 0124 R6): the address names a
  // board; the page shows that board as she is served it, on a screen of its
  // own, and follows the room (board/tvLayer.tsx).
  const windowed = playWindowOf(location.hash);
  if (windowed) {
    document.documentElement.dataset.playWindow = "1";
    document.documentElement.dataset.playAs = v.name;
    if (windowed.scene) document.documentElement.dataset.playScene = windowed.scene;
  }
  if (typeof body?.account === "string") looksAs(body.account);
  startVisitorBridge(token, ended, "/v");
  addEventListener("verso:role", (e) => (document.documentElement.dataset.role = (e as CustomEvent<string | null>).detail ?? ""));
  // On a TV the banner would stay over the board: the window says whose eyes
  // these are in its own corner.
  if (!windowed) addEventListener("verso:folder-shown", () => notice(ps.lensBanner(v.name), "info", true), { once: true });
  await start(windowed?.board ?? null);
}
