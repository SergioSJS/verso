// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the screen shows of the page (ADR 0076 item 7). On Android the
// window shrinks to the keyboard's top (`interactive-widget`, set by
// screen/keyboard.ts). On iOS the on-screen keyboard covers the bottom of the
// window without making it smaller: it shrinks only the visual viewport, and the page's
// `position: fixed` boxes and `innerHeight` still reach under the
// keyboard. A floating surface — the context menu, the `/` menu, the link
// and tag suggestions, the sticker picker — is placed inside the visual
// viewport instead, so it stays above the keyboard.

/** The part of the page the screen shows, in the coordinates a
 *  `position: fixed` box is laid out in (the layout viewport). */
export type Box = { left: number; top: number; width: number; height: number; right: number; bottom: number };

/** The system's bars over the page (`env(safe-area-inset-*)`): the
 *  status bar and camera cut-out at the top, the gesture or button bar at
 *  the bottom. Android draws the app edge to edge, so the visual viewport
 *  reaches under both and a tall menu pinned to its edge sat under them
 *  (2026-11-15). Read from a probe once and again when the window changes;
 *  0 where there are none (a desktop, a browser's own page). */
let insets: { top: number; right: number; bottom: number; left: number } | null = null;
function safeInsets(): { top: number; right: number; bottom: number; left: number } {
  if (insets) return insets;
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
  document.body.append(probe);
  const c = getComputedStyle(probe);
  insets = { top: parseFloat(c.paddingTop) || 0, right: parseFloat(c.paddingRight) || 0, bottom: parseFloat(c.paddingBottom) || 0, left: parseFloat(c.paddingLeft) || 0 };
  probe.remove();
  return insets;
}
if (typeof window !== "undefined") window.addEventListener("resize", () => (insets = null));

export function visibleBox(): Box {
  const view = window.visualViewport;
  const safe = document.body ? safeInsets() : { top: 0, right: 0, bottom: 0, left: 0 };
  const vLeft = view?.offsetLeft ?? 0;
  const vTop = view?.offsetTop ?? 0;
  const vWidth = view?.width ?? window.innerWidth;
  const vHeight = view?.height ?? window.innerHeight;
  // The system's bars taken off each edge they cover; at the bottom only
  // what the keyboard does not already cover.
  const left = vLeft + safe.left;
  const top = vTop + safe.top;
  const right = vLeft + vWidth - safe.right;
  const bottom = vTop + vHeight - Math.max(0, safe.bottom - keyboardInset());
  return { left, top, width: right - left, height: bottom - top, right, bottom };
}

/** How much of the window's bottom the on-screen keyboard covers, in CSS
 *  pixels; 0 without one. */
export function keyboardInset(): number {
  const view = window.visualViewport;
  if (!view) return 0;
  return Math.max(0, Math.round(window.innerHeight - (view.offsetTop + view.height)));
}

/** Where a box of `w` × `h` goes for an anchor at (`x`, `y`) — its left
 *  and the line it hangs from — inside what the screen shows: below the
 *  line when it fits, else above `above` (the anchor's top), else as far
 *  up as the screen allows. An anchor outside the screen (a row focused and
 *  scrolled away, its menu asked from the keys) still gets a box inside it. */
export function placeInView(x: number, y: number, w: number, h: number, above = y, margin = 8): { left: number; top: number } {
  const box = visibleBox();
  const left = Math.max(box.left + margin, Math.min(x, box.right - w - margin));
  let top = y;
  if (top + h > box.bottom - margin) top = Math.min(above - h - 6 >= box.top + margin ? above - h - 6 : Infinity, box.bottom - h - margin);
  return { left, top: Math.max(box.top + margin, top) };
}

/** Whether this window is the app on an iPad or iPhone: an iPad's web view
 *  says it is a Mac, which has no touch screen. */
export function iosApp(app: boolean, platform: string, touchPoints: number): boolean {
  return app && /Mac|iPhone|iPad|iPod/.test(platform) && touchPoints > 1;
}

/** The page's `viewport` line with the page's own zoom held at 1. As an app
 *  leaves the screen iPadOS takes its picture upright and sideways, and the
 *  web view, turned and turned back, kept the zoom of the sideways one
 *  (1389 / 970 = 1.43) while the page was drawn at 1: it then took the
 *  right and the foot of the window for off screen, and drew no layer that
 *  lay there — the tabs, the scene's buttons, the rail of tools — each still
 *  there under the finger (the maintainer's iPad, 2026-12-23; twice in two
 *  tries, and none in two with this). */
export function heldZoom(content: string): string {
  return /maximum-scale/.test(content) ? content : content.replace(/initial-scale=1(\.0)?/, "$&, maximum-scale=1");
}

/** Run `fn` whenever what the screen shows moves or changes size (the
 *  keyboard opening, a pinch, a rotation). */
export function onViewport(fn: () => void): void {
  window.visualViewport?.addEventListener("resize", fn);
  window.visualViewport?.addEventListener("scroll", fn);
  window.addEventListener("resize", fn);
}

/** `fn`, for what follows a field's focus: run at once, but within a press
 *  only when its click is over. A press takes the field's focus before its
 *  click comes, and what the keyboard had lifted would drop from under the
 *  finger, the click landing on whatever is there then (on a real phone,
 *  2026-12-23: *Enviar* with the keyboard up sent nothing). */
export function afterPress(fn: () => void): () => void {
  let pressed = false;
  window.addEventListener("mousedown", () => (pressed = true), true);
  // The click comes in the same task as the lift.
  const over = (): void => {
    if (!pressed) return;
    setTimeout(() => {
      pressed = false;
      fn();
    });
  };
  for (const kind of ["mouseup", "dragend", "pointercancel", "blur"]) window.addEventListener(kind, (e) => (kind !== "blur" || e.target === window) && over(), true);
  return () => {
    if (!pressed) fn();
  };
}

/** `fn` once the press now going down is over, its click with it: a box that
 *  closes at the press moves what is under the finger, and the click lands
 *  on whatever is there then (on a tablet the other dice, open under their
 *  row, closed as *Enviar* was pressed, and nothing was sent; 2026-12-23).
 *  A press that never comes to a click (a drag on a map) runs it too. */
export function afterClick(fn: () => void): void {
  let late = 0;
  const done = (): void => {
    window.clearTimeout(late);
    for (const [type, on] of all) window.removeEventListener(type, on, true);
    window.setTimeout(fn, 0);
  };
  const up = (): void => {
    late = window.setTimeout(done, 350);
  };
  const all: [string, () => void][] = [["click", done], ["pointerup", up], ["pointercancel", done]];
  for (const [type, on] of all) window.addEventListener(type, on, true);
}
