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

/** The poster's longest side, as a drawn scene's (`fogTiles.ts` `SIDE_MOST`): made whole on one canvas. */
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

/** The size a poster is drawn at: the video's, its longest side at most
 *  {@link POSTER_SIDE_MOST}; null when the video has no size yet. */
export function posterSize(w: number, h: number): { w: number; h: number } | null {
  if (!(w > 0) || !(h > 0)) return null;
  const k = Math.min(1, POSTER_SIDE_MOST / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** The longest side of the still frame a video card keeps under its video. */
export const STILL_SIDE_MOST = 2048;

/** The size of the still a video card keeps under its video (the last
 *  frame shown, for when WebKit lets a hidden page's video layer go): the
 *  video's, its longest side at most {@link STILL_SIDE_MOST}; null when
 *  the video has no size yet. */
export function stillSize(w: number, h: number): { w: number; h: number } | null {
  if (!(w > 0) || !(h > 0)) return null;
  const k = Math.min(1, STILL_SIDE_MOST / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** Where a poster's frame is read: a little in, never the very first frame
 *  (WebKit may give an empty one at `loadeddata` with no play or seek). */
export function posterTime(durationS: number): number {
  return Number.isFinite(durationS) && durationS > 0 ? Math.min(0.1, durationS / 2) : 0;
}

/** How a player's window turns a video map that hides nothing from her, as
 *  the game master's board draws its card (the server's `angle`, radians,
 *  about the box's middle, as Excalidraw turns an element): none upright,
 *  or from an older server. */
export function videoTurn(angle: number | null | undefined): { transform?: string } {
  return typeof angle === "number" && Number.isFinite(angle) && angle !== 0 ? { transform: `rotate(${angle}rad)` } : {};
}
