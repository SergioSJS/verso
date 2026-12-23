// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The calendar (ADR 0127): the month, the week by its hours or the agenda,
// with what the picked days have beside it, or under it where there is no
// room. The calendar's own tab and a base's `calendar` layout (ADR 0053) are
// this same view over different things.

import { afterPress, holdPresses } from "../bases/drag";
import { h } from "../dom";
import { icon } from "../icons";
import { addMonths, partsOf, todayDay, weekFirst } from "./days";
import { MiniMonth, type MiniHost } from "./mini";
import { type CalItem, onDay, shownIn } from "./model";
import { type GridActs, gridKey, type GridState, MonthGrid } from "./month";
import { heading, onNewDay, redraw, row, weekNumber } from "./parts";
import { CalendarSide, type SideHost } from "./side";
import { WeekGrid } from "./week";

export type Mode = "month" | "week" | "agenda";
const MODES: [Mode, string][] = [["month", "calendar"], ["week", "kanban"], ["agenda", "list"]];
/** Under this width a day has no room for names: the small month and lists. */
const NARROW = 620;
/** From this width the picked days stand beside the grid. */
const WIDE = 900;
/** How many months the agenda goes ahead at first, and with each "more". */
const AGENDA = 3;

export type ViewHost = SideHost & MiniHost;
export type ViewOptions = {
  /** The grid takes the height there is (a tab), or its own (inside a base). */
  fill: boolean;
  /** Inside a note's text: the picked days beside it, and no more. */
  brief?: boolean;
  mode: Mode;
  at: number;
  /** The mode or the month changed, to be found again. */
  keep(mode: Mode, at: number): void;
};

export class CalendarView {
  readonly el = h("div", "cal");
  private items: readonly CalItem[] = [];
  private mode: Mode;
  private st: GridState;
  private months = AGENDA;
  private readonly bar = h("header", "cal-bar");
  private readonly title = heading(2, "cal-title");
  private readonly main = h("div", "cal-main");
  private readonly side: CalendarSide;
  private readonly month: MonthGrid;
  private readonly week: WeekGrid;
  private readonly mini: MiniMonth;
  private readonly prev = this.tool("chevronLeft");
  private readonly next = this.tool("chevron");
  private readonly modes = h("div", "modes cal-modes");
  private readonly sized: ResizeObserver;
  private readonly turned: () => void;
  private size = "";
  /** What the list in the main place is of: the mode and its first day. */
  private listed = "";
  constructor(private readonly host: ViewHost, private readonly o: ViewOptions) {
    const { s } = host.words;
    const today = todayDay();
    this.mode = o.mode;
    this.st = { at: o.at, from: o.at, to: o.at, today };
    const acts: GridActs = {
      pick: (from, to, done) => this.pick(from, to, done),
      create: (from, to) => host.create()?.({ from, to }),
    };
    this.side = new CalendarSide(host, o.brief ?? false, { pick: (from, to) => this.pick(from, to, true, true) });
    this.month = new MonthGrid(host, acts, o.fill);
    this.month.wire(() => this.st);
    this.month.el.addEventListener("keydown", (e) => this.key(e, acts));
    this.week = new WeekGrid(host, acts);
    this.week.el.addEventListener("keydown", (e) => this.key(e, acts));
    this.mini = new MiniMonth(host, acts);
    this.el.classList.toggle("fill", o.fill);
    this.title.setAttribute("aria-live", "polite");
    const now = h("button", "ghost cal-today", s.today);
    now.type = "button";
    now.addEventListener("click", () => { this.st.today = todayDay(); this.pick(this.st.today, this.st.today, true); });
    this.prev.addEventListener("click", () => this.step(-1));
    this.next.addEventListener("click", () => this.step(1));
    this.modes.setAttribute("role", "radiogroup");
    this.modes.setAttribute("aria-label", s.modes);
    for (const [m, ic] of MODES) {
      const b = h("button");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.dataset["mode"] = m;
      b.append(icon(ic), h("span", "", s[m]));
      b.title = s[m];
      b.setAttribute("aria-label", s[m]);
      b.addEventListener("click", () => this.setMode(m));
      this.modes.append(b);
    }
    this.modes.addEventListener("keydown", (e) => {
      const n = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (n === 0) return;
      e.preventDefault();
      const i = MODES.findIndex(([m]) => m === this.mode);
      this.setMode(MODES[(i + n + MODES.length) % MODES.length]![0]);
      this.modes.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    });
    const nav = h("div", "cal-nav");
    nav.append(this.prev, this.next, now);
    this.bar.append(nav, this.title, this.modes);
    // A base has its own "New" over it, and the days' "+".
    if (o.fill && host.create()) {
      const plus = h("button", "ghost cal-new");
      plus.type = "button";
      plus.append(icon("plus"), h("span", "", s.newEvent));
      plus.setAttribute("aria-label", s.newEvent);
      plus.title = s.newEvent;
      plus.addEventListener("click", () => host.create()?.({ from: Math.min(this.st.from, this.st.to), to: Math.max(this.st.from, this.st.to) }));
      this.bar.append(plus);
    }
    this.el.append(this.bar, this.main, this.side.el);
    holdPresses(this.el);
    // A frame later: what is drawn changes the size that is being watched.
    let frame = 0;
    this.sized = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => this.measure());
    });
    this.sized.observe(this.el);
    this.turned = onNewDay(() => this.draw());
  }
  /** Drawn for the room there is; nothing before there is any. */
  private measure(): void {
    const was = this.size;
    this.size = this.sizeNow();
    if (this.size !== was) this.draw();
    else if (this.mode === "week") this.week.shownNow(this.items);
  }
  destroy(): void {
    this.sized.disconnect();
    this.turned();
    this.month.destroy();
    this.week.destroy();
  }
  set(items: readonly CalItem[]): void {
    afterPress(this, () => {
      this.items = items;
      this.draw();
    });
  }
  /** To a day, picked. */
  go(day: number): void { this.pick(day, day, true); }
  focusCalc(): void { this.side.focusField(); }
  focus(): void {
    if (this.size === "") this.measure();
    (this.main.querySelector<HTMLElement>('[data-day][tabindex="0"]') ?? this.modes.querySelector<HTMLElement>('[aria-checked="true"]'))?.focus({ preventScroll: true });
  }

  private tool(ic: string): HTMLButtonElement {
    const b = h("button", "ghost iconic");
    b.type = "button";
    b.append(icon(ic));
    return b;
  }
  private sizeNow(): string {
    const w = this.el.clientWidth;
    return w === 0 ? this.size : w < NARROW ? "narrow" : w < WIDE ? "middle" : "wide";
  }
  private setMode(m: Mode): void {
    this.mode = m;
    this.months = AGENDA;
    this.draw();
    this.o.keep(m, this.st.at);
  }
  private page(day: number, n: number): number { return this.mode === "week" ? day + 7 * n : addMonths(day, n); }
  private step(n: number): void {
    const day = this.page(this.st.at, n);
    // Another month opens on today when it has it, else on its first day.
    const p = partsOf(day), t = partsOf(this.st.today);
    const at = this.mode === "week" ? day : p.y === t.y && p.m === t.m ? this.st.today : day - p.d + 1;
    this.pick(at, at, true);
  }
  private key(e: KeyboardEvent, acts: GridActs): void {
    if ((e.target as HTMLElement).dataset["day"] === undefined) return;
    gridKey(e, this.st, acts, this.host.weekStart(), (d, n) => this.page(d, n));
  }

  /** `show`: from the field, whose stretch opens on its first day. */
  private pick(from: number, to: number, done: boolean, show = false): void {
    const { st } = this;
    const at = show ? Math.min(from, to) : to;
    const same = this.holds(at);
    Object.assign(st, { from, to });
    if (!same && done) st.at = at;
    if (!done) return this.grid()?.paint(st);
    if (this.size === "") return;
    if (same && this.grid()) this.grid()!.paint(st);
    else this.drawMain();
    if (same && this.main.contains(document.activeElement)) this.grid()?.focus(to);
    this.head();
    this.side.draw(this.items, from, to, st.today);
    this.o.keep(this.mode, st.at);
  }
  /** Whether the day is on what is drawn now. */
  private holds(day: number): boolean {
    const { at } = this.st;
    // The agenda starts on its day.
    if (this.mode === "agenda") return day === at;
    if (this.mode === "week") return weekFirst(day, this.host.weekStart()) === weekFirst(at, this.host.weekStart());
    const a = partsOf(day), b = partsOf(at);
    return a.y === b.y && a.m === b.m;
  }
  private grid(): MonthGrid | WeekGrid | null {
    if (this.size === "narrow") return null;
    return this.mode === "month" ? this.month : this.mode === "week" ? this.week : null;
  }

  private head(): void {
    const { words: w } = this.host, { at } = this.st;
    const first = weekFirst(at, this.host.weekStart());
    this.title.textContent = this.mode === "week" ? `${w.span(first, first + 6)} · ${w.s.weekNo(weekNumber(this.host, first))}` : w.month(at);
    for (const [b, label] of [[this.prev, w.s.previous[this.mode]], [this.next, w.s.next[this.mode]]] as const) { b.title = label; b.setAttribute("aria-label", label); }
    for (const b of this.modes.querySelectorAll<HTMLElement>("button")) {
      const on = b.dataset["mode"] === this.mode;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    }
  }
  private draw(): void {
    if (this.size === "") return;
    this.el.dataset["size"] = this.size;
    this.el.dataset["mode"] = this.mode;
    this.st.today = todayDay();
    this.head();
    this.drawMain();
    this.side.draw(this.items, this.st.from, this.st.to, this.st.today);
  }
  private drawMain(): void {
    const put = (el: HTMLElement): void => { if (this.main.firstChild !== el || this.main.childElementCount !== 1) this.main.replaceChildren(el); };
    // A list drawn again keeps its place, and the keyboard its thing.
    const list = (el: HTMLElement): void => {
      const of = `${this.mode} ${this.st.at}`, top = of === this.listed ? this.main.scrollTop : 0;
      this.listed = of;
      redraw(this.main, () => this.main.replaceChildren(el));
      this.main.scrollTop = top;
    };
    if (this.mode === "agenda") return list(this.agenda());
    if (this.size !== "narrow") {
      const g = this.mode === "month" ? this.month : this.week;
      put(g.el);
      return g.draw(this.items, this.st);
    }
    if (this.mode === "week") return list(this.days());
    put(this.mini.el);
    this.mini.draw(this.items, this.st);
  }

  private daySection(d: number, rows: HTMLElement[]): HTMLElement {
    const { words: w } = this.host, { today } = this.st;
    const box = h("section", "cal-agenda-day");
    box.classList.toggle("today", d === today);
    const head = heading(3, "cal-head", w.short(d, partsOf(today).y));
    head.append(h("span", "cal-side-rel", w.s.rel(d - today)));
    const ul = h("ul", "cal-list");
    ul.append(...rows);
    box.append(head, ul);
    return box;
  }
  /** A narrow week: its seven days, one under another. */
  private days(): HTMLElement {
    const box = h("div", "cal-agenda");
    const first = weekFirst(this.st.at, this.host.weekStart());
    const shown = shownIn(this.items, first, first + 6), many = this.host.many();
    for (let d = first; d < first + 7; d++) {
      const rows = onDay(shown, d).map((x) => row(x, this.host, this.st.today, d, many));
      box.append(this.daySection(d, rows.length > 0 ? rows : [h("li", "cal-none", this.host.words.s.nothing)]));
    }
    return box;
  }
  /** The days that have something, from the picked one on. */
  private agenda(): HTMLElement {
    const { s } = this.host.words, from = this.st.at;
    const box = h("div", "cal-agenda");
    const to = addMonths(from, this.months);
    const by = new Map<number, HTMLElement[]>(), many = this.host.many();
    for (const x of shownIn(this.items, from, to)) {
      const d = Math.max(from, x.first);
      by.set(d, [...(by.get(d) ?? []), row(x, this.host, this.st.today, d, many)]);
    }
    for (const [d, rows] of [...by].sort((a, b) => a[0] - b[0])) box.append(this.daySection(d, rows));
    if (by.size === 0) box.append(h("p", "cal-none", s.nothingAhead));
    const more = h("button", "ghost cal-later", s.later);
    more.type = "button";
    more.addEventListener("click", () => { this.months += AGENDA; this.drawMain(); });
    box.append(more);
    return box;
  }
}
