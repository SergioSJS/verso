// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// An import's walls as its scene's own `verso.scene.walls` (ADR 0121 item 7,
// T8; the amendment to ADR 0120 item 3 that item 7 records): the walls and
// doors the generator drew, in the format the wall editor reads, relative to
// the scene's corner. The import's own record (the top-level `verso.walls`,
// with the generator's numbers, the windows and the turned picture's matrix)
// is kept as it was and nothing reads it; these are the walls the game master
// edits. Pure.

import type { Box } from "../board/scene";
import { type Wall, fromWatabou, wallsData } from "../board/walls";

type Seg = [number, number, number, number];

const data = (list: Wall[]): Record<string, unknown> | null => wallsData({ list, foreign: [], rest: {} });

/** A one-page dungeon's walls (`lines` and `doors`, the generator's numbers),
 *  in the board's pixels, for the scene whose corner is `corner`. Null when
 *  there are none. */
export function dungeonSceneWalls(walls: { lines: Seg[]; doors: { line: Seg; type: number }[] }, corner: [number, number]): Record<string, unknown> | null {
  return data(fromWatabou(walls, corner));
}

/** The generator's door number a house's door is read as: a door and the
 *  entrance shut, a doorway and an opening open (`fromWatabou`'s own). */
const HOUSE_TYPE: Record<string, number> = { door: 1, entrance: 1, doorway: 2, opening: 0 };

/** One floor of a house: the walls inside the floor's frame, and the doors
 *  of its level. The windows' stretches stay walls (they are in `lines` too)
 *  until sight through them is a step's own. */
export function floorSceneWalls(walls: { lines: Seg[]; doors: { line: Seg; kind: string; level: number }[] }, level: number, frame: Box): Record<string, unknown> | null {
  const eps = 0.5;
  const inside = (x: number, y: number): boolean => x >= frame.x - eps && x <= frame.x + frame.width + eps && y >= frame.y - eps && y <= frame.y + frame.height + eps;
  const raw = {
    lines: walls.lines.filter((s) => inside(s[0], s[1]) && inside(s[2], s[3])),
    doors: walls.doors.filter((d) => d.level === level).map((d) => ({ line: d.line, type: HOUSE_TYPE[d.kind] ?? 0 })),
  };
  return data(fromWatabou(raw, [frame.x, frame.y]));
}
