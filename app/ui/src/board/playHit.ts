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

/** Under this many screen pixels across a token its name plate is not
 *  drawn (it would cover the token); from 20 px a 64 px cell at the
 *  board's 50 % still says whose token it is (the gate's D4). */
export const PLATE_FROM = 20;
/** Under this many screen pixels across a token the plate says the name
 *  only; the bar shows from here, or on the token selected. */
export const BAR_FROM = 34;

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
/** Whether its plate carries the bar too. */
export const barShown = (side: number, zoom: number, selected: boolean): boolean => selected || side * zoom >= BAR_FROM;

/** A door's button for the pointer: its middle, in board units. */
export type HitDoor = { scene: string; wall: string; x: number; y: number };

/** A round target's reach for the pointer, in board units at `zoom`: its
 *  own `least` px of radius, never under half of MIN_HIT (44 px across
 *  with a finger at any zoom: doors here, teleport points in their editor). */
export const hitReach = (zoom: number, touch: boolean, least: number): number => Math.max(least, (touch ? MIN_HIT.touch : MIN_HIT.mouse) / 2) / zoom;

/** The door a press at (x, y) hits, at `zoom`: within its button's radius
 *  — never under 11 px, and 14 px with a mouse, 22 px with a finger — the
 *  nearest middle winning; null: none. The stage asks this only after no
 *  token was hit (a token always wins over a door: the gate's D1, where a
 *  tap on a monster on a phone opened a door for the players). */
export function hitDoor(doors: readonly HitDoor[], x: number, y: number, zoom: number, touch: boolean): HitDoor | null {
  if (!(zoom > 0)) return null;
  const r = hitReach(zoom, touch, 11);
  let best: HitDoor | null = null;
  let near = Infinity;
  for (const d of doors) {
    const dist = Math.hypot(x - d.x, y - d.y);
    if (dist <= r && dist < near) {
      near = dist;
      best = d;
    }
  }
  return best;
}

/** What a press in Play hits, in its priority: a token, a door, the map. */
export function hitPlay(tokens: readonly HitToken[], doors: readonly HitDoor[], x: number, y: number, zoom: number, touch: boolean): { token: string } | { door: HitDoor } | null {
  const t = hitToken(tokens, x, y, zoom, touch);
  if (t) return { token: t };
  const d = hitDoor(doors, x, y, zoom, touch);
  return d ? { door: d } : null;
}

/** A door button's diameter on screen (px): 0.4 of a cell at the view's
 *  zoom, so it keeps its size relative to the map (it grows as the view
 *  zooms in, shrinks as it zooms out, as in every VTT); no upper bound,
 *  and a floor of 12 px so that it stays seen when far out. A finger needs
 *  no bigger drawing: it is answered 44 px across (`hitDoor`). */
export const doorSide = (cell: number, zoom: number): number => Math.round(Math.max(12, 0.4 * cell * zoom));

/** The radius on screen (px) of a round editor icon (a light, a sound, a
 *  teleport point) of nominal `radius` at `zoom`: it keeps its size
 *  relative to the map, with a floor of 7 px so that it never vanishes. */
export const iconPx = (radius: number, zoom: number): number => Math.max(7, radius * zoom);

/** How far a press travels before it is a drag and not a click (px). */
export const DRAG_FROM = 4;

/** Two presses this close in time and place are a double click (ms, px). */
export const DOUBLE = { ms: 380, px: 10 } as const;
