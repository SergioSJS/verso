// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A board edited apart, merged by element (ADR 0122 B7, Q7 a), for the
// browser's offline copy: `crates/verso-core/src/sync/boards.rs` written
// again in TypeScript, with the board's reader and writer of
// `crates/verso-core/src/canvas.rs` it needs (each string and number kept
// as written, Obsidian's layout), and held to the same answers by
// test/sync-vectors.json. Each node and edge is a unit matched by its id;
// an element changed on both sides, or deleted against changed, is the
// whole board's copy; the server's order, this device's new elements
// after; Verso's own `verso` key merged key by key, its `drawing` by element
// id like the nodes; every other top-level key one unit. Only a board already in
// Obsidian's layout is merged (ADR 0057 point 13).

import type { Merged, Origin, Refused } from "./blocks";

const MAX_DEPTH = 64;
const MAX_ELEMENTS = 50_000;

type Json =
  | { k: "null" }
  | { k: "bool"; v: boolean }
  | { k: "num"; raw: string }
  | { k: "str"; value: string; raw: string | null }
  | { k: "arr"; items: Json[] }
  | { k: "obj"; entries: [string, Json][] };

class Bad extends Error {}

class Refusal extends Error {
  constructor(readonly why: Refused) {
    super(why);
  }
}

// ---- The reader (canvas.rs's Parser) --------------------------------------------

class Parser {
  pos = 0;
  constructor(readonly src: string) {}

  space(): void {
    while (this.pos < this.src.length && " \t\n\r".includes(this.src[this.pos] ?? "x")) this.pos++;
  }

  eat(ch: string): boolean {
    if (this.src[this.pos] === ch) {
      this.pos++;
      return true;
    }
    return false;
  }

  value(depth: number): Json {
    if (depth > MAX_DEPTH) throw new Bad();
    const c = this.src[this.pos];
    if (c === "{") return this.object(depth);
    if (c === "[") return this.array(depth);
    if (c === '"') return this.string();
    for (const [word, v] of [["true", { k: "bool", v: true }], ["false", { k: "bool", v: false }], ["null", { k: "null" }]] as [string, Json][]) {
      if (c === word[0]) {
        if (!this.src.startsWith(word, this.pos)) throw new Bad();
        this.pos += word.length;
        return v;
      }
    }
    if (c === "-" || (c !== undefined && c >= "0" && c <= "9")) return this.number();
    throw new Bad();
  }

  object(depth: number): Json {
    this.pos++;
    const entries: [string, Json][] = [];
    this.space();
    if (this.eat("}")) return { k: "obj", entries };
    for (;;) {
      this.space();
      if (this.src[this.pos] !== '"') throw new Bad();
      const key = this.string();
      this.space();
      if (!this.eat(":")) throw new Bad();
      this.space();
      entries.push([key.k === "str" ? key.value : "", this.value(depth + 1)]);
      this.space();
      if (this.eat(",")) continue;
      if (this.eat("}")) return { k: "obj", entries };
      throw new Bad();
    }
  }

  array(depth: number): Json {
    this.pos++;
    const items: Json[] = [];
    this.space();
    if (this.eat("]")) return { k: "arr", items };
    for (;;) {
      this.space();
      items.push(this.value(depth + 1));
      this.space();
      if (this.eat(",")) continue;
      if (this.eat("]")) return { k: "arr", items };
      throw new Bad();
    }
  }

  digits(): boolean {
    const from = this.pos;
    while (/[0-9]/.test(this.src[this.pos] ?? "")) this.pos++;
    return this.pos > from;
  }

  number(): Json {
    const start = this.pos;
    this.eat("-");
    if (!this.eat("0") && !this.digits()) throw new Bad();
    if (this.eat(".") && !this.digits()) throw new Bad();
    if (this.src[this.pos] === "e" || this.src[this.pos] === "E") {
      this.pos++;
      if (this.src[this.pos] === "+" || this.src[this.pos] === "-") this.pos++;
      if (!this.digits()) throw new Bad();
    }
    return { k: "num", raw: this.src.slice(start, this.pos) };
  }

  hex4(): number {
    const d = this.src.slice(this.pos, this.pos + 4);
    if (!/^[0-9a-fA-F]{4}$/.test(d)) throw new Bad();
    this.pos += 4;
    return parseInt(d, 16);
  }

  string(): Json {
    const start = this.pos;
    this.pos++;
    let value = "";
    for (;;) {
      if (this.pos >= this.src.length) throw new Bad();
      const c = this.src.charCodeAt(this.pos);
      if (c === 0x22) {
        this.pos++;
        break;
      }
      if (c === 0x5c) {
        this.pos++;
        const e = this.src[this.pos];
        if (e === undefined) throw new Bad();
        this.pos++;
        const simple: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
        if (e in simple) value += simple[e];
        else if (e === "u") {
          const first = this.hex4();
          let ch: string | null = null;
          if (first >= 0xd800 && first < 0xdc00 && this.src.startsWith("\\u", this.pos)) {
            const back = this.pos;
            this.pos += 2;
            const second = this.hex4();
            if (second >= 0xdc00 && second < 0xe000) ch = String.fromCharCode(first, second);
            else this.pos = back;
          } else if (first < 0xd800 || first >= 0xe000) ch = String.fromCharCode(first);
          // A lone surrogate: the value gets U+FFFD, the token keeps it.
          value += ch ?? "�";
        } else throw new Bad();
        continue;
      }
      if (c < 0x20) throw new Bad();
      value += this.src[this.pos];
      this.pos++;
    }
    return { k: "str", value, raw: this.src.slice(start, this.pos) };
  }
}

/** A canvas as read: its tree and what follows it, or null when it is
 *  not one value of JSON. */
function parse(text: string): { root: Json; trailing: string } | null {
  try {
    const p = new Parser(text);
    p.space();
    const root = p.value(0);
    const end = p.pos;
    p.space();
    if (p.pos !== text.length) return null;
    return { root, trailing: text.slice(end) };
  } catch (e) {
    if (e instanceof Bad) return null;
    throw e;
  }
}

// ---- The writer (canvas.rs's layout) --------------------------------------------

const isScalar = (v: Json): boolean => v.k !== "arr" && v.k !== "obj";

/** A string as `JSON.stringify` writes it, as Obsidian does. */
export function quoted(s: string): string {
  let out = '"';
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (ch === '"') out += '\\"';
    else if (ch === "\\") out += "\\\\";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (c === 8) out += "\\b";
    else if (c === 12) out += "\\f";
    else if (c < 0x20) out += `\\u${c.toString(16).padStart(4, "0")}`;
    else out += ch;
  }
  return out + '"';
}

function layout(v: Json, depth: number): string {
  switch (v.k) {
    case "null":
      return "null";
    case "bool":
      return v.v ? "true" : "false";
    case "num":
      return v.raw;
    case "str":
      return v.raw ?? quoted(v.value);
    case "arr": {
      if (v.items.every(isScalar)) return `[${v.items.map((x) => layout(x, depth + 1)).join(",")}]`;
      const tabs = "\t".repeat(depth + 1);
      return `[\n${v.items.map((x) => tabs + layout(x, depth + 1)).join(",\n")}\n${"\t".repeat(depth)}]`;
    }
    case "obj": {
      if (v.entries.every(([, x]) => isScalar(x))) return `{${v.entries.map(([k, x]) => `${quoted(k)}:${layout(x, depth + 1)}`).join(",")}}`;
      const tabs = "\t".repeat(depth + 1);
      return `{\n${v.entries.map(([k, x]) => `${tabs}${quoted(k)}:${layout(x, depth + 1)}`).join(",\n")}\n${"\t".repeat(depth)}}`;
    }
  }
}

/** By value, as the Rust tree compares: a token's spelling does not count,
 *  an object's key order does. */
function same(a: Json | undefined, b: Json | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  switch (a.k) {
    case "null":
      return b.k === "null";
    case "bool":
      return b.k === "bool" && a.v === b.v;
    case "num":
      return b.k === "num" && (a.raw === b.raw || Number(a.raw) === Number(b.raw));
    case "str":
      return b.k === "str" && a.value === b.value;
    case "arr":
      return b.k === "arr" && a.items.length === b.items.length && a.items.every((x, i) => same(x, b.items[i]));
    case "obj":
      return b.k === "obj" && a.entries.length === b.entries.length && a.entries.every(([k, x], i) => b.entries[i]?.[0] === k && same(x, b.entries[i]?.[1]));
  }
}

function keyTwice(v: Json): boolean {
  if (v.k === "arr") return v.items.some(keyTwice);
  if (v.k !== "obj") return false;
  const seen = new Set<string>();
  return v.entries.some(([k, x]) => seen.size === seen.add(k).size || keyTwice(x));
}

// ---- The merge (boards.rs) ------------------------------------------------------

const BY_ID = ["nodes", "edges"];

function read(text: string): { keys: [string, Json][]; trailing: string } {
  const c = parse(text);
  if (!c || layout(c.root, 0) + c.trailing !== text || keyTwice(c.root) || c.root.k !== "obj") throw new Refusal("board");
  return { keys: c.root.entries, trailing: c.trailing };
}

/** The value under `key`: the last one, as the Rust tree's `get`. */
function getIn(v: Json, key: string): Json | undefined {
  if (v.k !== "obj") return undefined;
  for (let i = v.entries.length - 1; i >= 0; i--) if (v.entries[i]?.[0] === key) return v.entries[i]?.[1];
  return undefined;
}

const firstKey = (keys: [string, Json][], key: string): Json | undefined => keys.find(([k]) => k === key)?.[1];

function idOf(v: Json): string | undefined {
  const id = getIn(v, "id");
  return id?.k === "str" ? id.value : undefined;
}

type Kept = [Json | undefined, Origin | null];

function three(b: Json | undefined, h: Json | undefined, t: Json | undefined): Kept {
  if (same(h, b)) return [t, same(t, b) ? null : "there"];
  if (same(t, b)) return [h, "here"];
  if (same(h, t)) return [h, "both"];
  throw new Refusal("same_element");
}

function byId(items: Json[]): Map<string, Json> {
  if (items.length > MAX_ELEMENTS) throw new Refusal("too_many_blocks");
  const out = new Map<string, Json>();
  for (const item of items) {
    const id = idOf(item);
    if (id === undefined) throw new Refusal("board");
    if (item.k !== "obj" || out.has(id)) throw new Refusal("board");
    out.set(id, item);
  }
  return out;
}

type Counts = { here: number; there: number };
const add = (n: Counts, o: Origin | null): void => {
  if (o === "here") n.here++;
  else if (o === "there") n.there++;
};

function elements(base: Json[], here: Json[], there: Json[], n: Counts): [Json, Origin | null][] {
  const bm = byId(base);
  const hm = byId(here);
  const tm = byId(there);
  const out: [Json, Origin | null][] = [];
  for (const t of there) {
    const id = idOf(t) ?? "";
    const [taken, origin] = three(bm.get(id), hm.get(id), t);
    add(n, origin);
    if (taken) out.push([taken, origin]);
  }
  for (const [id, b] of bm) if (!tm.has(id)) add(n, three(b, hm.get(id), undefined)[1]);
  for (const h of here) {
    const id = idOf(h) ?? "";
    if (!bm.has(id) && !tm.has(id)) {
      n.here++;
      out.push([h, "here"]);
    }
  }
  return out;
}

const entriesOf = (v: Json | undefined): [string, Json][] | undefined => (v === undefined ? [] : v.k === "obj" ? v.entries : undefined);

/** Verso's own `verso` key, key by key, its `drawing` by element id. */
function verso(b: [string, Json][], h: [string, Json][], t: [string, Json][], n: Counts): [Json, Origin | null] {
  const m: Counts = { here: 0, there: 0 };
  const order = t.map(([k]) => k);
  const known = new Set(order);
  for (const [k] of [...b, ...h]) if (!known.has(k)) known.add(k), order.push(k);
  const keys: [string, Json][] = [];
  const arr = (v: Json | undefined): Json[] | undefined => (v?.k === "arr" ? v.items : undefined);
  for (const key of order) {
    const bv = firstKey(b, key);
    const hv = firstKey(h, key);
    const tv = firstKey(t, key);
    const ba = bv === undefined ? [] : arr(bv);
    const ha = arr(hv);
    const ta = arr(tv);
    if (key === "drawing" && ba && ha && ta) {
      keys.push([key, { k: "arr", items: elements(ba, ha, ta, m).map(([v]) => v) }]);
      continue;
    }
    const [taken, o] = three(bv, hv, tv);
    add(m, o);
    if (taken) keys.push([key, taken]);
  }
  n.here += m.here;
  n.there += m.there;
  const origin: Origin | null = m.here > 0 && m.there === 0 ? "here" : m.there > 0 && m.here === 0 ? "there" : null;
  return [{ k: "obj", entries: keys }, origin];
}

type Unit = { key: string; whole?: [Json, Origin | null]; items?: [Json, Origin | null][] };
const unitJson = (u: Unit): Json => (u.items ? { k: "arr", items: u.items.map(([v]) => v) } : u.whole![0]);

/** `base`, this device's board and the server's merged by element (the
 *  engine's `boards::merge`), or why not. */
export function mergeBoard(base: string, here: string, there: string): Merged {
  const b = read(base);
  const h = read(here);
  const t = read(there);
  const n: Counts = { here: 0, there: 0 };
  const order = t.keys.map(([k]) => k);
  const known = new Set(order);
  for (const [k] of [...b.keys, ...h.keys]) if (!known.has(k)) known.add(k), order.push(k);
  const units: Unit[] = [];
  const items = (v: Json | undefined): Json[] | undefined => (v?.k === "arr" ? v.items : undefined);
  for (const key of order) {
    const bv = firstKey(b.keys, key);
    const hv = firstKey(h.keys, key);
    const tv = firstKey(t.keys, key);
    const ba = bv === undefined ? [] : items(bv);
    const ha = items(hv);
    const ta = items(tv);
    if (BY_ID.includes(key) && ba && ha && ta) {
      units.push({ key, items: elements(ba, ha, ta, n) });
      continue;
    }
    const [be, he, te] = [entriesOf(bv), hv === undefined ? undefined : entriesOf(hv), tv === undefined ? undefined : entriesOf(tv)];
    if (key === "verso" && be && he && te) {
      units.push({ key, whole: verso(be, he, te, n) });
      continue;
    }
    const [taken, o] = three(bv, hv, tv);
    add(n, o);
    if (taken) units.push({ key, whole: [taken, o] });
  }
  const trailing = h.trailing === b.trailing ? t.trailing : h.trailing;
  // Written piece by piece, as the root's layout, with the marks.
  const chunks: [string, Origin | null][] = [];
  const put = (s: string, o: Origin | null = null): void => void chunks.push([s, o]);
  const jsons = units.map(unitJson);
  const oneLine = jsons.every(isScalar);
  put(oneLine ? "{" : "{\n");
  units.forEach((u, i) => {
    if (oneLine && i > 0) put(",");
    if (!oneLine) put("\t");
    if (u.items && u.items.length > 0) {
      put(`${quoted(u.key)}:[\n`);
      u.items.forEach(([v, o], j) => {
        put("\t\t");
        put(layout(v, 2), o);
        put(j + 1 < (u.items?.length ?? 0) ? ",\n" : "\n");
      });
      put("\t]");
    } else if (u.items) put(`${quoted(u.key)}:[]`);
    else put(`${quoted(u.key)}:${layout(jsons[i]!, 1)}`, u.whole![1]);
    if (!oneLine) put(i + 1 < units.length ? ",\n" : "\n");
  });
  put("}");
  put(trailing);
  const text = chunks.map(([s]) => s).join("");
  const root: Json = { k: "obj", entries: units.map((u, i) => [u.key, jsons[i]!]) };
  if (layout(root, 0) + trailing !== text || parse(text) === null) throw new Refusal("unsplit");
  const enc = new TextEncoder();
  const marks: Merged["marks"] = [];
  let at = 0;
  for (const [s, o] of chunks) {
    const size = enc.encode(s).length;
    if (o !== null) marks.push({ start: at, end: at + size, origin: o });
    at += size;
  }
  return { bytes: enc.encode(text), here: n.here, there: n.there, conflicts: 0, marks };
}

/** [`mergeBoard`], its refusal as the reason. */
export function mergeBoardOr(base: string, here: string, there: string): Merged | { refused: Refused } {
  try {
    return mergeBoard(base, here, there);
  } catch (e) {
    if (e instanceof Refusal) return { refused: e.why };
    throw e;
  }
}
