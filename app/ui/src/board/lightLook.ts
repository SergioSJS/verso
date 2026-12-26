// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// How a scene's light looks, set per scene in its settings (ADR 0121 item
// 11, DECIDED 2026-11-21 by the maintainer):
//
// - **the darkness's tone**: one control, the players' darkness at *Escuro*
//   (`verso.scene.darkness`, a number from 0 to 1; absent, the default
//   0.86). Penumbra and the game master's translucent tones follow it in
//   proportion (*chosen in the code*, the simpler of the two forks the
//   maintainer offered: one control, not two): at the defaults the players'
//   0.42 dim and 0.86 dark, the game master's 0.20 and 0.46. Not secret (the
//   level is not, B of 2026-11-20): the core serves it as a number
//   (`canvas_scene::DARKNESS`), so her window draws the tone he set;
// - **each light in its own colour** (`verso.scene.hues: true`; off by
//   default): a player's glow is warm unless he turns this on; on, the
//   server serves her lit squares by their nearest light's colour
//   (`board_light::HUES`), never the light. The switch is his alone (not a
//   public key).
//
// Pure: the model, no DOM.

import { type Scene } from "./scene";

/** The key in the scene's record. */
export const DARKNESS_KEY = "darkness";
/** The players' darkness at Escuro by default. */
export const DARK_DEFAULT = 0.86;
/** The tones at the defaults, by gloom (0 day, 1 dim, 2 dark): a player's,
 *  and the game master's (translucent: he sees all). */
export const TONES = { player: [0, 0.42, 0.86], gm: [0, 0.2, 0.46] } as const;
/** The lightest and darkest a scene's darkness may be set to. */
export const DARK_MIN = 0.2;
export const DARK_MAX = 1;

/** The key of the switch *each light in its own colour*. */
export const HUES_KEY = "hues";

/** Whether a scene shows its lights to players in their own colours. */
export const huesOf = (rest: Record<string, unknown>): boolean => rest[HUES_KEY] === true;

/** The scene with its switch set: off leaves the key out. */
export function withHues(scene: Scene, on: boolean): Scene {
  const rest = { ...scene.rest };
  if (on) rest[HUES_KEY] = true;
  else delete rest[HUES_KEY];
  return { ...scene, rest };
}

/** The players' darkness at Escuro of a scene's record: a number from 0 to
 *  1 (as the core serves it), else the default. */
export function darknessOf(rest: Record<string, unknown>): number {
  const d = rest[DARKNESS_KEY];
  return typeof d === "number" && Number.isFinite(d) && d >= 0 && d <= 1 ? d : DARK_DEFAULT;
}

/** The darkness drawn for a gloom (0 day, 1 dim, 2 dark), for him (`gm`)
 *  or for a player, at a scene's darkness: the defaults' tones in
 *  proportion to it, never past 1. */
export function toneOf(gloom: number, gm: boolean, darkness: number = DARK_DEFAULT): number {
  const base = (gm ? TONES.gm : TONES.player)[gloom] ?? 0;
  return Math.min(1, base * (darkness / DARK_DEFAULT));
}

/** The scene with its darkness set: the default (or a value it cannot
 *  take) leaves the key out, so a scene never set keeps its record. */
export function withDarkness(scene: Scene, d: number): Scene {
  const rest = { ...scene.rest };
  const v = Math.round(Math.min(DARK_MAX, Math.max(DARK_MIN, d)) * 100) / 100;
  if (!Number.isFinite(d) || Math.abs(v - DARK_DEFAULT) < 0.005) delete rest[DARKNESS_KEY];
  else rest[DARKNESS_KEY] = v;
  return { ...scene, rest };
}
