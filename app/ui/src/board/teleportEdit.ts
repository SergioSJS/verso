// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The teleport points' editor, with no DOM (ADR 0121 item 21, step T14):
// where a point may go, a link of two points written to their scenes, and
// a point picked, shown or hidden, made one-way or two-way, removed. The
// data is the core's (`verso_core::board_teleport`, mirrored in
// `teleports.ts`): a scene's `verso.scene.teleports`, a list of `{"id":
// "tp-<8 hex>", "at": [x, y] from the group's corner, "to": the other
// point's id (absent: an arrival only), "shown": true (absent: hidden)}`.
// Every edit returns the scenes it changed, so the board writes them in
// one step of its history (both ends of a link at once). An entry this
// build does not read is kept as it is.

import { type Box, type Grid, type Pt, type Scene, snapPoint } from "./scene";
import { distToLine, wallsOf } from "./walls";
import { POINTS_MOST } from "./teleports";

/** A scene as the editor reads it: its id, name, box and record. */
export type TpSource = { id: string; name: string; box: Box; scene: Scene };

/** A point of the board: where it is (board units and in its scene), where
 *  it leads, whether players see it. */
export type BoardPoint = { id: string; scene: string; sceneName: string; x: number; y: number; rel: Pt; to: string | null; shown: boolean; board?: string };

/** The cell a scene with no grid is measured with (a quarter of it keeps a
 *  point off a wall). */
const NO_GRID_CELL = 50;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const r2 = (v: number): number => Math.round(v * 100) / 100;

/** The scene's entries as the file holds them (anything: a file may be anything). */
export const entriesOf = (scene: Scene): unknown[] => (Array.isArray(scene.rest["teleports"]) ? (scene.rest["teleports"] as unknown[]) : []);

/** The scene with these entries; none: the key goes. */
export function withEntries(scene: Scene, list: readonly unknown[]): Scene {
  const rest = { ...scene.rest };
  if (list.length > 0) rest["teleports"] = [...list];
  else delete rest["teleports"];
  return { ...scene, rest };
}

const idOf = (e: unknown): string | null => (isRecord(e) && typeof e["id"] === "string" && e["id"] !== "" ? e["id"] : null);

/** Every point of the board the editor reads (as the core reads them). */
export function boardPoints(scenes: readonly TpSource[]): BoardPoint[] {
  const out: BoardPoint[] = [];
  for (const s of scenes) {
    let n = 0;
    for (const e of entriesOf(s.scene)) {
      if (n >= POINTS_MOST) break;
      const id = idOf(e);
      const at = isRecord(e) ? e["at"] : undefined;
      if (!id || !Array.isArray(at) || at.length !== 2 || !at.every(finite)) continue;
      n++;
      const rel: Pt = [at[0] as number, at[1] as number];
      const to = isRecord(e) && typeof e["to"] === "string" && e["to"] !== "" ? e["to"] : null;
      const point: BoardPoint = { id, scene: s.id, sceneName: s.name, x: s.box.x + rel[0], y: s.box.y + rel[1], rel, to, shown: isRecord(e) && e["shown"] === true };
      // A point leading to another board (teleportFar.ts): no pair here.
      if (isRecord(e) && typeof e["board"] === "string" && e["board"] !== "") point.board = e["board"];
      out.push(point);
    }
  }
  return out;
}

/** The point a point is linked with: the one it leads to, else the one
 *  that leads to it; null for none. */
export function pairOf(points: readonly BoardPoint[], id: string): BoardPoint | null {
  const p = points.find((x) => x.id === id);
  if (!p || p.board !== undefined) return null;
  if (p.to !== null) return points.find((x) => x.id === p.to && x.board === undefined) ?? null;
  return points.find((x) => x.to === id && x.board === undefined) ?? null;
}

/** How a point is linked: leads both ways, leads there only, is arrived at
 *  only, or has no pair. */
export type Way = "both" | "out" | "in" | "none";
export function wayOf(points: readonly BoardPoint[], id: string): Way {
  const p = points.find((x) => x.id === id);
  const q = pairOf(points, id);
  if (!p || !q) return "none";
  const out = p.to === q.id;
  const back = q.to === p.id;
  return out && back ? "both" : out ? "out" : back ? "in" : "none";
}

/** A new id, `tp-` and 8 hex, not in `taken`. */
export function pointId(taken: ReadonlySet<string>, random: () => number = Math.random): string {
  for (;;) {
    const id = `tp-${Math.floor(random() * 0x100000000).toString(16).padStart(8, "0")}`;
    if (!taken.has(id)) return id;
  }
}

/** The scene a board point lies in: the smallest holding it (as the core). */
export function sceneAtPoint<S extends { box: Box }>(scenes: readonly S[], p: Pt): S | null {
  let best: S | null = null;
  for (const s of scenes) {
    const b = s.box;
    if (p[0] < b.x || p[1] < b.y || p[0] > b.x + b.width || p[1] > b.y + b.height) continue;
    if (!best || b.width * b.height < best.box.width * best.box.height) best = s;
  }
  return best;
}

/** Where a point clicked at `rel` (from the scene's corner) is put: the
 *  centre of its cell when the grid snaps, else where it was clicked. */
export function snapped(grid: Grid | null, rel: Pt, free = false): Pt {
  const p = grid?.snap && !free ? snapPoint(grid, rel) : rel;
  return [r2(p[0]), r2(p[1])];
}

export type Refusal = "wall" | "taken" | "most";

/** Why a point may not go at `rel` in this scene (on a wall: nearer than a
 *  quarter of a cell to one of its segments; on another point; the scene
 *  full), or null. */
export function refusal(s: TpSource, rel: Pt, points: readonly BoardPoint[]): Refusal | null {
  // A stretched grid's shorter side: two neighbouring cells' centres are
  // never nearer than it.
  const g = s.scene.grid;
  const quarter = (g ? Math.min(g.size, g.sizeY || g.size) : NO_GRID_CELL) / 4;
  if (wallsOf(s.scene.rest["walls"]).list.some((w) => distToLine(w.line, rel) < quarter)) return "wall";
  const mine = points.filter((p) => p.scene === s.id);
  if (mine.some((p) => Math.hypot(p.rel[0] - rel[0], p.rel[1] - rel[1]) < quarter)) return "taken";
  if (mine.length >= POINTS_MOST) return "most";
  return null;
}

/** The scenes an edit changed, by id. */
export type Changed = Map<string, Scene>;

/** Each scene's entries passed through `edit` (null: unchanged). */
function each(scenes: readonly TpSource[], edit: (s: TpSource, list: unknown[]) => unknown[] | null, into: Changed = new Map()): Changed {
  for (const s of scenes) {
    const now = into.get(s.id) ?? s.scene;
    const next = edit(s, entriesOf(now));
    if (next) into.set(s.id, withEntries(now, next));
  }
  return into;
}

/** The entry `id` changed by `f` (its other keys kept). */
const patch = (list: readonly unknown[], id: string, f: (e: Record<string, unknown>) => Record<string, unknown>): unknown[] | null => {
  let hit = false;
  const next = list.map((e) => {
    if (idOf(e) !== id || !isRecord(e)) return e;
    hit = true;
    return f(e);
  });
  return hit ? next : null;
};
/** The entry leading to `to` on this board (or nowhere): any other board
 *  it led to is let go. */
const leadsTo = (e: Record<string, unknown>, to: string | null): Record<string, unknown> => {
  const out = { ...e };
  delete out["board"];
  if (to) out["to"] = to;
  else delete out["to"];
  return out;
};
const shownAs = (e: Record<string, unknown>, shown: boolean): Record<string, unknown> => {
  const out = { ...e };
  if (shown) out["shown"] = true;
  else delete out["shown"];
  return out;
};

/** One end of a link: a new point at `at` (from its scene's corner), or a
 *  point already there (one with no pair, linked again). */
export type End = { scene: string; at: Pt } | { id: string };

/** Two ends linked: the new points made, the first leading to the second
 *  and (two-way) back; a new point shown when asked. The ids of the two
 *  and the scenes changed (both written in one step). */
export function link(scenes: readonly TpSource[], a: End, b: End, opts: { oneWay: boolean; shown: boolean }, random: () => number = Math.random): { a: string; b: string; changed: Changed } {
  const taken = new Set(scenes.flatMap((s) => entriesOf(s.scene).map(idOf).filter((x): x is string => x !== null)));
  const make = (): string => {
    const id = pointId(taken, random);
    taken.add(id);
    return id;
  };
  const ia = "id" in a ? a.id : make();
  const ib = "id" in b ? b.id : make();
  const fresh = (id: string, at: Pt, to: string | null): Record<string, unknown> => shownAs(leadsTo({ id, at: [r2(at[0]), r2(at[1])] }, to), opts.shown);
  const changed = each(scenes, (s, list) => {
    let next: unknown[] | null = null;
    const add = (id: string, end: End, to: string | null): void => {
      if ("id" in end || end.scene !== s.id) return;
      next = [...(next ?? list), fresh(id, end.at, to)];
    };
    const relink = (id: string, end: End, to: string | null): void => {
      if (!("id" in end)) return;
      next = patch(next ?? list, id, (e) => leadsTo(e, to)) ?? next;
    };
    add(ia, a, ib);
    add(ib, b, opts.oneWay ? null : ia);
    relink(ia, a, ib);
    relink(ib, b, opts.oneWay ? null : ia);
    return next;
  });
  return { a: ia, b: ib, changed };
}

/** The point `id` removed; a point that led to it now leads nowhere. */
export function removePoint(scenes: readonly TpSource[], id: string): Changed {
  return each(scenes, (_s, list) => {
    let hit = false;
    const next: unknown[] = [];
    for (const e of list) {
      if (idOf(e) === id) {
        hit = true;
        continue;
      }
      if (isRecord(e) && e["to"] === id) {
        hit = true;
        next.push(leadsTo(e, null));
      } else next.push(e);
    }
    return hit ? next : null;
  });
}

/** The point `id` shown to the players or hidden from them. */
export function setShown(scenes: readonly TpSource[], id: string, shown: boolean): Changed {
  return each(scenes, (_s, list) => patch(list, id, (e) => shownAs(e, shown)));
}

/** The point `id` and its pair made two-way, or one-way from `id` (it
 *  leads to its pair, the pair is an arrival only). */
export function setWay(scenes: readonly TpSource[], id: string, both: boolean): Changed {
  const points = boardPoints(scenes);
  const q = pairOf(points, id);
  if (!q) return new Map();
  return each(scenes, (_s, list) => {
    const a = patch(list, id, (e) => leadsTo(e, q.id));
    const b = patch(a ?? list, q.id, (e) => leadsTo(e, both ? id : null));
    return b ?? a;
  });
}

/** The point nearest `p` (board units) within `reach`, or null. */
export function pointNear(points: readonly BoardPoint[], p: Pt, reach: number): BoardPoint | null {
  let best: BoardPoint | null = null;
  let bd = reach;
  for (const q of points) {
    const d = Math.hypot(q.x - p[0], q.y - p[1]);
    if (d <= bd) {
      best = q;
      bd = d;
    }
  }
  return best;
}

/** The point `id` made to lead to the point `to` of another board, `board`
 *  from the folder's root (teleportFar.ts; one way: the other board is not
 *  written, its own point leads back if the game master links it so), or
 *  let go of it (`null`: an arrival only). A point that led to `id` on this
 *  board now leads nowhere. */
export function setFar(scenes: readonly TpSource[], id: string, far: { board: string; to: string } | null): Changed {
  return each(scenes, (_s, list) => {
    let hit = false;
    const next = list.map((e) => {
      if (!isRecord(e)) return e;
      if (idOf(e) === id) {
        hit = true;
        const out = leadsTo(e, far ? far.to : null);
        if (far) out["board"] = far.board;
        return out;
      }
      if (e["to"] === id && !("board" in e)) {
        hit = true;
        return leadsTo(e, null);
      }
      return e;
    });
    return hit ? next : null;
  });
}
