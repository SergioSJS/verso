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
// never served it (the core's HELD_TOKEN_KEYS) and numbers what she sees.
//
// What goes out (`hiddenLayer.tsx` `useBorn`'s `outgoing`, to the room or
// to the file) carries the numbers owed, laid on copies; the board's own
// scene takes them once nothing is under way, as "new items hidden" does.
// Only elements whose version changed since the last scene that went out
// are looked at: a drag's every frame costs a lookup per card.

import { type El, nodeData } from "./model";
import { type Numbering, type Token, nameKey, numbersOf, shownName, storedNumber, tokenOf, withNumber, withToken } from "./token";

/** What the window remembers: each card's version as it last went out,
 *  and the numbers it owes the tokens it wrote. */
export type NumberMemory = { versions: Map<string, string>; owed: Map<string, number> };

export const newNumberMemory = (): NumberMemory => ({ versions: new Map(), owed: new Map() });

const stamp = (e: El): string => `${String(e["version"] ?? "")}:${String(e["versionNonce"] ?? "")}`;

/** A token of a note (the game master's), with its token. */
function noteToken(e: El): { token: Token; name: string } | null {
  if (e.type !== "embeddable" || e.isDeleted) return null;
  const node = nodeData(e);
  const token = tokenOf(node);
  if (!node || !token || node.type !== "file") return null;
  return { token, name: shownName(node) };
}

/** Elements the room brought in: what they are now is not his. */
export function heardFromRoom(mem: NumberMemory, ids: readonly string[]): void {
  for (const id of ids) mem.versions.delete(id);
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

/** The scene `els` as it goes out: what changed since the last one is
 *  looked at, and with `user` (a change of the person's own) a token just
 *  placed (an id `seen` never held) is owed a number of its own, and a
 *  token touched with none stored the number it shows (`memo`: this
 *  window's numbering of the board, token.ts `boardNumbering`). Every
 *  number owed and not yet carried is laid on a copy. */
export function numberPass<T extends El>(els: readonly T[], seen: ReadonlySet<string>, mem: NumberMemory, memo: Numbering, user: boolean): { elements: readonly T[]; changed: boolean } {
  const born: T[] = [];
  const touched: T[] = [];
  for (const e of els) {
    if (e.type !== "embeddable") continue;
    const now = stamp(e);
    const was = mem.versions.get(e.id);
    if (was === now) continue;
    mem.versions.set(e.id, now);
    if (!user || e.isDeleted) continue;
    const t = noteToken(e);
    if (!t) continue;
    if (!seen.has(e.id)) born.push(e);
    else if (was !== undefined && storedNumber(t.token) === null && !mem.owed.has(e.id)) touched.push(e);
  }
  if (born.length > 0 || touched.length > 0) owe(els, born, touched, mem, memo);
  if (mem.owed.size === 0) return { elements: els, changed: false };
  let changed = false;
  const out = els.map((e) => {
    if (!mem.owed.has(e.id)) return e;
    const n = owedOn(e, mem);
    if (n === null) {
      // Carried (or gone): nothing more to lay on.
      mem.owed.delete(e.id);
      return e;
    }
    changed = true;
    return withStoredNumber(e, n);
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
