// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token moved by its player (ADR 0121 item 5, step T10), the window's
// half. Pure: no DOM, no IO. The server judges every move (the walls, the
// doors, the scene's bounds, the pause: `verso_core::board_move`); the
// window only says where it asks the token to go:
//
// - a key press is one cell (Q5b): the arrows or `W A S D` on a square grid,
//   to the neighbour nearest the key's direction on a hex grid, where `Q E Z
//   C` also reach the slanted neighbours and Shift picks the other of two
//   neighbours as near (item 16); with no grid, a cell of 70 units;
// - a drop lands where the token was let go, snapped as the board snaps a
//   token (T4: a square grid's corner to a corner, a hex grid's centre to a
//   centre);
// - presses come one at a time: the next goes only once the room answered
//   the one before, and a refusal drops those still waiting (item 5: judged
//   one cell at a time, stopped at the first refused).

import { type Box, type Grid, type Pt, fromGridSpace, isPlain, snapBox } from "./scene";

/** A cell where a scene has no grid (the token's own default, T4). */
export const NO_GRID_CELL = 70;

/** What the room answered of a move: `there:<scene id>` is a move onto a
 *  shown teleport point whose far end's scene is paused (ADR 0121 Status
 *  15, decided 2026-11-18). */
export type MoveAnswer = "ok" | "blocked" | "paused" | "refused" | `there:${string}`;

/** The room's words before the paused far end's scene id (`board_move::PAUSED_THERE`). */
export const PAUSED_THERE = "paused there: ";

/** The answer a refusal's message is (the room's words, `board_move.rs`). */
export function answerOf(message: string): MoveAnswer {
  if (message.startsWith("blocked")) return "blocked";
  if (message.startsWith(PAUSED_THERE) && message.length > PAUSED_THERE.length) return `there:${message.slice(PAUSED_THERE.length)}`;
  if (message.startsWith("paused")) return "paused";
  return "refused";
}

/** The direction a key asks for, on the screen (y down); null for a key that
 *  moves nothing. `Q E Z C` only on a hex grid, where they name the slanted
 *  neighbours. */
export function keyDirection(key: string, hex: boolean): [number, number] | null {
  switch (key.length === 1 ? key.toLowerCase() : key) {
    case "ArrowUp":
    case "w":
      return [0, -1];
    case "ArrowDown":
    case "s":
      return [0, 1];
    case "ArrowLeft":
    case "a":
      return [-1, 0];
    case "ArrowRight":
    case "d":
      return [1, 0];
    case "q":
      return hex ? [-1, -1] : null;
    case "e":
      return hex ? [1, -1] : null;
    case "z":
      return hex ? [-1, 1] : null;
    case "c":
      return hex ? [1, 1] : null;
    default:
      return null;
  }
}

const SQRT3 = Math.sqrt(3);

/** A step of the grid's own space as the board's: stretched and turned as
 *  the grid lies (A11 of 2026-11-19). */
function onBoard(g: Grid, v: Pt): [number, number] {
  if (isPlain(g)) return [v[0], v[1]];
  const o = fromGridSpace(g, [0, 0]);
  const p = fromGridSpace(g, v);
  return [p[0] - o[0], p[1] - o[1]];
}

/** The six steps to a hex cell's neighbours, in board units. */
function hexSteps(g: Grid): [number, number][] {
  const s = g.size;
  const h = (s * SQRT3) / 2;
  const regular: Pt[] =
    g.type === "hex-pointy"
      ? [[s, 0], [s / 2, -h], [-s / 2, -h], [-s, 0], [-s / 2, h], [s / 2, h]]
      : [[0, -s], [h, -s / 2], [h, s / 2], [0, s], [-h, s / 2], [-h, -s / 2]];
  return regular.map((v) => onBoard(g, v));
}

/** The step one key press makes, in board units: one cell toward the key's
 *  direction; on a hex grid the neighbour nearest it — of two as near, the
 *  one clockwise from it, or with `shift` the other. Null for a key that
 *  moves nothing. */
export function stepOf(grid: Grid | null, key: string, shift: boolean): [number, number] | null {
  const hex = grid !== null && grid.type !== "square";
  const dir = keyDirection(key, hex);
  if (!dir) return null;
  if (!grid || !hex) {
    const s = grid?.size ?? NO_GRID_CELL;
    // A square grid's column or row, as it lies (*chosen in the code*: on a
    // turned grid a key steps the grid's own axes, as the ruler does).
    return grid ? onBoard(grid, [dir[0] * s, dir[1] * s]) : [dir[0] * s, dir[1] * s];
  }
  const len = Math.hypot(dir[0], dir[1]);
  const [kx, ky] = [dir[0] / len, dir[1] / len];
  const scored = hexSteps(grid).map((st) => {
    const l = Math.hypot(st[0], st[1]);
    return { st, dot: (st[0] * kx + st[1] * ky) / l, turn: kx * st[1] - ky * st[0] };
  });
  scored.sort((a, b) => b.dot - a.dot);
  const best = scored[0]!;
  const tie = scored[1] && Math.abs(scored[1].dot - best.dot) < 1e-9 ? scored[1] : null;
  if (!tie) return best.st;
  // Of two as near: clockwise on the screen (a positive turn, y down), or
  // with Shift the other.
  const cw = best.turn > 0 ? best : tie;
  const ccw = cw === best ? tie : best;
  return shift ? ccw.st : cw.st;
}

/** Where a token whose box is `box` lands when let go, inside a scene whose
 *  box and grid are given: snapped as the board snaps a token when the grid
 *  snaps, else where it was let go (whole units). */
export function dropAt(box: Box, scene: { box: Box; grid: Grid | null } | null): { x: number; y: number } {
  const round = (n: number): number => Math.round(n * 100) / 100;
  const g = scene?.grid;
  if (!scene || !g || !g.snap) return { x: Math.round(box.x), y: Math.round(box.y) };
  const to = snapBox(g, { ...box, x: box.x - scene.box.x, y: box.y - scene.box.y });
  return { x: round(to.x + scene.box.x), y: round(to.y + scene.box.y) };
}

/** Moves asked one at a time (item 5): `ask` makes the next move from where
 *  the token is now (null: nothing to ask), `send` asks the room; a refusal
 *  drops what still waits. `told` hears every answer that is not "ok". */
export class MoveQueue {
  private waiting: (() => Promise<MoveAnswer> | null)[] = [];
  private busy = false;

  constructor(private readonly told: (a: MoveAnswer) => void) {}

  /** A move after those before it. At most `most` wait at once: a key held
   *  down is not a hundred moves queued. */
  push(ask: () => Promise<MoveAnswer> | null, most = 8): void {
    if (this.waiting.length >= most) return;
    this.waiting.push(ask);
    if (!this.busy) void this.drain();
  }

  /** Whether a move is on its way or waits. */
  get pending(): boolean {
    return this.busy || this.waiting.length > 0;
  }

  private async drain(): Promise<void> {
    this.busy = true;
    try {
      while (this.waiting.length > 0) {
        const next = this.waiting.shift()!;
        const sent = next();
        if (!sent) continue;
        const a = await sent.catch((): MoveAnswer => "refused");
        if (a !== "ok") {
          this.waiting = [];
          this.told(a);
        }
      }
    } finally {
      this.busy = false;
    }
  }
}
