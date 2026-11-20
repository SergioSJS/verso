// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The ink of a scene's grid (ADR 0121 item 2): one thin line, no halo.
// `auto` reads the map's mean brightness: white lines over a dark map,
// near-black over a light one. The opacity is the scene's, linear, with
// no floor under it, and at 0 nothing is drawn (the maintainer,
// 2026-11-19: "zero é zero"; the 3:1 floor of item 16 had lifted the line
// to a third or more whatever the slider said). `autoInk` still works out
// the least opacity that keeps 3:1 against the map, for whoever offers it.
// The width is in the screen's pixels, so
// the thinnest is one pixel of the device on a screen of one or two
// pixels a point, whatever the zoom. Pure: the map's brightness is read
// by the scene layer (`sceneLayer.tsx`).

import type { Grid } from "./scene";

/** sRGB channel (0..1) to linear light. */
const lin = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** Linear light (0..1) to an sRGB channel. */
const gam = (l: number): number => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);

/** The relative luminance of an sRGB colour (channels 0..255). */
export const luminance = (r: number, g: number, b: number): number => 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);

/** The contrast ratio of two relative luminances (WCAG). */
export const contrast = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** The mean relative luminance of RGBA pixels (transparent ones skipped);
 *  null when there is none. */
export function meanLuminance(px: ArrayLike<number>): number | null {
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 3 < px.length; i += 4) {
    if ((px[i + 3] ?? 0) < 128) continue;
    sum += luminance(px[i] ?? 0, px[i + 1] ?? 0, px[i + 2] ?? 0);
    n++;
  }
  return n > 0 ? sum / n : null;
}

const WHITE = 255;
const BLACK = 20;
/** The floor of ADR 0109 for a graphic that has to be seen. */
export const FLOOR = 3;

/** The automatic ink over a map of mean luminance `lum`: the colour (white
 *  or near-black, whichever stands out more) and the least opacity at
 *  which the line, blended over that mean, reaches the 3:1 floor. */
export function autoInk(lum: number): { rgb: number; alpha: number } {
  const bg = Math.max(0, Math.min(1, lum));
  const ink = contrast(1, bg) >= contrast(luminance(BLACK, BLACK, BLACK), bg) ? WHITE : BLACK;
  const back = gam(bg) * 255;
  // The browser blends in sRGB: the line's grey over the mean's grey.
  const at = (a: number): number => {
    const v = back + a * (ink - back);
    return luminance(v, v, v);
  };
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (contrast(at(mid), bg) >= FLOOR) hi = mid;
    else lo = mid;
  }
  return { rgb: ink, alpha: Math.round(hi * 1000) / 1000 };
}

/** Whether the grid's lines are drawn at all: shown, and at an opacity
 *  above 0 (zero is zero). */
export const drawn = (g: Grid): boolean => g.shown && g.opacity > 0;

/** The line's colour, at the scene's opacity. `lum` is the map's mean
 *  luminance (or the board's under a scene with no map readable): what
 *  `auto` chooses its colour by. */
export function gridInk(g: Grid, lum: number): string {
  const a = Math.min(1, Math.max(0, g.opacity));
  if (g.color === "light") return `rgba(255,255,255,${a})`;
  if (g.color === "dark") return `rgba(20,20,20,${a})`;
  if (g.color.startsWith("#")) {
    const n = Number.parseInt(g.color.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  const { rgb } = autoInk(lum);
  return `rgba(${rgb},${rgb},${rgb},${a})`;
}

/** The line's width in the canvas's pixels: `width` pixels of the device
 *  on a screen of up to two of them a point, scaled up past that (a
 *  phone's three), never under one. */
export const lineWidth = (width: number, dpr: number): number => Math.max(1, Math.round(width * Math.max(1, dpr / 2)));

/** A coordinate of the canvas put on a pixel's middle for a line `w` pixels
 *  wide, so a straight line is drawn crisp at any zoom (not smeared over
 *  two pixels). */
export const crisp = (x: number, w: number): number => Math.round(x - w / 2) + w / 2;
