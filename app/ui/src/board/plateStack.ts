// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where each token's plate goes (its name and its bars, tokenPlate.tsx).
// The look stays the decided one — the name and the bar on a plate under
// the token, at one size on the screen, nothing over the portrait — but a
// plate never lies over another token, another plate or a note's pin.
//
// The real-server round of 2026-11-20, F9: two plates side by side read
// "PV atual PV a s 28/28", and a pin covered one. The maintainer's phone
// at the table, 2026-11-22 (poco-1122/40-now.png): Bia one cell above Ana,
// her plate went under her as always — over Ana's token, which lay hidden
// under another player's name and hit points. Plates were kept off one
// another and off the pins, never off the tokens.
//
// So each plate tries, in turn: under its token (where it always was),
// above it, to its right, to its left; then a little further down or up,
// past another plate or a pin, as long as no token is in the way; then
// the same with the name alone, its bars left out; and where even the
// name finds no room, nothing is shown (the token says its name to a
// screen reader all the same). The selected tokens' plates are placed
// first, then the viewer's own tokens' (a player's own character wins
// over her neighbour's), then from the top, left to right.
//
// Pure; the screen's pixels. Light: n plates, t tokens and m pins, at most
// a few dozen places tried per plate, each against n+t+m boxes (a table's
// dozen tokens: well under a tenth of a millisecond), run once per layout
// of the plates, never per frame of a pan.

export type Box = { x: number; y: number; w: number; h: number };
/** A token's disc on the screen: its middle and its radius. */
export type Disc = { cx: number; cy: number; r: number };
/** A plate to place: its token (`tok`, the box of its cell), its size with
 *  its bars (`w` × `h`) and with its name alone (`nw` × `nh`; 0 when it
 *  has no name), and who comes first (`rank`: 0 selected, 1 the viewer's
 *  own, 2 any other). Its usual place is centred under `tok`, `GAP_TOKEN`
 *  below it. */
export type PlateIn = { id: string; tok: Box; w: number; h: number; nw: number; nh: number; rank: number };
/** Where a plate went: moved by (`dx`, `dy`) from its usual place, with
 *  everything (`full`), its name alone (`name`), or not shown (`none`). */
export type Placed = { dx: number; dy: number; fit: "full" | "name" | "none" };

/** The gap between a token and its plate, in pixels. */
export const GAP_TOKEN = 3;
/** The gap kept between two plates, or a plate and a pin. */
const GAP = 1;
/** At most this many steps further down (or up) for one plate. */
const STEPS = 6;

const meets = (a: Box, b: Box, gap = 0): boolean => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
/** Whether a box covers any of a disc (half a pixel of slack for rounding). */
const overDisc = (b: Box, d: Disc): boolean => {
  const dx = Math.max(b.x - d.cx, 0, d.cx - (b.x + b.w));
  const dy = Math.max(b.y - d.cy, 0, d.cy - (b.y + b.h));
  return dx * dx + dy * dy < (d.r - 0.5) * (d.r - 0.5);
};

/** Where every plate goes, by id (one absent: kept where it is, whole). */
export function placePlates(plates: readonly PlateIn[], discs: readonly Disc[], pins: readonly Box[] = []): Map<string, Placed> {
  const order = [...plates].sort((a, b) => a.rank - b.rank || a.tok.y - b.tok.y || a.tok.x - b.tok.x);
  const placed: Box[] = [];
  const out = new Map<string, Placed>();
  const onToken = (r: Box): boolean => discs.some((d) => overDisc(r, d));
  /** The far edge (lowest when `down`, else highest) of the plates and pins `r` meets; null: none. */
  const blocker = (r: Box, down: boolean): number | null => {
    let edge: number | null = null;
    for (const o of [...placed, ...pins]) {
      if (!meets(r, o, GAP)) continue;
      const e = down ? o.y + o.h : o.y;
      edge = edge === null ? e : down ? Math.max(edge, e) : Math.min(edge, e);
    }
    return edge;
  };
  /** A free place for a plate `w` × `h` round the token `t`; null: none. */
  const find = (t: Box, w: number, h: number): Box | null => {
    const cx = t.x + t.w / 2;
    const cy = t.y + t.h / 2;
    const below: Box = { x: cx - w / 2, y: t.y + t.h + GAP_TOKEN, w, h };
    const above: Box = { x: cx - w / 2, y: t.y - GAP_TOKEN - h, w, h };
    const right: Box = { x: t.x + t.w + GAP_TOKEN, y: cy - h / 2, w, h };
    const left: Box = { x: t.x - GAP_TOKEN - w, y: cy - h / 2, w, h };
    for (const r of [below, above, right, left]) if (!onToken(r) && blocker(r, true) === null) return r;
    // Past another plate or a pin, a few steps away, never over a token.
    for (const down of [true, false]) {
      const r = { ...(down ? below : above) };
      for (let i = 0; i < STEPS && !onToken(r); i++) {
        const edge = blocker(r, down);
        if (edge === null) return r;
        r.y = down ? edge + GAP + 0.01 : edge - GAP - h - 0.01;
      }
    }
    return null;
  };
  for (const p of order) {
    const full = find(p.tok, p.w, p.h);
    const name = full || p.nw <= 0 || p.nh <= 0 || (p.nw >= p.w && p.nh >= p.h) ? null : find(p.tok, p.nw, p.nh);
    const at = full ?? name;
    if (!at) {
      out.set(p.id, { dx: 0, dy: 0, fit: "none" });
      continue;
    }
    placed.push(at);
    // Moved from its usual place: its middle under the token's, GAP_TOKEN below it.
    const dx = at.x + at.w / 2 - (p.tok.x + p.tok.w / 2);
    const dy = at.y - (p.tok.y + p.tok.h + GAP_TOKEN);
    if (full && Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) continue;
    out.set(p.id, { dx, dy, fit: full ? "full" : "name" });
  }
  return out;
}
