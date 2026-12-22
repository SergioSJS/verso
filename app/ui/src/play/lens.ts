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

import { isTauri } from "@tauri-apps/api/core";
import { commands } from "../bindings";
import { serverLink } from "../can";
import { campaign, tablePlayers } from "../campaign";
import { h, ui } from "../dom";
import { fail } from "../errors";
import { showMenu } from "../menu";
import { ps } from "./strings";
import { playWindowHash } from "./words";
import { pageOpensIn } from "../serverLink";

/** Open the page of the table at `root` as the player `account` sees it; with
 *  `follow`, the player window of ADR 0121 T7b' — that board's scene, on a
 *  screen of its own, following *Bring everyone here*. */
export async function seeAs(root: string, account: string, follow?: { board: string; scene: string | null }): Promise<void> {
  const r = await commands.tableLens(root, account);
  if (r.status !== "ok") return fail(r.error);
  const url = (await serverLink(r.data.link)) + (follow ? playWindowHash(follow.board, follow.scene) : "");
  if (pageOpensIn(isTauri()) === "tab") {
    // Not by the `noopener` feature: with it the answer is null whether the
    // window opened or not, and every one was said to be blocked (the play
    // test of 2026-12-22). The page is this server's own; it is given no way
    // back to this one all the same.
    const w = window.open(url, "_blank");
    if (w) w.opener = null;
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

/** What the board asks for the game master's *Player window* (ADR 0121 T7b'). */
export type PlayWindowAsk = { root: string; board: string; scene: string | null; at: { x: number; y: number } };

/** The board asks by an event, so the board's own code does not import this page's. */
addEventListener("verso:play-window", (e) => {
  const ask = (e as CustomEvent<PlayWindowAsk>).detail;
  playWindowMenu(ask.root, ask.board, ask.scene, ask.at);
});

/** A menu of the table's players at `at`; the one chosen gets the window of
 *  `board`'s `scene`. */
function playWindowMenu(root: string, board: string, scene: string | null, at: { x: number; y: number }): void {
  const players = lensPlayers(root);
  if (players.length === 0) {
    ui.status.textContent = ps.noPlayers;
    return;
  }
  showMenu(
    at.x,
    at.y,
    players.map((p) => [p.name, () => void seeAs(root, p.id, { board, scene }), "user"]),
  );
}
