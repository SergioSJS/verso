// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* Pictures on a board are drawn from copies the size a card shows them
 * (ADR 0057): a photograph of 1920 px drawn into a card of 400 cost a frame
 * each time the view moved over it, and was decoded again and again. The
 * copy is made once per picture, off the main thread; the original is laid
 * over it when the board is zoomed in close (`.is-close`).
 *
 * The worker that decodes the picture for the copy also keeps a 24 × 24
 * sample of it, which the grid's ink reads for the map's brightness
 * (`mapLight.ts`): one decode of a map, not two (measured 2026-11-18, a map
 * of 2048 × 1536 decoded whole a second time on the board's first open).
 * A copy is a JPEG unless the picture has see-through pixels.
 *
 * A picture of the window's own server is downloaded by the worker itself,
 * one after another, and its copy made there at once: the window is busy
 * drawing the board when the first map has come, and the next download,
 * and the copy, waited for it (measured: a second map asked for 0.6 to
 * 1.3 s after the first had come). The bytes are handed to the window too
 * (`pictureBlobBy`), for the anchor's hash. A download the worker could not
 * make is made by the window, as any other picture's. */

import { download, pictureBlob, pictureBlobBy } from "./pictureBlob";

export const PICTURE_COPY = 800;
/** The side of the sample the brightness is read from. */
export const SAMPLE = 24;

type Made = { out: Blob | null; px: Uint8ClampedArray | null };
type Said = { id: number; blob?: Blob | null } & Partial<Made>;

const pictureCopies = new Map<string, Promise<string | null>>();
/** The copies' addresses made, by picture, the latest asked last: each
 *  holds its bytes until revoked (the Atlas bug hunt of 2026-12-03: none
 *  was, one a picture seen for the window's life). */
const copyUrls = new Map<string, string>();
/** The most copies kept (each a JPEG or PNG of 800 px, ~0.1–1 MB). */
export const COPIES_MOST = 96;
const pictureSamples = new Map<string, Promise<Uint8ClampedArray | null>>();
const pictureWaiting = new Map<number, (made: Made) => void>();
const bytesWaiting = new Map<number, (blob: Blob | null) => void>();
let pictureIds = 0;

/** The worker's script: the picture downloaded (one at a time) when it is
 *  given an address, its copy and its sample made. Its own function so a
 *  test can run it. */
export function copyWorkerCode(): string {
  return `const sample = (img) => {
      try {
        const c = new OffscreenCanvas(${SAMPLE}, ${SAMPLE});
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0, ${SAMPLE}, ${SAMPLE});
        return g.getImageData(0, 0, ${SAMPLE}, ${SAMPLE}).data;
      } catch { return null; }
    };
    let line = Promise.resolve();
    self.onmessage = async (e) => {
      const { id, url, width } = e.data;
      let blob = e.data.blob;
      if (!blob) {
        // One download at a time: the first picture whole sooner.
        const got = line.then(() => fetch(url, { credentials: "same-origin" }).then((r) => (r.ok ? r.blob() : null)).catch(() => null));
        line = got.then(() => undefined);
        blob = await got;
        self.postMessage({ id, blob });
        if (!blob) return;
      }
      if (!/^image[/](jpeg|png|webp|bmp|avif)$/.test(blob.type)) { self.postMessage({ id, out: null, px: null }); return; }
      try {
        const full = await createImageBitmap(blob);
        if (full.width <= width) { const px = sample(full); full.close(); self.postMessage({ id, out: null, px }); return; }
        const small = await createImageBitmap(full, { resizeWidth: width, resizeHeight: Math.max(1, Math.round(full.height * width / full.width)), resizeQuality: "high" });
        full.close();
        const px = sample(small);
        const c = new OffscreenCanvas(small.width, small.height);
        const g = c.getContext("2d");
        g.drawImage(small, 0, 0);
        small.close();
        // A picture with no see-through pixel is kept as a JPEG: made and
        // decoded several times faster than a PNG of the same size.
        let clear = false;
        if (blob.type !== "image/jpeg") {
          const a = g.getImageData(0, 0, c.width, c.height).data;
          for (let i = 3; i < a.length; i += 4) if (a[i] < 255) { clear = true; break; }
        }
        const out = await c.convertToBlob({ type: clear ? "image/png" : "image/jpeg", quality: 0.92 });
        self.postMessage({ id, out, px });
      } catch { self.postMessage({ id, out: null, px: null }); }
    };`;
}

/** The worker that makes the copies: made the first time a card needs a
 *  copy, not as the window's script loads — a page left while it loads
 *  (a link followed, an address typed) had WebKit refuse the worker's
 *  `blob:` script, reported as the page's error (2026-10-12). A worker
 *  whose script cannot load answers every copy waiting with none, the
 *  original drawn instead, and none is made again. */
let pictureWorkerMade: Worker | null | undefined;
function pictureWorker(): Worker | null {
  if (pictureWorkerMade !== undefined) return pictureWorkerMade;
  try {
    const code = copyWorkerCode();
    const worker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
    worker.addEventListener("message", (e: MessageEvent<Said>) => {
      const d = e.data;
      if ("blob" in d) {
        bytesWaiting.get(d.id)?.(d.blob ?? null);
        bytesWaiting.delete(d.id);
        return;
      }
      pictureWaiting.get(d.id)?.({ out: d.out ?? null, px: d.px ?? null });
      pictureWaiting.delete(d.id);
    });
    worker.addEventListener("error", (e) => {
      e.preventDefault();
      worker.terminate();
      pictureWorkerMade = null;
      for (const done of bytesWaiting.values()) done(null);
      bytesWaiting.clear();
      for (const done of pictureWaiting.values()) done({ out: null, px: null });
      pictureWaiting.clear();
    });
    pictureWorkerMade = worker;
  } catch {
    pictureWorkerMade = null;
  }
  return pictureWorkerMade;
}

/** The whole address of `src` when it is the window's own server's (the
 *  worker may download it), null otherwise (the app's own scheme, for a
 *  folder of this computer, read by the window). */
function ownAddress(src: string): string | null {
  try {
    const u = new URL(src, location.href);
    return u.origin === location.origin && /^https?:$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}

/** The copy of the picture at `src` for a card, as an address; null when
 *  the picture is small enough, or not one a copy is made of (a drawing, an
 *  animation), and the original is drawn. */
export function pictureCopy(src: string): Promise<string | null> {
  let made = pictureCopies.get(src);
  if (made) {
    // The latest asked last: the ones not asked for longest go first.
    pictureCopies.delete(src);
    pictureCopies.set(src, made);
    const url = copyUrls.get(src);
    if (url !== undefined) {
      copyUrls.delete(src);
      copyUrls.set(src, url);
    }
  } else {
    let said: (px: Uint8ClampedArray | null) => void = () => undefined;
    pictureSamples.set(src, new Promise((r) => (said = r)));
    const mine: Promise<string | null> = (async () => {
      const worker = pictureWorker();
      if (!worker) {
        said(null);
        return null;
      }
      const id = ++pictureIds;
      try {
        const got = new Promise<Made>((resolve) => pictureWaiting.set(id, resolve));
        // The bytes the map's hash reads too: one download, the worker's
        // when it may make it (then it goes on to the copy at once).
        const url = ownAddress(src);
        let there = false;
        let blob = pictureBlobBy(src, () => {
          if (!url) return download(src);
          there = true;
          return new Promise<Blob | null>((r) => {
            bytesWaiting.set(id, r);
            worker.postMessage({ id, url, width: PICTURE_COPY });
          });
        });
        if (there && !(await blob)) {
          // Not downloaded there (refused, not arrived, a page that answers
          // its requests itself): the window asks as for any picture.
          there = false;
          blob = pictureBlob(src);
        }
        if (!there) {
          const b = await blob;
          // A file not arrived yet (sync): not remembered, asked for again.
          if (!b) {
            pictureWaiting.delete(id);
            if (pictureCopies.get(src) === made) forgetCopy(src);
            return null;
          }
          // Its script failed to load meanwhile: no copy.
          if (pictureWorkerMade !== worker) return null;
          worker.postMessage({ id, blob: b, width: PICTURE_COPY });
        }
        const m = await got;
        said(m.px);
        if (!m.out) return null;
        // Forgotten meanwhile (its file changed): not kept, asked for anew.
        if (pictureCopies.get(src) !== made) return null;
        const address = URL.createObjectURL(m.out);
        copyUrls.set(src, address);
        trimCopies();
        return address;
      } catch {
        pictureWaiting.delete(id);
        if (pictureCopies.get(src) === made) forgetCopy(src);
        return null;
      } finally {
        // Whatever came of it, nobody waits on the sample for ever.
        said(null);
      }
    })();
    made = mine;
    pictureCopies.set(src, made);
    trimCopies();
  }
  return made;
}

/** Past `COPIES_MOST`, the copies not asked for longest are let go. */
function trimCopies(): void {
  while (pictureCopies.size > COPIES_MOST) {
    const oldest = pictureCopies.keys().next().value;
    if (oldest === undefined) break;
    forgetCopy(oldest);
  }
}

/** The copy of the picture at `src` let go (its file changed, or it is the
 *  oldest past the most kept): its address revoked, its sample dropped,
 *  made again from the file when asked for. */
export function forgetCopy(src: string): void {
  pictureCopies.delete(src);
  pictureSamples.delete(src);
  const url = copyUrls.get(src);
  if (url === undefined) return;
  copyUrls.delete(src);
  URL.revokeObjectURL(url);
}

/** How many copies are kept, and how many addresses are live (a test's measure). */
export function copyStats(): { copies: number; urls: number } {
  return { copies: pictureCopies.size, urls: copyUrls.size };
}

/** The 24 × 24 sample of the picture at `src` the copy's decode kept
 *  (RGBA); null when it kept none (no copy made of that kind of file, the
 *  worker gone), and undefined when no copy of it was asked for: the
 *  caller reads the picture itself then. */
export function pictureSample(src: string): Promise<Uint8ClampedArray | null> | undefined {
  return pictureSamples.get(src);
}
