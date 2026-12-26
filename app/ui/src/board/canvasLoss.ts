// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A canvas reset by the graphics process (the Atlas bug hunt of
// 2026-12-03). On Chromium (the Windows app's WebView2, Android's web
// view) a reset of the GPU process loses every accelerated 2D canvas: the
// HTML standard's "context lost steps" fire `contextlost` at the canvas,
// and when the context comes back `contextrestored`, its bitmap reset to
// transparent. The table's own canvases are drawn again then; the pictures
// kept on canvases between frames (a map's halves, the game master's fog
// composed for a view, a player's served light) would be drawn blank until
// a reload — they are dropped, and made again on the next frame. Nothing
// is listened to per kept canvas, and nothing runs per frame: one counter
// and the table canvases' events.

let generation = 0;
const hooks = new Set<() => void>();

/** Bumped each time the canvases were reset: a picture kept on a canvas
 *  made before is made again. */
export function lostGeneration(): number {
  return generation;
}

/** Call `then` when the canvases were reset; returns how to stop. */
export function onCanvasesLost(then: () => void): () => void {
  hooks.add(then);
  return () => hooks.delete(then);
}

/** The canvases were reset: every kept picture made on one is dropped. */
export function canvasesLost(): void {
  generation++;
  for (const h of [...hooks]) h();
}

type Target = { addEventListener: (type: string, cb: () => void) => void; removeEventListener: (type: string, cb: () => void) => void };

/** A canvas of the table: when its context comes back, the kept pictures
 *  are dropped and `redraw` draws it again. Returns how to stop. */
export function watchCanvas(c: Target | null | undefined, redraw: () => void): () => void {
  if (!c) return () => undefined;
  const back = (): void => {
    canvasesLost();
    redraw();
  };
  c.addEventListener("contextrestored", back);
  return () => c.removeEventListener("contextrestored", back);
}
