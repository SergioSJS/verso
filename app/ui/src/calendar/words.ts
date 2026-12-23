// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The days said in words: the window's language, and the sums a person asks
// of them ("in 45 days, 6 weeks and 3 days"). Pure but for `Intl`.

import { DAY, monthsBetween, workdaysBetween } from "./days";
import type { Answer } from "./calc";
import type { Rule } from "./repeat";
import { writeRule } from "./repeat";
import type { CalStrings } from "./strings";

export class Words {
  private readonly made = new Map<string, Intl.DateTimeFormat>();
  constructor(readonly locale: string, readonly s: CalStrings) {}
  private say(ms: number, o: Intl.DateTimeFormatOptions): string {
    const key = JSON.stringify(o);
    let f = this.made.get(key);
    if (!f) this.made.set(key, (f = new Intl.DateTimeFormat(this.locale, { ...o, timeZone: "UTC" })));
    return f.format(new Date(ms));
  }
  /** "sexta-feira, 25 de dezembro de 2026" */
  full(day: number): string { return this.say(day * DAY, { dateStyle: "full" }); }
  /** "25 de dezembro de 2026" */
  long(day: number): string { return this.say(day * DAY, { dateStyle: "long" }); }
  /** "sex., 25 de dez." and the year when it is not this one. */
  short(day: number, year?: number): string {
    const y = new Date(day * DAY).getUTCFullYear();
    return this.say(day * DAY, { weekday: "short", day: "numeric", month: "short", ...(y === year ? {} : { year: "numeric" }) });
  }
  /** "25 de dez." */
  brief(day: number): string { return this.say(day * DAY, { day: "numeric", month: "short" }); }
  /** "20 a 26 de dez.", or "28 de dez. a 3 de jan.": the month once when it
   *  is one, in the order the language says it. */
  span(from: number, to: number): string {
    const a = new Date(from * DAY), b = new Date(to * DAY);
    if (a.getUTCMonth() !== b.getUTCMonth() || a.getUTCFullYear() !== b.getUTCFullYear()) return this.s.fromTo(this.brief(from), this.brief(to));
    return this.s.inMonth(a.getUTCDate(), b.getUTCDate(), this.say(from * DAY, { month: "short" }));
  }
  month(day: number): string { return this.say(day * DAY, { month: "long", year: "numeric" }); }
  weekday(day: number, form: "short" | "long" | "narrow" = "short"): string { return this.say(day * DAY, { weekday: form }).replace(/\.$/, ""); }
  hour(ms: number): string { return this.say(ms, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }); }
  rule(r: Rule): string { return this.s.rules[writeRule(r)] ?? this.s.every(r.n, r.unit); }

  /** What an answer is, in a line, and what else can be said of it. */
  answer(a: Answer, today: number, weekOf: (day: number) => number): { line: string; more: string[] } {
    const s = this.s;
    const between = (from: number, to: number): string[] => {
      const n = to - from;
      const { months, days } = monthsBetween(from, to);
      return [...(n >= 7 ? [s.weeks(Math.floor(n / 7), n % 7)] : []), ...(months > 0 ? [s.months(months, days)] : []), s.workdays(workdaysBetween(from, to))];
    };
    if (a.kind === "day") {
      const n = a.day - today;
      return { line: this.full(a.day), more: [s.rel(n), ...(Math.abs(n) > 1 ? between(Math.min(a.day, today), Math.max(a.day, today)) : []), s.weekNo(weekOf(a.day))] };
    }
    const from = Math.min(a.from, a.to), to = Math.max(a.from, a.to);
    const span = s.fromTo(this.long(from), this.long(to));
    return from === to ? { line: s.sameDay, more: [this.full(from)] } : { line: s.days(to - from), more: [span, s.counted(to - from + 1), ...between(from, to)] };
  }
}
