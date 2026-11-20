// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A selection of tokens alone is marked by their square boxes round their
// cells (token.css; the maintainer's rule of 2026-11-19): Excalidraw's own
// selection box is not drawn round it, so there is one box, ours. Its box
// takes its colour from `--color-selection` on its root, read at each draw
// of its canvas; set here from the board's `onChange`, in the commit whose
// effects draw that canvas.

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
  if ((shown.get(root) ?? false) === alone) return;
  shown.set(root, alone);
  if (alone) root.style.setProperty("--color-selection", "transparent");
  else root.style.removeProperty("--color-selection");
}
