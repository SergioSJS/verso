// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's walls and doors (ADR 0121 item 7, step T8). They live under the
// scene group's `verso.scene.walls`, in the scene's own coordinates (relative
// to the group's corner, so moving the group moves them). The game master's
// alone: a player is never served the key (the core's allowlist,
// `verso_core::canvas_scene`), so neither a wall nor a secret door ever
// leaves the game master's window and the server. Pure: no DOM, no IO.
//
//   "walls": { "version": 1, "segments": [
//     { "id": "k3f9ax", "line": [x1, y1, x2, y2], "blocks": "sight",
//       "door": { "open": true, "locked": true, "secret": true } } ] }
//
// `blocks` (omitted for the usual `sight+light`) is `sight+light`, `sight`,
// `light` or `move`; a segment with a `door` is a door (a key is written
// only when true: `{}` is a shut door, nobody has locked, everyone knows).
// A segment this build cannot read is kept as read and written back.

import { type Grid, type Pt, cellAt, cornersOf, fromGridSpace, isPlain, toGridSpace } from "./scene";

export type Blocks = "sight+light" | "sight" | "light" | "move";
export const BLOCKS: readonly Blocks[] = ["sight+light", "sight", "light", "move"];
export type Door = { open: boolean; locked: boolean; secret: boolean };
export type Line = [number, number, number, number];
export type Wall = { id: string; line: Line; blocks: Blocks; door: Door | null };

/** From this many segments a scene is said to be heavy for a phone (ADR 0121
 *  Q19, decided 2026-11-20): a warning, never a limit. */
export const WALLS_WARN = 10000;

/** Whether going from `before` to `after` segments crosses the warning. */
export const crossesWarn = (before: number, after: number): boolean => before < WALLS_WARN && after >= WALLS_WARN;

/** The scene's walls as read: the ones this build understands, what it does
 *  not (kept), and the other keys of the `walls` object. */
export type Walls = { list: Wall[]; foreign: unknown[]; rest: Record<string, unknown> };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const r2 = (n: number): number => Math.round(n * 100) / 100;

/** Whether a scene's `walls` is a format this build may edit and write back:
 *  nothing there, or an object of version 1 (a later version, or anything
 *  else, is left exactly as it is: never edited, never overwritten). */
export const readable = (raw: unknown): boolean => raw === undefined || (isRecord(raw) && (raw["version"] === undefined || raw["version"] === 1));

export const noWalls = (): Walls => ({ list: [], foreign: [], rest: {} });

/** A short id not in `taken`. */
export function wallId(taken: ReadonlySet<string>, random: () => number = Math.random): string {
  for (;;) {
    const id = Math.floor(random() * 36 ** 6).toString(36).padStart(6, "0");
    if (!taken.has(id)) return id;
  }
}

function wallOf(v: unknown): Wall | null {
  if (!isRecord(v) || typeof v["id"] !== "string" || v["id"] === "") return null;
  const l = v["line"];
  if (!Array.isArray(l) || l.length !== 4 || !l.every(finite)) return null;
  const blocks = v["blocks"] === undefined ? "sight+light" : BLOCKS.includes(v["blocks"] as Blocks) ? (v["blocks"] as Blocks) : null;
  if (!blocks) return null;
  let door: Door | null = null;
  if (v["door"] !== undefined) {
    if (!isRecord(v["door"])) return null;
    door = { open: v["door"]["open"] === true, locked: v["door"]["locked"] === true, secret: v["door"]["secret"] === true };
  }
  return { id: v["id"], line: [l[0], l[1], l[2], l[3]] as Line, blocks, door };
}

/** The walls a scene's `rest.walls` holds (anything: a file may be
 *  anything). */
export function wallsOf(raw: unknown): Walls {
  if (!isRecord(raw)) return noWalls();
  const out = noWalls();
  const seen = new Set<string>();
  for (const [k, v] of Object.entries(raw)) if (k !== "version" && k !== "segments") out.rest[k] = v;
  const items = Array.isArray(raw["segments"]) ? raw["segments"] : [];
  for (const it of items) {
    const w = wallOf(it);
    if (w && !seen.has(w.id)) {
      seen.add(w.id);
      out.list.push(w);
    } else out.foreign.push(it);
  }
  return out;
}

/** What the file holds of one wall. */
export function wallData(w: Wall): Record<string, unknown> {
  const out: Record<string, unknown> = { id: w.id, line: w.line.map(r2) };
  if (w.blocks !== "sight+light") out["blocks"] = w.blocks;
  if (w.door) {
    const d: Record<string, true> = {};
    if (w.door.open) d["open"] = true;
    if (w.door.locked) d["locked"] = true;
    if (w.door.secret) d["secret"] = true;
    out["door"] = d;
  }
  return out;
}

/** What the file holds of the walls; null when there are none to hold. */
export function wallsData(ws: Walls): Record<string, unknown> | null {
  if (ws.list.length === 0 && ws.foreign.length === 0 && Object.keys(ws.rest).length === 0) return null;
  return { version: 1, ...ws.rest, segments: [...ws.list.map(wallData), ...ws.foreign] };
}

/** The scene's `rest` with its walls replaced by `ws` (a scene's other keys as they were). */
export function restWith(rest: Record<string, unknown>, ws: Walls): Record<string, unknown> {
  const out = { ...rest };
  const d = wallsData(ws);
  if (d) out["walls"] = d;
  else delete out["walls"];
  return out;
}

const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The point a wall's end snaps to, relative to the scene: on a square
 *  grid the nearest corner or edge middle (half a cell); on a hex grid the
 *  nearest corner or edge middle of the cell; with no grid, a whole unit. */
export function snapWall(g: Grid | null, p: Pt): Pt {
  if (!g) return [Math.round(p[0]), Math.round(p[1])];
  if (g.type === "square" && !g.angle) {
    const h = g.size / 2;
    const v = (g.sizeY || g.size) / 2;
    return [r2(g.origin[0] + Math.round((p[0] - g.origin[0]) / h) * h), r2(g.origin[1] + Math.round((p[1] - g.origin[1]) / v) * v)];
  }
  if (g.type === "square") {
    // Turned: the half-cell lattice in the grid's own space.
    const h = g.size / 2;
    const q = toGridSpace(g, p);
    const back = fromGridSpace(g, [Math.round(q[0] / h) * h, Math.round(q[1] / h) * h]);
    return [r2(back[0]), r2(back[1])];
  }
  const c = cornersOf(g, cellAt(g, p));
  const cand: Pt[] = [...c, ...c.map((q, i) => [(q[0] + c[(i + 1) % c.length]![0]) / 2, (q[1] + c[(i + 1) % c.length]![1]) / 2] as Pt)];
  let best = cand[0]!;
  for (const q of cand) if (dist(q, p) < dist(best, p)) best = q;
  return [r2(best[0]), r2(best[1])];
}

/** The step an arrow takes a wall's point, on the half-cell lattice (a
 *  whole cell with Shift); ten units without a grid. */
export function stepWall(g: Grid | null, key: string, shift: boolean, from: Pt): Pt | null {
  const dx = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
  const dy = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0;
  if (!dx && !dy) return null;
  const unit = g ? g.size / 2 : 10;
  const n = shift ? 2 : 1;
  if (g?.type === "square" && !isPlain(g)) {
    // A column or a row of the grid's own half cells (stretched, turned).
    const q = toGridSpace(g, from);
    return snapWall(g, fromGridSpace(g, [q[0] + dx * unit * n, q[1] + dy * unit * n]));
  }
  const to: Pt = [from[0] + dx * unit * n, from[1] + dy * unit * n];
  return g ? (g.type === "square" ? snapWall(g, to) : [r2(to[0]), r2(to[1])]) : [Math.round(to[0]), Math.round(to[1])];
}

/** A wall's length in cells of the grid, measured in the grid's own space
 *  (a stretched grid's cells are longer one way than the other). */
export function lineCells(g: Grid, l: Line): number {
  const a = toGridSpace(g, [l[0], l[1]]);
  const b = toGridSpace(g, [l[2], l[3]]);
  return Math.hypot(b[0] - a[0], b[1] - a[1]) / g.size;
}

/** The distance of the point `p` to the segment `l`. */
export function distToLine(l: Line, p: Pt): number {
  const [x1, y1, x2, y2] = l;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - x1) * dx + (p[1] - y1) * dy) / len2));
  return Math.hypot(p[0] - (x1 + t * dx), p[1] - (y1 + t * dy));
}

/** The wall nearest `p` within `reach`, or null. A door wins a tie (it is
 *  small, drawn on a wall). */
export function wallAt(list: readonly Wall[], p: Pt, reach: number): Wall | null {
  let best: Wall | null = null;
  let bd = reach;
  for (const w of list) {
    const d = distToLine(w.line, p);
    if (d < bd || (d === bd && w.door && !best?.door)) {
      best = w;
      bd = d;
    }
  }
  return best;
}

/** The end of a wall nearest `p` within `reach`: 0 for its start, 1 for its end. */
export function endAt(w: Wall, p: Pt, reach: number): 0 | 1 | null {
  const a = dist([w.line[0], w.line[1]], p);
  const b = dist([w.line[2], w.line[3]], p);
  const m = Math.min(a, b);
  return m > reach ? null : a <= b ? 0 : 1;
}

export const length = (l: Line): number => Math.hypot(l[2] - l[0], l[3] - l[1]);

/** A wall from `a` to `b`, with the id and kind given. Null when it has no length. */
export function make(id: string, a: Pt, b: Pt, door: boolean, blocks: Blocks = "sight+light"): Wall | null {
  if (a[0] === b[0] && a[1] === b[1]) return null;
  return { id, line: [r2(a[0]), r2(a[1]), r2(b[0]), r2(b[1])], blocks, door: door ? { open: false, locked: false, secret: false } : null };
}

/** `w` with its parts changed. */
export const edit = (ws: Walls, id: string, to: Partial<Omit<Wall, "id">>): Walls => ({ ...ws, list: ws.list.map((w) => (w.id === id ? { ...w, ...to } : w)) });

/** Open if shut, shut if open (a locked door is unlocked by opening it: the
 *  game master's own hand opens it). */
export function toggleDoor(ws: Walls, id: string): Walls {
  return { ...ws, list: ws.list.map((w) => (w.id === id && w.door ? { ...w, door: { ...w.door, open: !w.door.open, locked: false } } : w)) };
}

/** A locked door unlocked, still shut (a door's button: one click unlocks,
 *  the next opens; the gate's D17). */
export function unlockDoor(ws: Walls, id: string): Walls {
  return { ...ws, list: ws.list.map((w) => (w.id === id && w.door ? { ...w, door: { ...w.door, locked: false } } : w)) };
}

/** A door locked, shut first when it stood open (a lock holds a shut door). */
export function lockDoor(ws: Walls, id: string): Walls {
  return { ...ws, list: ws.list.map((w) => (w.id === id && w.door ? { ...w, door: { ...w.door, open: false, locked: true } } : w)) };
}

/** Moves a wall (both ends) or one of its ends (0 or 1) to the point(s). */
export function moveWall(ws: Walls, id: string, to: { line: Line }): Walls {
  return edit(ws, id, { line: to.line.map(r2) as Line });
}

/** A door made of a wall, or the other way round. */
export const asDoor = (ws: Walls, id: string, door: boolean): Walls => edit(ws, id, { door: door ? { open: false, locked: false, secret: false } : null });

export const remove = (ws: Walls, id: string): Walls => ({ ...ws, list: ws.list.filter((w) => w.id !== id) });

/** Whether the segment `l` touches the box `r` (`[x0, y0, x1, y1]`, any
 *  corners): an end inside it, or the line crossing one of its sides. */
export function lineTouches(l: Line, r: Line): boolean {
  const x0 = Math.min(r[0], r[2]);
  const x1 = Math.max(r[0], r[2]);
  const y0 = Math.min(r[1], r[3]);
  const y1 = Math.max(r[1], r[3]);
  const inBox = (x: number, y: number): boolean => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  if (inBox(l[0], l[1]) || inBox(l[2], l[3])) return true;
  if (Math.max(l[0], l[2]) < x0 || Math.min(l[0], l[2]) > x1 || Math.max(l[1], l[3]) < y0 || Math.min(l[1], l[3]) > y1) return false;
  // Both ends outside, its own box over the box's: it crosses when the box's
  // corners are not all on one side of the line.
  const side = (x: number, y: number): number => Math.sign((l[2] - l[0]) * (y - l[1]) - (l[3] - l[1]) * (x - l[0]));
  const s = [side(x0, y0), side(x1, y0), side(x1, y1), side(x0, y1)];
  return s.some((v) => v >= 0) && s.some((v) => v <= 0);
}

/** The walls and doors a box drawn over the scene touches (the editor's
 *  Selecionar, dragged from empty ground), in the list's order. */
export const wallsIn = (list: readonly Wall[], r: Line): Wall[] => list.filter((w) => lineTouches(w.line, r));

/** Each of the walls `ids` (not a door: a door blocks as a door, by its
 *  state) given the kind `blocks`; the rest as they were. */
export const blocksMany = (ws: Walls, ids: ReadonlySet<string>, blocks: Blocks): Walls => ({ ...ws, list: ws.list.map((w) => (ids.has(w.id) && !w.door ? { ...w, blocks } : w)) });

export const removeMany = (ws: Walls, ids: ReadonlySet<string>): Walls => ({ ...ws, list: ws.list.filter((w) => !ids.has(w.id)) });

/** The kind the walls (not the doors) of a set share: one, "mixed" when
 *  they differ, null when the set holds no wall. */
export function kindOf(list: readonly Wall[]): Blocks | "mixed" | null {
  let k: Blocks | null = null;
  for (const w of list) {
    if (w.door) continue;
    if (k === null) k = w.blocks;
    else if (k !== w.blocks) return "mixed";
  }
  return k;
}

export const add = (ws: Walls, w: Wall): Walls => ({ ...ws, list: [...ws.list, w] });

/** How far off a wall's line a door's ends may lie and still be on it, in
 *  the scene's units: a click by hand, with nothing to snap to. */
const ON_WALL = 4;

/** `ws` with the door `d` put in the walls it lies along: each gives way
 *  under it, cut to what is left on either side (2026-12-22: a door set on
 *  an imported map's wall opened and let nobody through, the wall still
 *  whole beneath it). A door it covers whole is taken out, as set again. */
export function addDoor(ws: Walls, d: Wall): { walls: Walls; cut: boolean } {
  const taken = new Set([...ws.list.map((w) => w.id), d.id]);
  const list: Wall[] = [];
  let cut = false;
  for (const w of ws.list) {
    const [x1, y1, x2, y2] = w.line;
    const len = length(w.line);
    const [ux, uy] = len === 0 ? [0, 0] : [(x2 - x1) / len, (y2 - y1) / len];
    const along = (x: number, y: number): number => (x - x1) * ux + (y - y1) * uy;
    const off = (x: number, y: number): number => Math.abs((x - x1) * uy - (y - y1) * ux);
    const [a, b] = [along(d.line[0], d.line[1]), along(d.line[2], d.line[3])];
    const [lo, hi] = [Math.max(0, Math.min(a, b)), Math.min(len, Math.max(a, b))];
    // Along it, not across it nor only touching its end.
    const on = len > 0 && off(d.line[0], d.line[1]) <= ON_WALL && off(d.line[2], d.line[3]) <= ON_WALL && hi - lo > ON_WALL;
    if (!on || (w.door && (lo > ON_WALL || hi < len - ON_WALL))) {
      list.push(w);
      continue;
    }
    cut = true;
    if (w.door) continue;
    const at = (t: number): Pt => [r2(x1 + ux * t), r2(y1 + uy * t)];
    const rest: Line[] = [];
    if (lo > ON_WALL) rest.push([x1, y1, ...at(lo)]);
    if (hi < len - ON_WALL) rest.push([...at(hi), x2, y2]);
    rest.forEach((line, i) => {
      const id = i === 0 ? w.id : wallId(taken);
      taken.add(id);
      list.push({ ...w, id, line });
    });
  }
  return { walls: { ...ws, list: [...list, d] }, cut };
}

/** What a wall is, for a status line and a screen reader: its kind and
 *  state, and how long it is (`long`, in words: "2 cells") — never its
 *  coordinates, which say nothing to a person. */
export type Kinds = { wall: string; door: string; open: string; shut: string; locked: string; secret: string; blocks: Record<Blocks, string> };
export function describe(w: Wall, k: Kinds, long: (length: number) => string): string {
  const parts: string[] = [w.door ? k.door : k.wall];
  if (w.door) parts.push(w.door.open ? k.open : k.shut);
  if (w.door?.locked) parts.push(k.locked);
  if (w.door?.secret) parts.push(k.secret);
  if (!w.door && w.blocks !== "sight+light") parts.push(k.blocks[w.blocks]);
  return `${parts.join(", ")}, ${long(Math.hypot(w.line[2] - w.line[0], w.line[3] - w.line[1]))}`;
}

/** The segments of a Watabou import's walls (ADR 0120 item 3: lines and
 *  doors in the board's pixels, a door's `type` the generator's number) as a
 *  scene's, relative to its corner: a door (1), a portcullis (4) and a
 *  special door (5) shut, an archway or an opening (2, 0) open, a secret one
 *  (6) secret, a locked one (7) locked. Stairs (3) are not walls and are
 *  left out. Every line is kept: there is no limit. */
export function fromWatabou(raw: unknown, corner: Pt, taken: ReadonlySet<string> = new Set()): Wall[] {
  if (!isRecord(raw)) return [];
  const ids = new Set(taken);
  const out: Wall[] = [];
  const rel = (l: unknown): Line | null => {
    if (!Array.isArray(l) || l.length !== 4 || !l.every(finite)) return null;
    const [a, b, c, d] = l as [number, number, number, number];
    return [a - corner[0], b - corner[1], c - corner[0], d - corner[1]];
  };
  // Ids in order (a fresh scene's own: the same import gives the same file).
  let n = 0;
  const put = (l: Line | null, door: Door | null): void => {
    if (!l) return;
    let id = (++n).toString(36);
    while (ids.has(id)) id = (++n).toString(36);
    ids.add(id);
    out.push({ id, line: l.map(r2) as Line, blocks: "sight+light", door });
  };
  for (const l of Array.isArray(raw["lines"]) ? raw["lines"] : []) put(rel(l), null);
  for (const d of Array.isArray(raw["doors"]) ? raw["doors"] : []) {
    if (!isRecord(d) || !finite(d["type"]) || d["type"] === 3) continue;
    const t = d["type"];
    put(rel(d["line"]), { open: t === 0 || t === 2, locked: t === 7, secret: t === 6 });
  }
  return out;
}

/** A door's state as the table plays it: what the server keeps for a door of
 *  a scene, by the wall's id. */
export type Played = ReadonlyMap<string, { open: boolean; locked: boolean }>;

/** The walls as played: each door the table keeps a state for has it; the
 *  rest are as their file starts them. The same list when nothing is kept. */
export function withPlay(ws: Walls, played: Played): Walls {
  if (played.size === 0) return ws;
  return {
    ...ws,
    list: ws.list.map((w) => {
      const p = w.door ? played.get(w.id) : undefined;
      return w.door && p ? { ...w, door: { ...w.door, open: p.open, locked: p.locked } } : w;
    }),
  };
}

/** A change of the table's keeping, for one door of a scene. */
export type PlayChange = { wall: string; state: { open: boolean; locked: boolean } | null };

/** What a change of the walls as played (`next`, what the editor made of
 *  `withPlay(file, played)`) writes where. Walls and everything about a door
 *  but its open and locked state go to the file; a door's open and locked
 *  state go to the table (a door new in the file starts shut and unlocked
 *  there too, so nothing is kept for it until it is played); a door that is
 *  gone, or no longer a door, has its kept state forgotten. The file keeps
 *  each door's own open and locked as it had them (how it starts). */
export function split(file: Walls, played: Played, next: Walls): { file: Walls; plays: PlayChange[] } {
  const was = new Map(file.list.map((w) => [w.id, w]));
  const plays: PlayChange[] = [];
  const list = next.list.map((w) => {
    if (!w.door) return w;
    const f = was.get(w.id)?.door;
    if (!f) return { ...w, door: { open: false, locked: false, secret: w.door.secret } };
    const before = played.get(w.id) ?? { open: f.open, locked: f.locked };
    if (w.door.open !== before.open || w.door.locked !== before.locked) plays.push({ wall: w.id, state: { open: w.door.open, locked: w.door.locked } });
    return { ...w, door: { open: f.open, locked: f.locked, secret: w.door.secret } };
  });
  const doors = new Set(next.list.filter((w) => w.door).map((w) => w.id));
  for (const id of played.keys()) if (!doors.has(id)) plays.push({ wall: id, state: null });
  return { file: { ...next, list }, plays };
}

/** Whether two sets of walls hold the same to the file. */
export const sameWalls = (a: Walls, b: Walls): boolean => JSON.stringify(wallsData(a)) === JSON.stringify(wallsData(b));
