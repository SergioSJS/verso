// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import type { EditorView } from "@codemirror/view";
import type * as Y from "yjs";
import { matches } from "./matches";

/* A note shows its text before its room is joined. What is typed in that
 * short while is one edit over the text shown; when the room joins, the same
 * edit goes into the room's text, so nothing typed is lost and nothing is
 * in twice. */

/** One edit: `from`..`to` of the base text replaced by `insert`. */
export type Edit = { from: number; to: number; insert: string };

const HIGH = /[\ud800-\udbff]/, LOW = /[\udc00-\udfff]/;
/** The one edit that turns `base` into `typed` (common start and end kept),
 *  or null when they are the same. */
export function edited(base: string, typed: string): Edit | null {
  if (base === typed) return null;
  let from = 0;
  const max = Math.min(base.length, typed.length);
  while (from < max && base[from] === typed[from]) from++;
  let end = 0;
  while (end < max - from && base[base.length - 1 - end] === typed[typed.length - 1 - end]) end++;
  // Never through the middle of a letter of two units (an emoji): the room
  // keeps no half of one.
  if (from > 0 && HIGH.test(base[from - 1]!)) from--;
  if (end > 0 && LOW.test(base[base.length - end]!)) end--;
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

const LINES = /[^\n]*\n|[^\n]+$/g;
/** Every change that takes `base` to `x`, each apart from the others: the
 *  lines are told from one another, and in what changed of them the one edit
 *  that says it. Null: too far apart to tell. */
function changes(base: string, x: string): Edit[] | null {
  const a = base.match(LINES) ?? [], b = x.match(LINES) ?? [];
  const ids = new Map<string, number>();
  const id = (l: string): number => ids.get(l) ?? (ids.set(l, ids.size), ids.size - 1);
  const same = matches(a.map(id), b.map(id));
  if (!same) return null;
  const out: Edit[] = [];
  let i = 0, j = 0, at = 0;
  const between = (was: string, now: string): void => {
    const e = edited(was, now);
    if (e) out.push({ from: at + e.from, to: at + e.to, insert: e.insert });
    at += was.length;
  };
  for (const [ti, tj] of [...same, [a.length, b.length] as [number, number]]) {
    // As many lines as there were: each is its own line, changed.
    if (ti - i === tj - j) for (; i < ti; i++, j++) between(a[i]!, b[j]!);
    else between(a.slice(i, ti).join(""), b.slice(j, tj).join(""));
    at += a[ti]?.length ?? 0;
    i = ti + 1;
    j = tj + 1;
  }
  return out;
}

/** What was typed, as it goes over a text others changed: the edits to that
 *  text, in its order, and where a place of the typed text stands after. */
export type Joined = { edits: Edit[]; at(pos: number): number };
const grows = (e: Edit): number => e.insert.length - (e.to - e.from);

/** `typed` and `now`, both made from `base`, made one: each keeps what it
 *  changed. The start of the words being typed that the room already took is
 *  not put again; two texts at one place both stay, the room's first. Null
 *  where both changed the same words: that is the person's to settle. */
export function joined(base: string, typed: string, now: string): Joined | null {
  const mine = changes(base, typed), theirs = changes(base, now);
  if (!mine || !theirs) return null;
  const edits: Edit[] = [];
  /** Of each of mine: how many of its first characters the room has, from
   *  where; where the rest went; and by how much what was put moved what
   *  follows, before it and after. */
  const parts: { had: number; hadAt: number; restAt: number; before: number; after: number }[] = [];
  let k = 0, moved = 0, put = 0;
  for (const e of mine) {
    const point = e.from === e.to;
    for (let t = theirs[k]; t && t.to <= e.from && !(point && t.from === e.from); t = theirs[++k]) moved += grows(t);
    const t = theirs[k], start = e.from + moved;
    if (!t || t.from > e.to || (t.from === e.to && !(point && t.to === e.to))) {
      edits.push({ from: start, to: e.to + moved, insert: e.insert });
      parts.push({ had: 0, hadAt: start, restAt: start, before: put, after: (put += grows(e)) });
      continue;
    }
    if (t.from !== e.from || t.to !== e.to) return null;
    let had = 0;
    while (had < e.insert.length && e.insert[had] === t.insert[had]) had++;
    const all = had === e.insert.length || had === t.insert.length;
    if (!all && !point) return null;
    // Two texts, not one that went on: both whole. What they start alike
    // with is each one's own — two items of a list, two rows of a table —
    // and the second was left without it (the review of 2026-12-23).
    if (!all) had = 0;
    // Each on a line of its own, where each was written on an empty one.
    const line = !all && (base[e.from - 1] ?? "\n") === "\n" && (base[e.from] ?? "\n") === "\n" && !t.insert.endsWith("\n") && !e.insert.startsWith("\n") ? "\n" : "";
    const rest = line + e.insert.slice(had), at = start + (rest ? t.insert.length : 0);
    if (rest) edits.push({ from: at, to: at, insert: rest });
    parts.push({ had, hadAt: start, restAt: at + line.length, before: put, after: (put += rest.length) });
    moved += grows(t);
    k++;
  }
  const at = (pos: number): number => {
    let before = 0, own = 0;
    for (const [n, e] of mine.entries()) {
      const from = e.from + before;
      if (pos <= from) break;
      if (pos <= from + e.insert.length) {
        const p = parts[n]!, on = pos - from;
        return (on <= p.had ? p.hadAt + on : p.restAt + on - p.had) + p.before;
      }
      before += grows(e);
      own = parts[n]!.after;
    }
    const was = pos - before;
    let to = was;
    for (const t of theirs) {
      if (t.from >= was) break;
      to = t.to <= was ? to + grows(t) : t.from + (to - was);
      if (t.to > was) break;
    }
    return to + own;
  };
  return { edits, at };
}

/** What was `typed` over `base` as it goes over the text there is `now`:
 *  joined with what others changed; where both changed the same words, the
 *  one edit typed, near where it was — typing is never dropped. */
export function carried(base: string, typed: string, now: string): Joined {
  const both = joined(base, typed, now), e = both ? null : edited(base, typed);
  if (both || !e) return both ?? { edits: [], at: (pos) => Math.min(pos, now.length) };
  const put = placed(now, base, e), end = e.from + e.insert.length;
  return { edits: [put], at: (pos) => (pos <= e.from ? Math.min(pos, put.from) : pos <= end ? put.from + pos - e.from : Math.min(put.from + put.insert.length + pos - end, now.length + grows(put))) };
}

/** What keeps the typing and the caret while the text of `view` is read
 *  again under the person: called once the new text is in, it puts over it
 *  what was typed over `baseOf(now, typed)` — as typing goes, so ⌘Z takes it
 *  back — unless it may not (`put` false). */
export function keeping(view: EditorView, baseOf: (now: string, typed: string) => string, put: () => boolean = () => true): () => boolean {
  const { doc, selection } = view.state, typed = doc.toString(), { anchor, head } = selection.main;
  return () => {
    const now = view.state.doc.toString(), base = baseOf(now, typed);
    const { edits, at } = put() ? carried(base, typed, now) : carried(base, base, now);
    if (edits.length > 0) view.dispatch({ changes: edits, userEvent: "input" });
    const end = view.state.doc.length;
    view.dispatch({ selection: { anchor: Math.min(at(anchor), end), head: Math.min(at(head), end) } });
    return edits.length > 0;
  };
}

/** Puts into the room's `text` what was `typed` over `base` (`carried`);
 *  answers what it put, and where a place of the typed text stands now. */
export function applyToRoom(text: Y.Text, base: string, typed: string): Joined {
  const over = carried(base, typed, text.toString());
  const apply = (): void => {
    // From the last to the first: each is a place of the text as it was.
    for (const { from, to, insert } of [...over.edits].reverse()) {
      if (to > from) text.delete(from, to - from);
      if (insert) text.insert(from, insert);
    }
  };
  if (text.doc) text.doc.transact(apply);
  else apply();
  return over;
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
