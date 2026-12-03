// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A picture's bytes, downloaded once for every use the window makes of them
// together ("Verso must be light"): a map's card copy (`pictureCopy`), its
// anchor's hash (`sceneLayer`), its brightness for the grid's ink
// (`mapLight`) and the game master's cut into fog tiles (`fogMapView`) each
// asked for the whole file on its own, so a board's first open downloaded
// every map three or four times (22.8 MB, measured 2026-11-18, the server
// sending a folder's file with no freshness). One download per address now,
// shared by whoever asks while it is held.
//
// Kept by the address the window reads the file at (its path in the
// folder). It is held only a short while after the last ask, so memory is
// released once the board has drawn, and a picture changed later is read
// anew; a read that failed (a file not arrived yet by sync) is not held.
// Dropped at sign-out with the fog's tiles (`dropFogTiles`).

/** How long a picture is held after its last ask. */
export const HOLD_MS = 20_000;

type Held = { blob: Promise<Blob | null>; timer: ReturnType<typeof setTimeout> | undefined };

const held = new Map<string, Held>();

/** Downloads counted since the page opened (a test's measure). */
let fetched = 0;

/** The bytes of the picture at `src`, null when it cannot be read; one
 *  download shared by every ask while it is held. */
export function pictureBlob(src: string): Promise<Blob | null> {
  return pictureBlobBy(src, () => download(src));
}

/** One download of `src` by the window; null when it cannot be read. */
export function download(src: string): Promise<Blob | null> {
  return fetch(src)
    .then((r) => (r.ok ? r.blob() : null))
    .catch(() => null);
}

/** The same, the download made by `download` when none is held: the copy's
 *  worker downloads a picture itself (`pictureCopy.ts`), and whoever asks
 *  meanwhile shares that download. */
export function pictureBlobBy(src: string, download: () => Promise<Blob | null>): Promise<Blob | null> {
  let h = held.get(src);
  if (!h) {
    fetched++;
    const blob = download();
    const made: Held = { blob, timer: undefined };
    h = made;
    held.set(src, made);
    void blob.then((b) => {
      if (!b && held.get(src) === made) {
        window.clearTimeout(made.timer);
        held.delete(src);
      }
    });
  }
  const now = h;
  window.clearTimeout(now.timer);
  now.timer = setTimeout(() => {
    if (held.get(src) === now) held.delete(src);
  }, HOLD_MS);
  return now.blob;
}

/** How many downloads were made, and how many pictures are held now. */
export function pictureBlobStats(): { fetched: number; held: number } {
  return { fetched, held: held.size };
}

/** The picture at `src` let go: its file changed, the next ask downloads it anew. */
export function forgetPictureBlob(src: string): void {
  const h = held.get(src);
  if (!h) return;
  window.clearTimeout(h.timer);
  held.delete(src);
}

/** Every picture let go (sign-out). */
export function dropPictureBlobs(): void {
  for (const h of held.values()) window.clearTimeout(h.timer);
  held.clear();
}
