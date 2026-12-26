// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Tokens on a board (ADR 0121 item 4, Q2 and Q12; step T4): the pure parts.
// A token is a note's file card marked `"verso": {"token": …}`: drawn
// round, its size in cells (¼, ½, 1 to 8; a token under one cell snaps to
// its cell's quarters or sixteenths, the decision of 2026-11-26), snapped
// to the scene's cells. Its public face
// (`name`, `image`), set by the game master, is all a player who does not
// see the note is served (`verso_core::canvas_token`): the server makes
// such a token a locked text card carrying the face, or leaves it out when
// it has none. The picture: the token's own, then the note's `token-image`
// property (for whoever sees the note), then the initials. Numbering
// (Goblin 1, 2, 3): the game master's is stored on the token
// (`verso.token.number`, decided 2026-12-06), written by his window with a
// write that touches it (`tokenNumbers.ts`), so his windows, a reload and
// the initiative list agree; a token with none keeps the number its window
// derives until then. Everyone at the table reads that number (decided
// 2026-12-06): a player is served it as the board says (BOARD_KEYS, the
// core's `token_number`: the one stored, or for a token with none the one
// his window derives over every token of its name, a hidden one too), so
// her "Goblin 3" is his and a hidden goblin leaves her a gap; a face that
// says another name than its hidden note is served none, and she numbers
// such faces herself over what she was served. The bar: the note's first tracker for whoever sees
// it; a coarse state of four steps for whoever does not, only while the
// game master switched it on (`bar`), written beside the face (`state`).
// The name is written inside the token only while the game master switched
// it on (`label`, the maintainer's decision of 2026-11-24): a token is pure
// at rest, its name, bars and buttons in its HUD when it is acted on.

import { type CanvasNode, type El, isSecret, nodeData } from "./model";
import { type Grid } from "./scene";
import { marksOf } from "./tokenState";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The coarse states of a bar, as a player who does not see the note is
 *  served them (the core's `canvas_token::STATES`). */
export const STATES = ["unhurt", "hurt", "badly", "down"] as const;
export type BarState = (typeof STATES)[number];

/** The keys of `verso.token` the board writes (each served by the core). */
export const TOKEN_KEYS = ["size", "name", "image", "bar", "state", "label", "marks"] as const;

/** The keys of `verso.token` the board writes that no one but the game
 *  master is served (the core's `canvas_token::HELD_TOKEN_KEYS`), kept in
 *  the token's `rest`: a further token's own hit points, its sight, the
 *  solo party mark, which trackers its bars show. */
export const HELD_KEYS = ["hp", "vision", "party", "tracker", "tracker2"] as const;

/** The keys of `verso.token` a player is served as the board says, never
 *  as written (the core's `canvas_token::BOARD_TOKEN_KEYS`), kept in the
 *  token's `rest`: its number among the tokens of its name (decided
 *  2026-12-06: one number for everyone at the table). */
export const BOARD_KEYS = ["number"] as const;

/** The most a token's stored number reads. */
export const NUMBER_MOST = 9999;

/** The note's property that names its token's picture (ADR 0121 item 4,
 *  N-M3: a name less likely to be taken than `token:`). */
export const TOKEN_PROPERTY = "token-image";

/** The sizes a token takes, in cells (the maintainer's decision of
 *  2026-11-26): a quarter and a half of a cell, then 1 to 8. The number is
 *  what is written (`0.5`, `0.25`): an older reader rounds it to 1. */
export const SIZES: readonly number[] = [0.25, 0.5, 1, 2, 3, 4, 5, 6, 7, 8];
export const MIN_SIZE = 0.25;
export const MAX_SIZE = 8;

/** A token's size in cells as a number reads (the core's
 *  `board_teleport::cells_of`): one of `SIZES`. Under one cell the nearest
 *  of ¼, ½ and 1, halfway going up (under ⅜ a quarter, under ¾ a half);
 *  from one cell rounded and held to 8; nothing, zero or below, 1. */
export function sizeOf(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return 1;
  if (v < 0.375) return 0.25;
  if (v < 0.75) return 0.5;
  return Math.min(MAX_SIZE, Math.round(v));
}

/** The size the panel's − (`-1`) or + (`1`) gives: the next of `SIZES`
 *  (the − from 1 goes to ½, then ¼), held at its ends. */
export function sizeStep(size: number, by: -1 | 1): number {
  const i = SIZES.indexOf(sizeOf(size));
  return SIZES[Math.max(0, Math.min(SIZES.length - 1, i + by))]!;
}

/** A size as text shows it: ¼ and ½ as such, a whole number as itself. */
export function sizeText(size: number): string {
  if (size === 0.25) return "¼";
  if (size === 0.5) return "½";
  return String(size);
}

export type Token = {
  size: number;
  name?: string;
  image?: string;
  bar?: boolean;
  state?: BarState;
  /** The name written inside the token, on a strip at its foot (tokenName.ts). */
  label?: boolean;
  /** The states the game master marked on it (tokenState.ts). */
  marks?: string[];
  /** Keys of a later step, kept as read. */
  rest: Record<string, unknown>;
};

/** The token a node is, or null. */
export function tokenOf(node: CanvasNode | null | undefined): Token | null {
  const v = node && isRecord(node["verso"]) ? node["verso"]["token"] : undefined;
  if (!isRecord(v)) return null;
  const rest: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) if (!(TOKEN_KEYS as readonly string[]).includes(k)) rest[k] = x;
  const size = sizeOf(v["size"]);
  const t: Token = { size, rest };
  if (typeof v["name"] === "string" && v["name"].trim() !== "") t.name = v["name"];
  if (typeof v["image"] === "string" && v["image"].trim() !== "") t.image = v["image"];
  if (v["bar"] === true) t.bar = true;
  if (typeof v["state"] === "string" && (STATES as readonly string[]).includes(v["state"])) t.state = v["state"] as BarState;
  if (v["label"] === true) t.label = true;
  const marks = marksOf(v["marks"]);
  if (marks.length > 0) t.marks = marks;
  return t;
}

export const isToken = (node: CanvasNode | null | undefined): boolean => tokenOf(node) !== null;

/** Whether a note's file card may be made a token (a note, not a picture). */
export function canBeToken(node: CanvasNode | null | undefined): boolean {
  return !!node && node.type === "file" && typeof node.file === "string" && /\.md$/i.test(node.file) && !isToken(node);
}

/** Whether a token has no public face: a player who does not see its note
 *  is served nothing of it (the core's `face_value`). */
export const noFace = (t: Token): boolean => !t.name?.trim() && !t.image?.trim();

/** The token's data as written: empty fields left out. */
export function tokenData(t: Token): Record<string, unknown> {
  const out: Record<string, unknown> = { ...t.rest, size: t.size };
  if (t.name && t.name.trim() !== "") out["name"] = t.name.trim();
  if (t.image && t.image.trim() !== "") out["image"] = t.image.trim();
  if (t.bar) {
    out["bar"] = true;
    if (t.state) out["state"] = t.state;
  }
  if (t.label) out["label"] = true;
  if (t.marks && t.marks.length > 0) out["marks"] = marksOf(t.marks);
  return out;
}

/** The node with the token set (null: made a plain card again); `verso`'s
 *  other keys kept, and `verso` gone when it is left empty. */
export function withToken(node: CanvasNode, t: Token | null): CanvasNode {
  const verso = isRecord(node["verso"]) ? { ...node["verso"] } : {};
  if (t) verso["token"] = tokenData(t);
  else delete verso["token"];
  const out: CanvasNode = { ...node };
  if (Object.keys(verso).length > 0) out["verso"] = verso;
  else delete out["verso"];
  return out;
}

/** A token's box, in board units: `size` cells of the grid across (on a
 *  hex grid, its width across the flats) and `size` of its cells down (a
 *  stretched grid's `sizeY`), or 70 per cell with none — ½ and ¼ of a cell
 *  too (`sizeOf`). On a turned grid the box stays upright, centred on its
 *  cell (`snapBox`). */
export function tokenDims(size: number, grid: Grid | null): { width: number; height: number } {
  const n = sizeOf(size);
  if (!grid) return { width: n * 70, height: n * 70 };
  const sy = Number.isFinite(grid.sizeY) && grid.sizeY > 0 ? grid.sizeY : grid.size;
  return { width: n * grid.size, height: n * sy };
}

/** The width of a token's box, in board units (`tokenDims`): its side on
 *  a grid that is not stretched. */
export function tokenSide(size: number, grid: Grid | null): number {
  return tokenDims(size, grid).width;
}

/** Whether the token is served as its public face only: the server made it
 *  a text card (the viewer does not see its note). */
export const isFaceOnly = (node: CanvasNode): boolean => node.type !== "file";

/** The note a token names, for whoever sees it. */
export function tokenNote(node: CanvasNode): string | null {
  return node.type === "file" && typeof node.file === "string" ? node.file : null;
}

/** A note's own name, from its path. */
export const noteName = (path: string): string => (path.split("/").pop() ?? path).replace(/\.md$/i, "");

/** Whether a player of the table EDITS the note, by what the server told
 *  the game master of it (`CampaignNote.edits`): the only answer that fills
 *  a new token's public name. A grant read alone (an older server's, or a
 *  stale one) says nothing: a note the table merely reads must not have
 *  its file name made public by accident (the gate of 2026-11-18). */
export function playerEditsNote(state: { edits?: readonly string[] | undefined } | undefined): boolean {
  return (state?.edits?.length ?? 0) > 0;
}

/** The token a note's card is made, by a drop, ＋ Token or Tornar token:
 *  one cell, and for a note a player of the table edits (a player
 *  character's sheet) the public face's name filled with the note's name
 *  (ADR 0121 Q12, decided by the maintainer 2026-11-18). A note no player
 *  edits gets none (a monster stays hidden as before). Only when it is
 *  made: a name the game master clears stays clear. Without
 *  `playerEdits` (no table, or a window that cannot tell), none. */
export function newToken(note: string, playerEdits?: (note: string) => boolean): Token {
  return playerEdits?.(note) === true ? { size: 1, name: noteName(note), rest: {} } : { size: 1, rest: {} };
}

/** What a viewer reads as the token's name: the note's, for whoever sees
 *  it; the face's otherwise; empty when there is none. */
export function shownName(node: CanvasNode): string {
  const note = tokenNote(node);
  if (note) return noteName(note);
  return tokenOf(node)?.name ?? "";
}

/** One or two letters for a name ("Goblin chefe": "GC"). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = (w: string): string => Array.from(w)[0]?.toLocaleUpperCase() ?? "";
  return words.length === 1 ? first(words[0]!) : first(words[0]!) + first(words[words.length - 1]!);
}

/** The picture a note's text names for its token: its `token-image`
 *  property, a link (`[[Goblin.webp]]`, `![[a.png|alias]]`) or a path. */
export function notePicture(text: string): string | null {
  const t = text.replace(/^﻿/, "");
  if (!t.startsWith("---")) return null;
  const end = t.indexOf("\n---", 3);
  if (end < 0) return null;
  for (const line of t.slice(3, end).split("\n")) {
    const m = /^token-image\s*:\s*(.*)$/.exec(line.replace(/\r$/, ""));
    if (!m) continue;
    let v = m[1]!.trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1).trim();
    const link = /^!?\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]$/.exec(v);
    if (link) return link[1]!.trim() || null;
    return v !== "" ? v : null;
  }
  return null;
}

/** Which picture a token is drawn with, in the decided order: the token's
 *  own, then its note's property (only for whoever sees the note), then
 *  none (the initials). */
export function pictureOf(t: Token, notePictureOrNull: string | null): string | null {
  return t.image ?? notePictureOrNull ?? null;
}

/** The coarse state of a tracker's value (ADR 0121 Q12): unhurt at its
 *  maximum, hurt above half, badly at half or below, down at nothing. */
export function coarseState(current: number, max: number): BarState {
  if (!(max > 0) || current <= 0) return "down";
  if (current >= max) return "unhurt";
  return current > max / 2 ? "hurt" : "badly";
}

/** The share of a coarse state drawn as the bar's fill. */
export const STATE_FILL: Record<BarState, number> = { unhurt: 1, hurt: 0.7, badly: 0.35, down: 0 };

/** A token's number among those that share its name: `n`, the one stored
 *  on it (none for a token of an older board, or served to a player). */
export type Counted = { id: string; name: string; n?: number | null };

/** The key tokens are numbered by: the name, case aside. */
export const nameKey = (name: string): string => name.trim().toLocaleLowerCase();

/** The token's number as stored (`verso.token.number`): a whole number
 *  from 1 to `NUMBER_MOST`, else none. */
export function storedNumber(t: Token): number | null {
  const v = t.rest["number"];
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= NUMBER_MOST ? v : null;
}

/** The token with its number stored. */
export function withNumber(t: Token, n: number): Token {
  return { ...t, rest: { ...t.rest, number: n } };
}

/** The numbers one window has shown on one board, per name: a number
 *  stored on a token is its own; a token with none keeps the number it was
 *  first given here — at the first count of a name, the numbers no token
 *  holds, in the board's order; after it, a newcomer takes the next after
 *  the highest given or held, and a number given is never given again (a
 *  goblin taken off the board leaves its number behind). */
export class Numbering {
  private readonly by = new Map<string, { ids: Map<string, number>; top: number }>();
  private group(key: string): { ids: Map<string, number>; top: number } {
    let g = this.by.get(key);
    if (!g) {
      g = { ids: new Map(), top: 0 };
      this.by.set(key, g);
    }
    return g;
  }
  /** Whether the tokens named `key` were counted here before. */
  begun(key: string): boolean {
    return this.by.has(key);
  }
  /** What `id` was given here, if anything. */
  had(key: string, id: string): number | undefined {
    return this.by.get(key)?.ids.get(id);
  }
  /** The number stored on `id`: its own from now on. */
  hold(key: string, id: string, n: number): void {
    const g = this.group(key);
    g.ids.set(id, n);
    g.top = Math.max(g.top, n);
  }
  /** The number of `id` among the tokens named `key`, none of `taken`
   *  (stored on others): kept, or given now — with `fill`, the lowest no
   *  token holds; otherwise the next after the highest. */
  of(key: string, id: string, taken: ReadonlySet<number> = new Set(), fill = false): number {
    const g = this.group(key);
    const had = g.ids.get(id);
    if (had !== undefined && !taken.has(had)) return had;
    let n: number;
    if (fill) {
      const used = new Set([...taken, ...g.ids.values()]);
      n = 1;
      while (used.has(n)) n += 1;
    } else n = Math.max(g.top, ...taken) + 1;
    g.ids.set(id, n);
    g.top = Math.max(g.top, n);
    return n;
  }
  /** A number never given here nor held by `taken`, for a token just put
   *  on the board (a copy's own, never its source's). */
  fresh(key: string, id: string, taken: ReadonlySet<number>): number {
    const g = this.group(key);
    const n = Math.max(g.top, ...taken) + 1;
    g.ids.set(id, n);
    g.top = n;
    return n;
  }
}

/** The number of each item among those that share its name (`nameKey`):
 *  the one stored on it — of two holding one number, the one this window
 *  gave it to, else the first in the board's order —, then for the others
 *  `memo`'s (`Numbering`). Without `memo`, counted afresh: the stored
 *  numbers, and the others in the board's order. */
export function numbersOf(items: readonly Counted[], memo: Numbering = new Numbering()): Map<string, number> {
  const by = new Map<string, Counted[]>();
  for (const i of items) {
    const key = nameKey(i.name);
    if (key === "") continue;
    const g = by.get(key);
    if (g) g.push(i);
    else by.set(key, [i]);
  }
  const out = new Map<string, number>();
  for (const [key, group] of by) {
    const fill = !memo.begun(key);
    const owner = new Map<number, Counted>();
    for (const i of group) {
      const n = i.n;
      if (typeof n !== "number" || !Number.isInteger(n) || n < 1) continue;
      const was = owner.get(n);
      if (!was || (memo.had(key, was.id) !== n && memo.had(key, i.id) === n)) owner.set(n, i);
    }
    const taken = new Set(owner.keys());
    for (const [n, i] of owner) {
      memo.hold(key, i.id, n);
      out.set(i.id, n);
    }
    for (const i of group) if (!out.has(i.id)) out.set(i.id, memo.of(key, i.id, taken, fill));
  }
  return out;
}

/** The labels of tokens that share a name ("Goblin 1", "Goblin 2", by
 *  `numbersOf`); a name held once is left as it is. Counted over `items`
 *  alone: each viewer over what they were served. With `memo`, the
 *  numbers this window already showed stay put (a goblin taken off, one
 *  come into or out of sight, a hidden one shown: nobody else is
 *  renumbered). With `served` (a player's window), a number the board
 *  served on a token (`n`, the core's `token_number`: given only where two
 *  or more tokens share its name) is read even when she sees it alone. */
export function numbered(items: readonly Counted[], memo?: Numbering, served = false): Map<string, string> {
  return labelled(items, numbersOf(items, memo), served);
}

const isCount = (n: number | null | undefined): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1;

function labelled(items: readonly Counted[], nth: ReadonlyMap<string, number>, served = false): Map<string, string> {
  const count = new Map<string, number>();
  for (const i of items) {
    const key = nameKey(i.name);
    if (key !== "") count.set(key, (count.get(key) ?? 0) + 1);
  }
  const out = new Map<string, string>();
  for (const i of items) {
    const key = nameKey(i.name);
    const shown = (count.get(key) ?? 0) > 1 || (served && isCount(i.n));
    out.set(i.id, key === "" ? i.name : shown ? `${i.name.trim()} ${nth.get(i.id) ?? 1}` : i.name.trim());
  }
  return out;
}

/** What this window numbered on each board: its own labels and its guess
 *  at the players' (the game master's "players: Goblin 2"). */
export type BoardNumbering = { own: Numbering; players: Numbering };
const numberings = new Map<string, BoardNumbering>();

/** This window's numbers on the board at `path` (one for every part of
 *  the window that names tokens, so they all say the same). */
export function boardNumbering(path: string): BoardNumbering {
  let n = numberings.get(path);
  if (!n) {
    n = { own: new Numbering(), players: new Numbering() };
    numberings.set(path, n);
  }
  return n;
}

export type TokenLabels = {
  /** What this viewer reads: the name, numbered over what they were served. */
  own: Map<string, string>;
  /** The number behind each of `own` (a name held once too): what the game
   *  master's window stores on a token (`tokenNumbers.ts`). */
  numbers: Map<string, number>;
  /** What a player who does not see the notes reads (the game master's
   *  "players: Goblin 3"): a face that says its note's name, the number his
   *  window shows (the one she is served, the core's `token_number`); the
   *  other faces of the tokens not hidden numbered over themselves. */
  players: Map<string, string>;
  /** The further tokens of a note: every token of it that holds its own
   *  hit points (`verso.token.hp`, `ownHp`), and, while more than one holds
   *  none, all of them but the one of lowest number (`readerOf`; the game
   *  master's window gives them theirs with his first write that touches
   *  the note's tokens, `tokenNumbers.ts`, and at a change of hit points,
   *  `settle`). The one left reads the note's tracker, whatever the board's
   *  order does after. */
  shared: Set<string>;
};

/** Whether the token holds hit points of its own (`verso.token.hp`). */
export const holdsHp = (t: Token): boolean => isRecord(t.rest["hp"]);

/** Of a note's tokens holding no hit points of their own, the one that
 *  reads its tracker: the one of lowest number (`numberOf`: stored on it,
 *  else the one its window shows), never the first in the board's order,
 *  which bringing a token to the front changes; of those with none, the
 *  first in the board's order. */
export function readerOf<T>(bare: readonly T[], numberOf: (t: T) => number | null | undefined): T | undefined {
  let best: T | undefined;
  let low = Infinity;
  for (const t of bare) {
    const n = numberOf(t) ?? Infinity;
    if (best === undefined || n < low) {
      best = t;
      low = n;
    }
  }
  return best;
}

/** The tokens of the board, in its order (the elements' `index`, as Excalidraw keeps them). */
export function tokensOf(els: readonly El[]): { el: El; node: CanvasNode; token: Token }[] {
  const out: { el: El; node: CanvasNode; token: Token }[] = [];
  for (const el of els) {
    if (el.isDeleted || el.type !== "embeddable") continue;
    const node = nodeData(el);
    const token = tokenOf(node);
    if (node && token) out.push({ el, node, token });
  }
  return out;
}

/** The labels of every token, for this viewer and for the players; with
 *  `memo` (`boardNumbering`), numbered as this window numbered them before.
 *  `served`: a player's window, whose tokens carry the numbers the board
 *  serves her (`numbered`). */
export function labelsOf(els: readonly El[], memo?: BoardNumbering, served = false): TokenLabels {
  const all = tokensOf(els);
  const items = all.map((t) => ({ id: t.el.id, name: shownName(t.node), n: storedNumber(t.token) }));
  const numbers = numbersOf(items, memo?.own);
  const own = labelled(items, numbers, served);
  // The players' reading, as the core serves it: a face that says its
  // note's name carries the number shown here where two or more share it.
  const held = new Map<string, number>();
  for (const i of items) held.set(nameKey(i.name), (held.get(nameKey(i.name)) ?? 0) + 1);
  const faces = all.filter((t) => !isSecret(t.node) && t.token.name);
  const players = numbered(
    faces.map((t) => {
      const name = t.token.name ?? "";
      const key = nameKey(shownName(t.node));
      const n = key !== "" && nameKey(name) === key && (held.get(key) ?? 0) > 1 ? (numbers.get(t.el.id) ?? null) : null;
      return { id: t.el.id, name, n };
    }),
    memo?.players,
    true,
  );
  const bare = new Map<string, string[]>();
  const shared = new Set<string>();
  for (const t of all) {
    const note = tokenNote(t.node);
    if (note === null) continue;
    if (holdsHp(t.token)) shared.add(t.el.id);
    else bare.set(note, [...(bare.get(note) ?? []), t.el.id]);
  }
  for (const ids of bare.values()) {
    const reader = readerOf(ids, (id) => numbers.get(id));
    for (const id of ids) if (id !== reader) shared.add(id);
  }
  return { own, numbers, players, shared };
}

/** The tokens of `id`'s note that hit points about to change must give
 *  their own (`verso.token.hp: {}`, the tracker's maximum until written):
 *  every one holding none but the one that reads the note (`readerOf` by
 *  `numbers`, `labelsOf`'s). After it, one token alone reads the note, and
 *  neither taking a token off nor the board's order passes the note's
 *  value to another. */
export function settle(els: readonly El[], id: string, numbers?: ReadonlyMap<string, number>): string[] {
  const all = tokensOf(els);
  const note = all.find((t) => t.el.id === id);
  const path = note ? tokenNote(note.node) : null;
  if (path === null) return [];
  const bare = all.filter((t) => tokenNote(t.node) === path && !holdsHp(t.token)).map((t) => t.el.id);
  const reader = readerOf(bare, (b) => numbers?.get(b));
  return bare.filter((b) => b !== reader);
}

/** The token holding its own hit points, at the maximum until written. */
export function withHpHeld(t: Token): Token {
  return holdsHp(t) ? t : { ...t, rest: { ...t.rest, hp: {} } };
}

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A further token's own hit points (`verso.token.hp.current`, kept in
 *  `rest`), bounded by the note's tracker's maximum; the maximum while it
 *  has none of its own yet. Never served to a player (the core's allowlist
 *  of `canvas_token` leaves the key out). */
export function ownHp(t: Token, max: number): number {
  const hp = t.rest["hp"];
  const v = isRecord(hp) ? hp["current"] : undefined;
  const top = Math.max(0, Math.round(max));
  return isNumber(v) ? Math.max(0, Math.min(top, Math.round(v))) : top;
}

/** The token with its own hit points set (bounded by `max`). */
export function withOwnHp(t: Token, current: number, max: number): Token {
  const hp = isRecord(t.rest["hp"]) ? t.rest["hp"] : {};
  const value = Math.max(0, Math.min(Math.max(0, Math.round(max)), Math.round(current)));
  return { ...t, rest: { ...t.rest, hp: { ...hp, current: value } } };
}

/** The tokens of `before` (id to name) that `now` holds deleted: taken off
 *  the board since. One absent from `now` is not counted (the board's file
 *  read again, another board loaded). */
export function goneTokens(before: ReadonlyMap<string, string>, now: readonly El[]): { ids: string[]; names: string[] } {
  const ids: string[] = [];
  const names: string[] = [];
  for (const e of now) {
    if (!e.isDeleted || !before.has(e.id)) continue;
    ids.push(e.id);
    names.push(before.get(e.id) ?? "");
  }
  return { ids, names };
}

/** Which of the note's trackers a token's bars show (the maintainer's
 *  request of 2026-11-18), the game master's display setting, never served
 *  to anyone else (`HELD_KEYS`): `main` a tracker's key, `null` no bar,
 *  absent the note's first tracker; `second` a second, small bar's key. */
export type BarChoice = { main?: string | null; second?: string };

const MAX_KEY = 200;
const keyOf = (v: unknown): string | undefined => (typeof v === "string" && v.trim() !== "" && v.length <= MAX_KEY ? v : undefined);

/** The token's bars, as written (`tracker`: a key, or `false` for none;
 *  `tracker2`: a key). */
export function barChoice(t: Token): BarChoice {
  const out: BarChoice = {};
  const main = t.rest["tracker"];
  if (main === false) out.main = null;
  else if (keyOf(main)) out.main = keyOf(main)!;
  const second = keyOf(t.rest["tracker2"]);
  if (second && out.main !== null) out.second = second;
  return out;
}

/** The token with its bars set: `tracker` left out for the first tracker,
 *  `tracker2` left out for no second bar (or with no first bar). */
export function withBarChoice(t: Token, c: BarChoice): Token {
  const rest = { ...t.rest };
  delete rest["tracker"];
  delete rest["tracker2"];
  if (c.main === null) rest["tracker"] = false;
  else if (keyOf(c.main)) rest["tracker"] = c.main;
  if (c.main !== null && keyOf(c.second) && c.second !== c.main) rest["tracker2"] = c.second;
  return { ...t, rest };
}

/** A tracker found in a note: its numbers and the key a click writes
 *  (`noMax`: no maximum written, `max` then the tracker's ceiling). */
export type NoteBar = { current: number; max: number; label: string; key: string; bad: boolean; noMax?: boolean };

/** The coarse state a bar gives the players: none for a tracker with no
 *  maximum written (never one against its ceiling of 9999). */
export function barState(b: NoteBar | null | undefined): BarState | null {
  return b && !b.noMax ? coarseState(b.current, b.max) : null;
}

/** A bar's maximum as written beside its value: "—" when none is written,
 *  as the statblock's own tracker says it. */
export const barMax = (b: NoteBar): string => (b.noMax ? "—" : String(b.max));
