// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The − and + of a token's hit points, one after another (Atlas bug hunt
// 2026-12-03). Each step reads the note, changes the value and writes it
// over the revision it read (invariant 11); a write takes a while (an
// atomic write with its fsync, or a round trip to the server), so a quick
// second click read the same revision as the first and was refused as
// changed: hits were lost. Steps of one note wait for the one before, so
// each reads what the last wrote; nothing else is queued.

const turns = new Map<string, Promise<unknown>>();

/** Run `step` once every step of `key` asked before it has finished. */
export function inTurn<T>(key: string, step: () => Promise<T>): Promise<T> {
  const before = turns.get(key) ?? Promise.resolve();
  const run = before.then(step, step);
  const after = run.then(
    () => undefined,
    () => undefined,
  );
  turns.set(key, after);
  void after.then(() => {
    if (turns.get(key) === after) turns.delete(key);
  });
  return run;
}
