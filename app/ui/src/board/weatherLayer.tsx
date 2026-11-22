// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The scenes' weather on the board (ADR 0121 item 11, "As built
// (weather)"): one canvas over the map and the tokens, under the light's
// darkness and glow (its canvas comes next), the grid, the fog and the bars
// (`[PROPOSED]` *chosen in the code*, and in the merge with the light), drawn by
// `weatherDraw.ts`. It moves only while some scene with weather is on the
// screen, the window is shown and motion is not reduced, at this device's
// frame rate (Settings › Board, WEATHER_FPS by default);
// otherwise a still tint is drawn once for the view, and nothing runs.
// Everyone who is served the scene sees its weather (it is not secret).

import { type JSX, type RefObject, useEffect, useRef } from "react";
import { type ViewNow } from "./sceneDraw";
import { type Box } from "./scene";
import { type Weather, sameWeather } from "./weather";
import { type Field, draw, fieldOf, onScreen, step, tint, weatherFps } from "./weatherDraw";
import { motionReduced } from "./videoPlay";

export type WeatherScene = { id: string; box: Box; weather: Weather | null };

type Deps = {
  scenes: readonly WeatherScene[];
  live: RefObject<ViewNow>;
  watch: (cb: (v: ViewNow) => void) => () => void;
  /** This device's frame rate for the weather (Settings › Board), read at
   *  each frame so a change applies to the board already open. */
  fps?: () => number | undefined;
};

/** The soft cloud mist is drawn with: made once, a radial fade. */
let cloudSprite: HTMLCanvasElement | null = null;
function cloud(): HTMLCanvasElement | null {
  if (cloudSprite) return cloudSprite;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.scale(1, 0.5);
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, "rgba(232,236,242,0.9)");
  g.addColorStop(0.6, "rgba(232,236,242,0.35)");
  g.addColorStop(1, "rgba(232,236,242,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  cloudSprite = c;
  return c;
}

export function WeatherCanvas({ scenes, live, watch, fps }: Deps): JSX.Element | null {
  const fpsRef = useRef(fps);
  fpsRef.current = fps;
  const canvas = useRef<HTMLCanvasElement>(null);
  const fields = useRef(new Map<string, { w: Weather; f: Field }>());
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const any = scenes.some((s) => s.weather !== null);
  const key = scenes.map((s) => (s.weather ? `${s.id}:${s.weather.kind}:${s.weather.strength}` : "")).join("|");
  // Each scene's field, made again when its weather changes.
  useEffect(() => {
    const kept = fields.current;
    const ids = new Set<string>();
    let seed = 1;
    for (const s of scenesRef.current) {
      seed++;
      if (!s.weather) continue;
      ids.add(s.id);
      const was = kept.get(s.id);
      if (!was || !sameWeather(was.w, s.weather)) kept.set(s.id, { w: s.weather, f: fieldOf(s.weather, seed * 7919) });
    }
    for (const id of [...kept.keys()]) if (!ids.has(id)) kept.delete(id);
  }, [key]);
  useEffect(() => {
    const c = canvas.current;
    if (!c || !any) return;
    let frame = 0;
    let last = 0;
    let costs = 0;
    let frames = 0;
    let reduced = motionReduced();
    /** Draws the view once; true when something on the screen moves. */
    const paint = (dt: number): boolean => {
      const v = live.current;
      const ctx = c.getContext("2d");
      if (!v || v.width === 0 || !ctx) return false;
      const t0 = performance.now();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(v.width * dpr);
      const h = Math.round(v.height * dpr);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
        c.style.width = `${v.width}px`;
        c.style.height = `${v.height}px`;
      }
      ctx.clearRect(0, 0, w, h);
      const still = reduced || document.hidden;
      let moving = false;
      for (const s of scenesRef.current) {
        if (!s.weather) continue;
        const box = onScreen(s.box, v, dpr);
        const held = fields.current.get(s.id);
        if (!box || !held) continue;
        if (still) {
          tint(ctx, s.weather, box);
          continue;
        }
        step(held.f, dt);
        draw(ctx, held.f, box, dpr, held.f.kind === "mist" ? cloud() : null, { w, h });
        moving = true;
      }
      // The cost of a frame, kept for a test (`data-draw-ms`, the mean of the last ones).
      costs += performance.now() - t0;
      frames++;
      if (frames >= 30) {
        c.dataset["drawMs"] = (costs / frames).toFixed(3);
        costs = 0;
        frames = 0;
      }
      c.dataset["moving"] = moving ? "1" : "0";
      c.dataset["fps"] = String(weatherFps(fpsRef.current?.()));
      return moving;
    };
    const tick = (now: number): void => {
      frame = 0;
      const dt = last === 0 ? 0 : (now - last) / 1000;
      if (last !== 0 && dt < 1 / weatherFps(fpsRef.current?.()) - 0.002) {
        frame = window.requestAnimationFrame(tick);
        return;
      }
      last = now;
      if (paint(dt)) frame = window.requestAnimationFrame(tick);
      else last = 0;
    };
    // A change of the view or of the window: drawn again, and moving again
    // when something on the screen moves.
    const again = (): void => {
      // Running: drawn at once where the view is now, not a tick behind
      // (Fable 2026-11-21 board-ui M13: the weather's edge trailed a pan).
      if (frame) {
        paint(0);
        return;
      }
      if (paint(0)) {
        last = performance.now();
        frame = window.requestAnimationFrame(tick);
      }
    };
    const mq = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    const motion = (): void => {
      reduced = mq?.matches ?? false;
      window.cancelAnimationFrame(frame);
      frame = 0;
      again();
    };
    const stop = watch(() => again());
    document.addEventListener("visibilitychange", motion);
    mq?.addEventListener("change", motion);
    again();
    return () => {
      stop();
      document.removeEventListener("visibilitychange", motion);
      mq?.removeEventListener("change", motion);
      window.cancelAnimationFrame(frame);
      c.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    };
  }, [any, key, live, watch]);
  if (!any) return null;
  return <canvas className="board-scene-weather" ref={canvas} aria-hidden="true" data-testid="board-scene-weather" />;
}
