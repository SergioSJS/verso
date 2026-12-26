// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A list of things that never keeps them alive (Fable 2026-11-21 sound-web
// I7): the notes whose column follows the settings (head.ts) were kept in a
// plain Set, so every note opened in a session — its sheet, its editor —
// stayed reachable after its tab closed. Held here by WeakRef: a note gone
// is collected, and its entry dropped the next time the list is walked.

export class WeakList<T extends object> {
  private refs = new Set<WeakRef<T>>();
  private of = new WeakMap<T, WeakRef<T>>();

  /** Kept (once, however often added). */
  add(v: T): void {
    if (this.of.has(v)) return;
    const r = new WeakRef(v);
    this.of.set(v, r);
    this.refs.add(r);
  }

  delete(v: T): void {
    const r = this.of.get(v);
    if (!r) return;
    this.of.delete(v);
    this.refs.delete(r);
  }

  /** Each member still alive and still `kept`; the others leave. */
  each(kept: (v: T) => boolean, fn: (v: T) => void): void {
    for (const r of [...this.refs]) {
      const v = r.deref();
      if (v === undefined) {
        this.refs.delete(r);
        continue;
      }
      if (!kept(v)) {
        this.delete(v);
        continue;
      }
      fn(v);
    }
  }

  /** How many entries are held now (gone ones until the next walk). */
  get size(): number {
    return this.refs.size;
  }
}
