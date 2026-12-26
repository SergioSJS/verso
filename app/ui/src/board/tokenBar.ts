// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's bars (ADR 0121 item 4, Q12; step T4): the note's trackers
// (ADR 0099 item 5) — the `tracker` blocks of its first statblock's layout,
// the first one unless the game master chose another (token.ts
// `barChoice`, 2026-11-18) — read from the note's text as whoever sees
// the note reads it, and the one value a click writes, planned as the
// tracker plans it (only that value replaced in the block's YAML,
// `planValueEdit`). Nothing here reads or writes a file: the window
// does, with the concurrency check of invariant 11 (`BoardHost.tokens.write`).

import type { Block, TrackerBlock } from "../statblock/model";
import { planValueEdit, statblockFences } from "../statblock/edit";
import { layoutNamed, readSheet } from "../statblock/sheet";
import { resolveLayout } from "../statblock/store";
import { readTracker, trackerLabel } from "../statblock/tracker";
import { type NoteBar } from "./token";

/** Every tracker of a layout's blocks, depth first, each key once. */
function trackersOf(blocks: readonly Block[], out: TrackerBlock[] = []): TrackerBlock[] {
  for (const b of blocks) {
    if (b.type === "tracker") {
      if (!out.some((x) => x.current === b.current)) out.push(b);
      continue;
    }
    const inner: Block[] = "nested" in b && Array.isArray(b.nested) ? b.nested : "branches" in b && Array.isArray(b.branches) ? b.branches.flatMap((x) => x.nested) : [];
    trackersOf(inner, out);
  }
  return out;
}

/** Every tracker of the note's first statblock, in its layout's order (the
 *  token's settings list them: "Barra: [PV ▾]"); none when it has no
 *  statblock or no tracker, or its block does not read. A tracker with a
 *  current value and no maximum is a bar the game master reads and steps
 *  (`noMax`: the players are served no coarse state of it; decided
 *  2026-12-06); one with neither is none. */
export function noteBars(text: string): NoteBar[] {
  const fence = statblockFences(text)[0];
  if (!fence) return [];
  const read = readSheet(fence.text);
  if (!read.ok) return [];
  return trackersOf(resolveLayout(layoutNamed(read.sheet)).stored.layout.blocks).flatMap((block) => {
    const t = readTracker(block, read.sheet);
    return t.noMax && t.unset ? [] : [{ current: t.current, max: t.max, label: trackerLabel(block, read.sheet) || block.current, key: block.current, bad: t.bad, noMax: t.noMax }];
  });
}

/** The tracker a token's bar shows: the one of `key`, none for `null`, the
 *  note's first when `key` is absent (ADR 0121 item 4: "the note's first
 *  tracker"). A key the note no longer has shows none (never another). */
export function noteBar(text: string, key?: string | null): NoteBar | null {
  if (key === null) return null;
  const all = noteBars(text);
  return (key === undefined ? all[0] : all.find((b) => b.key === key)) ?? null;
}

/** The note's text with the tracker of `key` (its first, absent) set to
 *  `next` (bounded by the tracker's maximum), only that value changed; null
 *  when it cannot be written alone (the YAML's shape), or nothing would
 *  change. */
export function withBar(text: string, next: number, key?: string): string | null {
  const fence = statblockFences(text)[0];
  const bar = noteBar(text, key);
  if (!fence || !bar) return null;
  const value = Math.max(0, Math.min(bar.max, Math.round(next)));
  if (value === bar.current && !bar.bad) return null;
  const plan = planValueEdit(fence.text, bar.key, value);
  if ("why" in plan) return null;
  const at = fence.from;
  return text.slice(0, at + plan.from) + plan.insert + text.slice(at + plan.to);
}
