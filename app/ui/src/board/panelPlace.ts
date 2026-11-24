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
// Where nothing round the token is clear of the other tokens, the buttons
// stay round it, over a neighbour (the maintainer's B3, 2026-11-19), never
// the strip for that.
// No part lies over another (the maintainer's test of 2026-11-18: the pill
// covered "Esconder dos jogadores" whenever the token was smaller than its
// column): the pill clears the columns as well as the token. Nor over a bar
// lying on the pane's top (the table bar, a tool's bar and its hint, "Vendo
// como"): a part that would is put under it, the pill below the token.
// Nor over the plates of names under the tokens (the real round of
// 2026-11-18 on a phone: the pill cut "Ana" to "na", the sheet's button
// touched "Goblin 1 / PV atuais"): a column is moved out past its own
// token's plate, and the pill slides along its token (still over its
// middle), else goes below, to clear the other tokens and their plates.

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
 *  `up` its bottom edge `top` px above the button's bottom. `max` is the
 *  room it has there (its height is held to it, the rest scrolls inside),
 *  never lying under a bar at the foot. */
export type HudMenu = { left: number; top: number; up: boolean; max: number };

export type HudPlace =
  | { mode: "ring"; box: ScreenBox; left: Pt2 | null; right: Pt2 | null; pill: Pt2 | null; menu: HudMenu }
  | { mode: "strip" }
  | { mode: "none" };

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, hi));

/** What the HUD keeps clear of on the stage, in the pane's pixels: its own
 *  token's plate (`own`), the other tokens and their plates (`others`),
 *  and the other tokens it must never lie over (`tokens`, the gate of
 *  2026-11-19: at 50 % its buttons hid the token beside it). */
export type HudAvoid = { own: ScreenBox | null; others: readonly ScreenBox[]; tokens?: readonly ScreenBox[] };

const meets = (a: ScreenBox, b: ScreenBox, m = 0): boolean => a.left < b.left + b.width + m && a.left + a.width + m > b.left && a.top < b.top + b.height + m && a.top + a.height + m > b.top;

/** The HUD's place for a token whose box on screen is `tok`, in a pane
 *  `w` × `h`, clear of `bands` (bars lying on the pane's top, in the pane's
 *  pixels: no part goes over one, nor above it) and, where it can be, of
 *  the plates and tokens in `avoid`. `foot` is the height of the bars lying
 *  on the pane's foot (a phone's tool bar and its sub-rail): the ⋯ menu ends
 *  above them. Every place is in the pane's pixels. */
export function placeHud(tok: ScreenBox, w: number, h: number, s: HudSizes, bands: readonly ScreenBox[] = [], avoid: HudAvoid = { own: null, others: [] }, foot = 0): HudPlace {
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
  const colBox = (x: number, y: number, n: number): ScreenBox => ({ left: x, top: y, width: btn, height: colH(n) });
  let ly = lx !== null ? colY(s.left, lx) : 0;
  let ry = rx !== null ? colY(s.right, rx) : 0;
  if (ly === null || ry === null) return { mode: "strip" };
  // A column that would touch its token's plate (a plate wider than the
  // token, a column taller than it) moves out past the plate, a gap away;
  // else, where it cannot, up above the plate.
  const own = avoid.own;
  if (own) {
    const out = (x: number, y: number, n: number): { x: number; y: number } => {
      const col = { left: x, top: y, width: btn, height: colH(n) };
      if (!meets(col, own, g - 1)) return { x, y };
      const away = x + btn / 2 < cx ? Math.min(x, own.left - g - btn) : Math.max(x, own.left + own.width + g);
      if (fitsX(away)) return { x: away, y: colY(n, away) ?? y };
      const up = own.top - g - colH(n);
      return up >= topAt(x, x + btn) ? { x, y: up } : { x, y };
    };
    if (lx !== null) ({ x: lx, y: ly } = out(lx, ly, s.left));
    if (rx !== null) ({ x: rx, y: ry } = out(rx, ry, s.right));
    // Both pushed past the plate to one place (a phone at a low zoom, near
    // an edge, the left column flipped beside the right one; the merge's
    // loose end of 2026-11-20): the outer one goes a button further out,
    // else to the token's other side, else the strip.
    if (lx !== null && rx !== null && meets(colBox(lx, ly, s.left), colBox(rx, ry, s.right), g - 1)) {
      const onRight = lx + btn / 2 >= cx;
      const outer = onRight ? Math.max(lx, rx) + btn + g : Math.min(lx, rx) - btn - g;
      const across = onRight ? Math.min(leftX, own.left - g - btn) : Math.max(rightX, own.left + own.width + g);
      const to = fitsX(outer) ? outer : fitsX(across) ? across : null;
      if (to === null) return { mode: "strip" };
      const y = colY(s.left, to);
      if (y === null) return { mode: "strip" };
      // The ⋯ column stays put; the left one (the sheet's, the eye) moves.
      [lx, ly] = [to, y];
    }
  }
  // A column over another token goes to the other side, beyond the other
  // column where it now stands (and past its token's plate); where that is
  // no clearer, or would meet the other column, it stays where it was, over
  // the neighbour (the maintainer's B3, 2026-11-19: over a neighbour rather
  // than the strip at the foot). The HUD's own parts never lie over one
  // another (the gate of 2026-11-19 (d): in Jogar the ⋯ went to the left
  // column's first place, which its plate had moved, and covered it).
  const near = (avoid.tokens ?? []).filter((o) => meets(o, { left: tok.left - 400, top: tok.top - 400, width: tok.width + 800, height: tok.height + 800 }));
  const hides = (b: ScreenBox): boolean => near.some((o) => meets(b, o));
  if (near.length > 0) {
    const lHit = lx !== null && hides(colBox(lx, ly, s.left));
    const rHit = rx !== null && hides(colBox(rx, ry, s.right));
    // Each part's place on the other side, clear of its token's plate, the
    // other column and the neighbours; null where there is none.
    const other = (n: number, x0: number, toRight: boolean, keep: ScreenBox | null): { x: number; y: number } | null => {
      let x = x0;
      if (own && meets({ left: x, top: tok.top, width: btn, height: tok.height }, own, g - 1)) x = toRight ? Math.max(x, own.left + own.width + g) : Math.min(x, own.left - g - btn);
      const y = fitsX(x) ? colY(n, x) : null;
      if (y === null) return null;
      const b = colBox(x, y, n);
      if (hides(b) || (keep && meets(b, keep, g - 1)) || (own && meets(b, own, g - 1))) return null;
      return { x, y };
    };
    if (!(lHit && rHit)) {
      if (lHit && lx !== null) {
        const to = other(s.left, rx !== null ? Math.max(rightX, rx + btn + g) : rightX, true, rx !== null ? colBox(rx, ry, s.right) : null);
        if (to) [lx, ly] = [to.x, to.y];
      }
      if (rHit && rx !== null) {
        const to = other(s.right, lx !== null ? Math.min(leftX, lx - btn - g) : leftX, false, lx !== null ? colBox(lx, ly, s.left) : null);
        if (to) [rx, ry] = [to.x, to.y];
      }
    }
  }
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
    // column of two is taller than a small token); else below them all
    // (and below its own plate).
    const spots = (px: number): { above: number | null; below: number | null } => {
      const under = cols.filter((c) => c.left < px + pw && c.left + c.width > px);
      const plate = own && own.left < px + pw && own.left + own.width > px ? [own.top + own.height] : [];
      const upper = Math.min(tok.top, ...under.map((c) => c.top));
      const lower = Math.max(tok.top + tok.height, ...under.map((c) => c.top + c.height), ...plate);
      const top = topAt(px, px + pw);
      const above = upper - g - ph;
      const below = Math.max(lower + g, top);
      return { above: above >= top ? above : null, below: below + ph <= h - inset ? below : null };
    };
    const first = spots(x);
    const y = first.above ?? first.below;
    if (y === null) return { mode: "strip" };
    pill = { x, y };
    // Over another token or its plate: slid along its token (its middle
    // still under the pill), above first, then below; else where it was.
    const clear = (p: ScreenBox): boolean => !avoid.others.some((o) => meets(p, o, 2)) && !hides(p);
    const blocks = [...avoid.others, ...near];
    if (blocks.length > 0 && !clear({ left: x, top: y, width: pw, height: ph })) {
      const m = Math.min(tok.width / 2, 12);
      const xs = [x, ...blocks.flatMap((o) => [o.left - g - pw, o.left + o.width + g])]
        .map((v) => clamp(v, inset, w - inset - pw))
        .filter((v) => v <= cx - m && v + pw >= cx + m)
        .sort((a, b) => Math.abs(a - x) - Math.abs(b - x));
      const found = (["above", "below"] as const)
        .flatMap((side) => xs.map((px) => ({ x: px, y: spots(px)[side] })))
        .find((c): c is Pt2 => c.y !== null && clear({ left: c.x, top: c.y, width: pw, height: ph }));
      // Nowhere clear: where it was, over a neighbour (B3).
      if (found) pill = found;
    }
  }
  const parts: ScreenBox[] = [...cols];
  if (pill && s.pill) parts.push({ left: pill.x, top: pill.y, width: s.pill.width, height: s.pill.height });
  const x0 = Math.min(...parts.map((p) => p.left));
  const y0 = Math.min(...parts.map((p) => p.top));
  const x1 = Math.max(...parts.map((p) => p.left + p.width));
  const y1 = Math.max(...parts.map((p) => p.top + p.height));
  return { mode: "ring", box: { left: x0, top: y0, width: x1 - x0, height: y1 - y0 }, left, right, pill, menu: right ? placeMenu(right, tok, w, h - Math.max(0, foot), btn, colH(s.right)) : { left: btn + g, top: 0, up: false, max: Math.max(MENU_MIN, h - Math.max(0, foot) - 2 * inset) } };
}

/** The ⋯ menu beside its button `at`, away from the token where it fits,
 *  else on the other side; where neither fits (a phone), under the button
 *  (above it near the foot), held inside the pane. */
export function placeMenu(at: Pt2, tok: ScreenBox, w: number, h: number, btn: number, col = btn): HudMenu {
  const g = HUD_GAP;
  const inset = HUD_INSET;
  const { width: mw, height: mh } = HUD_MENU;
  const rightX = at.x + btn + g;
  const leftX = at.x - g - mw;
  const fits = (x: number): boolean => x >= inset && x + mw <= w - inset;
  const away = at.x >= tok.left + tok.width ? [rightX, leftX] : [leftX, rightX];
  const side = away.find(fits);
  // The room below the button's top, and above its bottom, inside the pane.
  const below = (top: number): number => Math.max(MENU_MIN, h - inset - (at.y + top));
  // `col` is the column's height (the ⋯ and the target mark under it): the menu hangs from the column's box, its bottom edge `top` above the column's bottom.
  const above = (top: number): number => Math.max(MENU_MIN, at.y + col - top - inset);
  if (side !== undefined) {
    // Beside: its top at the button's, or its bottom at the button's.
    if (at.y + mh <= h - inset) return { left: side - at.x, top: 0, up: false, max: below(0) };
    if (at.y + col - mh >= inset) return { left: side - at.x, top: 0, up: true, max: above(0) };
    return { left: side - at.x, top: inset - at.y, up: false, max: Math.max(MENU_MIN, h - 2 * inset) };
  }
  const x = clamp(at.x + btn - mw, inset, w - inset - mw);
  // Under the button where it fits, or where there is more room there than above.
  if (at.y + btn + g + mh <= h - inset || h - inset - (at.y + btn + g) >= at.y - g - inset) return { left: x - at.x, top: btn + g, up: false, max: below(btn + g) };
  // Above the ⋯ button, never over it: its bottom edge a gap above the button's top.
  return { left: x - at.x, top: col + g, up: true, max: above(col + g) };
}

/** The least height a ⋯ menu is held to (its first rows still show). */
const MENU_MIN = 120;
