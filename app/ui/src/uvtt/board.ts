// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A Universal VTT map as a board (ADR 0121 item 7, step T9): one scene, a
// group the size of the picture, its grid on the file's squares, the
// picture as the scene's map card and the walls and doors in the scene's
// own `verso.scene.walls`, in the editor's format. Pure.

import { defaultGrid } from "../board/scene";
import { type Wall, wallsData } from "../board/walls";
import { type Scale, sceneFor } from "../watabou/scenes";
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

/** The file's lights as the scene's (`verso.scene.lights`, lights.ts's
 *  record; ADR 0121 item 11, DECIDED 2026-11-21): the place in board units
 *  from the picture's corner (as the walls), the dim radius the file's
 *  range in the grid's units (`distance` a square), the bright radius half
 *  of it (a Verso torch's share, *chosen in the code*), the file's colour
 *  and its intensity kept when it gives one. Ids in order. */
export function uvttLights(u: Uvtt, distance: number): Record<string, unknown>[] {
  return u.lights.map((l, i) => ({
    id: `uv-l${i + 1}`,
    x: r2(l.at[0] * u.cell),
    y: r2(l.at[1] * u.cell),
    bright: r2((l.range * distance) / 2),
    dim: r2(l.range * distance),
    ...(l.color ? { color: l.color } : {}),
    ...(l.intensity !== null ? { intensity: r2(l.intensity) } : {}),
  }));
}

/** What a square is worth when the person does not say: the language's
 *  usual (1,5 m in Portuguese, 5 ft in English). */
export function uvttScale(lang: string): Scale {
  const g = defaultGrid(lang, "square");
  return { distance: g.distance, unit: g.unit };
}

/** The board: the scene's group and the map card inside it. `path` is the
 *  picture's file (never its bytes: 0063), `hash` the picture's hash for
 *  the scene's anchor. `scale`: what a square is worth, as the import
 *  dialog asked (the file gives pixels a square, never a distance:
 *  2026-11-26); the grid and the lights are sized in it. */
export function uvttBoard(u: Uvtt, title: string, path: string, hash: string | null, lang: string, scale: Scale = uvttScale(lang)): { nodes: Record<string, unknown>[]; edges: never[] } {
  const box = { x: 0, y: 0, width: Math.round(u.squares[0] * u.cell), height: Math.round(u.squares[1] * u.cell) };
  const walls = wallsData({ list: uvttWalls(u), foreign: [], rest: {} });
  const lights = uvttLights(u, scale.distance);
  const scene = { ...sceneFor(lang, box, u.cell, [0, 0], { id: MAP_ID, box }, hash, scale), ...(walls ? { walls } : {}), ...(lights.length > 0 ? { lights } : {}) };
  return {
    nodes: [
      { id: SCENE_ID, type: "group", ...(title ? { label: title } : {}), ...box, verso: { scene } },
      { id: MAP_ID, type: "file", file: path, ...box, verso: { map: true, locked: true } },
    ],
    edges: [],
  };
}
