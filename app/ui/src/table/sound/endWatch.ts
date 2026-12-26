// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Who moves the table's music on when a track ends (run.ts `watchEnd`),
// with no DOM. Every window of the game master checks the end once a
// second, but only the one that asked for the track knows the scene it came
// from: that one plays the next or stops it; any other does nothing (the
// game master's desktop and phone at one table: the phone, knowing no
// scene, stopped the playlist after its first track, Atlas bug hunt
// 2026-12-03). Each track is moved on once; a revision that went back (the
// server's music dropped and started again, another table) is a new track.
//
// The window keeps what it asked for across a rejoin of the same table (a
// reconnect, a switch flipped: run.ts `setSoundSource`); and a track past
// its end for `UNOWNED_MS` that nobody moved on (the window that asked for
// it closed) is stopped by any window of the game master's, the server
// refusing all but the first stop, which names the track's revision
// (review 2026-12-06).

/** How long past its end a track nobody moves on waits before a window of
 *  the game master's that did not ask for it stops it. */
export const UNOWNED_MS = 3000;

export type Heard = { path: string | null; revision: number };

export class EndWatch {
  /** The track this window asked for, not yet heard back. */
  private asked: string | null = null;
  /** The track playing that this window asked for. */
  private ours: string | null = null;
  /** The track (path and revision) already moved on. */
  private done: string | null = null;
  private last = -1;

  /** This window asks the table to play `path`. */
  asking(path: string): void {
    this.asked = path;
  }

  /** What the table plays now, as this window was told. */
  heard(m: Heard | null): void {
    const path = m?.path ?? null;
    if (path !== null && path === this.asked) {
      this.ours = path;
      this.asked = null;
    } else if (path !== this.ours) this.ours = null;
    if (m && m.revision < this.last) this.done = null;
    this.last = m ? m.revision : -1;
  }

  /** Another source (a table joined or left): nothing of the last one holds. */
  reset(): void {
    this.asked = null;
    this.ours = null;
    this.done = null;
    this.last = -1;
  }

  /** Whether this window moves the ended track `m` on now (once). */
  moveOn(m: Heard): boolean {
    if (m.path === null || m.path !== this.ours) return false;
    const key = `${m.path}\u0000${m.revision}`;
    if (this.done === key) return false;
    this.done = key;
    return true;
  }

  /** Whether this window stops the ended track `m`, which it did not ask
   *  for and nobody moved on (once; the caller waits `UNOWNED_MS`). */
  unowned(m: Heard): boolean {
    if (m.path === null || m.path === this.ours) return false;
    const key = `${m.path}\u0000${m.revision}`;
    if (this.done === key) return false;
    this.done = key;
    return true;
  }
}

/** A track of a list (`tracks`) did not load or decode in the window that
 *  runs the list (decided 2026-12-06): the next track that has not failed
 *  in this pass (`failed`, the one just failed included), wrapping when the
 *  list loops; `to` null at the end of a list that does not loop; `all`
 *  when every track failed, so the list stops instead of spinning. */
export function afterFailure(tracks: readonly string[], loop: boolean, path: string, failed: ReadonlySet<string>): { to: string | null; all: boolean } {
  if (tracks.length > 0 && tracks.every((t) => failed.has(t))) return { to: null, all: true };
  const i = tracks.indexOf(path);
  if (i < 0) return { to: null, all: false };
  for (let step = 1; step < tracks.length; step++) {
    const j = i + step;
    if (j >= tracks.length && !loop) break;
    const t = tracks[j % tracks.length]!;
    if (!failed.has(t)) return { to: t, all: false };
  }
  return { to: null, all: false };
}
