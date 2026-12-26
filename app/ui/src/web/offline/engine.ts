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
 *  has crossed. `of`: what it is by its name or its bytes. `like`: every
 *  other file touched here on its pass; it may be any, or have its words.
 *  `waited`: what else it, or one it may be, was here meanwhile, each name
 *  with the bytes it had. `strange`: its folder may be one a table hid, taken
 *  out of it here. `beside`: another file waited in its folder, in one within
 *  it or in one above, that both sides had by another name; that it is at its
 *  name still says nothing then. `renamed`: the file the last pass took it for, renamed,
 *  gone here already then. `gone`: set once it was found gone from here, not
 *  crossed; it may come back, and is what it was. The higher, the later it
 *  went (the Rust `Came`). */
export type Came = { hash: string; over?: string; of: Was[]; like?: Was[]; waited?: Was[]; strange?: boolean; beside?: boolean; renamed?: string; gone?: number };

/** The files that have not crossed yet, each with those it may come from. */
export type Sources = Map<string, Came>;

/** The most files a new one is by its name or bytes, the most touched on its
 *  pass it names, and the most names of all the new files of a pass
 *  together, of each list; past them, one name no file has. */
const MOST = 200;
const MOST_LIKE = 1_000;
const MOST_OF_ALL = 10_000;
/** The most files that never crossed and are gone from here that are
 *  remembered: past it, the oldest go first. */
const MOST_GONE = 1_000;
const TOO_MANY: Was = ["?", ""];

/** The hash of a file with no bytes: a copy of nothing. */
const EMPTY = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

/** Whether what was said of a file still waits to be told: it has not
 *  crossed. `now`, the bytes both sides agree its path has; of one brought
 *  back by an edit, still those it had when it was gone there. */
export function waits(came: Came, path: string, now: string | undefined): boolean {
  if (now === came.over) return true;
  const form = foldedForm(path);
  return came.over === undefined && came.of.some(([p, hash]) => hash === now && foldedForm(p) === form);
}

/** Whether it names no file (the Rust `says_nothing`). */
export const saysNothing = (came: Came): boolean => came.of.length === 0 && (came.like?.length ?? 0) === 0 && (came.waited?.length ?? 0) === 0;

/** Whether the file here at `path`, changed on both sides, is another one put
 *  at its name: the two are not merged (the Rust `is_another`). */
export function isAnother(of: Sources, path: string): boolean {
  const came = of.get(path);
  return came !== undefined && (came.of.length > 0 || (came.over !== undefined && !saysNothing(came)));
}

/** Whether one new to both sides may be another, or have one's words: it is
 *  joined with the server's only where it still holds its template (the Rust
 *  `may_be_another`). */
export function mayBeAnother(of: Sources, path: string): boolean {
  const came = of.get(path);
  return came !== undefined && !saysNothing(came);
}

/** Whether `text` still has every line of `template` that says something, in
 *  their order; no template that says nothing is held (the Rust `holds`). */
export function holds(text: Uint8Array, template: Uint8Array): boolean {
  const lines = (b: Uint8Array): string[] => new TextDecoder().decode(b).split("\n").map((l) => l.trim()).filter((l) => l !== "");
  const asked = lines(template);
  let at = 0;
  for (const l of lines(text)) if (l === asked[at]) at++;
  return asked.length > 0 && at === asked.length;
}

const dirOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf("/")));
const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

/** Every folder the files `all` are in, those above each too. */
function foldersOf(all: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const path of all) for (let dir = dirOf(path); dir !== "" && !out.has(dir); dir = dirOf(dir)) out.add(dir);
  return out;
}

/** What is said of files goes on where this device put them: what was at
 *  `from`, a file or a folder, is at `to` on both sides now. Of those
 *  themselves nothing is said any more. */
export function nowAt(of: Sources, from: string, to: string): void {
  const was = foldedForm(from);
  const at = ([path, hash]: Was): Was => {
    const form = foldedForm(path);
    return form === was || form.startsWith(`${was}/`) ? [`${to}${form.slice(was.length)}`, hash] : [path, hash];
  };
  for (const [p, c] of [...of]) {
    if (c.of.some((w) => at(w)[0] !== w[0] && at(w)[0] === p)) of.delete(p);
    else of.set(p, { ...c, of: c.of.map(at), ...(c.like ? { like: c.like.map(at) } : {}), ...(c.waited ? { waited: c.waited.map(at) } : {}), ...(c.renamed === undefined ? {} : { renamed: at([c.renamed, ""])[0] }) });
  }
}

type Near = { all: Map<string, Was>; strange: boolean; known: string[] };
type Beside = { all: Was[]; strange: boolean; known: string[] };

/** What the new files that have not crossed may come from, by their folders:
 *  for a path, what is said of those in its folder or in one within it, then
 *  of those in each folder above; `known`: the ones both sides had. */
function besideOf(was: Sources, base: ReadonlyMap<string, string>): (path: string) => Beside[] {
  const own = new Map<string, Near>();
  const within = new Map<string, Near>();
  const add = (to: Map<string, Near>, dir: string, all: Was[], strange: boolean, known: string[]): void => {
    const near = to.get(dir) ?? { all: new Map<string, Was>(), strange: false, known: [] };
    near.known.push(...known);
    for (const w of all) if (!near.all.has(`${w[1]} ${w[0]}`)) near.all.set(`${w[1]} ${w[0]}`, w);
    near.strange ||= strange;
    to.set(dir, near);
  };
  for (const p of sorted(was.keys())) {
    const came = was.get(p)!;
    const all = [...came.of, ...(came.like ?? [])];
    // Of those gone, only a folder that may be a hidden one's.
    if (came.gone !== undefined && came.strange !== true) continue;
    if (came.over !== undefined || !waits(came, p, base.get(p))) continue;
    const dir = dirOf(p);
    const strange = came.strange === true;
    const known = came.of.length > 0 ? [p] : [];
    if (dir !== "") add(own, dir, all, strange, known);
    for (let above = dir; above !== ""; above = dirOf(above)) add(within, above, all, strange, known);
  }
  return (path) => {
    const dir = dirOf(path);
    const out = [within.get(dir)];
    for (let above = dirOf(dir); above !== ""; above = dirOf(above)) out.push(own.get(above));
    return out.flatMap((n) => (n ? [{ all: [...n.all.values()], strange: n.strange, known: n.known }] : []));
  };
}

/** The files that never crossed and are not here any more, each with what was
 *  said of it: put over nothing now, and the oldest forgotten past
 *  `MOST_GONE`. */
function goneFrom(was: Sources, base: ReadonlyMap<string, string>, here: (path: string) => string | null): Sources {
  const next = Math.max(0, ...[...was.values()].map((c) => c.gone ?? 0)) + 1;
  const gone: [string, Came][] = [];
  for (const p of sorted(was.keys())) {
    const { over, renamed: _, ...came } = was.get(p)!;
    if (here(p) !== null) continue;
    if (came.gone === undefined && over === undefined && !waits(came, p, base.get(p))) continue;
    gone.push([p, { ...came, gone: came.gone ?? next }]);
  }
  // A stable order: of one age, by their names.
  gone.sort((a, b) => a[1].gone! - b[1].gone!);
  return new Map(gone.slice(Math.max(0, gone.length - MOST_GONE)));
}

/** For each file that is not on the server yet as it is here, the files it
 *  may come from (the Rust `came_of`, ADR 0113 K.2): every file touched here
 *  since both sides last agreed, whose narrowest access the server gives a
 *  new one, so that what a table had hidden does not come out in the open;
 *  and apart, what it is by its name or its bytes. One put over another file
 *  names only the one whose bytes it has. `waiting`: the new files the plan
 *  leaves out; `here`: the hash of a file of the folder (empty: not read;
 *  null: not there); `was`: what this said on the last pass of those that did
 *  not cross on it. */
export function cameOf(actions: readonly Action[], base: ReadonlyMap<string, string>, [waiting, here]: [readonly string[], (path: string) => string | null], was: Sources): Sources {
  const out: Sources = new Map();
  // Those gone from here stay said, until they come back.
  const gone = goneFrom(was, base, here);
  if (actions.length === 0 && waiting.length === 0) return gone;
  const forms = new Map(sorted(base.keys()).map((p) => [foldedForm(p), base.get(p)!]));
  // Renamed there, and by this pass here before it is sent: the rest of the
  // plan has its new name, and all that is known of it its old one.
  const moved = new Map(actions.flatMap((a) => (a.t === "renameLocal" ? [[a.to, a.from] as const] : [])));
  const oldName = (path: string): string => moved.get(path) ?? path;
  const baseOf = (path: string): string | undefined => base.get(path) ?? base.get(oldName(path));
  const agreed = (path: string): string | undefined => forms.get(foldedForm(oldName(path)));
  const asItWas = (path: string): Was => [oldName(path), agreed(path) ?? ""];
  const key = (w: Was): string => `${w[1]} ${w[0]}`;
  const add = (to: Was[], named: Set<string>, more: Iterable<Was>): void => {
    for (const w of more) {
      if (named.has(key(w))) continue;
      named.add(key(w));
      to.push(w);
    }
  };
  // Edited, renamed, gone, or brought back by an edit. A folder nothing was
  // ever agreed on does not know what was.
  const touched: Was[] = [];
  const touchedWaited: Was[] = [];
  let touchedStrange = false;
  if (base.size === 0) touched.push(TOO_MANY);
  else {
    const named = new Set<string>();
    // One moved or written over that waits since an earlier pass as it is now
    // was touched before it.
    const waitsSince = (p: string): boolean => {
      const came = was.get(p);
      return came !== undefined && came.hash !== "" && here(p) === came.hash && waits(came, p, base.get(p));
    };
    for (const a of actions) {
      if (a.t === "renameLocal" || a.t === "deleteLocal") continue;
      if (a.t === "upload" && waitsSince(a.path)) continue;
      // A copy that waits is no reason for the other to be gone.
      if (a.t === "renameRemote" && waitsSince(a.to) && was.get(a.to)?.renamed === a.from) continue;
      // One only the other side changed; gone here, it comes back.
      if (a.t === "download" && here(a.path) !== null) continue;
      const path = a.t === "renameRemote" ? a.from : a.path;
      if (agreed(path) !== undefined) add(touched, named, [asItWas(path)]);
    }
    // One that never crossed, gone from its name or another there: any new
    // file may be it.
    for (const p of sorted(was.keys())) {
      const came = was.get(p)!;
      // Told on the pass it went.
      if (came.gone !== undefined) continue;
      if (here(p) === came.hash || !waits(came, p, base.get(p))) continue;
      add(touched, named, [...came.of, ...(came.like ?? [])]);
      touchedWaited.push([p, came.hash], ...(came.waited ?? []));
      touchedStrange ||= came.strange === true;
    }
  }
  // The files that are not here with the bytes they had, by those; nor
  // there, changed or gone, where a copy made here is of no file any more.
  const there = new Set(actions.flatMap((a) => (a.t === "download" || a.t === "deleteLocal" ? [foldedForm(oldName(a.path))] : [])));
  const left = new Map<string, string[]>();
  for (const p of sorted(base.keys())) {
    const hash = base.get(p)!;
    if (hash !== EMPTY && (here(p) !== hash || there.has(foldedForm(p)))) push(left, hash, p);
  }
  // And those that wait, by their bytes: a new file, or one put over
  // another, that has them is that one.
  const waited = new Map<string, string[]>();
  for (const p of sorted(was.keys())) {
    const came = was.get(p)!;
    if (came.hash !== "" && came.hash !== EMPTY && waits(came, p, base.get(p))) push(waited, came.hash, p);
  }
  // One gone from here comes back with its bytes, or with its name.
  const back = new Map<string, string[]>();
  for (const p of sorted(gone.keys())) push(back, foldedForm(nameOf(p)), p);
  const near = besideOf(was, base);
  let folders: Set<string> | null = null;
  const nobodys = (path: string): boolean => {
    folders ??= foldersOf(forms.keys());
    const dir = foldedForm(dirOf(path));
    return dir !== "" && !folders.has(dir);
  };
  let room = MOST_OF_ALL;
  let roomLike = MOST_OF_ALL;
  const say = (path: string, sentAs: string, over: string | null, renamed: string | null = null): void => {
    const hash = here(oldName(path)) ?? "";
    const before = was.get(oldName(path));
    const said = before && waits(before, oldName(path), baseOf(path)) ? before : null;
    let of: Was[] = [];
    const named = new Set<string>();
    if (over === null && agreed(path) !== undefined) add(of, named, [asItWas(path)]);
    const twins = (waited.get(hash) ?? []).filter((p) => p !== oldName(path));
    if (over === null && said === null) twins.push(...(back.get(foldedForm(nameOf(path))) ?? []).filter((p) => !twins.includes(p)));
    const told = [...(said ? [said] : []), ...twins.map((p) => was.get(p)!)];
    for (const c of told) add(of, named, c.of);
    add(of, named, (left.get(hash) ?? []).filter((p) => p !== oldName(path)).map((p): Was => [p, hash]));
    let like: Was[] = [];
    for (const c of told) add(like, named, c.like ?? []);
    // First seen beside files that wait: what is said of them is said of it,
    // whose folder may be the one that hid them.
    const allBeside = over === null ? near(path) : [];
    const beside = said === null ? allBeside : [];
    const besideOne = told.some((c) => c.beside === true) || allBeside.some((n) => n.known.some((p) => p !== oldName(path)));
    for (const n of beside) add(like, named, n.all);
    // One seen before those were touched is none of them; nor is one edited
    // in place.
    const fresh = over === null && (agreed(path) !== undefined || said === null || said.hash !== hash);
    if (fresh && renamed === null) add(like, named, touched);
    const strange = told.some((c) => c.strange === true) || (fresh && touchedStrange) || (over === null && said === null && nobodys(path)) || beside.some((n) => n.strange);
    // One written in while it waits was what it was.
    let at: Was[] = [];
    const it = new Set([key([oldName(path), hash])]);
    add(at, it, said?.waited ?? []);
    if (said && said.hash !== hash) add(at, it, [[oldName(path), said.hash]]);
    for (const p of twins) add(at, it, [[p, was.get(p)!.hash], ...(was.get(p)!.waited ?? [])]);
    if (fresh) add(at, it, touchedWaited);
    if (of.length === 0 && like.length === 0 && at.length === 0 && over !== null) return;
    if (at.length > MOST) [like, at] = [[TOO_MANY], []];
    if (of.length > Math.min(MOST, room)) of = [TOO_MANY];
    if (like.length > Math.min(MOST_LIKE, roomLike)) like = [TOO_MANY];
    room = Math.max(0, room - of.length);
    roomLike = Math.max(0, roomLike - like.length);
    out.set(sentAs, { hash, ...(over === null ? {} : { over }), of, ...(like.length > 0 ? { like } : {}), ...(at.length > 0 ? { waited: at } : {}), ...(strange ? { strange } : {}), ...(besideOne ? { beside: true } : {}), ...(renamed === null ? {} : { renamed }) });
  };
  for (const a of actions) {
    if (a.t === "upload") say(a.path, a.path, a.base);
    // Not sent as a new file: kept for when it is written in before it
    // crosses, and for what is made beside it.
    else if (a.t === "renameRemote") say(a.to, a.to, null, a.from);
    // This side's file, sent as new under the copy's name; and by its own.
    else if (a.t === "conflict") {
      say(a.path, a.copy, null);
      say(a.path, a.path, baseOf(a.path) ?? null);
    }
  }
  for (const p of waiting) if (agreed(p) === undefined) say(p, p, null);
  for (const [p, c] of gone) if (!out.has(p)) out.set(p, c);
  return out;
}

function push<T>(to: Map<string, T[]>, key: string, one: T): void {
  const all = to.get(key);
  if (all) all.push(one);
  else to.set(key, [one]);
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
