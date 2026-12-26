// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's weather (ADR 0121 item 11, "As built (weather)"): rain, snow or
// drifting mist over the scene's map, light, medium or strong, off by
// default. The game master sets it in the scene's settings; it is written
// in the scene's record (`verso.scene.weather`), a key every reader is
// served (it is not secret), so it reaches the players as any setting of
// the scene does. The drawing is `weatherDraw.ts`; this is the model.

import { type Scene } from "./scene";

export const WEATHER = "weather";

export const WEATHER_KINDS = ["rain", "snow", "mist"] as const;
export type WeatherKind = (typeof WEATHER_KINDS)[number];

export const STRENGTHS = ["light", "medium", "strong"] as const;
export type Strength = (typeof STRENGTHS)[number];

export type Weather = { kind: WeatherKind; strength: Strength };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A scene's weather as written; null: none (absent, or a kind not known:
 *  nothing is drawn). A strength not known is "medium". */
export function weatherOf(rest: Record<string, unknown>): Weather | null {
  const w = rest[WEATHER];
  if (!isRecord(w)) return null;
  const kind = w["kind"];
  if (typeof kind !== "string" || !(WEATHER_KINDS as readonly string[]).includes(kind)) return null;
  const s = w["strength"];
  const strength = typeof s === "string" && (STRENGTHS as readonly string[]).includes(s) ? (s as Strength) : "medium";
  return { kind: kind as WeatherKind, strength };
}

/** The scene with `w` as its weather (null: none, the key removed). */
export function withWeather(scene: Scene, w: Weather | null): Scene {
  const rest = { ...scene.rest };
  if (w) rest[WEATHER] = { kind: w.kind, strength: w.strength };
  else delete rest[WEATHER];
  return { ...scene, rest };
}

/** Whether two weathers are the same (both none too). */
export function sameWeather(a: Weather | null, b: Weather | null): boolean {
  return a === b || (a !== null && b !== null && a.kind === b.kind && a.strength === b.strength);
}
