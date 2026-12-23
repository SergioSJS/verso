// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { CalendarView } from "../calendar/view";
import { todayDay } from "../calendar/days";
import { windowHost, words } from "../calendar/host";
import { items, keep, keptMode, listen, wake } from "../calendar/source";
import { h } from "../dom";
import type { Pane } from "../layout/pane";
import type { Kind } from "../paths";
import { Leaf } from "./leaf";

/** The calendar of the whole folder in a tab (ADR 0127): every note with a
 *  date among its properties, by month, week or agenda. */
export class CalendarLeaf extends Leaf {
  readonly kind: Kind = "calendar";
  private readonly view: CalendarView;
  private readonly stop: () => void;
  private readonly sized: ResizeObserver;
  constructor(pane: Pane, day: number | null) {
    super(pane);
    this.el.classList.add("calendar-leaf");
    const head = h("header", "leaf-head");
    head.append(h("span", "crumbs", words.s.title));
    const host = windowHost((d) => this.view.go(d));
    this.view = new CalendarView(host, { fill: true, mode: keptMode(), at: day ?? todayDay(), keep: (mode) => keep({ mode }) });
    this.el.append(head, this.view.el);
    this.stop = listen(() => this.view.set(items()), () => this.el.isConnected && this.el.clientWidth > 0);
    // Drawn from what is known at once; read again when it comes on screen.
    this.sized = new ResizeObserver(() => { if (this.el.clientWidth > 0) wake(); });
    this.sized.observe(this.el);
    this.setTitle(words.s.title);
    this.view.set(items());
  }
  load(): Promise<void> { return Promise.resolve(); }
  go(day: number): void { this.view.go(day); }
  override focusContent(): void { this.view.focus(); }
  override destroy(): void {
    this.stop();
    this.sized.disconnect();
    this.view.destroy();
  }
}
