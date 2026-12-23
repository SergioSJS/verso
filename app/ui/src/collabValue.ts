// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// One value of a shared note written by two people at the same moment. The
// room merges text: two replacements of "16" by "15" are two deletions of
// the same characters and two insertions, and the note read
// `hp_current: 1515` — the sheet drew it as whole again, and both windows
// said it was written (the review of 2026-12-22, three clicks of four). A
// value is no text: each window remembers, for a while, the values its cards
// wrote, and when another's lands beside its own the two are settled into
// one. Both blows count: 16 with −1 and −1 is 14.
//
// One window settles, the one whose text the room put first (the same in
// every window); the others wait and do it only if it did not.

import * as Y from "yjs";

/** How long a value written can still meet another's (ms): the edits of a
 *  link that fell are sent when it is back, long after. */
const KEPT_FOR = 60_000;
/** How long the other windows leave it to the first one (ms). */
const LEFT_TO_FIRST = 1500;

const NUMBER = /-?\d+/;

/** What `runs`, the texts written at once in the place of `was`, make
 *  together; null when they are not the same value written over. Numbers:
 *  every change counted, never under zero when none of them is, nor over
 *  the greatest of them (a maximum is not known here). */
export function settled(was: string, runs: readonly string[]): string | null {
  const first = runs[0];
  if (first === undefined || runs.length < 2) return null;
  const at = NUMBER.exec(first);
  if (!at) return runs.every((r) => r === first) ? first : null;
  const head = first.slice(0, at.index);
  const tail = first.slice(at.index + at[0].length);
  const numbers: number[] = [];
  for (const r of runs) {
    const m = NUMBER.exec(r);
    if (!m || r.slice(0, m.index) !== head || r.slice(m.index + m[0].length) !== tail) return null;
    numbers.push(Number(m[0]));
  }
  const before = NUMBER.exec(was);
  // The key was not there: from which value each came is not known, and the
  // least is the one that forgets no blow.
  let total = Math.min(...numbers);
  if (before) {
    const from = Number(before[0]);
    total = numbers.reduce((sum, n) => sum + n - from, from);
    if (from >= 0 && numbers.every((n) => n >= 0)) total = Math.max(0, total);
    total = Math.min(total, Math.max(from, ...numbers));
  }
  return `${head}${total}${tail}`;
}

/** `over`: the character of the room's text it was written after, the last
 *  one of the value it replaced. */
type Written = { clock: number; was: string; now: string; at: number; over: Y.ID | null };
type Run = { client: number; from: number; text: string };
/** The runs met, and the value both sides had before them. */
type Met = { was: string; runs: Run[] };
/** Characters of one writer, `from`..`to`; null: the text's very start. */
type Span = { client: number; from: number; to: number } | null;

const sameId = (a: Y.ID | null, b: Y.ID | null): boolean => (a === null ? b === null : b !== null && a.client === b.client && a.clock === b.clock);

/** The values this window's cards wrote into a room's text, and the ones
 *  another wrote at the same moment settled with them. */
export class ValueWrites {
  private readonly text: Y.Text;
  private readonly said: (value: string) => void;
  private readonly wait: number;
  private written: Written[] = [];
  private timers = new Set<ReturnType<typeof setTimeout>>();

  /** `said`: a value was settled here, for the person to be told. */
  constructor(text: Y.Text, said: (value: string) => void, wait = LEFT_TO_FIRST) {
    this.text = text;
    this.said = said;
    this.wait = wait;
    text.observe((_e, tr) => {
      if (!tr.local && this.written.length > 0) this.later(0);
    });
  }

  /** A card wrote `now` at `at`, in the place of `was`: just done, in the
   *  shared text too. */
  wrote(at: number, was: string, now: string): void {
    const mine = this.items().find((i) => i.from === at && i.item.id.client === this.me && textOf(i.item) === now);
    this.written = this.written.filter((w) => Date.now() - w.at < KEPT_FOR);
    if (mine) this.written.push({ clock: mine.item.id.clock, was, now, at: Date.now(), over: mine.item.origin });
  }

  close(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.written = [];
  }

  private get me(): number {
    return this.text.doc?.clientID ?? -1;
  }

  private later(ms: number): void {
    const t = setTimeout(() => {
      this.timers.delete(t);
      this.settle(ms > 0);
    }, ms);
    this.timers.add(t);
  }

  /** The runs of text standing now, with where each starts. */
  private items(): { item: Y.Item; from: number }[] {
    const out: { item: Y.Item; from: number }[] = [];
    let from = 0;
    for (let i = this.text._start; i !== null; i = i.right) {
      if (i.deleted || !i.countable) continue;
      out.push({ item: i, from });
      from += i.length;
    }
    return out;
  }

  /** What this window's value `w` was written over, the last first: a −1
   *  pressed twice stands over its own first one, which stood over the
   *  value everybody had. */
  private levels(w: Written): { over: Y.ID | null; was: string }[] {
    const out: { over: Y.ID | null; was: string }[] = [];
    for (let e: Written | undefined = w; e && out.length <= this.written.length; ) {
      out.push({ over: e.over, was: e.was });
      const id: Y.ID | null = e.over;
      e = id?.client === this.me ? this.written.find((x) => id.clock >= x.clock && id.clock < x.clock + x.now.length) : undefined;
    }
    return out;
  }

  /** What `item` was written after, through all that is deleted now. */
  private behind(item: Y.Item): Span[] {
    const out: Span[] = [];
    for (let id = item.origin; ; ) {
      if (id === null) return [...out, null];
      const { client, clock } = id;
      let gone: Y.Item | null = this.text._start;
      while (gone !== null && !(gone.deleted && gone.id.client === client && clock >= gone.id.clock && clock < gone.id.clock + gone.length)) gone = gone.right;
      out.push({ client, from: gone?.id.clock ?? clock, to: clock });
      if (gone === null) return out;
      id = gone.origin;
    }
  }

  /** The runs written in the place of a value this window's `w` replaced
   *  too, in the room's order; null when its own does not stand whole. */
  private met(w: Written): Met | null {
    const all = this.items();
    const at = all.findIndex((i) => i.item.id.client === this.me && i.item.id.clock === w.clock);
    const mine = all[at];
    if (!mine || textOf(mine.item) !== w.now) return null;
    const levels = this.levels(w);
    let deep = 0;
    // Written over the same characters at the same time: after the same
    // one as this window's, or as one its own replaced, and before the same
    // one. What is typed beside it later is not.
    const beside = (i: number): boolean => {
      const o = all[i]?.item;
      if (o === undefined || o.id.client === this.me || !sameId(o.rightOrigin, mine.item.rightOrigin)) return false;
      const spans = this.behind(o);
      const level = levels.findIndex(({ over }) => spans.some((s) => (s === null || over === null ? s === over : s.client === over.client && over.clock >= s.from && over.clock <= s.to)));
      deep = Math.max(deep, level);
      return level >= 0;
    };
    let first = at;
    let last = at;
    while (beside(first - 1)) first--;
    while (beside(last + 1)) last++;
    return { was: levels[deep]?.was ?? w.was, runs: all.slice(first, last + 1).map((i) => ({ client: i.item.id.client, from: i.from, text: textOf(i.item) })) };
  }

  private settle(waited: boolean): void {
    for (const w of [...this.written]) {
      const met = this.met(w);
      if (!met) continue;
      const { was, runs } = met;
      const value = settled(was, runs.map((r) => r.text));
      const first = runs[0];
      if (value === null || !first) continue;
      if (first.client !== this.me && !waited) {
        this.later(this.wait);
        continue;
      }
      this.written = this.written.filter((x) => x !== w);
      const length = runs.reduce((n, r) => n + r.text.length, 0);
      this.text.doc?.transact(() => {
        this.text.delete(first.from, length);
        this.text.insert(first.from, value);
      }, this);
      this.said(value.replace(/^[^:]*:\s*/, "").trim());
    }
  }
}

const textOf = (i: Y.Item): string => (i.content instanceof Y.ContentString ? i.content.str : "");
