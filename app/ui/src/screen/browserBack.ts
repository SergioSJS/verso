// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* ---------- The browser's Back on a touch screen ----------
 * In a phone's browser Back left Verso altogether — from a sheet open over
 * the map to the page before, the invitation already used (the VTT review
 * of 2026-12-22) — while the Android app's Back goes back inside the app
 * (screen/back.ts). The same steps here: the window keeps one entry of its
 * own over the page's, so that Back lands on the page's entry first; what is
 * open closes, or the pane goes back a step, and the entry is put back. With
 * no step left the browser's own Back runs. A computer's browser is left as
 * it is: its Back is the page's, and Escape closes things there.
 *
 * The entry is made at a touch, not at the load: a browser skips one a page
 * makes by itself. Its address is the window's own, so a reload of either
 * entry opens the same folder. */

const DOOR = "verso:door";
const INSIDE = "verso:inside";
/** What the browser gives, kept apart so the rule is tested alone. */
export type BackHost = {
  state: () => unknown;
  replace: (state: unknown, url: string) => void;
  push: (state: unknown, url: string) => void;
  leave: () => void;
  touch: () => boolean;
};

const markOf = (state: unknown): unknown => (typeof state === "object" && state !== null ? (state as { back?: unknown }).back : undefined);

/** The two moments: a touch (`arm`), and the browser's Back (`popped`).
 *  `step`: Back inside the window, false with nothing left (goBack). */
export function browserBack(host: BackHost, step: () => boolean, address: () => string): { arm: () => void; popped: () => void } {
  const arm = (): void => {
    if (!host.touch() || markOf(host.state()) === INSIDE) return;
    const url = address();
    host.replace({ back: DOOR }, url);
    host.push({ back: INSIDE }, url);
  };
  return {
    arm,
    popped: () => {
      if (markOf(host.state()) !== DOOR) return;
      if (step()) arm();
      else host.leave();
    },
  };
}

/** `address`: the window's address now (which folder it shows). */
export function installBrowserBack(step: () => boolean, address: () => string): void {
  const touch = matchMedia("(hover: none) and (pointer: coarse)");
  const b = browserBack(
    {
      state: () => history.state as unknown,
      replace: (s, url) => history.replaceState(s, "", url),
      push: (s, url) => history.pushState(s, "", url),
      leave: () => history.back(),
      touch: () => touch.matches,
    },
    step,
    address,
  );
  for (const ev of ["pointerup", "click", "keydown"]) addEventListener(ev, b.arm, { capture: true, passive: true });
  addEventListener("popstate", b.popped);
}
