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
// Nor over the other tokens round it (the gate of 2026-11-19: at 50 % its
// buttons hid the token beside it): a column goes to the other side, and
// the pill slides along its token (still over its middle), else goes
// below. A token is pure at rest (2026-11-24): no plate under it to clear.

/** A token's box on the screen, in the pane's pixels. */
export type ScreenBox = { left: number; top: number; width: number; height: number };
export type Pt2 = { x: number; y: number };

/** What the HUD holds: the button's side (32 px, 44 px for a finger), the
 *  buttons of each column, the pill's size (none without a bar) and, where
 *  it can be made narrower (its name cut short, its bars' labels away), its
 *  `narrow` width: taken in a crowd, where the whole pill covers a
 *  neighbour. `menu` is how wide the ⋯ menu is drawn. */
export type HudSizes = { btn: number; left: number; right: number; pill: { width: number; height: number; narrow?: number } | null; menu?: number };

/** The gap between the token and a button, and between two buttons. */
export const HUD_GAP = 6;
/** Between a finger's buttons (44 px): 8 px, as token.css's own gap. */
export const hudGap = (btn: number): number => (btn >= 44 ? 8 : HUD_GAP);
/** Kept this far inside the pane. */
export const HUD_INSET = 8;
/** The ⋯ menu's room (its width where none was measured, its height a fair
 *  guess, 5 to 7 rows): opened where it fits. */
export const HUD_MENU = { width: 224, height: 300 } as const;

/** The ⋯ menu's place from its button's top left corner: `top`, or with
 *  `up` its bottom edge `top` px above the button's bottom. `max` is the
 *  room it has there (its height is held to it, the rest scrolls inside),
 *  never lying under a bar at the foot. */
export type HudMenu = { left: number; top: number; up: boolean; max: number };

export type HudPlace =
  | { mode: "ring"; box: ScreenBox; left: Pt2 | null; right: Pt2 | null; pill: Pt2 | null; narrow: boolean; menu: HudMenu }
  | { mode: "strip" }
  | { mode: "none" };

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, hi));

/** What the HUD keeps clear of on the stage, in the pane's pixels: the
 *  other tokens it must never lie over where it can be helped (the gate of
 *  2026-11-19: at 50 % its buttons hid the token beside it), and the
 *  columns standing at the pane's right (the modes' rail and its tools),
 *  which are drawn over it: beside one the pane ends where it begins (on
 *  the iPad the ⋯ menu's right third was behind the rail, 2026-12-23). */
export type HudAvoid = { tokens?: readonly ScreenBox[]; sides?: readonly ScreenBox[] };

/** The area of `a` lying over `b`. */
const cover = (a: ScreenBox, b: ScreenBox): number => Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
/** The step of the pill's slide along its token, in px. */
const SLIDE = 8;

const meets = (a: ScreenBox, b: ScreenBox, m = 0): boolean => a.left < b.left + b.width + m && a.left + a.width + m > b.left && a.top < b.top + b.height + m && a.top + a.height + m > b.top;

/** The HUD's place for a token whose box on screen is `tok`, in a pane
 *  `w` × `h`, clear of `bands` (bars lying on the pane's top, in the pane's
 *  pixels: no part goes over one, nor above it) and, where it can be, of
 *  the tokens in `avoid`. `foot` is the height of the bars lying
 *  on the pane's foot (a phone's tool bar and its sub-rail): the ⋯ menu ends
 *  above them. Every place is in the pane's pixels. */
export function placeHud(tok: ScreenBox, w: number, h: number, s: HudSizes, bands: readonly ScreenBox[] = [], avoid: HudAvoid = {}, foot = 0): HudPlace {
  const { btn } = s;
  const g = hudGap(btn);
  const inset = HUD_INSET;
  if (s.left === 0 && s.right === 0 && !s.pill) return { mode: "none" };
  // The token out of the pane: nothing to stand round.
  if (w <= 0 || h <= 0 || tok.left >= w || tok.top >= h || tok.left + tok.width <= 0 || tok.top + tok.height <= 0) return { mode: "none" };
  const colH = (n: number): number => n * btn + Math.max(0, n - 1) * g;
  const pane = w;
  const reach = Math.max(tok.height, colH(s.left), colH(s.right)) / 2 + 2 * g + (s.pill?.height ?? btn);
  w = rightEnd(avoid.sides, tok.top + tok.height / 2 - reach, tok.top + tok.height / 2 + reach, pane);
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
  // A column over another token goes to the other side, beyond the other
  // column where it now stands; where that is no clearer, or would meet the
  // other column, it stays where it was, over the neighbour (the
  // maintainer's B3, 2026-11-19: over a neighbour rather than the strip at
  // the foot). The HUD's own parts never lie over one another (the gate of
  // 2026-11-19 (d): in Jogar the ⋯ covered the left column's first place).
  const near = (avoid.tokens ?? []).filter((o) => meets(o, { left: tok.left - 400, top: tok.top - 400, width: tok.width + 800, height: tok.height + 800 }));
  const hides = (b: ScreenBox): boolean => near.some((o) => meets(b, o));
  if (near.length > 0) {
    const lHit = lx !== null && hides(colBox(lx, ly, s.left));
    const rHit = rx !== null && hides(colBox(rx, ry, s.right));
    // Each part's place on the other side, clear of the other column and
    // the neighbours; null where there is none.
    const other = (n: number, x: number, keep: ScreenBox | null): { x: number; y: number } | null => {
      const y = fitsX(x) ? colY(n, x) : null;
      if (y === null) return null;
      const b = colBox(x, y, n);
      if (hides(b) || (keep && meets(b, keep, g - 1))) return null;
      return { x, y };
    };
    if (!(lHit && rHit)) {
      if (lHit && lx !== null) {
        const to = other(s.left, rx !== null ? Math.max(rightX, rx + btn + g) : rightX, rx !== null ? colBox(rx, ry, s.right) : null);
        if (to) [lx, ly] = [to.x, to.y];
      }
      if (rHit && rx !== null) {
        const to = other(s.right, lx !== null ? Math.min(leftX, lx - btn - g) : leftX, lx !== null ? colBox(lx, ly, s.left) : null);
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
  let narrow = false;
  if (s.pill) {
    const pw = s.pill.width;
    const ph = s.pill.height;
    if (pw > w - 2 * inset) return { mode: "strip" };
    const x = clamp(cx - pw / 2, inset, w - inset - pw);
    // Above the token and above every column under the pill's span (a
    // column of two is taller than a small token); else below them all.
    const spots = (px: number, cw: number): { above: number | null; below: number | null } => {
      const under = cols.filter((c) => c.left < px + cw && c.left + c.width > px);
      const upper = Math.min(tok.top, ...under.map((c) => c.top));
      const lower = Math.max(tok.top + tok.height, ...under.map((c) => c.top + c.height));
      const top = topAt(px, px + cw);
      const above = upper - g - ph;
      const below = Math.max(lower + g, top);
      return { above: above >= top ? above : null, below: below + ph <= h - inset ? below : null };
    };
    const first = spots(x, pw);
    const y = first.above ?? first.below;
    if (y === null) return { mode: "strip" };
    pill = { x, y };
    // Over another token (the crowd of 2026-11-24: the pill with the name
    // and the stepper is wide): the clear spot nearest the first, above
    // then below, slid along its token (still over its span by `m`), the
    // whole pill first, then the narrow one; where none is clear, the spot
    // that covers the least of the others — the first on a tie.
    const coverAt = (b: ScreenBox): number => near.reduce((a, o) => a + cover(b, o), 0);
    let least = near.length > 0 ? coverAt({ left: x, top: y, width: pw, height: ph }) : 0;
    if (least > 0) {
      const m = Math.min(tok.width / 2, 12);
      const widths = s.pill.narrow !== undefined && s.pill.narrow < pw ? [pw, s.pill.narrow] : [pw];
      let clear: { x: number; y: number; narrow: boolean } | null = null;
      for (const cw of widths) {
        const c0 = clamp(cx - cw / 2, inset, w - inset - cw);
        const lo = Math.max(inset, tok.left + m - cw);
        const hi = Math.min(w - inset - cw, tok.left + tok.width - m);
        if (lo > hi) continue;
        const raw = [c0, ...near.flatMap((o) => [o.left - g - cw, o.left + o.width + g])];
        for (let v = lo; v <= hi; v += SLIDE) raw.push(v);
        raw.push(hi);
        const xs = [...new Set(raw.filter((v) => v >= lo && v <= hi))].sort((a, b) => Math.abs(a - c0) - Math.abs(b - c0));
        for (const side of ["above", "below"] as const) {
          for (const px of xs) {
            const py = spots(px, cw)[side];
            if (py === null) continue;
            const c = coverAt({ left: px, top: py, width: cw, height: ph });
            if (c === 0) {
              clear = { x: px, y: py, narrow: cw < pw };
              break;
            }
            if (c < least) {
              least = c;
              pill = { x: px, y: py };
              narrow = cw < pw;
            }
          }
          if (clear) break;
        }
        if (clear) break;
      }
      if (clear) {
        pill = { x: clear.x, y: clear.y };
        narrow = clear.narrow;
      }
    }
  }
  const parts: ScreenBox[] = [...cols];
  if (pill && s.pill) parts.push({ left: pill.x, top: pill.y, width: narrow && s.pill.narrow !== undefined ? s.pill.narrow : s.pill.width, height: s.pill.height });
  const x0 = Math.min(...parts.map((p) => p.left));
  const y0 = Math.min(...parts.map((p) => p.top));
  const x1 = Math.max(...parts.map((p) => p.left + p.width));
  const y1 = Math.max(...parts.map((p) => p.top + p.height));
  return { mode: "ring", box: { left: x0, top: y0, width: x1 - x0, height: y1 - y0 }, left, right, pill, narrow, menu: right ? placeMenu(right, tok, rightEnd(avoid.sides, right.y + colH(s.right) - HUD_MENU.height, right.y + HUD_MENU.height, pane), h - Math.max(0, foot), btn, colH(s.right), s.menu) : { left: btn + g, top: 0, up: false, max: Math.max(MENU_MIN, h - Math.max(0, foot) - 2 * inset) } };
}

/** Where the pane ends at the right for what stands between `y0` and `y1`:
 *  at the first of the columns there, or at its own edge. */
export function rightEnd(sides: readonly ScreenBox[] | undefined, y0: number, y1: number, w: number): number {
  return (sides ?? []).reduce((r, b) => (b.top < y1 && b.top + b.height > y0 ? Math.min(r, b.left) : r), w);
}

/** The ⋯ menu beside its button `at`, away from the token where it fits,
 *  else on the other side; where neither fits (a phone), under the button
 *  (above it near the foot), held inside the pane. */
export function placeMenu(at: Pt2, tok: ScreenBox, w: number, h: number, btn: number, col = btn, mw: number = HUD_MENU.width): HudMenu {
  const g = hudGap(btn);
  const inset = HUD_INSET;
  const mh = HUD_MENU.height;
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
