// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A fogged map's tiles (ADR 0121 item 9, T11b), for a board's host: a
// player asks how a scene's map stands and its tiles (masked by the fog on
// the server); the game master asks which picture to cut and uploads the
// tiles his device cut. A table's on a server; outside one there is none.

import { type FogTile, type FogTileAt, type FogTilesState, type FogUpload, commands } from "../bindings";
import type { BoardHost } from "../board/types";
import { tableFor } from "../campaign";
import { type FogMap, fogMapOf } from "../board/fogTiles";

export function boardFogTiles(path: string): NonNullable<BoardHost["fogTiles"]> {
  const root = (): string | null => tableFor(path)?.root ?? null;
  const ok = <T>(r: { status: "ok"; data: T } | { status: "error"; error: { message: string } }): T => {
    if (r.status === "ok") return r.data;
    throw new Error(r.error.message);
  };
  const table = (): string => {
    const t = root();
    if (t === null) throw new Error("no table");
    return t;
  };
  return {
    board: path,
    there: () => root() !== null,
    map: async (scene): Promise<FogMap> => fogMapOf(ok(await commands.tableFogMap(table(), path, scene))),
    tiles: async (scene, at: FogTileAt[]): Promise<FogTile[]> => ok(await commands.tableFogTilesGet(table(), path, scene, at)),
    state: async (scene): Promise<FogTilesState> => ok(await commands.tableFogTiles(table(), path, scene)),
    put: async (scene, upload: FogUpload): Promise<FogTilesState> => ok(await commands.tableFogTilesPut(table(), path, scene, upload)),
  };
}
