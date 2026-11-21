// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Targets (ADR 0124's T, Foundry's *Select Targets*; built 2026-11-21), with
// no DOM. In Tokens mode T over a token toggles this person's target on it
// (plain T: it alone; Shift + T: added to the others); T over the empty
// board, or Esc, lets go of them all. Each person's targets are a presence
// (`targets`: the tokens' ids), never written to the file; the server tells
// a player only the ids of tokens she is served (`presence.rs`
// `for_player`). Each target is drawn as a small mark in its person's colour
// on the token (`tokenPlate.tsx`), several people's side by side.

/** The most tokens one person targets (the server's `TARGETS_MOST`). */
export const TARGETS_MOST = 32;

/** My targets after T on `id`: on a target, it is let go (the others kept);
 *  on another token, it alone with plain T, added with Shift. */
export function retarget(mine: readonly string[], id: string, add: boolean): string[] {
  if (mine.includes(id)) return mine.filter((x) => x !== id);
  return add ? [...mine, id].slice(-TARGETS_MOST) : [id];
}

/** What T acts on (Fable 2026-11-21 board-ui M2): the token under the
 *  pointer, else the one selected — a keyboard user rarely has the pointer
 *  off the board — else none, which lets every target go. */
export function targetOf(under: string | null, selected: string | null): string | null {
  return under ?? selected;
}

/** The targets kept that are still tokens of the board (M3: a deleted
 *  token's id leaves the list the next time it is told). */
export function onBoard(mine: readonly string[], present: ReadonlySet<string>): string[] {
  return mine.filter((id) => present.has(id));
}

type KeyLike = { key: string; code?: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean };

/** What T is in Tokens mode (outside it T chooses the mode): a target
 *  alone, or added (Shift); never with ⌘, Ctrl or Alt. */
export function targetForKey(e: KeyLike, mode: string): "alone" | "add" | null {
  if (mode !== "tokens" || e.ctrlKey || e.metaKey || e.altKey) return null;
  const m = /^Key([A-Z])$/.exec(e.code ?? "");
  const l = m ? m[1]!.toLowerCase() : e.key.length === 1 ? e.key.toLowerCase() : "";
  return l === "t" ? (e.shiftKey ? "add" : "alone") : null;
}

/** Someone's targets as a presence tells them, or null: a list of ids. */
export function targetsOf(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > TARGETS_MOST) return null;
  const out: string[] = [];
  for (const x of v) {
    if (typeof x !== "string" || x === "" || x.length > 128) return null;
    if (!out.includes(x)) out.push(x);
  }
  return out;
}

/** One person's mark on a token. */
export type Mark = { who: string; name: string; color: string; mine: boolean };

/** Who targets what: each token's marks, mine first, then the others in the
 *  order the room lists them. Only the tokens in `shown` (what this viewer
 *  may see) carry any. */
export function marksOn(mine: { ids: readonly string[]; name: string; color: string }, people: Iterable<{ id: string; name: string; color: string; targets: readonly string[] }>, shown: ReadonlySet<string>): Map<string, Mark[]> {
  const out = new Map<string, Mark[]>();
  const put = (id: string, m: Mark): void => {
    if (!shown.has(id)) return;
    const list = out.get(id);
    if (list) list.push(m);
    else out.set(id, [m]);
  };
  for (const id of mine.ids) put(id, { who: "", name: mine.name, color: mine.color, mine: true });
  for (const p of people) for (const id of p.targets) put(id, { who: p.id, name: p.name, color: p.color, mine: false });
  return out;
}

/** A short text that tells one set of marks from another (a re-render only
 *  when it changes; the presence changes at each cursor's move). */
export function marksKey(marks: ReadonlyMap<string, readonly Mark[]>): string {
  return [...marks].map(([id, l]) => `${id}:${l.map((m) => `${m.who}/${m.color}/${m.name}`).join(",")}`).join(";");
}

/** A marker's initial, as the mark shows it (UX 8 of 2026-11-21): the
 *  first letter of the name, upper case; "?" for none. */
export function initialOf(name: string): string {
  const c = [...name.trim()][0] ?? "?";
  return c.toLocaleUpperCase();
}

/** The most marks drawn on one token; past them, a count. */
export const MARKS_SHOWN = 4;

/** Where a token's marks go, in its own pixels on the screen (`side` its
 *  width): a row along its top edge from its right corner leftwards, each
 *  `size` across, overlapping a little when there are many. */
export function markPlaces(n: number, side: number, size: number): { x: number; y: number }[] {
  const shown = Math.min(n, MARKS_SHOWN);
  const step = shown > 1 ? Math.min(size + 2, Math.max(size * 0.55, (side - size) / (shown - 1))) : 0;
  return Array.from({ length: shown }, (_, i) => ({ x: side - size / 2 - i * step, y: -size / 4 }));
}

/** Each board's targets of this window (solo or at a table), by the board's
 *  path, and who watches them: kept while the window lives, never saved. */
const NONE: readonly string[] = Object.freeze([]);
class MyTargets {
  private by = new Map<string, readonly string[]>();
  private watchers = new Map<string, Set<() => void>>();
  get(board: string): readonly string[] {
    return this.by.get(board) ?? NONE;
  }
  set(board: string, ids: readonly string[]): void {
    const was = this.get(board);
    if (was.length === ids.length && was.every((x, i) => x === ids[i])) return;
    if (ids.length === 0) this.by.delete(board);
    else this.by.set(board, Object.freeze([...ids]));
    for (const w of this.watchers.get(board) ?? []) w();
  }
  watch(board: string, cb: () => void): () => void {
    let set = this.watchers.get(board);
    if (!set) this.watchers.set(board, (set = new Set()));
    set.add(cb);
    return () => void set.delete(cb);
  }
}
export const myTargets = new MyTargets();
