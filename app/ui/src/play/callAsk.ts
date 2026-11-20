// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A call's question on the mode rail (ADR 0124, Juntar decided 2026-11-19:
// "Trazer todos aqui" calls those elsewhere too, and each player's window
// asks first). Before her window opens the board she is called to, a line
// at the window's top says the game master is calling her, with **Não**
// and the seconds left: Não keeps her where she is; with no answer in 5 s
// she goes. One question at a time: a newer call replaces it. The board's
// own question (a bring to the board she is on) is `playLayer.tsx`'s.

import { h, ui } from "../dom";
import { askLeft, PING } from "../board/ping";
import { railStrings } from "../board/railStrings";
import { LANG } from "../strings";

let open: { el: HTMLElement; timer: number } | null = null;

function close(): void {
  if (!open) return;
  window.clearInterval(open.timer);
  open.el.remove();
  open = null;
}

/** A call to a scene she is not served: said plainly, and she stays. */
export function callUnseen(): void {
  close();
  const rs = railStrings(LANG);
  ui.status.textContent = rs.callUnseen;
  const el = h("div", "board-bring-note is-on table-call-ask", rs.callUnseen);
  el.dataset["testid"] = "table-call-unseen";
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  document.body.append(el);
  const timer = window.setTimeout(close, 6000);
  open = { el, timer };
}

/** Ask her, then `go` unless she says Não within 5 s. */
export function askCall(go: () => void): void {
  close();
  const rs = railStrings(LANG);
  const el = h("div", "board-bring-note is-on board-bring-ask table-call-ask");
  el.dataset["testid"] = "table-call-ask";
  const said = h("span", undefined, rs.callAsk);
  said.setAttribute("role", "status");
  said.setAttribute("aria-live", "polite");
  const no = h("button", undefined, `${rs.bringNo} `);
  no.type = "button";
  no.title = rs.bringNoTitle;
  no.dataset["testid"] = "table-call-no";
  const left = h("span", "board-bring-left", rs.bringLeft(PING.askMs / 1000));
  left.dataset["testid"] = "table-call-left";
  no.append(left);
  no.addEventListener("click", () => {
    close();
    ui.status.textContent = rs.bringStayed;
  });
  el.append(said, no);
  document.body.append(el);
  const started = performance.now();
  const timer = window.setInterval(() => {
    const n = askLeft(started, performance.now());
    if (n > 0) {
      left.textContent = rs.bringLeft(n);
      return;
    }
    close();
    go();
  }, 200);
  open = { el, timer };
}
