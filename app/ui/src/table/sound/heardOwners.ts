// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Who works out what this window hears of a scene's positional sources
// (ambience.ts's `setHeardHere`), with no DOM: each board of the window
// that runs its scene tells its own list; the window hears the last one
// told. A board that closes takes only its own list away, so a second
// board open beside it (split view) keeps sounding (review 2026-12-06: the
// first board's close silenced the other until its view moved).

export class HeardOwners<T> {
  private readonly by = new Map<object, T>();
  /** The owners in the order they last told, the latest last. */
  private order: object[] = [];

  /** `owner` hears `list` (null: it no longer works anything out). What the
   *  window hears now: the latest owner's list, or null when none is left. */
  set(owner: object, list: T | null): T | null {
    this.order = this.order.filter((o) => o !== owner);
    if (list === null) this.by.delete(owner);
    else {
      this.by.set(owner, list);
      this.order.push(owner);
    }
    const last = this.order[this.order.length - 1];
    return last === undefined ? null : (this.by.get(last) ?? null);
  }
}
