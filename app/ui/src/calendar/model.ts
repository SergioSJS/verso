// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a calendar holds, whoever asks (a base's calendar, the calendar's own
// tab, the side panel): things with a day, or with a first and a last one,
// some coming back; which of them a stretch of days has; and how a week lays
// them out, side by side and never one over another. A date in a note is one
// only as a property: one in the text may be of the story. Pure.

import type { BaseCell } from "../bindings";
import { DAY, parseIso, partsOf } from "./days";
import { daysOf, parseRule, type Rule } from "./repeat";

export type CalItem = {
  /** The note and the property that puts it here. */
  id: string;
  path: string;
  title: string;
  key: string;
  /** The wall clock's milliseconds; `end` is `start` when it has none. */
  start: number;
  end: number;
  time: boolean;
  endKey: string | null;
  endTime: boolean;
  rule: Rule | null;
  until: number | null;
  except: number[];
  /** What the note starts on, which may last and come back; false for a
   *  deadline beside it. */
  own: boolean;
  /** The note's own names for the rest of it, or the ones to give. */
  names: Names;
  /** A note this person may change. */
  movable: boolean;
  /** Of another service's calendar (linked.ts): no note, only read. */
  linked?: Linked;
};
export type Linked = {
  calendar: string;
  place: string;
  text: string;
  url: string;
  /** Its rule is one that is not read here: only the first time shows. */
  odd: boolean;
  /** The times it shows between two days, both counted; null: once. */
  times: ((from: number, to: number, most: number) => { start: number; end: number }[]) | null;
};
export type Names = { end: string; repeat: string; until: string; except: string };
/** One time an item shows. */
export type Shown = { item: CalItem; first: number; last: number; start: number; end: number };

/** How long a thing with an hour and no end is drawn. */
export const HOUR = 3_600_000;

export function dateOf(c: BaseCell | null | undefined): { ms: number; time: boolean } | null {
  if (!c) return null;
  if (c.kind === "date" && c.value.ms !== null) return { ms: c.value.ms, time: c.value.time };
  if (c.kind !== "text") return null;
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(c.value.trim());
  const day = m ? parseIso(m[1]!) : null;
  if (!m || day === null || Number(m[2] ?? 0) > 23 || Number(m[3] ?? 0) > 59) return null;
  return { ms: day * DAY + Number(m[2] ?? 0) * HOUR + Number(m[3] ?? 0) * 60_000 + Number(m[4] ?? 0) * 1000, time: m[2] !== undefined };
}
export const dayAt = (ms: number): number => Math.floor(ms / DAY);

const plain = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[\s_-]+/g, "");
const PT_START = ["data", "inicio", "datainicio", "comeco", "quando"];
/** The names a start has, the surest first: with a `start` in it, a note's
 *  `date` is a day like another. */
const STARTS = ["start", "startdate", "datestart", "inicio", "datainicio", "comeco", "date", "data", "when", "quando"];
const START = new Set(STARTS);
const END = new Set(["end", "enddate", "dateend", "fim", "datafim", "termino"]);
const REPEAT = new Set(["repeat", "repete", "repetir", "repeticao", "recurrence", "recorrencia"]);
const UNTIL = new Set(["until", "repeatuntil", "repeteate", "ate"]);
const EXCEPT = new Set(["except", "exceto"]);
/** Dates a tool keeps of the file, not days anybody waits for: off until
 *  they are asked for. */
const KEPT = new Set(["created", "createdat", "createdon", "datecreated", "ctime", "criado", "criada", "criadoem", "criadaem", "datadecriacao", "modified", "modifiedat", "datemodified", "mtime", "updated", "updatedat", "lastmodified", "lastupdated", "modificado", "modificadoem", "atualizado", "atualizadoem", "ultimaatualizacao"]);
export const isKeptDate = (key: string): boolean => KEPT.has(plain(key));
export const isStart = (key: string): boolean => START.has(plain(key));
/** The names a note that starts with `key` gets for what it does not have:
 *  a folder in Portuguese keeps its end in Portuguese. */
export const namesFor = (key: string): Names => ({ end: PT_START.includes(plain(key)) ? "fim" : "end", repeat: "repeat", until: "until", except: "except" });

type Props = readonly (readonly [string, BaseCell])[];
const words = (c: BaseCell | undefined): string => (c?.kind === "text" ? c.value : "");

/** A note's things: one for each property that is a date, but for the end of
 *  the one that starts it and what says when it stops coming back. */
export function itemsOf(path: string, title: string, props: Props, movable: boolean): CalItem[] {
  const named = (set: ReadonlySet<string>): readonly [string, BaseCell] | undefined => props.find(([k]) => set.has(plain(k)));
  const ends = named(END), rule = parseRule(words(named(REPEAT)?.[1]));
  const until = dateOf(named(UNTIL)?.[1]), out = named(EXCEPT)?.[1];
  const have = { end: ends?.[0], repeat: named(REPEAT)?.[0], until: named(UNTIL)?.[0], except: named(EXCEPT)?.[0] };
  const dated = props.flatMap(([k, c]) => (dateOf(c) && !UNTIL.has(plain(k)) && !EXCEPT.has(plain(k)) ? [k] : []));
  // The one the note starts on: named so, or the one date it has.
  const begins = dated.filter(isStart).sort((a, b) => STARTS.indexOf(plain(a)) - STARTS.indexOf(plain(b))), left = dated.filter((k) => !END.has(plain(k)) && !isKeptDate(k));
  const starts = begins.length > 0 ? begins.slice(0, 1) : left.length === 1 ? left : [];
  const items: CalItem[] = [];
  for (const [key, cell] of props) {
    if (!dated.includes(key) || (starts.length > 0 && END.has(plain(key)))) continue;
    const at = dateOf(cell)!;
    const own = starts.includes(key);
    const end = own ? dateOf(ends?.[1]) : null;
    const stands = end !== null && end.ms >= at.ms;
    items.push({
      id: `${path}\n${key}`,
      path,
      title,
      key,
      start: at.ms,
      end: stands ? end.ms : at.ms,
      time: at.time,
      endKey: stands ? ends![0] : null,
      endTime: stands && end.time,
      // Only what a note starts with comes back; its deadline does not.
      rule: own ? rule : null,
      until: until ? dayAt(until.ms) : null,
      except: out ? (out.kind === "list" ? out.value : [out]).flatMap((c) => { const d = dateOf(c); return d ? [dayAt(d.ms)] : []; }) : [],
      own,
      names: { ...namesFor(key), ...Object.fromEntries(Object.entries(have).filter(([, v]) => v !== undefined)) },
      movable,
    });
  }
  return items;
}

/** The days it takes on a calendar of days. What starts in the evening and
 *  ends after midnight is the evening's alone. */
function lastDay(start: number, item: Pick<CalItem, "end" | "start" | "time" | "endTime">): number {
  const length = item.end - item.start;
  if (item.time && item.endTime && length < DAY) return dayAt(start);
  return dayAt(start + length);
}

/** `most`: no more than so many of each, for a stretch of any length. */
export function shownIn(items: readonly CalItem[], from: number, to: number, most = Infinity): Shown[] {
  const out: Shown[] = [];
  for (const item of items) {
    if (item.linked?.times) {
      for (const t of item.linked.times(from, to, most)) {
        const last = lastDay(t.start, { ...item, ...t });
        if (last >= from) out.push({ item, first: dayAt(t.start), last, ...t });
      }
      continue;
    }
    const first = dayAt(item.start), span = lastDay(item.start, item) - first;
    const put = (day: number): void => {
      const start = item.start + (day - first) * DAY;
      out.push({ item, first: day, last: day + span, start, end: item.end + (day - first) * DAY });
    };
    if (item.rule) for (const day of daysOf(first, item.rule, item.until, new Set(item.except), from - span, to, most)) put(day);
    else if (first <= to && first + span >= from) put(first);
  }
  return out.sort(inOrder);
}
/** Whole days first, as they stand on top; then by the hour. */
export function inOrder(a: Shown, b: Shown): number {
  return a.first - b.first || b.last - b.first - (a.last - a.first) || Number(a.item.time) - Number(b.item.time) || a.start - b.start || a.item.title.localeCompare(b.item.title) || a.item.id.localeCompare(b.item.id);
}
/** What a day has, in the order it is lived. */
export function onDay(shown: readonly Shown[], day: number): Shown[] {
  const whole = (s: Shown): boolean => !s.item.time || s.first < day;
  return shown.filter((s) => s.first <= day && s.last >= day).sort((a, b) => Number(whole(b)) - Number(whole(a)) || (whole(a) ? inOrder(a, b) : a.start - b.start || inOrder(a, b)));
}

/** A piece of a thing inside one week: its line, the columns it takes, and
 *  whether it goes on before or after. */
export type Piece = { shown: Shown; lane: number; from: number; to: number; before: boolean; after: boolean };
export function lanes(shown: readonly Shown[], weekFirst: number, days = 7): Piece[] {
  const taken: boolean[][] = [];
  const pieces: Piece[] = [];
  for (const s of [...shown].sort(inOrder)) {
    const from = Math.max(0, s.first - weekFirst), to = Math.min(days - 1, s.last - weekFirst);
    if (from > to) continue;
    let lane = 0;
    const busy = (l: number): boolean => { for (let d = from; d <= to; d++) if (taken[l]?.[d]) return true; return false; };
    while (busy(lane)) lane++;
    const line = (taken[lane] ??= []);
    for (let d = from; d <= to; d++) line[d] = true;
    pieces.push({ shown: s, lane, from, to, before: s.first < weekFirst, after: s.last > weekFirst + days - 1 });
  }
  return pieces;
}

/** What has an hour, in the columns of one day: things that meet share the
 *  width; what stands alone has all of it. Minutes from midnight, cut at
 *  the day's two ends. */
export type Block = { shown: Shown; from: number; to: number; col: number; cols: number };
export function blocks(shown: readonly Shown[], day: number, least = 30): Block[] {
  const out: Block[] = [];
  for (const s of shown) {
    if (!s.item.time) continue;
    const end = s.item.endTime && s.end > s.start ? s.end : s.start + HOUR;
    // Past a day long it stands with the whole days.
    if (end - s.start >= DAY) continue;
    const from = Math.max(0, (s.start - day * DAY) / 60_000), to = Math.min(1440, (end - day * DAY) / 60_000);
    if (from < 1440 && to > 0) out.push({ shown: s, from, to: Math.max(to, Math.min(1440, from + least)), col: 0, cols: 1 });
  }
  out.sort((a, b) => a.from - b.from || b.to - a.to || inOrder(a.shown, b.shown));
  let group: Block[] = [], until = -1;
  const close = (): void => { const cols = Math.max(0, ...group.map((b) => b.col)) + 1; for (const b of group) b.cols = cols; group = []; };
  for (const b of out) {
    if (b.from >= until) { close(); until = -1; }
    const used = new Set(group.filter((o) => o.to > b.from).map((o) => o.col));
    while (used.has(b.col)) b.col++;
    group.push(b);
    until = Math.max(until, b.to);
  }
  close();
  return out;
}
/** Whether it stands with the whole days over a week's hours. */
export const isWhole = (s: Shown): boolean => !s.item.time || (s.item.endTime ? s.end - s.start : HOUR) >= DAY;

/** A moment as a property's text: a day, or a day and its hour. */
export function writeDate(ms: number, time: boolean): string {
  const { y, m, d } = partsOf(dayAt(ms));
  const two = (n: number): string => String(n).padStart(2, "0");
  const min = Math.floor((ms - dayAt(ms) * DAY) / 60_000);
  return `${String(y).padStart(4, "0")}-${two(m + 1)}-${two(d)}${time ? `T${two(Math.floor(min / 60))}:${two(min % 60)}:00` : ""}`;
}

/** A date as somebody wrote it: its day, its hour when it has one, and
 *  whether it says of which zone. */
const STAMP = /^(["']?)(\d{4}-\d{2}-\d{2})(?:([T ])(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?/;
export type Stamp = { ms: number; time: boolean; zone: boolean };
export function stampOf(raw: string): Stamp | null {
  const m = STAMP.exec(raw), day = m ? parseIso(m[2]!) : null;
  if (!m || day === null) return null;
  const time = m[3] !== undefined;
  return { ms: day * DAY + Number(m[4] ?? 0) * HOUR + Number(m[5] ?? 0) * 60_000 + Number(m[6] ?? 0) * 1000, time, zone: time && /^(?:z|[+-]\d)/i.test(raw.slice(m[0].length)) };
}
/** The same date `by` milliseconds on — a day with no hour, `days` on —,
 *  written as it was: its quotes, the seconds it says or not, its zone, the
 *  comment after it. Null when it is no date. */
export function shiftText(raw: string, by: number, days: number): string | null {
  const m = STAMP.exec(raw), at = stampOf(raw);
  if (!m || !at) return null;
  const to = writeDate(at.time ? at.ms + by : at.ms + days * DAY, at.time);
  const [day, hour = ""] = to.split("T");
  if (!/^\d{4}-/.test(to)) return null;
  const text = at.time ? `${day}${m[3]}${m[6] === undefined ? hour.slice(0, 5) : `${hour.slice(0, 6)}${m[6]}`}${/\.\d+$/.exec(m[0])?.[0] ?? ""}` : day!;
  return `${m[1]}${text}${raw.slice(m[0].length)}`;
}
