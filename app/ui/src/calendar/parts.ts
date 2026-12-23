// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the calendar's parts share: what they ask of the window (`CalHost`),
// and a thing as a row of a list (a day's, the agenda's, what comes up) and as
// a mark on a grid. A press opens its note; a right click, or the row's ⋯,
// has the rest; Alt and the arrows move it, as in a base's calendar.

import { h } from "../dom";
import { icon } from "../icons";
import { DAY, isoOf, isoWeekOf, todayDay } from "./days";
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
  /** Moved by so many milliseconds, with its end; `more`: from wherever it
   *  is by then, as each press of a key asks. Whether it was. */
  move(s: Shown, by: number, more?: boolean): Promise<boolean>;
  /** Its end put elsewhere. */
  resize(s: Shown, end: number): Promise<boolean>;
  menu(s: Shown, x: number, y: number): void;
  /** What an event of another service's calendar says; absent in a base,
   *  which has none. */
  linked?(s: Shown): void;
  /** The day's own note (ADR 0093); absent in a base. */
  daily?: { on(): boolean; has(day: number): boolean; open(day: number): void; may(): boolean };
  /** The number of the week a day is in, by the folder's rule (ADR 0093);
   *  null while the weeks have no notes, and absent in a base: the ISO one. */
  weekNo?(day: string): number | null;
};
export const weekNumber = (host: CalHost, first: number): number => host.weekNo?.(isoOf(first)) ?? isoWeekOf(first + 3);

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

/** A thing moved by the keys, told to what holds its row. */
export type Stepped = { shown: Shown; days: number };

/** Draws a list anew with the keyboard left where it was: on the same thing,
 *  on its name or its menu, never on what took its place. Whether it is
 *  somewhere in it; when its row is gone it stays on the box, which moves
 *  nothing. `want`: the thing to go to instead, once it is there. */
export function redraw(box: HTMLElement, draw: () => void, want: string | null = null): boolean {
  const was = box.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  const row = was?.closest<HTMLElement>(".cal-row[data-item]") ?? null;
  const id = want ?? row?.dataset["item"] ?? null;
  const same = (): HTMLElement[] => [...box.querySelectorAll<HTMLElement>(".cal-row[data-item]")].filter((r) => r.dataset["item"] === id);
  const rest = (): HTMLElement[] => [...box.querySelectorAll<HTMLElement>("button")].filter((b) => !b.closest(".cal-row[data-item]"));
  const nth = row && want === null ? same().indexOf(row) : 0, at = was && !row ? rest().indexOf(was) : -1;
  const menu = was?.classList.contains("cal-row-menu") ?? false;
  draw();
  if (!was) return false;
  const now = same();
  const to = id !== null ? (now[nth] ?? now[now.length - 1])?.querySelector<HTMLElement>(menu ? ".cal-row-menu" : ".cal-row-main") : rest()[at];
  if (!to) box.tabIndex = -1;
  (to ?? box).focus({ preventScroll: true });
  return to !== undefined && to !== null;
}

/** Told when the day turns while it is open: at midnight, and when the window
 *  comes back after a night asleep. */
export function onNewDay(run: () => void): () => void {
  let day = todayDay(), timer = 0;
  const look = (): void => {
    window.clearTimeout(timer);
    const now = new Date();
    timer = window.setTimeout(look, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1).getTime() - now.getTime());
    if (day === todayDay()) return;
    day = todayDay();
    run();
  };
  look();
  addEventListener("focus", look);
  return () => { window.clearTimeout(timer); removeEventListener("focus", look); };
}

/** A press, a right click and the keys of a thing, on whatever draws it. */
export function wire(el: HTMLElement, s: Shown, host: CalHost): void {
  if (!s.item.linked) el.dataset["previewPath"] = s.item.path;
  el.addEventListener("click", (e) => {
    e.preventDefault();
    if (s.item.linked) host.linked?.(s);
    else host.open(s.item.path, e.metaKey || e.ctrlKey);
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
      // The list goes with it (side.ts), though this row be drawn anew by then.
      const box = el.closest(".cal-picked");
      void host.move(s, by * DAY, true).then((done) => { if (done) box?.dispatchEvent(new CustomEvent<Stepped>("cal-stepped", { detail: { shown: s, days: by } })); });
    } else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      host.menu(s, r.left + 12, r.bottom);
    }
  });
}

/** A row of a list. `day`: the day the list is of; none, the list says each
 *  thing's own. `many`: several dates show (`CalHost.many`), asked once a
 *  list. */
export function row(s: Shown, host: CalHost, today: number, day: number | null, many: boolean): HTMLLIElement {
  const { words: w } = host;
  const li = h("li", "cal-row");
  li.dataset["item"] = s.item.id;
  tint(li, host.hue(s.item.key));
  const main = h("button", "cal-row-main");
  main.type = "button";
  const when = h("span", "cal-row-when", day === null ? w.short(s.first, new Date(today * DAY).getUTCFullYear()) : s.item.time && s.first === day ? hoursOf(s, w) : w.s.allDay);
  const what = h("span", "cal-row-what");
  what.append(h("span", "cal-row-title", s.item.title || w.s.untitled));
  const more = [
    ...(day === null ? [w.s.rel(s.first - today), hoursOf(s, w)] : []),
    ...(s.last > s.first ? [w.span(s.first, s.last)] : []),
    ...(s.item.rule ? [w.rule(s.item.rule).toLowerCase()] : []),
    // "date" says nothing, unless the note starts on another; "prazo" does.
    ...(s.item.linked ? [s.item.linked.calendar] : many && !(s.item.own && isStart(s.item.key)) ? [s.item.key] : []),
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
  a.append(h("span", "cal-item-name", s.item.title || host.words.s.untitled));
  const hours = hoursOf(s, host.words);
  a.title = hours ? `${hours} ${s.item.title}` : s.item.title;
  wire(a, s, host);
  return a;
}
