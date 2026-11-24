// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The file tree's ⌘Z and ⌘⇧Z one at a time (files.ts): a key pressed while
// the previous undo or redo is still moving files waits for it and runs
// after it — never dropped, never run beside it. A ⌘Z pressed as a redo
// ended was taken by the redo still running and did nothing (the WebKit
// runs of tree-selection, 2026-11-24). A move back that fails ends the
// wait: its failure is said, and the keys after it are not run on a stack
// that is no longer the one they were pressed on.

export type Turns<C> = {
  /** Run `c` now, or after the one running: whether it is taken (false:
   *  nothing to undo or redo, and nothing running). */
  ask: (c: C) => boolean;
  /** A move back is under way. */
  busy: () => boolean;
  /** The keys waiting are forgotten (another folder, a press elsewhere). */
  clear: () => void;
};

/** `run(c)` starts one undo or redo: null when there is nothing to do, else
 *  its end (true: done; false: failed). */
export function undoTurns<C>(run: (c: C) => Promise<boolean> | null): Turns<C> {
  let running = false;
  let waiting: C[] = [];
  const ask = (c: C): boolean => {
    if (running) {
      waiting.push(c);
      return true;
    }
    const p = run(c);
    if (!p) return false;
    running = true;
    void p.then(
      (ok) => next(ok),
      () => next(false),
    );
    return true;
  };
  const next = (ok: boolean): void => {
    running = false;
    if (!ok) {
      waiting = [];
      return;
    }
    // The next key waiting; one with nothing to do takes the one after it.
    while (waiting.length > 0 && !ask(waiting.shift() as C));
  };
  return { ask, busy: () => running, clear: () => void (waiting = []) };
}
