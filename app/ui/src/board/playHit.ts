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

/** The tokens a press at (x, y) means, the one it takes first: what
 *  `hitToken` hits, and those that stand at the same place (their middles
 *  within a quarter of the smaller side: two in one cell, a figure in the
 *  middle of a 3 × 3 creature), which no point of the cell reaches. Those
 *  `first` says (the ones this person moves) come before the others, then
 *  the ones above (2026-12-23: a player's own token under an orc's was
 *  "not hers", and a token dropped on another could not be taken back). */
export function hitPile(tokens: readonly HitToken[], x: number, y: number, zoom: number, touch: boolean, first: (id: string) => boolean = () => false): string[] {
  const top = hitToken(tokens, x, y, zoom, touch);
  const t = top === null ? undefined : tokens.find((k) => k.id === top);
  if (!t) return [];
  const side = (k: HitToken): number => Math.min(k.width, k.height);
  const least = (touch ? MIN_HIT.touch : MIN_HIT.mouse) / 2 / zoom;
  // And each under the pointer itself: a press on a large creature's rim is
  // never the figure's in its middle.
  const near = (k: HitToken): boolean =>
    Math.hypot(k.x + k.width / 2 - t.x - t.width / 2, k.y + k.height / 2 - t.y - t.height / 2) <= Math.min(side(k), side(t)) / 4 &&
    Math.hypot(x - k.x - k.width / 2, y - k.y - k.height / 2) <= Math.max(side(k) / 2, least);
  const pile = tokens.filter((k) => k.id === t.id || near(k)).map((k) => k.id).reverse();
  // The one hit leads; the rest follow from the top down.
  pile.splice(pile.indexOf(t.id), 1);
  pile.unshift(t.id);
  return [...pile.filter(first), ...pile.filter((id) => !first(id))];
}

/** Which of `pile` a press takes: with Shift one not selected yet, of those
 *  this person moves (`mine`) when there is any, so that her own token is
 *  let go of rather than an orc's refused; else the one already selected (it
 *  is dragged, not the one over it), or the first. */
export function pileTakes(pile: readonly string[], selected: readonly string[], shift: boolean, mine: (id: string) => boolean = () => true): string | null {
  if (!shift) return pile.find((id) => selected.includes(id)) ?? pile[0] ?? null;
  const own = pile.filter(mine);
  const of = own.length > 0 ? own : pile;
  return of.find((id) => !selected.includes(id)) ?? of[0] ?? null;
}

/** The one of `pile` after `id`, or null after the last. */
export const pileNext = (pile: readonly string[], id: string): string | null => pile[pile.indexOf(id) + 1] ?? null;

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
