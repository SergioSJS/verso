// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Manual fog (ADR 0121 item 8, steps T11a and T11a′). Pure: no DOM but the
// one decoder of what a player is served.
//
// The game master's window paints the fog as items of the board (T11a′,
// decided 2026-11-17 (b)): each stroke is a drawn element of its own, a
// rectangle locked and drawn by nobody, its stroke in
// `customData.verso.fog`, every place relative to the scene's corner (the
// core reads the same, `verso_core::board_fog_items`):
//
//   { of: "<the scene's id>", n: 12,
//     op: ["rect", "cover"|"reveal", x, y, w, h] | ["poly", sense, [x1, y1, …]]
//       | ["brush", sense, r, [x1, y1, …]] | ["all", sense] }
//
// `n` orders them (one more than the scene's highest); equal ones go by id.
// A stroke sends one small element, never the scene's node with its walls.
// A player's window is served only the squares the server cut it into (8
// units each, at most 1,024 a side), covered or not, deflated, on the
// scene's node (`verso.scene.fog`):
//
//   { v: 1, step, cols, rows, bits: "<base64 of zlib>" }
//
// never the items. A square is covered when any fog lies in it.

export type Sense = "cover" | "reveal";
export type FogOp = ["rect", Sense, number, number, number, number] | ["poly", Sense, number[]] | ["brush", Sense, number, number[]];
export type ItemOp = FogOp | ["all", Sense];

/** A fog item read from its element. */
export type FogItem = { id: string; of: string; n: number; op: ItemOp; deleted: boolean };

export type Painted = { kind: "painted"; base: "covered" | "clear"; ops: FogOp[] };
export type Served = { kind: "served"; step: number; cols: number; rows: number; bits: string };
export type Fog = Painted | Served;

/** The most numbers a scene's fog items may hold together (the core's
 *  bound, ADR 0121 item 15: 20,000 vertices). Past it the scene is covered
 *  whole for the players, so the window refuses the stroke. */
export const MOST_NUMBERS = 40000;

/** A scene's players' picture (Watabou's two pictures, ADR 0121 item 9,
 *  T11b): `verso.scene.players`, the path of the picture the players are
 *  served in place of the map node's (the core's `board_fog::PLAYERS`). */
export const PLAYERS = "players";

/** A scene whose fog was painted: `verso.scene.fogged: true`, written with
 *  its first fog item, in the same change (the core's
 *  `board_fog::FOGGED`). Its items are elements of their own, so a copy of
 *  the scene (a paste, a duplicate, a copy made in another app) leaves them
 *  behind: marked, with no live item of its own, it is covered whole, for
 *  the players and in the game master's window (fails closed; the copy and
 *  paste of a scene, 2026-11-19). */
export const FOGGED = "fogged";

/** Whether a scene marked painted has lost its items (covered whole). */
export const orphaned = (rest: Record<string, unknown> | undefined, own: readonly FogItem[]): boolean => rest?.[FOGGED] === true && own.length === 0;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const nums = (v: unknown): v is number[] => Array.isArray(v) && v.length >= 2 && v.length % 2 === 0 && v.every(finite);
const round = (n: number): number => Math.round(n * 10) / 10;

function opOf(v: unknown): ItemOp | null {
  if (!Array.isArray(v)) return null;
  const [kind, sense] = v;
  const s: Sense = sense === "reveal" ? "reveal" : "cover";
  if (kind === "all" && v.length === 2) return ["all", s];
  if (kind === "rect" && v.length === 6 && v.slice(2).every(finite)) return ["rect", s, v[2], v[3], v[4], v[5]];
  if (kind === "poly" && v.length === 3 && nums(v[2])) return ["poly", s, v[2]];
  if (kind === "brush" && v.length === 4 && finite(v[2]) && v[2] > 0 && nums(v[3])) return ["brush", s, v[2], v[3]];
  return null;
}

/** The fog an element carries as an item (`customData.verso.fog`), or
 *  undefined when it is none. */
function fogKey(e: { customData?: unknown }): unknown {
  const cd = e.customData;
  const verso = isRecord(cd) ? cd["verso"] : undefined;
  return isRecord(verso) && "fog" in verso ? verso["fog"] : undefined;
}

/** Whether the element is a fog item: never drawn, hidden or picked as
 *  the board's other elements are. */
export const isFogItem = (e: { customData?: unknown }): boolean => fogKey(e) !== undefined;

/** The item an element is; null for none or one this window cannot read
 *  (the core then covers its scene whole for the players). */
export function itemOf(e: { id: string; isDeleted?: boolean; customData?: unknown }): FogItem | null {
  const f = fogKey(e);
  if (!isRecord(f) || typeof f["of"] !== "string" || !Number.isInteger(f["n"])) return null;
  const op = opOf(f["op"]);
  return op ? { id: e.id, of: f["of"], n: f["n"] as number, op, deleted: e.isDeleted === true } : null;
}

/** The scene a fog item this window cannot read belongs to ("*": it names
 *  none, so every scene); null for an item read, a deleted one, or no item.
 *  The core covers that scene whole (every scene, for "*"), and so does
 *  the game master's window. */
export function unreadOf(e: { id: string; isDeleted?: boolean; customData?: unknown }): string | null {
  const f = fogKey(e);
  if (f === undefined || e.isDeleted === true || itemOf(e)) return null;
  return isRecord(f) && typeof f["of"] === "string" ? f["of"] : "*";
}

/** What `customData` an item's element carries. */
export function itemData(of: string, n: number, op: ItemOp): { verso: { fog: { of: string; n: number; op: ItemOp } } } {
  return { verso: { fog: { of, n, op } } };
}

const order = (a: FogItem, b: FogItem): number => a.n - b.n || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** A scene's live items, in their order. */
export function sceneItems(items: readonly FogItem[], scene: string): FogItem[] {
  return items.filter((i) => i.of === scene && !i.deleted).sort(order);
}

/** The fog a scene's live items (in order) paint, as the window draws it:
 *  from the last "all" on; `old`, a painted fog T11a kept in the scene's
 *  node, starts it covered (the core no longer reads it: fails closed);
 *  `bad`, an item of it this window cannot read, covers it whole. */
export function paintedOf(items: readonly FogItem[], old: boolean, bad = false): Painted | null {
  if (bad) return { kind: "painted", base: "covered", ops: [] };
  if (items.length === 0 && !old) return null;
  let base: Painted["base"] = old ? "covered" : "clear";
  let ops: FogOp[] = [];
  for (const i of items) {
    if (i.op[0] === "all") {
      base = i.op[1] === "cover" ? "covered" : "clear";
      ops = [];
    } else ops.push(i.op);
  }
  return { kind: "painted", base, ops };
}

/** The fog of a scene's `verso.scene.fog` as a player is served it; null
 *  for none or any other (to the game master's window a painted fog T11a
 *  kept there: see {@link paintedOf}). */
export function fogOf(v: unknown): Served | null {
  if (!isRecord(v) || v["v"] !== 1) return null;
  if (typeof v["bits"] === "string" && finite(v["step"]) && finite(v["cols"]) && finite(v["rows"])) {
    return { kind: "served", step: v["step"], cols: v["cols"], rows: v["rows"], bits: v["bits"] };
  }
  return null;
}

/** How many numbers an item's stroke holds ("all" counts one, as the core). */
const numbers = (o: ItemOp): number => (o[0] === "all" ? 1 : o[0] === "rect" ? 4 : o[0] === "poly" ? o[2].length : o[3].length + 1);

/** How many numbers a scene's live items hold. */
export function numbersOf(items: readonly FogItem[]): number {
  return items.reduce((n, i) => n + numbers(i.op), 0);
}

type Rect = [number, number, number, number];

/** A stroke's bounds, relative to its scene's corner (an "all": none). */
export function boundsOf(o: ItemOp): Rect | null {
  if (o[0] === "all") return null;
  if (o[0] === "rect") {
    const [, , x, y, w, h] = o;
    return [Math.min(x, x + w), Math.min(y, y + h), Math.max(x, x + w), Math.max(y, y + h)];
  }
  const pts = o[0] === "poly" ? o[2] : o[3];
  const r = o[0] === "brush" ? o[2] : 0;
  let b: Rect = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pts.length; i += 2) b = [Math.min(b[0], pts[i]!), Math.min(b[1], pts[i + 1]!), Math.max(b[2], pts[i]!), Math.max(b[3], pts[i + 1]!)];
  return [b[0] - r, b[1] - r, b[2] + r, b[3] + r];
}

const holds = (a: Rect, b: Rect | null): boolean => b !== null && a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];

/** A stroke rounded to a tenth of a unit (the file stays small). */
export function rounded(o: FogOp): FogOp {
  if (o[0] === "rect") return ["rect", o[1], round(o[2]), round(o[3]), round(o[4]), round(o[5])];
  if (o[0] === "poly") return ["poly", o[1], o[2].map(round)];
  return ["brush", o[1], round(o[2]), o[3].map(round)];
}

/** What one stroke more on a scene writes: the item to add (its `n` one
 *  more than any the scene had, deleted ones too), and the live items to
 *  delete — those a rectangle wholly covers (they say nothing any more),
 *  every one before "cover all" or "reveal all" — so a fog painted over and
 *  over does not grow without bound. "full" when the scene's live items
 *  would hold more than {@link MOST_NUMBERS}. */
export function stroke(items: readonly FogItem[], scene: string, op: FogOp | ["all", Sense]): { n: number; op: ItemOp; drop: string[] } | "full" {
  const mine = items.filter((i) => i.of === scene);
  const live = sceneItems(items, scene);
  const n = mine.reduce((m, i) => Math.max(m, i.n), 0) + 1;
  const o: ItemOp = op[0] === "all" ? op : rounded(op);
  const b = boundsOf(o);
  const drop = o[0] === "all" ? live.map((i) => i.id) : o[0] === "rect" && b ? live.filter((i) => holds(b, boundsOf(i.op))).map((i) => i.id) : [];
  const kept = live.filter((i) => !drop.includes(i.id));
  return numbersOf(kept) + numbers(o) > MOST_NUMBERS ? "full" : { n, op: o, drop };
}

/** What the game master's text equivalent says of a fog. */
export function counts(p: Painted): { covered: boolean; covers: number; reveals: number } {
  return { covered: p.base === "covered", covers: p.ops.filter((o) => o[1] === "cover").length, reveals: p.ops.filter((o) => o[1] === "reveal").length };
}

/** Whether the point (x, y), relative to the scene's corner, lies under
 *  the game master's painted fog: the strokes replayed in their order over
 *  the base, the last one that holds the point deciding (ADR 0121 P0-7: a
 *  token under the veil is dimmed and said "under fog" in his window). */
export function coveredAt(p: Painted, x: number, y: number): boolean {
  let on = p.base === "covered";
  for (const o of p.ops) if (inOp(o, x, y)) on = o[1] === "cover";
  return on;
}

function inOp(o: FogOp, x: number, y: number): boolean {
  if (o[0] === "rect") {
    const [, , rx, ry, w, h] = o;
    return x >= Math.min(rx, rx + w) && x <= Math.max(rx, rx + w) && y >= Math.min(ry, ry + h) && y <= Math.max(ry, ry + h);
  }
  if (o[0] === "poly") {
    // Even-odd, as the canvas fills it.
    const pts = o[2];
    let inside = false;
    for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
      const xi = pts[i]!;
      const yi = pts[i + 1]!;
      const xj = pts[j]!;
      const yj = pts[j + 1]!;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  const [, , r, pts] = o;
  if (pts.length === 2) return Math.hypot(x - pts[0]!, y - pts[1]!) <= r;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i]!;
    const ay = pts[i + 1]!;
    const dx = pts[i + 2]! - ax;
    const dy = pts[i + 3]! - ay;
    const l = dx * dx + dy * dy;
    const t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
    if (Math.hypot(x - (ax + t * dx), y - (ay + t * dy)) <= r) return true;
  }
  return false;
}

/** A brush's points thinned: a point nearer than a quarter of the radius
 *  to the last one kept adds nothing to the stroke. */
export function thin(points: readonly [number, number][], r: number): number[] {
  const out: number[] = [];
  let last: [number, number] | null = null;
  for (const p of points) {
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < r / 4) continue;
    out.push(p[0], p[1]);
    last = p;
  }
  const end = points[points.length - 1];
  if (end && last && (end[0] !== last[0] || end[1] !== last[1])) out.push(end[0], end[1]);
  return out;
}

/** One more point of a brush stroke being dragged, thinned as `thin` would
 *  (kept a quarter of the brush from the last kept): pushed on `kept` when
 *  kept; the last kept point returned. A drag's preview adds each point
 *  once, never thinning the whole stroke again. */
export function thinOn(kept: number[], last: [number, number], p: [number, number], r: number): [number, number] {
  if (Math.hypot(p[0] - last[0], p[1] - last[1]) < r / 4) return last;
  kept.push(p[0], p[1]);
  return p;
}

/** The squares of a served fog, one byte each (1: covered), row after row;
 *  null when they do not read (the window then covers the scene whole). */
export async function squaresOf(s: Served): Promise<Uint8Array | null> {
  return bitsOf(s.bits, s.cols * s.rows);
}

/** `total` squares packed as a served fog packs them (eight a byte, the
 *  first square the lowest bit, deflated, base64), one byte each; null when
 *  they do not read. The squares in sight (T12) are packed the same. */
export async function bitsOf(bits: string, total: number): Promise<Uint8Array | null> {
  try {
    const bin = atob(bits);
    const z = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) z[i] = bin.charCodeAt(i);
    const stream = new Blob([z]).stream().pipeThrough(new DecompressionStream("deflate"));
    const packed = new Uint8Array(await new Response(stream).arrayBuffer());
    if (packed.length * 8 < total) return null;
    const out = new Uint8Array(total);
    for (let i = 0; i < total; i++) out[i] = (packed[i >> 3]! >> (i & 7)) & 1;
    return out;
  } catch {
    return null;
  }
}

/** A rectangle from `a` to `b` (board coordinates) laid on the scene it
 *  covers most, cut to that scene's box, relative to its corner; null when
 *  it covers none (M7 of the real-app test of 2026-11-21). */
export function rectOnScene<S extends { box: { x: number; y: number; width: number; height: number } }>(scenes: readonly S[], a: readonly [number, number], b: readonly [number, number]): { s: S; r: [number, number, number, number] } | null {
  const x0 = Math.min(a[0], b[0]);
  const y0 = Math.min(a[1], b[1]);
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  let best: { s: S; r: [number, number, number, number]; area: number } | null = null;
  for (const s of scenes) {
    const bx = s.box;
    const cx0 = Math.max(x0, bx.x);
    const cy0 = Math.max(y0, bx.y);
    const cx1 = Math.min(x1, bx.x + bx.width);
    const cy1 = Math.min(y1, bx.y + bx.height);
    const w = cx1 - cx0;
    const h = cy1 - cy0;
    if (w < 1 || h < 1) continue;
    if (!best || w * h > best.area) best = { s, r: [cx0 - bx.x, cy0 - bx.y, w, h], area: w * h };
  }
  return best ? { s: best.s, r: best.r } : null;
}
