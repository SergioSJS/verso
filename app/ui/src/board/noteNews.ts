// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Which notes changed since a card last read its own. Every card asks for
// its note again when the folder changes; with the batch naming all it holds
// (`FolderChanged.written`) only the cards of those notes have anything to
// ask. Measured in the review of 2026-12-22: one step of one token made each
// game master's window read 59 files, 576 KB, the same creature's note once
// per token of it, though no note had changed. Pure but for its memory.

/** The batches told so far. */
let count = 0;
/** The last batch that could not say what changed. */
let whole = 0;
/** Per note, the last batch that named it. */
const named = new Map<string, number>();

const same = (path: string): string => path.normalize("NFC").toLowerCase();

/** The folder changed: `paths`, or anything (`null`). */
export function noteNews(paths: Iterable<string> | null): void {
  count++;
  if (paths === null) {
    whole = count;
    named.clear();
    return;
  }
  for (const p of paths) named.set(same(p), count);
}

/** The batches told so far: what a card keeps with what it read. */
export const newsCount = (): number => count;

/** Whether `path` may have changed since the batch `since`. */
export const newsOf = (path: string, since: number): boolean => whole > since || (named.get(same(path)) ?? 0) > since;
