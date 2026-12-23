// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The week by its hours: seven days side by side, what takes the whole day on
// top, the rest where its hours are, side by side when they meet. A drag over
// an empty stretch makes an event with those hours; one dragged goes to
// another hour or day; its lower edge changes when it ends.

import { pointerDrag } from "../bases/drag";
import { h } from "../dom";
import { DAY, partsOf, weekFirst } from "./days";
import { type Block, blocks, type CalItem, dayAt, isWhole, lanes, type Shown, shownIn } from "./model";
import { type CalHost, hoursOf, mark, weekNumber } from "./parts";
import { dayUnder, type GridActs, type GridState } from "./month";

const MIN = 60_000;
/** What a drag snaps to, in minutes. */
const SNAP = 15;
/** The first hour seen when nothing is earlier. */
const MORNING = 7;

export class WeekGrid {
  readonly el = h("div", "cal-week");
  private head = h("div", "cal-week-head");
  private whole = h("div", "cal-week-whole");
  private scroller = h("div", "cal-hours");
  private cols: HTMLElement[] = [];
  private first = 0;
  private readonly now = h("div", "cal-now");
  private clock = 0;
  /** Scrolled to the hours that matter once, then left where it was. */
  private placed = false;
  constructor(private readonly host: CalHost, private readonly acts: GridActs) {
    this.el.append(this.head, this.whole, this.scroller);
    this.now.setAttribute("aria-hidden", "true");
    this.clock = window.setInterval(() => this.tick(), MIN);
  }
  destroy(): void { window.clearInterval(this.clock); }

  draw(items: readonly CalItem[], st: GridState): void {
    const { host } = this, { words: w } = host;
    const first = weekFirst(st.at, host.weekStart());
    if (first !== this.first) this.placed = false;
    this.first = first;
    const had = this.head.contains(document.activeElement);
    // The night before the first day may still be going on in it.
    const shown = shownIn(items, first - 1, first + 6);
    const top = this.scroller.scrollTop;
    this.head.setAttribute("role", "grid");
    this.head.setAttribute("aria-label", `${w.s.week}, ${w.s.weekNo(weekNumber(host, first))}`);
    this.head.setAttribute("aria-multiselectable", "true");
    const row = h("div", "cal-week-days");
    row.setAttribute("role", "row");
    for (let d = first; d < first + 7; d++) {
      const c = h("div", "cal-week-day");
      c.setAttribute("role", "gridcell");
      c.dataset["day"] = String(d);
      const n = shown.filter((s) => s.first <= d && s.last >= d).length;
      c.setAttribute("aria-label", `${w.full(d)}${n > 0 ? `, ${w.s.things(n)}` : ""}`);
      c.classList.toggle("today", d === st.today);
      if (d === st.today) c.setAttribute("aria-current", "date");
      if (host.daily?.on() && host.daily.has(d)) c.classList.add("has-note");
      c.append(h("span", "cal-name", w.weekday(d)), h("span", "cal-num", String(partsOf(d).d)));
      c.addEventListener("pointerdown", (e) => { if (e.button === 0) acts(e, d); });
      c.addEventListener("dblclick", () => this.acts.create(d, d));
      row.append(c);
    }
    const acts = (e: PointerEvent, d: number): void => { this.acts.pick(e.shiftKey ? st.from : d, d, true); this.focus(d); };
    this.head.replaceChildren(row);
    // What takes whole days, over the hours.
    const pieces = lanes(shown.filter(isWhole), first);
    this.whole.replaceChildren();
    this.whole.hidden = pieces.length === 0;
    this.whole.setAttribute("aria-hidden", "true");
    this.whole.dataset["first"] = String(first);
    for (const p of pieces) {
      const el = mark(p.shown, host, false);
      el.classList.add("bar");
      el.classList.toggle("before", p.before);
      el.classList.toggle("after", p.after);
      el.style.gridColumn = `${p.from + 1} / ${p.to + 2}`;
      el.style.gridRow = String(p.lane + 1);
      if (p.shown.item.movable) this.dragWhole(el, p.shown);
      this.whole.append(el);
    }
    const body = h("div", "cal-hours-body");
    const gutter = h("div", "cal-gutter");
    gutter.setAttribute("aria-hidden", "true");
    for (let k = 1; k < 24; k++) { const l = h("span", "cal-hour", `${String(k).padStart(2, "0")}:00`); l.style.top = `${(k / 24) * 100}%`; gutter.append(l); }
    this.cols = Array.from({ length: 7 }, (_, k) => {
      const d = first + k;
      const col = h("div", "cal-col");
      col.dataset["day"] = String(d);
      col.setAttribute("aria-hidden", "true");
      for (const b of blocks(shown, d)) col.append(this.block(b, d));
      this.drawable(col, d);
      return col;
    });
    body.append(gutter, ...this.cols);
    this.scroller.replaceChildren(body);
    this.paint(st);
    this.tick();
    if (this.placed) this.scroller.scrollTop = top;
    else this.place(shown);
    if (had) this.focus(st.to);
  }

  /** Where the day starts: the first thing of the week, or the morning. */
  private place(shown: readonly Shown[]): void {
    if (this.scroller.clientHeight === 0) return;
    const least = Math.min(MORNING * 60 + 60, ...this.cols.flatMap((_, k) => blocks(shown, this.first + k).filter((b) => b.from > 0).map((b) => b.from)));
    this.scroller.scrollTop = (Math.max(0, least - 60) / 1440) * this.scroller.scrollHeight;
    this.placed = true;
  }
  /** Drawn while its tab was hidden, it had no height to scroll. */
  shownNow(items: readonly CalItem[]): void { if (!this.placed) this.place(shownIn(items, this.first - 1, this.first + 6)); }

  paint(st: GridState): void {
    const a = Math.min(st.from, st.to), b = Math.max(st.from, st.to);
    const cells = [...this.head.querySelectorAll<HTMLElement>(".cal-week-day")];
    const on = cells.some((c) => c.dataset["day"] === String(st.to)) ? st.to : this.first;
    for (const c of [...cells, ...this.cols]) {
      const d = Number(c.dataset["day"]);
      c.classList.toggle("picked", d >= a && d <= b);
      if (!cells.includes(c)) continue;
      c.setAttribute("aria-selected", String(d >= a && d <= b));
      c.tabIndex = d === on ? 0 : -1;
    }
  }
  focus(day: number): void { this.head.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus({ preventScroll: true }); }

  /** The line of now, on today's column. */
  private tick(): void {
    const at = new Date();
    const col = this.cols.find((c) => c.dataset["day"] === String(dayAt(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()))));
    if (!col) return this.now.remove();
    this.now.style.top = `${((at.getHours() * 60 + at.getMinutes()) / 1440) * 100}%`;
    if (this.now.parentElement !== col) col.append(this.now);
  }

  private put(el: HTMLElement, from: number, to: number): void {
    el.style.top = `${(from / 1440) * 100}%`;
    el.style.height = `${((to - from) / 1440) * 100}%`;
  }
  private block(b: Block, day: number): HTMLElement {
    const el = mark(b.shown, this.host, false);
    el.classList.add("block");
    this.put(el, b.from, b.to);
    el.style.left = `${(b.col / b.cols) * 100}%`;
    el.style.width = `calc(${100 / b.cols}% - 2px)`;
    el.classList.toggle("short", b.to - b.from <= 45);
    el.append(h("span", "cal-item-hour", hoursOf(b.shown, this.host.words)));
    if (!b.shown.item.movable) return el;
    // By its middle to another hour or day.
    // What snaps is how far it goes: a thing at 19:20 stays at a twenty past.
    let from = 0;
    el.addEventListener("pointerdown", (e) => void (from = this.minuteAt(day, e.clientY)), true);
    const target = (e: PointerEvent): number => {
      const d = this.dayAtX(e.clientX);
      return b.shown.start + (d - day) * DAY + Math.round((this.minuteAt(d, e.clientY) - from) / SNAP) * SNAP * MIN;
    };
    const ghost = h("div", "cal-item block cal-ghost");
    ghost.style.setProperty("--hue", el.style.getPropertyValue("--hue"));
    pointerDrag(el, {
      label: () => b.shown.item.title,
      move: (e) => {
        const at = target(e), d = dayAt(at), from = (at - d * DAY) / MIN;
        ghost.textContent = this.host.words.hour(at);
        this.put(ghost, from, Math.min(1440, from + (b.to - b.from)));
        const col = this.cols[d - this.first];
        if (col && ghost.parentElement !== col) col.append(ghost);
        else if (!col) ghost.remove();
      },
      end: (e, dropped) => {
        ghost.remove();
        if (!dropped || !e) return;
        const by = target(e) - b.shown.start;
        if (by !== 0) void this.host.move(b.shown, by);
      },
    });
    // Its own press: not one on the empty hours under it.
    el.addEventListener("pointerdown", (e) => e.stopPropagation());
    // By its lower edge, to another end.
    if (b.to < 1440 && b.shown.item.own) {
      const grip = h("span", "cal-grip");
      el.append(grip);
      grip.addEventListener("pointerdown", (e) => e.stopPropagation());
      grip.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); });
      let low = 0;
      grip.addEventListener("pointerdown", (e) => void (low = this.minuteAt(day, e.clientY)), true);
      const end = (e: PointerEvent): number => Math.min(1440, Math.max(b.from + SNAP, b.to + Math.round((this.minuteAt(day, e.clientY) - low) / SNAP) * SNAP));
      pointerDrag(grip, {
        label: () => b.shown.item.title,
        move: (e) => this.put(el, b.from, end(e)),
        end: (e, dropped) => {
          const to = dropped && e ? end(e) : b.to;
          this.put(el, b.from, to);
          if (to !== b.to) void this.host.resize(b.shown, day * DAY + to * MIN);
        },
      });
    }
    return el;
  }

  private dayAtX(x: number): number {
    const k = this.cols.findIndex((c) => { const r = c.getBoundingClientRect(); return x < r.right; });
    return this.first + (k < 0 ? 6 : k);
  }
  private minuteAt(day: number, y: number): number {
    const r = this.cols[Math.min(6, Math.max(0, day - this.first))]!.getBoundingClientRect();
    return ((y - r.top) / r.height) * 1440;
  }
  private dragWhole(el: HTMLElement, s: Shown): void {
    let from = 0;
    const at = (x: number): number => dayUnder([this.whole], x, this.whole.getBoundingClientRect().top + 1) ?? this.dayAtX(x);
    el.addEventListener("pointerdown", (e) => void (from = at(e.clientX)), true);
    pointerDrag(el, {
      label: () => s.item.title,
      end: (e, dropped) => { if (dropped && e && at(e.clientX) !== from) void this.host.move(s, (at(e.clientX) - from) * DAY); },
    });
  }

  /** An empty stretch drawn: an event with those hours. A press alone picks
   *  the day, a double one makes an event of an hour there. */
  private drawable(col: HTMLElement, day: number): void {
    const empty = (e: Event): boolean => !(e.target as HTMLElement).closest(".cal-item");
    const part = h("div", "cal-drawn");
    let from = 0;
    const snap = (y: number): number => Math.min(1440, Math.max(0, Math.round(this.minuteAt(day, y) / SNAP) * SNAP));
    const may = this.host.create();
    let drawing = false;
    col.addEventListener("pointerdown", (e) => {
      drawing = e.button === 0 && empty(e);
      if (!drawing) return;
      from = snap(e.clientY);
      this.acts.pick(day, day, true);
    }, true);
    if (!may) return;
    col.addEventListener("dblclick", (e) => {
      if (!empty(e)) return;
      const at = Math.min(1380, Math.floor(this.minuteAt(day, e.clientY) / 30) * 30);
      may({ from: day, to: at + 60 >= 1440 ? day + 1 : day, start: at, end: (at + 60) % 1440 });
    });
    const range = (e: PointerEvent): [number, number] => { const to = snap(e.clientY); return [Math.min(from, to), Math.max(from, to, Math.min(from, to) + SNAP)]; };
    const said = (a: number, b: number): string => `${this.host.words.hour(a * MIN)}–${this.host.words.hour(b * MIN)}`;
    pointerDrag(col, {
      label: () => this.host.words.s.newEvent,
      move: (e) => {
        if (!drawing) return;
        const [a, b] = range(e);
        part.textContent = said(a, b % 1440);
        this.put(part, a, b);
        if (!part.isConnected) col.append(part);
      },
      end: (e, dropped) => {
        part.remove();
        if (!dropped || !e || !drawing) return;
        const [a, b] = range(e);
        may({ from: day, to: b >= 1440 ? day + 1 : day, start: a, end: b % 1440 });
      },
    });
  }
}
