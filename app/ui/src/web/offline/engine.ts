// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Sync's engine in the browser (ADR 0092 item 1, ADR 0079): what to send,
// fetch, delete and rename so the folder kept in this browser and its folder
// on the server hold the same files, decided from three pictures — the files
// here, the files there, and the base both last agreed on — per file, by
// hash. No network and no storage: the syncer (sync.ts) reads the pictures
// and carries the plan out.
//
// This is the Rust engine's rules (`crates/verso-core/src/sync.rs` and
// `sync/append.rs`) written again in TypeScript, because the browser cannot
// run `verso-core` (and ADR 0029's guardrails forbid the `unsafe` a hand-made
// WebAssembly bridge needs). It is not a second protocol: the same plan for
// the same pictures, and a test holds it so. `crates/verso-core/tests/
// sync-vectors.json` is made by the Rust engine (the test
// `the_browsers_vectors_are_the_engines` writes and checks it) and
// `test/offlineEngine.test.mjs` holds this file to every case of it.
//
// A browser's store tells names apart as the server's disk does, so the
// rules that exist only where the file system folds case (`respelled`,
// `one_base_per_name`) are left out, as `plan(…, folds = false)` leaves them.

import { Sha256 } from "./sha256";

/** A file as one side holds it: its bytes' SHA-256 and size. */
export type FileState = { hash: string; size: number };
/** One side's files, by path relative to the folder. */
export type Files = Map<string, FileState>;

/** The largest file sync carries (ADR 0079 item 12). */
export const LARGEST = 2 ** 30;
/** The fewest deletions in one pass that pause it (item 9). */
export const PAUSE_FLOOR = 3;

export type Action =
  | { t: "upload"; path: string; base: string | null }
  | { t: "download"; path: string; hash: string }
  | { t: "deleteRemote"; path: string; base: string }
  | { t: "deleteLocal"; path: string }
  | { t: "renameRemote"; from: string; to: string; base: string }
  | { t: "renameLocal"; from: string; to: string }
  | { t: "conflict"; path: string; copy: string; hash: string }
  | { t: "agree"; path: string; hash: string | null };

/** A path sync leaves alone: another file holds its name in the other
 *  Unicode form (`here`), or, on the server, differing only in case. */
export type Held = { path: string; here: boolean; case: boolean };

export type Plan = { actions: Action[]; pause: number | null; held: Held[] };

/** What sync keeps of a folder between runs (the `State` of verso-core). */
export type State = {
  server: string;
  folder: string;
  cursor: number;
  /** Path → the hash both sides last agreed on. */
  base: Map<string, string>;
  paused: boolean;
  /** Path → the SHA-256 of the text a note was made with from its template. */
  made: Map<string, string>;
  /** Path → where a file of this device that has not crossed yet may come
   *  from (`cameOf`), kept until it does. */
  from: Sources;
};

export function newState(server: string, folder: string): State {
  return { server, folder, cursor: 0, base: new Map(), paused: false, made: new Map(), from: new Map() };
}

/** Order of a Rust `BTreeMap<String, _>`: by UTF-8 bytes, which is by code
 *  point (JavaScript's own `<` compares UTF-16 units). */
export function byBytes(a: string, b: string): number {
  const x = a[Symbol.iterator]();
  const y = b[Symbol.iterator]();
  for (;;) {
    const p = x.next();
    const q = y.next();
    if (p.done || q.done) return p.done && q.done ? 0 : p.done ? -1 : 1;
    const c = p.value.codePointAt(0)! - q.value.codePointAt(0)!;
    if (c !== 0) return c;
  }
}

const sorted = (keys: Iterable<string>): string[] => [...keys].sort(byBytes);

/** A path as every device and the server compare names (spec Q7): its
 *  accents in one Unicode form, the composed one. */
export function foldedForm(path: string): string {
  return path.normalize("NFC");
}

/** A path as a file system that ignores case and Unicode normalization
 *  compares it. */
export function folded(path: string): string {
  return foldedForm(path).toLowerCase();
}

/** The name a conflict's copy takes (item 8): `<stem> (conflict, <device>,
 *  <when>).<ext>`, in the person's language, with characters every system
 *  keeps (ADR 0070 item 3), not one of `taken`. */
export function conflictName(path: string, device: string, when: string, pt: boolean, taken: ReadonlySet<string>): string {
  const slash = path.lastIndexOf("/");
  const dir = slash < 0 ? "" : path.slice(0, slash);
  const file = slash < 0 ? path : path.slice(slash + 1);
  const dot = file.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [file.slice(0, dot), file.slice(dot)] : [file, ""];
  const safe = Array.from(
    Array.from(device)
      .map((c) => (/[\p{Alphabetic}\p{N}]/u.test(c) || c === " " || c === "-" || c === "_" ? c : "-"))
      .join("")
      .trim(),
  )
    .slice(0, 40)
    .join("");
  const word = pt ? "conflito" : "conflict";
  const at = (n: number): string => {
    const more = n > 1 ? ` ${n}` : "";
    const name = `${stem} (${word}, ${safe}, ${when}${more})${ext}`;
    return dir === "" ? name : `${dir}/${name}`;
  };
  const gone = new Set([...taken].map(folded));
  let n = 1;
  while (gone.has(folded(at(n)))) n++;
  return at(n);
}

type Hashes = [string | null, string | null, string | null];
type CopyName = (path: string, taken: ReadonlySet<string>) => string;

/** What the files and the base say to do: the Rust `plan` with
 *  `folds = false`. */
export function plan(local: Files, remote: Files, state: Pick<State, "base">, confirmed: boolean, copyName: CopyName): Plan {
  const first = state.base.size === 0;
  const size = Math.max(local.size, remote.size, state.base.size);
  const taken = new Set<string>([...local.keys(), ...remote.keys()]);
  const named = oneNameOneFile(local, remote, state.base);
  caseTwinsThere(named.local, named.remote, named.base, named.held);
  const actions: Action[] = [];
  const done = new Set<string>(named.held.map((h) => h.path));
  // A base kept under another form of the name moves to this device's
  // spelling first, so that a step refused below leaves it there.
  for (const [from, to, hash] of named.rebased) {
    actions.push({ t: "agree", path: to, hash });
    actions.push({ t: "agree", path: from, hash: null });
  }
  const { local: l, remote: r, base } = named;
  const hashOf = (files: Files, p: string): string | null => files.get(p)?.hash ?? null;

  // Renames first: a base path gone on one side, a new path there with its
  // bytes, the other side unchanged at the old path.
  if (!first) {
    for (const old of sorted(base.keys())) {
      const b = base.get(old)!;
      if (done.has(old)) continue;
      const lh = hashOf(l, old);
      const rh = hashOf(r, old);
      if (lh === null && rh === b) {
        const created = sorted(l.keys()).find((p) => l.get(p)!.hash === b && !base.has(p) && !r.has(p) && !done.has(p));
        if (created !== undefined) {
          actions.push({ t: "renameRemote", from: old, to: created, base: b });
          done.add(old);
          done.add(created);
          continue;
        }
      }
      if (rh === null && lh === b) {
        const created = sorted(r.keys()).find((p) => r.get(p)!.hash === b && !base.has(p) && !l.has(p) && !done.has(p));
        if (created !== undefined) {
          actions.push({ t: "renameLocal", from: old, to: created });
          done.add(old);
          done.add(created);
        }
      }
    }
  }

  const paths = sorted(new Set([...l.keys(), ...r.keys(), ...base.keys()]));
  for (const path of paths) {
    if (done.has(path)) continue;
    decide(path, [hashOf(l, path), hashOf(r, path), base.get(path) ?? null], first, taken, copyName, actions);
  }

  const deletions = actions.filter((a) => a.t === "deleteLocal" || a.t === "deleteRemote").length;
  // At least 3 (item 9, revised 2026-10-10): in a small folder a fifth is
  // one or two files, and one or two deletions are no folder gone.
  const many = deletions >= PAUSE_FLOOR && (deletions > 50 || deletions * 5 > size);
  return { actions, pause: many && !confirmed ? deletions : null, held: named.held };
}

/** A file as it was: its path, and the hash of the bytes both sides last
 *  agreed it had. */
export type Was = [path: string, hash: string];

/** Where a file that has not crossed yet may come from. `hash`: its bytes
 *  when this was said (empty: not known). `over`: for a file put over
 *  another, the bytes the server has at its path; once they are others, it
 *  has crossed. `of`, none: it was new before anything went. `like`: those
 *  it may come from only if it reads like them. */
export type Came = { hash: string; over?: string; of: Was[]; like?: Was[] };

/** The files that have not crossed yet, each with those it may come from. */
export type Sources = Map<string, Came>;

/** The most files a new one names, and the most names of all the new files
 *  of a pass together; past them, one name no file has, which hides it. Of
 *  those edited on its pass, `MOST_LIKE`. */
const MOST = 200;
const MOST_LIKE = 1_000;
const MOST_OF_ALL = 10_000;
const TOO_MANY = "?";

/** The hash of a file with no bytes: a copy of nothing. */
const EMPTY = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

/** Whether what was said of a file still waits to be told: it has not
 *  crossed. `now`, the bytes both sides agree its path has. */
export function waits(came: Came, now: string | undefined): boolean {
  return now === came.over;
}

/** `more` of the files a new one may be, each once; one past `MOST` is
 *  enough to say that they are too many. */
function addWas(of: Was[], more: Iterable<Was>): void {
  for (const was of more) {
    if (of.length > MOST) return;
    if (!of.some(([p, h]) => p === was[0] && h === was[1])) of.push(was);
  }
}

/** Whether the file here at `path`, changed on both sides, may be another one
 *  put at its name: the two are not merged (the Rust `is_another`). */
export function isAnother(of: Sources, path: string): boolean {
  return (of.get(path)?.of.length ?? 0) > 0;
}

/** Whether it is another one's by its very bytes (the Rust
 *  `has_anothers_bytes`). */
export function hasAnothersBytes(of: Sources, path: string): boolean {
  const came = of.get(path);
  return came !== undefined && came.hash !== "" && came.of.some(([, was]) => was === came.hash);
}

/** For each file that is not on the server yet as it is here, the files it
 *  may come from (the Rust `came_of`, ADR 0113 K.2): a file renamed and
 *  edited before a pass is a deletion and a new file here, and the server
 *  gives the new one the narrowest access of those named, so that what a
 *  table had hidden does not come out in the open. One put over another file
 *  is named only where its bytes are those a third one had. `waiting`: the
 *  new files the plan leaves out; `here`: the hash of a file of the folder
 *  (empty: not read; null: not there); `was`: what this said on the last
 *  pass of those that did not cross on it. */
export function cameOf(actions: readonly Action[], base: ReadonlyMap<string, string>, [waiting, here]: [readonly string[], (path: string) => string | null], was: Sources): Sources {
  const out: Sources = new Map();
  if (actions.length === 0 && waiting.length === 0) return out;
  const forms = new Map(sorted(base.keys()).map((p) => [foldedForm(p), base.get(p)!]));
  // Renamed there, and by this pass here before it is sent: the rest of the
  // plan has its new name, and all that is known of it its old one.
  const moved = new Map(actions.flatMap((a) => (a.t === "renameLocal" ? [[a.to, a.from] as const] : [])));
  const oldName = (path: string): string => moved.get(path) ?? path;
  const baseOf = (path: string): string | undefined => base.get(path) ?? base.get(oldName(path));
  const agreed = (path: string): string | undefined => forms.get(foldedForm(oldName(path)));
  const asItWas = (path: string): Was => [oldName(path), agreed(path) ?? ""];
  const gone: { path: string; of: Was[] }[] = [];
  const fresh: string[] = [];
  // Those edited in place, by their kind: another file may have taken the
  // name of one of them. And those renamed: the bytes may be a copy's, and
  // the file itself the new one, edited.
  const edited = new Map<string, Was[]>();
  const edit = (path: string, was: readonly Was[]): void => {
    for (const w of was) if (w[1] !== EMPTY) push(edited, kindOf(path), w);
  };
  // Gone here and still there, gone on both sides, or gone here and changed
  // there, which brings it back.
  for (const a of actions) {
    if (a.t === "deleteRemote" || (a.t === "agree" && a.hash === null)) gone.push({ path: a.path, of: [asItWas(a.path)] });
    else if (a.t === "download" && agreed(a.path) !== undefined && here(a.path) === null) gone.push({ path: a.path, of: [asItWas(a.path)] });
    else if (a.t === "upload" && a.base === null) {
      fresh.push(a.path);
      // Edited here and gone there: it comes back, unless another took its
      // name.
      if (agreed(a.path) !== undefined) edit(a.path, [asItWas(a.path)]);
    }
    else if ((a.t === "upload" || a.t === "conflict" || a.t === "agree") && agreed(a.path) !== undefined) edit(a.path, [asItWas(a.path)]);
    else if (a.t === "renameRemote" && agreed(a.from) !== undefined) edit(a.from, [asItWas(a.from)]);
  }
  // One that never crossed and is gone: what it came from is what the next
  // one of its name or kind may come from.
  for (const p of sorted(was.keys())) {
    const { of, like } = was.get(p)!;
    if (here(p) !== null) continue;
    if (of.length > 0) gone.push({ path: p, of });
    edit(p, like ?? []);
  }
  fresh.push(...waiting.filter((p) => agreed(p) === undefined));
  const likely = likelyOf(gone, fresh);
  // The files that are not here with the bytes they had, by those; nor
  // there, changed or gone, where a copy made here is of no file any more.
  const there = new Set(actions.flatMap((a) => (a.t === "download" || a.t === "deleteLocal" ? [foldedForm(oldName(a.path))] : [])));
  const left = new Map<string, string[]>();
  for (const p of sorted(base.keys())) {
    const hash = base.get(p)!;
    if (hash !== EMPTY && (here(p) !== hash || there.has(foldedForm(p)))) push(left, hash, p);
  }
  let room = MOST_OF_ALL;
  let roomLike = MOST_OF_ALL;
  const say = (path: string, sentAs: string, over: string | null): void => {
    const hash = here(oldName(path)) ?? "";
    let of: Was[] = [];
    const before = was.get(oldName(path));
    const said = before && waits(before, baseOf(path)) ? before : null;
    if (agreed(path) !== undefined) {
      if (over === null) addWas(of, [asItWas(path)]);
    } else if (said === null || said.hash !== hash) {
      // Not seen before, or other bytes at the path since: it may be
      // another file.
      likely(path, of);
    }
    addWas(of, said?.of ?? []);
    addWas(
      of,
      (left.get(hash) ?? []).filter((p) => p !== oldName(path)).map((p): Was => [p, hash]),
    );
    let like: Was[] = [];
    if (over === null) {
      // Not of one seen before those were edited.
      const now = agreed(path) !== undefined || said === null || said.hash !== hash ? (edited.get(kindOf(path)) ?? []) : [];
      const key = (w: Was): string => `${w[1]} ${w[0]}`;
      const named = new Set(of.map(key));
      for (const w of [...(said?.like ?? []), ...now]) {
        if (w[0] === path || named.has(key(w))) continue;
        named.add(key(w));
        like.push(w);
      }
    }
    if (of.length === 0 && over !== null) return;
    if (of.length > Math.min(MOST, room) || like.length > Math.min(MOST_LIKE, roomLike)) [of, like] = [[[TOO_MANY, ""]], []];
    room = Math.max(0, room - of.length);
    roomLike -= like.length;
    out.set(sentAs, { hash, ...(over === null ? {} : { over }), of, ...(like.length > 0 ? { like } : {}) });
  };
  for (const a of actions) {
    if (a.t === "upload") say(a.path, a.path, a.base);
    // This side's file, sent as new under the copy's name; and by its own.
    else if (a.t === "conflict") {
      say(a.path, a.copy, null);
      say(a.path, a.path, baseOf(a.path) ?? null);
    }
  }
  for (const p of waiting) if (agreed(p) === undefined) say(p, p, null);
  return out;
}

function push<T>(to: Map<string, T[]>, key: string, one: T): void {
  const all = to.get(key);
  if (all) all.push(one);
  else to.set(key, [one]);
}

/** Which of the files gone a new one may be, by their names alone: the ones
 *  of its own name (a file moved), and then only those of its kind that no
 *  new file has the name of; with none of its name, every one of its kind.
 *  One of its name with another extension, either way. */
function likelyOf(gone: readonly { path: string; of: Was[] }[], fresh: readonly string[]): (path: string, out: Was[]) => void {
  const taken = new Set(fresh.map(nameOf));
  const byName = new Map<string, Was[][]>();
  const byStem = new Map<string, Was[][]>();
  const byKind = new Map<string, Was[][]>();
  const left = new Map<string, Was[][]>();
  for (const g of gone) {
    const name = nameOf(g.path);
    const [stem, kind] = stemAndKind(name);
    if (!taken.has(name)) push(left, kind, g.of);
    push(byStem, stem, g.of);
    push(byKind, kind, g.of);
    push(byName, name, g.of);
  }
  return (path, out) => {
    const name = nameOf(path);
    const [stem, kind] = stemAndKind(name);
    const same = byName.get(name);
    for (const of of [...(same ?? []), ...(byStem.get(stem) ?? []), ...((same ? left : byKind).get(kind) ?? [])]) {
      if (out.length > MOST) return;
      addWas(out, of);
    }
  };
}

const kindOf = (path: string): string => stemAndKind(nameOf(path))[1];

const nameOf = (path: string): string => folded(path.slice(path.lastIndexOf("/") + 1));

/** A name without its extension, and what kind of file it is: the
 *  extension, all that hold plain text being one. */
function stemAndKind(name: string): [stem: string, kind: string] {
  const at = name.lastIndexOf(".");
  const [stem, ext] = at > 0 ? [name.slice(0, at), name.slice(at)] : [name, ""];
  return [stem, ["", ".md", ".markdown", ".txt"].includes(ext) ? ".md" : ext];
}

type Named = {
  local: Files;
  remote: Files;
  base: Map<string, string>;
  rebased: [string, string, string][];
  held: Held[];
};

/** One name, one file (spec Q7): two paths that differ only in their
 *  accents' Unicode form are one file, here, there and in the base. */
function oneNameOneFile(local: Files, remote: Files, base: Map<string, string>): Named {
  const named: Named = { local: new Map(), remote: new Map(), base: new Map(), rebased: [], held: [] };
  const byName = (files: Files): Map<string, string[]> => {
    const out = new Map<string, string[]>();
    for (const p of sorted(files.keys())) {
      const name = foldedForm(p);
      out.set(name, [...(out.get(name) ?? []), p]);
    }
    return out;
  };
  const sortedEntries = <T>(m: Map<string, T>): [string, T][] => sorted(m.keys()).map((k) => [k, m.get(k)!]);
  // Which of a name's spellings is planned; the others are held.
  const pick = (name: string, paths: string[], first: string | undefined, other: Files): string | undefined =>
    (first !== undefined && paths.includes(first) ? first : undefined) ??
    paths.find((p) => base.has(p)) ??
    paths.find((p) => other.has(p)) ??
    paths.find((p) => p === name) ??
    paths[0];
  // Name → the spelling it is planned under.
  const spelling = new Map<string, string>();
  for (const [name, paths] of sortedEntries(byName(local))) {
    const kept = pick(name, paths, undefined, remote);
    if (kept === undefined) continue;
    for (const p of paths.filter((p) => p !== kept)) named.held.push({ path: p, here: true, case: false });
    const f = local.get(kept);
    if (f) named.local.set(kept, f);
    spelling.set(name, kept);
  }
  for (const [name, paths] of sortedEntries(byName(remote))) {
    const mine = spelling.get(name);
    const chosen = pick(name, paths, mine, local);
    if (chosen === undefined) continue;
    for (const p of paths.filter((p) => p !== chosen)) named.held.push({ path: p, here: false, case: false });
    const at = mine ?? chosen;
    const f = remote.get(chosen);
    if (f) named.remote.set(at, f);
    if (!spelling.has(name)) spelling.set(name, at);
  }
  for (const [p, h] of sortedEntries(base)) {
    const to = spelling.get(foldedForm(p)) ?? p;
    if (to === p || base.has(to) || named.base.has(to)) {
      named.base.set(p, h);
    } else {
      named.base.set(to, h);
      named.rebased.push([p, to, h]);
    }
  }
  return named;
}

/** Two files on the server whose names differ only in case (its disk tells
 *  case apart): this device keeps one of them, the same on every pass, and
 *  holds the others. The ones this device has, or synced before, stay in
 *  play; when none does, the first in byte order. */
function caseTwinsThere(local: Files, remote: Files, base: Map<string, string>, held: Held[]): void {
  const byName = new Map<string, string[]>();
  for (const p of sorted(remote.keys())) {
    const name = folded(p);
    byName.set(name, [...(byName.get(name) ?? []), p]);
  }
  for (const name of sorted(byName.keys())) {
    const paths = byName.get(name)!;
    if (paths.length < 2) continue;
    let kept = paths.filter((p) => local.has(p) || base.has(p));
    if (kept.length === 0) kept = [paths[0]!];
    for (const p of paths.filter((p) => !kept.includes(p))) {
      remote.delete(p);
      held.push({ path: p, here: false, case: true });
    }
  }
}

function decide(path: string, [l, r, b]: Hashes, first: boolean, taken: Set<string>, copyName: CopyName, actions: Action[]): void {
  const conflict = (hash: string): void => {
    const copy = copyName(path, taken);
    taken.add(copy);
    actions.push({ t: "conflict", path, copy, hash });
  };
  if (l === r) {
    if (b !== l) actions.push({ t: "agree", path, hash: l });
    return;
  }
  if (first) {
    // No base: copy what one side alone has, conflict on both.
    if (l !== null && r === null) actions.push({ t: "upload", path, base: null });
    else if (l === null && r !== null) actions.push({ t: "download", path, hash: r });
    else if (l !== null && r !== null) conflict(r);
    return;
  }
  const localChanged = l !== b;
  const remoteChanged = r !== b;
  if (!localChanged && remoteChanged) {
    if (r !== null) actions.push({ t: "download", path, hash: r });
    else if (l !== null) actions.push({ t: "deleteLocal", path });
  } else if (localChanged && !remoteChanged) {
    if (l !== null) actions.push({ t: "upload", path, base: r });
    else if (r !== null) actions.push({ t: "deleteRemote", path, base: r });
  } else if (l === null && r !== null) {
    // Deleted here, edited there: the edit wins.
    actions.push({ t: "download", path, hash: r });
  } else if (l !== null && r === null) {
    // Edited here, deleted there: the file comes back.
    actions.push({ t: "upload", path, base: null });
  } else if (l !== null && r !== null) {
    conflict(r);
  } else {
    actions.push({ t: "agree", path, hash: null });
  }
}

// ---- Two appends joined (ADR 0079 item 8) ----------------------------------

/** Whether a path is one the append-merge applies to: a note (`.md`, in
 *  any case). */
export function mergesByAppend(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name.length > 3 && name.slice(-3).toLowerCase() === ".md";
}

const concat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

const NL = 0x0a;

/** The base, the server's tail, then this side's, on a line of its own: a
 *  newline between them when the server's ends mid-line and this one does
 *  not start with one (the engine's `joined`, verso-core sync/append.rs). */
const joined = (prefix: Uint8Array, there: Uint8Array, here: Uint8Array): Uint8Array =>
  there.length > 0 && there[there.length - 1] !== NL && here.length > 0 && here[0] !== NL
    ? concat(prefix, there, Uint8Array.of(NL), here)
    : concat(prefix, there, here);

/** The two appends joined, or null when the change on both sides is not two
 *  appends. `base` is the SHA-256 of the file both sides last agreed on;
 *  its length is found: the one prefix shared by both versions whose hash
 *  is `base`. The result is the base, the server's tail (`remote`), then
 *  this device's (`local`). */
export function appendMerge(base: string, local: Uint8Array, remote: Uint8Array): Uint8Array | null {
  const shortest = Math.min(local.length, remote.length);
  if (shortest === 0) return null;
  let common = 0;
  while (common < shortest && local[common] === remote[common]) common++;
  const hasher = new Sha256();
  let hashed = 0;
  for (let k = 0; k <= Math.min(common, shortest - 1); k++) {
    const endsLine = k === 0 || local[k - 1] === NL;
    const tailsStartLine = local[k] === NL && remote[k] === NL;
    if (!(endsLine || tailsStartLine)) continue;
    hasher.update(local.subarray(hashed, k));
    hashed = k;
    if (hasher.clone().hex() === base) return joined(local.subarray(0, k), remote.subarray(k), local.subarray(k));
  }
  return null;
}

/** The longest prefix `templateMerge` hashes in search of the template. */
const TEMPLATE_MAX = 1 << 20;

/** Two versions of a note that both sides made apart, each from the same
 *  filled template (ADR 0093 item 12): the template is their base, each
 *  side's additions after it are appends, and they are joined. Unlike
 *  `appendMerge`, a side may have added nothing. */
export function templateMerge(template: string, local: Uint8Array, remote: Uint8Array): Uint8Array | null {
  if (local.length === remote.length && local.every((b, i) => b === remote[i])) return null;
  const shortest = Math.min(local.length, remote.length);
  let common = 0;
  while (common < shortest && local[common] === remote[common]) common++;
  const hasher = new Sha256();
  let hashed = 0;
  for (let k = 0; k <= Math.min(common, TEMPLATE_MAX); k++) {
    const here = local.subarray(k);
    const there = remote.subarray(k);
    const oneEmpty = here.length === 0 || there.length === 0;
    const endsLine = k === 0 || local[k - 1] === NL;
    const tailsStartLine = here[0] === NL && there[0] === NL;
    if (!(oneEmpty || endsLine || tailsStartLine)) continue;
    hasher.update(local.subarray(hashed, k));
    hashed = k;
    if (hasher.clone().hex() === template) return joined(local.subarray(0, k), there, here);
  }
  return null;
}
