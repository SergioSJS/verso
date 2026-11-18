// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// "Mover livre" (ADR 0121 item 5, the maintainer's report of 2026-11-18):
// in Jogar the game master's key moves and plain drags are judged by the
// walls as a player's are; with this switch on (the token's HUD ⋯), or Alt
// held while dragging, his moves pass the walls. This window's choice,
// never written, off when the window opens. Players are never free: the
// server judges every move of theirs whatever this says.

type Listener = (on: boolean) => void;

let free = false;
const listeners = new Set<Listener>();

export const moveFree = {
  /** Whether the game master's moves pass the walls now. */
  on: (): boolean => free,
  set(on: boolean): void {
    if (on === free) return;
    free = on;
    for (const l of [...listeners]) l(free);
  },
  toggle(): void {
    moveFree.set(!free);
  },
  /** Told at each change; returns the way to stop hearing. */
  watch(l: Listener): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
