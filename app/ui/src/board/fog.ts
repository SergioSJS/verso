// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Manual fog (ADR 0121 item 8, step T11a). Pure: no DOM but the one
// decoder of what a player is served.
//
// The game master's window holds the painted fog as he paints it, in the
// scene's node (`verso.scene.fog`), every place relative to the group's
// corner (the core reads the same, `verso_core::board_fog`):
//
//   { v: 1, base: "covered" | "clear",
//     ops: [ ["rect", "cover"|"reveal", x, y, w, h],
//            ["poly", sense, [x1, y1, …]],
//            ["brush", sense, r, [x1, y1, …]] ] }
//
// A player's window is served only the squares the server cut it into
// (8 units each, at most 1,024 a side), covered or not, deflated:
//
//   { v: 1, step, cols, rows, bits: "<base64 of zlib>" }
//
// never the strokes. A square is covered when any fog lies in it.

export type Sense = "cover" | "reveal";
export type FogOp = ["rect", Sense, number, number, number, number] | ["poly", Sense, number[]] | ["brush", Sense, number, number[]];

export type Painted = { kind: "painted"; base: "covered" | "clear"; ops: FogOp[]; rest: Record<string, unknown> };
export type Served = { kind: "served"; step: number; cols: number; rows: number; bits: string };
export type Fog = Painted | Served;

/** The most numbers a painted fog's strokes may hold (the core's bound,
 *  ADR 0121 item 15: 20,000 vertices). Past it the scene is covered whole
 *  for the players, so the window refuses the stroke. */
export const MOST_NUMBERS = 40000;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const nums = (v: unknown): v is number[] => Array.isArray(v) && v.length >= 2 && v.length % 2 === 0 && v.every(finite);
const round = (n: number): number => Math.round(n * 10) / 10;

function opOf(v: unknown): FogOp | null {
  if (!Array.isArray(v)) return null;
  const [kind, sense] = v;
  const s: Sense = sense === "reveal" ? "reveal" : "cover";
  if (kind === "rect" && v.length === 6 && v.slice(2).every(finite)) return ["rect", s, v[2], v[3], v[4], v[5]];
  if (kind === "poly" && v.length === 3 && nums(v[2])) return ["poly", s, v[2]];
  if (kind === "brush" && v.length === 4 && finite(v[2]) && v[2] > 0 && nums(v[3])) return ["brush", s, v[2], v[3]];
  return null;
}

/** The fog of a scene's `verso.scene.fog`, as the game master paints it or
 *  as a player is served it; null for none or one this window cannot read
 *  (the core then covers the scene whole for the players). */
export function fogOf(v: unknown): Fog | null {
  if (!isRecord(v) || v["v"] !== 1) return null;
  if (typeof v["bits"] === "string" && finite(v["step"]) && finite(v["cols"]) && finite(v["rows"])) {
    return { kind: "served", step: v["step"], cols: v["cols"], rows: v["rows"], bits: v["bits"] };
  }
  const ops: FogOp[] = [];
  for (const o of Array.isArray(v["ops"]) ? v["ops"] : []) {
    const op = opOf(o);
    if (!op) return null;
    ops.push(op);
  }
  const rest: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) if (!["v", "base", "ops"].includes(k)) rest[k] = x;
  return { kind: "painted", base: v["base"] === "covered" ? "covered" : "clear", ops, rest };
}

/** What the scene's node keeps of a painted fog. */
export function fogData(p: Painted): Record<string, unknown> {
  return { ...p.rest, v: 1, base: p.base, ops: p.ops };
}

/** How many numbers the strokes hold. */
export function numbersOf(p: Painted): number {
  return p.ops.reduce((n, o) => n + (o[0] === "rect" ? 4 : o[0] === "poly" ? o[2].length : o[3].length + 1), 0);
}

type Rect = [number, number, number, number];

function boundsOf(o: FogOp): Rect {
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

const holds = (a: Rect, b: Rect): boolean => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];

/** A stroke rounded to a tenth of a unit (the file stays small). */
export function rounded(o: FogOp): FogOp {
  if (o[0] === "rect") return ["rect", o[1], round(o[2]), round(o[3]), round(o[4]), round(o[5])];
  if (o[0] === "poly") return ["poly", o[1], o[2].map(round)];
  return ["brush", o[1], round(o[2]), o[3].map(round)];
}

/** The fog with one stroke more; the strokes a rectangle wholly covers
 *  dropped (they say nothing any more), so a fog painted over and over
 *  does not grow without bound. "full" when it would hold more than
 *  {@link MOST_NUMBERS}. */
export function withStroke(p: Painted | null, op: FogOp): Painted | "full" {
  const was = p ?? { kind: "painted" as const, base: "clear" as const, ops: [], rest: {} };
  const o = rounded(op);
  let ops = was.ops;
  if (o[0] === "rect") {
    const b = boundsOf(o);
    ops = ops.filter((x) => !holds(b, boundsOf(x)));
  }
  const next: Painted = { ...was, ops: [...ops, o] };
  return numbersOf(next) > MOST_NUMBERS ? "full" : next;
}

/** "Cover all" and "Reveal all": the scene starts so, every stroke gone. */
export function wholly(p: Painted | null, base: "covered" | "clear"): Painted {
  return { kind: "painted", base, ops: [], rest: p?.rest ?? {} };
}

/** What the game master's text equivalent says of a fog. */
export function counts(p: Painted): { covered: boolean; covers: number; reveals: number } {
  return { covered: p.base === "covered", covers: p.ops.filter((o) => o[1] === "cover").length, reveals: p.ops.filter((o) => o[1] === "reveal").length };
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

/** The squares of a served fog, one byte each (1: covered), row after row;
 *  null when they do not read (the window then covers the scene whole). */
export async function squaresOf(s: Served): Promise<Uint8Array | null> {
  try {
    const bin = atob(s.bits);
    const z = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) z[i] = bin.charCodeAt(i);
    const stream = new Blob([z]).stream().pipeThrough(new DecompressionStream("deflate"));
    const packed = new Uint8Array(await new Response(stream).arrayBuffer());
    const total = s.cols * s.rows;
    if (packed.length * 8 < total) return null;
    const out = new Uint8Array(total);
    for (let i = 0; i < total; i++) out[i] = (packed[i >> 3]! >> (i & 7)) & 1;
    return out;
  } catch {
    return null;
  }
}
