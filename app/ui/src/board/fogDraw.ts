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
  /** `points`: how many points of a polygon are placed, a dot on each. */
  /** `more`: the other pieces of the stroke previewed. `given`: a scene
   *  with vision, where what he revealed is given to the players beyond
   *  their sight, and he sees it while he paints. */
  | { id: string; box: Box; painted: Painted; preview: FogOp | null; points?: number | undefined; more?: readonly FogOp[] | undefined; given?: boolean | undefined }
  | { box: Box; squares: { cols: number; rows: number; step: number; image: CanvasImageSource } | null; own: readonly Box[] };

/** How the game master's own painted fog is drawn (see above): not at all
 *  (the default), while he paints it, or as the players are served it (the
 *  players' fog switch) — then not in the scenes with vision (`vision`,
 *  their boxes), whose players' view is drawn by token vision. */
export type GmVeil = { mode: "none" | "painting" | "players"; vision: readonly Box[] };

/** The fog's colour, solid. */
export const FOG = "rgb(28,30,40)";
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
/** What he revealed: the light of *Revelar*'s swatch. */
const GIVEN = "rgb(255,255,255)";

let off: HTMLCanvasElement | null = null;
let rim: HTMLCanvasElement | null = null;
/** His fog composed for a view, per canvas drawn on: every scene in view in
 *  one canvas of the view's size (each clipped to its box), its shade and
 *  edge laid once, then copied while the view, the canvas and every scene's
 *  strokes stay (a drag's frames). One canvas whatever the scenes in view:
 *  one per scene, each composed again on every frame of a pan or zoom, made
 *  the cost of a frame grow with the scenes (review 2026-12-06,
 *  render-fog-light 4: 8 scenes held 8 × 20 MB and some 70 full-view
 *  copies a frame). Nothing kept when no scene of his is drawn (the Atlas
 *  bug hunt of 2026-12-03: a canvas made per frame of a drag, never
 *  dropped, held 1.2 GB). `gen`: made before the canvases were reset
 *  (canvasLoss.ts). */
type Kept = { painted: readonly Painted[]; key: string; alpha: number; gen: number; image: HTMLCanvasElement };
const kept = new WeakMap<HTMLCanvasElement, Kept>();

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

/** How many composed fogs are kept for `canvas` (a test's measure): one
 *  while some scene of his is drawn, whatever their number. */
export function fogKeptCount(canvas: HTMLCanvasElement): number {
  return kept.has(canvas) ? 1 : 0;
}

/** The shape being painted, live (a preview, not his fog yet): the fog's
 *  shade for a cover, a light one for a reveal, and a dashed edge round it;
 *  `points`: a dot on each of a polygon's points placed, from the first (a finger's polygon
 *  was placed blind: the review of 2026-12-22). */
function previewShape(c: CanvasRenderingContext2D, o: FogOp, X: (x: number) => number, Y: (y: number) => number, z: number, dpr: number, points: number): void {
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
    if (o[0] === "poly") {
      c.setLineDash([]);
      c.fillStyle = EDGE;
      c.strokeStyle = FOG;
      c.lineWidth = Math.max(1, 1.5 * dpr);
      const pts = o[2];
      for (let i = 0; i < Math.min(points * 2, pts.length); i += 2) {
        c.beginPath();
        c.arc(X(pts[i]!), Y(pts[i + 1]!), 5 * dpr, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      }
    }
  }
  c.restore();
}

/** The edge of `mask` in `color`, `d` pixels wide, just outside it, drawn
 *  on `ctx`. */
function edgeOf(ctx: CanvasRenderingContext2D, mask: HTMLCanvasElement, d: number, color: string): void {
  rim ??= document.createElement("canvas");
  if (rim.width !== mask.width || rim.height !== mask.height) {
    rim.width = mask.width;
    rim.height = mask.height;
  }
  const r = rim.getContext("2d");
  if (!r) return;
  r.clearRect(0, 0, rim.width, rim.height);
  r.globalCompositeOperation = "source-over";
  for (const [x, y] of [[d, 0], [-d, 0], [0, d], [0, -d]] as const) r.drawImage(mask, x, y);
  r.globalCompositeOperation = "destination-out";
  r.drawImage(mask, 0, 0);
  r.globalCompositeOperation = "source-in";
  r.fillStyle = color;
  r.fillRect(0, 0, rim.width, rim.height);
  r.globalCompositeOperation = "source-over";
  ctx.drawImage(rim, 0, 0);
}

/** The game master's fog (composed on `mask`) drawn on `ctx`: one even
 *  shade at `alpha`, then an amber edge just outside it. */
function gmFog(ctx: CanvasRenderingContext2D, mask: HTMLCanvasElement, dpr: number, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(mask, 0, 0);
  ctx.restore();
  edgeOf(ctx, mask, Math.max(1, Math.round(1.5 * dpr)), EDGE);
}

/** What he revealed in a scene with vision (composed on `mask`): a light
 *  tint, as *Revelar*'s own swatch, and a white line over a dark one, seen
 *  on any map. Nothing told him where it was (the review of 2026-12-22). */
function given(ctx: CanvasRenderingContext2D, mask: HTMLCanvasElement, dpr: number): void {
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.drawImage(mask, 0, 0);
  ctx.restore();
  edgeOf(ctx, mask, Math.max(2, Math.round(2.5 * dpr)), FOG);
  edgeOf(ctx, mask, Math.max(1, Math.round(1.5 * dpr)), GIVEN);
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
  // His painted fog: the scenes in view, as the mode shows them.
  const mode = gm?.mode ?? "none";
  const alpha = mode === "painting" ? PAINT_ALPHA : PLAYERS_ALPHA;
  const his: Extract<FogDrawn, { painted: Painted }>[] = [];
  for (const s of scenes) {
    if (!("painted" in s) || !inView(s.box)) continue;
    if (mode === "none" || (mode === "players" && gm?.vision.some((x) => sameBox(x, s.box)))) continue;
    his.push(s);
  }
  if (his.length > 0) {
    // His strokes, composed once for this view on a canvas of their own
    // (a reveal takes fog away from what is under it there, never the
    // grid's lines), then only copied while nothing of it changes.
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const key = `${v.scrollX},${v.scrollY},${v.zoom}|${W}x${H}@${dpr}|` + his.map(({ box: b, given }) => `${b.x},${b.y},${b.width},${b.height}${given ? "g" : ""}`).join(";");
    const gen = lostGeneration();
    let k = kept.get(ctx.canvas);
    const same = k !== undefined && k.key === key && k.alpha === alpha && k.gen === gen && k.painted.length === his.length && his.every((s, i) => k!.painted[i] === s.painted);
    if (!same) {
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
      if (c && g) {
        c.clearRect(0, 0, W, H);
        for (const { box: b, painted } of his) {
          const X = (x: number): number => sx(b.x + x);
          const Y = (y: number): number => sy(b.y + y);
          c.save();
          c.beginPath();
          c.rect(sx(b.x), sy(b.y), b.width * z, b.height * z);
          c.clip();
          c.fillStyle = FOG;
          c.strokeStyle = FOG;
          c.lineCap = "round";
          c.lineJoin = "round";
          if (painted.base === "covered") c.fillRect(sx(b.x), sy(b.y), b.width * z, b.height * z);
          for (const o of painted.ops) {
            c.globalCompositeOperation = o[1] === "reveal" ? "destination-out" : "source-over";
            path(c, o, X, Y, z);
          }
          c.restore();
        }
        g.clearRect(0, 0, W, H);
        gmFog(g, off, dpr, alpha);
        if (mode === "painting" && his.some((s) => s.given && s.painted.ops.some((o) => o[1] === "reveal"))) {
          // What he revealed in the scenes with vision: the same strokes
          // the other way round, on the canvas just used.
          c.clearRect(0, 0, W, H);
          for (const { box: b, painted, given: has } of his) {
            if (!has) continue;
            c.save();
            c.beginPath();
            c.rect(sx(b.x), sy(b.y), b.width * z, b.height * z);
            c.clip();
            c.fillStyle = GIVEN;
            c.strokeStyle = GIVEN;
            c.lineCap = "round";
            c.lineJoin = "round";
            for (const o of painted.ops) {
              c.globalCompositeOperation = o[1] === "cover" ? "destination-out" : "source-over";
              path(c, o, (x) => sx(b.x + x), (y) => sy(b.y + y), z);
            }
            c.restore();
          }
          given(g, off, dpr);
        }
        k = { painted: his.map((s) => s.painted), key, alpha, gen, image };
        kept.set(ctx.canvas, k);
      } else k = undefined;
    }
    if (k) ctx.drawImage(k.image, 0, 0);
    for (const { box: b, preview, points, more } of his) {
      if (!preview) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(sx(b.x), sy(b.y), b.width * z, b.height * z);
      ctx.clip();
      for (const o of [preview, ...(more ?? [])]) previewShape(ctx, o, (x) => sx(b.x + x), (y) => sy(b.y + y), z, dpr, points ?? 0);
      ctx.restore();
    }
  } else {
    // No scene of his drawn in this frame (out of view, gone, his fog
    // hidden): the composed fog let go.
    const k = kept.get(ctx.canvas);
    if (k) {
      k.image.width = 0;
      k.image.height = 0;
      kept.delete(ctx.canvas);
    }
  }
  // A player's served squares.
  for (const s of scenes) {
    if ("painted" in s || !inView(s.box)) continue;
    const b = s.box;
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
  return typeof performance !== "undefined" ? performance.now() - t0 : 0;
}
