// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The distance a cell counts, as typed in the scene's dialog: a comma or a
// point (`1,5` as pt-BR writes it, `1.5`), and an emptied field or a number
// half typed (`1,`) left to the person until it reads (Atlas bug hunt
// 2026-12-03: a `type=number` field gave WebKit's empty value for `1,5`,
// read as 0, and React put "0" back into the field at once).

/** The distance `raw` reads, or null while it does not (empty, a sign alone, words). */
export function distanceOf(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  if (!/^\d*\.?\d*$/.test(s) || !/\d/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
