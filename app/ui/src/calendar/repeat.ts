// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A note that comes back: its `repeat` property, as a person writes it in
// either language ("weekly", "toda semana", "a cada 2 semanas"), and the days
// it falls on. What the window writes is the English form, one for a folder
// that people of two languages share. Pure.

import { addMonths, partsOf } from "./days";

export type Rule = { n: number; unit: "day" | "week" | "month" | "year" };

const plain = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const WORDS: [RegExp, Rule][] = [
  [/^(daily|every day|diario|diaria|diariamente|todo dia|todos os dias)$/, { n: 1, unit: "day" }],
  [/^(weekly|every week|semanal|semanalmente|toda semana|todas as semanas)$/, { n: 1, unit: "week" }],
  [/^(biweekly|fortnightly|every other week|quinzenal|quinzenalmente)$/, { n: 2, unit: "week" }],
  [/^(monthly|every month|mensal|mensalmente|todo mes|todos os meses)$/, { n: 1, unit: "month" }],
  [/^(yearly|annual|annually|every year|anual|anualmente|todo ano|todos os anos)$/, { n: 1, unit: "year" }],
];

export function parseRule(text: string): Rule | null {
  const t = plain(text).replace(/\s+/g, " ");
  const word = WORDS.find(([re]) => re.test(t));
  if (word) return { ...word[1] };
  const m = /^(?:every |a cada |cada )?(\d{1,3}) (days?|dias?|weeks?|semanas?|months?|mes|meses|years?|anos?)$/.exec(t);
  if (!m || Number(m[1]) === 0) return null;
  const u = m[2]!;
  return { n: Number(m[1]), unit: /^d/.test(u) ? "day" : /^(w|s)/.test(u) ? "week" : /^m/.test(u) ? "month" : "year" };
}

export function writeRule(r: Rule): string {
  if (r.n === 1) return { day: "daily", week: "weekly", month: "monthly", year: "yearly" }[r.unit];
  return `every ${r.n} ${r.unit}s`;
}

const nth = (start: number, r: Rule, k: number): number =>
  r.unit === "day" ? start + k * r.n : r.unit === "week" ? start + k * r.n * 7 : addMonths(start, k * r.n * (r.unit === "year" ? 12 : 1));

/** The first days it falls on from `from` to `to`, both counted: each from
 *  the first one, so the 31st comes back after a February. */
export function daysOf(start: number, rule: Rule, until: number | null, except: ReadonlySet<number>, from: number, to: number): number[] {
  const last = until === null ? to : Math.min(to, until);
  const out: number[] = [];
  if (last < start || last < from) return out;
  // Near the first one asked, at once; never before it.
  const { y, m } = partsOf(Math.max(from, start)), s = partsOf(start);
  const jump = rule.unit === "day" ? (from - start) / rule.n : rule.unit === "week" ? (from - start) / (7 * rule.n) : ((y - s.y) * 12 + m - s.m) / (rule.n * (rule.unit === "year" ? 12 : 1));
  for (let k = Math.max(0, Math.floor(jump) - 1); ; k++) {
    const day = nth(start, rule, k);
    if (day > last) return out;
    if (day >= from && !except.has(day)) out.push(day);
  }
}
