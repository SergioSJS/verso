// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A table's secret pins (ADR 0110 item 14, R1 and R2), for a board's host:
// the game master's *Reveal…* — to the whole table, which takes the pin's
// secret mark off in the board's file (R1), or to chosen players, kept on
// the server beside the notes' access (`table_pin_reveal`) — and, to a
// player, the pins revealed to them alone (`table_pins`), which the board
// draws over what it was served.

import { listen } from "@tauri-apps/api/event";
import { commands, type TablePinsChanged } from "../bindings";
import type { BoardHost } from "../board/types";
import { campaign, tableFor } from "../campaign";
import { ui } from "../dom";
import { fail } from "../errors";
import { showMenu, type MenuItem } from "../menu";
import { lensPlayers } from "./lens";
import { ps } from "./strings";
import { nodeOfPin } from "./words";

/** The game master's menu for the secret pin `pin` of the board at `path`. */
async function revealMenu(path: string, pin: string, anchor: HTMLElement | null, whole: () => void): Promise<void> {
  const table = tableFor(path);
  if (!table) return;
  const r = await commands.tablePins(path);
  if (r.status !== "ok") return fail(r.error);
  const chosen = new Set(r.data.audiences.find((a) => a.pin === pin)?.accounts ?? []);
  const toggle = async (account: string) => {
    const next = new Set(chosen);
    if (next.has(account)) next.delete(account);
    else next.add(account);
    const done = await commands.tablePinReveal(path, pin, [...next]);
    if (done.status !== "ok") return fail(done.error);
    ui.status.textContent = next.size > 0 ? ps.revealSaved : ps.revealHidden;
  };
  const players: MenuItem[] = lensPlayers(table.root).map((p) => [p.name, () => void toggle(p.id), "user", undefined, () => chosen.has(p.id)]);
  const box = anchor?.getBoundingClientRect();
  showMenu(
    box?.left ?? 80,
    box?.bottom ?? 80,
    [
      [ps.revealWhole, whole, "users"],
      ["—", () => {}],
      ...(players.length > 0 ? players : [[ps.noPlayers, () => {}] as MenuItem]),
    ],
    ps.revealPin,
  );
}

/** What a board at `path` of a table gets: a player's revealed pins, a game
 *  master's *Reveal…*; nothing outside a table. */
export function boardPins(path: string): BoardHost["pins"] {
  if (!tableFor(path)) return undefined;
  const player = campaign().viewer === "player";
  const master = campaign().viewer === "owner";
  return {
    revealed: async () => {
      if (!player) return [];
      const r = await commands.tablePins(path);
      return r.status === "ok" ? r.data.pins.map(nodeOfPin) : [];
    },
    heard: (run) => {
      let stop: (() => void) | null = null;
      let gone = false;
      void listen<TablePinsChanged>("table-pins", (e) => {
        if (e.payload.path === path) run();
      }).then((un) => (gone ? un() : (stop = un)));
      return () => {
        gone = true;
        stop?.();
      };
    },
    reveal: master ? (id, anchor, whole) => void revealMenu(path, id, anchor, whole) : undefined,
  };
}
