// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The map picture's guard, the parts with no DOM (mapPicture.tsx; ADR 0121
// item 9, the gate of 2026-11-18, B1): which scenes' pictures to keep from
// the players, which of them they can still read, and which scenes were
// just given vision.

import { isHidden } from "./hidden";
import { type El, nodeData } from "./model";

type Box = { x: number; y: number; width: number; height: number };

/** The scenes the players are served: not one hidden by its own mark, nor
 *  one that lies whole in a hidden group (the server's rule,
 *  `secret_scene.rs` `SecretBoxes`). */
export function shownScenes<T extends { id: string; box: Box }>(scenes: readonly T[], els: readonly El[]): T[] {
  const shut = els.filter((e) => e.type === "frame" && !e.isDeleted && nodeData(e) !== null && isHidden(e));
  const ids = new Set(shut.map((e) => e.id));
  const inside = (b: Box, g: Box): boolean => b.x >= g.x && b.y >= g.y && b.x + b.width <= g.x + g.width && b.y + b.height <= g.y + g.height;
  return scenes.filter((s) => !ids.has(s.id) && !shut.some((g) => inside(s.box, g)));
}

/** A scene whose map picture the players must not open: its pictures. */
export type Guarded = { id: string; name: string; paths: readonly string[] };

/** The scenes to guard: those with vision or fog (`covers`) and a map
 *  picture; with their players' picture (Watabou's two, `players`). */
export function guardedOf(scenes: readonly { id: string; name: string; map: { file: string } | null }[], covers: (id: string) => boolean, players: (id: string) => string | null): Guarded[] {
  const out: Guarded[] = [];
  for (const s of scenes) {
    if (!s.map || !covers(s.id)) continue;
    const p = players(s.id);
    out.push({ id: s.id, name: s.name, paths: p && p !== s.map.file ? [s.map.file, p] : [s.map.file] });
  }
  return out;
}

/** The guarded scenes some picture of which the players can still read, as
 *  far as the answers in `hidden` know (an unknown path is not counted). */
export function readableOf(guarded: readonly Guarded[], hidden: ReadonlyMap<string, boolean>): Guarded[] {
  return guarded.filter((g) => g.paths.some((p) => hidden.get(p) === false));
}

/** The scenes with a map that nothing says what the players may see of: no
 *  vision, no fog (`covers`), no players' picture. Their map is the picture
 *  as its access says: hidden, the players have none of it. */
export function plainOf(scenes: readonly { id: string; name: string; map: { file: string } | null }[], covers: (id: string) => boolean, players: (id: string) => string | null): Guarded[] {
  return scenes.flatMap((s) => (s.map && !covers(s.id) && !players(s.id) ? [{ id: s.id, name: s.name, paths: [s.map.file] }] : []));
}

/** Those whose picture is known to be hidden from the players. */
export function unshownOf(plain: readonly Guarded[], hidden: ReadonlyMap<string, boolean>): Guarded[] {
  return plain.filter((g) => g.paths.every((p) => hidden.get(p) === true));
}

/** The scenes given vision since `before`: with vision now, and there
 *  before without it. A scene new to the board (the board just read, a
 *  scene just made) is not one: nothing was turned on. */
export function turnedOn(before: { scenes: ReadonlySet<string>; vision: ReadonlySet<string> } | null, now: ReadonlySet<string>): string[] {
  return before ? [...now].filter((id) => before.scenes.has(id) && !before.vision.has(id)) : [];
}
