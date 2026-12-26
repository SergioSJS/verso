// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The month: a day a cell, what has several days a bar across them, each on a
// line of its own. A drag over the days picks them; a thing dragged to
// another day has its date written; a double click makes one. The whole grid
// is one Tab stop: the arrows walk the days, Shift with them picks several.

import { pointerDrag } from "../bases/drag";
import { h } from "../dom";
import { icon } from "../icons";
import { DAY, dayOf, monthDays, partsOf, weekFirst } from "./days";
import { lanes, type Shown, shownIn, type CalItem } from "./model";
import { type CalHost, mark } from "./parts";

export type GridState = { at: number; from: number; to: number; today: number };
export type GridActs = {
  /** The days picked, while the pointer goes over them and when it is let go. */
  pick(from: number, to: number, done: boolean): void;
  create(from: number, to: number): void;
};
/** How many lines a day shows where the page scrolls, and not the days. */
const LINES = 4;

/** The day under a point, by the rows' own boxes: a bar over them hides
 *  nothing. */
export function dayUnder(rows: readonly HTMLElement[], x: number, y: number): number | null {
  for (const r of rows) {
    const b = r.getBoundingClientRect();
    if (y < b.top || y >= b.bottom || x < b.left || x >= b.right) continue;
    return Number(r.dataset["first"]) + Math.min(6, Math.floor(((x - b.left) / b.width) * 7));
  }
  return null;
}

/** Picked days from the keys, for any grid of days: the day the arrows are
 *  on and the one the picking began at. */
export function gridKey(e: KeyboardEvent, st: GridState, acts: GridActs, weekStart: number, page: (day: number, n: number) => number): boolean {
  if (e.altKey || e.metaKey || e.ctrlKey) return false;
  const day = st.to;
  const to = e.key === "ArrowLeft" ? day - 1 : e.key === "ArrowRight" ? day + 1 : e.key === "ArrowUp" ? day - 7 : e.key === "ArrowDown" ? day + 7
    : e.key === "Home" ? weekFirst(day, weekStart) : e.key === "End" ? weekFirst(day, weekStart) + 6 : e.key === "PageUp" ? page(day, -1) : e.key === "PageDown" ? page(day, 1) : null;
  if (to !== null) acts.pick(e.shiftKey ? st.from : to, to, true);
  else if (e.key === "Enter") acts.create(Math.min(st.from, st.to), Math.max(st.from, st.to));
  else return false;
  e.preventDefault();
  return true;
}

export class MonthGrid {
  readonly el = h("div", "cal-month");
  private rows: HTMLElement[] = [];
  private cells = new Map<number, HTMLElement>();
  private readonly sized: ResizeObserver;
  /** Each week's marks by their line, for what fits. */
  private lines: { els: { el: HTMLElement; lane: number; from: number; to: number }[]; more: HTMLButtonElement[] }[] = [];
  constructor(private readonly host: CalHost, private readonly acts: GridActs, private readonly fill: boolean) {
    this.el.classList.toggle("fill", fill);
    this.el.setAttribute("role", "grid");
    this.el.setAttribute("aria-multiselectable", "true");
    this.sized = new ResizeObserver(() => this.fit());
    this.sized.observe(this.el);
  }
  destroy(): void { this.sized.disconnect(); }

  draw(items: readonly CalItem[], st: GridState): void {
    const { host } = this, { words: w } = host;
    const start = host.weekStart(), { y, m } = partsOf(st.at);
    const first = weekFirst(dayOf(y, m, 1), start), last = dayOf(y, m, monthDays(y, m));
    const weeks = Math.floor((last - first) / 7) + 1;
    const shown = shownIn(items, first, first + weeks * 7 - 1);
    const had = this.el.contains(document.activeElement);
    this.el.setAttribute("aria-label", w.month(st.at));
    this.el.setAttribute("aria-description", w.s.gridHelp);
    this.cells.clear();
    this.lines = [];
    const names = h("div", "cal-names");
    names.setAttribute("role", "row");
    for (let d = 0; d < 7; d++) {
      const c = h("div", "cal-name", w.weekday(first + d));
      c.setAttribute("role", "columnheader");
      c.setAttribute("aria-label", w.weekday(first + d, "long"));
      names.append(c);
    }
    const may = host.create();
    this.rows = Array.from({ length: weeks }, (_, k) => {
      const from = first + k * 7;
      const r = h("div", "cal-week-row");
      r.setAttribute("role", "row");
      r.dataset["first"] = String(from);
      const pieces = lanes(shown, from);
      for (let d = from; d < from + 7; d++) {
        const cell = h("div", "cal-day");
        cell.setAttribute("role", "gridcell");
        cell.dataset["day"] = String(d);
        cell.classList.toggle("outside", partsOf(d).m !== m);
        cell.classList.toggle("today", d === st.today);
        if (d === st.today) cell.setAttribute("aria-current", "date");
        const n = pieces.filter((p) => from + p.from <= d && from + p.to >= d).length;
        cell.setAttribute("aria-label", `${w.full(d)}${n > 0 ? `, ${w.s.things(n)}` : ""}`);
        const num = h("span", "cal-num", String(partsOf(d).d));
        if (host.daily?.on() && host.daily.has(d)) cell.classList.add("has-note");
        cell.append(num);
        if (may) {
          const plus = h("button", "cal-add ghost iconic");
          plus.type = "button";
          plus.tabIndex = -1;
          plus.append(icon("plus"));
          plus.title = w.s.newOn(w.long(d));
          plus.setAttribute("aria-label", w.s.newOn(w.long(d)));
          plus.addEventListener("click", (e) => { e.stopPropagation(); this.acts.pick(d, d, true); may({ from: d, to: d }); });
          cell.append(plus);
        }
        this.cells.set(d, cell);
        r.append(cell);
      }
      // What the grid draws, the day's list says: out of a reader's way.
      const bars = h("div", "cal-bars");
      bars.setAttribute("aria-hidden", "true");
      const els = pieces.map((p) => {
        const el = mark(p.shown, host, !p.before);
        el.style.gridColumn = `${p.from + 1} / ${p.to + 2}`;
        el.style.gridRow = String(p.lane + 1);
        el.classList.toggle("before", p.before);
        el.classList.toggle("after", p.after);
        el.classList.toggle("bar", !p.shown.item.time || p.shown.last > p.shown.first);
        if (p.shown.item.movable) this.drag(el, p.shown);
        bars.append(el);
        return { el, lane: p.lane, from: p.from, to: p.to };
      });
      const more = Array.from({ length: 7 }, (_, d) => {
        const b = h("button", "cal-more");
        b.type = "button";
        b.tabIndex = -1;
        b.hidden = true;
        b.style.gridColumn = String(d + 1);
        b.addEventListener("click", (e) => { e.stopPropagation(); this.acts.pick(from + d, from + d, true); });
        bars.append(b);
        return b;
      });
      this.lines.push({ els, more });
      r.append(bars);
      return r;
    });
    this.el.replaceChildren(names, ...this.rows);
    this.el.style.setProperty("--weeks", String(weeks));
    this.paint(st);
    this.fit();
    if (had) this.cells.get(st.to)?.focus({ preventScroll: true });
  }

  /** The days picked, and the one the keys are on. */
  paint(st: GridState): void {
    const a = Math.min(st.from, st.to), b = Math.max(st.from, st.to);
    const on = this.cells.has(st.to) ? st.to : null;
    let one = on;
    for (const [d, c] of this.cells) {
      one ??= c.classList.contains("outside") ? null : d;
      const picked = d >= a && d <= b;
      c.classList.toggle("picked", picked);
      c.setAttribute("aria-selected", String(picked));
      c.tabIndex = -1;
    }
    if (one !== null) this.cells.get(one)!.tabIndex = 0;
  }
  focus(day: number): void { this.cells.get(day)?.focus({ preventScroll: true }); }

  /** What fits a day: past it, one line says how many more there are. */
  private fit(): void {
    this.rows.forEach((r, k) => {
      const { els, more } = this.lines[k]!;
      const cs = getComputedStyle(r);
      const line = parseFloat(cs.getPropertyValue("--line")) || 20;
      const room = this.fill ? Math.max(1, Math.floor((r.clientHeight - (parseFloat(cs.getPropertyValue("--top")) || 28) - 2) / line)) : LINES;
      const over = els.some((e) => e.lane >= room);
      const show = over ? room - 1 : room;
      for (const e of els) e.el.hidden = e.lane >= show;
      more.forEach((b, d) => {
        const n = els.filter((e) => e.lane >= show && e.from <= d && e.to >= d).length;
        b.hidden = n === 0;
        b.style.gridRow = String(show + 1);
        b.textContent = `+${n}`;
        const day = Number(r.dataset["first"]) + d;
        b.title = this.host.words.s.moreOn(n, this.host.words.long(day));
        b.setAttribute("aria-label", b.title);
      });
    });
  }

  private drag(el: HTMLElement, s: Shown): void {
    let from = 0;
    let over: HTMLElement | null = null;
    const show = (day: number | null): void => {
      over?.classList.remove("drop");
      over = day === null ? null : this.cells.get(day) ?? null;
      over?.classList.add("drop");
    };
    el.addEventListener("pointerdown", (e) => void (from = dayUnder(this.rows, e.clientX, e.clientY) ?? s.first), true);
    pointerDrag(el, {
      label: () => s.item.title,
      move: (e) => show(dayUnder(this.rows, e.clientX, e.clientY)),
      end: (e, dropped) => {
        const to = dropped && e ? dayUnder(this.rows, e.clientX, e.clientY) : null;
        show(null);
        if (to !== null && to !== from) void this.host.move(s, (to - from) * DAY);
      },
    });
  }

  /** The pointer over the days: a press picks one, a drag several. */
  wire(state: () => GridState): void {
    const { el, acts } = this;
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest(".cal-item, button")) return;
      const day = dayUnder(this.rows, e.clientX, e.clientY);
      if (day === null) return;
      const from = e.shiftKey ? state().from : day;
      acts.pick(from, day, e.pointerType === "touch");
      this.focus(day);
      if (e.pointerType === "touch") return;
      e.preventDefault();
      let to = day;
      const move = (ev: PointerEvent): void => {
        if ((ev.buttons & 1) === 0) return up();
        const next = dayUnder(this.rows, ev.clientX, ev.clientY);
        if (next !== null && next !== to) acts.pick(from, (to = next), false);
      };
      const up = (): void => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", up);
        document.removeEventListener("pointercancel", up);
        acts.pick(from, to, true);
      };
      document.addEventListener("pointermove", move);
      document.addEventListener("pointerup", up);
      document.addEventListener("pointercancel", up);
    });
    el.addEventListener("dblclick", (e) => {
      if ((e.target as HTMLElement).closest(".cal-item, button")) return;
      const day = dayUnder(this.rows, e.clientX, e.clientY);
      if (day !== null) acts.create(day, day);
    });
  }
}
