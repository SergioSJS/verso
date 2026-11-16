// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The browser's offline copy merges a note edited apart by block as the
// desktop does (ADR 0122, Q10 a): the bases kept in IndexedDB (`bases`,
// Q2 a), the merge on the conflict path after the append-merge, and what the
// window shows and undoes of a merge (Q9 a) — `app/src-tauri/src/sync/
// merge.rs` for this copy. The merge itself is `blocks.ts`.

import type { ContractError, SyncMerge, SyncMergePiece, SyncMergeView } from "../../bindings";
import { conflictName, type State } from "./engine";
import { type Labels, MAX_BYTES, mergesByBlock } from "./blocks";
import { sha256 } from "./sha256";
import type { FileMeta, MergeRow, Store } from "./store";

/** How long a merge's inputs are kept: as long as the trash keeps a file. */
export const MERGES_KEPT_MS = 30 * 24 * 60 * 60 * 1000;

const stamp = (ms: number): string => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");

/** At a pass's end: the bytes of each file that merges by block, as both
 *  sides now agree on it, kept by their hash (read when its base moved on
 *  this pass, or when it is as its base says and none is kept yet); the
 *  bases no file names dropped; merges past 30 days forgotten. A base the
 *  browser's quota refuses is no base: that file falls back to a copy. */
export async function keepBases(store: Store, id: string, state: State, listing: Map<string, FileMeta>, touched: ReadonlySet<string>, now: number): Promise<void> {
  const mergeable = (p: string): boolean => mergesByBlock(p) !== null;
  const wanted = new Set<string>();
  for (const [p, h] of [...state.base, ...state.made]) if (mergeable(p)) wanted.add(h);
  const kept = await store.baseHashes(id);
  for (const [path, hash] of state.base) {
    if (!mergeable(path) || kept.has(hash)) continue;
    const f = listing.get(path);
    if (!((f && f.hash === hash) || touched.has(path)) || (f && f.size > MAX_BYTES)) continue;
    const file = await store.file(id, path);
    if (!file || file.hash !== hash || file.bytes.length > MAX_BYTES) continue;
    await store.putBase(id, hash, file.bytes).catch(() => undefined);
  }
  await store.keepBases(id, wanted).catch(() => undefined);
  for (const m of await store.merges(id)) if (m.at < now - MERGES_KEPT_MS) await store.deleteMerge(id, m.n);
}

/** The words of a conflict's callout, as the desktop says them. */
export function labels(pt: boolean, device: string, who: string[], at: Date): Labels {
  const p = (n: number) => String(n).padStart(2, "0");
  const when = `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())} ${p(at.getHours())}:${p(at.getMinutes())}`;
  return pt
    ? {
        title: `Os dois lados mudaram isto (${when}): fique com o que quiser e apague este quadro`,
        there: who.length ? `No servidor — ${who.join(", ")}` : "No servidor",
        here: `Neste aparelho — ${device}`,
        deleted: "apagado deste lado",
        kept: "(mantido nas propriedades)",
      }
    : {
        title: `Both sides changed this (${when}): keep what you want and delete this box`,
        there: who.length ? `On the server — ${who.join(", ")}` : "On the server",
        here: `On this device — ${device}`,
        deleted: "deleted on this side",
        kept: "(kept in the properties)",
      };
}

function summary(m: MergeRow): SyncMerge {
  return { id: m.n, path: m.path, at: stamp(m.at), here: m.here, there: m.there, conflicts: m.conflicts, by: m.who, undone: m.undone === null ? null : stamp(m.undone) };
}

/** The merges kept, newest first. */
export async function list(store: Store, id: string): Promise<SyncMerge[]> {
  return (await store.merges(id)).sort((a, b) => b.at - a.at || b.n - a.n).map(summary);
}

const missing = (): ContractError => ({ kind: "not_found", message: "this merge is no longer kept (merges are kept 30 days)" });

async function row(store: Store, id: string, n: number): Promise<MergeRow> {
  const m = (await store.merges(id)).find((r) => r.n === n);
  if (!m) throw missing();
  return m;
}

/** "See what was merged": the base, and the result in pieces. */
export async function view(store: Store, id: string, n: number): Promise<SyncMergeView> {
  const m = await row(store, id, n);
  const dec = new TextDecoder();
  const pieces: SyncMergePiece[] = [];
  let at = 0;
  for (const k of m.marks) {
    if (k.start < at || k.end < k.start || k.end > m.result.length) continue;
    if (k.start > at) pieces.push({ text: dec.decode(m.result.subarray(at, k.start)), origin: null });
    pieces.push({ text: dec.decode(m.result.subarray(k.start, k.end)), origin: k.origin });
    at = k.end;
  }
  if (at < m.result.length) pieces.push({ text: dec.decode(m.result.subarray(at)), origin: null });
  const now = await store.file(id, m.path);
  return { merge: summary(m), base: dec.decode(m.base), pieces, current: m.undone === null && now?.hash === m.resultHash };
}

/** "Undo the merge": the server's version back under the note's name and
 *  this device's as the conflict's copy, for the next pass to send; refused
 *  when the note changed since. The copy's name. */
export async function undo(store: Store, id: string, n: number, device: string, pt: boolean, at: Date): Promise<string> {
  const m = await row(store, id, n);
  if (m.undone !== null) throw { kind: "refused", message: "this merge was undone already" } satisfies ContractError;
  const now = await store.file(id, m.path);
  if (!now || now.hash !== m.resultHash) throw { kind: "changed", message: "the note changed since the merge: undo it from the note's history" } satisfies ContractError;
  const p = (x: number) => String(x).padStart(2, "0");
  const when = `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())} ${p(at.getHours())}.${p(at.getMinutes())}`;
  const taken = new Set((await store.listing(id)).keys());
  const copy = conflictName(m.path, device, when, pt, taken);
  const t = at.getTime();
  await store.putFile(id, { path: copy, bytes: m.mine, hash: sha256(m.mine), size: m.mine.length, modified: t });
  await store.putFile(id, { path: m.path, bytes: m.theirs, hash: sha256(m.theirs), size: m.theirs.length, modified: t });
  await store.putMerge(id, { ...m, undone: t });
  return copy;
}
