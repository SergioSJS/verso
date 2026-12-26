// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the browser keeps of the folders made available offline (ADR 0092
// items 3 and 6): IndexedDB, the one store every target browser offers with
// persistence. Per folder: its files (the bytes, and their hash and size,
// which sync compares), the sync's state outside the files — the cursor and
// the base, ADR 0079 item 3 — and a few facts about the folder.
//
// Everything above is written against `Store`, so that the same syncer is
// tested against the in-memory store in Node (the property test of ADR 0092
// item 1 and Consequences) and runs against IndexedDB in the page. The
// service worker (sw.ts) reads the same database to answer a folder's
// pictures offline, so the names below are shared with it.

import { type Came, newState, type State } from "./engine";

export const DB_NAME = "verso-offline";
// 2: the bases kept to merge a note by block, and the merges kept 30 days
// (ADR 0122 items 3 and 9).
export const DB_VERSION = 2;

/** What the browser keeps about a folder made available offline. */
export type Kept = {
  /** The folder's key for the window (`FolderInfo::key`): its sync status is heard under it. */
  key: string;
  /** The folder's id on the server. */
  id: string;
  name: string;
  /** The role the person had there when last connected. */
  role: string;
  /** The account that kept it: signing out of it wipes the folder. */
  account: string;
  /** "opened": a picture or a PDF is kept once opened; "all": every one. */
  attachments: "opened" | "all";
  /** The attachments opened while connected, to keep (ADR 0092 item 3). */
  opened: string[];
  /** When it was turned on, `YYYY-MM-DDTHH:MM:SSZ`. */
  since: string;
  /** When the last pass ended. */
  last: string | null;
};

/** A file's facts without its bytes. */
export type FileMeta = { hash: string; size: number; modified: number };
export type StoredFile = FileMeta & { path: string; bytes: Uint8Array };

/** The browser's storage is full, or refused the write (the quota, ADR 0092
 *  item 3): a write that cannot be kept says so where it was made. */
export class StoreFull extends Error {
  constructor(message = "the browser's storage is full") {
    super(message);
    this.name = "StoreFull";
  }
}

/** A merge by block this device made (ADR 0122 item 9), kept 30 days: its
 *  inputs, its result, and where each changed stretch came from. */
export type MergeRow = {
  n: number;
  path: string;
  /** Milliseconds since the epoch. */
  at: number;
  here: number;
  there: number;
  conflicts: number;
  who: string | null;
  base: Uint8Array;
  mine: Uint8Array;
  theirs: Uint8Array;
  result: Uint8Array;
  resultHash: string;
  marks: { start: number; end: number; origin: string }[];
  undone: number | null;
};

export interface Store {
  folders(): Promise<Kept[]>;
  folder(id: string): Promise<Kept | null>;
  putFolder(folder: Kept): Promise<void>;
  /** The folder, its files and its state, all gone. */
  removeFolder(id: string): Promise<void>;
  state(id: string): Promise<State | null>;
  putState(id: string, state: State): Promise<void>;
  /** The folder's files, without their bytes. */
  listing(id: string): Promise<Map<string, FileMeta>>;
  file(id: string, path: string): Promise<StoredFile | null>;
  /** Every file with its bytes, for the offline core to start from. */
  all(id: string): Promise<StoredFile[]>;
  putFile(id: string, file: StoredFile): Promise<void>;
  deleteFile(id: string, path: string): Promise<void>;
  /** The bases kept to merge by block (ADR 0122 item 3): bytes by their
   *  SHA-256, outside the folder's files. */
  base(id: string, hash: string): Promise<Uint8Array | null>;
  baseHashes(id: string): Promise<Set<string>>;
  putBase(id: string, hash: string, bytes: Uint8Array): Promise<void>;
  /** Only the bases of `keep` kept. */
  keepBases(id: string, keep: ReadonlySet<string>): Promise<void>;
  /** The folder's merges kept, and one kept or replaced (by its `n`). */
  merges(id: string): Promise<MergeRow[]>;
  putMerge(id: string, merge: MergeRow): Promise<void>;
  deleteMerge(id: string, n: number): Promise<void>;
  /** Small facts of the device (the account last seen, …). */
  fact<T>(name: string): Promise<T | null>;
  putFact(name: string, value: unknown): Promise<void>;
  /** Everything this device keeps, gone (sign-out, revocation). */
  wipe(): Promise<void>;
}

/** The writes a folder has not sent: files whose hash is not their base's,
 *  and files of the base that are gone here (ADR 0092 item 7; ADR 0079 item
 *  6: offline, nothing queues but the state's difference). */
export function waiting(listing: Map<string, FileMeta>, state: State | null): number {
  if (!state) return 0;
  let n = 0;
  for (const [path, f] of listing) if (state.base.get(path) !== f.hash) n++;
  for (const path of state.base.keys()) if (!listing.has(path)) n++;
  return n;
}

// ---- In memory ---------------------------------------------------------------

export class MemoryStore implements Store {
  private kept = new Map<string, Kept>();
  private states = new Map<string, State>();
  private files = new Map<string, Map<string, StoredFile>>();
  private facts = new Map<string, unknown>();
  private bases = new Map<string, Map<string, Uint8Array>>();
  private mergeRows = new Map<string, Map<number, MergeRow>>();
  /** For a test: the next `putFile` is refused as the browser's quota would. */
  full = false;

  async folders(): Promise<Kept[]> {
    return [...this.kept.values()].map((k) => ({ ...k }));
  }
  async folder(id: string): Promise<Kept | null> {
    const k = this.kept.get(id);
    return k ? { ...k } : null;
  }
  async putFolder(folder: Kept): Promise<void> {
    this.kept.set(folder.id, { ...folder });
  }
  async removeFolder(id: string): Promise<void> {
    this.kept.delete(id);
    this.states.delete(id);
    this.files.delete(id);
    this.bases.delete(id);
    this.mergeRows.delete(id);
  }
  async state(id: string): Promise<State | null> {
    const s = this.states.get(id);
    return s ? { ...s, base: new Map(s.base), made: new Map(s.made), from: new Map(s.from) } : null;
  }
  async putState(id: string, state: State): Promise<void> {
    this.states.set(id, { ...state, base: new Map(state.base), made: new Map(state.made), from: new Map(state.from) });
  }
  async listing(id: string): Promise<Map<string, FileMeta>> {
    const out = new Map<string, FileMeta>();
    for (const [p, f] of this.files.get(id) ?? []) out.set(p, { hash: f.hash, size: f.size, modified: f.modified });
    return out;
  }
  async file(id: string, path: string): Promise<StoredFile | null> {
    const f = this.files.get(id)?.get(path);
    return f ? { ...f, bytes: f.bytes.slice() } : null;
  }
  async all(id: string): Promise<StoredFile[]> {
    return [...(this.files.get(id)?.values() ?? [])].map((f) => ({ ...f, bytes: f.bytes.slice() }));
  }
  async putFile(id: string, file: StoredFile): Promise<void> {
    if (this.full) throw new StoreFull();
    const dir = this.files.get(id) ?? new Map<string, StoredFile>();
    this.files.set(id, dir);
    dir.set(file.path, { ...file, bytes: file.bytes.slice() });
  }
  async deleteFile(id: string, path: string): Promise<void> {
    this.files.get(id)?.delete(path);
  }
  async base(id: string, hash: string): Promise<Uint8Array | null> {
    return this.bases.get(id)?.get(hash)?.slice() ?? null;
  }
  async baseHashes(id: string): Promise<Set<string>> {
    return new Set(this.bases.get(id)?.keys() ?? []);
  }
  async putBase(id: string, hash: string, bytes: Uint8Array): Promise<void> {
    if (this.full) throw new StoreFull();
    const m = this.bases.get(id) ?? new Map<string, Uint8Array>();
    this.bases.set(id, m);
    m.set(hash, bytes.slice());
  }
  async keepBases(id: string, keep: ReadonlySet<string>): Promise<void> {
    const m = this.bases.get(id);
    if (m) for (const h of [...m.keys()]) if (!keep.has(h)) m.delete(h);
  }
  async merges(id: string): Promise<MergeRow[]> {
    return [...(this.mergeRows.get(id)?.values() ?? [])].map((r) => ({ ...r }));
  }
  async putMerge(id: string, merge: MergeRow): Promise<void> {
    const m = this.mergeRows.get(id) ?? new Map<number, MergeRow>();
    this.mergeRows.set(id, m);
    m.set(merge.n, { ...merge });
  }
  async deleteMerge(id: string, n: number): Promise<void> {
    this.mergeRows.get(id)?.delete(n);
  }
  async fact<T>(name: string): Promise<T | null> {
    return (this.facts.get(name) as T | undefined) ?? null;
  }
  async putFact(name: string, value: unknown): Promise<void> {
    this.facts.set(name, value);
  }
  async wipe(): Promise<void> {
    this.kept.clear();
    this.states.clear();
    this.files.clear();
    this.facts.clear();
    this.bases.clear();
    this.mergeRows.clear();
  }
}

// ---- IndexedDB ----------------------------------------------------------------

type StateRow = { id: string; server: string; folder: string; cursor: number; base: [string, string][]; paused: boolean; made: [string, string][]; from?: [string, Came][] };
type FileRow = { id: string; path: string } & FileMeta;
type BlobRow = { id: string; path: string; bytes: ArrayBuffer };
type BaseRow = { id: string; hash: string; bytes: ArrayBuffer };

const wait = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

const done = (t: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new DOMException("aborted", "AbortError"));
  });

/** A write the browser refused for want of room. */
function refusal(e: unknown): unknown {
  const name = (e as { name?: string } | null)?.name;
  return name === "QuotaExceededError" || name === "UnknownError" ? new StoreFull() : e;
}

export function openDatabase(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = factory.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = (e) => {
      const db = open.result;
      if (e.oldVersion < 1) {
        db.createObjectStore("folders", { keyPath: "id" });
        db.createObjectStore("states", { keyPath: "id" });
        db.createObjectStore("files", { keyPath: ["id", "path"] }).createIndex("folder", "id");
        db.createObjectStore("blobs", { keyPath: ["id", "path"] }).createIndex("folder", "id");
        db.createObjectStore("facts");
      }
      if (e.oldVersion < 2) {
        db.createObjectStore("bases", { keyPath: ["id", "hash"] }).createIndex("folder", "id");
        db.createObjectStore("merges", { keyPath: ["id", "n"] }).createIndex("folder", "id");
      }
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error("the offline store is open in another version of the page"));
  });
}

export class IdbStore implements Store {
  private db: Promise<IDBDatabase>;
  constructor(factory: IDBFactory = indexedDB) {
    this.db = openDatabase(factory);
  }

  private async tx(stores: string[], mode: IDBTransactionMode): Promise<IDBTransaction> {
    return (await this.db).transaction(stores, mode);
  }

  async folders(): Promise<Kept[]> {
    const t = await this.tx(["folders"], "readonly");
    return wait(t.objectStore("folders").getAll() as IDBRequest<Kept[]>);
  }
  async folder(id: string): Promise<Kept | null> {
    const t = await this.tx(["folders"], "readonly");
    return ((await wait(t.objectStore("folders").get(id))) as Kept | undefined) ?? null;
  }
  async putFolder(folder: Kept): Promise<void> {
    const t = await this.tx(["folders"], "readwrite");
    t.objectStore("folders").put(folder);
    await done(t).catch((e) => Promise.reject(refusal(e)));
  }
  async removeFolder(id: string): Promise<void> {
    const t = await this.tx(["folders", "states", "files", "blobs", "bases", "merges"], "readwrite");
    t.objectStore("folders").delete(id);
    t.objectStore("states").delete(id);
    for (const name of ["files", "blobs", "bases"]) {
      const range = IDBKeyRange.bound([id, ""], [id, "￿"]);
      t.objectStore(name).delete(range);
    }
    t.objectStore("merges").delete(IDBKeyRange.bound([id, -Infinity], [id, Infinity]));
    await done(t);
  }
  async state(id: string): Promise<State | null> {
    const t = await this.tx(["states"], "readonly");
    const row = (await wait(t.objectStore("states").get(id))) as StateRow | undefined;
    if (!row) return null;
    return { server: row.server, folder: row.folder, cursor: row.cursor, base: new Map(row.base), paused: row.paused, made: new Map(row.made), from: new Map(row.from ?? []) };
  }
  async putState(id: string, state: State): Promise<void> {
    const t = await this.tx(["states"], "readwrite");
    const row: StateRow = { id, server: state.server, folder: state.folder, cursor: state.cursor, base: [...state.base], paused: state.paused, made: [...state.made], from: [...state.from] };
    t.objectStore("states").put(row);
    await done(t).catch((e) => Promise.reject(refusal(e)));
  }
  async listing(id: string): Promise<Map<string, FileMeta>> {
    const t = await this.tx(["files"], "readonly");
    const rows = (await wait(t.objectStore("files").index("folder").getAll(id))) as FileRow[];
    return new Map(rows.map((r) => [r.path, { hash: r.hash, size: r.size, modified: r.modified }]));
  }
  async file(id: string, path: string): Promise<StoredFile | null> {
    const t = await this.tx(["files", "blobs"], "readonly");
    const [meta, blob] = await Promise.all([wait(t.objectStore("files").get([id, path])), wait(t.objectStore("blobs").get([id, path]))]);
    const m = meta as FileRow | undefined;
    const b = blob as BlobRow | undefined;
    return m && b ? { path, hash: m.hash, size: m.size, modified: m.modified, bytes: new Uint8Array(b.bytes) } : null;
  }
  async all(id: string): Promise<StoredFile[]> {
    const t = await this.tx(["files", "blobs"], "readonly");
    const [metas, blobs] = await Promise.all([wait(t.objectStore("files").index("folder").getAll(id)), wait(t.objectStore("blobs").index("folder").getAll(id))]);
    const bytes = new Map((blobs as BlobRow[]).map((b) => [b.path, b.bytes]));
    const out: StoredFile[] = [];
    for (const m of metas as FileRow[]) {
      const b = bytes.get(m.path);
      if (b) out.push({ path: m.path, hash: m.hash, size: m.size, modified: m.modified, bytes: new Uint8Array(b) });
    }
    return out;
  }
  async putFile(id: string, file: StoredFile): Promise<void> {
    const t = await this.tx(["files", "blobs"], "readwrite");
    try {
      t.objectStore("files").put({ id, path: file.path, hash: file.hash, size: file.size, modified: file.modified } satisfies FileRow);
      const copy = file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) as ArrayBuffer;
      t.objectStore("blobs").put({ id, path: file.path, bytes: copy } satisfies BlobRow);
    } catch (e) {
      // A refusal that comes at once (the quota) leaves nothing half-kept.
      try {
        t.abort();
      } catch {
        /* already over */
      }
      throw refusal(e);
    }
    await done(t).catch((e) => Promise.reject(refusal(e)));
  }
  async deleteFile(id: string, path: string): Promise<void> {
    const t = await this.tx(["files", "blobs"], "readwrite");
    t.objectStore("files").delete([id, path]);
    t.objectStore("blobs").delete([id, path]);
    await done(t);
  }
  async base(id: string, hash: string): Promise<Uint8Array | null> {
    const t = await this.tx(["bases"], "readonly");
    const row = (await wait(t.objectStore("bases").get([id, hash]))) as BaseRow | undefined;
    return row ? new Uint8Array(row.bytes) : null;
  }
  async baseHashes(id: string): Promise<Set<string>> {
    const t = await this.tx(["bases"], "readonly");
    const keys = (await wait(t.objectStore("bases").index("folder").getAllKeys(id))) as [string, string][];
    return new Set(keys.map((k) => k[1]));
  }
  async putBase(id: string, hash: string, bytes: Uint8Array): Promise<void> {
    const t = await this.tx(["bases"], "readwrite");
    const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    t.objectStore("bases").put({ id, hash, bytes: copy } satisfies BaseRow);
    await done(t).catch((e) => Promise.reject(refusal(e)));
  }
  async keepBases(id: string, keep: ReadonlySet<string>): Promise<void> {
    const gone = [...(await this.baseHashes(id))].filter((h) => !keep.has(h));
    if (gone.length === 0) return;
    const t = await this.tx(["bases"], "readwrite");
    for (const h of gone) t.objectStore("bases").delete([id, h]);
    await done(t);
  }
  async merges(id: string): Promise<MergeRow[]> {
    const t = await this.tx(["merges"], "readonly");
    const rows = (await wait(t.objectStore("merges").index("folder").getAll(id))) as (MergeRow & { id: string })[];
    return rows.map(({ id: _id, ...r }) => r);
  }
  async putMerge(id: string, merge: MergeRow): Promise<void> {
    const t = await this.tx(["merges"], "readwrite");
    t.objectStore("merges").put({ ...merge, id });
    await done(t).catch((e) => Promise.reject(refusal(e)));
  }
  async deleteMerge(id: string, n: number): Promise<void> {
    const t = await this.tx(["merges"], "readwrite");
    t.objectStore("merges").delete([id, n]);
    await done(t);
  }
  async fact<T>(name: string): Promise<T | null> {
    const t = await this.tx(["facts"], "readonly");
    return ((await wait(t.objectStore("facts").get(name))) as T | undefined) ?? null;
  }
  async putFact(name: string, value: unknown): Promise<void> {
    const t = await this.tx(["facts"], "readwrite");
    t.objectStore("facts").put(value, name);
    await done(t);
  }
  async wipe(): Promise<void> {
    const all = ["folders", "states", "files", "blobs", "facts", "bases", "merges"];
    const t = await this.tx(all, "readwrite");
    for (const name of all) t.objectStore(name).clear();
    await done(t);
  }
}

export { newState };
