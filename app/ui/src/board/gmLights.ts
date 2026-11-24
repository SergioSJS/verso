// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The lights of a board as the game master's window holds them (he is
// served the file whole): drawn by `useLightGlow.ts`. What a player is
// served of them (`verso.scene.glow`) and his masks' round edges are the
// core's alone (`table_sight_view` answers the glow, 2026-11-24): no rule of
// what a light lights is worked out here. Pure: numbers in, segments out.

import type { DoorPlay } from "../bindings";
import { type BoardLight, boardLights, carriedOf } from "./lights";
import type { Seg } from "./lightSweep";
import type { El } from "./model";
import type { Box, Scene } from "./scene";
import { tokensOf } from "./token";
import { withPlay, wallsOf } from "./walls";

export type LightSrc = { id: string; name: string; box: Box; scene: Scene };
/** A light of the board: a scene's own or one a token carries. */
export type HeldLight = Pick<BoardLight, "id" | "scene" | "x" | "y" | "bright" | "dim" | "color" | "angle" | "facing" | "flicker">;

export const inBox = (b: Box, x: number, y: number): boolean => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;

/** The walls of a scene that stop light, on the board, doors as played. */
export function segsOf(s: LightSrc, doors: ReadonlyMap<string, DoorPlay>): Seg[] {
  const mine = new Map<string, { open: boolean; locked: boolean }>();
  for (const d of doors.values()) if (d.scene === s.id) mine.set(d.wall, d);
  const out: Seg[] = [];
  for (const w of withPlay(wallsOf(s.scene.rest["walls"]), mine).list) {
    if (w.blocks !== "sight+light" && w.blocks !== "light") continue;
    if (w.door?.open) continue;
    const [a, b, c, d] = w.line;
    out.push([s.box.x + a, s.box.y + b, s.box.x + c, s.box.y + d]);
  }
  return out;
}

/** Every light of the board: the scenes' own, and the tokens' carried ones,
 *  each in the smallest scene its token's centre lies in. */
export function heldLights(all: readonly LightSrc[], els: readonly El[]): HeldLight[] {
  const carried = tokensOf(els as El[]).flatMap(({ el, token }): HeldLight[] => {
    const c = carriedOf(token);
    if (!c) return [];
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const home = all.filter((s) => inBox(s.box, cx, cy)).sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)[0];
    const v = token.rest["vision"] as Record<string, unknown> | undefined;
    const facing = typeof v?.["facing"] === "number" && Number.isFinite(v["facing"]) ? v["facing"] : 0;
    return home ? [{ id: `tk:${el.id}`, scene: home.id, x: cx, y: cy, ...c, facing }] : [];
  });
  return [...boardLights(all), ...carried];
}
