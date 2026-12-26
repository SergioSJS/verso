// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Solo play's sight, for a board's host (ADR 0121 item 10, "solo and local
// play", decided 2026-11-18 at the maintainer's request: "Deveria
// funcionar sem servidor"). In a folder of this computer with no table, the
// app's host runs the same pure sight as a server (`verso_core::board_solo`)
// and keeps what was explored outside the folder. At a table the server is
// the judge and this is never asked (`play/sightHost.ts` is): the window on
// a server's folder, or a board inside a table's folder, has no solo.

import { type ContractError, type SightRoute, type SoloClear, type SoloSight, commands } from "../bindings";
import type { BoardHost } from "../board/types";
import { host as side } from "../can";
import { tableFor } from "../campaign";
import { fail } from "../errors";

export function boardSolo(path: () => string): NonNullable<BoardHost["solo"]> {
  const said = (r: { status: "ok" } | { status: "error"; error: ContractError }): void => {
    if (r.status === "error" && r.error.kind !== "refused") fail(r.error);
  };
  return {
    there: () => side() !== "server" && tableFor(path()) === undefined,
    sight: async (scene, elements, token, explore): Promise<SoloSight | null> => {
      const r = await commands.boardSoloSight(path(), scene, elements, token, explore);
      said(r);
      return r.status === "ok" ? r.data : null;
    },
    clear: async (scene, clear: SoloClear): Promise<number | null> => {
      const r = await commands.boardSoloClear(path(), scene, clear);
      said(r);
      return r.status === "ok" ? r.data : null;
    },
    route: async (elements, token, x, y): Promise<SightRoute | null> => {
      const r = await commands.boardSoloRoute(elements, token, x, y);
      said(r);
      return r.status === "ok" ? r.data : null;
    },
  };
}
