// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a board's tokens need of the window (ADR 0121 step T4): whether this
// window is the game master's (the seat the server told; outside a table,
// whoever may edit the board), the picture a note's property names,
// resolved from the note, and the write of a note's tracker by a token's
// bar — an ordinary write of the note, refused without *Edits* on it (M7),
// with the concurrency check of invariant 11: the text it was planned on
// is the text it replaces, or nothing is written.

import { may, seat } from "../access";
import { commands } from "../bindings";
import { flushed, stopped } from "../changes";
import { leavesOf } from "../layout/spaces";
import { opening } from "../opening";
import { resolveFileByName } from "../resolve";
import type { BoardHost } from "../board/types";

export function boardTokens(listed: (path: string) => string, board: () => string): NonNullable<BoardHost["tokens"]> {
  return {
    master: () => {
      const s = seat();
      return s === "master" || (s === "own" && may(board(), "edit"));
    },
    resolve: (target, from) => resolveFileByName(target, listed(from)),
    write: async (path, edit) => {
      const rel = listed(path);
      if (!may(rel, "edit")) return "refused";
      const left = await flushed(leavesOf(rel));
      if (left.length > 0) {
        stopped(left);
        return "changed";
      }
      const r = await opening.readText(rel, true);
      if (r.status !== "ok") return "refused";
      const next = edit(r.data.text);
      if (next === null) return "none";
      const w = await commands.writeText(rel, next, r.data.revision);
      if (w.status === "ok") return "ok";
      return w.error.kind === "changed" ? "changed" : "refused";
    },
  };
}
