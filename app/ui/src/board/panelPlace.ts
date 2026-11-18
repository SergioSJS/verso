// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where a selected token's HUD goes (the maintainer, 2026-11-18: "quando
// clica no token aparecem botões flutuantes em volta"; the card it replaced
// covered the map), on the board as in Play, with no DOM: a column of round
// buttons on each side of the token, centred on it, and its hit points as a
// small pill above it (below when there is no room above). Nothing covers
// the token. Near a side of the pane a column goes to the other side, beside
// the first; where the ring cannot be kept inside the pane at all (a token
// bigger than the pane, a phone at a high zoom) the HUD is one slim strip at
// the pane's foot; with the token out of the pane, it is not drawn.
// No part lies over another (the maintainer's test of 2026-11-18: the pill
// covered "Esconder dos jogadores" whenever the token was smaller than its
// column): the pill clears the columns as well as the token. Nor over a bar
// lying on the pane's top (the table bar, a tool's bar and its hint, "Vendo
// como"): a part that would is put under it, the pill below the token.

/** A token's box on the screen, in the pane's pixels. */
export type ScreenBox = { left: number; top: number; width: number; height: number };
export type Pt2 = { x: number; y: number };

/** What the HUD holds: the button's side (32 px, 44 px for a finger), the
 *  buttons of each column, the pill's size (none without a bar). */
export type HudSizes = { btn: number; left: number; right: number; pill: { width: number; height: number } | null };

/** The gap between the token and a button, and between two buttons. */
export const HUD_GAP = 6;
/** Kept this far inside the pane. */
export const HUD_INSET = 8;
/** The ⋯ menu's room (its width is the CSS's 14rem; its height a fair
 *  guess, 5 to 7 rows): opened where it fits. */
export const HUD_MENU = { width: 224, height: 300 } as const;

/** The ⋯ menu's place from its button's top left corner: `top`, or with
 *  `up` its bottom edge `top` px above the button's bottom. */
export type HudMenu = { left: number; top: number; up: boolean };

export type HudPlace =
  | { mode: "ring"; box: ScreenBox; left: Pt2 | null; right: Pt2 | null; pill: Pt2 | null; menu: HudMenu }
  | { mode: "strip" }
  | { mode: "none" };

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, hi));

/** The HUD's place for a token whose box on screen is `tok`, in a pane
 *  `w` × `h`, clear of `bands` (bars lying on the pane's top, in the pane's
 *  pixels: no part goes over one, nor above it). Every place is in the
 *  pane's pixels. */
export function placeHud(tok: ScreenBox, w: number, h: number, s: HudSizes, bands: readonly ScreenBox[] = []): HudPlace {
  const { btn } = s;
  const g = HUD_GAP;
  const inset = HUD_INSET;
  if (s.left === 0 && s.right === 0 && !s.pill) return { mode: "none" };
  // The token out of the pane: nothing to stand round.
  if (w <= 0 || h <= 0 || tok.left >= w || tok.top >= h || tok.left + tok.width <= 0 || tok.top + tok.height <= 0) return { mode: "none" };
  const colH = (n: number): number => n * btn + Math.max(0, n - 1) * g;
  /** The highest a part spanning x0..x1 may go: under every bar over it. */
  const topAt = (x0: number, x1: number): number => bands.reduce((t, b) => (b.left < x1 && b.left + b.width > x0 ? Math.max(t, b.top + b.height + g) : t), inset);
  const cy = tok.top + tok.height / 2;
  const cx = tok.left + tok.width / 2;
  const leftX = tok.left - g - btn;
  const rightX = tok.left + tok.width + g;
  const fitsX = (x: number): boolean => x >= inset && x + btn <= w - inset;
  let lx: number | null = null;
  let rx: number | null = null;
  if (s.left > 0) {
    const flipped = rightX + (s.right > 0 ? btn + g : 0);
    if (fitsX(leftX)) lx = leftX;
    else if (fitsX(flipped)) lx = flipped;
    else return { mode: "strip" };
  }
  if (s.right > 0) {
    const flipped = leftX - (lx === leftX ? btn + g : 0);
    if (fitsX(rightX)) rx = rightX;
    else if (fitsX(flipped)) rx = flipped;
    else return { mode: "strip" };
  }
  const colY = (n: number, x: number): number | null => {
    const ch = colH(n);
    const top = topAt(x, x + btn);
    if (ch > h - inset - top) return null;
    return clamp(cy - ch / 2, top, h - inset - ch);
  };
  const ly = lx !== null ? colY(s.left, lx) : 0;
  const ry = rx !== null ? colY(s.right, rx) : 0;
  if (ly === null || ry === null) return { mode: "strip" };
  const left = lx !== null ? { x: lx, y: ly } : null;
  const right = rx !== null ? { x: rx, y: ry } : null;
  const cols: ScreenBox[] = [];
  if (left) cols.push({ left: left.x, top: left.y, width: btn, height: colH(s.left) });
  if (right) cols.push({ left: right.x, top: right.y, width: btn, height: colH(s.right) });
  let pill: Pt2 | null = null;
  if (s.pill) {
    const pw = s.pill.width;
    const ph = s.pill.height;
    if (pw > w - 2 * inset) return { mode: "strip" };
    const x = clamp(cx - pw / 2, inset, w - inset - pw);
    // Above the token and above every column under the pill's span (a
    // column of two is taller than a small token); else below them all.
    const under = cols.filter((c) => c.left < x + pw && c.left + c.width > x);
    const upper = Math.min(tok.top, ...under.map((c) => c.top));
    const lower = Math.max(tok.top + tok.height, ...under.map((c) => c.top + c.height));
    const top = topAt(x, x + pw);
    const above = upper - g - ph;
    const below = Math.max(lower + g, top);
    const y = above >= top ? above : below + ph <= h - inset ? below : null;
    if (y === null) return { mode: "strip" };
    pill = { x, y };
  }
  const parts: ScreenBox[] = [...cols];
  if (pill && s.pill) parts.push({ left: pill.x, top: pill.y, width: s.pill.width, height: s.pill.height });
  const x0 = Math.min(...parts.map((p) => p.left));
  const y0 = Math.min(...parts.map((p) => p.top));
  const x1 = Math.max(...parts.map((p) => p.left + p.width));
  const y1 = Math.max(...parts.map((p) => p.top + p.height));
  return { mode: "ring", box: { left: x0, top: y0, width: x1 - x0, height: y1 - y0 }, left, right, pill, menu: right ? placeMenu(right, tok, w, h, btn) : { left: btn + g, top: 0, up: false } };
}

/** The ⋯ menu beside its button `at`, away from the token where it fits,
 *  else on the other side; where neither fits (a phone), under the button
 *  (over it near the foot), held inside the pane. */
export function placeMenu(at: Pt2, tok: ScreenBox, w: number, h: number, btn: number): HudMenu {
  const g = HUD_GAP;
  const inset = HUD_INSET;
  const { width: mw, height: mh } = HUD_MENU;
  const rightX = at.x + btn + g;
  const leftX = at.x - g - mw;
  const fits = (x: number): boolean => x >= inset && x + mw <= w - inset;
  const away = at.x >= tok.left + tok.width ? [rightX, leftX] : [leftX, rightX];
  const side = away.find(fits);
  if (side !== undefined) {
    // Beside: its top at the button's, or its bottom at the button's.
    if (at.y + mh <= h - inset) return { left: side - at.x, top: 0, up: false };
    if (at.y + btn - mh >= inset) return { left: side - at.x, top: 0, up: true };
    return { left: side - at.x, top: inset - at.y, up: false };
  }
  const x = clamp(at.x + btn - mw, inset, w - inset - mw);
  if (at.y + btn + g + mh <= h - inset) return { left: x - at.x, top: btn + g, up: false };
  return { left: x - at.x, top: g, up: true };
}
