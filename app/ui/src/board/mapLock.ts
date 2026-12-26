// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's map lock (the maintainer, 2026-11-20, ADR 0124 fork 1): the
// game master's explicit switch per scene, *Travar mapa* / *Destravar
// mapa*, in the scene chip's menu and the scene's settings. Locked — the
// default, a scene that says nothing — nobody moves or resizes the scene's
// map card. Unlocked, who runs the scene drags it or pulls a handle (in
// Desenho, where the board's cards are pressed) and everything of the
// scene follows it (useMapFollow.ts, sceneFollow.ts).
//
// Kept in the scene's record, `verso.scene.mapLock: "off"` when unlocked
// (absent is locked, as `annotate`'s absent is on): the board's state, the
// same for every window, never a mode's (a mode is one window's and locks
// nothing for anyone else). Not served to a player (`canvas_scene`'s
// allowlist leaves it out): she never moves a map, which the server
// already refuses, so nothing of it needs the server's judgement.

import { type Scene } from "./scene";

export const MAP_LOCK = "mapLock";

/** The one value written: the map unlocked. */
export const UNLOCKED = "off";

/** Whether a scene's map is locked: absent (or anything but `"off"`) is. */
export function mapLocked(scene: Scene): boolean {
  return scene.rest[MAP_LOCK] !== UNLOCKED;
}

/** The scene with its map locked or unlocked; nothing else changed. */
export function withMapLock(scene: Scene, locked: boolean): Scene {
  const rest = { ...scene.rest };
  if (locked) delete rest[MAP_LOCK];
  else rest[MAP_LOCK] = UNLOCKED;
  return { ...scene, rest };
}
