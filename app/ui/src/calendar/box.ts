// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A box over the page with more than a question in it: an event as a form,
// the address of another calendar, what an event of one says. The page behind
// it hears no key, Tab stays in it, and every way out but its own button is a
// no.

import { inTurn } from "../dialog";
import { h } from "../dom";
import { focusOnOpen } from "../screen/openFocus";

export type Box<T> = {
  el: HTMLFormElement;
  /** What is wrong, said under the fields, and where to put it right. */
  refuse(text: string, where: HTMLElement): void;
  finish(value: T | null): void;
};
let made = 0;

/** `fill` puts in the box what it is, and says what has the keyboard first
 *  and what its button does. */
export function openBox<T>(title: string, fill: (box: Box<T>, id: string) => { first: HTMLElement; select?: boolean; yes(): void }): Promise<T | null> {
  return inTurn(() => new Promise<T | null>((resolve) => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const id = `cal-form-${++made}`;
    const shade = h("div", "confirm");
    const el = h("form", "confirm-box cal-form");
    el.noValidate = true;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    const head = h("h2", "", title);
    head.id = id;
    el.setAttribute("aria-labelledby", id);
    const wrong = h("p", "cal-form-wrong");
    wrong.setAttribute("role", "alert");
    wrong.hidden = true;

    let done = false;
    const finish = (value: T | null): void => {
      if (done) return;
      done = true;
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocus, true);
      shade.remove();
      if (back?.isConnected) back.focus({ preventScroll: true });
      resolve(value);
    };
    const { first, select, yes } = fill({ el, finish, refuse: (text, where) => {
      wrong.textContent = text;
      wrong.hidden = false;
      where.focus();
    } }, id);
    el.prepend(head);
    el.querySelector(".confirm-actions")!.before(wrong);
    for (const e of ["input", "change"]) el.addEventListener(e, () => { wrong.hidden = true; });
    el.addEventListener("submit", (e) => {
      e.preventDefault();
      yes();
    });
    shade.addEventListener("mousedown", (e) => {
      if (e.target !== shade) return;
      e.preventDefault();
      finish(null);
    });
    const onKey = (e: KeyboardEvent): void => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        finish(null);
      } else if (e.key === "Tab") {
        const all = [...el.querySelectorAll<HTMLElement>("input, select, button, a[href], summary")].filter((x) => x.getClientRects().length > 0);
        const one = all[0], last = all[all.length - 1];
        // A date's own parts are walked by the browser: only the ends turn.
        if (e.shiftKey && document.activeElement === one) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); one?.focus(); }
      }
    };
    const onFocus = (e: FocusEvent): void => {
      if (!el.contains(e.target as Node)) focusOnOpen(first);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", onFocus, true);
    shade.append(el);
    document.body.append(shade);
    focusOnOpen(first, { select: select ?? false });
  }));
}

/** A name on the left, or over it where there is no room, and its fields. */
export function boxLine(label: string, ...fields: HTMLElement[]): HTMLElement {
  const r = h("div", "cal-form-line");
  const box = h("div", "cal-form-fields");
  box.append(...fields);
  r.append(h("span", "cal-form-label", label), box);
  return r;
}
/** The two answers, the no first. */
export function boxAnswers(no: string, yes: string | null, onNo: () => void): { row: HTMLElement; no: HTMLButtonElement; yes: HTMLButtonElement | null } {
  const row = h("div", "confirm-actions");
  const n = h("button", "ghost", no);
  n.type = "button";
  n.addEventListener("click", onNo);
  row.append(n);
  let y: HTMLButtonElement | null = null;
  if (yes !== null) {
    y = h("button", "save", yes);
    y.type = "submit";
    row.append(y);
  }
  return { row, no: n, yes: y };
}
