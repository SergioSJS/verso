// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The rule by which an event of another calendar comes back: an iCalendar
// `RRULE` (RFC 5545, 3.3.10), read and walked in days. The rules a note
// writes are few and in words (repeat.ts); these are what Google and Outlook
// write. A part that is not known here makes the whole rule unknown: a wrong
// day is worse than one that is said to be missing. Pure.

import { dayOf, monthDays, partsOf, weekFirst, weekdayOf } from "./days";
import type { Rule } from "./repeat";

export type Recur = {
  unit: Rule["unit"];
  n: number;
  count: number | null;
  /** As it is written; what it means depends on the event's hour. */
  until: string | null;
  /** 0 Sunday … 6 Saturday. */
  weekStart: number;
  /** A weekday, and which one of the month or the year; 0 is each. */
  days: { day: number; nth: number }[];
  monthDays: number[];
  /** 0–11. */
  months: number[];
  places: number[];
};

const UNITS: Record<string, Rule["unit"]> = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" };
const WEEK = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

export function parseRecur(text: string): Recur | null {
  const r: Recur = { unit: "day", n: 1, count: null, until: null, weekStart: 1, days: [], monthDays: [], months: [], places: [] };
  let unit: Rule["unit"] | undefined;
  for (const part of text.trim().toUpperCase().split(";")) {
    if (part === "") continue;
    const [key, value = ""] = part.split("=");
    const list = value.split(",");
    const numbers = (least: number, most: number): number[] | null => {
      const all = list.map(Number);
      return all.every((n) => Number.isInteger(n) && n !== 0 && n >= least && n <= most) ? all : null;
    };
    let read: number[] | null = [];
    if (key === "FREQ") unit = UNITS[value];
    else if (key === "INTERVAL" || key === "COUNT") {
      read = numbers(1, 1_000_000);
      if (read?.length === 1) r[key === "COUNT" ? "count" : "n"] = read[0]!;
      else read = null;
    } else if (key === "UNTIL") r.until = value;
    else if (key === "WKST") {
      r.weekStart = WEEK.indexOf(value);
      if (r.weekStart < 0) return null;
    } else if (key === "BYDAY") {
      for (const d of list) {
        const m = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(d);
        if (!m) return null;
        r.days.push({ day: WEEK.indexOf(m[2]!), nth: Number(m[1] ?? 0) });
      }
    } else if (key === "BYMONTHDAY") r.monthDays = (read = numbers(-31, 31)) ?? [];
    else if (key === "BYMONTH") r.months = ((read = numbers(1, 12)) ?? []).map((m) => m - 1);
    else if (key === "BYSETPOS") r.places = (read = numbers(-366, 366)) ?? [];
    else return null;
    if (read === null) return null;
  }
  // It ends by one or by the other.
  if (r.count !== null && r.until !== null) return null;
  // Which one of the week or of the day: no such thing.
  if (!unit || ((unit === "day" || unit === "week") && r.days.some((d) => d.nth !== 0))) return null;
  return { ...r, unit };
}

/** The days from `first` to `last` that are one of the rule's weekdays, by
 *  their place in that stretch. */
function weekdaysIn(days: Recur["days"], first: number, last: number): number[] {
  const out: number[] = [];
  for (const { day, nth } of days) {
    const one = first + ((day - weekdayOf(first) + 7) % 7);
    if (nth === 0) for (let d = one; d <= last; d += 7) out.push(d);
    else {
      const end = last - ((weekdayOf(last) - day + 7) % 7);
      const d = nth > 0 ? one + 7 * (nth - 1) : end + 7 * (nth + 1);
      if (d >= first && d <= last) out.push(d);
    }
  }
  return out;
}
function inMonth(r: Recur, y: number, m: number, of: number): number[] {
  const first = dayOf(y, m, 1), size = monthDays(y, m), last = first + size - 1;
  if (r.monthDays.length > 0) {
    const all = r.monthDays.map((d) => (d > 0 ? d : size + 1 + d)).filter((d) => d >= 1 && d <= size).map((d) => first + d - 1);
    return r.days.length > 0 ? all.filter((d) => r.days.some((w) => w.day === weekdayOf(d))) : all;
  }
  if (r.days.length > 0) return weekdaysIn(r.days, first, last);
  // The 31st is not in a month that has none.
  return of <= size ? [first + of - 1] : [];
}

/** The days a rule falls on, the first at `start` or after it, in order, up
 *  to and with `to`. Those before `from` may be left out, unless they are
 *  counted. The caller stops at the rule's own end. */
export function* recurDays(start: number, r: Recur, from: number, to: number): Generator<number> {
  const s = partsOf(start);
  const jump = r.count !== null || from <= start ? 0 : from - start;
  const week = weekFirst(start, r.weekStart);
  const allowed = (d: number): boolean => r.months.length === 0 || r.months.includes(partsOf(d).m);
  // How long one turn of the rule is, at the most: none is walked twice.
  const turn = { day: 1, week: 7, month: 31, year: 366 }[r.unit] * r.n;
  for (let k = Math.max(0, Math.floor(jump / turn) - 1); ; k++) {
    let set: number[], begins: number;
    if (r.unit === "day") {
      begins = start + k * r.n;
      const p = partsOf(begins);
      const own = r.monthDays.length === 0 || r.monthDays.some((d) => (d > 0 ? d : monthDays(p.y, p.m) + 1 + d) === p.d);
      set = own && (r.days.length === 0 || r.days.some((w) => w.day === weekdayOf(begins))) ? [begins] : [];
    } else if (r.unit === "week") {
      begins = week + 7 * k * r.n;
      set = r.days.length === 0 ? [begins + start - week] : r.days.map((w) => begins + ((w.day - r.weekStart + 7) % 7));
    } else if (r.unit === "month") {
      const at = s.m + k * r.n, y = s.y + Math.floor(at / 12), m = at % 12;
      begins = dayOf(y, m, 1);
      set = inMonth(r, y, m, s.d);
    } else {
      const y = s.y + k * r.n;
      begins = dayOf(y, 0, 1);
      if (r.days.length > 0 && r.monthDays.length === 0 && r.months.length === 0) set = weekdaysIn(r.days, begins, dayOf(y, 11, 31));
      else {
        const months = r.months.length > 0 ? r.months : r.monthDays.length > 0 ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [s.m];
        set = months.flatMap((m) => inMonth(r, y, m, s.d));
      }
    }
    if (begins > to) return;
    set = [...new Set(set)].filter(allowed).sort((a, b) => a - b);
    if (r.places.length > 0) set = [...new Set(r.places.flatMap((p) => set[p > 0 ? p - 1 : set.length + p] ?? []))].sort((a, b) => a - b);
    for (const d of set) if (d >= start && d <= to) yield d;
  }
}
