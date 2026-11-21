// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A page served over plain HTTP from another machine works, but the
// browser keeps what needs a secure context for HTTPS: the service worker
// (offline, ADR 0092), system notifications (ADR 0084), passkeys, the
// clipboard's own API. The server says nothing of it (it answers the same);
// the window sees it in `isSecureContext`, and says what is off, never
// silently: a quiet line where the feature lives, one passing notice for
// the server (a toast, 2026-11-20), and a way to read how to turn it on (ADR 0073 item 6, amended
// 2026-10-16). `http://localhost` is a secure context and says nothing.

import { icon } from "../icons";
import { PHONE_MEDIA } from "../screen/phone";
import { el } from "./form";
import { w } from "./strings";

/** The page came by plain HTTP and the browser does not call it secure. */
export function plainHttp(): boolean {
  return !window.isSecureContext && location.protocol === "http:";
}

/** "How to turn on HTTPS": opens the short explanation. */
export function httpsHowLink(): HTMLElement {
  const link = el("button", { type: "button", class: "web-link plain-http-how" }, w().plainHttpHow);
  link.addEventListener("click", () => showHelp(link));
  return link;
}

/** A quiet line with the way to turn HTTPS on beside it, or nothing when
 *  the page is secure. */
export function plainHttpLine(text: string): HTMLElement | null {
  if (!plainHttp()) return null;
  return el("p", { class: "plain-http-line" }, text, " ", httpsHowLink());
}

function showHelp(opener: HTMLElement): void {
  const s = w();
  const close = el("button", { type: "button", class: "web-secondary" }, s.plainHttpClose);
  // What is off, each in its own line, then how to turn it on.
  const off = el("ul", { class: "plain-http-off" }, ...s.plainHttpOff.map((t) => el("li", {}, t)));
  const dialog = el("dialog", { class: "plain-http-dialog", "aria-labelledby": "plain-http-title" }, el("h2", { id: "plain-http-title" }, s.plainHttpHelpTitle), el("p", {}, s.plainHttpOffLead), off, ...s.plainHttpHelp.map((t) => el("p", {}, t)), close);
  const done = () => {
    dialog.close();
    dialog.remove();
    opener.focus();
  };
  close.addEventListener("click", done);
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    done();
  });
  document.body.append(dialog);
  dialog.showModal();
  close.focus();
}

// localStorage is per origin: said once for this server.
const SEEN = "verso.plainHttp.seen";

/** Said once for this server, in a toast that leaves by itself after a few
 *  seconds (the maintainer, 2026-11-20, the space audit item 9: it was a
 *  bar above the panes until closed, 35 px on a computer and 70 on a
 *  phone); the mark, with how to turn HTTPS on — the status bar's on a
 *  computer, the file list's foot on a phone, which has no status bar
 *  (Fable 2026-11-21 sound-web I4) — and the settings' lines keep saying
 *  it. `say` is the window's toast (web.ts): kept as said only once it
 *  was, so a toast that never came (its module slow or failed) is said at
 *  the next start. */
export function plainHttpNotice(say: (title: string, sentence: string) => Promise<unknown>): Promise<void> {
  if (!plainHttp()) return Promise.resolve();
  try {
    if (localStorage.getItem(SEEN)) return Promise.resolve();
  } catch {
    // No storage: said at each start, which is the safe side.
  }
  const phone = window.matchMedia?.(PHONE_MEDIA).matches === true;
  return say(w().plainHttpToastTitle, phone ? w().plainHttpToastSayPhone : w().plainHttpToastSay).then(
    () => {
      try {
        localStorage.setItem(SEEN, "1");
      } catch {
        // No storage: said again next time.
      }
    },
    () => undefined,
  );
}

/** A mark that stays while the page is on plain HTTP (the maintainer,
 *  2026-10-16): the notice closes, this does not; a click lists what is off
 *  and how to turn HTTPS on. In the status bar, and at the foot of the file
 *  list, where a phone has it (sound-web I4). Called again once the window
 *  has built its foot: each place gets one. */
export function plainHttpMark(): void {
  if (!plainHttp()) return;
  const s = w();
  const keys = document.querySelector(".status-keys");
  if (keys && !document.querySelector(".status-plain-http")) {
    const mark = el("button", { type: "button", class: "ghost status-plain-http", title: s.plainHttpMarkTitle, "aria-label": s.plainHttpMarkTitle }, icon("unlock"), el("span", {}, s.plainHttpMark));
    mark.addEventListener("click", () => showHelp(mark));
    keys.before(mark);
  }
  const foot = document.querySelector(".side-foot");
  if (foot && !foot.querySelector(".side-foot-plain-http")) {
    const mark = el("button", { type: "button", class: "ghost side-foot-item side-foot-plain-http", title: s.plainHttpMarkTitle, "aria-label": s.plainHttpMarkTitle }, icon("unlock"), el("span", {}, s.plainHttpMark));
    mark.addEventListener("click", () => showHelp(mark));
    foot.prepend(mark);
  }
}
