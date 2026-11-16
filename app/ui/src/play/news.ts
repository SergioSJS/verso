// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The *new* notices (ADR 0110 item 11, A1 = b). The server tells a
// player's window, once per release, the notes it gained (`table-news`):
// one note is "Novo: … foi revelado" with *Open*; several are one notice,
// "N notas reveladas", whose action opens the table's dashboard, where
// *Novidades* lists each. A notification of the kind *Reveals* (ADR 0084),
// a toast and a line of the list unless the person chose otherwise.

import { listen } from "@tauri-apps/api/event";
import type { TableNewsTold } from "../bindings";
import { campaign } from "../campaign";
import { notify } from "../notify";
import { ps } from "./strings";
import { newsNotice } from "./words";

let count = 0;

/** A player's window hears what was revealed to it. */
export function hearNews(): void {
  void listen<TableNewsTold>("table-news", (e) => {
    if (campaign().viewer !== "player") return;
    const n = newsNotice(e.payload.paths, e.payload.table);
    if (!n) return;
    // Each release is its own notice: a key of its own, never folded into
    // the one before.
    count += 1;
    notify({
      kind: "reveals",
      key: `reveals:${e.payload.table}:${Date.now()}:${count}`,
      state: "new",
      level: "info",
      title: ps.newTitle,
      sentence: n.sentence,
      actions: [{ label: n.act === "note" ? ps.newOpen : ps.newList, act: n.act, arg: n.arg }],
    });
    dispatchEvent(new CustomEvent("verso:table-news", { detail: e.payload }));
  });
}
