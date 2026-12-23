// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the calendar's parts share: what they ask of the window (`CalHost`),
// and a thing as a row of a list (a day's, the agenda's, what comes up) and as
// a mark on a grid. A press opens its note; a right click, or the row's ⋯,
// has the rest; Alt and the arrows move it, as in a base's calendar.

import { h } from "../dom";
import { icon } from "../icons";
import { DAY } from "./days";
import { isStart, type Shown } from "./model";
import type { Words } from "./words";

/** Where a new event goes: days, and the minutes of the day when a time was
 *  drawn. */
export type At = { from: number; to: number; start?: number; end?: number };
export type CalHost = {
  words: Words;
  /** 0 Sunday … 6 Saturday. */
  weekStart(): number;
  /** The colour of the property that puts a thing here. */
  hue(key: string): number;
  /** A date's name, said when several show. */
  many(): boolean;
  open(path: string, aside: boolean): void;
  /** Null where this person makes no note. */
  create(): ((at: At) => void) | null;
  /** Moved by so many milliseconds, with its end. */
  move(s: Shown, by: number): Promise<void>;
  /** Its end put elsewhere. */
  resize(s: Shown, end: number): Promise<void>;
  menu(s: Shown, x: number, y: number): void;
  /** The day's own note (ADR 0093); absent in a base. */
  daily?: { on(): boolean; has(day: number): boolean; open(day: number): void; may(): boolean };
};

export const tint = (el: HTMLElement, hue: number): void => void el.style.setProperty("--hue", String(hue));

/** The hours of a thing on a day: "19:30–23:00", or nothing for a whole one. */
export function hoursOf(s: Shown, w: Words): string {
  if (!s.item.time) return "";
  const from = w.hour(s.start);
  return s.item.endTime && s.end > s.start ? `${from}–${w.hour(s.end)}` : from;
}

/** Alt and an arrow: a day, or a week. */
export function moveKey(e: KeyboardEvent): number {
  if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return 0;
  return e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" ? -7 : e.key === "ArrowDown" ? 7 : 0;
}

/** A heading that takes nothing of the headings of a note's text, which a
 *  base's calendar may stand in. */
export function heading(level: 2 | 3, cls: string, text = ""): HTMLElement {
  const e = h("div", cls, text);
  e.setAttribute("role", "heading");
  e.ariaLevel = String(level);
  return e;
}

/** A press, a right click and the keys of a thing, on whatever draws it. */
export function wire(el: HTMLElement, s: Shown, host: CalHost): void {
  el.dataset["previewPath"] = s.item.path;
  el.addEventListener("click", (e) => {
    e.preventDefault();
    host.open(s.item.path, e.metaKey || e.ctrlKey);
  });
  el.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    e.stopPropagation();
    host.menu(s, e.clientX, e.clientY);
  });
  el.addEventListener("keydown", (e) => {
    const by = moveKey(e);
    if (by !== 0 && s.item.movable) {
      e.preventDefault();
      e.stopPropagation();
      void host.move(s, by * DAY);
    } else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      host.menu(s, r.left + 12, r.bottom);
    }
  });
}

/** A row of a list. `day`: the day the list is of; none, the list says each
 *  thing's own. */
export function row(s: Shown, host: CalHost, today: number, day: number | null): HTMLLIElement {
  const { words: w } = host;
  const li = h("li", "cal-row");
  tint(li, host.hue(s.item.key));
  const main = h("button", "cal-row-main");
  main.type = "button";
  const when = h("span", "cal-row-when", day === null ? w.short(s.first, new Date(today * DAY).getUTCFullYear()) : s.item.time && s.first === day ? hoursOf(s, w) : w.s.allDay);
  const what = h("span", "cal-row-what");
  what.append(h("span", "cal-row-title", s.item.title));
  const more = [
    ...(day === null ? [w.s.rel(s.first - today), hoursOf(s, w)] : []),
    ...(s.last > s.first ? [w.span(s.first, s.last)] : []),
    ...(s.item.rule ? [w.rule(s.item.rule).toLowerCase()] : []),
    // "date" says nothing; "prazo" does.
    ...(host.many() && !isStart(s.item.key) ? [s.item.key] : []),
  ].filter(Boolean);
  if (more.length > 0) what.append(h("span", "cal-row-more-text", more.join(" · ")));
  main.append(when, what);
  main.title = s.item.movable ? `${s.item.title} — ${w.s.moveKeys}` : s.item.title;
  wire(main, s, host);
  const dots = h("button", "cal-row-menu ghost iconic");
  dots.type = "button";
  dots.append(icon("more"));
  dots.setAttribute("aria-label", w.s.menuOf(s.item.title));
  dots.title = w.s.menuOf(s.item.title);
  dots.setAttribute("aria-haspopup", "menu");
  dots.addEventListener("click", () => { const r = dots.getBoundingClientRect(); host.menu(s, r.left, r.bottom + 2); });
  li.append(main, dots);
  return li;
}

/** A thing on a grid: its name, its hour first, the colour of its property. */
export function mark(s: Shown, host: CalHost, hour: boolean): HTMLElement {
  // Reached from the keyboard in the day's list, so that a full month is one
  // stop and not sixty.
  const a = h("div", "cal-item");
  tint(a, host.hue(s.item.key));
  a.classList.toggle("timed", s.item.time);
  if (hour && s.item.time) a.append(h("span", "cal-item-hour", host.words.hour(s.start)));
  a.append(h("span", "cal-item-name", s.item.title));
  const hours = hoursOf(s, host.words);
  a.title = hours ? `${hours} ${s.item.title}` : s.item.title;
  wire(a, s, host);
  return a;
}
