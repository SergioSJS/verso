// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Token vision (ADR 0121 item 10, T12), for a board's host: sight is the
// server's, worked out per viewer; the window asks only for the game
// master's acts (reset, forget, the scope, a ghost removed — his alone),
// his views (a token's sight, the players' sight: his and a
// co-game-master's) and tells a player's live drag. A table's on a server;
// a folder of this computer alone has none.

import { type ContractError, type SightRoute, type TableSight, commands } from "../bindings";
import { seat } from "../access";
import type { BoardHost } from "../board/types";
import { tableFor } from "../campaign";
import { fail } from "../errors";
import { runsAt } from "./runs";

export function boardSight(path: string): NonNullable<BoardHost["sight"]> {
  const root = (): string | null => tableFor(path)?.root ?? null;
  const said = (r: { status: "ok" } | { status: "error"; error: ContractError }): void => {
    if (r.status === "error" && r.error.kind !== "refused") fail(r.error);
  };
  return {
    there: () => root() !== null,
    master: () => root() !== null && seat() === "master",
    runs: () => root() !== null && runsAt(path),
    reset: async (scene) => {
      const t = root();
      if (t === null) return null;
      const r = await commands.tableFogReset(t, path, scene);
      said(r);
      return r.status === "ok" ? r.data.cleared : null;
    },
    forget: async (scene) => {
      const t = root();
      if (t === null) return null;
      const r = await commands.tableFogForget(t, path, scene);
      said(r);
      return r.status === "ok" ? r.data.cleared : null;
    },
    scope: async (scene, to) => {
      const t = root();
      if (t === null) return false;
      const r = await commands.tableSightScope(t, path, scene, to);
      said(r);
      return r.status === "ok";
    },
    ghostRemove: async (scene, token) => {
      const t = root();
      if (t === null) return false;
      const r = await commands.tableGhostRemove(t, path, scene, token);
      said(r);
      return r.status === "ok";
    },
    view: async (scene, token): Promise<TableSight | null> => {
      const t = root();
      if (t === null) return null;
      const r = await commands.tableSightView(t, path, scene, token);
      said(r);
      return r.status === "ok" ? r.data : null;
    },
    // The answer says only whether the place fed sight; nothing to do with it.
    drag: (token, x, y, end) => {
      const t = root();
      if (t !== null) void commands.tableSightDrag(t, path, token, x, y, end).catch(() => undefined);
    },
    route: async (token, x, y): Promise<SightRoute | null> => {
      const t = root();
      if (t === null) return null;
      const r = await commands.tableSightRoute(t, path, token, x, y);
      said(r);
      return r.status === "ok" ? r.data : null;
    },
  };
}
