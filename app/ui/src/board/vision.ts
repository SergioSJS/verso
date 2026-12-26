// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Token vision (ADR 0121 item 10, step T12), the window's pure parts: no
// DOM. Sight itself is the server's (`verso_core::board_vision`); the
// window reads what it was served and writes the game master's settings.
//
// A scene with vision holds `verso.scene.vision` (its presence is the
// switch): `{scope: "player"|"party"|"token", live: true, ghosts: "off"}`,
// each key absent at its default (per player, sight on drop, ghosts on).
// A token's vision is its `verso.token.vision`: `{range, angle, facing}` —
// the range in the scene grid's units (absent: unlimited), the cone's width
// in degrees (absent: 360) and its middle (0 east, 90 south). A token with
// no `vision` sees all around without limit. (Darkvision is T13's.) Since
// 2026-11-21 (ADR 0121 item 11) the range bounds only sight in the dark and
// the dialog no longer offers it: it writes the cone (`withTokenCone`) and
// the darkvision, and an old range a file holds is kept as it is.
//
// To a player, a scene's served fog (`fog.ts`'s `Served`) carries, in a
// scene with vision, `sight` (the squares in sight now, the same packing
// as `bits`; absent: none) and `ghosts` (last-seen boxes relative to the
// scene's corner, with their frozen public face).

import type { Served } from "./fog";
import type { Scene } from "./scene";
import type { Token } from "./token";

export type Scope = "player" | "party" | "token";
export const SCOPES: readonly Scope[] = ["player", "party", "token"];
/** The scene's key (the core's `board_vision::VISION`). */
export const VISION = "vision";

export type SceneVision = { scope: Scope; live: boolean; ghosts: boolean };
export const DEFAULT_VISION: SceneVision = { scope: "player", live: false, ghosts: true };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A scene's vision, read as the core reads it (failing closed: a word it
 *  does not know is per player, a `vision` that is no object the defaults);
 *  null when the scene has none. */
export function visionOf(rest: Record<string, unknown>): SceneVision | null {
  if (!(VISION in rest)) return null;
  const v = rest[VISION];
  if (!isRecord(v)) return { ...DEFAULT_VISION };
  const scope = typeof v["scope"] === "string" && (SCOPES as readonly string[]).includes(v["scope"]) ? (v["scope"] as Scope) : "player";
  return { scope, live: v["live"] === true, ghosts: !("ghosts" in v) };
}

/** What the file holds of a scene's vision: each default left out. */
export function visionData(v: SceneVision): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (v.scope !== "player") out["scope"] = v.scope;
  if (v.live) out["live"] = true;
  if (!v.ghosts) out["ghosts"] = "off";
  return out;
}

/** The scene with its vision set (null: none, the key taken away). */
export function withVision(scene: Scene, v: SceneVision | null): Scene {
  const rest = { ...scene.rest };
  if (v) rest[VISION] = visionData(v);
  else delete rest[VISION];
  return { ...scene, rest };
}

export type TokenVision = { range: number | null; angle: number; facing: number };
export const WHOLE: TokenVision = { range: null, angle: 360, facing: 0 };

/** A token's vision as written (none: sees all around without limit). */
export function tokenVisionOf(t: Token): TokenVision {
  const v = t.rest[VISION];
  if (!isRecord(v)) return { ...WHOLE };
  return {
    range: finite(v["range"]) && v["range"] >= 0 ? v["range"] : null,
    angle: finite(v["angle"]) ? Math.max(0, Math.min(360, v["angle"])) : 360,
    facing: finite(v["facing"]) ? v["facing"] : 0,
  };
}

/** What the file holds of a token's vision; null when every value is its
 *  default (the key left out). */
export function tokenVisionData(v: TokenVision): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  if (v.range !== null) out["range"] = v.range;
  if (v.angle !== 360) out["angle"] = v.angle;
  if (v.angle !== 360 && v.facing !== 0) out["facing"] = v.facing;
  return Object.keys(out).length > 0 ? out : null;
}

/** The token with its vision set; its other keys kept. */
export function withTokenVision(t: Token, v: TokenVision): Token {
  const rest = { ...t.rest };
  // Its other keys (darkvision, T13; who sees through it) kept.
  const was = isRecord(rest[VISION]) ? (rest[VISION] as Record<string, unknown>) : {};
  const kept: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(was)) if (k !== "range" && k !== "angle" && k !== "facing") kept[k] = x;
  const d = { ...kept, ...(tokenVisionData(v) ?? {}) };
  if (Object.keys(d).length > 0) rest[VISION] = d;
  else delete rest[VISION];
  return { ...t, rest };
}

/** The token with its cone set (angle and facing); every other key of its
 *  vision kept as the file holds it (an old range, its darkvision, who). */
export function withTokenCone(t: Token, angle: number, facing: number): Token {
  const rest = { ...t.rest };
  const was = isRecord(rest[VISION]) ? (rest[VISION] as Record<string, unknown>) : {};
  const d: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(was)) if (k !== "angle" && k !== "facing") d[k] = x;
  if (angle !== 360) d["angle"] = angle;
  if (angle !== 360 && facing !== 0) d["facing"] = facing;
  if (Object.keys(d).length > 0) rest[VISION] = d;
  else delete rest[VISION];
  return { ...t, rest };
}

/** A field's text as a number: empty is null (unlimited, a default). */
/** A darkvision as typed: empty or 0 none, a number above 0 that distance;
 *  "bad" when it does not read (a word, a negative, "12 m"): the field says
 *  so and the file's value is left as it is (Fable 2026-11-21 board-ui M10). */
export function darkvisionText(s: string): number | null | "bad" {
  const n = fieldNumber(s);
  if (n === "bad" || (n !== null && n < 0)) return "bad";
  return n === null || n === 0 ? null : n;
}

export function fieldNumber(s: string): number | null | "bad" {
  const t = s.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : "bad";
}

/** Whether the window may tell the game master a scene is heavy for sight:
 *  unlimited sight over many walls (decided 2026-11-17: allowed, a note) —
 *  every token's by day, whatever its range (the maintainer, 2026-11-21);
 *  a range of 0 sees nothing. */
export const HEAVY_WALLS = 1000;
export const heavy = (walls: number, range: number | null): boolean => range !== 0 && walls >= HEAVY_WALLS;

/** A ghost as the window draws it: its box relative to the scene's corner,
 *  and its frozen public face. */
export type Ghost = { id: string; x: number; y: number; w: number; h: number; name: string; image: string };

/** The ghosts a served fog carries (malformed ones left out). */
export function ghostsOf(fog: unknown): Ghost[] {
  if (!isRecord(fog) || !Array.isArray(fog["ghosts"])) return [];
  const out: Ghost[] = [];
  for (const g of fog["ghosts"]) {
    if (!isRecord(g) || typeof g["id"] !== "string") continue;
    const [x, y, w, h] = [g["x"], g["y"], g["w"], g["h"]];
    if (!finite(x) || !finite(y) || !finite(w) || !finite(h) || w <= 0 || h <= 0) continue;
    const face = isRecord(g["face"]) ? g["face"] : {};
    out.push({ id: g["id"], x, y, w, h, name: typeof face["name"] === "string" ? face["name"] : "", image: typeof face["image"] === "string" ? face["image"] : "" });
  }
  return out;
}

/** The ghosts of a game master's view (`table_sight_view`). */
export function viewGhosts(list: readonly { id: string; x: number | null; y: number | null; w: number | null; h: number | null; name: string; image: string }[]): Ghost[] {
  return list.flatMap((g) => (finite(g.x) && finite(g.y) && finite(g.w) && finite(g.h) && g.w > 0 && g.h > 0 ? [{ id: g.id, x: g.x, y: g.y, w: g.w, h: g.h, name: g.name, image: g.image }] : []));
}

/** A served fog's decoded picture is kept by its squares, its sight and
 *  whether the scene has vision. */
export const servedKey = (fog: Served, rest: Record<string, unknown>): string =>
  `${fog.bits}|${sightBitsOf(rest["fog"]) ?? ""}|${visionOf(rest) ? 1 : 0}|${JSON.stringify((rest["glow"] as Record<string, unknown> | undefined)?.["rings"] ?? null)}`;

/** The squares in sight a served fog carries; null when none are. */
export function sightBitsOf(fog: unknown): string | null {
  return isRecord(fog) && typeof fog["sight"] === "string" && fog["sight"] !== "" ? fog["sight"] : null;
}

/** What a square is to a viewer of a scene with vision. */
export const CLEAR = 0;
export const COVERED = 1;
export const EXPLORED = 2;

/** Each square of a scene with vision: covered (as served), in sight
 *  (clear), or explored and remembered (uncovered, not in sight). */
export function layerOf(covered: Uint8Array, sight: Uint8Array | null): Uint8Array {
  const out = new Uint8Array(covered.length);
  for (let i = 0; i < covered.length; i++) out[i] = covered[i] ? COVERED : sight && sight[i] ? CLEAR : EXPLORED;
  return out;
}

/** The squares in sight on the edge of sight (a neighbour across a side
 *  not in sight, or the scene's border): 1 inside, 2 on the edge. */
export function edgesOf(sight: Uint8Array, cols: number, rows: number): Uint8Array {
  const out = new Uint8Array(sight.length);
  const at = (c: number, r: number): number => (c < 0 || r < 0 || c >= cols || r >= rows ? 0 : sight[r * cols + c]!);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (!sight[r * cols + c]) continue;
      out[r * cols + c] = at(c - 1, r) && at(c + 1, r) && at(c, r - 1) && at(c, r + 1) ? 1 : 2;
    }
  return out;
}

/** A live drag's places told to the server at most once every `ms` (item
 *  15: 5 a second): the first at once, the last of a burst when its time
 *  comes; `end` drops what waits and tells the end at the last place. A
 *  token held still is told again every `keep`: a live place stands 3
 *  seconds at the server (`LIVE_FOR`), for a window that went away. */
export class Pace {
  private last = -Infinity;
  private waiting: [number, number] | null = null;
  private at: [number, number] | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stay: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly send: (x: number, y: number, end: boolean) => void,
    private readonly ms = 200,
    private readonly now: () => number = () => Date.now(),
    private readonly keep = 2000,
  ) {}

  private still(): void {
    if (this.stay !== null) clearTimeout(this.stay);
    this.stay = setTimeout(() => {
      this.stay = null;
      if (this.at) this.feed(this.at[0], this.at[1]);
    }, this.keep);
  }

  feed(x: number, y: number): void {
    this.at = [x, y];
    this.still();
    const t = this.now();
    if (t - this.last >= this.ms && this.timer === null) {
      this.last = t;
      this.send(x, y, false);
      return;
    }
    this.waiting = [x, y];
    if (this.timer !== null) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      const w = this.waiting;
      this.waiting = null;
      if (!w) return;
      this.last = this.now();
      this.send(w[0], w[1], false);
    }, Math.max(0, this.ms - (t - this.last)));
  }

  /** The drag ended (a drop or a cancel): told once, if it had begun. */
  end(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (this.stay !== null) clearTimeout(this.stay);
    this.stay = null;
    this.waiting = null;
    const a = this.at;
    this.at = null;
    this.last = -Infinity;
    if (a) this.send(a[0], a[1], true);
  }

  get dragging(): boolean {
    return this.at !== null;
  }
}

/** Why a token view may show nothing (the maintainer's test, 2026-11-18):
 *  "blind" when the token sees no square, else null. His painted fog never
 *  hides what a token sees (Status 11, decided 2026-11-18), so there is no
 *  other reason. `sight` is the view's squares, one byte each. */
export function viewWhy(sight: Uint8Array | null): "blind" | null {
  if (sight) for (let i = 0; i < sight.length; i++) if (sight[i]) return null;
  return "blind";
}
