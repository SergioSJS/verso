// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The *new* notices (ADR 0110 item 11, A1 = b). The server tells a
// player's window, once per release, the notes it gained (`table-news`):
// one note is "Novo: … foi revelado" with *Open*; several are one notice,
// "N notas reveladas", whose action opens the table's dashboard, where
// *Novidades* lists each; one after another within a moment are one too,
// the notice before taken back. A notification of the kind *Reveals* (ADR 0084),
// a toast and a line of the list unless the person chose otherwise. A
// notice that names a note goes, toast and line, once the window's list no
// longer has that note (hidden again: its name is no trace left). A note
// shown to the table (*Mostrar à mesa* releases a hidden one first) has its
// card, which says more: the notice of that same note is not said over it —
// on a phone it covered the card's text (the review of 2026-12-22). The
// table's *Novidades* lists it all the same.

import { listen } from "@tauri-apps/api/event";
import type { TableNewsTold } from "../bindings";
import { campaign } from "../campaign";
import { allFiles, allNotes } from "../folder";
import { notify, withdraw } from "../notify";
import { isShown } from "./show";
import { ps } from "./strings";
import { type RecentNews, newsJoined, newsNotice } from "./words";

let count = 0;
/** The last notice said, which a release a moment later joins. */
let recent: RecentNews | null = null;
/** `path` is no news any more (shown on a card, hidden again). */
const forgetRecent = (path: string): void => {
  if (recent) recent.paths = recent.paths.filter((p) => p !== path);
};
/** Each notice that names one note: its key, that note, and whether the
 *  window's list has had it yet (a listing older than the release must not
 *  take the notice away). */
const named = new Map<string, { path: string; listed: boolean }>();

/** The notices whose note was in the window's list and left it go: the
 *  notes and the other files, both set before `verso:files-listed`. */
function forgetHidden(): void {
  const now = new Set([...allNotes, ...allFiles]);
  const gone: string[] = [];
  for (const [key, n] of named) {
    if (now.has(n.path)) n.listed = true;
    else if (n.listed) gone.push(key);
  }
  for (const key of gone) {
    forgetRecent(named.get(key)?.path ?? "");
    named.delete(key);
  }
  withdraw(gone);
}

/** The notices that name `path`, put away: its card is up. */
function forgetShown(path: string): void {
  const gone = [...named].filter(([, n]) => n.path === path).map(([key]) => key);
  for (const key of gone) named.delete(key);
  forgetRecent(path);
  withdraw(gone);
}

/** A player's window hears what was revealed to it. */
export function hearNews(): void {
  void listen<TableNewsTold>("table-news", (e) => {
    if (campaign().viewer !== "player") return;
    const { table, paths } = e.payload;
    if (paths.length === 0) return;
    dispatchEvent(new CustomEvent("verso:table-news", { detail: e.payload }));
    if (paths.length === 1 && isShown(paths[0]!)) return;
    // Releases one after another are one notice, the last one's taken back.
    const all = newsJoined(recent, table, paths, Date.now());
    const n = newsNotice(all, table);
    if (!n) return;
    if (recent && recent.paths.length > 0 && recent.paths.every((p) => all.includes(p))) {
      withdraw([recent.key]);
      named.delete(recent.key);
    }
    // A key of its own, never folded into one of before.
    count += 1;
    const key = `reveals:${table}:${Date.now()}:${count}`;
    recent = { table, at: Date.now(), key, paths: all };
    if (n.act === "note") named.set(key, { path: n.arg, listed: allNotes.includes(n.arg) || allFiles.includes(n.arg) });
    notify({
      kind: "reveals",
      key,
      state: "new",
      level: "info",
      title: ps.newTitle,
      sentence: n.sentence,
      actions: [{ label: n.act === "note" ? ps.newOpen : ps.newList, act: n.act, arg: n.arg }],
    });
  });
  addEventListener("verso:file-shown", (e) => forgetShown((e as CustomEvent<string>).detail));
  addEventListener("verso:files-listed", forgetHidden);
}
