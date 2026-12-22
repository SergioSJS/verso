// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// *Show to the table* (ADR 0110 item 9). The game master pushes a note, a
// picture or a map to every player who sees it (`table_show`); a note no
// player sees asks first and, confirmed, is released to the whole table
// before it is shown (M2 = a). A player's window draws a card over itself
// (M1 = a): the note as the server serves that player, a picture, or a
// board's name with *Open*; the player closes it when they like (Escape, or
// *Close*), and the cards stack when several come. The card says it
// politely to a screen reader, takes no focus from what the player types,
// and on a phone is a sheet at the bottom.

import { listen } from "@tauri-apps/api/event";
import { commands, type TableShown } from "../bindings";
import { tableViewer } from "../access";
import { campaign, hiddenFromTable, releaseNotes, tableFor } from "../campaign";
import { ask } from "../dialog";
import { h, ui } from "../dom";
import { fail } from "../errors";
import { icon } from "../icons";
import type { MenuItem } from "../menu";
import { kindOf, name } from "../paths";
import { fillPreview } from "../preview/fill";
import { ps } from "./strings";

/** Whether the person runs the table that holds `path`. */
export function runsTable(path: string): boolean {
  return tableViewer() === "owner" && tableFor(path) !== undefined;
}

/** Show the file at `path` to the table that holds it (the game master's). */
export async function showToTable(path: string): Promise<void> {
  const table = tableFor(path);
  if (!table) return;
  if (kindOf(path) !== "image" && hiddenFromTable(path)) {
    const yes = await ask(ps.showHiddenAsk(name(path)), { yes: ps.showHiddenYes, no: ps.cancel });
    if (!yes) return;
    if (!(await releaseNotes([path], true))) return;
  }
  const r = await commands.tableShow(table.root, path);
  if (r.status !== "ok") return fail(r.error);
  ui.status.textContent = ps.shown(r.data.people);
}

/** The game master's row in the menu of a file of a table. */
export function showItems(path: string): MenuItem[] {
  if (!runsTable(path) || kindOf(path) === "folder") return [];
  return [[ps.show, () => void showToTable(path), "eye"]];
}

/** The files whose cards are up in this window: their own notice of being
 *  revealed is not said besides (news.ts). */
const up = new Map<string, number>();
export const isShown = (path: string): boolean => up.has(path);

let stack: HTMLElement | null = null;

function stackEl(): HTMLElement {
  if (stack?.isConnected) return stack;
  stack = h("div", "play-shown-stack");
  stack.setAttribute("role", "region");
  stack.setAttribute("aria-label", ps.show);
  stack.setAttribute("aria-live", "polite");
  document.body.append(stack);
  return stack;
}

/** Open the file a card shows, as the window opens a file. */
let opener: (path: string) => void = () => {};
export function setShownOpener(open: (path: string) => void): void {
  opener = open;
}

/** The card of a file shown to this player. */
export function shownCard(p: TableShown): HTMLElement {
  const card = h("section", "play-shown");
  const title = h("h2", "play-shown-title", name(p.path));
  title.id = `play-shown-${Math.random().toString(36).slice(2)}`;
  card.setAttribute("aria-labelledby", title.id);
  const by = h("p", "play-shown-by", ps.shownBy(p.by));
  const body = h("div", "play-shown-body");
  const actions = h("div", "play-shown-actions");
  const open = h("button", "btn primary", ps.shownOpen);
  open.type = "button";
  const close = h("button", "btn", ps.shownClose);
  close.type = "button";
  const x = h("button", "ghost iconic play-shown-x");
  x.type = "button";
  x.setAttribute("aria-label", ps.shownClose);
  x.append(icon("close"));
  let gone = false;
  up.set(p.path, (up.get(p.path) ?? 0) + 1);
  const cleanups: (() => void)[] = [
    () => {
      const left = (up.get(p.path) ?? 1) - 1;
      if (left > 0) up.set(p.path, left);
      else up.delete(p.path);
    },
  ];
  const dismiss = () => {
    if (gone) return;
    gone = true;
    for (const c of cleanups) c();
    card.remove();
  };
  open.addEventListener("click", () => {
    opener(p.path);
    dismiss();
  });
  close.addEventListener("click", dismiss);
  x.addEventListener("click", dismiss);
  card.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      dismiss();
    }
  });
  actions.append(open, close);
  card.append(x, title, by, body, actions);
  if (kindOf(p.path) === "board") {
    body.textContent = ps.shownBoard;
  } else {
    // The note or the picture as the server serves this player: the
    // preview's own fill, through the contract's read.
    void fillPreview(
      { target: p.path, path: p.path, anchor: null },
      {
        body,
        head: () => {},
        message: (text) => body.append(h("p", "play-shown-said", text)),
        current: () => !gone,
        onGone: (f) => cleanups.push(f),
      },
    );
  }
  return card;
}

/** A player's window hears what the game master shows. */
export function hearShown(): void {
  void listen<TableShown>("table-shown", (e) => {
    // Only a window that is a player of that table draws the card: the
    // server told no one else.
    if (campaign().viewer !== "player") return;
    stackEl().prepend(shownCard(e.payload));
    dispatchEvent(new CustomEvent("verso:file-shown", { detail: e.payload.path }));
  });
}
