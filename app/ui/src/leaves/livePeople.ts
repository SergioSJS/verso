// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Who comes to and goes from a tab's live file, said once and by the tab on
// screen only (the play test of 2026-12-22): a player's window had her note
// behind the board say "the note is live again" over the board's own
// sentence, and the game master heard "Bia left the board" and never that
// she was back, a return within minutes being no news (presenceNews.ts).

import { PeopleTold, type What } from "../coeditWords";
import { ui } from "../dom";
import type { Pane } from "../layout/pane";
import { layout } from "../layout/spaces";
import { presenceHeard } from "../notify/sources";
import { say } from "./note/live";

type Tab = { pane: Pane; path: string };

const told = new WeakMap<object, PeopleTold>();

/** Whether `tab` is on screen: the one its pane shows, in this workspace. */
export function onScreen(tab: Tab): boolean {
  return (tab.pane.active as object | null) === tab && layout().panes().includes(tab.pane);
}

/** How long a sentence of who comes and goes stands in the status line. */
export const SAID_MS = 30_000;

/** Said, and taken back after a while unless something else was said over
 *  it: "admin left the board" stood on, over another board he was in (the
 *  live review of 2026-12-22). */
function sayAWhile(line: string): void {
  say(line);
  window.setTimeout(() => {
    if (ui.status.textContent === line) say("");
  }, SAID_MS);
}

/** A sentence about `tab`'s file, for who is looking at it. */
export function sayOf(tab: Tab, line: string): void {
  if (onScreen(tab)) say(line);
}

/** The people in `tab`'s file changed: the newcomers that are news, for the
 *  row to ring (liveWho.ts); who came, came back and left is said. */
export function peopleChanged(tab: Tab, before: readonly string[], now: readonly string[], lang: string, what: What): string[] {
  let t = told.get(tab);
  if (!t) told.set(tab, (t = new PeopleTold()));
  const seen = onScreen(tab);
  // Someone joining is a notification too (ADR 0084 item 7); said once, as
  // the news decides.
  const fresh = presenceHeard(tab.path, before, now, seen, what);
  for (const line of t.lines(before, now, fresh, lang, what, seen)) sayAWhile(line);
  return fresh;
}
