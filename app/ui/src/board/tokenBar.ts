// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's bar (ADR 0121 item 4, Q12; step T4): the note's first tracker
// (ADR 0099 item 5) — the first `tracker` block of its first statblock's
// layout — read from the note's text as whoever sees the note reads it, and
// the one value a click writes, planned as the tracker plans it (only that
// value replaced in the block's YAML, `planValueEdit`). Nothing here reads
// or writes a file: the window does, with the concurrency check of
// invariant 11 (`BoardHost.tokens.write`).

import type { Block, TrackerBlock } from "../statblock/model";
import { planValueEdit, statblockFences } from "../statblock/edit";
import { layoutNamed, readSheet } from "../statblock/sheet";
import { resolveLayout } from "../statblock/store";
import { readTracker, trackerLabel } from "../statblock/tracker";
import { type NoteBar } from "./token";

/** The first tracker of a layout's blocks, depth first. */
function firstTracker(blocks: readonly Block[]): TrackerBlock | null {
  for (const b of blocks) {
    if (b.type === "tracker") return b;
    const inner: Block[] = "nested" in b && Array.isArray(b.nested) ? b.nested : "branches" in b && Array.isArray(b.branches) ? b.branches.flatMap((x) => x.nested) : [];
    const found = firstTracker(inner);
    if (found) return found;
  }
  return null;
}

/** The note's first tracker, or null (no statblock, no tracker in its
 *  layout, a block that does not read). */
export function noteBar(text: string): NoteBar | null {
  const fence = statblockFences(text)[0];
  if (!fence) return null;
  const read = readSheet(fence.text);
  if (!read.ok) return null;
  const block = firstTracker(resolveLayout(layoutNamed(read.sheet)).stored.layout.blocks);
  if (!block) return null;
  const t = readTracker(block, read.sheet);
  return { current: t.current, max: t.max, label: trackerLabel(block, read.sheet) || block.current, key: block.current, bad: t.bad };
}

/** The note's text with its first tracker set to `next` (bounded by the
 *  tracker's maximum), only that value changed; null when it cannot be
 *  written alone (the YAML's shape), or nothing would change. */
export function withBar(text: string, next: number): string | null {
  const fence = statblockFences(text)[0];
  const bar = noteBar(text);
  if (!fence || !bar) return null;
  const value = Math.max(0, Math.min(bar.max, Math.round(next)));
  if (value === bar.current && !bar.bad) return null;
  const plan = planValueEdit(fence.text, bar.key, value);
  if ("why" in plan) return null;
  const at = fence.from;
  return text.slice(0, at + plan.from) + plan.insert + text.slice(at + plan.to);
}
