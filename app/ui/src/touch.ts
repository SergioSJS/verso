// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* ---------- A finger: a long press is the right click ----------
 * A phone or a tablet has no right button, and iOS fires no `contextmenu`
 * on a long press. Here a finger held still for HOLD_MS and lifted opens
 * the menu the right click opens; held and then moved, it is a drag
 * (`armDrag`); moved at once, it is a scroll, never a drag. Text, the
 * editor, the board and fields keep the system's own long press: the
 * selection and its magnifier.
 *
 * A screen reader's own gestures pass through untouched (ADR 0076 item
 * 9): nothing here prevents a touch or a pointer, so VoiceOver's
 * double-tap-and-hold — a press held where the focus is — reaches the
 * page as the long press it stands for, and TalkBack's arrives as the
 * `contextmenu` Android fires itself. What the long press opens is also
 * behind a visible "…" (screen/rowMore.ts, the pane's folded tools, a
 * card's button). */

/** How long a finger stays still to be a long press, in milliseconds. */
export const HOLD_MS = 450;
/** How far a finger may wander and still be held still, in CSS pixels. */
export const STILL_PX = 8;

// A node of the graph shows its note's preview on a long press (ADR 0085
// item 5, preview/hover.ts), not a menu.
const OWN_PRESS = "input, textarea, select, [contenteditable], .cm-editor, .excalidraw, .preview, .pdf-page, canvas, [data-preview-press]";

export function installLongPress(): void {
  document.addEventListener("pointerdown", (down) => {
    if (down.pointerType !== "touch" || !down.isPrimary) return;
    const at = down.target instanceof Element ? down.target : null;
    if (!at || at.closest(OWN_PRESS)) return;
    const x0 = down.clientX;
    const y0 = down.clientY;
    let held = false;
    let over = false;
    const timer = window.setTimeout(() => { held = true; }, HOLD_MS);
    const done = (): void => {
      over = true;
      window.clearTimeout(timer);
      document.removeEventListener("pointermove", move, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", done, true);
      document.removeEventListener("contextmenu", native, true);
    };
    const move = (e: PointerEvent): void => {
      if (e.pointerId === down.pointerId && Math.hypot(e.clientX - x0, e.clientY - y0) >= STILL_PX) done();
    };
    // Android fires its own `contextmenu` on a long press: that one opens
    // the menu, and the lift opens nothing more.
    const native = (): void => done();
    const up = (e: PointerEvent): void => {
      if (e.pointerId !== down.pointerId) return;
      // Held by the clock of the events, not only by the timer: a busy
      // page runs the timer late, after the lift it should have come
      // before, and a finger held well past HOLD_MS lost its menu.
      const open = !over && (held || e.timeStamp - down.timeStamp >= HOLD_MS);
      done();
      if (!open) return;
      // The lift is followed by the mouse events a browser makes of the
      // same touch: a `mousedown` would close the menu just opened, a
      // `click` would open the row or, the menu being under the finger,
      // run its first item. They are the press's, and are dropped until
      // the next touch begins — a tap on the menu starts with its own
      // `pointerdown` — or 600 ms pass.
      const target = document.elementFromPoint(x0, y0) ?? at;
      const types = ["mousedown", "mouseup", "click"];
      const swallow = (c: Event): void => {
        c.preventDefault();
        c.stopPropagation();
      };
      const stop = (): void => {
        for (const type of types) document.removeEventListener(type, swallow, true);
        document.removeEventListener("pointerdown", stop, true);
      };
      for (const type of types) document.addEventListener(type, swallow, true);
      document.addEventListener("pointerdown", stop, true);
      window.setTimeout(stop, 600);
      target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x0, clientY: y0, button: 2 }));
    };
    document.addEventListener("pointermove", move, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", done, true);
    document.addEventListener("contextmenu", native, true);
  }, { capture: true, passive: true });
}
