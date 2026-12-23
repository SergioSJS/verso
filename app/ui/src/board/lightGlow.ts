// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// How the light looks (ADR 0121 item 11, the maintainer's B, C and D of
// 2026-11-20), drawn on a canvas of its own under the grid's (so a flicker
// paints this canvas alone):
//
// - **the darkness** over a dim or dark scene: a player's a little in
//   Penumbra and a lot in Escuro; the game master's translucent, so he
//   still sees everything (`DARKNESS`). It eases to a new level in about a
//   second (E), for everyone, each window easing its own;
// - **the glow** of each light lifts the darkness where it lights — the
//   map shown clearly — and warms it in its colour, a bright core fading
//   to its dim radius. For him each light is a radial picture clipped to
//   its polygon among the walls that stop light (`lightSweep.ts`); for a
//   player it is the picture of the squares she is served (`verso.scene.
//   glow`: lit, and within a bright core), its falloff made from the
//   distances to their edges, so nothing of a light — its place, radius,
//   colour or what lies behind a wall — is drawn that she was not served;
// - **the flicker** (D): a light marked to flicker (*Tremula*) wavers by a
//   few percent in strength and reach; a player's served glow wavers as one
//   when it says so (`waver`). A few frames a second of compositing, no
//   geometry: only the pictures already made are drawn again.
//
// Light: a player's picture is made once per change (by the squares
// served) at a small size and scaled; his lights are drawn from their
// polygons at the screen's resolution, a clip and a gradient each, so a
// shadow's edge along a wall stays sharp at any zoom; a frame is a fill, a
// few `drawImage`s and a clip per light.

import type { Box } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { drawEdgePicture } from "./lightEdge";
import { toneOf } from "./lightLook";
import { DIM } from "./softMask";
import { drawMask } from "./visionDraw";

/** How dark a scene is drawn, by its gloom (0 day, 1 dim, 2 dark): a
 *  player's, and the game master's (translucent: he sees all), at the
 *  default darkness; a scene's own is `lightLook.ts toneOf`. */
export { TONES as DARKNESS } from "./lightLook";
/** The darkness's colour: a night blue, near black. */
const NIGHT = [6, 8, 22] as const;
/** How much of the darkness her sight lifts where it holds no light (what
 *  her darkvision shows, and her own token). */
export const SIGHT_LIFT = 0.5;
/** How much of it is lifted where she only remembers the map. The veil of
 *  what she explored (`softMask.ts` `DIM`) already tells it from what she
 *  sees: with the whole darkness under it 7 % of the map was left, darker
 *  than the fog round it (the review of 2026-12-22). A third is left now:
 *  lighter than the fog, darker than what her darkvision shows. */
export const EXPLORED_LIFT = 0.6;

/** A viewer's veil over a scene as the board draws it (`visionDraw.ts`
 *  `layerImage`, its look `SOLID`): clear in sight, `DIM` where explored,
 *  solid where covered. */
export type Veil = { image: HTMLCanvasElement | CanvasImageSource; cols: number; rows: number; step: number };

/** How opaque the veil is drawn as an eraser of the darkness, so that where
 *  it is `DIM` a player's darkness is left at `1 - EXPLORED_LIFT` of its
 *  tone `player`; `laid`: the darkness already laid there (the game
 *  master's own is lighter: both come to the same map remembered). Where
 *  the veil is clear nothing is lifted, where it is solid nothing shows. */
export function memoryLift(player: number, laid: number): number {
  if (laid <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - (player * (1 - EXPLORED_LIFT)) / laid) / (DIM / 255));
}
/** How much a light lifts the darkness at its core (the map shown clearly),
 *  and how strongly it warms the map in its colour. */
const LIFT = 1;
const TINT = 0.3;

const holds = (poly: readonly number[], x: number, y: number): boolean => {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [poly[i]!, poly[i + 1]!, poly[j]!, poly[j + 1]!];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const kept = new WeakMap<readonly GmLight[], readonly number[]>();
/** How strongly each light warms the map, so that lights standing together
 *  warm it as much as one does: laid one over the other, the torches of a
 *  party in one room turned the map and every face orange (2026-12-22).
 *  `m` counts the lights at a light's centre: itself, and each other that
 *  reaches it, less the farther it stands; `m` of its share laid over each
 *  other come to `TINT`. The darkness is still lifted by each in full. */
export function tintShares(lights: readonly GmLight[]): readonly number[] {
  const had = kept.get(lights);
  if (had) return had;
  const out = lights.map((l) => {
    let m = 1;
    for (const o of lights) {
      if (o === l || !(o.r > 0)) continue;
      const far = Math.hypot(o.x - l.x, o.y - l.y) / o.r;
      if (far < 1 && holds(o.poly, l.x, l.y)) m += 1 - far;
    }
    return 1 - (1 - TINT) ** (1 / m);
  });
  kept.set(lights, out);
  return out;
}
/** A light with no colour is warm: a torch's. */
export const WARM = "#ffad4d";
/** How long a new level takes to settle (E), in milliseconds. */
export const FADE_MS = 1000;
/** The flicker's frames a second, and its strength (a few percent). */
export const FLICKER_FPS = 12;
const WAVER = 0.07;

/** A light as the game master is drawn it: its place and radii in board
 *  units, its colour and flicker, its polygon (x, y pairs; empty: none). */
export type GmLight = { id: string; x: number; y: number; r: number; bright: number; color: string | null; flicker: boolean; poly: readonly number[] };

/** A player's served glow of a scene, decoded: its squares' picture, `k`
 *  pixels a square and one pixel of edge, its edges straight
 *  (`lightEdge.ts`). */
export type PlayerGlow = { image: HTMLCanvasElement; k: number; step: number; waver: boolean };

/** A served picture's width and height on the canvas (`z`: the zoom). */
const sizeOf = (p: { image: HTMLCanvasElement; k: number; step: number }, z: number): [number, number] => [((p.image.width - 2) / p.k) * p.step * z, ((p.image.height - 2) / p.k) * p.step * z];

/** A scene as the light is drawn over it. */
export type LitScene = {
  id: string;
  box: Box;
  /** 0 daylight, 1 dim, 2 dark. */
  gloom: number;
  /** The scene's darkness, the players' at Escuro (`lightLook.ts`). */
  darkness: number;
  /** His (translucent darkness, every light) or hers (her served glow). */
  gm: boolean;
  lights: readonly GmLight[];
  glow: PlayerGlow | null;
  /** Whether she is served her sight of it (a scene with vision): it lifts
   *  the darkness a part, wherever her veil does not cover. */
  sees: boolean;
  /** Her own tokens' boxes: never drawn as dark as the floor. */
  own: readonly Box[];
};

const hex = (c: string): [number, number, number] => {
  const n = Number.parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const canvas = (w: number, h: number): HTMLCanvasElement | null => {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
};

/** A light's polygon as a path about its own centre, kept by its polygon
 *  (the polygons are kept by `useLightGlow.ts` while the walls hold). */
const paths = new WeakMap<readonly number[], Path2D>();
const pathOf = (l: GmLight): Path2D | null => {
  if (typeof Path2D === "undefined") return null;
  let p = paths.get(l.poly);
  if (!p) {
    p = new Path2D();
    p.moveTo(l.poly[0]! - l.x, l.poly[1]! - l.y);
    for (let i = 2; i < l.poly.length; i += 2) p.lineTo(l.poly[i]! - l.x, l.poly[i + 1]! - l.y);
    p.closePath();
    paths.set(l.poly, p);
  }
  return p;
};

/** A light drawn for the game master: its colour fading from its core to
 *  its reach, clipped to its polygon, at the screen's own resolution — a
 *  picture made small and scaled up blurred the walls' edge into a step
 *  where its shadow met a wall (the maintainer, 2026-11-23). `(cx, cy)`:
 *  its centre on the canvas; `s`: canvas pixels a board unit. */
export function drawGmLight(ctx: CanvasRenderingContext2D, l: GmLight, cx: number, cy: number, s: number): boolean {
  if (!(l.r > 0) || l.poly.length < 6) return false;
  const path = pathOf(l);
  if (!path) return false;
  const [r, gr, b] = hex(l.color ?? WARM);
  const core = Math.max(0, Math.min(0.9, l.bright / l.r));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.clip(path);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, l.r);
  grad.addColorStop(0, `rgba(${r},${gr},${b},1)`);
  if (core > 0) grad.addColorStop(core, `rgba(${r},${gr},${b},0.88)`);
  grad.addColorStop(core + (1 - core) * 0.55, `rgba(${r},${gr},${b},0.4)`);
  grad.addColorStop(1, `rgba(${r},${gr},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(-l.r, -l.r, 2 * l.r, 2 * l.r);
  ctx.restore();
  return true;
}

/** Each square's distance in squares to the nearest square not `on`
 *  (chamfer 1–√2, two passes; past the border counts as `on`): the
 *  glow's falloff from its edges. */
export function distances(on: Uint8Array, cols: number, rows: number): Float32Array {
  const d = new Float32Array(on.length);
  const far = cols + rows;
  for (let i = 0; i < on.length; i++) d[i] = on[i] ? far : 0;
  const D = Math.SQRT2;
  // Past the scene's border is no edge (a glow does not fade there).
  const at = (c: number, r: number): number => (c < 0 || r < 0 || c >= cols || r >= rows ? far : d[r * cols + c]!);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (!d[i]) continue;
      d[i] = Math.min(d[i]!, at(c - 1, r) + 1, at(c, r - 1) + 1, at(c - 1, r - 1) + D, at(c + 1, r - 1) + D);
    }
  for (let r = rows - 1; r >= 0; r--)
    for (let c = cols - 1; c >= 0; c--) {
      const i = r * cols + c;
      if (!d[i]) continue;
      d[i] = Math.min(d[i]!, at(c + 1, r) + 1, at(c, r + 1) + 1, at(c + 1, r + 1) + D, at(c - 1, r + 1) + D);
    }
  return d;
}

/** How far into a glow with no core its strength rises, in squares. */
const RAMP = 6;

/** A player's glow's strength per square (0–255): the core strong, the
 *  rest of what is lit fading from the core's edge to the lit edge, a
 *  glow with no core rising from its edge — made from the squares alone. */
export function glowAlpha(lit: Uint8Array, core: Uint8Array | null, cols: number, rows: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(lit.length);
  const toDark = distances(lit, cols, rows);
  let notCore: Float32Array | null = null;
  if (core && core.some((v) => v)) {
    const off = new Uint8Array(core.length);
    for (let i = 0; i < core.length; i++) off[i] = core[i] ? 0 : 1;
    notCore = distances(off, cols, rows);
  }
  for (let i = 0; i < lit.length; i++) {
    if (!lit[i]) continue;
    if (core && core[i]) {
      out[i] = 255;
      continue;
    }
    const e = toDark[i]!;
    if (notCore) {
      const c = notCore[i]!;
      out[i] = Math.round(255 * (0.15 + 0.7 * (e / (e + c))));
    } else out[i] = Math.round(255 * Math.min(0.6, (0.15 + 0.45 * Math.min(1, e / RAMP))));
  }
  return out;
}

/** A served colour of a player's glow (the scene's *each light in its own
 *  colour*, decided 2026-11-21): `#rrggbb` and its squares. */
export type Tint = { color: string; on: Uint8Array };

/** Whether a served colour is `#rrggbb` (anything else is drawn warm). */
export const isHex = (c: unknown): c is string => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c);

/** The colour of each square, as `[r, g, b]` triples: `color`, and where a
 *  tint holds a square, the tint's. */
export function squareColours(n: number, color: string, tints: readonly Tint[] = []): Uint8ClampedArray {
  const out = new Uint8ClampedArray(n * 3);
  const [r, gr, b] = hex(color);
  for (let i = 0; i < n; i++) {
    out[i * 3] = r;
    out[i * 3 + 1] = gr;
    out[i * 3 + 2] = b;
  }
  for (const t of tints) {
    if (!isHex(t.color)) continue;
    const [tr, tg, tb] = hex(t.color);
    for (let i = 0; i < n && i < t.on.length; i++)
      if (t.on[i]) {
        out[i * 3] = tr;
        out[i * 3 + 1] = tg;
        out[i * 3 + 2] = tb;
      }
  }
  return out;
}

/** A picture of `alpha` per square in `color` (or, where a tint holds a
 *  square, the tint's), one pixel a square (drawn scaled, smoothly). */
export function alphaImage(alpha: Uint8ClampedArray, cols: number, rows: number, color: string = WARM, tints: readonly Tint[] = []): HTMLCanvasElement | null {
  const c = canvas(cols, rows);
  const g = c?.getContext("2d");
  if (!c || !g) return null;
  const rgb = squareColours(alpha.length, color, tints);
  const data = new Uint8ClampedArray(cols * rows * 4);
  for (let i = 0; i < alpha.length; i++) {
    data[i * 4] = rgb[i * 3]!;
    data[i * 4 + 1] = rgb[i * 3 + 1]!;
    data[i * 4 + 2] = rgb[i * 3 + 2]!;
    data[i * 4 + 3] = alpha[i]!;
  }
  g.putImageData(new ImageData(data, cols, rows), 0, 0);
  return c;
}

/** The flicker's factor at `t` seconds for a light of phase `p`: about 1,
 *  within a few percent; 1 when still. */
export function wavered(t: number, p: number): number {
  const s = Math.sin(2 * Math.PI * 1.3 * t + p) * 0.5 + Math.sin(2 * Math.PI * 3.7 * t + 2.3 * p) * 0.33 + Math.sin(2 * Math.PI * 7.9 * t + 0.7 * p) * 0.17;
  return 1 + WAVER * s;
}

/** A light's phase from its id, so two torches do not waver together. */
export function phaseOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 6283) / 1000;
}

/** Everything drawn this frame: the scenes, each one's darkness now (the
 *  fade's value), the time for the flicker (null: still), and the veil a
 *  viewer's squares are drawn with (`veilOf`; none: nothing remembered).
 *  How long it took, in milliseconds.
 *
 *  Her sight has no picture of its own: the veil above this canvas is solid
 *  wherever she sees nothing, so what her sight lifts is lifted over the
 *  whole scene, and the veil itself, drawn as an eraser, lifts the rest
 *  where she remembers the map. One picture for both, so no edge of the one
 *  can lie beside the other's (the band between a token's darkvision and a
 *  torch's circle, the review of 2026-12-22). */
export function drawLight(ctx: CanvasRenderingContext2D, scenes: readonly LitScene[], dark: (s: LitScene) => number, v: ViewNow, dpr: number, t: number | null, veilOf: (scene: string) => Veil | null = () => null): number {
  const t0 = performance.now();
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const z = v.zoom * dpr;
  const X = (x: number): number => (x + v.scrollX) * z;
  const Y = (y: number): number => (y + v.scrollY) * z;
  for (const s of scenes) {
    const a = dark(s);
    const bx = X(s.box.x);
    const by = Y(s.box.y);
    const bw = s.box.width * z;
    const bh = s.box.height * z;
    if (a <= 0.001 || bx > W || by > H || bx + bw < 0 || by + bh < 0) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bx, by, bw, bh);
    ctx.clip();
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    const laid = s.sees ? a * (1 - SIGHT_LIFT) : a;
    ctx.fillStyle = `rgba(${NIGHT[0]},${NIGHT[1]},${NIGHT[2]},${laid})`;
    ctx.fillRect(bx, by, bw, bh);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "medium";
    // The darkness lifted: what is remembered, her own tokens, every glow.
    ctx.globalCompositeOperation = "destination-out";
    const veil = veilOf(s.id);
    if (veil) {
      // A player's tone now, whoever looks (his darkness eases as hers).
      const his = s.gm ? toneOf(s.gloom, true, s.darkness) : 0;
      ctx.globalAlpha = memoryLift(his > 0 ? (a * toneOf(s.gloom, false, s.darkness)) / his : a, laid);
      drawMask(ctx, veil.image, bx, by, veil.cols * veil.step * z, veil.rows * veil.step * z);
    }
    if (s.own.length > 0) {
      ctx.globalAlpha = SIGHT_LIFT;
      ctx.fillStyle = "#000";
      // Round, as a token is drawn: a square lit its corners on the floor.
      ctx.beginPath();
      for (const o of s.own) {
        const rx = (o.width * z) / 2;
        const ry = (o.height * z) / 2;
        ctx.moveTo(X(o.x) + 2 * rx, Y(o.y) + ry);
        ctx.ellipse(X(o.x) + rx, Y(o.y) + ry, rx, ry, 0, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    const glows = (draw: (img: HTMLCanvasElement, x: number, y: number, w: number, h: number, padded?: boolean) => void, k: number, shares: readonly number[] | null = null): void => {
      for (const [i, l] of s.lights.entries()) {
        const f = t !== null && l.flicker ? wavered(t, phaseOf(l.id)) : 1;
        const g = 1 + (f - 1) * 0.5;
        const r = l.r * g * z;
        const cx = X(l.x);
        const cy = Y(l.y);
        if (cx + r < 0 || cy + r < 0 || cx - r > W || cy - r > H) continue;
        ctx.globalAlpha = Math.min(1, (shares?.[i] ?? k) * f);
        drawGmLight(ctx, l, cx, cy, g * z);
      }
      if (s.glow) {
        const f = t !== null && s.glow.waver ? wavered(t, 0) : 1;
        ctx.globalAlpha = Math.min(1, k * f);
        const [gw, gh] = sizeOf(s.glow, z);
        const g = s.glow.image;
        draw(g, bx, by, gw, gh, true);
      }
    };
    const put = (img: HTMLCanvasElement, x: number, y: number, w: number, h: number, padded = false): void => (padded ? drawEdgePicture(ctx, { image: img, k: 1 }, x, y, w, h) : ctx.drawImage(img, x, y, w, h));
    glows(put, LIFT);
    // Warmed in the light's colour over the map.
    ctx.globalCompositeOperation = "source-over";
    glows(put, TINT, s.lights.length > 1 ? tintShares(s.lights) : null);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  return performance.now() - t0;
}

/** Whether anything drawn flickers now. */
export const flickers = (scenes: readonly LitScene[]): boolean => scenes.some((s) => s.gloom > 0 && (s.glow?.waver === true || s.lights.some((l) => l.flicker)));
