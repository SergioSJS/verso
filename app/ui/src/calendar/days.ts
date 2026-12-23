// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Days as whole numbers: days since 1970-01-01 of the calendar on the wall,
// with no hour and no zone, so that adding and counting them is exact (no
// daylight saving to trip over). A moment is that day's milliseconds, as the
// core gives a base's dates. Pure.

export const DAY = 86_400_000;
export type Parts = { y: number; m: number; d: number };

/** The day `d` of month `m` (0–11); one past the month's end runs on. */
export const dayOf = (y: number, m: number, d: number): number =>
  // Not `Date.UTC(y, …)`: it reads the years 0 to 99 as 1900 to 1999.
  Math.round(new Date(0).setUTCFullYear(y, m, d) / DAY);
export const partsOf = (day: number): Parts => {
  const at = new Date(day * DAY);
  return { y: at.getUTCFullYear(), m: at.getUTCMonth(), d: at.getUTCDate() };
};
/** 0 Sunday … 6 Saturday. */
export const weekdayOf = (day: number): number => (((day + 4) % 7) + 7) % 7;
export const monthDays = (y: number, m: number): number => dayOf(y, m + 1, 1) - dayOf(y, m, 1);
/** The same day `n` months on, or the month's last when it has none. */
export function addMonths(day: number, n: number): number {
  const { y, m, d } = partsOf(day);
  const at = m + n;
  const year = y + Math.floor(at / 12), month = ((at % 12) + 12) % 12;
  return dayOf(year, month, Math.min(d, monthDays(year, month)));
}
export const weekFirst = (day: number, start: number): number => day - ((weekdayOf(day) - start + 7) % 7);
export const isoOf = (day: number): string => {
  const { y, m, d } = partsOf(day);
  return `${String(y).padStart(4, "0")}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};
/** `YYYY-MM-DD` as a day; null when it is not one that exists. */
export function parseIso(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  return m ? exact(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}
/** The day of that month (1–12), or null when the month has no such day. */
export function exact(y: number, month: number, d: number): number | null {
  if (month < 1 || month > 12 || d < 1 || d > monthDays(y, month - 1)) return null;
  return dayOf(y, month - 1, d);
}
export const todayDay = (now = new Date()): number => dayOf(now.getFullYear(), now.getMonth(), now.getDate());
export const isWorkday = (day: number): boolean => { const w = weekdayOf(day); return w !== 0 && w !== 6; };
/** Monday to Friday after `from` up to and with `to`: no holiday is known. */
export function workdaysBetween(from: number, to: number): number {
  if (to < from) return -workdaysBetween(to, from);
  const weeks = Math.floor((to - from) / 7);
  let n = weeks * 5;
  for (let d = from + weeks * 7 + 1; d <= to; d++) if (isWorkday(d)) n++;
  return n;
}
export function addWorkdays(day: number, n: number): number {
  const step = Math.sign(n);
  let left = Math.abs(n), at = day;
  // Whole weeks at once, from a weekday.
  while (left > 0) {
    if (left >= 5 && isWorkday(at)) { const w = Math.floor(left / 5); at += step * 7 * w; left -= 5 * w; continue; }
    at += step;
    if (isWorkday(at)) left--;
  }
  return at;
}
/** The ISO 8601 week of a day: Monday first, the week of the first Thursday. */
export function isoWeekOf(day: number): number {
  const thursday = weekFirst(day, 1) + 3;
  return Math.floor((thursday - dayOf(partsOf(thursday).y, 0, 1)) / 7) + 1;
}
/** Whole months from one day to a later one, and the days left over. */
export function monthsBetween(from: number, to: number): { months: number; days: number } {
  const a = partsOf(from), b = partsOf(to);
  let months = (b.y - a.y) * 12 + b.m - a.m;
  if (addMonths(from, months) > to) months--;
  return { months, days: to - addMonths(from, months) };
}
