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

/** Excalidraw's box on `root` hidden while the selection is tokens alone. */
export function markTokenSelection(root: HTMLElement | null | undefined, ids: readonly string[], byId: ReadonlyMap<string, El>): void {
  if (!root) return;
  const alone = tokensAlone(ids, byId);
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
