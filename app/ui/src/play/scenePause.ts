// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Pausing a scene (ADR 0121 item 20, T10), for a board's host: the game
// master's switch, kept on the server per table beside the doors; every
// viewer of the board reads it and hears it change. While a scene is paused
// the server refuses every player's move and edit inside it; this only says
// so, and offers the switch to the game master (a co-game-master does not
// pause, item 22). Outside a server's table there is no pause.

import { listen } from "@tauri-apps/api/event";
import { type TablePauses, commands } from "../bindings";
import { seat } from "../access";
import type { BoardHost } from "../board/types";
import { tableFor } from "../campaign";
import { fail } from "../errors";

export function boardPause(path: string): NonNullable<BoardHost["pause"]> {
  const root = (): string | null => tableFor(path)?.root ?? null;
  return {
    there: () => root() !== null,
    can: () => root() !== null && seat() === "master",
    list: async () => {
      const table = root();
      if (table === null) return [];
      const r = await commands.tablePauses(table, path);
      if (r.status === "ok") return r.data.scenes;
      if (r.error.kind !== "refused") fail(r.error);
      return [];
    },
    set: async (scene, paused) => {
      const table = root();
      if (table === null) return null;
      const r = await commands.tablePauseSet(table, path, scene, paused);
      if (r.status === "ok") return r.data.scenes;
      fail(r.error);
      return null;
    },
    heard: (run) => {
      let stop: (() => void) | null = null;
      let gone = false;
      void listen<TablePauses>("table-pause", (e) => {
        if (e.payload.board === path) run(e.payload.scenes);
      }).then((un) => (gone ? un() : (stop = un)));
      return () => {
        gone = true;
        stop?.();
      };
    },
  };
}
