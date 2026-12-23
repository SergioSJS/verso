// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token moved by its player (ADR 0121 item 5, step T10), the window's
// half. Pure: no DOM, no IO. The server judges every move (the walls, the
// doors, the scene's bounds, the pause: `verso_core::board_move`); the
// window only says where it asks the token to go:
//
// - a key press is one cell (Q5b), a token of ½ or ¼ of a cell too (its
//   place inside the cell kept, the decision of 2026-11-26): the arrows or `W A S D` on a square grid,
//   to the neighbour nearest the key's direction on a hex grid, where two
//   direction keys pressed together name a slanted neighbour (W+D the
//   north-east, S+D the south-east; Up+Right likewise; ADR 0124, DECIDED
//   2026-11-21) and `Q E Z` still reach three of them (C is the sheet);
//   with no grid, a cell of 70 units;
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
 *  15, decided 2026-11-18), `full` one whose far end has no room for the
 *  token (landing.ts). */
export type MoveAnswer = "ok" | "blocked" | "full" | "paused" | "refused" | `there:${string}`;

/** The room's words before the paused far end's scene id (`board_move::PAUSED_THERE`). */
export const PAUSED_THERE = "paused there: ";

/** The room's words for a far end with no room (`board_move::NO_ROOM`). */
export const NO_ROOM = "blocked there: no room for the token";

/** The answer a refusal's message is (the room's words, `board_move.rs`). */
export function answerOf(message: string): MoveAnswer {
  if (message.startsWith(NO_ROOM)) return "full";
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

/** The direction of keys pressed together (a hex grid's chord): the sum
 *  of each key's; null when a key moves nothing or they cancel (W with S). */
function chordDirection(keys: readonly string[], hex: boolean): [number, number] | null {
  let x = 0;
  let y = 0;
  for (const k of keys) {
    const d = keyDirection(k, hex);
    if (!d) return null;
    x += d[0];
    y += d[1];
  }
  return x === 0 && y === 0 ? null : [Math.sign(x), Math.sign(y)];
}

/** The step one key press makes, in board units: one cell toward the key's
 *  direction; on a hex grid the neighbour nearest it — of two as near, the
 *  one clockwise from it. `keys` held together (a chord, `HexChord`) name
 *  their summed direction on a hex grid (W+D the north-east, S+D the
 *  south-east, for a flat-top and a pointy-top grid alike); on a square
 *  grid or with none only the last of them counts (no slanted step there).
 *  Null for a key that moves nothing. */
export function stepOf(grid: Grid | null, keys: string | readonly string[]): [number, number] | null {
  const hex = grid !== null && grid.type !== "square";
  const all = typeof keys === "string" ? [keys] : keys;
  if (all.length === 0) return null;
  const dir = hex ? chordDirection(all, true) : keyDirection(all[all.length - 1]!, false);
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
  // Of two as near: clockwise on the screen (a positive turn, y down); the
  // other is a chord away (W alone on a pointy-top grid is the north-east,
  // W+A the north-west).
  return best.turn > 0 ? best.st : tie.st;
}

/** How long a hex grid's first direction key waits for a second before it
 *  steps alone: two keys "pressed together" land well inside it. */
export const CHORD_MS = 90;

/** The name of a direction key, so an arrow and its letter are one key of
 *  a chord (W and ArrowUp alike). */
export function chordName(key: string): string {
  switch (key.length === 1 ? key.toLowerCase() : key) {
    case "ArrowUp":
    case "w":
      return "w";
    case "ArrowDown":
    case "s":
      return "s";
    case "ArrowLeft":
    case "a":
      return "a";
    case "ArrowRight":
    case "d":
      return "d";
    default:
      return key.toLowerCase();
  }
}

type Timers = { set: (f: () => void, ms: number) => unknown; clear: (t: unknown) => void; now?: () => number };
const realTimers: Timers = { set: (f, ms) => setTimeout(f, ms), clear: (t) => clearTimeout(t as ReturnType<typeof setTimeout>), now: () => Date.now() };

/** A key counted as held no longer than this after it last went down or
 *  repeated: a key-up the board never heard (⌘ pressed while it was down,
 *  the focus gone before it was let go) would else keep it held, and every
 *  later key step by the wrong chord (I4 of 2026-11-22). A key held for
 *  real repeats far more often. */
export const HELD_STALE_MS = 1500;

/** A hex grid's chords (ADR 0124, DECIDED 2026-11-21): two direction keys
 *  pressed together step to the slanted neighbour between them. The first
 *  key waits `CHORD_MS` for a second; a second key within it, or pressed
 *  while another is held, steps by both; a key held repeats with every key
 *  still held. Pure of the DOM: the caller feeds key downs and ups. */
export class HexChord {
  /** Each key held, with when it last went down or repeated. */
  private held = new Map<string, number>();
  private pending: { keys: string[]; fire: (keys: string[]) => void; timer: unknown } | null = null;
  constructor(
    private readonly wait = CHORD_MS,
    private readonly timers: Timers = realTimers,
  ) {}

  /** A key went down; `fire` steps by the keys it is given (now or after
   *  the wait). */
  down(key: string, repeat: boolean, fire: (keys: string[]) => void): void {
    const k = chordName(key);
    const now = this.timers.now?.() ?? Date.now();
    for (const [h, at] of this.held) if (h !== k && now - at > HELD_STALE_MS) this.held.delete(h);
    this.held.set(k, now);
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      this.timers.clear(p.timer);
      fire(p.keys.includes(k) ? p.keys : [...p.keys, k]);
      return;
    }
    if (repeat || this.held.size > 1) {
      fire([...this.held.keys()]);
      return;
    }
    const keys = [k];
    const timer = this.timers.set(() => {
      if (this.pending?.timer !== timer) return;
      this.pending = null;
      fire(keys);
    }, this.wait);
    this.pending = { keys, fire, timer };
  }

  /** A key went up. A lone key let go before its wait steps at once. */
  up(key: string): void {
    const k = chordName(key);
    this.held.delete(k);
    const p = this.pending;
    if (p && p.keys.includes(k)) {
      this.pending = null;
      this.timers.clear(p.timer);
      p.fire(p.keys);
    }
  }

  /** The focus left: nothing is held any more, nothing waits. */
  reset(): void {
    this.held.clear();
    if (this.pending) this.timers.clear(this.pending.timer);
    this.pending = null;
  }
}

/** Where a token of `cells` cells whose box is `box` lands when let go,
 *  inside a scene whose box and grid are given: snapped as the board snaps
 *  a token when the grid snaps (one under a cell to its cell's quarters or
 *  sixteenths, `snapGrid`), else where it was let go (whole units). */
export function dropAt(box: Box, scene: { box: Box; grid: Grid | null } | null, cells = 1): { x: number; y: number } {
  const round = (n: number): number => Math.round(n * 100) / 100;
  const g = scene?.grid;
  if (!scene || !g || !g.snap) return { x: Math.round(box.x), y: Math.round(box.y) };
  const to = snapBox(g, { ...box, x: box.x - scene.box.x, y: box.y - scene.box.y }, cells);
  return { x: round(to.x + scene.box.x), y: round(to.y + scene.box.y) };
}

/** Why the queue let a move go unasked: a refusal before it, the queue
 *  full, or the key that repeated it let go. */
export type Dropped = "refused" | "full" | "let go";

/** A move waiting its turn, who is told if it is let go unasked, and the
 *  keys whose repeat asked it (none: a press of its own, a drop, an undo). */
type Waiting = { ask: () => Promise<MoveAnswer> | null; dropped: ((why: Dropped) => void) | undefined; held: readonly string[] | undefined };

/** Moves asked one at a time (item 5): `ask` makes the next move from where
 *  the token is now (null: nothing to ask), `send` asks the room; a refusal
 *  drops what still waits. `told` hears every answer that is not "ok"; each
 *  move let go unasked hears why through its own `dropped`, so that one
 *  waiting on its answer (an undo's replay) is never left waiting. */
export class MoveQueue {
  private waiting: Waiting[] = [];
  private busy = false;
  /** The keys held whose step was refused: their repeats ask nothing more
   *  until they are let go (2026-12-22: a token held against a wall asked
   *  the same refused move ten times a second, for as long as it was). */
  private readonly stuck = new Set<string>();

  constructor(private readonly told: (a: MoveAnswer) => void) {}

  /** A move after those before it. At most `most` wait at once: a key held
   *  down is not a hundred moves queued. `held`: the keys whose repeat asks
   *  it; one such step waits at most, behind the one on its way, and the
   *  key let go drops it (`letGo`): a held key stops where it is let go,
   *  however slow the room's answers (the coordinator's decision of
   *  2026-12-06). With no room the answer comes at once, nothing waits, and
   *  every repeat moves. A repeat refused is the last one of its key
   *  until it is let go. */
  push(ask: () => Promise<MoveAnswer> | null, opts: { most?: number; dropped?: (why: Dropped) => void; held?: readonly string[] | undefined } = {}): void {
    const held = opts.held;
    if (held?.some((k) => this.stuck.has(k))) return;
    if (held && this.waiting.some((w) => w.held?.some((k) => held.includes(k)))) return;
    if (this.waiting.length >= (opts.most ?? 8)) {
      opts.dropped?.("full");
      return;
    }
    this.waiting.push({ ask, dropped: opts.dropped, held });
    if (!this.busy) void this.drain();
  }

  /** The key `key` let go (none: every key, the focus gone): the steps its
   *  repeat asked that still wait are dropped; one on its way finishes. */
  letGo(key?: string): void {
    if (key === undefined) this.stuck.clear();
    else this.stuck.delete(key);
    const gone = this.waiting.filter((w) => w.held && (key === undefined || w.held.includes(key)));
    if (gone.length === 0) return;
    this.waiting = this.waiting.filter((w) => !gone.includes(w));
    for (const w of gone) w.dropped?.("let go");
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
        const sent = next.ask();
        if (!sent) continue;
        const a = await sent.catch((): MoveAnswer => "refused");
        if (a !== "ok") {
          for (const k of next.held ?? []) this.stuck.add(k);
          const gone = this.waiting;
          this.waiting = [];
          this.told(a);
          for (const w of gone) w.dropped?.("refused");
        }
      }
    } finally {
      this.busy = false;
    }
  }
}

/** A press that asks for a token's buttons, as the right click: the right
 *  button, or on a Mac Ctrl+click (WebKit gives it as the left button, and
 *  a trackpad's user has no other; Atlas bug hunt 2026-12-03). */
export function contextClick(e: { button: number; ctrlKey: boolean; pointerType: string }, mac: boolean): boolean {
  return e.button === 2 || (mac && e.button === 0 && e.ctrlKey && e.pointerType === "mouse");
}
