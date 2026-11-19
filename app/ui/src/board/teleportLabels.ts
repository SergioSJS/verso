// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The game master's teleport labels laid out (ADR 0121 item 21; the polish
// round of 2026-11-19: two stairs near each other in the Cripta drew their
// scene names over each other). Pure, in screen pixels, no canvas: each
// name goes right of its point (past a token standing on it), else left of
// it, else a row up or down on either side, else under every name already
// placed. Two names never cover each other; a name keeps off the other
// points' discs where there is room. Laid out top to bottom, then left to
// right, so the order the points come in changes nothing.

/** A label to place: its point's centre (`x`, `y`), its size, and how far
 *  its near edge stands from the point (`labelAt` in teleportDraw.ts). */
export type LabelIn = { x: number; y: number; w: number; h: number; off: number };
export type LabelBox = { x: number; y: number; w: number; h: number };
/** A label placed: its box, and whether it left its point's row (then a
 *  thin line joins it to the point). */
export type Placed = LabelBox & { shifted: boolean };

/** How many rows up or down a label is tried before it goes under all. */
const ROWS = 6;

const hits = (a: LabelBox, b: LabelBox, gap: number): boolean => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** Where each label goes, in the order given: never over another label,
 *  off every box of `avoid` (the discs) when some place allows it. */
export function placeLabels(labels: readonly LabelIn[], avoid: readonly LabelBox[] = [], gap = 2): Placed[] {
  const order = labels.map((_, i) => i).sort((a, b) => labels[a]!.y - labels[b]!.y || labels[a]!.x - labels[b]!.x || a - b);
  const out: Placed[] = new Array<Placed>(labels.length);
  const done: LabelBox[] = [];
  for (const i of order) {
    const l = labels[i]!;
    const right = l.x + l.off;
    const left = l.x - l.off - l.w;
    const top = l.y - l.h / 2;
    const step = l.h + gap;
    const tries: Placed[] = [
      { x: right, y: top, w: l.w, h: l.h, shifted: false },
      { x: left, y: top, w: l.w, h: l.h, shifted: false },
    ];
    for (let k = 1; k <= ROWS; k++) {
      for (const x of [right, left]) {
        tries.push({ x, y: top + k * step, w: l.w, h: l.h, shifted: true });
        tries.push({ x, y: top - k * step, w: l.w, h: l.h, shifted: true });
      }
    }
    const free = (b: LabelBox): boolean => !done.some((d) => hits(b, d, gap));
    let pick = tries.find((b) => free(b) && !avoid.some((d) => hits(b, d, gap))) ?? tries.find(free);
    if (!pick) {
      // Under every label placed: nothing can be there.
      const low = Math.max(...done.map((d) => d.y + d.h));
      pick = { x: right, y: low + gap * 2, w: l.w, h: l.h, shifted: true };
    }
    out[i] = pick;
    done.push(pick);
  }
  return out;
}
