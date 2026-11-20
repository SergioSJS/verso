// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/* The window's side of the grid guess (the memo `grid-align-2026-11-19.md`
 * §3.2): the picture handed to a worker of its own (`gridDetectWorker.ts`,
 * built to `dist/grid-detect-worker.js`), which decodes, reduces, analyses
 * and keeps the reduced picture's edges for the live support. Nothing of it
 * runs on the main thread: with no worker, the guess is the file's name or
 * none (`noWorker`). A guess is kept by the picture's SHA-256 when one is
 * given (the anchor's hash), so a picture is analysed once.
 *
 * The worker is made the first time a guess is asked for, not as the window
 * loads (as `pictureCopy.ts`'s, for the same reason). A worker whose script
 * cannot load answers every guess waiting with `noWorker`, and none is made
 * again. */

import { asset } from "../version";
import type { GridIn, Support } from "./gridDetect";
import { decide, readName, sizeSuggestions, type Guess } from "./gridGuess";
import type { Uvtt } from "../uvtt/read";

export const WORKER_FILE = "grid-detect-worker.js";

export type DetectOpts = {
  /** The picture's SHA-256: the guess is kept by it. */
  hash?: string;
  /** The Universal VTT file's reading, when the picture came from one: its grid, no analysis. */
  uvtt?: Pick<Uvtt, "cell"> | null;
  /** The picture's size, when known: the name's columns × rows are read without the worker. */
  width?: number;
  height?: number;
  budgetMs?: number;
  rotation?: boolean;
  signal?: AbortSignal;
};

/** A guess, with the handle of the edges the worker keeps for [`supportOf`]
 *  (null when it keeps none), and the picture's size. */
export type ClientGuess = Guess & { handle: number | null; width: number; height: number };

type Said = { id?: number; guess?: Guess; handle?: number | null; width?: number; height?: number; support?: Support | null; evicted?: number };

const guesses = new Map<string, Promise<ClientGuess>>();
const GUESSES_KEPT = 16;
const waiting = new Map<number, (d: Said | null) => void>();
const alive = new Set<number>();
let ids = 0;

let made: Worker | null | undefined;
function worker(): Worker | null {
  if (made !== undefined) return made;
  if (typeof Worker === "undefined") return (made = null);
  try {
    const w = new Worker(asset(WORKER_FILE));
    w.addEventListener("message", (e: MessageEvent<Said>) => {
      const d = e.data;
      if (d.evicted !== undefined) {
        alive.delete(d.evicted);
        return;
      }
      if (d.id === undefined) return;
      waiting.get(d.id)?.(d);
      waiting.delete(d.id);
    });
    w.addEventListener("error", (e) => {
      e.preventDefault();
      w.terminate();
      made = null;
      alive.clear();
      for (const done of waiting.values()) done(null);
      waiting.clear();
    });
    made = w;
  } catch {
    made = null;
  }
  return made;
}

const without = (fileName: string, opts: DetectOpts, failure?: "noWorker" | "cancelled"): ClientGuess => {
  const w = opts.width ?? 0, h = opts.height ?? 0;
  const g = decide({ name: readName(fileName, w, h), suggestions: w && h ? sizeSuggestions(w, h) : [], uvtt: opts.uvtt ?? null, ...(failure ? { failure } : {}) });
  return { ...g, handle: null, width: w, height: h };
};

/** Guess the grid of the picture `blob` named `fileName` (UVTT, name,
 *  analysis; the size's cells as suggestions). Never rejects. */
export function detectGrid(blob: Blob, fileName: string, opts: DetectOpts = {}): Promise<ClientGuess> {
  if (opts.uvtt) return Promise.resolve(without(fileName, opts));
  if (opts.width && opts.height && readName(fileName, opts.width, opts.height).gridless !== null) return Promise.resolve(without(fileName, opts));
  const key = opts.hash;
  const kept = key ? guesses.get(key) : undefined;
  if (kept) return kept;
  const w = worker();
  if (!w) return Promise.resolve(without(fileName, opts, "noWorker"));
  const id = ++ids;
  const asked = new Promise<ClientGuess>((resolve) => {
    const cancel = (): void => {
      w.postMessage({ op: "cancel", id });
      waiting.delete(id);
      resolve(without(fileName, opts, "cancelled"));
    };
    if (opts.signal?.aborted) return cancel();
    opts.signal?.addEventListener("abort", cancel, { once: true });
    waiting.set(id, (d) => {
      opts.signal?.removeEventListener("abort", cancel);
      if (!d || !d.guess) return resolve(without(fileName, opts, "noWorker"));
      if (d.handle != null) alive.add(d.handle);
      resolve({ ...d.guess, handle: d.handle ?? null, width: d.width ?? 0, height: d.height ?? 0 });
    });
    w.postMessage({ op: "detect", id, blob, fileName, budgetMs: opts.budgetMs, rotation: opts.rotation });
  });
  if (key) {
    guesses.set(key, asked);
    while (guesses.size > GUESSES_KEPT) guesses.delete(guesses.keys().next().value as string);
    // a cancelled or failed guess is asked again next time
    void asked.then((g) => {
      if (g.reason.kind === "cancelled" || g.reason.kind === "noWorker" || g.reason.kind === "unreadable") guesses.delete(key);
    });
  }
  return asked;
}

/** The picture's edges kept by the worker with no analysis (the live count
 *  when detection is off): its handle and size, or null. Never rejects. */
export function edgesFor(blob: Blob): Promise<{ handle: number; width: number; height: number } | null> {
  const w = worker();
  if (!w) return Promise.resolve(null);
  const id = ++ids;
  return new Promise((resolve) => {
    waiting.set(id, (d) => {
      if (!d || d.handle == null) return resolve(null);
      alive.add(d.handle);
      resolve({ handle: d.handle, width: d.width ?? 0, height: d.height ?? 0 });
    });
    w.postMessage({ op: "edges", id, blob });
  });
}

/** One support asked at a time; a newer ask replaces the one waiting
 *  (which gets null), so a drag shows the latest grid's figure. */
let busy = false;
let next: { handle: number; grid: GridIn; resolve: (s: Support | null) => void } | null = null;

function pump(): void {
  const w = made;
  if (busy || !next || !w) return;
  const q = next;
  next = null;
  busy = true;
  const id = ++ids;
  waiting.set(id, (d) => {
    busy = false;
    q.resolve(d?.support ?? null);
    pump();
  });
  w.postMessage({ op: "support", id, handle: q.handle, grid: { type: q.grid.type, cellX: q.grid.cellX, cellY: q.grid.cellY, angle: q.grid.angle, origin: [q.grid.origin[0], q.grid.origin[1]] } });
}

/** The share of the grid's lines lying on the map's lines (`gridDetect.ts`'s
 *  `support`), for the picture of `handle`: 4 to 6 ms of the worker's at
 *  2048 px (measured on two maps of 2048 × 1536, M3 Max). Null when the worker keeps no edges for it (a newer picture
 *  pushed them out: two are kept), or when a newer ask replaced this one. */
export function supportOf(handle: number | null, grid: GridIn): Promise<Support | null> {
  if (handle === null || !made || !alive.has(handle)) return Promise.resolve(null);
  return new Promise((resolve) => {
    next?.resolve(null);
    next = { handle, grid, resolve };
    pump();
  });
}

/** The worker may let go of the picture's edges (the strip closed). */
export function dropSupport(handle: number | null): void {
  if (handle === null || !made) return;
  alive.delete(handle);
  made.postMessage({ op: "drop", handle });
}
