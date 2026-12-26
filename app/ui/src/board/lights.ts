// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Dynamic lighting's record (ADR 0121 item 11, step T13), with no DOM: the
// scene's light level (`verso.scene.light`: daylight when absent, dim,
// dark) and the lights placed in it (`verso.scene.lights`: `{id, x, y,
// bright, dim, color}`, the place from the scene's corner in board units,
// the radii in the grid's units), read as the core reads them
// (`crates/verso-core/src/board_light.rs`), and the editor's changes, each
// a new scene record. Only who runs the scene reads them: the server never
// serves a player a light, its radius, its colour nor the level — only
// what her token sees lit (the core narrows her sight).

import { huesOf, withHues } from "./lightLook";
import { nodeData } from "./model";
import { type Box, type Grid, type Pt, type Scene } from "./scene";
import { isToken, type Token } from "./token";
import { type Changed, type TpSource, sceneAtPoint } from "./teleportEdit";

export type LightLevel = "daylight" | "dim" | "dark";
export const LEVELS: readonly LightLevel[] = ["daylight", "dim", "dark"];

/** A light of the board: where it is (board units and in its scene) and
 *  its radii in the grid's units. */
export type BoardLight = { id: string; scene: string; sceneName: string; x: number; y: number; rel: Pt; bright: number; dim: number; color: string | null; angle: number; facing: number; flicker: boolean };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const r2 = (v: number): number => Math.round(v * 100) / 100;

/** The scene's level as the core reads it: absent daylight, a word it does
 *  not know dark (fails closed). */
export function levelOf(scene: Scene): LightLevel {
  const v = scene.rest["light"];
  if (v === undefined || v === null) return "daylight";
  return v === "daylight" || v === "dim" ? v : "dark";
}

/** The scene at `level` (daylight: the key goes). */
export function withLevel(scene: Scene, level: LightLevel): Scene {
  const rest = { ...scene.rest };
  if (level === "daylight") delete rest["light"];
  else rest["light"] = level;
  return { ...scene, rest };
}

const entriesOf = (scene: Scene): unknown[] => (Array.isArray(scene.rest["lights"]) ? (scene.rest["lights"] as unknown[]) : []);

function withEntries(scene: Scene, list: readonly unknown[]): Scene {
  const rest = { ...scene.rest };
  if (list.length > 0) rest["lights"] = [...list];
  else delete rest["lights"];
  return { ...scene, rest };
}

/** A light's colour as it is drawn: `#rrggbb`, else none (the warm default). */
export const colorOf = (v: unknown): string | null => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null);
/** A light's cone as the core reads it: 360 absent, null when unreadable. */
const coneOf = (v: unknown): number | null => (v === undefined || v === null ? 360 : finite(v) && v > 0 ? Math.min(360, v) : null);

const idOf = (e: unknown): string | null => (isRecord(e) && typeof e["id"] === "string" && e["id"] !== "" ? e["id"] : null);
const radius = (v: unknown): number | null => (v === undefined || v === null ? 0 : finite(v) && v >= 0 ? v : null);

/** Every light of the board's scenes the core would read (one it cannot
 *  read is left out: it lights nothing there either). */
export function boardLights(scenes: readonly TpSource[]): BoardLight[] {
  const out: BoardLight[] = [];
  for (const s of scenes) {
    for (const e of entriesOf(s.scene)) {
      const id = idOf(e);
      if (!id || !isRecord(e) || !finite(e["x"]) || !finite(e["y"])) continue;
      const bright = radius(e["bright"]);
      const dim = radius(e["dim"]);
      if (bright === null || dim === null) continue;
      const rel: Pt = [e["x"], e["y"]];
      const angle = coneOf(e["angle"]);
      if (angle === null) continue;
      const facing = finite(e["facing"]) ? e["facing"] : 0;
      out.push({ id, scene: s.id, sceneName: s.name, x: s.box.x + rel[0], y: s.box.y + rel[1], rel, bright, dim, color: colorOf(e["color"]), angle, facing, flicker: e["flicker"] === true });
    }
  }
  return out;
}

/** Board units per grid unit (the core's `scale_of`): a cell of `size`
 *  is `distance` units; 1 with no grid. */
export function scaleOf(grid: Grid | null): number {
  if (!grid || !(grid.size > 0) || !(grid.distance > 0)) return 1;
  const y = grid.sizeY > 0 ? grid.sizeY : grid.size;
  const cell = Math.abs(y - grid.size) < 1e-9 ? grid.size : Math.sqrt(grid.size * y);
  return cell / grid.distance;
}

/** A new light is a torch, and a torch flickers (D of 2026-11-20). */
export const NEW_FLICKERS = true;

/** A new light's radii: a torch, 4 cells bright and 8 dim in the grid's
 *  units (20 and 40 feet on a 5-foot grid); 200 and 400 board units with
 *  no grid. */
export function torch(grid: Grid | null): { bright: number; dim: number } {
  if (!grid || !(grid.distance > 0)) return { bright: 200, dim: 400 };
  return { bright: r2(4 * grid.distance), dim: r2(8 * grid.distance) };
}

/** What a token may be given to carry with one choice of its menu, in cells
 *  bright and dim: a candle, a torch (a new light's own radii), a lantern. */
export const CARRIES = { candle: [1, 2], torch: [4, 8], lantern: [6, 12] } as const;
export type Carry = keyof typeof CARRIES;
export const CARRY_KINDS = Object.keys(CARRIES) as readonly Carry[];

/** Each one's drawing in the token's menu, on the icons' 16-unit grid. */
export const CARRY_ICO: Record<Carry | "none", string> = {
  none: "M4 4l8 8M12 4l-8 8",
  candle: "M6 13.5V8h4v5.5M4.5 13.5h7M8 8V6.8M8 2c1 1.2 1.5 1.9 1.5 2.7a1.5 1.5 0 0 1-3 0C6.5 3.9 7 3.2 8 2z",
  torch: "M6 8.5h4L9.2 14H6.8zM8 1.5c.3 1.7 2.6 2.7 2.6 5 0 .8-.3 1.5-.7 2M8 1.5C7.5 3 5.4 4.2 5.4 6.5c0 .8.3 1.5.7 2",
  lantern: "M5 6.5h6l.6 6H4.4zM4 14h8M6 6.5V5h4v1.5M6.5 5a1.5 1.5 0 0 1 3 0M8 8.5v2",
};

/** The radii of `kind` in the grid's units; of 50 board units a cell with
 *  no grid, as a new light's. */
export function carryRadii(kind: Carry, grid: Grid | null): { bright: number; dim: number } {
  const unit = grid && grid.distance > 0 ? grid.distance : 50;
  const [bright, dim] = CARRIES[kind];
  return { bright: r2(bright * unit), dim: r2(dim * unit) };
}

/** What the token carries lit now: one of the kinds, "other" for a light of
 *  other radii, null for none (or one put out). */
export function carriedKind(t: Token, grid: Grid | null): Carry | "other" | null {
  const l = carriedOf(t);
  if (!l) return null;
  return CARRY_KINDS.find((k) => {
    const r = carryRadii(k, grid);
    return Math.abs(r.bright - l.bright) < 0.01 && Math.abs(r.dim - l.dim) < 0.01;
  }) ?? "other";
}

/** The token given `kind` to carry, lit; null: what it carried put away. */
export function withCarry(t: Token, kind: Carry | null, grid: Grid | null): Token {
  return kind === null ? withTokenLight(t, null) : withTokenLightOn(withTokenLight(t, carryRadii(kind, grid)), true);
}

/** The light nearest `p` within `reach` board units, or null. */
export function lightNear(lights: readonly BoardLight[], p: Pt, reach: number): BoardLight | null {
  let best: BoardLight | null = null;
  let d = reach;
  for (const l of lights) {
    const e = Math.hypot(l.x - p[0], l.y - p[1]);
    if (e <= d) {
      d = e;
      best = l;
    }
  }
  return best;
}

function each(scenes: readonly TpSource[], edit: (s: TpSource, list: unknown[]) => unknown[] | null): Changed {
  const into: Changed = new Map();
  for (const s of scenes) {
    const next = edit(s, entriesOf(s.scene));
    if (next) into.set(s.id, withEntries(s.scene, next));
  }
  return into;
}

/** A light put at board point `p` (the scene holding it): its id and the
 *  change; nothing outside a scene. */
export function addLight(scenes: readonly TpSource[], p: Pt, random: () => number = Math.random): { id: string | null; changed: Changed } {
  const s = sceneAtPoint(scenes, p);
  if (!s) return { id: null, changed: new Map() };
  const taken = new Set(scenes.flatMap((x) => entriesOf(x.scene).map(idOf).filter((i): i is string => i !== null)));
  let id = "";
  do id = `lt-${Math.floor(random() * 0x100000000).toString(16).padStart(8, "0")}`;
  while (taken.has(id));
  const { bright, dim } = torch(s.scene.grid);
  const entry = { id, x: r2(p[0] - s.box.x), y: r2(p[1] - s.box.y), bright, dim, ...(NEW_FLICKERS ? { flicker: true } : {}) };
  return { id, changed: new Map([[s.id, withEntries(s.scene, [...entriesOf(s.scene), entry])]]) };
}

/** The light `id` changed by `f`. */
function patched(scenes: readonly TpSource[], id: string, f: (e: Record<string, unknown>, s: TpSource) => Record<string, unknown> | null): Changed {
  return each(scenes, (s, list) => {
    let hit = false;
    const next: unknown[] = [];
    for (const e of list) {
      if (idOf(e) !== id || !isRecord(e)) {
        next.push(e);
        continue;
      }
      hit = true;
      const to = f(e, s);
      if (to) next.push(to);
    }
    return hit ? next : null;
  });
}

/** The light `id` moved to board point `p` inside its own scene (kept
 *  inside its box). */
export function moveLight(scenes: readonly TpSource[], id: string, p: Pt): Changed {
  return patched(scenes, id, (e, s) => {
    const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
    const b: Box = s.box;
    return { ...e, x: r2(clamp(p[0], b.x, b.x + b.width) - b.x), y: r2(clamp(p[1], b.y, b.y + b.height) - b.y) };
  });
}

/** The light `id` with new radii (grid units; dim never under bright),
 *  colour, or flicker (on written as `true`, off as the key left out). */
export function setLight(scenes: readonly TpSource[], id: string, to: { bright?: number; dim?: number; color?: string | null; flicker?: boolean }): Changed {
  return patched(scenes, id, (e) => {
    const out = { ...e };
    if (to.flicker === true) out["flicker"] = true;
    else if (to.flicker === false) delete out["flicker"];
    if (to.bright !== undefined) out["bright"] = r2(Math.max(0, to.bright));
    if (to.dim !== undefined) out["dim"] = r2(Math.max(0, to.dim));
    const b = finite(out["bright"]) ? out["bright"] : 0;
    if (finite(out["dim"]) && out["dim"] < b) out["dim"] = b;
    if (to.color === null) delete out["color"];
    else if (to.color !== undefined) out["color"] = to.color;
    return out;
  });
}

export function removeLight(scenes: readonly TpSource[], id: string): Changed {
  return patched(scenes, id, () => null);
}

/** The scene `id` at `level`. */
export function setLevel(scenes: readonly TpSource[], id: string, level: LightLevel): Changed {
  const s = scenes.find((x) => x.id === id);
  if (!s || levelOf(s.scene) === level) return new Map();
  return new Map([[id, withLevel(s.scene, level)]]);
}

/** Whether the players see the scene's lights in their own colours (lightLook.ts). */
export function setHues(scenes: readonly TpSource[], id: string, on: boolean): Changed {
  const s = scenes.find((x) => x.id === id);
  return s && huesOf(s.scene.rest) !== on ? new Map([[id, withHues(s.scene, on)]]) : new Map();
}

/** A token's light (`verso.token.light`): its radii in the grid's units,
 *  or null for none. */
export function tokenLightOf(t: Token): { bright: number; dim: number } | null {
  const v = t.rest["light"];
  if (!isRecord(v)) return null;
  const bright = radius(v["bright"]);
  const dim = radius(v["dim"]);
  return bright === null || dim === null ? null : { bright, dim };
}

/** A token's light as it is drawn: its radii, cone, colour and flicker
 *  (as the core reads them: `board_light::carried_of`); null for none. */
export function carriedOf(t: Token): { bright: number; dim: number; angle: number; color: string | null; flicker: boolean } | null {
  const r = tokenLightOf(t);
  const v = t.rest["light"];
  if (!r || !isRecord(v) || Math.max(r.bright, r.dim) <= 0 || !tokenLightOn(t)) return null;
  const angle = coneOf(v["angle"]);
  return angle === null ? null : { ...r, angle, color: colorOf(v["color"]), flicker: v["flicker"] === true };
}

/** Whether a token's light is lit: not put out (`off`, the game master's
 *  flame on the token, 2026-11-23); false when it carries none. */
export function tokenLightOn(t: Token): boolean {
  const v = t.rest["light"];
  return isRecord(v) && v["off"] !== true;
}

/** Whether the light of a token of hers is lit, in a player's window: all
 *  she is told of it (`verso.token.torch`, the server's word for the token's
 *  owner alone, `canvas_token.rs`); null when it carries none. */
export function torchOf(t: Token): boolean | null {
  const w = t.rest["torch"];
  return w === "lit" ? true : w === "out" ? false : null;
}

/** Her token with its light as she turned it: her word, judged by the room. */
export const withTorch = (t: Token, lit: boolean): Token => ({ ...t, rest: { ...t.rest, torch: lit ? "lit" : "out" } });

/** The token's light lit or put out, its radii kept. */
export function withTokenLightOn(t: Token, on: boolean): Token {
  const v = t.rest["light"];
  if (!isRecord(v)) return t;
  const light = { ...(v as Record<string, unknown>) };
  if (on) delete light["off"];
  else light["off"] = true;
  return { ...t, rest: { ...t.rest, light } };
}

/** The token carrying a light that flickers or not (its light kept). */
export function withTokenFlicker(t: Token, on: boolean): Token {
  const v = t.rest["light"];
  if (!isRecord(v)) return t;
  const light = { ...(v as Record<string, unknown>) };
  if (on) light["flicker"] = true;
  else delete light["flicker"];
  return { ...t, rest: { ...t.rest, light } };
}

/** The token carrying `light` (null: none; dim never under bright). */
export function withTokenLight(t: Token, light: { bright: number; dim: number } | null): Token {
  const rest = { ...t.rest };
  const was = isRecord(rest["light"]) ? (rest["light"] as Record<string, unknown>) : {};
  // A torch newly carried flickers (D of 2026-11-20); one already carried keeps its own.
  const fresh = !isRecord(rest["light"]) && NEW_FLICKERS ? { flicker: true } : {};
  if (light && (light.bright > 0 || light.dim > 0)) rest["light"] = { ...fresh, ...was, bright: r2(Math.max(0, light.bright)), dim: r2(Math.max(light.bright, light.dim)) };
  else delete rest["light"];
  return { ...t, rest };
}

/** A token's darkvision (`verso.token.vision.darkvision`), grid units. */
export function darkvisionOf(t: Token): number | null {
  const v = t.rest["vision"];
  const d = isRecord(v) ? v["darkvision"] : undefined;
  return finite(d) && d > 0 ? d : null;
}

/** The token with darkvision `d` (null or 0: none). */
export function withDarkvision(t: Token, d: number | null): Token {
  const rest = { ...t.rest };
  const v = isRecord(rest["vision"]) ? { ...(rest["vision"] as Record<string, unknown>) } : {};
  if (d !== null && d > 0) v["darkvision"] = r2(d);
  else delete v["darkvision"];
  if (Object.keys(v).length > 0) rest["vision"] = v;
  else delete rest["vision"];
  return { ...t, rest };
}

type Placed = { type: string; x: number; y: number; width: number; height: number; isDeleted?: boolean | undefined; customData?: unknown };

/** The lights no token stands on: outside Luzes a light's icon over a
 *  creature hid its face and took nothing (the play test of 2026-12-22). */
export function clearOfTokens(lights: readonly BoardLight[], els: readonly Placed[]): readonly BoardLight[] {
  if (lights.length === 0) return lights;
  const tokens = els.filter((e) => !e.isDeleted && e.type === "embeddable" && isToken(nodeData(e as never)));
  if (tokens.length === 0) return lights;
  return lights.filter((l) => !tokens.some((t) => l.x >= t.x && l.x <= t.x + t.width && l.y >= t.y && l.y <= t.y + t.height));
}
