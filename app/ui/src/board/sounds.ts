// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Sound per scene's record (ADR 0124 item 11), with no DOM: the scene's
// ambience (`verso.scene.sound`: `{src, loop, volume, call}`) and its
// positional sources (`verso.scene.sounds`: `{id, x, y, radius, src,
// volume}`, the place from the scene's corner in board units, the radius
// in the grid's units), read as the core reads them
// (`crates/verso-core/src/board_sound.rs`), the editor's changes (each a
// new scene record), and what a listener hears — the core's rule on the
// same vectors (`board_sound_vectors.json`), for the game master's window
// and solo play; a player's window asks the server (`table_hear`). Only who
// runs the scene reads them: the server never serves either key.

import { type Box, type Pt, type Scene, sceneOf } from "./scene";
import { type Changed, type TpSource, sceneAtPoint } from "./teleportEdit";
import { crosses } from "./moveJudge";
import { scaleOf } from "./lights";

/** The scene's ambience as written. */
export type SceneSound = { src: string; loop: boolean; volume: number; call: boolean };

/** A positional source of the board: where (board units and in its scene),
 *  its radius in the grid's units, its file and volume (0 to 100). */
export type BoardSound = { id: string; scene: string; sceneName: string; x: number; y: number; rel: Pt; radius: number; src: string; volume: number };

/** What a listener hears of one file. */
export type Heard = { path: string; gain: number };

/** What a wall between muffles a sound by, and below what it is not heard (the core's). */
export const MUFFLE = 0.5;
export const QUIET = 0.01;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const r2 = (v: number): number => Math.round(v * 100) / 100;
const clampVol = (v: number): number => Math.max(0, Math.min(100, Math.round(v)));

/** The scene's ambience, or null when it has none (a `src` that is no text). */
export function soundOf(scene: Scene): SceneSound | null {
  const v = scene.rest["sound"];
  if (!isRecord(v) || typeof v["src"] !== "string" || v["src"] === "") return null;
  return { src: v["src"], loop: v["loop"] !== false, volume: finite(v["volume"]) ? clampVol(v["volume"]) : 100, call: v["call"] !== false };
}

/** The scene with its ambience set (null: none). Only what differs from
 *  the defaults is written (`loop` and `call` on, volume 100). */
export function withSound(scene: Scene, sound: SceneSound | null): Scene {
  const rest = { ...scene.rest };
  if (!sound || sound.src === "") delete rest["sound"];
  else {
    const was = isRecord(rest["sound"]) ? (rest["sound"] as Record<string, unknown>) : {};
    const out: Record<string, unknown> = { ...was, src: sound.src };
    if (sound.loop) delete out["loop"];
    else out["loop"] = false;
    if (sound.volume === 100) delete out["volume"];
    else out["volume"] = clampVol(sound.volume);
    if (sound.call) delete out["call"];
    else out["call"] = false;
    rest["sound"] = out;
  }
  return { ...scene, rest };
}

/** The scene `id`'s ambience changed by `to` (a new one from `to` alone). */
export function setSound(scenes: readonly TpSource[], id: string, to: Partial<SceneSound> | null): Changed {
  const s = scenes.find((x) => x.id === id);
  if (!s) return new Map();
  if (to === null) return soundOf(s.scene) ? new Map([[id, withSound(s.scene, null)]]) : new Map();
  const was = soundOf(s.scene) ?? { src: "", loop: true, volume: 100, call: true };
  const next = { ...was, ...to };
  return new Map([[id, withSound(s.scene, next.src ? next : null)]]);
}

const entriesOf = (scene: Scene): unknown[] => (Array.isArray(scene.rest["sounds"]) ? (scene.rest["sounds"] as unknown[]) : []);

function withEntries(scene: Scene, list: readonly unknown[]): Scene {
  const rest = { ...scene.rest };
  if (list.length > 0) rest["sounds"] = [...list];
  else delete rest["sounds"];
  return { ...scene, rest };
}

const idOf = (e: unknown): string | null => (isRecord(e) && typeof e["id"] === "string" && e["id"] !== "" ? e["id"] : null);

/** One source the core reads (`sources_of`), relative to its scene; null
 *  for one it cannot read (silent there too). */
function entryOf(e: unknown, box: Box): { rel: Pt; radius: number; src: string; volume: number } | null {
  if (!isRecord(e) || !finite(e["x"]) || !finite(e["y"]) || !finite(e["radius"]) || !(e["radius"] > 0)) return null;
  if (typeof e["src"] !== "string" || e["src"] === "") return null;
  const v = e["volume"];
  if (v !== undefined && v !== null && !finite(v)) return null;
  const x = box.x + e["x"];
  const y = box.y + e["y"];
  if (x < box.x || x > box.x + box.width || y < box.y || y > box.y + box.height) return null;
  return { rel: [e["x"], e["y"]], radius: e["radius"], src: e["src"], volume: finite(v) ? Math.max(0, Math.min(100, v)) : 100 };
}

/** Every source of the board's scenes the core would read. */
export function boardSounds(scenes: readonly TpSource[]): BoardSound[] {
  const out: BoardSound[] = [];
  for (const s of scenes) {
    for (const e of entriesOf(s.scene)) {
      const id = idOf(e);
      const r = entryOf(e, s.box);
      if (!id || !r) continue;
      out.push({ id, scene: s.id, sceneName: s.name, x: s.box.x + r.rel[0], y: s.box.y + r.rel[1], ...r });
    }
  }
  return out;
}

/** The source nearest `p` within `reach` board units, or null. */
export function soundNear(list: readonly BoardSound[], p: Pt, reach: number): BoardSound | null {
  let best: BoardSound | null = null;
  let d = reach;
  for (const l of list) {
    const e = Math.hypot(l.x - p[0], l.y - p[1]);
    if (e <= d) {
      d = e;
      best = l;
    }
  }
  return best;
}

function patched(scenes: readonly TpSource[], id: string, f: (e: Record<string, unknown>, s: TpSource) => Record<string, unknown> | null): Changed {
  const into: Changed = new Map();
  for (const s of scenes) {
    let hit = false;
    const next: unknown[] = [];
    for (const e of entriesOf(s.scene)) {
      if (idOf(e) !== id || !isRecord(e)) {
        next.push(e);
        continue;
      }
      hit = true;
      const to = f(e, s);
      if (to) next.push(to);
    }
    if (hit) into.set(s.id, withEntries(s.scene, next));
  }
  return into;
}

/** A new source's radius: 6 cells in the grid's units (30 feet on a 5-foot
 *  grid); 300 board units with no grid. */
export function earshot(grid: Scene["grid"]): number {
  return grid && grid.distance > 0 ? r2(6 * grid.distance) : 300;
}

/** A source of `src` put at board point `p` (the scene holding it): its id
 *  and the change; nothing outside a scene. */
export function addSound(scenes: readonly TpSource[], p: Pt, src: string, random: () => number = Math.random): { id: string | null; changed: Changed } {
  const s = sceneAtPoint(scenes, p);
  if (!s || src === "") return { id: null, changed: new Map() };
  const taken = new Set(scenes.flatMap((x) => entriesOf(x.scene).map(idOf).filter((i): i is string => i !== null)));
  let id = "";
  do id = `so-${Math.floor(random() * 0x100000000).toString(16).padStart(8, "0")}`;
  while (taken.has(id));
  const entry = { id, x: r2(p[0] - s.box.x), y: r2(p[1] - s.box.y), radius: earshot(s.scene.grid), src };
  return { id, changed: new Map([[s.id, withEntries(s.scene, [...entriesOf(s.scene), entry])]]) };
}

/** The source `id` moved to board point `p`, kept inside its scene. */
export function moveSound(scenes: readonly TpSource[], id: string, p: Pt): Changed {
  return patched(scenes, id, (e, s) => {
    const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
    const b = s.box;
    return { ...e, x: r2(clamp(p[0], b.x, b.x + b.width) - b.x), y: r2(clamp(p[1], b.y, b.y + b.height) - b.y) };
  });
}

/** The source `id` with a new radius (grid units, above 0), file or volume. */
export function setSoundSource(scenes: readonly TpSource[], id: string, to: { radius?: number; src?: string; volume?: number }): Changed {
  return patched(scenes, id, (e) => {
    const out = { ...e };
    if (to.radius !== undefined && to.radius > 0) out["radius"] = r2(to.radius);
    if (to.src !== undefined && to.src !== "") out["src"] = to.src;
    if (to.volume !== undefined) {
      if (clampVol(to.volume) === 100) delete out["volume"];
      else out["volume"] = clampVol(to.volume);
    }
    return out;
  });
}

export function removeSound(scenes: readonly TpSource[], id: string): Changed {
  return patched(scenes, id, () => null);
}

type Wall = { id: string; line: [number, number, number, number]; sight: boolean; door: boolean | null };

/** The walls of a scene record whose corner is (x, y), as the core reads
 *  them: whether each stops sight (`blocks` absent, `sight+light`, `sight`,
 *  or a kind this build does not know) and a door's state in its file. */
function wallsOf(scene: unknown, x: number, y: number): Wall[] {
  const walls = isRecord(scene) ? scene["walls"] : undefined;
  const segs = isRecord(walls) && Array.isArray(walls["segments"]) ? walls["segments"] : [];
  const out: Wall[] = [];
  segs.forEach((seg: unknown, i: number) => {
    if (!isRecord(seg)) return;
    const l = seg["line"];
    if (!Array.isArray(l) || l.length !== 4 || !l.every(finite)) return;
    const n = l as number[];
    const blocks = seg["blocks"];
    const d = seg["door"];
    out.push({
      id: typeof seg["id"] === "string" ? seg["id"] : `#${i}`,
      line: [x + n[0]!, y + n[1]!, x + n[2]!, y + n[3]!],
      sight: !(blocks === "light" || blocks === "move"),
      door: isRecord(d) ? d["open"] === true : null,
    });
  });
  return out;
}

/** A scene's doors as the table plays them (`useWalls`' `played`), for
 *  `heardIn`'s `open`: wall id → open; undefined, a door the table keeps
 *  nothing of, is its file's (review 2026-12-06: the game master heard a
 *  door the table opened as shut). */
export function doorsOf(doors: ReadonlyMap<string, { scene: string; wall: string; open: boolean }>, scene: string): (wall: string) => boolean | undefined {
  const open = new Map<string, boolean>();
  for (const d of doors.values()) if (d.scene === scene) open.set(d.wall, d.open);
  return (wall) => open.get(wall);
}

/** What `listeners` (board points) hear of a scene's sources: the scene's
 *  group box and its record (`verso.scene`), each file once by its loudest,
 *  in the order first heard (the core's `heard`). `open` says a door's
 *  state as the table keeps it (undefined: its file's). */
export function heardIn(box: Box, record: unknown, listeners: readonly Pt[], open: (wall: string) => boolean | undefined = () => undefined): Heard[] {
  const rec = isRecord(record) ? record : {};
  const scale = scaleOf(sceneOf({ type: "group", verso: { scene: rec } })?.grid ?? null);
  const walls = wallsOf(rec, box.x, box.y).filter((w) => w.sight);
  const between = (a: Pt, b: Pt): number => walls.filter((w) => (w.door === null || !(open(w.id) ?? w.door)) && crosses(a, b, w.line)).length;
  const out: Heard[] = [];
  const list = Array.isArray(rec["sounds"]) ? rec["sounds"] : [];
  for (const e of list) {
    const s = entryOf(e, box);
    if (!s) continue;
    const o: Pt = [box.x + s.rel[0], box.y + s.rel[1]];
    const r = s.radius * scale;
    let g = 0;
    for (const l of listeners) {
      const d = Math.hypot(o[0] - l[0], o[1] - l[1]);
      if (d >= r) continue;
      const n = Math.min(between(l, o), 16);
      g = Math.max(g, Math.round((s.volume / 100) * (1 - d / r) * MUFFLE ** n * 100) / 100);
    }
    if (g < QUIET) continue;
    const was = out.find((h) => h.path === s.src);
    if (was) was.gain = Math.max(was.gain, g);
    else out.push({ path: s.src, gain: g });
  }
  return out;
}
