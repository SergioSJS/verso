// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Whose the tokens are in *See as player* (ADR 0110 item 13). The page only
// looks, so the server tells it that it edits no note — and a player's token
// is known by its note, one she edits. Asked by that alone the page said
// "Você não tem token nesta cena" over her own token and did not land on it
// (the play test of 2026-12-22). The table's dashboard, as she is served it,
// names her sheets and the group's notes: those are hers.

import type { BoardHost } from "../board/types";
import { campaign } from "../campaign";
import { commands } from "../bindings";
import { lensAccount, lensOn } from "../lensOn";
import { ps } from "./strings";
import { sheetsOf } from "./words";

let hers: ReadonlySet<string> | null = null;
const listeners = new Set<() => void>();
let asked = 0;

/** Her sheets asked for, of every table the folder has. */
function ask(): void {
  const n = ++asked;
  void Promise.all(campaign().tables.map((t) => commands.tableDashboard(t.root).catch(() => null))).then((all) => {
    const told = all.flatMap((r) => (r?.status === "ok" ? [r.data] : []));
    // Of a table that did not answer nothing is known: what was, stays.
    if (n !== asked || told.length === 0) return;
    hers = new Set(told.flatMap((d) => sheetsOf(d, lensAccount())));
    for (const run of listeners) run();
  });
}

let asks = false;

/** What the board is told of this page, when it is only for looking. */
export function boardLooks(listed: (path: string) => string): BoardHost["looks"] {
  if (!lensOn()) return undefined;
  // Asked from the first board on, and again when the table changes.
  if (!asks) {
    asks = true;
    addEventListener("verso:campaign-status", ask);
    ask();
  }
  return {
    said: ps.lensLooks,
    hers: (note) => hers?.has(listed(note)) === true,
    known: () => hers !== null,
    changed: (run) => {
      listeners.add(run);
      return () => listeners.delete(run);
    },
  };
}
