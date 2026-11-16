// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// *See as player* (ADR 0110 item 13, V1 = a). The game master picks a
// player and the server makes a page of the table as that player sees it,
// view-only (`table_lens`, `crates/verso-server/src/lens.rs`): every answer
// is the server's for that player, none is worked out here. The page opens
// in another window — a browser tab beside the game master's, or the
// system's browser from the desktop — so it is a window of its own, which
// is what the player window of ADR 0121 (T7b') builds on.

import { commands } from "../bindings";
import { host, serverLink } from "../can";
import { campaign, tablePlayers } from "../campaign";
import { h, ui } from "../dom";
import { fail } from "../errors";
import { showMenu } from "../menu";
import { ps } from "./strings";

/** Open the page of the table at `root` as the player `account` sees it. */
export async function seeAs(root: string, account: string): Promise<void> {
  const r = await commands.tableLens(root, account);
  if (r.status !== "ok") return fail(r.error);
  const url = await serverLink(r.data.link);
  if (host() === "server") {
    const w = window.open(url, "_blank", "noopener");
    ui.status.textContent = w === null ? ps.lensBlocked : ps.lensOpened(r.data.name);
    return;
  }
  const o = await commands.openUrl(url);
  if (o.status !== "ok") return fail(o.error);
  ui.status.textContent = ps.lensOpened(r.data.name);
}

/** The players a game master may see the table at `root` as. */
export function lensPlayers(root: string): { id: string; name: string }[] {
  const all = tablePlayers();
  const players = campaign().players;
  return all.filter((p) => {
    const roots = players.find((x) => x.id === p.id)?.roots ?? [];
    return roots.length === 0 || roots.includes(root);
  });
}

/** The *See as player* button: a menu of the table's players. */
export function seeAsButton(root: string): HTMLButtonElement {
  const b = h("button", "btn", ps.seeAs);
  b.type = "button";
  b.setAttribute("aria-haspopup", "menu");
  b.addEventListener("click", () => {
    const players = lensPlayers(root);
    const r = b.getBoundingClientRect();
    if (players.length === 0) {
      ui.status.textContent = ps.noPlayers;
      return;
    }
    showMenu(
      r.left,
      r.bottom,
      players.map((p) => [p.name, () => void seeAs(root, p.id), "user"]),
    );
  });
  return b;
}
