// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A connection that died without closing (the review of 2026-12-22): a
// router whose uplink fell, a phone in a tunnel, a server frozen. The
// browser's WebSocket says nothing of it for minutes, and only the server
// pings, which a page never sees: the board went on saying "ao vivo" over
// moves nobody received.
//
// Nothing is sent to keep watch. A request that went out and met silence is
// what starts it, and a board or a note open together makes one by itself
// (the presence, renewed every 15 s): a window that asks nothing has
// nothing to lose, and its phone's radio sleeps. The page's own clock:
//
// - `QUIET` after a request with nothing heard, the server is asked over
//   another connection (`reach`), so that an answer that is merely slow — a
//   large file on a poor link, a folder being indexed — is not taken for a
//   dead link: that one the server still answers;
// - out of reach, the connection is dead (`dead`): the window takes it as
//   closed, with the words and the way back a closed one has;
// - in reach, it is looked at again every `AGAIN`; after `SILENT` with
//   nothing at all heard on it, a light question is asked on the connection
//   itself, and no answer to that says it is dead though the server is not.
//   Twice as long is waited the next time, so a link that is only very slow
//   is not cut over and over.

/** How long a request waits before the server is asked another way: a
 *  round of a poor mobile link with room to spare, short enough that a
 *  second move is not made into the void. */
export const QUIET = 5_000;
/** How often a silent connection to a server in reach is looked at. */
export const AGAIN = 10_000;
/** How long one may stay silent before it is asked on itself. */
export const SILENT = 60_000;

export type LinkWatchDeps = {
  now: () => number;
  later: (f: () => void, ms: number) => number;
  cancel: (id: number) => void;
  /** Whether requests of the window wait for an answer. */
  waiting: () => boolean;
  /** The bytes that have not left yet. */
  unsent: () => number;
  /** Whether the server answers over another connection, within a time. */
  reach: () => Promise<boolean>;
  /** A light question on the connection itself; its answer is `heard`. */
  ask: () => void;
  /** The connection is dead: take it as closed. */
  dead: () => void;
};

export class LinkWatch {
  /** Since when something was asked and nothing heard; null: nothing is
   *  waited for. */
  private since: number | null = null;
  private timer: number | null = null;
  private probing = false;
  private askedOnIt = false;
  private unsent = 0;
  private silent = SILENT;
  /** Grows with each stop: what was asked before one says nothing after. */
  private life = 0;

  private readonly deps: LinkWatchDeps;

  constructor(deps: LinkWatchDeps) {
    this.deps = deps;
  }

  /** A request went out on the connection. */
  asked(): void {
    if (this.since === null) this.since = this.deps.now();
    this.unsent = Math.max(this.unsent, this.deps.unsent());
    this.wake(QUIET);
  }

  /** Something came in on it. */
  heard(): void {
    this.askedOnIt = false;
    this.since = this.deps.waiting() ? this.deps.now() : null;
  }

  /** The browser says the network went, or the page came back after a
   *  while: looked at now, whatever is waited for. */
  look(): void {
    if (this.since === null) this.since = this.deps.now();
    this.deps.ask();
    void this.probe();
  }

  /** The connection closed, or another took its place. */
  stop(): void {
    this.life++;
    if (this.timer !== null) this.deps.cancel(this.timer);
    this.timer = null;
    this.since = null;
    this.probing = false;
    this.askedOnIt = false;
    this.unsent = 0;
  }

  private wake(ms: number): void {
    if (this.timer !== null || this.probing) return;
    this.timer = this.deps.later(() => {
      this.timer = null;
      this.check();
    }, ms);
  }

  private check(): void {
    if (this.since === null) return;
    const quiet = this.deps.now() - this.since;
    if (quiet < QUIET) return this.wake(QUIET - quiet);
    // A picture on its way up says nothing until it is whole: what is
    // still leaving is a link that works.
    const left = this.deps.unsent();
    if (left < this.unsent) {
      this.unsent = left;
      return this.wake(QUIET);
    }
    this.unsent = left;
    void this.probe();
  }

  private async probe(): Promise<void> {
    if (this.probing) return;
    this.probing = true;
    const life = this.life;
    const at = this.since;
    const there = await this.deps.reach().catch(() => false);
    if (life !== this.life) return;
    this.probing = false;
    // Heard meanwhile: alive, whatever the other connection said.
    if (this.since === null) return;
    if (this.since !== at) return this.wake(QUIET);
    if (!there) return this.deps.dead();
    if (this.deps.now() - this.since < this.silent) return this.wake(AGAIN);
    if (this.askedOnIt) {
      this.silent *= 2;
      return this.deps.dead();
    }
    this.askedOnIt = true;
    this.deps.ask();
    this.wake(AGAIN);
  }
}
