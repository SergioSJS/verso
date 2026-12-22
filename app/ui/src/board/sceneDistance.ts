// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The distance a cell counts, as typed in the scene's dialog: a comma or a
// point (`1,5` as pt-BR writes it, `1.5`), and an emptied field or a number
// half typed (`1,`) left to the person until it reads (Atlas bug hunt
// 2026-12-03: a `type=number` field gave WebKit's empty value for `1,5`,
// read as 0, and React put "0" back into the field at once).

import { numberText } from "./scene";

/** The distance `raw` reads, or null while it does not (empty, a sign alone, words). */
export function distanceOf(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  if (!/^\d*\.?\d*$/.test(s) || !/\d/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** The number `raw` reads within the bounds (both served), or null. */
export function within(raw: string, min: number, max: number): number | null {
  const n = distanceOf(raw);
  return n !== null && n > 0 && n >= min && n <= max ? n : null;
}

/** What a field says of what does not serve: while it is typed, and once
 *  left (`kept`: the value it went back to). */
export function badNumber(lang: string, raw: string, min: number, max: number, kept?: string): string {
  const pt = lang.toLowerCase().startsWith("pt");
  const t = (n: number): string => numberText(n, lang);
  const wants = min > 0 && Number.isFinite(max) ? (pt ? `um número de ${t(min)} a ${t(max)}` : `a number from ${t(min)} to ${t(max)}`) : pt ? "um número acima de zero" : "a number above zero";
  if (kept === undefined) return pt ? `Escreva ${wants}.` : `Write ${wants}.`;
  const what = raw.trim() === "" ? (pt ? "Vazio não serve" : "Empty does not do") : pt ? `“${raw.trim()}” não serve` : `“${raw.trim()}” does not do`;
  return pt ? `${what}: ficou ${kept}. Escreva ${wants}.` : `${what}: kept ${kept}. Write ${wants}.`;
}
