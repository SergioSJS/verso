// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's map that is a video (ADR 0121 item 9, "As built (a video
// map)"): the parts with no DOM. A video card plays muted, looping, inline,
// and only while it is worth it: never with the window hidden, never off
// the screen, and never moving under "reduce motion" (its first frame
// instead). A player is served the video only where the scene hides
// nothing; elsewhere the server serves her its poster's tiles — one still
// frame, a picture beside the video that the game master's window makes
// once (`crates/verso-core/src/video_map.rs` names it the same way).

import { ext } from "../paths";

/** The video files a map may be (as `video_map::VIDEO_EXTENSIONS`). */
export const VIDEO = /^(mp4|m4v|webm|mov)$/;

/** The poster's suffix (as `video_map::POSTER_SUFFIX`). */
export const POSTER_SUFFIX = ".poster.jpg";

/** The largest video the desktop reads whole into memory to play: its own
 *  scheme answers no byte range, so the video is played from a copy in
 *  memory (`[PROPOSED]` *chosen in the code*). */
export const VIDEO_BLOB_MOST = 256 * 1024 * 1024;

/** The poster's longest side, at most a fogged map's (`fog_tiles::SIDE_MOST`). */
export const POSTER_SIDE_MOST = 8192;

/** The poster's JPEG quality. */
export const POSTER_QUALITY = 0.9;

export function isVideoFile(path: string): boolean {
  return VIDEO.test(ext(path));
}

/** The poster of the video at `video`: beside it, its whole name and
 *  {@link POSTER_SUFFIX} (`Mapas/caverna.mp4` → `Mapas/caverna.mp4.poster.jpg`),
 *  so two videos of one stem never share one (Fable 2026-11-21 board-ui
 *  M12). A poster made before by the stem (`Mapas/caverna.poster.jpg`) is
 *  still read: the server names it when the new one is not there, and
 *  this window then cuts it instead of making another (no file renamed). */
export function posterOf(video: string): string {
  return `${video}${POSTER_SUFFIX}`;
}

export function isPoster(path: string): boolean {
  return path.toLowerCase().endsWith(POSTER_SUFFIX);
}

/** What decides whether a video plays now. */
export type PlayWhen = { hidden: boolean; reduced: boolean; onScreen: boolean };

/** Whether a video map plays: the window shown, motion not reduced, the
 *  card on the screen. */
export function plays(w: PlayWhen): boolean {
  return !w.hidden && !w.reduced && w.onScreen;
}

/** Whether a source must be read whole before it plays: the desktop's own
 *  scheme (macOS `verso://`, Windows and Linux `http://verso.localhost`),
 *  which answers no byte range. A server's file route streams. */
export function readWhole(src: string): boolean {
  return /^verso:/i.test(src) || /^https?:\/\/verso\.localhost(\/|$)/i.test(src);
}

/** The size a poster is drawn at: the video's, its longest side at most
 *  {@link POSTER_SIDE_MOST}; null when the video has no size yet. */
export function posterSize(w: number, h: number): { w: number; h: number } | null {
  if (!(w > 0) || !(h > 0)) return null;
  const k = Math.min(1, POSTER_SIDE_MOST / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** One copy in memory per video, however many cards and posters read it
 *  (Fable 2026-11-21 board-ui M12: each card and the poster read the whole
 *  file again, up to twice 256 MB for a while): `take` reads it the first
 *  time and counts each holder; the last `done` lets the copy go. A failed
 *  read is not kept: the next one tries again. */
export class SharedUrls {
  private by = new Map<string, { url: Promise<string | null>; n: number }>();
  constructor(
    private read: (src: string) => Promise<string | null>,
    private revoke: (url: string) => void,
  ) {}
  async take(src: string): Promise<{ url: string; done: () => void } | null> {
    let e = this.by.get(src);
    if (!e) {
      e = { url: this.read(src).catch(() => null), n: 0 };
      this.by.set(src, e);
    }
    const entry = e;
    entry.n++;
    const url = await entry.url;
    if (!url) {
      this.release(src, entry);
      return null;
    }
    let once = false;
    return {
      url,
      done: () => {
        if (once) return;
        once = true;
        this.release(src, entry);
      },
    };
  }
  /** How many videos are held now (for the tests). */
  get size(): number {
    return this.by.size;
  }
  private release(src: string, e: { url: Promise<string | null>; n: number }): void {
    e.n--;
    if (e.n > 0) return;
    if (this.by.get(src) === e) this.by.delete(src);
    void e.url.then((u) => u && this.revoke(u));
  }
}

/** Where a poster's frame is read: a little in, never the very first frame
 *  (WebKit may give an empty one at `loadeddata` with no play or seek). */
export function posterTime(durationS: number): number {
  return Number.isFinite(durationS) && durationS > 0 ? Math.min(0.1, durationS / 2) : 0;
}
