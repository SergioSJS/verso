// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The pictures the table's canvas draws (the scenes' maps, `sceneMaps.ts`;
// the tokens' art, `tokenDraw.ts`), kept between frames with no DOM of its
// own (the Atlas bug hunt of 2026-12-03). Before, each was kept for the
// window's life: a map decoded whole with its halves, a token's art, never
// let go; one that failed once was never asked for again (the scene blank,
// the token in initials until a reload); and a picture's `ready` was the
// first board's only.
//
// Here:
// - a byte budget: past it, the pictures no board drew in its last frame
//   go, the longest undrawn first; what a board draws now is never dropped.
//   A board counts as drawn only what lies in or near its view (`get`); a
//   picture farther off is read ahead while the budget allows (`ahead`),
//   one at a time and no more once the budget has bitten, so under the
//   budget a pan reads nothing again and past it nothing is read, let go
//   and read again in a loop (the review of 2026-12-06: every scene's map
//   was asked for as drawn each frame, and the budget never bit);
// - every picture let go when the last board that holds the cache closes;
// - a read that failed is tried again after a wait that grows, a few times
//   (the board drawn again when the wait is over); then it has given up
//   until the folder's files are listed again (`retryGaveUp`);
// - a file changed on disk is read again, the old picture drawn meanwhile;
// - every board waiting on a picture hears when it can be drawn.

/** What a device can be asked about itself (the page's, by default). */
export type DeviceEnv = {
  matchMedia?: (query: string) => { matches: boolean };
  navigator?: { userAgent?: string; maxTouchPoints?: number; deviceMemory?: number };
};

/** Whether the table's pictures get a phone's limits here (the review of
 *  2026-12-06, *chosen in the code*): a device whose main pointer is a
 *  finger (a phone, a tablet: an iPad's web view holds far less canvas
 *  memory than a computer's, whatever its width), an iPad that says it is
 *  a Mac (a Mac has no touch points), or a browser that says it has 4 GB or
 *  less (`navigator.deviceMemory`, Chromium's only). Asked of the device,
 *  never of the window's width: a computer's window narrowed past the
 *  phone's breakpoint is still a computer. */
export function smallDevice(env: DeviceEnv = globalThis as DeviceEnv): boolean {
  try {
    if (env.matchMedia?.("(pointer: coarse)").matches === true) return true;
    const nav = env.navigator;
    if (!nav) return false;
    if ((nav.maxTouchPoints ?? 0) > 1 && /Macintosh/.test(nav.userAgent ?? "")) return true;
    return typeof nav.deviceMemory === "number" && nav.deviceMemory <= 4;
  } catch {
    return false;
  }
}

/** The waits before each new try of a picture that could not be read, in
 *  ms (~15 s in all): a file that reaches the room before it reaches this
 *  folder by sync, a server restarting, a phone's Wi-Fi. */
export const READ_WAITS: readonly number[] = [1500, 3000, 4500, 6000];

export interface Clock {
  now(): number;
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const realClock: Clock = {
  now: () => (typeof performance !== "undefined" ? performance.now() : Date.now()),
  set: (run, ms) => setTimeout(run, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

/** A picture read, and what it holds in memory (bytes, decoded). */
export type Held<T> = { value: T; bytes: number };

type Entry<T> =
  | { state: "loading"; tries: number; old: Held<T> | null; used: number }
  | { state: "ready"; held: Held<T>; used: number }
  | { state: "failed"; tries: number; due: number | null; timer: unknown };

/** One board's hold on a cache: the pictures it drew in its last frame are
 *  kept; `again` draws it again (a picture given up asked for anew). */
export type Holder = {
  /** A new frame: what the last one drew no longer counts as drawn. */
  begin(): void;
  /** The board closed: let go of its pictures (all of them, with the last board). */
  release(): void;
};

type HolderIn = Holder & { drawn: Set<string>; again: () => void };

export type CacheOptions<T> = {
  /** Read a picture; null when it cannot be read now. */
  read: (src: string) => Promise<Held<T> | null>;
  /** Let a picture's memory go (a bitmap closed, a canvas emptied). */
  free: (value: T) => void;
  /** The bytes the pictures no board draws may hold together. */
  budget: () => number;
  waits?: readonly number[];
  clock?: Clock;
};

export class PictureCache<T> {
  private entries = new Map<string, Entry<T>>();
  private waiting = new Map<string, Set<() => void>>();
  private holders = new Set<HolderIn>();
  private uses = 0;
  /** Reads under way (a picture read ahead waits for none). */
  private reading = 0;
  /** The budget let a picture go: nothing more is read ahead until all is let go. */
  private full = false;
  private readonly waits: readonly number[];
  private readonly clock: Clock;

  constructor(private readonly opts: CacheOptions<T>) {
    this.waits = opts.waits ?? READ_WAITS;
    this.clock = opts.clock ?? realClock;
  }

  /** A board's hold; `again` draws that board again. */
  hold(again: () => void): Holder {
    const h: HolderIn = {
      drawn: new Set(),
      again,
      begin: () => h.drawn.clear(),
      release: () => {
        if (!this.holders.delete(h)) return;
        if (this.holders.size === 0) this.clear();
        else this.trim();
      },
    };
    this.holders.add(h);
    return h;
  }

  /** The picture at `src`, or null while it is read (or could not be);
   *  `ready` is called when it can be drawn, or when a try failed and the
   *  next one is due. Counted as drawn by `by` in its frame. */
  get(src: string, ready: () => void, by: Holder): T | null {
    (by as HolderIn).drawn?.add(src);
    const e = this.entries.get(src);
    if (e?.state === "ready") {
      e.used = ++this.uses;
      return e.held.value;
    }
    if (e?.state === "failed") {
      if (e.due === null) return null;
      if (this.clock.now() < e.due) {
        this.wait(src, ready);
        return null;
      }
      this.wait(src, ready);
      this.start(src, e.tries + 1, null);
      return null;
    }
    this.wait(src, ready);
    if (e?.state === "loading") {
      e.used = ++this.uses;
      return e.old?.value ?? null;
    }
    this.start(src, 0, null);
    return null;
  }

  /** The picture at `src` when no board draws it now but one may soon (it
   *  lies off the view): held as it is, never counted as drawn, so it is
   *  the first to go past the budget. One not held is read only while
   *  nothing else is being read, the pictures are under the budget, and the
   *  budget has never let one go (no read, let go, read again on every
   *  frame); `ready` is called when it comes. One that failed is tried
   *  again when it is drawn. */
  ahead(src: string, ready: () => void): T | null {
    const e = this.entries.get(src);
    if (e?.state === "ready") return e.held.value;
    if (e?.state === "loading") return e.old?.value ?? null;
    if (e || this.full || this.reading > 0 || this.bytes() >= this.opts.budget()) return null;
    this.wait(src, ready);
    this.start(src, 0, null, 0);
    return null;
  }

  /** Whether the picture at `src` could not be read and is no longer tried
   *  (until the folder's files are listed again). */
  gaveUp(src: string): boolean {
    const e = this.entries.get(src);
    return e?.state === "failed" && e.due === null;
  }

  /** The file at `src` changed: read it again, the picture before drawn
   *  meanwhile; one that failed is tried again from the start. */
  refresh(src: string): void {
    const e = this.entries.get(src);
    if (!e) return;
    if (e.state === "ready") return this.start(src, 0, e.held);
    // Being read: read again (what is coming may be the bytes before).
    if (e.state === "loading") return this.start(src, 0, e.old);
    if (e.state === "failed") {
      this.clock.clear(e.timer);
      this.entries.delete(src);
      for (const h of this.holders) h.again();
    }
  }

  /** The folder's files were listed (a file may have arrived): every
   *  picture that gave up is tried again. */
  retryGaveUp(): void {
    let any = false;
    for (const [src, e] of this.entries) {
      if (e.state === "failed" && e.due === null) {
        this.entries.delete(src);
        any = true;
      }
    }
    if (any) for (const h of this.holders) h.again();
  }

  /** Every picture let go, and every board drawn again (a canvas reset by
   *  the graphics process: the pictures made on canvases are blank). */
  drop(): void {
    this.clear();
    for (const h of this.holders) h.again();
  }

  /** The bytes the pictures hold now (a test's measure, and `data-*`). */
  bytes(): number {
    let n = 0;
    for (const e of this.entries.values()) {
      if (e.state === "ready") n += e.held.bytes;
      else if (e.state === "loading" && e.old) n += e.old.bytes;
    }
    return n;
  }

  /** How many pictures are held, read or being read. */
  size(): number {
    return this.entries.size;
  }

  private wait(src: string, ready: () => void): void {
    let set = this.waiting.get(src);
    if (!set) this.waiting.set(src, (set = new Set()));
    set.add(ready);
  }

  private tell(src: string): void {
    const all = this.waiting.get(src);
    this.waiting.delete(src);
    for (const cb of all ?? []) cb();
  }

  /** Read `src`; `used`: its place in the order the pictures go past the
   *  budget (a picture read ahead, 0: before any drawn). */
  private start(src: string, tries: number, old: Held<T> | null, used = ++this.uses): void {
    const entry: Entry<T> = { state: "loading", tries, old, used };
    this.entries.set(src, entry);
    let got: Promise<Held<T> | null>;
    this.reading++;
    try {
      got = this.opts.read(src);
    } catch {
      got = Promise.resolve(null);
    }
    void got
      .catch(() => null)
      .then((held) => {
        this.reading--;
        // Let go meanwhile (the boards closed, the file changed again).
        if (this.entries.get(src) !== entry) {
          if (held) this.opts.free(held.value);
          return;
        }
        if (held) {
          if (old) this.opts.free(old.value);
          this.entries.set(src, { state: "ready", held, used: entry.used });
          this.trim();
        } else if (old) {
          // Changed and not readable now: the picture before stays.
          this.entries.set(src, { state: "ready", held: old, used: entry.used });
        } else {
          const wait = this.waits[tries];
          if (wait === undefined) this.entries.set(src, { state: "failed", tries, due: null, timer: null });
          else {
            const timer = this.clock.set(() => this.tell(src), wait);
            this.entries.set(src, { state: "failed", tries, due: this.clock.now() + wait, timer });
          }
        }
        this.tell(src);
      });
  }

  /** Past the budget, the pictures no board drew in its last frame go, the
   *  longest undrawn first. */
  private trim(): void {
    let total = this.bytes();
    const budget = this.opts.budget();
    if (total <= budget) return;
    const inUse = new Set<string>();
    for (const h of this.holders) for (const s of h.drawn) inUse.add(s);
    const idle = [...this.entries].filter(([src, e]) => e.state === "ready" && !inUse.has(src)).sort((a, b) => (a[1] as { used: number }).used - (b[1] as { used: number }).used);
    for (const [src, e] of idle) {
      if (total <= budget) break;
      if (e.state !== "ready") continue;
      this.full = true;
      this.entries.delete(src);
      this.opts.free(e.held.value);
      total -= e.held.bytes;
    }
  }

  private clear(): void {
    for (const e of this.entries.values()) {
      if (e.state === "ready") this.opts.free(e.held.value);
      else if (e.state === "loading" && e.old) this.opts.free(e.old.value);
      else if (e.state === "failed") this.clock.clear(e.timer);
    }
    this.entries.clear();
    this.waiting.clear();
    this.full = false;
  }
}
