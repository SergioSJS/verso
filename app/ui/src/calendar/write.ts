// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a change on the calendar writes in the note: its start, its end and
// what makes it come back, under the names the note already has, and nothing
// else of it. Pure.

import type { NoteEdit } from "../organize/noteEdits";
import { DAY, isoOf } from "./days";
import { type CalItem, dayAt, namesFor, shiftText, type Shown, stampOf, writeDate } from "./model";
import { movedDay, type Rule, writeRule } from "./repeat";

const day = (d: number): string => isoOf(d);
const set = (key: string, value: string): NoteEdit => [key, { op: "set", value: { kind: "text", value } }];
const gone = (key: string): NoteEdit => [key, { op: "remove" }];
/** The dates under a key, each from its own text: what is no date stays. */
const each = (key: string, to: (raw: string) => string | null): NoteEdit => [key, { op: "each", each: to }];
const eachDay = (key: string, to: (day: number) => number): NoteEdit =>
  each(key, (raw) => { const at = stampOf(raw); return at ? shiftText(raw, (to(dayAt(at.ms)) - dayAt(at.ms)) * DAY, to(dayAt(at.ms)) - dayAt(at.ms)) : raw; });
/** What a series that starts `on` days later has of its own: the days it is
 *  off, each its place in it, and its last one. */
const seriesEdits = (item: CalItem, on: number, until: boolean): NoteEdit[] => {
  const { rule } = item, first = dayAt(item.start);
  if (!rule || on === 0) return [];
  return [
    ...(until && item.until !== null ? [eachDay(item.names.until, (d) => movedDay(first, rule, d, on, true))] : []),
    ...(item.except.length > 0 ? [eachDay(item.names.except, (d) => movedDay(first, rule, d, on))] : []),
  ];
};

/** A thing moved, all of its days: the edits, and where it starts once they
 *  are made. */
export type Moved = { edits: NoteEdit[]; start: number };
/** `by` milliseconds from where the note says it is when it is written.
 *  `onto`: to where it was let go instead, `by` from where it was drawn. */
export function movedBy(item: CalItem, by: number, onto = false): Moved {
  const out: Moved = { edits: [], start: item.start + by };
  let real = by, on = dayAt(item.start + by) - dayAt(item.start);
  out.edits.push(
    each(item.key, (raw) => {
      const at = stampOf(raw);
      if (!at) return null;
      // Changed since it was drawn: a date of another zone cannot tell.
      const from = at.zone ? item.start : at.ms;
      out.start = (onto ? item.start : from) + by;
      real = out.start - from;
      on = dayAt(out.start) - dayAt(from);
      return shiftText(raw, real, on);
    }),
    ...(item.endKey ? [each(item.endKey, (raw) => shiftText(raw, real, on))] : []),
    ...seriesEdits(item, dayAt(item.start + by) - dayAt(item.start), true),
  );
  return out;
}
/** The one of its days that was drawn longer or shorter, and so all of them. */
export function resized(item: CalItem, shown: Shown, end: number): NoteEdit[] {
  const at = item.start + (end - shown.start);
  if (at <= item.start && item.time) return [gone(item.endKey ?? item.names.end)];
  return [endAt(item, at, item.time)];
}
/** Its end written at `ms`, as the one it has is written. */
function endAt(item: CalItem, ms: number, time: boolean): NoteEdit {
  if (!item.endKey || item.endTime !== time) return set(item.endKey ?? item.names.end, writeDate(ms, time));
  return each(item.endKey, (raw) => {
    const at = stampOf(raw);
    const from = !at || at.zone ? item.end : at.ms;
    return shiftText(raw, ms - from, dayAt(ms) - dayAt(from));
  });
}
/** Off on that day; the others stay, and what else is written there. */
export const without = (item: CalItem, off: number): NoteEdit[] => [[item.names.except, { op: "add", values: [day(off)] }]];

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
  const minutes = (ms: number): number => Math.floor((ms - dayAt(ms) * DAY) / 60_000);
  const first = dayAt(item.start), last = dayAt(item.end);
  const d: Draft = { name, folder, day: first, at: item.time ? minutes(item.start) : null, endDay: null, endAt: item.endTime ? minutes(item.end) : null, rule: item.rule, until: item.until };
  // The day it ends, only when the hour does not say it alone.
  if (item.endKey && last !== first && !(item.endTime && item.time && last === first + 1 && minutes(item.end) <= minutes(item.start))) d.endDay = last;
  return d;
}
/** The form written as a new thing under `key`, or over one: what it says
 *  that it did not say when it opened, and nothing else. */
export function written(d: Draft, was: CalItem | null, key: string): NoteEdit[] {
  const end = endOf(d), start = startOf(d);
  if (!was) {
    const names = namesFor(key);
    return [
      set(key, writeDate(start, d.at !== null)),
      ...(end ? [set(names.end, writeDate(end.ms, end.time))] : []),
      ...(d.rule ? [set(names.repeat, writeRule(d.rule))] : []),
      ...(d.rule && d.until !== null ? [set(names.until, day(d.until))] : []),
    ];
  }
  const { names } = was, base = draftOf(was, d.name, d.folder);
  const by = start - startOf(base), on = d.day - base.day;
  const out: NoteEdit[] = [];
  if ((d.at === null) !== (base.at === null)) out.push(set(was.key, writeDate(start, d.at !== null)));
  else if (by !== 0) out.push(each(was.key, (raw) => shiftText(raw, by, on)));
  if (!was.own) return out;
  const had = endOf(base);
  // An end on the day it starts, with no hour, says nothing and goes along.
  if (!end && !had) { if (was.endKey && on !== 0) out.push(each(was.endKey, (raw) => shiftText(raw, on * DAY, on))); }
  else if (!end) out.push(gone(was.endKey!));
  else if (!had || end.ms !== had.ms || end.time !== had.time) out.push(endAt(was, had && end.time ? was.end + end.ms - had.ms : end.ms, end.time));
  const rule = d.rule ? writeRule(d.rule) : "", old = was.rule ? writeRule(was.rule) : "";
  // A rule Verso does not read is none in the form, and stays as it is.
  if (rule !== old) out.push(...(d.rule ? [set(names.repeat, rule)] : [gone(names.repeat), ...(was.except.length > 0 ? [gone(names.except)] : [])]));
  else out.push(...seriesEdits(was, on, false));
  if (!d.rule && !was.rule) return out;
  const until = d.rule ? d.until : null;
  if (until !== null && until !== was.until) out.push(was.until === null ? set(names.until, day(until)) : eachDay(names.until, () => until));
  else if (until === null && was.until !== null) out.push(gone(names.until));
  return out;
}

/** "19:30" as minutes; null when it is empty or no hour. */
export function minutesOf(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(text);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
}
export const hourText = (min: number | null): string => (min === null ? "" : `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`);
