// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the light's canvas (`useLightGlow.ts`) keeps between paints, with
// no DOM (Fable 2026-11-21 board-ui I2, I3, M11): the scenes as lit are
// made again only when what they are made of changes (the scenes, the
// doors, the elements, a picture decoded), so a pan, a zoom or a flicker's
// tick only composites; the flicker's clock runs only while a flickering
// scene meets the view; a scene's walls are named by a generation that
// changes with any wall (not the first fifty of them); a player's glow
// that is being decoded is drawn as the one before it, never as none.

import type { LitScene } from "./lightGlow";
import type { ViewNow } from "./sceneDraw";

/** A stamp of the board's elements: changes when any element is added,
 *  removed or changed (Excalidraw bumps `version` and `versionNonce` on
 *  every change). One pass, no allocation. */
export function elementsStamp(els: readonly { id: string; version?: number; versionNonce?: number }[]): string {
  let h = 0x811c9dc5;
  let v = 0;
  for (const e of els) {
    h = Math.imul(h ^ (e.versionNonce ?? 0), 16777619);
    v += e.version ?? 0;
  }
  return `${els.length}:${v}:${h >>> 0}`;
}

/** Whether a box meets the view (board units, the view's scroll and zoom). */
export function meetsView(box: { x: number; y: number; width: number; height: number }, v: ViewNow): boolean {
  if (v.zoom <= 0 || v.width <= 0 || v.height <= 0) return false;
  const x = (box.x + v.scrollX) * v.zoom;
  const y = (box.y + v.scrollY) * v.zoom;
  const w = box.width * v.zoom;
  const h = box.height * v.zoom;
  return x + w > 0 && y + h > 0 && x < v.width && y < v.height;
}

/** Whether anything that flickers is on the screen now: a dark scene off
 *  the view never keeps the flicker's clock running. */
export const flickersInView = (scenes: readonly LitScene[], v: ViewNow): boolean =>
  scenes.some((s) => s.gloom > 0 && (s.glow?.waver === true || s.lights.some((l) => l.flicker)) && meetsView(s.box, v));

/** A short name for a scene's light-stopping walls: the same while they are
 *  the same, a new one when any of them changes (all of them compared, once
 *  per change of the scene or the doors). */
export class WallGen {
  private seen = new Map<string, { json: string; gen: number }>();
  private next = 0;
  of(scene: string, segs: readonly (readonly number[])[]): string {
    const json = JSON.stringify(segs);
    const was = this.seen.get(scene);
    if (was && was.json === json) return `${was.gen}`;
    const gen = ++this.next;
    this.seen.set(scene, { json, gen });
    return `${gen}`;
  }
}

/** A memo of one value by a list of inputs compared by identity. */
export class Memo<T> {
  private keys: readonly unknown[] | null = null;
  private value: T | undefined;
  get(keys: readonly unknown[], make: () => T): T {
    if (this.keys && this.keys.length === keys.length && this.keys.every((k, i) => Object.is(k, keys[i]))) return this.value as T;
    this.value = make();
    this.keys = keys;
    return this.value;
  }
  clear(): void {
    this.keys = null;
    this.value = undefined;
  }
}

/** The picture a scene showed last, per scene and kind: while a new one is
 *  decoded (`"wait"`), the last one stands, so a lit area never blinks dark. */
export class LastShown<T> {
  private last = new Map<string, T | null>();
  take(scene: string, got: T | null | "wait"): T | null {
    if (got === "wait") return this.last.get(scene) ?? null;
    this.last.set(scene, got);
    return got;
  }
}

/** A player's served pictures (her glow's, her sight's), decoded by key. A
 *  few are kept, the oldest dropped first (a phone's web view stops drawing
 *  canvases once too many are held: the phone test of 2026-11-22) — but
 *  never one the scenes as lit asked for in their last making (`begin`):
 *  with more keys needed than were kept, each decode dropped one another
 *  scene needed, whose decode dropped the next, for ever (the Atlas bug
 *  hunt of 2026-12-03: 7 needed, 2000 decodes and still going). */
export class Served<T> {
  private held = new Map<string, T | null | "wait">();
  private asked = new Set<string>();
  constructor(private readonly most: number) {}
  /** A new making of the scenes: what it asks for is what is in use. */
  begin(): void {
    this.asked = new Set();
  }
  /** The picture by `key`, `"wait"` while `make` decodes it; `done` is
   *  called once it is kept. */
  get(key: string, make: () => Promise<T | null>, done: () => void): T | null | "wait" {
    this.asked.add(key);
    const hit = this.held.get(key);
    if (hit !== undefined) return hit;
    this.held.set(key, "wait");
    void make()
      .catch(() => null)
      .then((got) => {
        // Dropped meanwhile (`clear`): not kept.
        if (this.held.get(key) !== "wait") return;
        this.held.set(key, got);
        for (const k of [...this.held.keys()]) {
          if (this.held.size <= this.most) break;
          if (k === key || this.asked.has(k)) continue;
          this.held.delete(k);
        }
        done();
      });
    return "wait";
  }
  /** Every picture dropped (the canvases were reset: they are blank). */
  clear(): void {
    this.held.clear();
  }
  get size(): number {
    return this.held.size;
  }
}
