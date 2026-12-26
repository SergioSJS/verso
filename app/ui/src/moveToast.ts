// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The line said after a move in the file tree (the maintainer's test of
// 2026-11-18: "Movi o token de pasta e tentei dar Ctrl+Z e não
// funcionou"): "Movido para Aventura · Desfazer", at the bottom of the
// window for eight seconds, held while the pointer or the focus is on it.
// Its Desfazer takes the move back, as ⌘Z does while the tree has the keys
// (files.ts). A move refused, or partly, says so; with nothing moved there
// is nothing to undo, and no button. Never takes the focus: a status, read
// politely.

import { h } from "./dom";
import { LANG } from "./strings";
import { moveToastStrings } from "./moveToastStrings";

/** How long the line stays, unless the pointer or the focus holds it. */
export const MOVE_TOAST_MS = 8000;

export const mts = moveToastStrings(LANG);

let shown: { el: HTMLElement; timer: number; held: boolean } | null = null;

/** The line gone (its move undone, another folder opened). */
export function hideMoveToast(): void {
  if (!shown) return;
  window.clearTimeout(shown.timer);
  const had = shown.el.contains(document.activeElement);
  shown.el.remove();
  shown = null;
  // The keys go back to the tree, where the move was made.
  if (had) document.querySelector<HTMLElement>("#notes [tabindex='0'], #notes button")?.focus({ preventScroll: true });
}

/** Say `text`, with Desfazer running `undo` when there is a move to take back. */
export function showMoveToast(text: string, undo: (() => void) | null): HTMLElement {
  hideMoveToast();
  const el = h("div", "move-toast");
  el.setAttribute("role", "status");
  el.dataset["testid"] = "move-toast";
  el.append(h("span", "move-toast-text", text));
  if (undo) {
    const dot = h("span", "", " · ");
    dot.setAttribute("aria-hidden", "true");
    const b = h("button", "move-toast-undo", mts.undo);
    b.type = "button";
    b.title = mts.undoTitle;
    b.dataset["testid"] = "move-toast-undo";
    b.addEventListener("click", () => {
      hideMoveToast();
      undo();
    });
    el.append(dot, b);
  }
  const me = { el, timer: 0, held: false };
  const arm = (): void => {
    window.clearTimeout(me.timer);
    me.timer = window.setTimeout(() => {
      if (!me.held && shown === me) hideMoveToast();
    }, MOVE_TOAST_MS);
  };
  const hold = (on: boolean): void => {
    me.held = on;
    if (on) window.clearTimeout(me.timer);
    else arm();
  };
  el.addEventListener("pointerenter", () => hold(true));
  el.addEventListener("pointerleave", () => {
    if (!el.contains(document.activeElement)) hold(false);
  });
  el.addEventListener("focusin", () => hold(true));
  el.addEventListener("focusout", (e) => {
    if (!(e.relatedTarget instanceof Node && el.contains(e.relatedTarget)) && !el.matches(":hover")) hold(false);
  });
  el.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    hideMoveToast();
  });
  document.body.append(el);
  shown = me;
  arm();
  return el;
}

/** The node is the line's (a press on it keeps the keys the tree's). */
export function inMoveToast(node: Node | null): boolean {
  return !!node && !!shown?.el.contains(node);
}
