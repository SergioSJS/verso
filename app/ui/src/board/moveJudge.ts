// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The move's judge in the window (ADR 0121 item 5; the maintainer's report
// of 2026-11-18): in Jogar the game master's key moves and plain drags are
// judged by the walls as a player's are on the server — the doors as the
// table plays them, the scene's bounds — unless he holds Alt or turns
// "Mover livre" on (moveFree.ts). A mirror of
// `verso_core::board_move::judge_move`, the same vectors
// (`crates/verso-core/src/board_move_vectors.json`, read by both tests):
// a token's box goes from where it is to a box of the same size, taken when
// its centre lies in a scene (the smallest), the scene is not paused, the
// new box lies inside that scene's (half a unit of slack) and the straight
// segment between the centres touches no wall of any scene it passes over
// (a shut door is a wall; the start point does not count). Light: a
// scene's walls are read once per scene record (`judgeScene`, kept by
// the record) and each move scans them once, by box first.

/** A box: left, top, right, bottom. */
export type Rect = [number, number, number, number];
export type JudgeWall = { id: string; line: Rect; door: boolean | null; box: Rect };
export type JudgeScene = { id: string; rect: Rect; walls: readonly JudgeWall[] };
export type Play = {
  /** The door's state as the table keeps it; undefined: its file's start. */
  door: (scene: string, wall: string) => boolean | undefined;
  paused: (scene: string) => boolean;
};
export type Judged = "ok" | "blocked" | "paused";

export const FILE_PLAY: Play = { door: () => undefined, paused: () => false };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The walls of a scene's `verso.scene` whose group's corner is (x, y):
 *  every segment with a line of four numbers, whatever else it says. */
export function wallsOf(scene: unknown, x: number, y: number): JudgeWall[] {
  const walls = isRecord(scene) ? scene["walls"] : undefined;
  const segs = isRecord(walls) && Array.isArray(walls["segments"]) ? walls["segments"] : [];
  const out: JudgeWall[] = [];
  segs.forEach((seg: unknown, i: number) => {
    if (!isRecord(seg)) return;
    const l = seg["line"];
    if (!Array.isArray(l) || l.length !== 4 || !l.every(finite)) return;
    const n = l as number[];
    const line: Rect = [x + n[0]!, y + n[1]!, x + n[2]!, y + n[3]!];
    const id = typeof seg["id"] === "string" ? seg["id"] : `#${i}`;
    const d = seg["door"];
    const door = isRecord(d) ? d["open"] === true : null;
    out.push({ id, line, door, box: [Math.min(line[0], line[2]), Math.min(line[1], line[3]), Math.max(line[0], line[2]), Math.max(line[1], line[3])] });
  });
  return out;
}

/** A scene from its id, its box (x, y, width, height) and its `verso.scene`. */
export function judgeScene(id: string, x: number, y: number, w: number, h: number, scene: unknown): JudgeScene {
  return { id, rect: [Math.min(x, x + w), Math.min(y, y + h), Math.max(x, x + w), Math.max(y, y + h)], walls: wallsOf(scene, x, y) };
}

const centre = (r: Rect): [number, number] => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
const contains = (r: Rect, p: [number, number]): boolean => p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3];
const EDGE = 0.5;
const inside = (a: Rect, b: Rect): boolean => a[0] >= b[0] - EDGE && a[1] >= b[1] - EDGE && a[2] <= b[2] + EDGE && a[3] <= b[3] + EDGE;
const area = (r: Rect): number => (r[2] - r[0]) * (r[3] - r[1]);
const meets = (r: Rect, s: Rect): boolean => r[0] <= s[2] && s[0] <= r[2] && r[1] <= s[3] && s[1] <= r[3];

/** The scene a box stands in: the smallest whose box holds its centre. */
export function sceneAt<S extends { rect: Rect }>(scenes: readonly S[], box: Rect): S | null {
  const c = centre(box);
  let best: S | null = null;
  for (const s of scenes) if (contains(s.rect, c) && (best === null || area(s.rect) < area(best.rect))) best = s;
  return best;
}

const cross = (a: [number, number], b: [number, number]): number => a[0] * b[1] - a[1] * b[0];

/** Whether the move p → q touches the wall's line anywhere but at p. */
export function crosses(p: [number, number], q: [number, number], w: Rect): boolean {
  const a: [number, number] = [w[0], w[1]];
  const b: [number, number] = [w[2], w[3]];
  const d: [number, number] = [q[0] - p[0], q[1] - p[1]];
  const e: [number, number] = [b[0] - a[0], b[1] - a[1]];
  const ap: [number, number] = [a[0] - p[0], a[1] - p[1]];
  const len2 = d[0] * d[0] + d[1] * d[1];
  const scale = Math.max(Math.sqrt(len2) + Math.hypot(e[0], e[1]), 1);
  const eps = 1e-9 * scale * scale;
  const denom = cross(d, e);
  const past = 1e-9;
  if (Math.abs(denom) <= eps) {
    if (Math.abs(cross(ap, d)) > eps || len2 === 0) return false;
    const ta = (ap[0] * d[0] + ap[1] * d[1]) / len2;
    const tb = ((b[0] - p[0]) * d[0] + (b[1] - p[1]) * d[1]) / len2;
    return Math.max(ta, tb) > past && Math.min(ta, tb) <= 1 + past;
  }
  const t = cross(ap, e) / denom;
  const u = cross(ap, d) / denom;
  const slack = 1e-9;
  return t > past && t <= 1 + slack && u >= -slack && u <= 1 + slack;
}

/** The judge: whether a token's box may go from `from` to `to`. */
export function judgeMove(scenes: readonly JudgeScene[], from: Rect, to: Rect, play: Play = FILE_PLAY, resize = false): Judged {
  const same = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
  if (from.every((v, i) => same(v, to[i]!))) return "ok";
  if (!to.every(Number.isFinite)) return "blocked";
  // A resize only where the caller sized it (`judge_move_resized`: a token
  // set down at its size in cells of its scene, the gate of 2026-11-19, I2).
  if (resize ? to[2] <= to[0] || to[3] <= to[1] : !same(from[2] - from[0], to[2] - to[0]) || !same(from[3] - from[1], to[3] - to[1])) return "blocked";
  const home = sceneAt(scenes, from);
  if (!home) return "blocked";
  if (play.paused(home.id)) return "paused";
  if (!inside(to, home.rect)) return "blocked";
  const p = centre(from);
  const q = centre(to);
  const path: Rect = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])];
  for (const s of scenes) {
    if (!meets(path, s.rect)) continue;
    for (const w of s.walls) {
      if (!meets(path, w.box)) continue;
      if (w.door !== null && (play.door(s.id, w.id) ?? w.door)) continue;
      if (crosses(p, q, w.line)) return "blocked";
    }
  }
  return "ok";
}
