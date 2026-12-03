// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The fog drawn over the board (ADR 0121 item 8, step T11a), on the grid's
// canvas, once per frame and only when the view or the fog changed:
//
// - to the game master (decided by the maintainer 2026-11-19: "eu como
//   mestre vejo tudo"), nothing by default: he sees the whole map. While
//   he paints (the Névoa tool), his strokes as he painted them, a light
//   even shade with an amber edge, the map readable under them. In fog
//   mode, his strokes as the players are served them, translucent
//   (`SHADE`, the map read through), with the amber edge — in a scene with
//   no vision; in one with vision what the players see is their sight's
//   (`useVision.tsx`), and his strokes are not drawn here. Never a hatch
//   (2026-11-19: "essas linhas diagonais infernais, tira essa porra"); all
//   on a canvas of the view's size;
// - to a player, the squares she is served, solid, as one small picture
//   (a few pixels a square, its edge soft: `softMask.ts`) scaled to the
//   scene — never a shape per square.
//   Under them she was served nothing anyway: the fog drawn is the edge of
//   what reached her. Her own tokens stay drawn (I3).
//
// While he drags a stroke (a rectangle, the brush, a polygon's sides) the
// shape is drawn live under the pointer (the maintainer's test of
// 2026-11-18: "clico e arrasto e não aparece a pré-seleção"), over his fog
// as it was: that fog, composed once for the view (shade and edge), is kept
// and only copied while the view stays, so a pointer's move redraws no
// stroke of before ("está meio travado"). The stroke is written on release.

import type { FogOp, Painted } from "./fog";
import type { Box } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { drawMask } from "./visionDraw";
import { lostGeneration } from "./canvasLoss";
import { SHADE } from "./softMask";

/** A scene's fog as the canvas draws it. */
export type FogDrawn =
  | { id: string; box: Box; painted: Painted; preview: FogOp | null }
  | { box: Box; squares: { cols: number; rows: number; step: number; image: CanvasImageSource } | null; own: readonly Box[] };

/** How the game master's own painted fog is drawn (see above): not at all
 *  (the default), while he paints it, or as the players are served it (the
 *  players' fog switch) — then not in the scenes with vision (`vision`,
 *  their boxes), whose players' view is drawn by token vision. */
export type GmVeil = { mode: "none" | "painting" | "players"; vision: readonly Box[] };

const FOG = "rgb(28,30,40)";
/** How opaque his strokes are while he paints them: he reads the map
 *  through them. An even shade, no pattern; chosen 2026-11-19 (it was
 *  0.62, hatched, and shown at all times). */
export const PAINT_ALPHA = 0.35;
/** Fog mode: what the players have covered, as translucent as token
 *  vision's players' fog draws it. */
export const PLAYERS_ALPHA = SHADE.covered / 255;
/** The game master's fog is told from a dark map by its edge, not by a
 *  heavier shade: an amber line round it. */
const EDGE = "rgba(251,191,36,0.95)";

let off: HTMLCanvasElement | null = null;
let rim: HTMLCanvasElement | null = null;
/** His fog composed for a view, per canvas drawn on and scene: copied while
 *  the view, the canvas and the strokes stay (a drag's frames). Kept by the
 *  scene's id, never its box: a scene's frame dragged or resized made a new
 *  canvas of the view's size each frame, none dropped (the Atlas bug hunt
 *  of 2026-12-03: 60 frames of a drag held 1.2 GB). A scene not drawn in a
 *  frame is dropped. `gen`: made before the canvases were reset (canvasLoss.ts). */
type Kept = { painted: Painted; key: string; alpha: number; gen: number; image: HTMLCanvasElement };
const kept = new WeakMap<HTMLCanvasElement, Map<string, Kept>>();

/** The scratch canvases let go (a board closed): made again when needed. */
export function releaseFogScratch(): void {
  for (const c of [off, rim]) {
    if (!c) continue;
    c.width = 0;
    c.height = 0;
  }
  off = null;
  rim = null;
}

/** How many composed fogs are kept for `canvas` (a test's measure). */
export function fogKeptCount(canvas: HTMLCanvasElement): number {
  return kept.get(canvas)?.size ?? 0;
}

/** The shape being painted, live (a preview, not his fog yet): the fog's
 *  shade for a cover, a light one for a reveal, and a dashed edge round it. */
function previewShape(c: CanvasRenderingContext2D, o: FogOp, X: (x: number) => number, Y: (y: number) => number, z: number, dpr: number): void {
  const cover = o[1] === "cover";
  c.save();
  c.globalCompositeOperation = "source-over";
  c.fillStyle = cover ? "rgba(28,30,40,0.55)" : "rgba(255,255,255,0.32)";
  c.strokeStyle = cover ? "rgba(28,30,40,0.55)" : "rgba(255,255,255,0.32)";
  c.lineCap = "round";
  c.lineJoin = "round";
  path(c, o, X, Y, z);
  if (o[0] !== "brush") {
    c.setLineDash([6 * dpr, 4 * dpr]);
    c.lineWidth = Math.max(1, 2 * dpr);
    c.strokeStyle = EDGE;
    c.beginPath();
    if (o[0] === "rect") c.rect(X(o[2]), Y(o[3]), o[4] * z, o[5] * z);
    else {
      const pts = o[2];
      for (let i = 0; i < pts.length; i += 2) {
        if (i === 0) c.moveTo(X(pts[0]!), Y(pts[1]!));
        else c.lineTo(X(pts[i]!), Y(pts[i + 1]!));
      }
      c.closePath();
    }
    c.stroke();
  }
  c.restore();
}

/** The game master's fog (composed on `mask`) drawn on `ctx`: one even
 *  shade at `alpha`, then an amber edge just outside it. */
function gmFog(ctx: CanvasRenderingContext2D, mask: HTMLCanvasElement, dpr: number, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(mask, 0, 0);
  ctx.restore();
  rim ??= document.createElement("canvas");
  if (rim.width !== mask.width || rim.height !== mask.height) {
    rim.width = mask.width;
    rim.height = mask.height;
  }
  const r = rim.getContext("2d");
  if (!r) return;
  const d = Math.max(1, Math.round(1.5 * dpr));
  r.clearRect(0, 0, rim.width, rim.height);
  r.globalCompositeOperation = "source-over";
  for (const [x, y] of [[d, 0], [-d, 0], [0, d], [0, -d]] as const) r.drawImage(mask, x, y);
  r.globalCompositeOperation = "destination-out";
  r.drawImage(mask, 0, 0);
  r.globalCompositeOperation = "source-in";
  r.fillStyle = EDGE;
  r.fillRect(0, 0, rim.width, rim.height);
  r.globalCompositeOperation = "source-over";
  ctx.drawImage(rim, 0, 0);
}

function path(c: CanvasRenderingContext2D, o: FogOp, X: (x: number) => number, Y: (y: number) => number, z: number): void {
  c.beginPath();
  if (o[0] === "rect") {
    c.rect(X(o[2]), Y(o[3]), o[4] * z, o[5] * z);
    c.fill();
    return;
  }
  const pts = o[0] === "poly" ? o[2] : o[3];
  for (let i = 0; i < pts.length; i += 2) {
    if (i === 0) c.moveTo(X(pts[0]!), Y(pts[1]!));
    else c.lineTo(X(pts[i]!), Y(pts[i + 1]!));
  }
  if (o[0] === "poly") {
    c.closePath();
    c.fill("evenodd");
    return;
  }
  if (pts.length === 2) c.lineTo(X(pts[0]!) + 0.01, Y(pts[1]!));
  c.lineWidth = o[2] * 2 * z;
  c.stroke();
}

const sameBox = (a: Box, b: Box): boolean => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** The fog of `scenes` in the view `v`; the time it took, in ms. `gm`: how
 *  his painted fog is drawn (none when left out). */
export function drawFogs(ctx: CanvasRenderingContext2D, scenes: readonly FogDrawn[], v: ViewNow, dpr: number, gm?: GmVeil | null): number {
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  const z = v.zoom * dpr;
  if (v.width <= 0 || z <= 0) return 0;
  const sx = (x: number): number => (x + v.scrollX) * z;
  const sy = (y: number): number => (y + v.scrollY) * z;
  const vx0 = -v.scrollX;
  const vy0 = -v.scrollY;
  const vx1 = vx0 + v.width / v.zoom;
  const vy1 = vy0 + v.height / v.zoom;
  const inView = (b: Box): boolean => b.x < vx1 && b.x + b.width > vx0 && b.y < vy1 && b.y + b.height > vy0;
  const drawnNow = new Set<string>();
  for (const s of scenes) {
    if (!inView(s.box)) continue;
    const b = s.box;
    if ("painted" in s) {
      const mode = gm?.mode ?? "none";
      if (mode === "none" || (mode === "players" && gm?.vision.some((x) => sameBox(x, b)))) continue;
      const alpha = mode === "painting" ? PAINT_ALPHA : PLAYERS_ALPHA;
      const X = (x: number): number => sx(b.x + x);
      const Y = (y: number): number => sy(b.y + y);
      // His strokes, composed once for this view on a canvas of their own
      // (a reveal takes fog away from what is under it there, never the
      // grid's lines), then only copied while nothing of it changes.
      const W = ctx.canvas.width;
      const H = ctx.canvas.height;
      const key = `${b.x},${b.y},${b.width},${b.height}|${v.scrollX},${v.scrollY},${v.zoom}|${W}x${H}@${dpr}`;
      let held = kept.get(ctx.canvas);
      if (!held) kept.set(ctx.canvas, (held = new Map()));
      const sid = s.id;
      drawnNow.add(sid);
      const gen = lostGeneration();
      let k = held.get(sid);
      if (!k || k.painted !== s.painted || k.key !== key || k.alpha !== alpha || k.gen !== gen) {
        off ??= document.createElement("canvas");
        if (off.width !== W || off.height !== H) {
          off.width = W;
          off.height = H;
        }
        const c = off.getContext("2d");
        const image = k?.image ?? document.createElement("canvas");
        if (image.width !== W || image.height !== H) {
          image.width = W;
          image.height = H;
        }
        const g = image.getContext("2d");
        if (!c || !g) continue;
        c.clearRect(0, 0, W, H);
        c.save();
        c.beginPath();
        c.rect(sx(b.x), sy(b.y), b.width * z, b.height * z);
        c.clip();
        c.fillStyle = FOG;
        c.strokeStyle = FOG;
        c.lineCap = "round";
        c.lineJoin = "round";
        if (s.painted.base === "covered") c.fillRect(sx(b.x), sy(b.y), b.width * z, b.height * z);
        for (const o of s.painted.ops) {
          c.globalCompositeOperation = o[1] === "reveal" ? "destination-out" : "source-over";
          path(c, o, X, Y, z);
        }
        c.restore();
        g.clearRect(0, 0, W, H);
        gmFog(g, off, dpr, alpha);
        k = { painted: s.painted, key, alpha, gen, image };
        held.set(sid, k);
      }
      ctx.drawImage(k.image, 0, 0);
      if (s.preview) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(sx(b.x), sy(b.y), b.width * z, b.height * z);
        ctx.clip();
        previewShape(ctx, s.preview, X, Y, z, dpr);
        ctx.restore();
      }
      continue;
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx(b.x), sy(b.y), b.width * z, b.height * z);
    ctx.clip();
    if (!s.squares) {
      // Not read: the scene covered whole.
      ctx.fillStyle = FOG;
      ctx.fillRect(sx(b.x), sy(b.y), b.width * z, b.height * z);
    } else {
      const q = s.squares;
      drawMask(ctx, q.image, sx(b.x), sy(b.y), q.cols * q.step * z, q.rows * q.step * z);
    }
    // Her own tokens: hers to see wherever they stand.
    // Round, as a token is drawn: a square hole showed the board's paper in
    // its corners.
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "#000";
    for (const t of s.own) {
      ctx.beginPath();
      ctx.ellipse(sx(t.x + t.width / 2), sy(t.y + t.height / 2), (t.width * z) / 2, (t.height * z) / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.restore();
  }
  // The scenes not drawn in this frame (out of view, gone, his fog hidden):
  // their composed fog let go.
  const now = kept.get(ctx.canvas);
  if (now)
    for (const [sid, k] of now) {
      if (drawnNow.has(sid)) continue;
      k.image.width = 0;
      k.image.height = 0;
      now.delete(sid);
    }
  return typeof performance !== "undefined" ? performance.now() - t0 : 0;
}
