// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The merge by block of a note edited apart (ADR 0122, decided 2026-11-15),
// for the browser's offline copy (Q10 a): `crates/verso-core/src/sync/
// blocks.rs` and `keys.rs` written again in TypeScript, step for step, and
// held to the same answers by test/sync-vectors.json (offlineEngine.test.mjs)
// — one folder merges alike on the desktop, the phone and in a browser. The
// splitter cuts a version into merge blocks (Q3 b); each side is aligned to
// the base by Myers' diff; one side's change takes that side, two changes
// of different blocks both, two insertions at one place both with the
// server's first (Q5), one block changed differently on both a
// `> [!conflict]` callout holding both versions (Q4 b). The frontmatter and
// a `.base` merge per top-level key (Q6 a, Q8 b); a board by element (Q7 a,
// boards.ts).

import { isMap, isScalar, parseDocument } from "yaml";
import { mergeBoardOr } from "./boards";

export const MAX_BYTES = 4 << 20;
export const MAX_BLOCKS = 50_000;
export const MAX_EDITS = 10_000;

export type Kind = "note" | "base" | "board";
export type Origin = "here" | "there" | "both" | "conflict";
export type Labels = { title: string; there: string; here: string; deleted: string; kept: string };
export type Mark = { start: number; end: number; origin: Origin };
export type Merged = { bytes: Uint8Array; here: number; there: number; conflicts: number; marks: Mark[] };
/** Why not merged, as the Rust engine names it (`Refused::code`). */
export type Refused = "too_large" | "too_many_blocks" | "too_many_edits" | "not_text" | "line_ends" | "frontmatter" | "same_key" | "unsplit" | "same_element" | "board";

/** Whether a file merges by block, and as what. */
export function mergesByBlock(path: string): Kind | null {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  if (name.length > 3 && name.endsWith(".md")) return "note";
  if (name.length > 5 && name.endsWith(".base")) return "base";
  if (name.length > 7 && name.endsWith(".canvas")) return "board";
  return null;
}

class Refusal extends Error {
  constructor(readonly why: Refused) {
    super(why);
  }
}

// ---- The splitter -----------------------------------------------------------

export function lines(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      out.push(text.slice(start, i + 1));
      start = i + 1;
    }
  }
  if (start < text.length) out.push(text.slice(start));
  return out;
}

function content(line: string): string {
  let c = line.endsWith("\n") ? line.slice(0, -1) : line;
  if (c.endsWith("\r")) c = c.slice(0, -1);
  return c;
}

const blank = (line: string): boolean => /^[ \t]*$/.test(content(line));
const allBlank = (unit: string): boolean => lines(unit).every(blank);

function indented(line: string): string | null {
  const c = content(line);
  let n = 0;
  while (c[n] === " ") n++;
  return n <= 3 ? c.slice(n) : null;
}

function fenceOpen(line: string): [string, number] | null {
  const rest = indented(line);
  if (rest === null) return null;
  const ch = rest[0];
  if (ch !== "`" && ch !== "~") return null;
  let n = 0;
  while (rest[n] === ch) n++;
  return n >= 3 ? [ch, n] : null;
}

function fenceCloses(line: string, [ch, len]: [string, number]): boolean {
  const rest = indented(line);
  if (rest === null) return false;
  let n = 0;
  while (rest[n] === ch) n++;
  return n >= len && /^[ \t]*$/.test(rest.slice(n));
}

function pairOpen(line: string): [string, boolean] | null {
  const c = content(line).replace(/^[ \t]*/, "");
  for (const marker of ["$$", "%%"]) if (c.startsWith(marker)) return [marker, c.slice(2).includes(marker)];
  return null;
}

function heading(line: string): boolean {
  const rest = indented(line);
  if (rest === null) return false;
  let n = 0;
  while (rest[n] === "#") n++;
  return n >= 1 && n <= 6 && (n === rest.length || rest[n] === " " || rest[n] === "\t");
}

function listItem(line: string): boolean {
  const rest = content(line).replace(/^[ \t]*/, "");
  let after: string;
  if (rest[0] === "-" || rest[0] === "*" || rest[0] === "+") after = rest.slice(1);
  else {
    let n = 0;
    while (n < rest.length && (rest[n] ?? "") >= "0" && (rest[n] ?? "") <= "9") n++;
    if (n === 0 || n > 9 || (rest[n] !== "." && rest[n] !== ")")) return false;
    after = rest.slice(n + 1);
  }
  return after.length === 0 || after[0] === " " || after[0] === "\t";
}

const startsBlock = (line: string): boolean => heading(line) || listItem(line) || fenceOpen(line) !== null || pairOpen(line) !== null;
const delimiter = (line: string): boolean => content(line) === "---";

/** A version cut into merge blocks (the engine's `split`). */
export function split(text: string): { front: boolean; blocks: string[] } {
  const ls = lines(text);
  const n = ls.length;
  const at = (k: number): string => ls[k] ?? "";
  const cuts = [0];
  let i = 0;
  let front = false;
  if (n > 0 && delimiter(at(0))) {
    for (let j = 1; j < n; j++)
      if (delimiter(at(j))) {
        front = true;
        i = j + 1;
        cuts.push(i);
        break;
      }
  }
  while (i < n) {
    const line = at(i);
    let j = i + 1;
    const fence = fenceOpen(line);
    const pair = pairOpen(line);
    if (blank(line)) {
      while (j < n && blank(at(j))) j++;
    } else if (fence) {
      while (j < n && !fenceCloses(at(j), fence)) j++;
      j = Math.min(j + 1, n);
    } else if (pair) {
      if (!pair[1]) {
        while (j < n && !content(at(j)).includes(pair[0])) j++;
        j = Math.min(j + 1, n);
      }
    } else if (!heading(line)) {
      while (j < n && !blank(at(j)) && !startsBlock(at(j))) j++;
    }
    i = j;
    cuts.push(i);
  }
  const blocks: string[] = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const b = ls.slice(cuts[k], cuts[k + 1]).join("");
    if (b.length > 0) blocks.push(b);
  }
  return { front, blocks };
}

// ---- The diff ---------------------------------------------------------------

/** Matched pairs of a diff of `a` and `b`, or null past `MAX_EDITS` (the
 *  engine's `matches`: the middle-snake bisection, step for step). */
export function matches(a: number[], b: number[]): [number, number][] | null {
  const out: [number, number][] = [];
  return diff(a, 0, b, 0, out) ? out : null;
}

function diff(a: number[], ao: number, b: number[], bo: number, out: [number, number][]): boolean {
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  for (let k = 0; k < p; k++) out.push([ao + k, bo + k]);
  a = a.slice(p);
  b = b.slice(p);
  let s = 0;
  while (s < a.length && s < b.length && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  a = a.slice(0, a.length - s);
  b = b.slice(0, b.length - s);
  ao += p;
  bo += p;
  if (a.length > 0 && b.length > 0) {
    const cut = bisect(a, b);
    if (cut === undefined) return false;
    if (cut !== null) {
      const [x, y] = cut;
      if (!diff(a.slice(0, x), ao, b.slice(0, y), bo, out)) return false;
      if (!diff(a.slice(x), ao + x, b.slice(y), bo + y, out)) return false;
    }
  }
  for (let k = 0; k < s; k++) out.push([ao + a.length + k, bo + b.length + k]);
  return true;
}

/** Where the middle snake ends: null when nothing is shared, undefined
 *  past the bound. */
function bisect(a: number[], b: number[]): [number, number] | null | undefined {
  const n = a.length;
  const m = b.length;
  const maxD = Math.floor((n + m + 1) / 2);
  const offset = maxD;
  const length = 2 * maxD + 2;
  const v1 = new Array<number>(length).fill(-1);
  const v2 = new Array<number>(length).fill(-1);
  v1[offset + 1] = 0;
  v2[offset + 1] = 0;
  const delta = n - m;
  const front = delta % 2 !== 0;
  let k1start = 0;
  let k1end = 0;
  let k2start = 0;
  let k2end = 0;
  const limit = Math.floor(MAX_EDITS / 2) + 1;
  const at = (v: number[], i: number): number => (v[i] ?? -1);
  for (let d = 0; d < maxD; d++) {
    if (d > limit) return undefined;
    for (let k1 = -d + k1start; k1 <= d - k1end; k1 += 2) {
      const k1o = offset + k1;
      let x1 = k1 === -d || (k1 !== d && at(v1, k1o - 1) < at(v1, k1o + 1)) ? at(v1, k1o + 1) : at(v1, k1o - 1) + 1;
      let y1 = x1 - k1;
      while (x1 < n && y1 < m && a[x1] === b[y1]) {
        x1++;
        y1++;
      }
      v1[k1o] = x1;
      if (x1 > n) k1end += 2;
      else if (y1 > m) k1start += 2;
      else if (front) {
        const x2 = at(v2, offset + delta - k1);
        if (x2 !== -1 && x1 >= n - x2) return [x1, y1];
      }
    }
    for (let k2 = -d + k2start; k2 <= d - k2end; k2 += 2) {
      const k2o = offset + k2;
      let x2 = k2 === -d || (k2 !== d && at(v2, k2o - 1) < at(v2, k2o + 1)) ? at(v2, k2o + 1) : at(v2, k2o - 1) + 1;
      let y2 = x2 - k2;
      while (x2 < n && y2 < m && a[n - x2 - 1] === b[m - y2 - 1]) {
        x2++;
        y2++;
      }
      v2[k2o] = x2;
      if (x2 > n) k2end += 2;
      else if (y2 > m) k2start += 2;
      else if (!front) {
        const k1o = offset + delta - k2;
        const x1 = at(v1, k1o);
        if (x1 !== -1) {
          const y1 = offset + x1 - k1o;
          if (x1 >= n - x2) return [x1, y1];
        }
      }
    }
  }
  return null;
}

// ---- The three-way rule -----------------------------------------------------

type Hunk = { b0: number; b1: number; s0: number; s1: number; there: boolean };

function hunks(pairs: [number, number][], nb: number, ns: number, there: boolean): Hunk[] {
  const out: Hunk[] = [];
  let pb = 0;
  let ps = 0;
  for (const [i, j] of [...pairs, [nb, ns] as [number, number]]) {
    if (i > pb || j > ps) out.push({ b0: pb, b1: i, s0: ps, s1: j, there });
    pb = i + 1;
    ps = j + 1;
  }
  return out;
}

type Piece = { t: "take"; units: string[]; origin: Origin | null } | { t: "conflict"; there: string[]; here: string[] };
type Counts = { here: number; there: number; conflicts: number };

function counted(units: string[], base: string[]): number {
  let n = units.filter((u) => !allBlank(u)).length;
  if (n === 0) n = base.filter((u) => !allBlank(u)).length;
  return Math.max(n, 1);
}

const sameUnits = (a: string[], b: string[]): boolean => a.length === b.length && a.every((u, i) => u === b[i]);

export function mergeUnits(base: string[], here: string[], there: string[]): { pieces: Piece[]; counts: Counts } {
  const ids = new Map<string, number>();
  const id = (u: string): number => {
    let v = ids.get(u);
    if (v === undefined) {
      v = ids.size;
      ids.set(u, v);
    }
    return v;
  };
  const bi = base.map(id);
  const hi = here.map(id);
  const ti = there.map(id);
  const mh = matches(bi, hi);
  const mt = matches(bi, ti);
  if (mh === null || mt === null) throw new Refusal("too_many_edits");
  const all = [...hunks(mt, base.length, there.length, true), ...hunks(mh, base.length, here.length, false)];
  all.sort((x, y) => x.b0 - y.b0 || x.b1 - y.b1 || Number(!x.there) - Number(!y.there));
  const clusters: { c0: number; c1: number; members: Hunk[] }[] = [];
  for (const h of all) {
    const last = clusters[clusters.length - 1];
    let joins = false;
    if (last) {
      if (last.c0 === last.c1) joins = h.b0 === h.b1 && h.b0 === last.c0;
      else if (h.b0 === h.b1) joins = last.c0 < h.b0 && h.b0 < last.c1;
      else joins = h.b0 < last.c1;
    }
    if (last && joins) {
      last.c1 = Math.max(last.c1, h.b1);
      last.members.push(h);
    } else clusters.push({ c0: h.b0, c1: h.b1, members: [h] });
  }
  const units = (h: Hunk): string[] => (h.there ? there : here).slice(h.s0, h.s1);
  const version = (members: Hunk[], ofThere: boolean, a: number, b: number): string[] => {
    const out: string[] = [];
    let pos = a;
    for (const h of members.filter((m) => m.there === ofThere)) {
      out.push(...base.slice(pos, h.b0), ...units(h));
      pos = h.b1;
    }
    out.push(...base.slice(pos, b));
    return out;
  };
  const pieces: Piece[] = [];
  const counts: Counts = { here: 0, there: 0, conflicts: 0 };
  let pos = 0;
  for (const { c0, c1, members } of clusters) {
    if (c0 > pos) pieces.push({ t: "take", units: base.slice(pos, c0), origin: null });
    pos = Math.max(pos, c1);
    if (members.every((h) => h.there === members[0]?.there)) {
      for (const h of members) {
        const u = units(h);
        const n = counted(u, base.slice(h.b0, h.b1));
        if (h.there) counts.there += n;
        else counts.here += n;
        pieces.push({ t: "take", units: u, origin: h.there ? "there" : "here" });
      }
      continue;
    }
    const t = version(members, true, c0, c1);
    const h = version(members, false, c0, c1);
    if (sameUnits(t, h)) pieces.push({ t: "take", units: t, origin: "both" });
    else if (c0 === c1) {
      counts.there += counted(t, []);
      counts.here += counted(h, []);
      pieces.push({ t: "take", units: t, origin: "there" }, { t: "take", units: h, origin: "here" });
    } else {
      counts.conflicts++;
      pieces.push({ t: "conflict", there: t, here: h });
    }
  }
  if (pos < base.length) pieces.push({ t: "take", units: base.slice(pos), origin: null });
  return { pieces, counts };
}

// ---- The result -------------------------------------------------------------

function lineEnd(text: string): string | null {
  const lf = (text.match(/\n/g) ?? []).length;
  const crlf = (text.match(/\r\n/g) ?? []).length;
  if (lf === 0) return null;
  if (crlf === 0) return "\n";
  if (lf === crlf) return "\r\n";
  throw new Refusal("line_ends");
}

function oneLineEnd(versions: string[]): string {
  let found: string | null = null;
  for (const v of versions) {
    const e = lineEnd(v);
    if (e !== null) {
      if (found !== null && found !== e) throw new Refusal("line_ends");
      found = e;
    }
  }
  return found ?? "\n";
}

class Out {
  chunks: string[] = [];
  marks: [number, Origin | null][] = [];
  apart = false;
  constructor(readonly eol: string) {}

  endsLine(): boolean {
    const last = this.chunks[this.chunks.length - 1];
    return last === undefined || last.endsWith("\n");
  }

  push(chunk: string, origin: Origin | null): void {
    if (chunk.length === 0) return;
    const wasApart = this.apart;
    this.apart = false;
    if (wasApart && !allBlank(chunk)) {
      this.chunks.push(this.eol);
      this.marks.push([this.chunks.length - 1, null]);
    }
    if (!this.endsLine()) this.chunks[this.chunks.length - 1] += this.eol;
    this.chunks.push(chunk);
    this.marks.push([this.chunks.length - 1, origin]);
  }

  blankLine(): void {
    const last = this.chunks[this.chunks.length - 1];
    const ls = last === undefined ? [] : lines(last);
    const lastBlank = ls.length === 0 || blank(ls[ls.length - 1] ?? "");
    if (!lastBlank) this.push(this.eol, null);
  }

  callout(text: string): void {
    this.blankLine();
    this.push(text, "conflict");
    this.apart = true;
  }

  text(): string {
    return this.chunks.join("");
  }

  finish(counts: Counts): Merged {
    const enc = new TextEncoder();
    const sizes = this.chunks.map((c) => enc.encode(c).length);
    const starts: number[] = [];
    let at = 0;
    for (const n of sizes) {
      starts.push(at);
      at += n;
    }
    const marks: Mark[] = [];
    for (const [i, origin] of this.marks) {
      if (origin === null) continue;
      const start = starts[i] ?? 0;
      const end = start + (sizes[i] ?? 0);
      const last = marks[marks.length - 1];
      if (last && last.end === start && last.origin === origin) last.end = end;
      else marks.push({ start, end, origin });
    }
    return { bytes: enc.encode(this.text()), ...counts, marks };
  }
}

function quoted(text: string, deleted: string, eol: string): string {
  const ls = lines(text);
  while (ls.length > 0 && blank(ls[ls.length - 1] ?? "")) ls.pop();
  if (ls.length === 0) return `> *${deleted}*${eol}`;
  return ls.map((l) => (content(l) === "" ? ">" : `> ${content(l)}`) + eol).join("");
}

function callout(there: string, here: string, labels: Labels, kept: boolean, eol: string): string {
  const one = (s: string): string => s.replace(/[\r\n]/g, " ");
  const l = { title: one(labels.title), there: one(labels.there), here: one(labels.here), deleted: one(labels.deleted), kept: one(labels.kept) };
  return (
    `> [!conflict] ${l.title}${eol}` +
    (kept ? `> **${l.there}** ${l.kept}${eol}` : `> **${l.there}**${eol}`) +
    `>${eol}` +
    quoted(there, l.deleted, eol) +
    `>${eol}> **${l.here}**${eol}>${eol}` +
    quoted(here, l.deleted, eol)
  );
}

const solid = (text: string): string[] => split(text).blocks.filter((b) => !allBlank(b));

// ---- Keys (the engine's keys.rs) ----------------------------------------------

/** How many keys a YAML text holds when it is one mapping (none for an
 *  empty one), or null (verso-dialect's `mapping_len`). */
export function mappingLen(text: string): number | null {
  const doc = parseDocument(text);
  if (doc.errors.length > 0) return null;
  const c = doc.contents;
  if (c === null || (isScalar(c) && c.value === null)) return 0;
  return isMap(c) ? c.items.length : null;
}

export function keyUnits(yaml: string): string[] | null {
  const ls = lines(yaml);
  const keyLine = (l: string): boolean => !blank(l) && !/^[ \t\-#]/.test(content(l));
  const comment = (l: string): boolean => content(l).startsWith("#");
  const starts: number[] = [];
  const names: string[] = [];
  let floor = 0;
  for (let k = 0; k < ls.length; k++) {
    const line = ls[k] ?? "";
    const c = content(line);
    if (c.startsWith("---") || c.startsWith("...")) return null;
    if (!keyLine(line)) continue;
    const colon = c.indexOf(":");
    if (colon < 0) return null;
    const name = c.slice(0, colon).trim();
    if (names.includes(name)) return null;
    names.push(name);
    let s = k;
    while (s > floor && comment(ls[s - 1] ?? "")) s--;
    starts.push(s);
    floor = k + 1;
  }
  if (mappingLen(yaml) !== names.length) return null;
  const cuts = [0, ...starts.filter((s) => s > 0), ls.length];
  const out: string[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const u = ls.slice(cuts[i], cuts[i + 1]).join("");
    if (u.length > 0) out.push(u);
  }
  return out;
}

function inner(front: string): [string, string, string] | null {
  const ls = lines(front);
  if (ls.length < 2) return null;
  const open = ls[0] ?? "";
  const close = ls[ls.length - 1] ?? "";
  return [open, front.slice(open.length, front.length - close.length), close];
}

function fenced(units: string[], eol: string): string {
  const body = units.join("");
  if (/^\s*$/.test(body)) return "";
  return "```yaml" + eol + body + (body.endsWith("\n") ? "" : eol) + "```" + eol;
}

type Keyed = { front: string; origin: Origin | null; counts: Counts; callouts: string[] };

function mergeFront(base: string, here: string, there: string, eol: string, labels: Labels): Keyed | null {
  const b = inner(base);
  const h = inner(here);
  const t = inner(there);
  if (!b || !h || !t) return null;
  const ub = keyUnits(b[1]);
  const uh = keyUnits(h[1]);
  const ut = keyUnits(t[1]);
  if (!ub || !uh || !ut) return null;
  const { pieces, counts } = mergeUnits(ub, uh, ut);
  let front = b[0];
  const callouts: string[] = [];
  const origins: (Origin | null)[] = [];
  for (const p of pieces) {
    if (p.t === "take") {
      origins.push(p.origin);
      front += p.units.join("");
    } else {
      origins.push("conflict");
      front += p.there.join("");
      callouts.push(callout(fenced(p.there, eol), fenced(p.here, eol), labels, true, eol));
    }
  }
  const close = h[2] === b[2] ? t[2] : h[2];
  if (keyUnits(front.slice(b[0].length)) === null) throw new Refusal("frontmatter");
  front += close;
  const changed = origins.filter((o): o is Origin => o !== null);
  const first = changed[0];
  const origin = first === undefined ? null : changed.every((o) => o === first) ? first : "both";
  return { front, origin, counts, callouts };
}

function mergeBase(base: string, here: string, there: string, eol: string): Merged {
  const ub = keyUnits(base);
  const uh = keyUnits(here);
  const ut = keyUnits(there);
  if (!ub || !uh || !ut) throw new Refusal("same_key");
  const { pieces, counts } = mergeUnits(ub, uh, ut);
  const out = new Out(eol);
  for (const p of pieces) {
    if (p.t === "conflict") throw new Refusal("same_key");
    for (const u of p.units) out.push(u, p.origin);
  }
  if (keyUnits(out.text()) === null) throw new Refusal("same_key");
  return out.finish(counts);
}

// ---- The merge --------------------------------------------------------------

/** `base`, this device's version and the server's merged (the engine's
 *  `merge`), or why not — then the conflict's copy, as before. */
export function merge(kind: Kind, base: Uint8Array, here: Uint8Array, there: Uint8Array, labels: Labels): Merged | { refused: Refused } {
  try {
    if ([base, here, there].some((v) => v.length > MAX_BYTES)) throw new Refusal("too_large");
    const dec = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    let texts: string[];
    try {
      texts = [base, here, there].map((v) => dec.decode(v));
    } catch {
      throw new Refusal("not_text");
    }
    const [b = "", h = "", t = ""] = texts;
    const eol = oneLineEnd(texts);
    if (kind === "base") return mergeBase(b, h, t, eol);
    // A board by element (B7, boards.ts).
    if (kind === "board") return mergeBoardOr(b, h, t);
    const sb = split(b);
    const sh = split(h);
    const st = split(t);
    if ([sb, sh, st].some((s) => s.blocks.length > MAX_BLOCKS)) throw new Refusal("too_many_blocks");
    const out = new Out(eol);
    const counts: Counts = { here: 0, there: 0, conflicts: 0 };
    const keyed = sb.front && sh.front && st.front ? mergeFront(sb.blocks[0] ?? "", sh.blocks[0] ?? "", st.blocks[0] ?? "", eol, labels) : null;
    const skip = keyed ? 1 : 0;
    if (keyed) {
      out.push(keyed.front, keyed.origin);
      counts.here += keyed.counts.here;
      counts.there += keyed.counts.there;
      counts.conflicts += keyed.counts.conflicts;
      for (const c of keyed.callouts) out.callout(c);
    }
    const { pieces, counts: c } = mergeUnits(sb.blocks.slice(skip), sh.blocks.slice(skip), st.blocks.slice(skip));
    counts.here += c.here;
    counts.there += c.there;
    counts.conflicts += c.conflicts;
    const fronts = (sb.front || sh.front || st.front) && skip === 0;
    for (const p of pieces) {
      if (p.t === "take") {
        if (fronts && out.chunks.length > 0 && p.units.length > 0 && split(p.units[0] ?? "").front) throw new Refusal("frontmatter");
        for (const u of p.units) out.push(u, p.origin);
      } else {
        if (fronts && out.chunks.length === 0) throw new Refusal("frontmatter");
        out.callout(callout(p.there.join(""), p.here.join(""), labels, false, eol));
      }
    }
    const planned = out.chunks.flatMap(solid);
    const resplit = solid(out.text());
    if (!sameUnits(planned, resplit)) throw new Refusal("unsplit");
    return out.finish(counts);
  } catch (e) {
    if (e instanceof Refusal) return { refused: e.why };
    throw e;
  }
}
