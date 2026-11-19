// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where the board's corner island goes, decided so that it can never loop
// (the triage of 2026-11-19, items 1 and 7). The names beside the icons
// folded and unfolded at every frame: a fold changed the island's width,
// the island's resize measured again, and a prediction 16 px short said
// "fits" folded and "does not fit" unfolded. Now the island is icons only
// and its one decision, top row or footer, is taken from measured widths,
// with a margin to come back, and at most once for one size of the board.

/** How much wider than the island the top row must be before an island in
 *  the footer comes back up, in px: what a measurement can be off by, and
 *  more. */
export const TOOLS_MARGIN = 24;

/** Whether the island goes to the footer: it goes when the row (`room`) is
 *  narrower than the island measured on it, and comes back only once the
 *  row has the island's width and the margin. */
export function toolsBelow(was: boolean, room: number, island: number): boolean {
  return was ? room < island + TOOLS_MARGIN : room < island;
}

/** At most one change of the decision for one `key`: what a real resize or
 *  another set of tools changes (the board's width, the toolbar's, the
 *  island's buttons) and the decision itself does not. A change that would
 *  undo the one just made for the same key is the decision's own echo (the
 *  island moved, measured again) and is refused. */
export class FoldLatch {
  private key = "";
  private changed = false;
  settle(key: string, was: boolean, wanted: boolean): boolean {
    if (key !== this.key) {
      this.key = key;
      this.changed = false;
    }
    if (wanted === was || this.changed) return was;
    this.changed = true;
    return wanted;
  }
}
