// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A teleport point that leads to another board of the folder (ADR 0121
// item 21; the maintainer, 2026-11-19: "ambos!"). Pure: a mirror of
// `verso_core::board_teleport_far`, on the same vectors
// (`crates/verso-core/src/board_teleport_far_vectors.json`). The point keeps
// its `to` (the far point's id) and gains `"board": "<path>"`, the other
// board's path from the folder's root, as a card's `file` names a note.
// The server moves a player's token (board_far.rs); the window the game
// master's judged moves and solo play's (teleportFarMove.ts).

import { type Rect, judgeScene, sceneAt } from "./moveJudge";
import { BARE, type Ground, placeAt } from "./landing";
import { NONE, type TpScene, cellOf, pickedPoint, pointsOf } from "./teleports";

/** A move onto a point of another board. */
export type Far = { point: string; board: string; to: string; shown: boolean };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The far end a move from `from` to `to` asks for (core `far_after`): the
 *  point it ends on leads to another board; null for any other move, and
 *  for no move at all. */
export function farAfter(scenes: readonly TpScene[], from: Rect, to: Rect): Far | null {
  if (from.every((v, i) => Math.abs(v - to[i]!) < 1e-6)) return null;
  const p = pickedPoint(scenes, to, from);
  if (!p || p.to === null || p.board === undefined) return null;
  return { point: p.id, board: p.board, to: p.to, shown: p.shown };
}

/** Where a token of `cells` cells lands on the other board (core
 *  `landing_there`), as `ground` stands there: the scene holding its point
 *  `to` and its box there (null: no room for it, landing.ts); null at all
 *  when that board holds no such point, two of them, or holds it in no
 *  scene. */
export function landingThere(scenes: readonly TpScene[], to: string, cells = 1, ground: Ground = BARE): { scene: string; rect: Rect | null } | null {
  let end: [number, number] | null = null;
  for (const s of scenes) {
    for (const p of s.points) {
      if (p.id !== to) continue;
      if (end) return null;
      end = p.at;
    }
  }
  if (!end) return null;
  const scene = sceneAt(scenes, [end[0], end[1], end[0], end[1]]);
  if (!scene) return null;
  return { scene: scene.id, rect: placeAt(scenes, scene, scene.cell ?? NONE, end, cells, ground) };
}

/** The scenes of a board's file (its cards), as the judge and the points read them. */
export function scenesOfCanvas(doc: unknown): (TpScene & { name: string })[] {
  const nodes = isRecord(doc) && Array.isArray(doc["nodes"]) ? doc["nodes"] : [];
  const out: (TpScene & { name: string })[] = [];
  for (const n of nodes) {
    if (!isRecord(n) || typeof n["id"] !== "string") continue;
    const v = n["verso"];
    const sc = isRecord(v) ? v["scene"] : undefined;
    const [x, y, w, h] = [n["x"], n["y"], n["width"], n["height"]];
    if (!isRecord(sc) || !finite(x) || !finite(y)) continue;
    const j = judgeScene(n["id"], x, y, finite(w) ? w : 0, finite(h) ? h : 0, sc);
    out.push({ ...j, points: pointsOf(sc, x, y), cell: cellOf(sc, x, y), name: typeof n["label"] === "string" ? n["label"] : "" });
  }
  return out;
}

/** The board's file with the token's `card` laid in: in place of a card of
 *  its id (a duplicate's), else after the others; everything else as read. */
export function withCard(doc: Record<string, unknown>, card: Record<string, unknown>): Record<string, unknown> {
  const nodes = Array.isArray(doc["nodes"]) ? [...doc["nodes"]] : [];
  const at = nodes.findIndex((n) => isRecord(n) && n["id"] === card["id"]);
  if (at >= 0) nodes[at] = card;
  else nodes.push(card);
  return { ...doc, nodes };
}

/** A board's name as a person reads it: its file's name, no `.canvas`. */
export function boardName(path: string): string {
  return (path.split("/").pop() ?? path).replace(/\.canvas$/, "");
}

/** The points of a board's file a picker offers, scene by scene: each
 *  point's id, its scene and its place (for a name: its scene's and its
 *  order there). */
export function pointsToPick(doc: unknown): { scene: string; sceneName: string; points: string[] }[] {
  return scenesOfCanvas(doc).map((s) => ({ scene: s.id, sceneName: s.name, points: s.points.map((p) => p.id) }));
}

/** The ids of `points` whose far end is gone: their board cannot be read
 *  (`read` gives null: renamed, moved, deleted) or holds no point of their
 *  `to`. One read per board named. */
export async function orphansOf(points: readonly { id: string; to: string | null; board?: string }[], read: (board: string) => Promise<ReadonlySet<string> | null>): Promise<Set<string>> {
  const out = new Set<string>();
  const boards = new Map<string, ReadonlySet<string> | null>();
  for (const p of points) {
    if (p.board === undefined || p.to === null) continue;
    if (!boards.has(p.board)) boards.set(p.board, await read(p.board));
    if (!boards.get(p.board)?.has(p.to)) out.add(p.id);
  }
  return out;
}
