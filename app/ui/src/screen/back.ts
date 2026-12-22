// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* ---------- Android's Back ----------
 * A phone has no Escape: its Back is the way out. Back closes what is on
 * top — a menu, then the dialog or sheet on top, then the drawer — one at
 * a time (the maintainer was stuck in Settings on his phone, 2026-11-08);
 * with nothing open it steps back through the focused pane's history, as
 * the bottom bar's Voltar did before the bar became a pill without it
 * (2026-12-07); it leaves the app only with no step left. The host's
 * activity asks the page (`window.versoBack`) and does Android's own Back
 * only on `false`. The order is backStep.ts's. */

import { paintExpanded } from "../chrome";
import { topOverlay } from "../dialogs/a11y";
import { layout } from "../layout/spaces";
import { menu } from "../menu";
import { backStep } from "./backStep";
import { installBrowserBack } from "./browserBack";

declare global {
  interface Window {
    /** Back pressed on the phone: whether the page closed something. */
    versoBack?: () => boolean;
  }
}

const shown = (x: Element): boolean => !(x as HTMLElement).hidden && x.getClientRects().length > 0;
/** What is open now, as a mark that changes when one of them closes. */
function openMark(): string {
  const layers = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], .menu, .is-sheet, dialog[open]')].filter(shown).length;
  return `${layers}|${document.body.className}`;
}

/** Back: an Escape where the person is — the menu open, else the dialog on
 *  top, else the focus — as a keyboard's Escape would close it; else the
 *  drawer of a phone closes; else the focused pane goes back a step.
 *  Whether something closed or moved. */
export function goBack(): boolean {
  const before = openMark();
  const top = topOverlay();
  const at = document.activeElement;
  const target = !menu.hidden && menu.isConnected ? (menu.contains(at) ? (at as HTMLElement) : menu)
    : top ? (top.contains(at) ? (at as HTMLElement) : top)
    : at instanceof HTMLElement ? at : document.body;
  // A handler that took the Escape (the find bar in a note, the reading
  // search, a board's selection) closed something too, though no dialog
  // or menu counted: Back pressed there once both closed the bar and left
  // the app (2026-11-15).
  const taken = !target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
  const body = document.body.classList;
  const pane = layout().focused ?? layout().panes()[0];
  const step = backStep({
    closed: taken || openMark() !== before,
    // A dialog that did not close on Escape stays, and so does the app.
    layer: Boolean(top) || !menu.hidden,
    drawer: body.contains("side-open") || body.contains("right-open"),
    history: Boolean(pane?.canGo(-1)),
  });
  if (step === "drawer") {
    body.remove("side-open", "right-open");
    paintExpanded();
  } else if (step === "history") pane?.go(-1);
  return step !== "leave";
}

export function installBack(): void {
  window.versoBack = goBack;
}

/** In a server's page (web.ts): the browser's Back on a touch screen takes
 *  the same steps (browserBack.ts). `address`: the window's address now. */
export function installPageBack(address: () => string): void {
  installBrowserBack(goBack, address);
}
