// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a change of a scene would show the players or throw away, so that it
// is asked first (the play test of 2026-12-22: vision unticked, or *Deixar
// de ser cena* pressed, and in the same second every player had the whole
// map and the creatures the fog hid). Pure: no DOM.

import { type Painted } from "./fog";

/** Whether the painted fog leaves some of its scene uncovered: with vision
 *  off, that much is the players' to see. */
export const bareUnder = (p: Painted | null): boolean => p === null || p.base === "clear" || p.ops.some((o) => o[1] === "reveal");

/** Whether the painted fog hides anything. */
const covers = (p: Painted | null): boolean => p !== null && (p.base === "covered" || p.ops.some((o) => o[1] === "cover"));

/** What a scene's record holds that goes with it when the group stops being
 *  a scene. */
const KEPT = ["walls", "lights", "teleports", "sounds", "vision", "fog", "fogged"] as const;

/** What *Deixar de ser cena* does to a scene of `rest`, painted `fog`:
 *  `loses`, something made for it goes; `shows`, players who may be served
 *  the board (`served`) would be shown what its fog or its vision hides
 *  (nothing, of a scene hidden whole); `dark`, it has fog or vision. */
export function leaving(rest: Record<string, unknown>, fog: Painted | null, served: boolean, hidden: boolean): { loses: boolean; shows: boolean; dark: boolean } {
  const holds = (v: unknown): boolean => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && v !== false);
  const dark = holds(rest["vision"]) || covers(fog);
  return { loses: fog !== null || KEPT.some((k) => holds(rest[k])), shows: served && !hidden && dark, dark };
}
