// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The light drawn over the board (ADR 0121 item 11, B–E of 2026-11-20;
// the look itself in `lightGlow.ts`), on its own canvas under the grid's:
// for who runs a scene, its darkness translucent and every light's glow
// clipped by the walls that stop light (the walls as played, doors
// included); for anyone else, the darkness the scene is served as
// (`verso.scene.gloom`) and the glow she is served (`verso.scene.glow`),
// her sight and her own tokens lifting it a part. A new level eases in for
// a second; a flicker paints this canvas alone a few times a second, never
// under `prefers-reduced-motion`, never while the tab is hidden, never
// while no flickering scene is on the screen. The scenes as lit are made
// again only when what they are made of changes (`lightCache.ts`): a pan,
// a zoom or a tick only composites (Fable 2026-11-21 board-ui I2), and the
// figure `data-light-ms` counts both (`data-lit-ms` the making alone).

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject, useCallback, useEffect, useRef } from "react";
import type { DoorPlay } from "../bindings";
import { bitsOf } from "./fog";
import { LastShown, Memo, WallGen, elementsStamp, flickersInView } from "./lightCache";
import { darknessOf, toneOf } from "./lightLook";
import { type Tint, WARM, isHex, FADE_MS, FLICKER_FPS, type GmLight, type LitScene, type PlayerGlow, drawLight, glowAlpha, lightSprite, squareColours } from "./lightGlow";
import { edgePicture, ringsOf } from "./lightEdge";
import { boardLights, carriedOf, levelOf, scaleOf } from "./lights";
import { type Seg, lightPolygon } from "./lightSweep";
import { type El, nodeData } from "./model";
import type { Box, Scene } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { isToken, tokensOf } from "./token";
import { sightBitsOf } from "./vision";
import { withPlay, wallsOf } from "./walls";

type Src = { id: string; name: string; box: Box; scene: Scene };

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  /** Who runs the scenes (the game master, a co-game-master, the owner). */
  runs: boolean;
  scenes: readonly Src[];
  /** The doors as the table plays them (`useWalls`' `played`). */
  doors: ReadonlyMap<string, DoorPlay>;
  /** Whether a token's note is the viewer's own (she moves it). */
  movable: ((note: string) => boolean) | undefined;
  live: RefObject<ViewNow | null>;
};

export type LightGlow_ = {
  canvas: RefObject<HTMLCanvasElement | null>;
  /** Draws the canvas for the view now (the board's paint calls it). */
  paint: () => void;
};

const gloomOf = (rest: Record<string, unknown>): number => {
  const g = rest["gloom"];
  return g === 1 || g === 2 ? g : 0;
};
const GLOOM = { daylight: 0, dim: 1, dark: 2 } as const;

const reduced = (): boolean => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

const boxOf = (e: { x: number; y: number; width: number; height: number }): Box => ({ x: e.x, y: e.y, width: e.width, height: e.height });
const inBox = (b: Box, x: number, y: number): boolean => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;

/** The walls of a scene that stop light, on the board, doors as played. */
function segsOf(s: Src, doors: ReadonlyMap<string, DoorPlay>): Seg[] {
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

export function useLightGlow({ api, runs, scenes, doors, movable, live }: Deps): LightGlow_ {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const deps = useRef({ runs, scenes, doors, movable });
  deps.current = { runs, scenes, doors, movable };
  // Pictures kept by key: a light's, a player's glow's, her sight's.
  const sprites = useRef(new Map<string, HTMLCanvasElement | null>());
  const polys = useRef(new Map<string, readonly number[]>());
  const served = useRef(new Map<string, PlayerGlow | { image: HTMLCanvasElement; k: number; step: number } | "wait" | null>());
  // What the lit scenes are made of, kept between paints (I2, I3, M11).
  const litMemo = useRef(new Memo<LitScene[]>());
  const decoded = useRef(0);
  const walls = useRef(new WeakMap<Src, { doors: ReadonlyMap<string, DoorPlay>; segs: Seg[]; key: string }>());
  const gens = useRef(new WallGen());
  const lastGlow = useRef(new LastShown<PlayerGlow>());
  const lastSight = useRef(new LastShown<{ image: HTMLCanvasElement; k: number; step: number }>());
  // The darkness each scene shows now, and where it eases to.
  const fades = useRef(new Map<string, { from: number; to: number; t0: number }>());
  const frame = useRef(0);
  const ticking = useRef<number | null>(null);
  const t0 = useRef(typeof performance !== "undefined" ? performance.now() : 0);

  /** A served picture by key; `"wait"` while it is decoded (the scene keeps
   *  the one it showed before, `LastShown`). */
  const decode = (key: string, make: () => Promise<PlayerGlow | { image: HTMLCanvasElement; k: number; step: number } | null>): PlayerGlow | { image: HTMLCanvasElement; k: number; step: number } | null | "wait" => {
    const hit = served.current.get(key);
    if (hit !== undefined) return hit;
    served.current.set(key, "wait");
    void make().then((got) => {
      // A few kept, the oldest dropped first: each picture is a canvas of
      // a few pixels a square, and a phone's web view stops drawing canvases
      // once too many are held (the phone test of 2026-11-22: her board
      // drawn as bare paper after a while of moves).
      while (served.current.size >= 6) {
        const oldest = served.current.keys().next().value;
        if (oldest === undefined) break;
        served.current.delete(oldest);
      }
      served.current.set(key, got);
      decoded.current++;
      draw();
    });
    return "wait";
  };

  /** A scene's light-stopping walls and their generation, made again only
   *  when the scene's record or the played doors change. */
  const wallsFor = (s: Src, played: ReadonlyMap<string, DoorPlay>): { segs: Seg[]; key: string } => {
    const hit = walls.current.get(s);
    if (hit && hit.doors === played) return hit;
    const segs = segsOf(s, played);
    const got = { doors: played, segs, key: gens.current.of(s.id, segs) };
    walls.current.set(s, got);
    return got;
  };

  /** The scenes as they are lit now: made again only when the scenes, the
   *  doors, the elements or a decoded picture change. */
  const litScenes = (): LitScene[] => {
    const { runs: gm, scenes: all, doors: played, movable: mine } = deps.current;
    const els = (api.current?.getSceneElements() ?? []) as unknown as El[];
    return litMemo.current.get([gm, all, played, mine, elementsStamp(els as never), decoded.current], () => makeLit(gm, all, played, mine, els));
  };
  const makeLit = (gm: boolean, all: readonly Src[], played: ReadonlyMap<string, DoorPlay>, mine: ((note: string) => boolean) | undefined, els: El[]): LitScene[] => {
    const out: LitScene[] = [];
    if (gm) {
      const lights = boardLights(all);
      const carried = tokensOf(els).flatMap(({ el, token }) => {
        const c = carriedOf(token);
        if (!c) return [];
        const cx = el.x + el.width / 2;
        const cy = el.y + el.height / 2;
        const home = all.filter((s) => inBox(s.box, cx, cy)).sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)[0];
        const v = token.rest["vision"] as Record<string, unknown> | undefined;
        const facing = typeof v?.["facing"] === "number" && Number.isFinite(v["facing"]) ? v["facing"] : 0;
        return home ? [{ id: `tk:${el.id}`, scene: home.id, x: cx, y: cy, ...c, facing }] : [];
      });
      for (const s of all) {
        const gloom = GLOOM[levelOf(s.scene)];
        const k = scaleOf(s.scene.grid);
        const { segs, key: segKey } = gloom > 0 ? wallsFor(s, played) : { segs: [], key: "" };
        const list: GmLight[] = [];
        if (gloom > 0)
          for (const l of [...lights.filter((x) => x.scene === s.id), ...carried.filter((x) => x.scene === s.id)]) {
            const r = Math.max(l.bright, l.dim) * k;
            if (!(r > 0)) continue;
            const key = `${s.id}|${l.x},${l.y},${r},${l.angle},${l.facing}|${segKey}`;
            let poly = polys.current.get(key);
            if (!poly) {
              poly = lightPolygon(l.x, l.y, r, segs, l.angle, l.facing);
              if (polys.current.size > 256) polys.current.clear();
              polys.current.set(key, poly);
            }
            list.push({ id: l.id, x: l.x, y: l.y, r, bright: l.bright * k, color: l.color, flicker: l.flicker, poly });
          }
        out.push({ id: s.id, box: s.box, gloom, darkness: darknessOf(s.scene.rest), gm: true, lights: list, glow: null, sight: null, own: [] });
      }
      return out;
    }
    for (const s of all) {
      const rest = s.scene.rest;
      const gloom = gloomOf(rest);
      const g = rest["glow"] as Record<string, unknown> | undefined;
      let glow: PlayerGlow | null = null;
      if (gloom > 0 && g && typeof g["lit"] === "string" && typeof g["cols"] === "number" && typeof g["rows"] === "number" && typeof g["step"] === "number") {
        const [cols, rows, step] = [g["cols"], g["rows"], g["step"]];
        const lit = g["lit"];
        const core = typeof g["core"] === "string" ? g["core"] : null;
        const waver = g["waver"] === true;
        // The lights' reach, drawn round from their radii (the maintainer,
        // 2026-11-23); none from an older server: the squares' as before.
        const rings = ringsOf(g["rings"]);
        // Each light in its own colour, when the scene says so (decided
        // 2026-11-21): her squares by colour, served only then.
        const tints = Array.isArray(g["tint"]) ? (g["tint"] as unknown[]).flatMap((t) => (t && typeof t === "object" && isHex((t as Record<string, unknown>)["c"]) && typeof (t as Record<string, unknown>)["on"] === "string" ? [{ c: (t as Record<string, string>)["c"]!, on: (t as Record<string, string>)["on"]! }] : [])) : [];
        glow = lastGlow.current.take(
          s.id,
          decode(`g|${cols}|${rows}|${lit}|${core ?? ""}|${tints.map((t) => `${t.c}:${t.on}`).join(",")}|${JSON.stringify(g["rings"] ?? null)}`, async () => {
            const a = await bitsOf(lit, cols * rows);
            const c = core ? await bitsOf(core, cols * rows) : null;
            const hued: Tint[] = [];
            for (const t of tints) {
              const on = await bitsOf(t.on, cols * rows);
              if (on) hued.push({ color: t.c, on });
            }
            const pic = a ? edgePicture(glowAlpha(a, c, cols, rows), squareColours(a.length, WARM, hued), cols, rows, undefined, rings) : null;
            return pic ? { ...pic, step, waver } : null;
          }) as PlayerGlow | null | "wait",
        );
        if (glow) glow = { ...glow, waver };
      } else lastGlow.current.take(s.id, null);
      let sight: { image: HTMLCanvasElement; k: number; step: number } | null = null;
      const fog = rest["fog"] as Record<string, unknown> | undefined;
      const sb = sightBitsOf(fog);
      // Her sight round at the lights' reach where they light it (the
      // maintainer, 2026-11-23); her darkvision's squares as served.
      const gr = gloom > 0 && g && typeof g["lit"] === "string" ? ringsOf(g["rings"]) : [];
      const glit = gr.length > 0 && g ? (g["lit"] as string) : null;
      if (gloom > 0 && sb && fog && typeof fog["cols"] === "number" && typeof fog["rows"] === "number" && typeof fog["step"] === "number") {
        const [cols, rows, step] = [fog["cols"], fog["rows"], fog["step"]];
        sight = lastSight.current.take(
          s.id,
          decode(`s|${cols}|${rows}|${sb}|${glit ?? ""}|${JSON.stringify(g?.["rings"] ?? null)}`, async () => {
            const a = await bitsOf(sb, cols * rows);
            if (!a) return null;
            const alpha = new Uint8ClampedArray(a.length);
            for (let i = 0; i < a.length; i++) alpha[i] = a[i] ? 255 : 0;
            const held = glit ? await bitsOf(glit, cols * rows) : null;
            const pic = held ? edgePicture(alpha, new Uint8ClampedArray(a.length * 3), cols, rows, undefined, gr, { way: "disc", lit: held }) : edgePicture(alpha, new Uint8ClampedArray(a.length * 3), cols, rows);
            return pic ? { ...pic, step } : null;
          }),
        );
      } else lastSight.current.take(s.id, null);
      const own: Box[] = [];
      if (gloom > 0 && mine)
        for (const e of els) {
          const n = nodeData(e);
          if (!n || !isToken(n) || typeof n.file !== "string" || !mine(n.file)) continue;
          const b = boxOf(e);
          if (inBox(s.box, b.x + b.width / 2, b.y + b.height / 2)) own.push(b);
        }
      out.push({ id: s.id, box: s.box, gloom, darkness: darknessOf(rest), gm: false, lights: [], glow, sight, own });
    }
    return out;
  };

  const draw = useCallback((): void => {
    const c = canvas.current;
    const v = live.current;
    if (!c || !v || v.width <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(v.width * dpr);
    const h = Math.round(v.height * dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
      c.style.width = `${v.width}px`;
      c.style.height = `${v.height}px`;
    }
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const now = performance.now();
    const still = reduced();
    const made = performance.now();
    const all = litScenes();
    const making = performance.now() - made;
    let easing = false;
    const dark = (s: LitScene): number => {
      const to = toneOf(s.gloom, s.gm, s.darkness);
      const f = fades.current.get(s.id);
      if (!f) {
        fades.current.set(s.id, { from: to, to, t0: now });
        return to;
      }
      if (f.to !== to) {
        const at = still ? to : f.from + (f.to - f.from) * Math.min(1, (now - f.t0) / FADE_MS);
        fades.current.set(s.id, { from: at, to, t0: now });
        if (still) return to;
        easing = true;
        return at;
      }
      const k = still ? 1 : Math.min(1, (now - f.t0) / FADE_MS);
      if (k < 1) easing = true;
      const e = k * k * (3 - 2 * k);
      return f.from + (f.to - f.from) * e;
    };
    const flicker = !still && flickersInView(all, v) && typeof document !== "undefined" && !document.hidden;
    const sprite = (l: GmLight): HTMLCanvasElement | null => {
      const key = `${l.id}|${l.x},${l.y},${l.r},${l.bright},${l.color ?? ""}|${l.poly.length}:${l.poly[0] ?? 0},${l.poly[l.poly.length - 1] ?? 0},${l.poly[Math.floor(l.poly.length / 2)] ?? 0}`;
      let img = sprites.current.get(key);
      if (img === undefined) {
        img = lightSprite(l);
        if (sprites.current.size > 256) sprites.current.clear();
        sprites.current.set(key, img);
      }
      return img;
    };
    const ms = drawLight(ctx, all, dark, sprite, v, dpr, flicker ? (now - t0.current) / 1000 : null);
    c.dataset["lightMs"] = (ms + making).toFixed(2);
    c.dataset["litMs"] = making.toFixed(2);
    c.dataset["lit"] = String(all.filter((s) => s.gloom > 0).length);
    c.dataset["flicker"] = flicker ? "on" : "off";
    c.dataset["easing"] = easing ? "on" : "off";
    if (easing && !frame.current)
      frame.current = window.requestAnimationFrame(() => {
        frame.current = 0;
        draw();
      });
    // The flicker: a few frames a second while something flickers.
    if (flicker && ticking.current === null) ticking.current = window.setInterval(() => draw(), 1000 / FLICKER_FPS);
    else if (!flicker && ticking.current !== null) {
      window.clearInterval(ticking.current);
      ticking.current = null;
    }
  }, [api, live]);

  useEffect(() => {
    const again = (): void => draw();
    document.addEventListener("visibilitychange", again);
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    mq?.addEventListener?.("change", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      mq?.removeEventListener?.("change", again);
      if (ticking.current !== null) window.clearInterval(ticking.current);
      if (frame.current) window.cancelAnimationFrame(frame.current);
      ticking.current = null;
      frame.current = 0;
    };
  }, [draw]);
  useEffect(() => draw(), [runs, scenes, doors, draw]);

  return { canvas, paint: draw };
}
