// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Scenes that left the board between two looks at it (tokenGone.tsx): their
// names, and every element that went in the same change, which is what
// putting them back puts back. Pure.

import { type El, nodeData } from "./model";
import { sceneOf } from "./scene";

export function scenesGone(before: readonly El[], now: readonly El[], lang: string): { ids: string[]; names: string[] } | null {
  const gone = now.filter((e) => e.isDeleted);
  // Nothing to look for in the board as it was, most of the time.
  const frames = new Set(gone.filter((e) => e.type === "frame").map((e) => e.id));
  if (frames.size === 0) return null;
  const stood = new Map(before.filter((e) => !e.isDeleted).map((e) => [e.id, e] as const));
  const names: string[] = [];
  for (const id of frames) {
    const was = stood.get(id);
    const node = was && nodeData(was);
    if (!was || !node || !sceneOf(node, lang)) continue;
    names.push(typeof was["name"] === "string" && was["name"] !== "" ? was["name"] : (node.label ?? ""));
  }
  if (names.length === 0) return null;
  return { ids: gone.filter((e) => stood.has(e.id)).map((e) => e.id), names };
}
