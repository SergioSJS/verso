// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What ⌘Z takes back on a board (the maintainer's decision of 2026-11-19:
// "ctrl+z deveria desfazer movimento de token também, mesmo no modo
// Jogar"). Two histories live in one window: the board's own (Excalidraw's:
// a wall, a fog stroke, a card, a scene) and this window's own token moves,
// kept out of the board's history so that an undo never mixes a move of
// another person into one of its own (the audit of 2026-11-19: the game
// master's ⌘Z put his x onto her y). This is their one order: each step,
// the board's (`x`) or a move (`m`), in the order made; ⌘Z takes the newest
// back, ⇧⌘Z gives the newest taken back again. A move another person moved
// the token after is dropped, never taken back. Pure: no DOM, no Excalidraw.

/** A place on the board. */
export type Pt = { x: number; y: number };

/** One of this window's own token moves, taken (by the room, or by the
 *  window where no room judges). */
export type OwnMove = {
  /** The token's element. */
  id: string;
  /** Where it stood before. */
  from: Pt;
  /** Its box's size before (an undo puts it back at that very box). */
  size?: { width: number; height: number };
  /** Where it stands after: for a teleport, where it landed. */
  to: Pt;
  /** For a teleport, the square of the point it stepped onto (the way back
   *  is judged from there); null for a plain move. */
  via: Pt | null;
  /** Judged when made (Jogar, not free): its undo and its redo are judged. */
  judged: boolean;
  /** This window's own number for it, while the room's answer is awaited. */
  seq?: number;
  /** One press's moves of several tokens (the arrows on a selection, the
   *  triage of 2026-11-19) share a number: one step to take back. */
  group?: number;
};

/** A drag's step changes only places (and the scene a card lies in). */
const PLACE = new Set(["x", "y", "frameId", "version", "versionNonce", "updated", "seed"]);
type Part = { deleted?: Record<string, unknown>; inserted?: Record<string, unknown> };
export type Increment = { type?: string; delta?: { elements?: { added?: Record<string, unknown>; removed?: Record<string, unknown>; updated?: Record<string, Part> } } };

/** The one token a step of the board's history only moved, from where to
 *  where (`at`: where it stands now, for an axis the step left alone); null
 *  for any other step. */
export function draggedToken(inc: Increment, at: Pt): { id: string; from: Pt; to: Pt } | null {
  const els = inc.delta?.elements;
  if (!els || Object.keys(els.added ?? {}).length > 0 || Object.keys(els.removed ?? {}).length > 0) return null;
  const ids = Object.keys(els.updated ?? {});
  if (ids.length !== 1) return null;
  const id = ids[0]!;
  const d = els.updated![id]!;
  const was = d.deleted ?? {};
  const now = d.inserted ?? {};
  // A key outside the place counts only if it changed (the card's own
  // record is handed again whole on a drag, the same).
  const same = (k: string): boolean => JSON.stringify(was[k]) === JSON.stringify(now[k]);
  if (![...Object.keys(was), ...Object.keys(now)].every((k) => PLACE.has(k) || same(k))) return null;
  const n = (v: unknown, or: number): number => (typeof v === "number" ? v : or);
  if (typeof now["x"] !== "number" && typeof now["y"] !== "number") return null;
  return { id, from: { x: n(was["x"], at.x), y: n(was["y"], at.y) }, to: { x: n(now["x"], at.x), y: n(now["y"], at.y) } };
}

export type Mark = { kind: "x" } | { kind: "m"; move: OwnMove };

/** Within what two places are one (the board rounds to hundredths). */
const SLACK = 0.01;

export const samePt = (a: Pt, b: Pt): boolean => Math.abs(a.x - b.x) <= SLACK && Math.abs(a.y - b.y) <= SLACK;

const xs = (list: readonly Mark[]): number => list.reduce((n, m) => n + (m.kind === "x" ? 1 : 0), 0);

/** Drop the newest `n` board steps of `list` (Excalidraw took them itself:
 *  an undo that passed steps that changed nothing, a cleared history). */
function dropNewestX(list: Mark[], n: number): void {
  for (let i = list.length - 1; i >= 0 && n > 0; i--) {
    if (list[i]!.kind === "x") {
      list.splice(i, 1);
      n--;
    }
  }
}

export class UndoOrder {
  private readonly undos: Mark[] = [];
  private readonly redos: Mark[] = [];

  /** A move of this window's own, just taken: on top; nothing to redo now. */
  own(move: OwnMove): void {
    this.undos.push({ kind: "m", move });
    this.redos.length = 0;
  }

  /** The board's history as Excalidraw holds it now (its stacks' lengths):
   *  steps it recorded since go on top and end every redo; steps it lost
   *  go. Whether it recorded any. */
  sync(undoLen: number, redoLen: number): boolean {
    const u = xs(this.undos);
    let fresh = false;
    if (undoLen > u) {
      for (let i = u; i < undoLen; i++) this.undos.push({ kind: "x" });
      // A new step of the board: the moves taken back are not given again.
      this.redos.splice(0, this.redos.length, ...this.redos.filter((m) => m.kind === "x"));
      fresh = true;
    } else if (undoLen < u) dropNewestX(this.undos, u - undoLen);
    const r = xs(this.redos);
    if (redoLen < r) dropNewestX(this.redos, r - redoLen);
    else if (redoLen > r) for (let i = r; i < redoLen; i++) this.redos.push({ kind: "x" });
    return fresh;
  }

  /** A move put in the order as it was sent, refused by the room: it goes. */
  drop(seq: number): void {
    const i = this.undos.findIndex((m) => m.kind === "m" && m.move.seq === seq);
    if (i >= 0) this.undos.splice(i, 1);
  }

  /** The room landed this window's move of `id`, asked to `asked`, at `at`
   *  (a teleport): its entry ends there and its way back starts from the
   *  point. Whether an entry was found. */
  landed(id: string, asked: Pt, at: Pt): boolean {
    for (let i = this.undos.length - 1; i >= 0; i--) {
      const m = this.undos[i]!;
      if (m.kind !== "m" || m.move.id !== id) continue;
      if (m.move.via || !samePt(m.move.to, asked)) return false;
      this.undos[i] = { kind: "m", move: { ...m.move, to: at, via: asked } };
      return true;
    }
    return false;
  }

  /** The newest step to take back: a move whose token is not where this
   *  window left it (`valid` false) is dropped on the way. */
  nextUndo(valid: (m: OwnMove) => boolean): Mark | null {
    return take(this.undos, valid);
  }

  /** The newest step taken back, to give again: a move whose token is not
   *  where its undo left it is dropped. */
  nextRedo(valid: (m: OwnMove) => boolean): Mark | null {
    return take(this.redos, valid);
  }

  /** The newest step to take back, with the moves of its group (one press
   *  that moved several tokens): one step, newest first. */
  nextUndoGroup(valid: (m: OwnMove) => boolean): Mark[] {
    return takeGroup(this.undos, valid);
  }

  /** The newest step taken back, with the moves of its group, to give again. */
  nextRedoGroup(valid: (m: OwnMove) => boolean): Mark[] {
    return takeGroup(this.redos, valid);
  }

  /** A step taken back (done): it can be given again. */
  undone(mark: Mark): void {
    this.redos.push(mark);
  }

  /** A step given again (done): it can be taken back again. */
  redone(mark: Mark): void {
    this.undos.push(mark);
  }

  /** A move taken back and refused (a door shut since, the scene paused):
   *  it stays this window's last. */
  keptUndo(mark: Mark): void {
    this.undos.push(mark);
  }

  /** A redo refused: it stays to give again. */
  keptRedo(mark: Mark): void {
    this.redos.push(mark);
  }

  /** Whether a move of this window's own waits to be taken back, or given again. */
  ownUndo(): boolean {
    return this.undos.some((m) => m.kind === "m");
  }
  ownRedo(): boolean {
    return this.redos.some((m) => m.kind === "m");
  }
  /** Whether anything at all waits (a phone's bar: its button). */
  any(): { undo: boolean; redo: boolean } {
    return { undo: this.undos.length > 0, redo: this.redos.length > 0 };
  }
}

/** The newest mark of `list` and, if it is a move of a group, the moves of
 *  that group just under it (those whose token was moved since dropped). */
function takeGroup(list: Mark[], valid: (m: OwnMove) => boolean): Mark[] {
  const first = take(list, valid);
  if (!first) return [];
  const out = [first];
  const g = first.kind === "m" ? first.move.group : undefined;
  if (g === undefined) return out;
  for (;;) {
    const m = list[list.length - 1];
    if (!m || m.kind !== "m" || m.move.group !== g) return out;
    list.pop();
    if (valid(m.move)) out.push(m);
  }
}

function take(list: Mark[], valid: (m: OwnMove) => boolean): Mark | null {
  for (;;) {
    const m = list.pop();
    if (!m) return null;
    if (m.kind === "x" || valid(m.move)) return m;
  }
}
