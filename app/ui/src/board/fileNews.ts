// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The folder's files changed on disk (the watcher, a sync; `changes.ts`),
// told to the boards by path: a picture they keep read (a map, a token's
// art, a card's copy) is read again (the Atlas bug hunt of 2026-12-03: art
// changed under the same name was drawn as before until a reload).

type Listener = (paths: ReadonlySet<string>) => void;
const listeners = new Set<Listener>();

/** Hear the paths that changed; returns how to stop. */
export function onFilesChanged(cb: Listener): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** These paths changed on disk. */
export function filesChanged(paths: Iterable<string>): void {
  if (listeners.size === 0) return;
  const set = new Set<string>();
  for (const p of paths) set.add(p.normalize("NFC"));
  if (set.size === 0) return;
  for (const cb of [...listeners]) cb(set);
}
