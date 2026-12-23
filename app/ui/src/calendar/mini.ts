// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The small month: the side panel's, and the calendar's where there is no
// room for a large one (ADR 0053 item 3, ADR 0127). A dot on each day that has
// its note (ADR 0014), and one for each thing on it, in its colour; a press
// picks the day, two open its note, made from its template when it is not
// there. With periodic notes (ADR 0093 item 9): a column of week numbers — a
// press opens or makes the week's note —, the month's name opening the month's
// note and the year the year's, each marked when its note exists, for the
// periods that are on; the weeks start on the folder's day. The arrows walk
// the days into the next month, with Shift they pick several; ArrowLeft from a
// week's first day reaches its number, ArrowRight comes back.

import type { BaseStrings } from "../bases/strings";
import { h } from "../dom";
import { icon } from "../icons";
import { addMonths, dayOf, isoOf, monthDays, partsOf, weekFirst, weekdayOf } from "./days";
import { type CalItem, shownIn } from "./model";
import { type CalHost, heading, tint } from "./parts";
import { gridKey, type GridActs, type GridState } from "./month";

/** A period's note as the calendar shows it: its name for a screen
 *  reader, whether it exists, and what a press does. */
export type PeriodCell = { label: string; title?: string; has: boolean; open(): void };
export type MiniHost = CalHost & {
  s: BaseStrings;
  /** The week whose row starts on `day`, with its number; null when the
   *  week's notes are off. */
  week?(day: string): (PeriodCell & { number: number }) | null;
  /** The month's note (`m` 0–11), the year's; null when off. */
  month?(y: number, m: number): PeriodCell | null;
  year?(y: number): PeriodCell | null;
};
/** How many things a day marks: past them one more dot says no more. */
const DOTS = 3;

export class MiniMonth {
  readonly el = h("div", "daily-cal");
  /** `tools`: what stands at the end of its head. */
  constructor(private readonly host: MiniHost, private readonly acts: GridActs, private readonly tools: HTMLElement[] = []) {}

  draw(items: readonly CalItem[], st: GridState): void {
    const { host, acts } = this, { s, words: w } = host;
    const { y, m } = partsOf(st.at);
    const first = dayOf(y, m, 1), days = monthDays(y, m), start = host.weekStart();
    const step = (n: number): void => { const d = addMonths(first, n); acts.pick(d, d, true); };
    const head = h("div", "daily-head");
    const title = heading(3, "daily-title");
    title.setAttribute("aria-live", "polite");
    const periodButton = (text: string, cell: PeriodCell | null | undefined, cls: string): HTMLElement => {
      if (!cell) return h("span", cls, text);
      const b = h("button", `${cls} daily-period`, text);
      b.type = "button";
      b.setAttribute("aria-label", cell.label);
      b.title = cell.label;
      if (cell.has) b.classList.add("has");
      b.addEventListener("click", () => cell.open());
      return b;
    };
    title.append(periodButton(s.months[m] ?? "", host.month?.(y, m), "daily-month"), " ", periodButton(String(y), host.year?.(y), "daily-year"));
    const nav = (label: string, ic: string, n: number): HTMLElement => {
      const b = h("button", "base-tool");
      b.type = "button";
      b.append(icon(ic));
      b.setAttribute("aria-label", label);
      b.title = label;
      b.addEventListener("click", () => step(n));
      return b;
    };
    const back = h("button", "base-tool daily-today", s.today);
    back.type = "button";
    back.addEventListener("click", () => acts.pick(st.today, st.today, true));
    head.append(nav(s.previous, "chevronLeft", -1), title, nav(s.next, "chevron", 1), back, ...this.tools);

    const grid = h("div", "daily-grid");
    grid.setAttribute("role", "grid");
    grid.setAttribute("aria-label", `${s.dailyCalendar}, ${s.months[m] ?? ""} ${y}`);
    grid.setAttribute("aria-multiselectable", "true");
    const weeks = Boolean(host.week?.(isoOf(weekFirst(first, start))));
    grid.classList.toggle("with-weeks", weeks);
    const names = h("div", "daily-row");
    names.setAttribute("role", "row");
    if (weeks) {
      const c = h("div", "daily-name daily-week-head", s.weekShort);
      c.setAttribute("role", "columnheader");
      names.append(c);
    }
    for (let i = 0; i < 7; i++) {
      const c = h("div", "daily-name", s.weekdaysShort[(start + i) % 7] ?? "");
      c.setAttribute("role", "columnheader");
      names.append(c);
    }
    grid.append(names);
    const shown = shownIn(items, first, first + days - 1);
    const a = Math.min(st.from, st.to), b = Math.max(st.from, st.to);
    const weekButtons: HTMLButtonElement[] = [];
    const buttons = new Map<number, HTMLButtonElement>();
    let row: HTMLElement | null = null;
    for (let d = first; d < first + days; d++) {
      if (!row || weekdayOf(d) === start) {
        row = h("div", "daily-row");
        row.setAttribute("role", "row");
        grid.append(row);
        const week = weeks ? host.week?.(isoOf(weekFirst(d, start))) : null;
        if (week) {
          const cell = h("div", "daily-cell daily-week-cell");
          cell.setAttribute("role", "rowheader");
          const k = h("button", "daily-week", String(week.number));
          k.type = "button";
          k.tabIndex = -1;
          k.setAttribute("aria-label", week.label);
          k.title = week.title ?? week.label;
          k.dataset["week"] = isoOf(weekFirst(d, start));
          if (week.has) k.classList.add("has");
          k.addEventListener("click", () => week.open());
          weekButtons.push(k);
          cell.append(k);
          row.append(cell);
        }
        for (let i = weekFirst(d, start); i < d; i++) {
          const pad = h("div", "daily-pad");
          pad.setAttribute("role", "gridcell");
          row.append(pad);
        }
      }
      const cell = h("div", "daily-cell");
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-selected", String(d >= a && d <= b));
      const c = h("button", "daily-day", String(partsOf(d).d));
      c.type = "button";
      c.dataset["day"] = isoOf(d);
      c.classList.toggle("picked", d >= a && d <= b);
      const has = Boolean(host.daily?.on() && host.daily.has(d));
      const here = shown.filter((x) => x.first <= d && x.last >= d);
      c.setAttribute("aria-label", [w.long(d), has ? w.s.dailyOpen : "", here.length > 0 ? w.s.things(here.length) : ""].filter(Boolean).join(", "));
      if (has) c.classList.add("has");
      if (here.length > 0) {
        const dots = h("span", "daily-dots");
        dots.setAttribute("aria-hidden", "true");
        for (const hue of [...new Set(here.map((x) => host.hue(x.item.key)))].slice(0, DOTS)) { const o = h("span"); tint(o, hue); dots.append(o); }
        c.append(dots);
      }
      if (d === st.today) {
        c.classList.add("today");
        c.setAttribute("aria-current", "date");
      }
      c.tabIndex = -1;
      c.addEventListener("click", (e) => acts.pick(e.shiftKey ? st.from : d, d, true));
      if (host.daily?.on()) c.addEventListener("dblclick", () => { if (host.daily!.has(d) || host.daily!.may()) host.daily!.open(d); });
      buttons.set(d, c);
      cell.append(c);
      row.append(cell);
    }
    // One day in the Tab order: the one picked last, else the first shown.
    const at = buttons.get(st.to) ?? buttons.get(st.today) ?? buttons.get(first);
    if (at) at.tabIndex = 0;
    grid.addEventListener("keydown", (e) => {
      // A week's number: ArrowRight to its row's first day, up and down
      // along the weeks (ADR 0093 item 14: the grid keeps its arrows).
      const k = weekButtons.indexOf(e.target as HTMLButtonElement);
      if (k >= 0) {
        const n = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        const to = e.key === "ArrowRight" ? weekButtons[k]!.closest(".daily-row")!.querySelector<HTMLElement>(".daily-day") : n !== 0 ? weekButtons[Math.min(Math.max(k + n, 0), weekButtons.length - 1)] : null;
        if (!to) return;
        e.preventDefault();
        to.focus();
        return;
      }
      const c = e.target as HTMLElement;
      if (!c.dataset["day"]) return;
      if (e.key === "ArrowLeft" && !e.shiftKey && weekButtons.length > 0 && c.parentElement!.previousElementSibling?.matches(".daily-week-cell, .daily-pad")) {
        e.preventDefault();
        c.closest(".daily-row")!.querySelector<HTMLElement>(".daily-week")!.focus();
        return;
      }
      gridKey(e, st, { ...acts, create: (from, to) => (host.daily?.on() && from === to && (host.daily.has(from) || host.daily.may()) ? host.daily.open(from) : acts.create(from, to)) }, start, addMonths);
    });
    const active = document.activeElement;
    const had = active instanceof HTMLElement && this.el.contains(active) ? active : null;
    const kept = had?.dataset["week"];
    this.el.replaceChildren(head, grid);
    if (kept) weekButtons.find((k) => k.dataset["week"] === kept)?.focus();
    else if (had?.closest(".daily-grid")) at?.focus();
    else if (had?.closest(".daily-head")) this.el.querySelectorAll<HTMLElement>(".daily-head button")[[...(had.closest(".daily-head")?.querySelectorAll("button") ?? [])].indexOf(had as HTMLButtonElement)]?.focus();
  }
}
