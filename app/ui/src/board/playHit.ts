// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a press in the play view hits (ADR 0121 P0-3), with no DOM: in the
// play view only game objects answer the pointer, and a token is never
// smaller to the pointer than 28 px with a mouse and 44 px with a finger,
// whatever the zoom. Where two padded tokens overlap, the nearest centre
// wins; a press farther than every padded token is the map's.

export type HitToken = { id: string; x: number; y: number; width: number; height: number };

/** The least size of a token to the pointer, in screen pixels. */
export const MIN_HIT = { mouse: 28, touch: 44 } as const;

/** Under this many screen pixels across a token, its name plate and bar
 *  are not drawn (they would cover the token and collide). */
export const PLATE_FROM = 34;

/** The token a press at (x, y) in board units hits, at `zoom`; null: the map. */
export function hitToken(tokens: readonly HitToken[], x: number, y: number, zoom: number, touch: boolean): string | null {
  if (!(zoom > 0)) return null;
  const least = (touch ? MIN_HIT.touch : MIN_HIT.mouse) / 2 / zoom;
  let best: string | null = null;
  let near = Infinity;
  for (const t of tokens) {
    const cx = t.x + t.width / 2;
    const cy = t.y + t.height / 2;
    const r = Math.max(Math.min(t.width, t.height) / 2, least);
    const d = Math.hypot(x - cx, y - cy);
    // Later tokens lie on top: an equal distance goes to the one above.
    if (d <= r && d <= near) {
      near = d;
      best = t.id;
    }
  }
  return best;
}

/** Whether a token `side` units across shows its plate at `zoom`. */
export const plateShown = (side: number, zoom: number): boolean => side * zoom >= PLATE_FROM;

/** How far a press travels before it is a drag and not a click (px). */
export const DRAG_FROM = 4;

/** Two presses this close in time and place are a double click (ms, px). */
export const DOUBLE = { ms: 380, px: 10 } as const;
