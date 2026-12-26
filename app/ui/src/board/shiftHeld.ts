// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Shift held: a light, a sound or a teleport point put or dragged with the
// pointer lands where it was let go, not at its cell's centre (the
// maintainer, 2026-11-22: "deveria ser possível segurar alguma tecla, como
// shift para posicionar coisas sem forçar grid"). Read from the last key and
// pointer events the window saw, so a layer asks it without threading the
// event through; the arrow keys' crosshair never asks it (Shift there steps
// five cells).

let held = false;
let on = false;

function listen(): void {
  if (on || typeof window === "undefined") return;
  on = true;
  const key = (e: KeyboardEvent): void => {
    held = e.shiftKey;
  };
  const pointer = (e: PointerEvent): void => {
    held = e.shiftKey;
  };
  window.addEventListener("keydown", key, true);
  window.addEventListener("keyup", key, true);
  window.addEventListener("pointerdown", pointer, true);
  window.addEventListener("pointermove", pointer, true);
  window.addEventListener("pointerup", pointer, true);
  window.addEventListener("blur", () => {
    held = false;
  });
}

/** Whether Shift is held now, as the window last saw it. */
export function shiftHeld(): boolean {
  listen();
  return held;
}

listen();
