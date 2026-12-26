// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The large view's arithmetic (largeView.ts), free of the page.

export type Size = { w: number; h: number };
/** How large, and where its top-left corner is in the stage. */
export type Place = { zoom: number; x: number; y: number };

export const MIN_LARGE = 0.1;
export const MAX_LARGE = 8;
/** Under this a diagram shown whole has letters too small to read. */
const READABLE = 0.6;
const PAD = 24;

/** One side kept in reach: centred while it is smaller than the stage,
 *  else never past its own edge by more than the margin. */
function held(at: number, size: number, room: number): number {
  if (size + PAD * 2 <= room) return (room - size) / 2;
  return Math.min(PAD, Math.max(room - size - PAD, at));
}

/** `at` at another zoom, the point (x, y) of the stage staying under the pointer. */
export function zoomedAt(at: Place, next: number, x: number, y: number, size: Size, room: Size): Place {
  const zoom = Math.min(MAX_LARGE, Math.max(MIN_LARGE, Number.isFinite(next) ? next : at.zoom));
  const k = zoom / at.zoom;
  return {
    zoom,
    x: held(x - (x - at.x) * k, size.w * zoom, room.w),
    y: held(y - (y - at.y) * k, size.h * zoom, room.h),
  };
}

/** As it opens: whole, in the middle. A drawing (`vector`) grows to fill the
 *  stage, up to twice its size, and one that whole could not be read opens at
 *  its own size from its top-left corner; a picture never grows past its pixels. */
export function fitted(size: Size, room: Size, vector: boolean): Place {
  const whole = Math.min((room.w - PAD * 2) / Math.max(size.w, 1), (room.h - PAD * 2) / Math.max(size.h, 1));
  const zoom = vector && whole < READABLE ? 1 : Math.min(vector ? 2 : 1, whole);
  return zoomedAt({ zoom: 1, x: PAD, y: PAD }, Math.max(zoom, MIN_LARGE), PAD, PAD, size, room);
}
