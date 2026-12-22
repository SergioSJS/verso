// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A board of a server's folder that is no table, for a board's host. Token
// vision, the fog mode and the pause are a table's there: its server is the
// judge of who sees what (`play/sightHost.ts`, `play/scenePause.ts`), and
// solo play is a folder of this computer's (ADR 0121 item 10,
// `play/soloHost.ts`: no server answers it). The scene's settings said
// "Cena atualizada." all the same and nothing changed (the review of
// 2026-12-22): they say so now, and offer the table to who may make one.

import type { BoardHost } from "../board/types";
import { canAnswered, host as side } from "../can";
import { campaign, makeTable, tableFor } from "../campaign";
import { mayShare } from "../shares";

export function boardNoTable(path: () => string): NonNullable<BoardHost["noTable"]> {
  return {
    there: () => canAnswered() && side() === "server" && tableFor(path()) === undefined,
    // The whole folder, as the tree's root offers it; with a table in
    // another part of it, the board's own folder.
    make: () => (mayShare() ? () => void makeTable(campaign().tables.length === 0 ? "" : path().split("/").slice(0, -1).join("/")) : null),
  };
}
