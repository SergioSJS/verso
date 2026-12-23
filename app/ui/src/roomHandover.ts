// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import type * as Y from "yjs";

/* A note shows its text before its room is joined. What is typed in that
 * short while is one edit over the text shown; when the room joins, the same
 * edit goes into the room's text, so nothing typed is lost and nothing is
 * in twice. */

/** One edit: `from`..`to` of the base text replaced by `insert`. */
export type Edit = { from: number; to: number; insert: string };

/** The one edit that turns `base` into `typed` (common start and end kept),
 *  or null when they are the same. */
export function edited(base: string, typed: string): Edit | null {
  if (base === typed) return null;
  let from = 0;
  const max = Math.min(base.length, typed.length);
  while (from < max && base[from] === typed[from]) from++;
  let end = 0;
  while (end < max - from && base[base.length - 1 - end] === typed[typed.length - 1 - end]) end++;
  return { from, to: base.length - end, insert: typed.slice(from, typed.length - end) };
}

/** Whether `b` is `a` typed on: the same place, `a`'s words at its start. */
const goesOn = (a: Edit | null, b: Edit | null): boolean => a !== null && b !== null && a.from === b.from && a.to === b.to && b.insert.startsWith(a.insert);

/** The text `typed` was typed over, for a note read again as `now` under the
 *  person writing it: `now` itself where the tab had seen it (`seen`, the
 *  last first), where it holds all that was typed, or where it stopped in
 *  the middle of the words being typed — a room that closed took their
 *  start, or its file was written just before them. Else the last text seen:
 *  others changed the note, and the edit goes over theirs. */
export function baseOf(now: string, typed: string, seen: readonly string[]): string {
  const last = seen[0];
  if (last === undefined || now === typed || seen.includes(now)) return now;
  if (seen.includes(typed)) return typed;
  if (goesOn(edited(last, now), edited(last, typed)) || goesOn(edited(now, last), edited(now, typed))) return now;
  return last;
}

/** What a text's room that closed had of what this window typed, one for
 *  every holder of it — two tabs of a note, a tab and a board's card: the
 *  text on their screens then (`text`), typed over `base`, and whether one
 *  of them has `put` it into the room there is now. Each put it there on
 *  its own, and the words were in the note twice (2026-12-22). */
export type Held = { readonly base: string; readonly text: string; put: boolean };

/** The text a holder's own was typed over, as the room there is now stands:
 *  once another put what they shared, only what it typed since is its own. */
export const heldBase = (h: Held): string => (h.put ? h.text : h.base);

/** Put `edit` (over `base`) into the room's `text`. Where the room holds
 *  the base text as it was, the edit lands as made. Where others changed it
 *  meanwhile, the deleted part is looked for in the room's text, near where
 *  it was; if it is not there, only the insertion goes (typing is never
 *  dropped). */
export function applyToRoom(text: Y.Text, base: string, edit: Edit): void {
  const { from, to, insert } = placed(text.toString(), base, edit);
  const apply = (): void => {
    if (to > from) text.delete(from, to - from);
    if (insert) text.insert(from, insert);
  };
  if (text.doc) text.doc.transact(apply);
  else apply();
}

/** `edit` (over `base`) as it lands in the text `room`. */
export function placed(room: string, base: string, edit: Edit): Edit {
  const gone = base.slice(edit.from, edit.to);
  let at = edit.from;
  let del = gone.length;
  const theirs = edited(base, room);
  if (theirs) {
    // Past what they changed, the place moved by as much; inside it, at its
    // start.
    if (at >= theirs.to && at > theirs.from) at += theirs.insert.length - (theirs.to - theirs.from);
    else if (at > theirs.from) at = theirs.from;
    if (gone && room.slice(at, at + gone.length) !== gone) {
      const found = nearest(room, gone, at);
      if (found < 0) del = 0;
      else at = found;
    }
  }
  return { from: at, to: at + del, insert: edit.insert };
}

/** The place of `part` in `room` nearest to `near`, or -1. */
function nearest(room: string, part: string, near: number): number {
  let best = -1;
  for (let i = room.indexOf(part); i >= 0; i = room.indexOf(part, i + 1)) {
    if (best < 0 || Math.abs(i - near) < Math.abs(best - near)) best = i;
  }
  return best;
}
