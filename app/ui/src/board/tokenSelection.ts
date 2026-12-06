// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A selection of tokens alone is marked by their square boxes round their
// cells (token.css; the maintainer's rule of 2026-11-19): Excalidraw's own
// selection box is not drawn round it, so there is one box, ours. Its box
// takes its colour from `--color-selection` on its root, read at each draw
// of its canvas; set here from the board's `onChange`, in the commit whose
// effects draw that canvas. Nor its handles (below).

import { type El, nodeData } from "./model";
import { isToken } from "./token";

const shown = new WeakMap<HTMLElement, boolean>();

/** Whether `ids` are tokens alone (`byId`: the board's cards). */
export function tokensAlone(ids: readonly string[], byId: ReadonlyMap<string, El>): boolean {
  return (
    ids.length > 0 &&
    ids.every((id) => {
      const e = byId.get(id);
      return e !== undefined && isToken(nodeData(e));
    })
  );
}

/** A selection that holds tokens and other things without its tokens:
 *  they stay behind when the rest is dragged or nudged (a token moves as a
 *  token, by itself, with its move's order and refit; Atlas bug hunt
 *  2026-12-03). Null when it holds no token, or tokens alone. */
export function withoutTokens(ids: readonly string[], byId: ReadonlyMap<string, El>): string[] | null {
  const kept = ids.filter((id) => {
    const e = byId.get(id);
    return !(e !== undefined && isToken(nodeData(e)));
  });
  return kept.length === ids.length || kept.length === 0 ? null : kept;
}

/** The selected element Excalidraw is told it crops (tokenGuard.ts: no
 *  handles drawn, no resize or rotation started): the one selected if it
 *  takes none, and of several, the first that takes none, so two tokens,
 *  or a token with a drawing, are never resized or rotated by a handle
 *  that is not drawn (Atlas bug hunt 2026-12-03). Null: handles as usual. */
export function cropOf(ids: readonly string[], byId: ReadonlyMap<string, El>, takesNone: (e: El) => boolean): string | null {
  for (const id of ids) {
    const e = byId.get(id);
    if (e && takesNone(e)) return id;
  }
  return null;
}

/** The board's elements by id, and its frames. */
export type BoardIndex = { byId: ReadonlyMap<string, El>; frames: readonly El[] };
const indexes = new WeakMap<readonly El[], BoardIndex>();

/** The index of the board's list of elements, made once per list:
 *  Excalidraw hands the same list until an element is added, removed or
 *  replaced, and moves what is dragged in place, so the guard's every
 *  change of a drag reads it without walking the board again (the fix
 *  round of 2026-12-06: a Map of the whole board, and a walk of it for
 *  each selected picture, on every pointer move). */
export function boardIndex(all: readonly El[]): BoardIndex {
  let ix = indexes.get(all);
  if (!ix) {
    const byId = new Map<string, El>();
    const frames: El[] = [];
    for (const e of all) {
      byId.set(e.id, e);
      if (e.type === "frame" && !e.isDeleted) frames.push(e);
    }
    ix = { byId, frames };
    indexes.set(all, ix);
  }
  return ix;
}

/** `cropOf` over the board's index (`boardIndex`): `takesNone` is given
 *  the board's frames, so a picture asks only them whether it lies in a
 *  scene. Work that follows the selection once the list is indexed. */
export function cropIn(ids: readonly string[], all: readonly El[], takesNone: (e: El, frames: readonly El[]) => boolean): string | null {
  if (ids.length === 0) return null;
  const ix = boardIndex(all);
  return cropOf(ids, ix.byId, (e) => takesNone(e, ix.frames));
}

/** What is selected of the elements `els` just put on the board (a drop, a
 *  paste of a file, a picked picture): all of them, but in a mode of the
 *  rail where Excalidraw is off (`off`: Tokens, Medir, Notas…; ADR 0124)
 *  only the tokens among them. A picture dropped in Tokens mode arrived
 *  selected, with Excalidraw's handles and its panel of properties (the
 *  real-server round of 2026-11-20, F14); a token keeps its square box. */
export function newSelection(els: readonly El[], off: boolean): Record<string, true> {
  return Object.fromEntries(els.filter((e) => !off || isToken(nodeData(e))).map((e) => [e.id, true] as const));
}

/** The tokens held (dragged) on each board, and who hears of them: the
 *  card layer draws a held token over the scene's walls and sight
 *  (cards.tsx; the gate of 2026-11-19 (d): a token dragged across a wall
 *  was drawn under its line and under the sight's shade). */
const held = new WeakMap<HTMLElement, readonly string[]>();
const hearers = new WeakMap<HTMLElement, Set<() => void>>();
const NONE: readonly string[] = [];
export function heldTokens(root: HTMLElement | null): readonly string[] {
  return (root && held.get(root)) ?? NONE;
}
export function hearHeld(root: HTMLElement, run: () => void): () => void {
  let set = hearers.get(root);
  if (!set) hearers.set(root, (set = new Set()));
  set.add(run);
  return () => set.delete(run);
}

/** Excalidraw's box on `root` hidden while the selection is tokens alone;
 *  `dragging`: the selection is being dragged. */
export function markTokenSelection(root: HTMLElement | null | undefined, ids: readonly string[], byId: ReadonlyMap<string, El>, dragging = false): void {
  if (!root) return;
  const alone = tokensAlone(ids, byId);
  const now = alone && dragging ? ids : NONE;
  const was = heldTokens(root);
  if (now.length !== was.length || now.some((id, i) => id !== was[i])) {
    held.set(root, now);
    for (const run of hearers.get(root) ?? []) run();
  }
  quietHandles(root);
  if ((shown.get(root) ?? false) === alone) return;
  shown.set(root, alone);
  if (alone) root.style.setProperty("--color-selection", "transparent");
  else root.style.removeProperty("--color-selection");
}

// Its handles too (the gate of 2026-11-19 (d), I-E: two tokens selected
// showed Excalidraw's four square resize handles and its round rotate
// handle; tokens are not resized or rotated by hand). Excalidraw draws a
// handle filled white and stroked in the selection's colour, which has no
// prop to hide it: on its selection layer (the interactive canvas) a fill
// made while the stroke is that transparent colour is not drawn. Nothing
// else Excalidraw draws there fills under a transparent stroke (the boxes
// are strokes; the others' cursors and selections are in their colours).
const quieted = new WeakSet<CanvasRenderingContext2D>();
const CLEAR = /^(transparent|rgba\(0, ?0, ?0, ?0\))$/;
function quietHandles(root: HTMLElement): void {
  const canvas = typeof root.querySelector === "function" ? root.querySelector<HTMLCanvasElement>("canvas.excalidraw__canvas.interactive") : null;
  const ctx = canvas?.getContext("2d");
  if (!ctx || quieted.has(ctx)) return;
  quieted.add(ctx);
  const fill = ctx.fill.bind(ctx) as (...a: unknown[]) => void;
  ctx.fill = function (this: CanvasRenderingContext2D, ...a: unknown[]): void {
    if (shown.get(root) === true && typeof ctx.strokeStyle === "string" && CLEAR.test(ctx.strokeStyle)) return;
    fill(...a);
  } as CanvasRenderingContext2D["fill"];
}
