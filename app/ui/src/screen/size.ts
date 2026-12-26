// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The size of the window's letters and icons: what one `rem` is, and what
// an icon's own pixels are multiplied by (css/touch.css). A tablet is held
// farther than a phone and has no pointer's precision, and the desktop's
// 15 px read as "everything so tiny" on the maintainer's iPad (2026-12-23;
// a quarter larger was "gigantic", so an eighth). The font size setting is
// another thing: it is the notes' text only (--note-scale).
//
// A phone's or a tablet's app has no webview's zoom (the command is the
// desktop's alone), so there the zoom of Settings › Appearance is this
// size too (zoom.ts).

/** A tablet's window, the same as the CSS's media query: a finger, neither
 *  a phone's width nor its height. */
export const TABLET_MEDIA = "(pointer: coarse) and (min-width: 761px) and (min-height: 501px)";

/** What is written in the style sheets' `rem`, in px. */
const BASE = 15;
const TABLET_BASE = 17;
const TABLET_ICON = 1.15;

/** The size of a `rem` in px and an icon's factor, at `zoom`. */
export function sizes(tablet: boolean, zoom: number): { rem: number; icon: number } {
  const to = (n: number): number => Math.round(n * 100) / 100;
  return { rem: to((tablet ? TABLET_BASE : BASE) * zoom), icon: to((tablet ? TABLET_ICON : 1) * zoom) };
}

const tablet = typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(TABLET_MEDIA) : null;
let zoom = 1;

/** Whether this window is a tablet's now. */
export function onTablet(): boolean {
  return tablet?.matches === true;
}

/** Draws the sizes on the page; again whenever the window turns into a
 *  tablet's or stops being one (a split view, a hand turned). */
export function applySize(): void {
  const { rem, icon } = sizes(onTablet(), zoom);
  const root = document.documentElement.style;
  root.fontSize = `${rem}px`;
  if (icon === 1) root.removeProperty("--icon-zoom");
  else root.setProperty("--icon-zoom", String(icon));
}
tablet?.addEventListener?.("change", applySize);

/** What a `rem` is now, in px. */
export function remNow(): number {
  return sizes(onTablet(), zoom).rem;
}

/** The person's own zoom, where the webview has none. */
export function zoomSize(z: number): void {
  zoom = z;
  applySize();
}
