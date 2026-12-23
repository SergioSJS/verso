// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a change on the calendar writes in the note: its start, its end and
// what makes it come back, under the names the note already has, and nothing
// else of it. Pure.

import type { NoteEdit } from "../organize/noteEdits";
import { DAY, isoOf } from "./days";
import { type CalItem, dayAt, namesFor, type Shown, writeDate } from "./model";
import { type Rule, writeRule } from "./repeat";

const day = (d: number): string => isoOf(d);
const set = (key: string, value: string): NoteEdit => [key, { op: "set", value: { kind: "text", value } }];
const gone = (key: string): NoteEdit => [key, { op: "remove" }];
const days = (key: string, list: readonly number[]): NoteEdit[] => [gone(key), ...(list.length > 0 ? [[key, { op: "add", values: list.map(day) }] as NoteEdit] : [])];

/** The whole of it, its end and the dates it skips too, `by` milliseconds on. */
export function movedBy(item: CalItem, by: number): NoteEdit[] {
  const on = dayAt(item.start + by) - dayAt(item.start);
  return [
    set(item.key, writeDate(item.start + by, item.time)),
    ...(item.endKey ? [set(item.endKey, writeDate(item.end + by, item.endTime))] : []),
    ...(item.rule && on !== 0 && item.except.length > 0 ? days(item.names.except, item.except.map((d) => d + on)) : []),
  ];
}
/** What puts it back where it was. */
export const asItWas = (item: CalItem): NoteEdit[] => [
  ...movedBy(item, 0),
  ...(item.endKey ? [] : [gone(item.names.end)]),
  ...(item.rule && item.except.length > 0 ? days(item.names.except, item.except) : []),
];
/** The one of its days that was drawn longer or shorter, and so all of them. */
export function resized(item: CalItem, shown: Shown, end: number): NoteEdit[] {
  const at = item.start + (end - shown.start);
  const key = item.endKey ?? item.names.end;
  return at <= item.start && item.time ? [gone(key)] : [set(key, writeDate(at, item.time))];
}
/** Off on that day; the others stay. */
export function without(item: CalItem, off: number): NoteEdit[] {
  return days(item.names.except, [...item.except, off].sort((a, b) => a - b));
}

/** What the form holds. `end`: null, it has none; `minutes`: of the day. */
export type Draft = { name: string; folder: string; day: number; at: number | null; endDay: number | null; endAt: number | null; rule: Rule | null; until: number | null };

/** The end the form means: an hour alone is that day's, or the next one's
 *  when it comes before the start (a session until one in the morning). */
export function endOf(d: Pick<Draft, "day" | "at" | "endDay" | "endAt">): { ms: number; time: boolean } | null {
  if (d.at === null || d.endAt === null) return d.endDay === null || d.endDay === d.day ? null : { ms: d.endDay * DAY, time: false };
  const on = d.endDay ?? (d.endAt <= d.at ? d.day + 1 : d.day);
  return { ms: on * DAY + d.endAt * 60_000, time: true };
}
const startOf = (d: Pick<Draft, "day" | "at">): number => d.day * DAY + (d.at ?? 0) * 60_000;
export const endsFirst = (d: Draft): boolean => {
  const end = endOf(d);
  if (d.endDay !== null && d.endDay < d.day) return true;
  return end !== null && end.time && end.ms <= startOf(d);
};

/** The form of a thing that is there, for one of its days. */
export function draftOf(item: CalItem, name: string, folder: string): Draft {
  const minutes = (ms: number): number => Math.round((ms - dayAt(ms) * DAY) / 60_000);
  const first = dayAt(item.start), last = dayAt(item.end);
  const d: Draft = { name, folder, day: first, at: item.time ? minutes(item.start) : null, endDay: null, endAt: item.endTime ? minutes(item.end) : null, rule: item.rule, until: item.until };
  // The day it ends, only when the hour does not say it alone.
  if (item.endKey && last !== first && !(item.endTime && item.time && last === first + 1 && minutes(item.end) <= minutes(item.start))) d.endDay = last;
  return d;
}
/** The form written over a thing, or as a new one under `key`. */
export function written(d: Draft, was: CalItem | null, key: string): NoteEdit[] {
  const names = was?.names ?? namesFor(key);
  const end = endOf(d);
  const out: NoteEdit[] = [set(was?.key ?? key, writeDate(startOf(d), d.at !== null))];
  if (was && !was.own) return out;
  if (end) out.push(set(was?.endKey ?? names.end, writeDate(end.ms, end.time)));
  else if (was?.endKey) out.push(gone(was.endKey));
  // A rule written by hand stays as it was written while it says the same.
  const rule = d.rule ? writeRule(d.rule) : "";
  if (d.rule && rule !== (was?.rule ? writeRule(was.rule) : "")) out.push(set(names.repeat, rule));
  else if (!d.rule && was?.rule) out.push(gone(names.repeat), ...(was.except.length > 0 ? [gone(names.except)] : []));
  const until = d.rule ? d.until : null;
  if (until !== null && until !== (was?.until ?? null)) out.push(set(names.until, day(until)));
  else if (until === null && was?.until != null) out.push(gone(names.until));
  return out;
}

/** "19:30" as minutes; null when it is empty or no hour. */
export function minutesOf(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(text);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
}
export const hourText = (min: number | null): string => (min === null ? "" : `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`);
