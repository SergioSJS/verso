// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's name on the map (the maintainer's decision of 2026-11-24, ADR
// 0121's revision of that day): a token is pure, as Foundry draws one —
// nothing of it outside its own square, no plate under it, no bar at rest
// (its bars are in its HUD, tokenPanel.tsx). Its name is optional (the game
// master's "Mostrar o nome no token", `verso.token.label`) and, when shown,
// is written INSIDE the token, on a strip along the foot of its box: the
// name over a scrim of the theme's paper, cut with an ellipsis to the
// token's width, its size a share of the token's side so that it scales
// with the map, never under a readable floor; a token too small on the
// screen to hold the strip shows none. Who may read which name is not
// decided here (token.ts `labelsOf`: what this viewer was served).
//
// Pure: drawn on the table's canvas (tokenDraw.ts) and laid out in the
// token's card from the same numbers (token.css `.board-token-name`).

/** Under this many screen pixels across a token its name is not written. */
export const NAME_FROM = 30;
/** The name's least size on the screen (px). */
export const NAME_FLOOR = 9;
/** The name's size as a share of the token's side on the screen. */
export const NAME_SHARE = 0.14;
/** The strip's height, and its padding at each end, in the name's size. */
export const STRIP_LINE = 1.3;
export const STRIP_PAD = 0.4;

/** The least size, in cells, of a token that writes its name (the decision
 *  of 2026-11-26): a token of a quarter of a cell never does — wherever its
 *  strip would be legible it would cover a third of the token, and nothing
 *  of a token is drawn outside its square to hold it. Its name stays in its
 *  HUD and its accessible name. */
export const NAME_LEAST_CELLS = 0.5;

/** Whether a token of `cells` cells, `side` screen pixels across, writes
 *  its name inside it. */
export function namesInside(cells: number, side: number): boolean {
  return cells >= NAME_LEAST_CELLS && side >= NAME_FROM;
}

/** The strip a token `side` screen pixels across writes its name on: the
 *  name's size, the strip's height and its padding, in screen pixels;
 *  null where the token is too small to hold one. */
export function nameStrip(side: number): { font: number; height: number; pad: number } | null {
  if (!(side >= NAME_FROM)) return null;
  const font = Math.max(NAME_FLOOR, side * NAME_SHARE);
  return { font, height: font * STRIP_LINE, pad: font * STRIP_PAD };
}

/** `name` cut to `width` (as `measure` reads a text's width), with an
 *  ellipsis; "" where not even one letter and the ellipsis fit. */
export function fitName(name: string, width: number, measure: (text: string) => number): string {
  const whole = name.trim();
  if (whole === "" || measure(whole) <= width) return whole;
  const chars = Array.from(whole);
  let lo = 0;
  let hi = chars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (measure(`${chars.slice(0, mid).join("").trimEnd()}…`) <= width) lo = mid;
    else hi = mid - 1;
  }
  return lo === 0 ? "" : `${chars.slice(0, lo).join("").trimEnd()}…`;
}

/** The strip's box inside a token's box `b` (any unit, the strip's in the
 *  same), for a name `text` units wide: centred on the box's foot, never
 *  wider than the box. */
export function stripBox(b: { x: number; y: number; w: number; h: number }, text: number, s: { height: number; pad: number }): { x: number; y: number; w: number; h: number } {
  const w = Math.min(b.w, text + 2 * s.pad);
  const h = Math.min(b.h, s.height);
  return { x: b.x + (b.w - w) / 2, y: b.y + b.h - h, w, h };
}
