// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A video map's poster, made once by the game master's window (ADR 0121
// item 9, "As built (a video map)"): the video's first frame drawn on a
// canvas and encoded as JPEG, written beside the video. The players of a
// scene that hides anything are served its tiles, cut from it as any
// picture map's (fogMapView.ts).

import { POSTER_QUALITY, posterSize, posterTime } from "./videoMap";
import { playable } from "./videoPlay";

/** How long the video may take to give its first frame. */
const WAIT_MS = 20_000;

/** The first frame of the video at `src`, as JPEG bytes; null when it
 *  cannot be read. */
export async function posterBytes(src: string): Promise<Uint8Array | null> {
  const source = await playable(src);
  if (!source) return null;
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  try {
    const ready = new Promise<boolean>((resolve) => {
      const t = window.setTimeout(() => resolve(false), WAIT_MS);
      v.addEventListener("loadeddata", () => {
        window.clearTimeout(t);
        resolve(true);
      }, { once: true });
      v.addEventListener("error", () => {
        window.clearTimeout(t);
        resolve(false);
      }, { once: true });
    });
    v.src = source.url;
    v.load();
    if (!(await ready)) return null;
    // A little in, after a seek: WebKit may give an empty frame at
    // `loadeddata` (Fable 2026-11-21 board-ui M12), a black map for the players.
    const at = posterTime(v.duration);
    if (at > 0) {
      const sought = new Promise<boolean>((resolve) => {
        const t = window.setTimeout(() => resolve(false), WAIT_MS);
        v.addEventListener("seeked", () => (window.clearTimeout(t), resolve(true)), { once: true });
      });
      v.currentTime = at;
      if (!(await sought)) return null;
    }
    const size = posterSize(v.videoWidth, v.videoHeight);
    if (!size) return null;
    const c = document.createElement("canvas");
    c.width = size.w;
    c.height = size.h;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(v, 0, 0, size.w, size.h);
    const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/jpeg", POSTER_QUALITY));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch {
    return null;
  } finally {
    v.removeAttribute("src");
    v.load();
    source.done();
  }
}

/** The video's still frame as a picture (JPEG): what the grid's aligner
 *  reads of a video map (M6 of the real-app test of 2026-11-21: it said
 *  the picture could not be read). */
export async function frameBlob(src: string): Promise<Blob | null> {
  const bytes = await posterBytes(src);
  return bytes ? new Blob([bytes as BlobPart], { type: "image/jpeg" }) : null;
}

/** A video's own size, read from its metadata alone; null when it gives
 *  none in time. */
export function videoSize(src: string): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.muted = true;
    v.preload = "metadata";
    const done = (r: { w: number; h: number } | null): void => {
      window.clearTimeout(t);
      v.removeAttribute("src");
      v.load();
      resolve(r);
    };
    const t = window.setTimeout(() => done(null), WAIT_MS);
    v.addEventListener("loadedmetadata", () => done(v.videoWidth > 0 && v.videoHeight > 0 ? { w: v.videoWidth, h: v.videoHeight } : null), { once: true });
    v.addEventListener("error", () => done(null), { once: true });
    v.src = src;
  });
}
