// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A video map's playing and its source (ADR 0121 item 9, "As built (a video
// map)"): it plays only while the window is shown, the card is on the
// screen and motion is not reduced (then its first frame stays); the
// desktop's own scheme answers no byte range, so there the video is read
// once into memory and played from that copy.

import { type PlayWhen, SharedUrls, VIDEO_BLOB_MOST, plays, readWhole } from "./videoMap";

const REDUCED = "(prefers-reduced-motion: reduce)";

/** Whether motion is reduced now. */
export function motionReduced(): boolean {
  return typeof matchMedia === "function" && matchMedia(REDUCED).matches;
}

/** Plays and pauses `el` as {@link plays} says, while it is watched; the
 *  returned function stops watching (and pauses it). */
export function watchVideo(el: HTMLVideoElement): () => void {
  const now: PlayWhen = { hidden: document.hidden, reduced: motionReduced(), onScreen: false };
  // React does not write `muted` to the element: set here, before any play.
  el.muted = true;
  el.defaultMuted = true;
  const apply = (): void => {
    if (plays(now)) {
      void el.play().catch(() => undefined);
    } else {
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
  apply();
  return () => {
    io?.disconnect();
    document.removeEventListener("visibilitychange", shown);
    mq?.removeEventListener("change", motion);
    el.pause();
  };
}

/** A video read whole into memory, as an object URL; null when it could
 *  not be read or is larger than {@link VIDEO_BLOB_MOST}. */
async function readBlob(src: string): Promise<string | null> {
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const told = Number(res.headers.get("content-length") ?? "0");
    if (told > VIDEO_BLOB_MOST) return null;
    const blob = await res.blob();
    if (blob.size > VIDEO_BLOB_MOST) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}
const copies = new SharedUrls(readBlob, (u) => URL.revokeObjectURL(u));

/** A source a `<video>` plays: `src` itself where it streams, else one copy
 *  in memory shared by every card and the poster that read it (the caller
 *  lets go of it with `done`); null when the video could not be read. */
export async function playable(src: string): Promise<{ url: string; done: () => void } | null> {
  if (!readWhole(src)) return { url: src, done: () => undefined };
  return copies.take(src);
}
