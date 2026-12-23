// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Another service's calendar, as the text it answers (an iCalendar file, RFC
// 5545: Google's, Outlook's, a phone's) read into things with a day and an
// hour on this window's wall. Only read: nothing here writes one. Every
// moment is worked out in the event's own zone and then said in this one, so
// that a meeting of every week at 10 in Lisbon is at the hour it is here, also
// after a clock changes in either place. Pure but for `Intl`.

import { DAY, exact } from "./days";
import { parseRecur, type Recur, recurDays } from "./rrule";

export type Time = { start: number; end: number };
export type IcsEvent = {
  /** Its own name in its calendar, and which one of the series it is. */
  uid: string;
  title: string;
  place: string;
  text: string;
  url: string;
  /** The first of them, in the wall clock's milliseconds. */
  start: number;
  end: number;
  time: boolean;
  endTime: boolean;
  recur: Recur | null;
  /** The ones between two days, both counted; null for a thing of once. */
  times: ((from: number, to: number, most: number) => Time[]) | null;
  /** It comes back by a rule that is not read here: only its first time is
   *  known. */
  odd: boolean;
};

type Line = { name: string; params: Record<string, string>; value: string };
/** `NAME;PARAM="a:b";OTHER=c:value`: the colon of a quoted parameter is not
 *  the one that ends the name. */
function lineOf(raw: string): Line | null {
  const cuts: number[] = [];
  let at = -1, quoted = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === ";") cuts.push(i);
    else if (!quoted && c === ":") { at = i; break; }
  }
  if (at < 0) return null;
  const params: Record<string, string> = {};
  for (const [i, cut] of cuts.entries()) {
    const [key, ...rest] = raw.slice(cut + 1, cuts[i + 1] ?? at).split("=");
    params[key!.toUpperCase()] = rest.join("=").replace(/^"|"$/g, "");
  }
  return { name: raw.slice(0, cuts[0] ?? at).toUpperCase(), params, value: raw.slice(at + 1) };
}

const said = (value: string): string => value.replace(/\\([nN,;\\])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c)).trim();
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/** A description some services write as a page: its words, on their lines. */
export function wordsOf(text: string): string {
  if (!/<\/?[a-z][^>]*>/i.test(text)) return text;
  return text
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x?[\da-f]+|\w+);/gi, (all, e: string) => {
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : e.startsWith("#") ? Number(e.slice(1)) : NaN;
      return ENTITIES[e.toLowerCase()] ?? (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all);
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ---- Zones ---- */
/** How far ahead of the world's clock a wall is, at a moment of that wall. */
type Zone = (wall: number) => number;
const QUARTER = 900_000;
const kept = (off: Zone): Zone => {
  const known = new Map<number, number>();
  return (wall) => {
    const key = Math.floor(wall / QUARTER);
    let o = known.get(key);
    if (o === undefined) known.set(key, (o = off(wall)));
    return o;
  };
};
/** A zone by its name in the world's table; null for one that is not in it. */
function named(id: string): Zone | null {
  let f: Intl.DateTimeFormat;
  try {
    f = new Intl.DateTimeFormat("en-US", { timeZone: id, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", era: "short" });
  } catch {
    return null;
  }
  const ahead = (utc: number): number => {
    const p = Object.fromEntries(f.formatToParts(new Date(utc)).map((x) => [x.type, x.value]));
    const y = p["era"] === "BC" ? 1 - Number(p["year"]) : Number(p["year"]);
    const day = new Date(0).setUTCFullYear(y, Number(p["month"]) - 1, Number(p["day"]));
    return day + ((Number(p["hour"]) * 60 + Number(p["minute"])) * 60 + Number(p["second"])) * 1000 - Math.floor(utc / 1000) * 1000;
  };
  // Twice: the first guess may be on the other side of a clock's change.
  return kept((wall) => ahead(wall - ahead(wall - ahead(wall))));
}
type Change = { start: number; from: number; to: number; recur: Recur | null; dates: number[] };
/** A zone as the file itself says it (Outlook's names are in no table): each
 *  change of its clock, the last one before a moment being the one that
 *  counts. */
function told(changes: Change[]): Zone | null {
  if (changes.length === 0) return null;
  const first = [...changes].sort((a, b) => a.start - b.start)[0]!;
  return kept((wall) => {
    let at = -Infinity, off = first.from;
    const take = (when: number, c: Change): void => { if (when <= wall && when > at) { at = when; off = c.to; } };
    for (const c of changes) {
      take(c.start, c);
      for (const d of c.dates) take(d, c);
      if (!c.recur || c.start > wall) continue;
      const first = Math.floor(c.start / DAY), day = Math.floor(wall / DAY), hour = c.start - first * DAY;
      const end = c.recur.until ? stamp(c.recur.until) : null;
      for (const d of recurDays(first, c.recur, day - 800, day)) if (!end || d * DAY <= end.wall + DAY) take(d * DAY + hour, c);
    }
    return off;
  });
}
const offsetOf = (text: string): number => {
  const m = /^([+-])(\d{2})(\d{2})(\d{2})?$/.exec(text.trim());
  return m ? (m[1] === "-" ? -1 : 1) * ((Number(m[2]) * 60 + Number(m[3])) * 60 + Number(m[4] ?? 0)) * 1000 : 0;
};

type Stamp = { wall: number; date: boolean; utc: boolean };
function stamp(text: string): Stamp | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/i.exec(text.trim());
  const day = m ? exact(Number(m[1]), Number(m[2]), Number(m[3])) : null;
  if (!m || day === null) return null;
  return { wall: day * DAY + ((Number(m[4] ?? 0) * 60 + Number(m[5] ?? 0)) * 60 + Number(m[6] ?? 0)) * 1000, date: m[4] === undefined, utc: m[7] !== undefined };
}
function lengthOf(text: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(text.trim());
  if (!m || m[1] === "-") return null;
  const n = (i: number): number => Number(m[i] ?? 0);
  return (((n(2) * 7 + n(3)) * 24 + n(4)) * 60 + n(5)) * 60_000 + n(6) * 1000;
}
/** The world's moment on this window's wall. */
const here = (utc: number): number => utc - new Date(utc).getTimezoneOffset() * 60_000;

type Raw = Map<string, Line[]>;
const PROPS = new Set(["UID", "SUMMARY", "LOCATION", "DESCRIPTION", "URL", "STATUS", "DTSTART", "DTEND", "DURATION", "RRULE", "RDATE", "EXDATE", "RECURRENCE-ID", "X-MICROSOFT-CDO-ALLDAYEVENT", "X-GOOGLE-CONFERENCE"]);

export function readIcs(text: string): IcsEvent[] {
  const events: Raw[] = [];
  const changes = new Map<string, Change[]>();
  /* The file's lines, a long one put together again; what stands inside an
     event (its alarms, with a description of their own) is not of it. */
  const inside: string[] = [];
  let event: Raw | null = null, zone = "", change: Change | null = null;
  for (const raw of text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n")) {
    const mark = /^(BEGIN|END):\s*(\S+)\s*$/i.exec(raw);
    if (mark) {
      const what = mark[2]!.toUpperCase();
      if (mark[1]!.toUpperCase() === "BEGIN") {
        inside.push(what);
        if (what === "VEVENT") event = new Map();
        else if (what === "VTIMEZONE") zone = "";
        else if (what === "STANDARD" || what === "DAYLIGHT") change = { start: 0, from: 0, to: 0, recur: null, dates: [] };
        continue;
      }
      inside.pop();
      if (what === "VEVENT" && event) events.push(event);
      if ((what === "STANDARD" || what === "DAYLIGHT") && change) changes.set(zone, [...(changes.get(zone) ?? []), change]);
      if (what === "VEVENT") event = null;
      continue;
    }
    const on = inside[inside.length - 1];
    if (on === "VEVENT" && event) {
      const name = /^[A-Za-z-]+/.exec(raw)?.[0].toUpperCase() ?? "";
      const line = PROPS.has(name) ? lineOf(raw) : null;
      if (line) event.set(name, [...(event.get(name) ?? []), line]);
    } else if (on === "VTIMEZONE" || on === "STANDARD" || on === "DAYLIGHT") {
      const line = lineOf(raw);
      if (line?.name === "TZID") zone = line.value.trim();
      else if (!line || !change) continue;
      else if (line.name === "DTSTART") change.start = stamp(line.value)?.wall ?? 0;
      else if (line.name === "TZOFFSETFROM") change.from = offsetOf(line.value);
      else if (line.name === "TZOFFSETTO") change.to = offsetOf(line.value);
      else if (line.name === "RRULE") change.recur = parseRecur(line.value);
      else if (line.name === "RDATE") change.dates.push(...line.value.split(",").flatMap((d) => stamp(d)?.wall ?? []));
    }
  }

  const zones = new Map<string, Zone | null>();
  const zoneOf = (id: string): Zone | null => {
    let z = zones.get(id);
    // Some write a whole path before the name: "/x.org/1/Europe/Lisbon".
    if (z === undefined) zones.set(id, (z = named(id.replace(/^\/.*\/(?=[^/]+\/[^/]+$)/, "")) ?? told(changes.get(id) ?? [])));
    return z;
  };
  type When = Stamp & { zone: Zone | null };
  const when = (line: Line | undefined, value = line?.value ?? ""): When | null => {
    const at = stamp(value);
    return at && { ...at, zone: at.utc || at.date || !line?.params["TZID"] ? null : zoneOf(line.params["TZID"]) };
  };
  /** On this window's wall; one with no zone is the same hour everywhere. */
  const wallOf = (w: Omit<When, "wall">, wall: number): number => (w.utc ? here(wall) : w.zone ? here(wall - w.zone(wall)) : wall);

  /** The days and moments a series is not at: what was called off, and what
   *  was changed by itself and stands apart. */
  const off = new Map<string, When[]>();
  const read = events.flatMap((e) => {
    const one = (name: string): Line | undefined => e.get(name)?.[0];
    const uid = one("UID")?.value.trim() ?? "";
    const again = when(one("RECURRENCE-ID"));
    if (again && uid) off.set(uid, [...(off.get(uid) ?? []), again]);
    return [{ e, one, uid, again }];
  });

  const out: IcsEvent[] = [];
  for (const [i, { e, one, uid, again }] of read.entries()) {
    const at = when(one("DTSTART"));
    if (!at || one("STATUS")?.value.trim().toUpperCase() === "CANCELLED") continue;
    const to = when(one("DTEND"));
    let length = to && to.date === at.date ? (at.date ? to.wall - at.wall : wallOf(to, to.wall) - wallOf(at, at.wall)) : one("DURATION") ? lengthOf(one("DURATION")!.value) : null;
    // Outlook writes a whole day as one from midnight to midnight.
    const whole = at.date || (one("X-MICROSOFT-CDO-ALLDAYEVENT")?.value.trim().toUpperCase() === "TRUE" && at.wall % DAY === 0);
    // A whole day's end is the day after its last.
    if (whole) length = Math.max(0, Math.round((length ?? DAY) / DAY) - 1) * DAY;
    const from: Omit<When, "wall"> = whole ? { date: true, utc: false, zone: null } : at;
    const lasts = Math.max(0, length ?? 0);
    const start = wallOf(from, at.wall);
    const link = said(one("URL")?.value ?? "") || said(one("X-GOOGLE-CONFERENCE")?.value ?? "");
    const base = {
      uid: `${uid || `#${i}`}${again ? `\n${again.wall}` : ""}`,
      title: said(one("SUMMARY")?.value ?? "").replace(/\s+/g, " "),
      place: said(one("LOCATION")?.value ?? ""),
      text: wordsOf(said(one("DESCRIPTION")?.value ?? "")),
      url: /^https?:\/\//i.test(link) ? link : "",
      start,
      end: start + lasts,
      time: !whole,
      endTime: !whole && lasts > 0,
    };
    const rule = one("RRULE"), dates = (e.get("RDATE") ?? []).flatMap((l) => l.value.split(",").flatMap((v) => when(l, v.split("/")[0]) ?? []));
    const recur = rule ? parseRecur(rule.value) : null;
    if (again || (!recur && dates.length === 0)) {
      // Called off or changed: also of a series whose rule is not read.
      out.push({ ...base, recur: null, times: null, odd: rule !== undefined && !again });
      continue;
    }
    const gone = new Set<number>(), goneDays = new Set<number>();
    for (const w of [...(off.get(uid) ?? []), ...(e.get("EXDATE") ?? []).flatMap((l) => l.value.split(",").flatMap((v) => when(l, v) ?? []))])
      if (w.date || whole) goneDays.add(Math.floor(w.wall / DAY));
      else gone.add(wallOf(w, w.wall));
    const until = recur?.until ? stamp(recur.until) : null;
    // Its end is a moment of the world, or a day of its own wall.
    const past = (wall: number): boolean => until !== null && (until.date || whole ? Math.floor(wall / DAY) > Math.floor(until.wall / DAY) : until.utc ? wallOf(from, wall) > here(until.wall) : wall > until.wall);
    const first = Math.floor(at.wall / DAY), hour = at.wall - first * DAY;
    const span = Math.ceil(lasts / DAY) + 1;
    out.push({
      ...base,
      recur,
      odd: rule !== undefined && !recur,
      times: (a, b, most) => {
        const found = new Map<number, Time>();
        /** `day`: the one it is on in its own zone, which is how one called
         *  off by its day alone is named. */
        const put = (start: number, day: number): void => {
          if (gone.has(start) || goneDays.has(day) || start >= (b + 1) * DAY || start + lasts < a * DAY) return;
          found.set(start, { start, end: start + lasts });
        };
        let n = 0;
        if (recur) for (const d of recurDays(first, recur, a - span, b + 1)) {
          if (past(d * DAY + hour) || (recur.count !== null && ++n > recur.count) || found.size >= most) break;
          put(wallOf(from, d * DAY + hour), d);
        }
        else put(start, first);
        for (const d of dates) put(whole ? Math.floor(d.wall / DAY) * DAY : wallOf(d, d.wall), Math.floor(d.wall / DAY));
        return [...found.values()].sort((x, y) => x.start - y.start).slice(0, most);
      },
    });
  }
  return out;
}
