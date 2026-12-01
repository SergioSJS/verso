// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A tab's write over the revision it read (invariant 11), when the file was
// written again from outside with the very text the tab last read or wrote:
// git putting a file back as it was, a sync client or another editor saving
// it unchanged. Its revision moved on, its text did not. Refused as
// "changed", the tab showed both versions — the same text twice — and the
// banner took the view to the top of the file, under the caret of someone
// typing (the maintainer, 2026-12-01). The file is read again: holding the
// text the tab knows, its revision becomes the tab's and the write goes over
// it once more, so nothing on disk is lost. Anything else stays refused.

type Answer<T, E> = { status: "ok"; data: T } | { status: "error"; error: E };
type Seen = { revision: string; text: string } | null;

/** `write` over `tab.revision`; refused as `changed` over a file that holds
 *  `tab.seen`'s text, `write` again over the file's revision now. */
export async function writeOverSeen<T, E extends { kind: string }>(
  tab: { revision: string; seen: Seen },
  write: (revision: string) => Promise<Answer<T, E>>,
  read: () => Promise<Answer<{ text: string; revision: string }, unknown>>,
): Promise<Answer<T, E>> {
  const first = await write(tab.revision);
  const seen = tab.seen;
  if (first.status === "ok" || first.error.kind !== "changed" || seen === null) return first;
  const now = await read();
  if (now.status !== "ok" || now.data.text !== seen.text) return first;
  tab.revision = now.data.revision;
  tab.seen = { revision: now.data.revision, text: now.data.text };
  return write(now.data.revision);
}
