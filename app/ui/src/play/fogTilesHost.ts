// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A fogged map's tiles (ADR 0121 item 9, T11b), for a board's host: a
// player asks how a scene's map stands and its tiles (masked by the fog on
// the server); the game master asks which picture to cut and uploads the
// tiles his device cut. A table's on a server; outside one there is none.

import { listen } from "@tauri-apps/api/event";
import { type FogTile, type FogTileAt, type FogTilesState, type FogUpload, commands } from "../bindings";
import type { BoardHost } from "../board/types";
import { tableFor } from "../campaign";
import { movingNow } from "../files";
import { type FogMap, fogMapOf } from "../board/fogTiles";

export function boardFogTiles(path: string): NonNullable<BoardHost["fogTiles"]> {
  const root = (): string | null => tableFor(path)?.root ?? null;
  const ok = <T>(r: { status: "ok"; data: T } | { status: "error"; error: { kind: string; message: string } }): T => {
    if (r.status === "ok") return r.data;
    throw Object.assign(new Error(r.error.message), { kind: r.error.kind });
  };
  const table = (): string => {
    const t = root();
    if (t === null) throw new Error("no table");
    return t;
  };
  return {
    board: path,
    // Not while this window renames, moves or deletes the board: there is
    // nothing at its name to ask for.
    there: () => root() !== null && !movingNow(path),
    map: async (scene): Promise<FogMap> => fogMapOf(ok(await commands.tableFogMap(table(), path, scene))),
    tiles: async (scene, at: FogTileAt[]): Promise<FogTile[]> => ok(await commands.tableFogTilesGet(table(), path, scene, at)),
    state: async (scene): Promise<FogTilesState> => ok(await commands.tableFogTiles(table(), path, scene)),
    put: async (scene, upload: FogUpload): Promise<FogTilesState> => ok(await commands.tableFogTilesPut(table(), path, scene, upload)),
    heard: (run) => {
      let stop: (() => void) | null = null;
      let gone = false;
      void listen<{ table: string; board: string }>("table-fog-map", (e) => {
        if (e.payload.board === path) run();
      }).then((un) => (gone ? un() : (stop = un)));
      // A picture hidden or shown: a map comes as tiles, or as its card.
      addEventListener("verso:campaign-status", run);
      return () => {
        gone = true;
        stop?.();
        removeEventListener("verso:campaign-status", run);
      };
    },
  };
}
