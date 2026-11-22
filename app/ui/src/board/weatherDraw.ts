// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's weather drawn (ADR 0121 item 11, "As built (weather)"): rain as
// short streaks, snow as small flakes that sway, mist as a few soft clouds
// that drift. Cheap by design (the maintainer's "Verso must be light"):
// each field is a few hundred numbers in typed arrays, moved in place, and
// drawn as one path per scene (rain one stroke, snow one fill) or a handful
// of copies of one soft sprite (mist) — never a gradient or an allocation a
// frame. Positions are in the scene's own unit square, so a field does not
// depend on the zoom; it is drawn clipped to the scene's box on the screen.
// Where nothing moves (the window hidden, "reduce motion") a still tint of
// the weather's colour is drawn instead (`tint`).

import { type Strength, type Weather, type WeatherKind } from "./weather";

/** How many particles a field has, per kind and strength (mist: clouds). */
export const COUNTS: Record<WeatherKind, Record<Strength, number>> = {
  rain: { light: 120, medium: 260, strong: 520 },
  snow: { light: 80, medium: 180, strong: 360 },
  mist: { light: 4, medium: 7, strong: 10 },
};

/** The frames a second the weather is drawn at by default (half a
 *  screen's 60, which rain and snow need no more than). This device's own
 *  is Settings › Board's *Weather frame rate* (ADR 0121 item 11, DECIDED
 *  2026-11-21: configurable, per device, never in the board's file). */
export const WEATHER_FPS = 30;

/** The frame rates Settings offers for the weather. */
export const WEATHER_FPS_CHOICES = [12, 24, 30, 60] as const;

/** The frame rate a setting asks for: one of the choices, else the default. */
export function weatherFps(v: unknown): number {
  return typeof v === "number" && (WEATHER_FPS_CHOICES as readonly number[]).includes(v) ? v : WEATHER_FPS;
}

/** The still tint's opacity, per strength. */
const TINT: Record<Strength, number> = { light: 0.06, medium: 0.11, strong: 0.18 };

/** Each kind's colour (r, g, b). */
const COLOUR: Record<WeatherKind, readonly [number, number, number]> = {
  rain: [176, 196, 222],
  snow: [245, 248, 255],
  mist: [222, 226, 232],
};

/** One scene's weather in motion. */
export type Field = {
  kind: WeatherKind;
  strength: Strength;
  /** Where each particle is, in the scene's unit square. */
  x: Float32Array;
  y: Float32Array;
  /** Each one's speed (scene heights a second; mist: widths) and phase. */
  v: Float32Array;
  p: Float32Array;
  /** Seconds since it began (the sway of snow). */
  t: number;
};

/** A small, fixed generator: the same field for the same seed. */
function random(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** A new field of `w`, every particle somewhere in the square. */
export function fieldOf(w: Weather, seed = 1): Field {
  const n = COUNTS[w.kind][w.strength];
  const r = random(seed);
  const f: Field = { kind: w.kind, strength: w.strength, x: new Float32Array(n), y: new Float32Array(n), v: new Float32Array(n), p: new Float32Array(n), t: 0 };
  for (let i = 0; i < n; i++) {
    f.x[i] = r();
    f.y[i] = r();
    f.p[i] = r() * Math.PI * 2;
    f.v[i] = w.kind === "rain" ? 1.1 + r() * 0.7 : w.kind === "snow" ? 0.05 + r() * 0.08 : 0.008 + r() * 0.02;
  }
  return f;
}

/** The field moved on by `dt` seconds (at most a quarter of one: a frame
 *  late after a pause does not jump). */
export function step(f: Field, dt: number): void {
  const d = Math.max(0, Math.min(0.25, dt));
  f.t += d;
  const n = f.x.length;
  if (f.kind === "mist") {
    for (let i = 0; i < n; i++) {
      let x = f.x[i]! + f.v[i]! * d;
      if (x > 1.3) x -= 1.6;
      f.x[i] = x;
    }
    return;
  }
  // Rain falls slanted by a light wind; snow drifts as it sways.
  const wind = f.kind === "rain" ? 0.12 : 0.02;
  for (let i = 0; i < n; i++) {
    let y = f.y[i]! + f.v[i]! * d;
    let x = f.x[i]! + wind * f.v[i]! * d;
    if (y > 1) y -= 1;
    if (x > 1) x -= 1;
    f.y[i] = y;
    f.x[i] = x;
  }
}

/** What the drawing needs of a 2D context (a canvas's; a test's stub). */
export type Ctx = Pick<
  CanvasRenderingContext2D,
  "save" | "restore" | "beginPath" | "rect" | "clip" | "moveTo" | "lineTo" | "stroke" | "fill" | "fillRect" | "drawImage"
> & { strokeStyle: unknown; fillStyle: unknown; lineWidth: number; globalAlpha: number; lineCap: CanvasLineCap };

/** A scene's box on the screen, in device pixels. */
export type ScreenBox = { x: number; y: number; w: number; h: number };

/** The field drawn in `box` (device pixels; `px` device pixels a screen
 *  pixel), clipped to it; `cloud` is the soft sprite mist is made of. */
export function draw(ctx: Ctx, f: Field, box: ScreenBox, px: number, cloud: CanvasImageSource | null, view: { w: number; h: number } | null = null): void {
  const [r, g, b] = COLOUR[f.kind];
  const n = f.x.length;
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  // The weather's light tint under its particles.
  ctx.fillStyle = `rgba(${r},${g},${b},${TINT[f.strength] * (f.kind === "mist" ? 1 : 0.5)})`;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  if (f.kind === "rain") {
    // A streak's length a fixed share of the scene, within a few pixels.
    const len = Math.max(6 * px, Math.min(28 * px, box.h * 0.035));
    const dx = len * 0.12;
    ctx.strokeStyle = `rgba(${r},${g},${b},0.55)`;
    ctx.lineWidth = Math.max(1, px);
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = box.x + f.x[i]! * box.w;
      const y = box.y + f.y[i]! * box.h;
      ctx.moveTo(x, y - len);
      ctx.lineTo(x + dx, y);
    }
    ctx.stroke();
  } else if (f.kind === "snow") {
    const s = Math.max(1.5 * px, Math.min(4 * px, box.h * 0.004));
    const sway = 0.006;
    ctx.fillStyle = `rgba(${r},${g},${b},0.85)`;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      // Two sizes of flake, by the particle's phase.
      const k = f.p[i]! > Math.PI ? 1 : 0.6;
      const x = box.x + (f.x[i]! + sway * Math.sin(f.t * 1.7 + f.p[i]!)) * box.w;
      const y = box.y + f.y[i]! * box.h;
      ctx.rect(x, y, s * k, s * k);
    }
    ctx.fill();
  } else if (cloud) {
    // A cloud is as wide as half the scene and moves across it.
    const cw = box.w * 0.6;
    const ch = Math.max(box.h * 0.35, cw * 0.4);
    // Seen on a light map too (M16 of the real-app test of 2026-11-21: the
    // drifting mist was barely there).
    ctx.globalAlpha = f.strength === "strong" ? 0.8 : f.strength === "medium" ? 0.65 : 0.5;
    for (let i = 0; i < n; i++) {
      const x = box.x + f.x[i]! * box.w - cw / 2;
      const y = box.y + f.y[i]! * box.h - ch / 2;
      // Zoomed into a large scene a cloud is wider than the screen: only
      // those that meet it are drawn (Fable 2026-11-21 board-ui M13).
      if (view && (x + cw <= 0 || y + ch <= 0 || x >= view.w || y >= view.h)) continue;
      ctx.drawImage(cloud, x, y, cw, ch);
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** The still tint of `w` over `box`: what is drawn where nothing moves. */
export function tint(ctx: Ctx, w: Weather, box: ScreenBox): void {
  const [r, g, b] = COLOUR[w.kind];
  ctx.fillStyle = `rgba(${r},${g},${b},${TINT[w.strength]})`;
  ctx.fillRect(box.x, box.y, box.w, box.h);
}

/** A scene's box on the screen (device pixels) for the view `v`, or null
 *  when it lies wholly outside the view (nothing is drawn, nothing moves). */
export function onScreen(box: { x: number; y: number; width: number; height: number }, v: { scrollX: number; scrollY: number; zoom: number; width: number; height: number }, dpr: number): ScreenBox | null {
  const x = (box.x + v.scrollX) * v.zoom;
  const y = (box.y + v.scrollY) * v.zoom;
  const w = box.width * v.zoom;
  const h = box.height * v.zoom;
  if (x + w <= 0 || y + h <= 0 || x >= v.width || y >= v.height || w <= 0 || h <= 0) return null;
  return { x: x * dpr, y: y * dpr, w: w * dpr, h: h * dpr };
}
