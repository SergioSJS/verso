// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A picture card's picture on the board drawn for the view only, once it
// would be laid out larger than the view (pictureCut.ts says why): a canvas
// inside the card's picture box, the size of the part in view, drawn from
// the picture's own pixels. The card stays where it was, on the plane the
// cards sit on (`CardLayer`), under the same transform as every card, the
// walls' and grid's canvas drawn from the same camera: the picture is
// locked with them at every zoom. A view that moves draws it again, in the
// same call that moves the plane (`ViewWatch`), at most once a frame.

import { type JSX, type RefObject, useContext, useEffect, useLayoutEffect, useRef } from "react";
import { type View } from "./cards";
import { ViewWatch } from "./mapsView";
import { type Box, contain, cutKey, drawCut, pictureCut } from "./pictureCut";

/** What a test or the inspector reads of the last draw (never the app). */
export type ViewDraw = { ms: number; key: string };

/** The picture of `source()` shown in the card's picture box, which
 *  stands at `at` on the board (in the board's units) and is laid out at
 *  the zoom `z`: drawn for the view, in a canvas cut to it. `again` is
 *  where the card leaves the way to draw it now (its pictures loaded). */
export function PictureView({ at, z, source, again }: { at: Box; z: number; source: () => HTMLImageElement | null; again: RefObject<(() => void) | null> }): JSX.Element {
  const watch = useContext(ViewWatch);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<View | null>(null);
  const drawn = useRef("");
  const paint = useRef<() => void>(() => undefined);
  paint.current = () => {
    const c = canvas.current;
    const v = live.current;
    if (!c || !v || v.width === 0 || v.zoom <= 0 || z <= 0) return;
    const img = source();
    const natural = img && img.complete ? { w: img.naturalWidth, h: img.naturalHeight } : { w: 0, h: 0 };
    // The card's picture box, in its own pixels (laid out at `z`), and the
    // view in the same pixels.
    const pic = contain({ x: 0, y: 0, w: at.w * z, h: at.h * z }, natural);
    const clip = { x: (-v.scrollX - at.x) * z, y: (-v.scrollY - at.y) * z, w: (v.width / v.zoom) * z, h: (v.height / v.zoom) * z };
    const cut = natural.w > 0 ? pictureCut(pic, clip, natural, (v.zoom / z) * (window.devicePixelRatio || 1)) : null;
    const key = cut && img ? `${img.currentSrc || img.src}|${cutKey(cut)}` : "";
    if (key === drawn.current) return;
    drawn.current = key;
    const ms = drawCut(c, img, cut);
    c.dataset["drawMs"] = ms.toFixed(2);
    c.dataset["cut"] = cut ? `${cut.sx.toFixed(1)},${cut.sy.toFixed(1)},${cut.sw.toFixed(1)},${cut.sh.toFixed(1)}` : "";
  };
  // Drawn at once when the view moves (the plane moved in the same call),
  // and only once a frame: a second move before the next frame is drawn
  // at that frame.
  useEffect(() => {
    if (!watch) return;
    let frame = 0;
    let late = false;
    const stop = watch((v) => {
      live.current = v;
      if (frame) {
        late = true;
        return;
      }
      paint.current();
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (late) {
          late = false;
          paint.current();
        }
      });
    });
    return () => {
      stop();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [watch]);
  useEffect(() => {
    again.current = () => paint.current();
    return () => {
      again.current = null;
    };
  }, [again]);
  // Laid out again (a zoom settled, the card moved or resized): drawn
  // before the page is painted.
  useLayoutEffect(() => paint.current());
  return <canvas ref={canvas} className="board-pic-view" aria-hidden="true" data-testid="board-pic-view" style={{ position: "absolute", pointerEvents: "none", display: "none" }} />;
}
