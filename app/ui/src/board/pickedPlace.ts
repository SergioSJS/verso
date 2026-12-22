// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where the menu of a picked thing stands (pickedMenu.tsx): beside it, on
// the side where it fits and covers no token, inside the room its layer
// leaves (`balloonRoom`). Pure, in the layer's pixels.

export type Rect = { x: number; y: number; w: number; h: number };
/** The room a menu may take: `lo`/`hi` its top and foot. */
export type Room = { lo: number; hi: number; left: number; right: number };
export type Side = "right" | "left" | "under" | "over";

/** Beside a point or an upright wall; then a wall that lies. */
export const UPRIGHT: readonly Side[] = ["right", "left", "under", "over"];
export const LYING: readonly Side[] = ["under", "over", "right", "left"];

const GAP = 12;
const between = (v: number, min: number, max: number): number => Math.max(min, Math.min(v, Math.max(min, max)));
const shared = (a: Rect, b: Rect): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** The smallest box round both. */
export function around(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/** The menu's corner. `at` is never covered while a side has room for the
 *  menu; of those sides the first that covers no token, else the one that
 *  covers the least. With no side free (a phone zoomed in), the place in
 *  the room that hides the least of `at`. */
export function placeBeside(size: { w: number; h: number }, room: Room, at: Rect, tokens: readonly Rect[], sides: readonly Side[] = UPRIGHT): { x: number; y: number; side: Side } {
  const cx = at.x + at.w / 2;
  const cy = at.y + at.h / 2;
  let best: { x: number; y: number; side: Side } | null = null;
  let least = Infinity;
  for (const side of sides) {
    const x = side === "right" ? at.x + at.w + GAP : side === "left" ? at.x - GAP - size.w : cx - size.w / 2;
    const y = side === "under" ? at.y + at.h + GAP : side === "over" ? at.y - GAP - size.h : cy - size.h / 2;
    const p = { x: between(x, room.left, room.right - size.w), y: between(y, room.lo, room.hi - size.h), side };
    const box = { x: p.x, y: p.y, w: size.w, h: size.h };
    // What it hides of the thing itself weighs over any token.
    const cost = shared(box, at) * 1e6 + tokens.reduce((n, t) => n + shared(box, t), 0);
    if (cost < least) {
      least = cost;
      best = p;
    }
  }
  return best ?? { x: room.left, y: room.lo, side: "right" };
}
