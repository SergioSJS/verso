// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The points of another board a point can be made to lead to, with no DOM
// (teleportFarPicker.tsx): those there, each named by its cell, and one made
// in the middle of a scene, for a board that has none (the play test of
// 2026-12-22: the game master had to go there, make a pair he did not want,
// and come back to a list of numbers).

import { type CanvasNode } from "./model";
import { type Pt, cellAt, fromGridSpace, sceneOf, toGridSpace } from "./scene";
import { type TpSource, boardPoints, entriesOf, pointId, refusal, sceneAtPoint, snapped } from "./teleportEdit";

/** A point to pick: its id, and the column and the row of its cell in the
 *  scene, from 1 (null: no square grid to count on). */
export type FarPoint = { id: string; cell: Pt | null };
export type FarScene = { scene: string; sceneName: string; points: FarPoint[] };

/** The step between places tried in a scene with no grid. */
const NO_GRID_CELL = 50;
/** How many cells from the middle a place is looked for. */
const RINGS = 12;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The scenes of a board's file, as the editor reads a board's own. */
function sourcesOf(doc: unknown): TpSource[] {
  const nodes = isRecord(doc) && Array.isArray(doc["nodes"]) ? doc["nodes"] : [];
  return nodes.flatMap((n: unknown): TpSource[] => {
    if (!isRecord(n) || typeof n["id"] !== "string") return [];
    const { id, x, y, width, height } = n as CanvasNode;
    const scene = sceneOf(n as CanvasNode);
    if (!scene || ![x, y, width, height].every((v) => typeof v === "number" && Number.isFinite(v))) return [];
    return [{ id, name: typeof n["label"] === "string" ? n["label"] : "", box: { x, y, width, height }, scene }];
  });
}

/** The cell of a point of the scene, counted from the scene's corner. */
function cellIn(s: TpSource, rel: Pt): Pt | null {
  const g = s.scene.grid;
  if (!g || g.type !== "square" || g.angle !== 0) return null;
  const [c, r] = cellAt(g, rel);
  const [c0, r0] = cellAt(g, [0, 0]);
  return [c - c0 + 1, r - r0 + 1];
}

/** The scenes of a board's file and their points, by columns, then rows. */
export function farScenes(doc: unknown): FarScene[] {
  const sources = sourcesOf(doc);
  const points = boardPoints(sources);
  return sources.map((s) => ({
    scene: s.id,
    sceneName: s.name,
    points: points.filter((p) => p.scene === s.id).map((p) => ({ id: p.id, cell: cellIn(s, p.rel) })),
  }));
}

/** The place nearest the scene's middle where a point may go: in the scene,
 *  off its walls and its other points; null when there is none. */
export function middleOf(sources: readonly TpSource[], s: TpSource): Pt | null {
  const g = s.scene.grid;
  const points = boardPoints(sources);
  const mid: Pt = [s.box.width / 2, s.box.height / 2];
  const step = g?.size ?? NO_GRID_CELL;
  const q = g ? toGridSpace(g, mid) : mid;
  const free = (p: Pt): boolean => sceneAtPoint(sources, [s.box.x + p[0], s.box.y + p[1]])?.id === s.id && refusal(s, p, points) === null;
  for (let ring = 0; ring <= RINGS; ring++) {
    let best: Pt | null = null;
    let near = Infinity;
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const at: Pt = [q[0] + dx * step, q[1] + dy * step];
        const p = snapped(g, g ? fromGridSpace(g, at) : at);
        const d = Math.hypot(p[0] - mid[0], p[1] - mid[1]);
        if (d < near && free(p)) {
          best = p;
          near = d;
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/** The board's file (`doc`) with a point made in the middle of `scene` — an
 *  arrival, hidden from the players, all else as it was —, and its id; null
 *  when it has no place there. */
export function withMiddlePoint(doc: unknown, scene: string, random?: () => number): { doc: Record<string, unknown>; id: string } | null {
  if (!isRecord(doc) || !Array.isArray(doc["nodes"])) return null;
  const sources = sourcesOf(doc);
  const s = sources.find((x) => x.id === scene);
  const at = s && middleOf(sources, s);
  if (!s || !at) return null;
  const id = pointId(new Set(sources.flatMap((x) => entriesOf(x.scene).flatMap((e) => (isRecord(e) && typeof e["id"] === "string" ? [e["id"]] : [])))), random);
  const nodes = doc["nodes"].map((n: unknown) => {
    if (!isRecord(n) || n["id"] !== scene || !isRecord(n["verso"]) || !isRecord(n["verso"]["scene"])) return n;
    return { ...n, verso: { ...n["verso"], scene: { ...n["verso"]["scene"], teleports: [...entriesOf(s.scene), { id, at }] } } };
  });
  return { doc: { ...doc, nodes }, id };
}
