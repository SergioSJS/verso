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
// whose box ends holding a point that leads somewhere, not under it before
// (left and top edges in, right and bottom out; a token under one cell on a
// square grid that snaps holds the points of its whole cell; of several,
// the one nearest the box's centre, then the smaller id), to one point lying
// in some scene, lands the token by that point, in the smallest scene
// holding it, where there is room for it (landing.ts), at its size in
// cells of that scene's cell (`verso.token.size`; 70 units a cell with no
// grid, a "Sem grade" scene its kept scale), snapped as that scene snaps a
// token (a square grid's corner to a cell's corner, a turned one's centre
// to its cell's centre, else centred; a stretched grid's box `size` wide
// and `sizeY` high, A11 of 2026-11-19): the
// maintainer's case of 2026-11-19, a token teleported into bigger cells
// arrives bigger. Never on an arrival: the teleport's own write is no
// move, so a two-way link never loops.

import { BARE, type Ground, placeAt } from "./landing";
import { type JudgeWall, type Rect, sceneAt } from "./moveJudge";
import { sizeOf } from "./token";

/** `board`: the other board its `to` lies on, from the folder's root
 *  (teleportFar.ts); absent: this board. */
export type Point = { id: string; at: [number, number]; to: string | null; shown: boolean; board?: string };
/** A scene's cell as a token's box reads it: its sides (`size` across,
 *  `sizeY` down), its turn in degrees, and on a square grid that snaps the
 *  board point of cell (0, 0)'s corner, the grid's origin (core `Cell`). */
export type Cell = { size: number; sizeY: number; angle: number; square: [number, number] | null; /** A hex grid that snaps: which way its hexes stand. */ hex?: "pointy" | "flat" };
/** No `cell`: 70 units, centred (a scene with no grid). `walls`: its
 *  walls (`judgeScene`), which a landing never crosses. */
export type TpScene = { id: string; rect: Rect; points: readonly Point[]; cell?: Cell; walls?: readonly JudgeWall[] };
/** `rect` null: there is no room for the token there. */
export type Landing = { point: string; to: string; scene: string; shown: boolean; rect: Rect | null };

/** How many points of one scene are read (as the core). */
export const POINTS_MOST = 200;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A cell where no scene's grid says otherwise (`tokenSide`). */
export const NO_GRID_CELL = 70;
const MIN_CELL = 4;
const MAX_CELL = 4000;
const MAX_ANGLE = 90;
const GRID_TYPES = ["square", "hex-pointy", "hex-flat"];
export const NONE: Cell = { size: NO_GRID_CELL, sizeY: NO_GRID_CELL, angle: 0, square: null };
/** Degrees to radians, as the core's `f64::to_radians`. */
const RAD = Math.PI / 180;

/** The cell of a scene's `verso.scene` whose group's corner is (x, y), as
 *  `scene.ts` reads its grid (core `cell_of`). */
export function cellOf(scene: unknown, x: number, y: number): Cell {
  const g = isRecord(scene) ? scene["grid"] : undefined;
  if (!isRecord(g) || !GRID_TYPES.includes(g["type"] as string)) return { ...NONE };
  const size = g["size"];
  if (!finite(size) || size < MIN_CELL || size > MAX_CELL) return { ...NONE };
  const o = g["origin"];
  const origin: [number, number] = Array.isArray(o) && o.length === 2 && finite(o[0]) && finite(o[1]) ? [o[0], o[1]] : [0, 0];
  const sy = finite(g["sizeY"]) ? Math.min(MAX_CELL, Math.max(MIN_CELL, g["sizeY"])) : size;
  const angle = finite(g["angle"]) ? Math.min(MAX_ANGLE, Math.max(-MAX_ANGLE, g["angle"])) + 0 : 0;
  const snaps = g["snap"] !== false;
  const cell: Cell = { size, sizeY: Math.abs(sy - size) <= 0.001 ? size : sy, angle, square: g["type"] === "square" && snaps ? [x + origin[0], y + origin[1]] : null };
  if (g["type"] !== "square" && snaps) cell.hex = g["type"] === "hex-flat" ? "flat" : "pointy";
  return cell;
}

/** A token's size in cells as its node says (`tokenOf`; core
 *  `token_cells`): ¼, ½ or 1 to 8 (`sizeOf`). */
export function tokenCells(node: unknown): number {
  const v = isRecord(node) && isRecord(node["verso"]) ? node["verso"]["token"] : undefined;
  return sizeOf(isRecord(v) ? v["size"] : undefined);
}

/** The cell a token of `cells` cells snaps to inside `cell` (core
 *  `snap_cell`, `scene.ts` `snapGrid`): on a square grid, under one cell,
 *  the cell's parts its side cuts it in. */
function snapCell(cell: Cell, cells: number): Cell {
  return !cell.square || cells >= 1 ? cell : { ...cell, size: cell.size * cells, sizeY: cell.sizeY * cells };
}

/** The core's rounding of a turned grid's box: to the hundredth, halves up. */
const hundredth = (n: number): number => Math.floor(n * 100 + 0.5) / 100;

/** The centre of the cell of a turned square grid of origin `o` (on the
 *  board) holding `p`, or with `corner` the corner of its cells nearest `p`
 *  (a token of an even number of cells; core `turned_centre`: the same
 *  operations). */
function turnedCentre(cell: Cell, o: [number, number], p: [number, number], corner = false): [number, number] {
  const s = Math.sin(cell.angle * RAD);
  const c = Math.cos(cell.angle * RAD);
  const dx = p[0] - o[0];
  const dy = p[1] - o[1];
  const gx = dx * c + dy * s;
  let gy = -dx * s + dy * c;
  if (cell.sizeY !== cell.size) gy = (gy * cell.size) / cell.sizeY;
  const qx = corner ? Math.floor(gx / cell.size + 0.5) * cell.size : (Math.floor(gx / cell.size) + 0.5) * cell.size;
  const qy = corner ? Math.floor(gy / cell.size + 0.5) * cell.size : (Math.floor(gy / cell.size) + 0.5) * cell.size;
  const uy = cell.sizeY === cell.size ? qy : (qy * cell.sizeY) / cell.size;
  return [o[0] + (qx * c - uy * s), o[1] + (qx * s + uy * c)];
}

/** A token's box of `cells` cells of `cell` (that many of `size` across and
 *  of `sizeY` down), centred on `at`, snapped as the scene snaps a token
 *  (core `box_in`: a square grid's corner to a cell's corner; a turned
 *  one's centre to its cell's centre, an even number of cells' to the
 *  nearest corner of the cells, to the hundredth; else centred). */
export function boxIn(cell: Cell, at: [number, number], cells: number): Rect {
  const n = sizeOf(cells);
  const w = n * cell.size;
  const sy = Number.isFinite(cell.sizeY) && cell.sizeY > 0 ? cell.sizeY : cell.size;
  const h = n * sy;
  let x = at[0] - w / 2;
  let y = at[1] - h / 2;
  // A token under one cell snaps on its cell's parts (2026-11-26).
  const step = snapCell({ ...cell, sizeY: sy }, n);
  if (cell.square) {
    if (!cell.angle) {
      x = cell.square[0] + Math.floor((x - cell.square[0]) / step.size + 0.5) * step.size;
      y = cell.square[1] + Math.floor((y - cell.square[1]) / step.sizeY + 0.5) * step.sizeY;
    } else {
      const [cx, cy] = turnedCentre(step, cell.square, at, n >= 2 && n % 2 === 0);
      x = hundredth(cx - w / 2);
      y = hundredth(cy - h / 2);
    }
  }
  return [x, y, x + w, y + h];
}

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
    // Another board's point (core `board_teleport_far`): a `board` that
    // names no board leaves it leading nowhere, never to this board.
    const hasBoard = "board" in p;
    const board = typeof p["board"] === "string" && boardPathOk(p["board"]) ? p["board"] : null;
    const to = typeof p["to"] === "string" && p["to"] !== "" && (!hasBoard || board !== null) ? p["to"] : null;
    const point: Point = { id, at: [x + (at[0] as number), y + (at[1] as number)], to, shown: p["shown"] === true };
    if (board !== null) point.board = board;
    out.push(point);
  }
  return out;
}

const holds = (r: Rect, p: [number, number]): boolean => p[0] >= r[0] && p[0] < r[2] && p[1] >= r[1] && p[1] < r[3];

/** The longest board path a point may name, in bytes (core `PATH_MOST`). */
export const PATH_MOST = 1024;

/** Whether `path` may name another board (core `board_teleport_far::path_ok`):
 *  a `.canvas` from the folder's root that climbs nowhere. */
export function boardPathOk(path: string): boolean {
  return (
    path !== "" &&
    new TextEncoder().encode(path).length <= PATH_MOST &&
    path.endsWith(".canvas") &&
    !path.startsWith("/") &&
    !/[\\:]/.test(path) &&
    ![...path].some((ch) => /\p{Cc}/u.test(ch)) &&
    path.split("/").every((seg) => seg !== "" && seg !== "." && seg !== "..")
  );
}

/** The box a token standing at `b` steps on the points of `s` with (core
 *  `foot`): its own; of one under a cell on a square grid that snaps, the
 *  whole cell it stands in. */
function foot(s: TpScene, b: Rect): Rect {
  const c: [number, number] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const cell = s.cell;
  if (!cell?.square || b[2] - b[0] >= cell.size * 0.75) return b;
  return c[0] >= s.rect[0] && c[0] <= s.rect[2] && c[1] >= s.rect[1] && c[1] <= s.rect[3] ? boxIn(cell, c, 1) : b;
}

/** The point a move from `from` whose box ends at `to` fires (core
 *  `stepped`): of the points under the box that lead somewhere, not under it
 *  before, the nearest its centre, then the smaller id — on this board or
 *  another. */
export function pickedPoint(scenes: readonly TpScene[], to: Rect, from: Rect | null = null): Point | null {
  const c: [number, number] = [(to[0] + to[2]) / 2, (to[1] + to[3]) / 2];
  let best: Point | null = null;
  let bestD = Infinity;
  for (const s of scenes) {
    if (s.points.length === 0) continue;
    const on = foot(s, to);
    const was = from && foot(s, from);
    for (const p of s.points) {
      if (p.to === null || !holds(on, p.at) || (was && holds(was, p.at))) continue;
      const d = Math.hypot(p.at[0] - c[0], p.at[1] - c[1]);
      if (best === null || d < bestD || (d === bestD && p.id < best.id)) {
        best = p;
        bestD = d;
      }
    }
  }
  return best;
}

/** Where a move from `from` (null: from anywhere off it) whose box ends at
 *  `to` takes a token of `cells` cells, as `ground` stands at the far end;
 *  null for a plain move. */
export function landing(scenes: readonly TpScene[], to: Rect, cells = 1, ground: Ground = BARE, from: Rect | null = null): Landing | null {
  const best = pickedPoint(scenes, to, from);
  // A point to another board lands nowhere on this one (teleportFar.ts).
  if (!best || best.to === null || best.board !== undefined) return null;
  let end: Point | null = null;
  for (const s of scenes) {
    for (const p of s.points) {
      if (p.id !== best.to) continue;
      if (end) return null;
      end = p;
    }
  }
  if (!end || end.id === best.id) return null;
  const scene = sceneAt(scenes, [end.at[0], end.at[1], end.at[0], end.at[1]]);
  if (!scene) return null;
  return { point: best.id, to: end.id, scene: scene.id, shown: best.shown, rect: placeAt(scenes, scene, scene.cell ?? NONE, end.at, cells, ground) };
}

/** `landing` of a move from `from` to `to`: none when the box stays put. */
export function landingAfter(scenes: readonly TpScene[], from: Rect, to: Rect, cells = 1, ground: Ground = BARE): Landing | null {
  if (from.every((v, i) => Math.abs(v - to[i]!) < 1e-6)) return null;
  return landing(scenes, to, cells, ground, from);
}

/** What a judged move onto a point does (as the server: ADR 0121 Status
 *  15, decided 2026-11-18): it lands at the far end; or, the far end's
 *  scene paused or with no room for the token, a shown point refuses the
 *  move, naming that scene or saying so. A hidden point whose teleport
 *  cannot happen is a plain move onto its square, the same answer as an
 *  ordinary square's (null): only a shown point explains a refusal. Null: a
 *  plain move. */
export type Far = { kind: "lands"; rect: Rect } | { kind: "paused"; scene: string } | { kind: "full" } | null;

export function farEnd(l: Landing | null, paused: (scene: string) => boolean): Far {
  if (!l) return null;
  if (paused(l.scene)) return l.shown ? { kind: "paused", scene: l.scene } : null;
  if (l.rect) return { kind: "lands", rect: l.rect };
  return l.shown ? { kind: "full" } : null;
}

/** A move of the game master's window (or solo play) from `from` to `to`:
 *  only a judged one (Jogar, under walls) teleports (the gate of
 *  2026-11-18: a nudge in Preparar, an Alt-drag or Mover livre sets the
 *  token down on the point). */
export function moveFar(judged: boolean, scenes: readonly TpScene[], from: Rect, to: Rect, paused: (scene: string) => boolean, cells = 1, ground: Ground = BARE): Far {
  return judged ? farEnd(landingAfter(scenes, from, to, cells, ground), paused) : null;
}
