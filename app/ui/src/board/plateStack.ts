// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The tokens' plates never over one another, nor over a note's pin (the
// real-server round of 2026-11-20, F9: two plates side by side read "PV
// atual PV a s 28/28", and a pin covered one). The look stays the decided
// one — the name and the bar on a plate under the token, at one size on
// the screen, nothing over the portrait — and a plate that would cover
// another, or a pin, goes down just below it: the selected tokens' first,
// then from the top, left to right. Pure; the screen's pixels.
//
// Light: n plates in the view and m pins, at most n·(n+m) tests of two
// boxes per placement, each pass ending as soon as a plate is clear (a
// table's dozen tokens: well under a tenth of a millisecond), run once per
// layout of the plates, never per frame of a pan.

export type PlateBox = { id: string; x: number; y: number; w: number; h: number; first: boolean };
export type Box = { x: number; y: number; w: number; h: number };

/** The gap kept between two plates, in pixels. */
const GAP = 1;
/** At most this many steps down for one plate (a crowd ends somewhere). */
const STEPS = 24;

const meets = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;

/** How far down each plate goes (pixels; absent: not at all). */
export function stackPlates(plates: readonly PlateBox[], pins: readonly Box[] = []): Map<string, number> {
  const order = [...plates].sort((a, b) => Number(b.first) - Number(a.first) || a.y - b.y || a.x - b.x);
  const placed: Box[] = [];
  const out = new Map<string, number>();
  for (const p of order) {
    const r: Box = { x: p.x, y: p.y, w: p.w, h: p.h };
    for (let i = 0; i < STEPS; i++) {
      let below = -Infinity;
      for (const o of placed) if (meets(r, o)) below = Math.max(below, o.y + o.h + GAP);
      for (const o of pins) if (meets(r, o)) below = Math.max(below, o.y + o.h + GAP);
      if (below === -Infinity) break;
      r.y = below;
    }
    placed.push(r);
    if (r.y !== p.y) out.set(p.id, r.y - p.y);
  }
  return out;
}
