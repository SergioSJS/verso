// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The board's scenes as a move is judged on them: each with its walls, its
// teleport points and its cell (moveJudge.ts, teleports.ts), read once.

import { type El, nodeData } from "./model";
import { type JudgeScene, judgeScene } from "./moveJudge";
import { type TpScene, cellOf, pointsOf } from "./teleports";

type Played = JudgeScene & TpScene;

/** Each scene read once per record and box (its walls and points). */
const read = new WeakMap<object, { at: string; scene: Played }>();

/** The board's scenes as the judge and the teleports read them. */
export function scenesOf(all: readonly El[]): Played[] {
  const out: Played[] = [];
  for (const e of all) {
    if (e.isDeleted) continue;
    const verso = (nodeData(e) as { verso?: unknown } | null)?.verso;
    const sc = verso && typeof verso === "object" ? (verso as Record<string, unknown>)["scene"] : undefined;
    if (!sc || typeof sc !== "object") continue;
    const at = `${e.id} ${e.x} ${e.y} ${e.width} ${e.height}`;
    const kept = read.get(sc);
    if (kept?.at === at) {
      out.push(kept.scene);
      continue;
    }
    const scene = { ...judgeScene(e.id, e.x, e.y, e.width, e.height, sc), points: pointsOf(sc, e.x, e.y), cell: cellOf(sc, e.x, e.y) };
    read.set(sc, { at, scene });
    out.push(scene);
  }
  return out;
}
