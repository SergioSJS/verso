// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A video map's playing and its source (ADR 0121 item 9, "As built (a video
// map)"): it plays only while the window is shown, the card is on the
// screen and motion is not reduced (then its first frame stays). It is
// played straight from its address everywhere: the desktop's own scheme
// answers byte ranges since the real-app test of 2026-11-21 (I3: the Mac
// app's GM saw the first frame only, played from a copy in memory). The
// frame it shows last is kept drawn under it (`drawStill`): in the Mac app,
// with the window behind another, WebKit let a hidden page's video layer go
// and the board showed no video map at all (real-app retest 2026-11-22).

import { type PlayWhen, plays, stillSize } from "./videoMap";

const REDUCED = "(prefers-reduced-motion: reduce)";

/** Whether motion is reduced now. */
export function motionReduced(): boolean {
  return typeof matchMedia === "function" && matchMedia(REDUCED).matches;
}

/** Draw the frame `v` shows now into `c`, at most {@link stillSize}: the
 *  still that stays when the video's own layer goes. Nothing before the
 *  video has a frame. A frame of another origin still draws (the canvas is
 *  only shown, never read). */
export function drawStill(v: HTMLVideoElement, c: HTMLCanvasElement): void {
  if (v.readyState < 2) return;
  const size = stillSize(v.videoWidth, v.videoHeight);
  if (!size) return;
  if (c.width !== size.w) c.width = size.w;
  if (c.height !== size.h) c.height = size.h;
  try {
    c.getContext("2d")?.drawImage(v, 0, 0, size.w, size.h);
  } catch {
    // A frame not ready to draw: the last still stays.
  }
}

/** Plays and pauses `el` as {@link plays} says, while it is watched; the
 *  returned function stops watching (and pauses it). `still`, when given,
 *  is kept drawn with the frame shown before each pause, at the first frame
 *  and when the window loses the focus. */
export function watchVideo(el: HTMLVideoElement, still?: HTMLCanvasElement | null): () => void {
  const now: PlayWhen = { hidden: document.hidden, reduced: motionReduced(), onScreen: false };
  // React does not write `muted` to the element: set here, before any play.
  el.muted = true;
  el.defaultMuted = true;
  const keep = (): void => {
    if (still) drawStill(el, still);
  };
  const apply = (): void => {
    if (plays(now)) {
      void el.play().catch(() => undefined);
    } else {
      keep();
      el.pause();
      // "Reduce motion": the first frame, still.
      if (now.reduced && el.currentTime !== 0) el.currentTime = 0;
    }
  };
  const shown = (): void => {
    now.hidden = document.hidden;
    apply();
  };
  const mq = typeof matchMedia === "function" ? matchMedia(REDUCED) : null;
  const motion = (): void => {
    now.reduced = mq?.matches ?? false;
    apply();
  };
  const io =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries) => {
          const last = entries[entries.length - 1];
          if (!last) return;
          now.onScreen = last.isIntersecting;
          apply();
        })
      : null;
  if (io) io.observe(el);
  else now.onScreen = true;
  document.addEventListener("visibilitychange", shown);
  mq?.addEventListener("change", motion);
  el.addEventListener("loadeddata", keep);
  el.addEventListener("seeked", keep);
  // Another app in front: the frame now, before macOS may hide the page.
  window.addEventListener("blur", keep);
  apply();
  return () => {
    io?.disconnect();
    document.removeEventListener("visibilitychange", shown);
    mq?.removeEventListener("change", motion);
    el.removeEventListener("loadeddata", keep);
    el.removeEventListener("seeked", keep);
    window.removeEventListener("blur", keep);
    el.pause();
  };
}

/** A source a `<video>` plays: `src` itself, which streams by byte ranges
 *  on a server and on the desktop's own scheme alike (I3 of 2026-11-21:
 *  WebKit's media player loads a custom scheme's video by ranges; the copy
 *  read whole into memory, up to 256 MB, stayed on its first frame in the
 *  Mac app). Kept as a promise with `done` for its callers. */
export async function playable(src: string): Promise<{ url: string; done: () => void } | null> {
  return { url: src, done: () => undefined };
}
