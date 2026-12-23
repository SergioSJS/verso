// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The side panel's calendar (ADR 0127): the small month with a dot for each
// thing on a day, what the picked day has, what comes up, and the field that
// goes to a date or works one out. Its button opens the calendar in a tab, on
// the same day.

import { afterPress, holdPresses } from "../bases/drag";
import { h } from "../dom";
import { icon } from "../icons";
import { currentFolder } from "../folder";
import { paneToOpenIn } from "../layout/spaces";
import { todayDay } from "./days";
import { windowHost, words } from "./host";
import { MiniMonth } from "./mini";
import type { GridState } from "./month";
import { onNewDay } from "./parts";
import { CalendarSide } from "./side";
import { items, listen, wake } from "./source";

export class CalendarPanel {
  readonly el = h("div", "cal cal-panel");
  private readonly st: GridState;
  private readonly mini: MiniMonth;
  private readonly side: CalendarSide;
  private folder = "";
  constructor() {
    const today = todayDay();
    this.st = { at: today, from: today, to: today, today };
    const pick = (from: number, to: number, done = true, at = to): void => {
      Object.assign(this.st, { from, to });
      if (done) this.st.at = at;
      this.paint();
    };
    const host = windowHost((day) => pick(day, day));
    const open = h("button", "base-tool cal-open");
    open.type = "button";
    open.append(icon("maximize"));
    open.title = words.s.open;
    open.setAttribute("aria-label", words.s.open);
    open.addEventListener("click", () => paneToOpenIn().openCalendar(Math.min(this.st.from, this.st.to)));
    this.mini = new MiniMonth(host, {
      pick: (from, to, done) => pick(from, to, done),
      create: (from, to) => host.create()?.({ from, to }),
    }, [open]);
    this.side = new CalendarSide(host, false, { pick: (from, to) => pick(from, to, true, Math.min(from, to)) });
    this.el.append(this.mini.el, this.side.el);
    holdPresses(this.el);
    listen(() => afterPress(this, () => this.paint()), () => this.el.isConnected && this.el.clientWidth > 0);
    onNewDay(() => { if (this.el.isConnected) this.draw(); });
  }
  /** Shown, or the folder changed. */
  draw(): void {
    const today = todayDay();
    // The day turned while it was open, or another folder: on today again.
    if (this.folder !== currentFolder || (this.st.to === this.st.today && today !== this.st.today)) Object.assign(this.st, { at: today, from: today, to: today });
    this.st.today = today;
    this.folder = currentFolder;
    wake();
    this.paint();
  }
  private paint(): void {
    const now = items();
    this.mini.draw(now, this.st);
    this.side.draw(now, this.st.from, this.st.to, this.st.today);
  }
}
