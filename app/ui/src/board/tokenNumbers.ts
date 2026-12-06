// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's number stored on it (ADR 0121 Q12, as the maintainer decided
// on 2026-12-06): `verso.token.number`, so the game master's board, his
// other windows, a reload and the table's initiative list read one number.
// His window writes it only with a write of his that touches the token —
// placing it, a copy or a paste (the next number of its note, never its
// source's), a move, a change of its settings, adding it to the initiative
// list —, never on opening the board or on looking at it (invariant 7). A
// token of an older board keeps the number its window derives (token.ts
// `numbersOf`) until then, and that is the number stored, so nothing
// visibly renumbers; taking a token off renumbers nobody. A player is
// served the same number (decided 2026-12-06: the core's BOARD_TOKEN_KEYS,
// `token_number`, the one stored or the one this rule derives over every
// token of its name), so the whole table reads one number.
//
// The same writes leave one token of a note reading the note's tracker
// (ADR 0121, several tokens of one note; the fix round of 2026-12-06):
// every other token of the note that holds no hit points of its own is
// given its own (`verso.token.hp: {}`, the maximum until written), the
// one that reads the note being the one of lowest number (token.ts
// `readerOf`); taking that one off leaves none reading it. So whatever
// writes the note's hit points — the token's − and +, the statblock's
// tracker in the note, a hand edit — the value never passes to another
// token when one is taken off or brought to the front.
//
// What goes out (`hiddenLayer.tsx` `useBorn`'s `outgoing`, to the room or
// to the file) carries what is owed, laid on copies; the board's own scene
// takes it once nothing is under way, as "new items hidden" does. Only
// elements whose version changed since the last scene that went out are
// looked at: a drag's every frame costs a lookup per card, and a note
// already settled is not looked at again.

import { type El, nodeData } from "./model";
import { type Numbering, type Token, holdsHp, nameKey, numbersOf, readerOf, shownName, storedNumber, tokenNote, tokenOf, withHpHeld, withNumber, withToken } from "./token";

/** What the window remembers: each card's version as it last went out,
 *  the numbers and the hit points of their own it owes the tokens it
 *  wrote, and the notes it last left with one token reading them (the
 *  note's path to that token's id, "" for none). */
export type NumberMemory = { versions: Map<string, string>; owed: Map<string, number>; held: Set<string>; settled: Map<string, string> };

export const newNumberMemory = (): NumberMemory => ({ versions: new Map(), owed: new Map(), held: new Set(), settled: new Map() });

const stamp = (e: El): string => `${String(e["version"] ?? "")}:${String(e["versionNonce"] ?? "")}`;

/** A token of a note (the game master's), with its token. */
function noteToken(e: El): { token: Token; name: string; note: string } | null {
  if (e.type !== "embeddable" || e.isDeleted) return null;
  const node = nodeData(e);
  const token = tokenOf(node);
  const note = node ? tokenNote(node) : null;
  if (!node || !token || note === null) return null;
  return { token, name: shownName(node), note };
}

/** The note a token (taken off or not) stands for. */
function noteOf(e: El): string | null {
  const node = nodeData(e);
  return node && tokenOf(node) ? tokenNote(node) : null;
}

/** Elements the room brought in: what they are now is not his. */
export function heardFromRoom(mem: NumberMemory, ids: readonly string[]): void {
  for (const id of ids) mem.versions.delete(id);
  if (ids.length > 0) mem.settled.clear();
}

/** The element with `n` stored on its token. */
export function withStoredNumber<T extends El>(e: T, n: number): T {
  const node = nodeData(e);
  const token = tokenOf(node);
  if (!node || !token) return e;
  return { ...e, customData: { ...(e.customData ?? {}), canvas: withToken(node, withNumber(token, n)) } };
}

/** The number owed to `e` that it does not carry yet, or null. */
export function owedOn(e: El, mem: NumberMemory): number | null {
  const n = mem.owed.get(e.id);
  if (n === undefined || e.isDeleted) return null;
  const t = noteToken(e);
  return t && storedNumber(t.token) !== n ? n : null;
}

/** Whether `e` is owed hit points of its own it does not hold yet. */
function heldOn(e: El, mem: NumberMemory): boolean {
  if (!mem.held.has(e.id)) return false;
  const t = noteToken(e);
  return t !== null && !holdsHp(t.token);
}

/** `e` with what it is owed and does not carry yet, or null when it
 *  carries it all (what it carries is forgotten). */
export function withOwed<T extends El>(e: T, mem: NumberMemory): T | null {
  if (!mem.owed.has(e.id) && !mem.held.has(e.id)) return null;
  const n = owedOn(e, mem);
  const h = heldOn(e, mem);
  if (n === null) mem.owed.delete(e.id);
  if (!h) mem.held.delete(e.id);
  if (n === null && !h) return null;
  const node = nodeData(e);
  let token = tokenOf(node);
  if (!node || !token) return null;
  if (n !== null) token = withNumber(token, n);
  if (h) token = withHpHeld(token);
  return { ...e, customData: { ...(e.customData ?? {}), canvas: withToken(node, token) } };
}

/** The scene `els` as it goes out: what changed since the last one is
 *  looked at, and with `user` (a change of the person's own) a token just
 *  placed (an id `seen` never held) is owed a number of its own, a token
 *  touched with none stored the number it shows (`memo`: this window's
 *  numbering of the board, token.ts `boardNumbering`), and the note of a
 *  token placed, touched or taken off is left with one token reading it.
 *  Everything owed and not yet carried is laid on a copy. */
export function numberPass<T extends El>(els: readonly T[], seen: ReadonlySet<string>, mem: NumberMemory, memo: Numbering, user: boolean): { elements: readonly T[]; changed: boolean } {
  const born: T[] = [];
  const touched: T[] = [];
  const notes = new Set<string>();
  const gone = new Set<string>();
  for (const e of els) {
    if (e.type !== "embeddable") continue;
    const now = stamp(e);
    const was = mem.versions.get(e.id);
    if (was === now) continue;
    mem.versions.set(e.id, now);
    if (!user) continue;
    if (e.isDeleted) {
      const note = was === undefined ? null : noteOf(e);
      if (note !== null) {
        notes.add(note);
        gone.add(e.id);
      }
      continue;
    }
    const t = noteToken(e);
    if (!t) continue;
    if (!seen.has(e.id)) {
      born.push(e);
      notes.add(t.note);
    } else if (was !== undefined) {
      if (storedNumber(t.token) === null && !mem.owed.has(e.id)) touched.push(e);
      // A note left with one reader: its reader, or a token holding its own, changes nothing of it.
      const reader = mem.settled.get(t.note);
      if (reader === undefined || (reader !== e.id && !holdsHp(t.token))) notes.add(t.note);
    }
  }
  if (born.length > 0 || touched.length > 0) owe(els, born, touched, mem, memo);
  if (notes.size > 0) settleNotes(els, notes, gone, mem, memo);
  if (mem.owed.size === 0 && mem.held.size === 0) return { elements: els, changed: false };
  let changed = false;
  const out = els.map((e) => {
    const p = withOwed(e, mem);
    if (p === null) return e;
    changed = true;
    return p;
  });
  return { elements: changed ? out : els, changed };
}

/** The numbers owed: a touched token's as it shows it; one just placed,
 *  in the board's order, the next of its note — a copy's stored number is
 *  its source's, and never kept. */
function owe(els: readonly El[], born: readonly El[], touched: readonly El[], mem: NumberMemory, memo: Numbering): void {
  const isBorn = new Set(born.map((e) => e.id));
  const items: { id: string; name: string; n: number | null }[] = [];
  for (const e of els) {
    if (isBorn.has(e.id)) continue;
    const t = noteToken(e);
    if (t) items.push({ id: e.id, name: t.name, n: storedNumber(t.token) });
  }
  const numbers = numbersOf(items, memo);
  for (const e of touched) {
    const n = numbers.get(e.id);
    if (n !== undefined) mem.owed.set(e.id, n);
  }
  const taken = new Map<string, Set<number>>();
  for (const i of items) {
    const key = nameKey(i.name);
    const n = numbers.get(i.id);
    if (key === "" || n === undefined) continue;
    const set = taken.get(key) ?? new Set<number>();
    set.add(n);
    taken.set(key, set);
  }
  for (const e of born) {
    const t = noteToken(e);
    if (!t) continue;
    const key = nameKey(t.name);
    if (key === "") continue;
    const held = taken.get(key) ?? new Set<number>();
    // Given by the window as it drew the newcomer, and not a copied one: kept.
    const had = memo.had(key, e.id);
    const n = had !== undefined && storedNumber(t.token) === null && !held.has(had) ? had : memo.fresh(key, e.id, held);
    held.add(n);
    taken.set(key, held);
    mem.owed.set(e.id, n);
  }
}

/** Each of `notes` left with one token reading it: of its tokens holding
 *  no hit points of their own (and those of them just taken off, `gone`),
 *  the one of lowest number reads it — the number owed, else stored, else
 *  the one this window showed —, and every other is owed its own; the
 *  reader taken off, none reads it. */
function settleNotes(els: readonly El[], notes: ReadonlySet<string>, gone: ReadonlySet<string>, mem: NumberMemory, memo: Numbering): void {
  type Bare = { id: string; gone: boolean; key: string; n: number | null };
  const bare = new Map<string, Bare[]>();
  for (const e of els) {
    if (e.type !== "embeddable" || (e.isDeleted && !gone.has(e.id))) continue;
    const node = nodeData(e);
    const token = tokenOf(node);
    const note = node && token ? tokenNote(node) : null;
    if (!node || !token || note === null || !notes.has(note) || holdsHp(token) || mem.held.has(e.id)) continue;
    const list = bare.get(note) ?? [];
    list.push({ id: e.id, gone: e.isDeleted === true, key: nameKey(shownName(node)), n: storedNumber(token) });
    bare.set(note, list);
  }
  for (const note of notes) {
    const list = bare.get(note) ?? [];
    const reader = readerOf(list, (b) => mem.owed.get(b.id) ?? b.n ?? memo.had(b.key, b.id));
    const keep = reader && !reader.gone ? reader.id : "";
    for (const b of list) if (!b.gone && b.id !== keep) mem.held.add(b.id);
    mem.settled.set(note, keep);
  }
}
