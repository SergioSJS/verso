// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a date written by hand means, and what is asked of dates: "25/12",
// "hoje + 45", "sexta", "daqui a 6 semanas", "10 dias úteis antes de 25/12",
// "quantos dias até 01/03", "10/01 a 25/01". Portuguese and English are read
// whatever the window's language, which only decides whether 3/4 is April or
// March. A day without its year is the next one there is. Pure: the answer is
// a day or a stretch between two, and the words are the window's.

import { addMonths, addWorkdays, dayOf, exact, monthDays, partsOf, weekdayOf } from "./days";

export type Answer = { kind: "day"; day: number } | { kind: "span"; from: number; to: number };
export type CalcOptions = { today: number; lang: "pt-BR" | "en" };

const MONTHS = [
  ["janeiro", "jan", "january"], ["fevereiro", "fev", "february", "feb"], ["marco", "mar", "march"], ["abril", "abr", "april", "apr"],
  ["maio", "mai", "may"], ["junho", "jun", "june"], ["julho", "jul", "july"], ["agosto", "ago", "august", "aug"],
  ["setembro", "set", "september", "sept", "sep"], ["outubro", "out", "october", "oct"], ["novembro", "nov", "november"], ["dezembro", "dez", "december", "dec"],
];
const DAYS = [
  ["domingo", "dom", "sunday", "sun"], ["segunda", "seg", "monday", "mon"], ["terca", "ter", "tuesday", "tue"], ["quarta", "qua", "wednesday", "wed"],
  ["quinta", "qui", "thursday", "thu"], ["sexta", "sex", "friday", "fri"], ["sabado", "sab", "saturday", "sat"],
];
const NUMBERS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};
type Unit = "day" | "workday" | "week" | "month" | "year";
const any = (words: readonly string[]): string => [...words].sort((a, b) => b.length - a.length).join("|");
const MONTH = any(MONTHS.flat());
const WEEKDAY = any(DAYS.flat());
const COUNT = `\\d{1,6}|${any(Object.keys(NUMBERS))}`;
const UNITS: [string, Unit][] = [
  ["dias? uteis|du|business days?|work(?:ing)? ?days?|weekdays?", "workday"],
  ["dias?|days?|d", "day"], ["semanas?|sem|weeks?|w", "week"], ["mes(?:es)?|months?|m", "month"], ["anos?|years?|y", "year"],
];
const UNIT = UNITS.map(([p]) => p).join("|");
/** Larger than any calendar shows, and past what a date can say. */
const FAR = 3_650_000;

const plain = (text: string): string =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[–—−]/g, "-").replace(/[?!=]+/g, " ").replace(/\s+/g, " ").trim();
const indexIn = (list: readonly (readonly string[])[], word: string): number => list.findIndex((w) => w.includes(word));

type Move = { n: number; unit: Unit };
function moved(day: number, move: Move, sign: number): number {
  const n = move.n * sign;
  if (move.unit === "workday") return addWorkdays(day, n);
  if (move.unit === "month" || move.unit === "year") return addMonths(day, n * (move.unit === "year" ? 12 : 1));
  return day + n * (move.unit === "week" ? 7 : 1);
}

/** Read from the start of a text: what was understood and what is left. */
type Read<T> = { value: T; rest: string } | null;

/** "45 dias", "1 mês e 2 dias"; a number alone is of days when `bare`. */
function readMoves(text: string, bare: boolean): Read<Move[]> {
  const moves: Move[] = [];
  let rest = text;
  for (;;) {
    const m = new RegExp(`^(?:(?:e|and|,) ?)?(${COUNT}) ?(${UNIT})(?![a-z])\\.? ?`).exec(rest);
    if (!m || (moves.length === 0 && /^(e|and|,)/.test(rest))) break;
    const unit = UNITS.find(([p]) => new RegExp(`^(?:${p})$`).test(m[2]!))![1];
    moves.push({ n: NUMBERS[m[1]!] ?? Number(m[1]), unit });
    rest = rest.slice(m[0].length);
  }
  if (moves.length > 0) return { value: moves, rest };
  const alone = bare ? /^(\d{1,6})(?![\d/.-]) ?/.exec(text) : null;
  return alone ? { value: [{ n: Number(alone[1]), unit: "day" }], rest: text.slice(alone[0].length) } : null;
}

/** A day named, `after`: the one a day without a year is not before. */
function readDay(text: string, o: CalcOptions, after: number): Read<number> {
  const take = (re: RegExp): RegExpExecArray | null => re.exec(text);
  const left = (m: RegExpExecArray): string => text.slice(m[0].length).trimStart();
  const { y: year } = partsOf(after);
  const next = (month: number, d: number): number | null => {
    // 29 February waits for the year that has it.
    for (let y = year; y < year + 9; y++) { const at = exact(y, month, d); if (at !== null && at >= after) return at; }
    return null;
  };
  const full = (y: string): number => (y.length > 2 ? Number(y) : Number(y) + (Number(y) >= 70 ? 1900 : 2000));
  const found = (day: number | null, m: RegExpExecArray): Read<number> => (day === null ? null : { value: day, rest: left(m) });

  let m = take(/^(hoje|agora|today|now|depois de amanha|(?:the )?day after tomorrow|amanha|tomorrow|anteontem|(?:the )?day before yesterday|ontem|yesterday)(?![a-z])/);
  if (m) {
    const w = m[1]!;
    const by = /^(hoje|agora|today|now)$/.test(w) ? 0 : /depois|after/.test(w) ? 2 : /amanha|tomorrow/.test(w) ? 1 : /anteontem|before/.test(w) ? -2 : -1;
    return found(o.today + by, m);
  }
  m = take(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/);
  if (m) return found(exact(Number(m[1]), Number(m[2]), Number(m[3])), m);
  m = take(/^(?:dia |the )?(\d{1,2})([/.])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?!\d)/) ?? take(/^(\d{1,2})(-)(\d{1,2})-(\d{4})(?!\d)/);
  if (m) {
    const a = Number(m[1]), b = Number(m[3]);
    // Day first in Portuguese, month first in English; the other way when
    // that is no date.
    const [d, mo] = o.lang === "en" ? (a > 12 ? [a, b] : [b, a]) : b > 12 ? [b, a] : [a, b];
    return found(m[4] ? exact(full(m[4]), mo, d) : next(mo, d), m);
  }
  m = take(new RegExp(`^(?:dia |the )?(\\d{1,2})(?:o|st|nd|rd|th)? ?(?:de |of )?(${MONTH})(?![a-z])\\.?(?:,? ?(?:de |of )?(\\d{4}))?(?!\\d)`));
  if (m) { const mo = indexIn(MONTHS, m[2]!) + 1; return found(m[3] ? exact(Number(m[3]), mo, Number(m[1])) : next(mo, Number(m[1])), m); }
  m = take(new RegExp(`^(${MONTH})(?![a-z])\\.? (\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:,? (\\d{4}))?(?!\\d)`));
  if (m) { const mo = indexIn(MONTHS, m[1]!) + 1; return found(m[3] ? exact(Number(m[3]), mo, Number(m[2])) : next(mo, Number(m[2])), m); }
  m = take(new RegExp(`^(${MONTH})(?![a-z])\\.?(?: ?(?:de |of )?(\\d{4}))?(?!\\d)`));
  if (m) { const mo = indexIn(MONTHS, m[1]!) + 1; return found(m[2] ? exact(Number(m[2]), mo, 1) : next(mo, 1), m); }
  m = take(new RegExp(`^(?:(?:n?a|n?o|esta|este|this|on) )?(?:(proxim[ao]|next|ultim[ao]|last) )?(${WEEKDAY})(?![a-z])(?:-feira)?(?: (que vem|passad[ao]))?`));
  if (m) {
    const w = indexIn(DAYS, m[2]!);
    const ahead = (w - weekdayOf(o.today) + 7) % 7;
    if (/^(ultim|last)/.test(m[1] ?? "") || /^passad/.test(m[3] ?? "")) return found(o.today + ahead - 7, m);
    return found(o.today + (ahead === 0 && (m[1] || m[3]) ? 7 : ahead), m);
  }
  m = take(/^(?:o )?(fim|final|end) (?:do |of (?:the )?)?(mes|month|ano|year)(?![a-z])/);
  if (m) { const p = partsOf(o.today); return found(/^(mes|month)$/.test(m[2]!) ? dayOf(p.y, p.m, monthDays(p.y, p.m)) : dayOf(p.y, 11, 31), m); }
  m = take(/^(?:o )?(?:dia|day|the) (\d{1,2})(?:st|nd|rd|th)?(?!\d)/);
  if (m) {
    const at = partsOf(after);
    for (let k = 0; k < 13; k++) {
      const first = dayOf(at.y, at.m + k, 1), p = partsOf(first), day = exact(p.y, p.m + 1, Number(m[1]));
      if (day !== null && day >= after) return found(day, m);
    }
  }
  return null;
}

/** A day with what is added to it or taken away: "25/12 - 10 dias + 1 mês",
 *  "daqui a 45 dias", "2 semanas antes de sexta". */
function readPlace(text: string, o: CalcOptions, after: number): Read<number> {
  let t = text;
  let at: number | null = null;
  const ahead = /^(?:daqui (?:a |ha )?|dentro de |em |in |within )/.exec(t);
  if (ahead) {
    const r = readMoves(t.slice(ahead[0].length), false);
    if (!r) return null;
    return { value: r.value.reduce((d, m) => moved(d, m, 1), o.today), rest: r.rest };
  }
  const since = /^(?:ha|faz) /.exec(t);
  if (since) {
    const r = readMoves(t.slice(since[0].length), false);
    if (!r) return null;
    return { value: r.value.reduce((d, m) => moved(d, m, -1), o.today), rest: r.rest.replace(/^atras ?/, "") };
  }
  const lead = readMoves(t, false);
  if (lead) {
    const ago = /^(atras|ago)(?![a-z]) ?/.exec(lead.rest);
    if (ago) return { value: lead.value.reduce((d, m) => moved(d, m, -1), o.today), rest: lead.rest.slice(ago[0].length) };
    const side = /^(antes|depois|apos|before|after|from) (?:d[aeo] |of )?/.exec(lead.rest);
    if (!side) return null;
    const r = readDay(lead.rest.slice(side[0].length), o, after);
    if (!r) return null;
    const sign = /^(antes|before)$/.test(side[1]!) ? -1 : 1;
    return { value: lead.value.reduce((d, m) => moved(d, m, sign), r.value), rest: r.rest };
  }
  const named = readDay(t, o, after);
  if (named) { at = named.value; t = named.rest; }
  else if (/^[+-]/.test(t)) at = o.today;
  if (at === null) return null;
  for (;;) {
    const sign = /^(\+|-|mais|menos|plus|minus)(?![a-z]) ?/.exec(t);
    if (!sign) break;
    // "10/01 - 25/01" is a stretch between two days, not ten days less.
    const r = readMoves(t.slice(sign[0].length), !readDay(t.slice(sign[0].length), o, at));
    if (!r) break;
    at = r.value.reduce((d, m) => moved(d, m, /^(-|menos|minus)$/.test(sign[1]!) ? -1 : 1), at);
    t = r.rest.trimStart();
  }
  return { value: at, rest: t };
}

/** What the text asks, or null when it is no date Verso reads. */
export function calc(text: string, o: CalcOptions): Answer | null {
  let t = plain(text);
  if (t === "") return null;
  const until = /^(?:(?:quantos dias |quanto tempo |quanto )?(?:faltam? |falta )?(?:quantos dias )?(?:sao )?(?:ate|para|pra|pro)(?: o| a)? |how (?:many days|long)(?: is it)? (?:until|till|to) |(?:days |time )?(?:until|till) |dias ate )/.exec(t);
  const asked = /^(?:quantos dias|quanto tempo|how many days|how long|dias|days)(?: (?:faz|tem|sao|ha|is it|are there))? /.exec(t);
  const near = (a: Answer): Answer | null => {
    const days = a.kind === "day" ? [a.day] : [a.from, a.to];
    return days.every((d) => Math.abs(d) < FAR) ? a : null;
  };
  if (until) {
    const r = readPlace(t.slice(until[0].length), o, o.today);
    return r && r.rest === "" ? near({ kind: "span", from: o.today, to: r.value }) : null;
  }
  if (asked) t = t.slice(asked[0].length);
  const between = /^(?:entre|between|de|desde|from|since) (?:o dia |dia )?/.exec(t);
  const first = readPlace(between ? t.slice(between[0].length) : t, o, o.today);
  if (!first) return null;
  const rest = first.rest.trim();
  if (rest === "") {
    // "Desde 10/01": the last one there was, up to today.
    if (/^(desde|since)/.test(t)) return near({ kind: "span", from: first.value > o.today ? addMonths(first.value, -12) : first.value, to: o.today });
    if (between || asked) return null;
    return near({ kind: "day", day: first.value });
  }
  const to = /^(?:ate|a|e|to|until|till|and|x|\.\.\.?|->|-|:)(?![a-z])(?: o| a)?(?: dia)? ?/.exec(rest);
  if (!to) return null;
  const second = readPlace(rest.slice(to[0].length), o, first.value);
  return second && second.rest.trim() === "" ? near({ kind: "span", from: first.value, to: second.value }) : null;
}
