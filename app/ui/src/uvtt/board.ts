// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A Universal VTT map as a board (ADR 0121 item 7, step T9): one scene, a
// group the size of the picture, its grid on the file's squares, the
// picture as the scene's map card and the walls and doors in the scene's
// own `verso.scene.walls`, in the editor's format. Pure.

import { type Wall, wallsData } from "../board/walls";
import { sceneFor } from "../watabou/scenes";
import type { Uvtt } from "./read";

export const SCENE_ID = "uv-scene";
export const MAP_ID = "uv-map";

const r2 = (n: number): number => Math.round(n * 100) / 100;

/** The walls of the file, in board units from the picture's corner: the
 *  sight lines as walls, each portal as a door that starts shut or open as
 *  the file says. Ids in order (the same file gives the same board). */
export function uvttWalls(u: Uvtt): Wall[] {
  const out: Wall[] = [];
  let n = 0;
  const line = (s: readonly number[]): Wall["line"] => [r2(s[0]! * u.cell), r2(s[1]! * u.cell), r2(s[2]! * u.cell), r2(s[3]! * u.cell)];
  for (const s of u.segments) out.push({ id: (++n).toString(36), line: line(s), blocks: "sight+light", door: null });
  for (const p of u.portals) out.push({ id: (++n).toString(36), line: line(p.line), blocks: "sight+light", door: { open: !p.closed, locked: false, secret: false } });
  return out;
}

/** The board: the scene's group and the map card inside it. `path` is the
 *  picture's file (never its bytes: 0063), `hash` the picture's hash for
 *  the scene's anchor. */
export function uvttBoard(u: Uvtt, title: string, path: string, hash: string | null, lang: string): { nodes: Record<string, unknown>[]; edges: never[] } {
  const box = { x: 0, y: 0, width: Math.round(u.squares[0] * u.cell), height: Math.round(u.squares[1] * u.cell) };
  const walls = wallsData({ list: uvttWalls(u), foreign: [], rest: {} });
  const scene = { ...sceneFor(lang, box, u.cell, [0, 0], { id: MAP_ID, box }, hash), ...(walls ? { walls } : {}) };
  return {
    nodes: [
      { id: SCENE_ID, type: "group", ...(title ? { label: title } : {}), ...box, verso: { scene } },
      { id: MAP_ID, type: "file", file: path, ...box, verso: { map: true, locked: true } },
    ],
    edges: [],
  };
}
