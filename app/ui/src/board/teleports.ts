// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Teleport points between scenes (ADR 0121 item 21, step T14), in the
// window: a mirror of `verso_core::board_teleport`, the same vectors
// (`crates/verso-core/src/board_teleport_vectors.json`, read by both
// tests). The server makes a player's teleport; this makes the moves no
// server judges — the game master's, a co-game-master's, solo play in a
// folder of this computer, a folder with no table (useMoves.ts).
//
// A point lives in its scene's record, `verso.scene.teleports`: `{"id",
// "at": [x, y] from the group's corner, "to": another point's id (absent:
// an arrival only), "shown": true (absent: hidden from players)}`. A move
// whose box ends holding a point that leads somewhere (left and top edges
// in, right and bottom out; of several, the one nearest the box's centre,
// then the smaller id), to one point lying in some scene, lands the token
// centred on that point, in the smallest scene holding it. Never on an
// arrival: the teleport's own write is no move, so a two-way link never
// loops.

import { type Rect, sceneAt } from "./moveJudge";

export type Point = { id: string; at: [number, number]; to: string | null; shown: boolean };
export type TpScene = { id: string; rect: Rect; points: readonly Point[] };
export type Landing = { point: string; to: string; scene: string; shown: boolean; rect: Rect };

/** How many points of one scene are read (as the core). */
export const POINTS_MOST = 200;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The points of a scene's `verso.scene` whose group's corner is (x, y). */
export function pointsOf(scene: unknown, x: number, y: number): Point[] {
  const list = isRecord(scene) && Array.isArray(scene["teleports"]) ? scene["teleports"] : [];
  const out: Point[] = [];
  for (const p of list) {
    if (out.length >= POINTS_MOST) break;
    if (!isRecord(p)) continue;
    const id = p["id"];
    const at = p["at"];
    if (typeof id !== "string" || id === "" || !Array.isArray(at) || at.length !== 2 || !at.every(finite)) continue;
    const to = typeof p["to"] === "string" && p["to"] !== "" ? p["to"] : null;
    out.push({ id, at: [x + (at[0] as number), y + (at[1] as number)], to, shown: p["shown"] === true });
  }
  return out;
}

const holds = (r: Rect, p: [number, number]): boolean => p[0] >= r[0] && p[0] < r[2] && p[1] >= r[1] && p[1] < r[3];

/** Where a move whose box ends at `to` takes the token; null for a plain move. */
export function landing(scenes: readonly TpScene[], to: Rect): Landing | null {
  const c: [number, number] = [(to[0] + to[2]) / 2, (to[1] + to[3]) / 2];
  let best: Point | null = null;
  let bestD = Infinity;
  for (const s of scenes) {
    for (const p of s.points) {
      if (p.to === null || !holds(to, p.at)) continue;
      const d = Math.hypot(p.at[0] - c[0], p.at[1] - c[1]);
      if (best === null || d < bestD || (d === bestD && p.id < best.id)) {
        best = p;
        bestD = d;
      }
    }
  }
  if (!best || best.to === null) return null;
  let end: Point | null = null;
  for (const s of scenes) {
    for (const p of s.points) {
      if (p.id !== best.to) continue;
      if (end) return null;
      end = p;
    }
  }
  if (!end || end.id === best.id) return null;
  const hw = (to[2] - to[0]) / 2;
  const hh = (to[3] - to[1]) / 2;
  const scene = sceneAt(scenes, [end.at[0], end.at[1], end.at[0], end.at[1]]);
  if (!scene) return null;
  return { point: best.id, to: end.id, scene: scene.id, shown: best.shown, rect: [end.at[0] - hw, end.at[1] - hh, end.at[0] + hw, end.at[1] + hh] };
}

/** `landing` of a move from `from` to `to`: none when the box stays put. */
export function landingAfter(scenes: readonly TpScene[], from: Rect, to: Rect): Landing | null {
  if (from.every((v, i) => Math.abs(v - to[i]!) < 1e-6)) return null;
  return landing(scenes, to);
}

/** What a judged move onto a point does (as the server: ADR 0121 Status
 *  15, decided 2026-11-18): it lands at the far end; or, the far end's
 *  scene paused, a shown point refuses the move naming that scene. A
 *  hidden point whose teleport cannot happen is a plain move onto its
 *  square, the same answer as an ordinary square's (null): only a shown
 *  point explains a refusal. Null: a plain move. */
export type Far = { kind: "lands"; rect: Rect } | { kind: "paused"; scene: string } | null;

export function farEnd(l: Landing | null, paused: (scene: string) => boolean): Far {
  if (!l) return null;
  if (!paused(l.scene)) return { kind: "lands", rect: l.rect };
  return l.shown ? { kind: "paused", scene: l.scene } : null;
}

/** A move of the game master's window (or solo play) from `from` to `to`:
 *  only a judged one (Jogar, under walls) teleports (the gate of
 *  2026-11-18: a nudge in Preparar, an Alt-drag or Mover livre sets the
 *  token down on the point). */
export function moveFar(judged: boolean, scenes: readonly TpScene[], from: Rect, to: Rect, paused: (scene: string) => boolean): Far {
  return judged ? farEnd(landingAfter(scenes, from, to), paused) : null;
}
