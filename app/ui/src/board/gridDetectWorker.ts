// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* The worker that guesses a map's grid (`gridDetect.ts`, `gridGuess.ts`):
 * built alone to `dist/grid-detect-worker.js` (a classic script, as the
 * desktop's WebKit, a browser and the harness all load one from the page's
 * own origin, `worker-src 'self'`), made by `gridDetectClient.ts`.
 *
 * The picture is decoded once (`createImageBitmap`); a picture over 8192 px
 * on its longest side is refined on a copy of 8192 (the memo's §3.2). The
 * analysis reads a copy of ≤ 2048 px; full resolution is read in rectangles
 * through one `OffscreenCanvas` (strips of 512 rows, windows of 2048²), the
 * bitmap closed when the guess is made. The reduced picture's edges are kept
 * for the live support (`support`) of the last two pictures.
 *
 *   in   { op: "detect", id, blob, fileName, budgetMs?, rotation? }
 *        { op: "support", id, handle, grid }   { op: "cancel", id }   { op: "drop", handle }
 *   out  { id, guess, handle, width, height }  { id, support }  { evicted: handle } */

import { detectGrid, edgesOfPicture, support, type Edges, type GridIn, type Picture } from "./gridDetect";
import { decide, guessGrid, readName, sizeSuggestions, skipsAnalysis } from "./gridGuess";

const SMALL = 2048;
const REFINE = 8192;
const KEEP = 2;

type Ctx = { postMessage(m: unknown): void; onmessage: ((e: MessageEvent) => void) | null };
const ctx = self as unknown as Ctx;

const kept = new Map<number, Edges>();
const jobs = new Map<number, { aborted: boolean }>();
let handles = 0;

/** A turn of the event loop, so a cancel is read between two strips. */
const channel = typeof MessageChannel !== "undefined" ? new MessageChannel() : null;
const waiting: (() => void)[] = [];
if (channel) channel.port1.onmessage = () => waiting.shift()?.();
const yieldNow = (): Promise<void> =>
  new Promise((r) => {
    if (!channel) return void setTimeout(r, 0);
    waiting.push(r);
    channel.port2.postMessage(0);
  });

function pixelsOf(bmp: ImageBitmap): Picture {
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  return { w: bmp.width, h: bmp.height, data: g.getImageData(0, 0, bmp.width, bmp.height).data, channels: 4 };
}

const fit = (W: number, H: number, side: number): { resizeWidth: number; resizeHeight: number } => {
  const k = side / Math.max(W, H);
  return { resizeWidth: Math.max(1, Math.round(W * k)), resizeHeight: Math.max(1, Math.round(H * k)) };
};

async function detect(d: { id: number; blob: Blob; fileName: string; budgetMs?: number; rotation?: boolean }): Promise<void> {
  const job = { aborted: false };
  jobs.set(d.id, job);
  const t0 = performance.now();
  let full: ImageBitmap | null = null;
  let ref: ImageBitmap | null = null;
  try {
    try {
      full = await createImageBitmap(d.blob);
    } catch {
      ctx.postMessage({ id: d.id, guess: decide({ name: readName(d.fileName, 0, 0), suggestions: [], failure: "unreadable" }), handle: null, width: 0, height: 0 });
      return;
    }
    const W = full.width, H = full.height;
    const decodeMs = performance.now() - t0;
    const name = readName(d.fileName, W, H);
    const suggestions = sizeSuggestions(W, H);
    if (skipsAnalysis(name)) {
      ctx.postMessage({ id: d.id, guess: decide({ name, suggestions }), handle: null, width: W, height: H });
      return;
    }
    let t = performance.now();
    ref = Math.max(W, H) > REFINE ? await createImageBitmap(full, { ...fit(W, H, REFINE), resizeQuality: "high" }) : full;
    if (ref !== full) {
      full.close();
      full = null;
    }
    const fullW = ref.width, fullH = ref.height;
    const reduced = Math.max(fullW, fullH) > SMALL;
    const smallBmp = reduced ? await createImageBitmap(ref, { ...fit(fullW, fullH, SMALL), resizeQuality: "high" }) : ref;
    const small = pixelsOf(smallBmp);
    if (smallBmp !== ref) smallBmp.close();
    const reduceMs = performance.now() - t;
    let readMs = 0;
    let canvas: OffscreenCanvas | null = null;
    const source = ref;
    const read = async (x: number, y: number, w: number, h: number): Promise<Picture> => {
      await yieldNow();
      t = performance.now();
      if (!canvas || canvas.width !== w || canvas.height !== h) canvas = new OffscreenCanvas(w, h);
      const g = canvas.getContext("2d", { willReadFrequently: true })!;
      g.clearRect(0, 0, w, h);
      g.drawImage(source, x, y, w, h, 0, 0, w, h);
      const px: Picture = { w, h, data: g.getImageData(0, 0, w, h).data, channels: 4 };
      readMs += performance.now() - t;
      return px;
    };
    const made: { edges: Edges | null } = { edges: null };
    const guess = await guessGrid({
      fileName: d.fileName,
      width: W,
      height: H,
      detect: async (hints) => {
        const r = await detectGrid({ small, fullW, fullH, imageW: W, imageH: H, read: reduced ? read : null }, { hints, budgetMs: d.budgetMs, rotation: d.rotation, signal: job });
        made.edges = r.edges;
        return r.result;
      },
    });
    if (guess.found) Object.assign(guess.found.ms, { decode: decodeMs, reduce: reduceMs, read: readMs, all: performance.now() - t0 });
    let handle: number | null = null;
    if (made.edges && !job.aborted) {
      handle = ++handles;
      kept.set(handle, made.edges);
      while (kept.size > KEEP) {
        const old = kept.keys().next().value as number;
        kept.delete(old);
        ctx.postMessage({ evicted: old });
      }
    }
    ctx.postMessage({ id: d.id, guess, handle, width: W, height: H });
  } catch {
    ctx.postMessage({ id: d.id, guess: decide({ name: readName(d.fileName, 0, 0), suggestions: [], failure: "unreadable" }), handle: null, width: 0, height: 0 });
  } finally {
    ref?.close();
    full?.close();
    jobs.delete(d.id);
  }
}

/** The picture's edges alone, no analysis (the strip's live count when
 *  detection is off: a phone, or the setting): decoded and reduced as a
 *  detection would, kept under a handle. */
async function edgesOnly(d: { id: number; blob: Blob }): Promise<void> {
  let full: ImageBitmap | null = null;
  try {
    full = await createImageBitmap(d.blob);
    const W = full.width, H = full.height;
    const small = Math.max(W, H) > SMALL ? await createImageBitmap(full, { ...fit(W, H, SMALL), resizeQuality: "high" }) : full;
    const px = pixelsOf(small);
    if (small !== full) small.close();
    const handle = ++handles;
    kept.set(handle, edgesOfPicture(px, W, H));
    while (kept.size > KEEP) {
      const old = kept.keys().next().value as number;
      kept.delete(old);
      ctx.postMessage({ evicted: old });
    }
    ctx.postMessage({ id: d.id, handle, width: W, height: H });
  } catch {
    ctx.postMessage({ id: d.id, handle: null, width: 0, height: 0 });
  } finally {
    full?.close();
  }
}

ctx.onmessage = (e: MessageEvent) => {
  const d = e.data as { op: string; id: number; handle?: number; grid?: GridIn; blob?: Blob; fileName?: string; budgetMs?: number; rotation?: boolean };
  if (d.op === "edges" && d.blob) void edgesOnly({ id: d.id, blob: d.blob });
  else if (d.op === "detect" && d.blob) void detect({ id: d.id, blob: d.blob, fileName: d.fileName ?? "", budgetMs: d.budgetMs, rotation: d.rotation });
  else if (d.op === "cancel") {
    const j = jobs.get(d.id);
    if (j) j.aborted = true;
  } else if (d.op === "support") {
    const edges = d.handle !== undefined ? kept.get(d.handle) : undefined;
    ctx.postMessage({ id: d.id, support: edges && d.grid ? support(edges, d.grid) : null });
  } else if (d.op === "drop" && d.handle !== undefined) kept.delete(d.handle);
};
