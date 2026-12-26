// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Pausing a scene (ADR 0121 item 20, T10), for a board's host: the game
// master's switch, kept on the server per table beside the doors; every
// viewer of the board reads it and hears it change. While a scene is paused
// the server refuses every player's move and edit inside it; this only says
// so, and offers the switch to the game master (a co-game-master does not
// pause, item 22).
//
// Solo play (the maintainer's answer B2 of 2026-11-19, "pause also in
// solo"): in a folder of this computer with no table (the rule of
// `soloHost.ts`) the one who plays pauses too. Nobody's move is judged by
// it there but a teleport's (a shown point whose far end is paused does not
// carry the token, as at a table), and every window of this app on the
// folder shows it: kept in this app's storage, told to its other windows
// (a second window on a TV hears it), never in the board's file (0012).
// On a server's folder with no table there is still no pause.

import { listen } from "@tauri-apps/api/event";
import { type TablePauses, commands } from "../bindings";
import { seat } from "../access";
import type { BoardHost } from "../board/types";
import { host as side } from "../can";
import { tableFor } from "../campaign";
import { fail } from "../errors";
import { currentFolder } from "../folder";
import { soloPausedOf, soloPauseKey, soloPauseNext } from "./soloPause";

export function boardPause(path: string): NonNullable<BoardHost["pause"]> {
  const root = (): string | null => tableFor(path)?.root ?? null;
  const solo = (): boolean => side() !== "server" && root() === null;
  const key = (): string => soloPauseKey(currentFolder, path);
  return {
    there: () => root() !== null || solo(),
    can: () => (root() !== null && seat() === "master") || solo(),
    solo,
    list: async () => {
      const table = root();
      if (table === null) return solo() ? soloRead(key()) : [];
      const r = await commands.tablePauses(table, path);
      if (r.status === "ok") return r.data.scenes;
      if (r.error.kind !== "refused") fail(r.error);
      return [];
    },
    set: async (scene, paused) => {
      const table = root();
      if (table === null) return solo() ? soloWrite(key(), soloPauseNext(soloRead(key()), scene, paused)) : null;
      const r = await commands.tablePauseSet(table, path, scene, paused);
      if (r.status === "ok") return r.data.scenes;
      fail(r.error);
      return null;
    },
    heard: (run) => {
      // Solo: this window's other boards and this app's other windows.
      const k = key();
      const mine = (scenes: string[]): void => run(scenes);
      let set = here.get(k);
      if (!set) here.set(k, (set = new Set()));
      set.add(mine);
      const other = (e: StorageEvent): void => {
        if (e.key === k) run(soloPausedOf(e.newValue));
      };
      addEventListener("storage", other);
      let stop: (() => void) | null = null;
      let gone = false;
      void listen<TablePauses>("table-pause", (e) => {
        if (e.payload.board === path) run(e.payload.scenes);
      }).then((un) => (gone ? un() : (stop = un)));
      return () => {
        gone = true;
        stop?.();
        here.get(k)?.delete(mine);
        removeEventListener("storage", other);
      };
    },
  };
}

/** This window's listeners of a solo board's pause, by key (a storage
 *  event reaches only the other windows). */
const here = new Map<string, Set<(scenes: string[]) => void>>();

function soloRead(k: string): string[] {
  try {
    return soloPausedOf(localStorage.getItem(k));
  } catch {
    return [];
  }
}

function soloWrite(k: string, scenes: string[]): string[] {
  try {
    if (scenes.length === 0) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(scenes));
  } catch {
    // A storage that keeps nothing: the pause lasts this window's boards.
  }
  for (const run of here.get(k) ?? []) run(scenes);
  return scenes;
}
