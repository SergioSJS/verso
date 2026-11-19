// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Token vision drawn (ADR 0121 item 10, T12; item 16: not by colour
// alone). One small picture per decoded mask, scaled to the scene with one
// `drawImage` (`fogDraw.ts`), made again only when the served fog or the
// view asked of the server changes, never per pointer move:
//
// - a viewer's squares (a player's served fog, the game master's token
//   view): covered solid; explored and remembered one plain half tint, the
//   map readable under it (no hatch, 2026-11-19); in sight clear: three
//   states told apart by how dark they are, not by colour;
//   each edge drawn soft on its clear side and the picture scaled smoothly
//   (the maintainer, 2026-11-18: "todo quadriculado"; `softMask.ts`), what
//   was served covered never lighter;
// - the players' sight for the game master (decided 2026-11-18): drawn
//   smooth, along the line of sight (`sightShape.ts`), a light tint over it
//   and a strong line along its edge (the line the cue that is no colour);
//   any served square no shape holds as a square, the tint and line the same.

import { edgesOf, layerOf } from "./vision";
import { bitsOf } from "./fog";
import { softPixels } from "./softMask";
import { type EdgeShape, straightEdge } from "./sightEdge";
import { ease, GLIDE_MS, glidingSince, glidingUntil } from "./glide";
import type { Box } from "./scene";
import type { ViewNow } from "./sceneDraw";
import type { Region } from "./sightShape";

/** The players' sight's colours: the tint over it, the line on its edge. */
const TINT = "rgba(255, 214, 102, 0.18)";
const LINE = "rgba(255, 176, 32, 0.9)";
/** The line's width in CSS pixels, at any zoom. */
const LINE_PX = 2;

/** Pixels a square's side gets: 4, or 2 past 512 × 512 squares (a picture
 *  of at most 4 million pixels). */
export const pixelsOf = (cols: number, rows: number): number => (cols * rows <= 512 * 512 ? 4 : 2);

function canvas(w: number, h: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D; img: ImageData } | null {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) return null;
  return { c, g, img: g.createImageData(w, h) };
}

/** The pictures drawn soft (`softMask.ts`): one pixel of edge round them. */
const soft = new WeakSet<CanvasImageSource>();

/** The picture of a viewer's squares (see `layerOf`): covered solid,
 *  explored one plain half tint, each edge soft on its clear side. */
export function layerImage(cols: number, rows: number, layer: Uint8Array, edge?: { shapes: readonly EdgeShape[] | null }): HTMLCanvasElement | null {
  const k = pixelsOf(cols, rows);
  const pic = softPixels(cols, rows, layer, k);
  // The edge of sight straight (sightEdge.ts): along chords of the squares
  // in sight, or along the true sight where the window sweeps it.
  if (edge) straightEdge(pic, cols, rows, layer, k, edge.shapes);
  const { width, height, data } = pic;
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const g = c.getContext("2d");
  if (!g) return null;
  g.putImageData(new ImageData(data, width, height), 0, 0);
  soft.add(c);
  return c;
}

/** A sight changed is faded from the one before over a token's glide, and
 *  lands with it (the maintainer, 2026-11-18: "o contorno vai na frente,
 *  depois o token"): per canvas and `key` (a scene), the picture drawn
 *  before and since when. Not computed again per frame: two pictures mixed. */
type Fade = { from: CanvasImageSource | null; to: CanvasImageSource; t0: number; u: number; seen: number };
const fades = new WeakMap<object, Map<string, Fade>>();
const mid = new Set<Fade>();
/** A picture not drawn for this long is not faded from (a view left). */
const STALE_MS = 600;
let scratch: HTMLCanvasElement | null = null;

const reducedMotion = (): boolean => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/** Whether some sight is still fading: its canvas is drawn again next frame. */
export function fading(): boolean {
  return mid.size > 0;
}

function plain(ctx: CanvasRenderingContext2D, image: CanvasImageSource, x: number, y: number, w: number, h: number): void {
  if (soft.has(image)) {
    const c = image as HTMLCanvasElement;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "low";
    ctx.drawImage(c, 1, 1, c.width - 2, c.height - 2, x, y, w, h);
    return;
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, x, y, w, h);
}

/** How far a fade begun at `t0` is at `t`: the token glide's ease, ending
 *  when the last token on its way lands (at least a glide's time). */
export function fadeAt(t0: number, t: number, until: number): number {
  const end = Math.max(t0 + GLIDE_MS, until);
  return ease((t - t0) / (end - t0));
}

/** A viewer's picture drawn over the scene's squares (x, y, w, h on the
 *  canvas): a soft one scaled smoothly, its edge pixel left out; any other
 *  as before, square by square. With a `key`, a new picture for the same
 *  key fades in from the one before (see `Fade`). */
export function drawMask(ctx: CanvasRenderingContext2D, image: CanvasImageSource, x: number, y: number, w: number, h: number, key?: string): void {
  if (key === undefined) return plain(ctx, image, x, y, w, h);
  const t = typeof performance !== "undefined" ? performance.now() : Date.now();
  let byKey = fades.get(ctx.canvas);
  if (!byKey) fades.set(ctx.canvas, (byKey = new Map()));
  let f = byKey.get(key);
  if (!f || t - f.seen > STALE_MS || reducedMotion()) {
    if (f) mid.delete(f);
    f = { from: null, to: image, t0: t, u: 1, seen: t };
    byKey.set(key, f);
  } else if (f.to !== image) {
    mid.delete(f);
    // Mid-fade, it goes on from whichever picture shows more.
    // Begun with the tokens on their way (a picture that comes a moment
    // after the step is as far on as the token), else now.
    f = { from: f.u >= 0.5 || !f.from ? f.to : f.from, to: image, t0: Math.min(t, glidingSince(t)), u: 0, seen: t };
    byKey.set(key, f);
  }
  f.seen = t;
  if (f.from && f.u < 1) f.u = Math.max(f.u, fadeAt(f.t0, t, glidingUntil()));
  if (!f.from || f.u >= 1) {
    mid.delete(f);
    f.from = null;
    return plain(ctx, image, x, y, w, h);
  }
  mid.add(f);
  // The two mixed exactly (their colour is one): each at its share, added.
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  scratch ??= document.createElement("canvas");
  if (scratch.width !== cw || scratch.height !== ch) {
    scratch.width = cw;
    scratch.height = ch;
  }
  const g = scratch.getContext("2d");
  if (!g) return plain(ctx, image, x, y, w, h);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 1;
  g.clearRect(0, 0, cw, ch);
  g.globalAlpha = 1 - f.u;
  plain(g, f.from, x, y, w, h);
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = f.u;
  plain(g, image, x, y, w, h);
  ctx.drawImage(scratch, 0, 0);
}

/** The picture of the players' sight: a light tint, a line on its edge. */
export function outlineImage(cols: number, rows: number, sight: Uint8Array): HTMLCanvasElement | null {
  const k = pixelsOf(cols, rows);
  const made = canvas(cols * k, rows * k);
  if (!made) return null;
  const { c, g, img } = made;
  const d = img.data;
  const w = cols * k;
  const edges = edgesOf(sight, cols, rows);
  const on = (q: number, r: number): boolean => q >= 0 && r >= 0 && q < cols && r < rows && sight[r * cols + q] === 1;
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const e = edges[r * cols + q]!;
      if (!e) continue;
      for (let y = 0; y < k; y++)
        for (let x = 0; x < k; x++) {
          const o = ((r * k + y) * w + q * k + x) * 4;
          const line = e === 2 && ((x === 0 && !on(q - 1, r)) || (x === k - 1 && !on(q + 1, r)) || (y === 0 && !on(q, r - 1)) || (y === k - 1 && !on(q, r + 1)));
          // The same colours as the smooth shape's (TINT, LINE).
          d[o] = 255;
          d[o + 1] = line ? 176 : 214;
          d[o + 2] = line ? 32 : 102;
          d[o + 3] = line ? 230 : 46;
        }
    }
  g.putImageData(img, 0, 0);
  return c;
}

/** A viewer's squares decoded and drawn: the covered bits, and the sight's
 *  in a scene with vision (`vision`), as one picture. Null: not read. */
export async function viewerImage(cols: number, rows: number, covered: string, sight: string | null, vision: boolean, shapes: readonly EdgeShape[] | null = null): Promise<{ image: HTMLCanvasElement; covered: Uint8Array } | null> {
  const total = cols * rows;
  const cov = covered === "" ? new Uint8Array(total) : await bitsOf(covered, total);
  if (!cov) return null;
  // No vision: covered or clear (T11's squares); with it, explored too.
  const s = vision && sight ? await bitsOf(sight, total) : null;
  const image = layerImage(cols, rows, vision ? layerOf(cov, s) : cov, vision && s ? { shapes } : undefined);
  return image ? { image, covered: cov } : null;
}

/** The players' sight of a scene as smooth shapes, inside its box. */
export type ShapeSet = { box: Box; regions: readonly Region[] };

type Paths = { poly: Path2D; disc: Path2D | null; cone: Path2D | null; sides: Path2D | null };

function pathsOf(r: Region, far: number): Paths {
  const poly = new Path2D();
  for (let i = 0; i < r.poly.length; i += 2) (i === 0 ? poly.moveTo : poly.lineTo).call(poly, r.poly[i]!, r.poly[i + 1]!);
  poly.closePath();
  const [ox, oy] = r.o;
  let disc: Path2D | null = null;
  if (r.range !== null) {
    disc = new Path2D();
    disc.arc(ox, oy, r.range, 0, 2 * Math.PI);
  }
  let cone: Path2D | null = null;
  let sides: Path2D | null = null;
  if (r.angle < 360) {
    const half = (r.angle * Math.PI) / 360;
    const mid = (r.facing * Math.PI) / 180;
    const len = r.range ?? far;
    cone = new Path2D();
    cone.moveTo(ox, oy);
    cone.arc(ox, oy, len * 1.5, mid - half, mid + half);
    cone.closePath();
    sides = new Path2D();
    sides.moveTo(ox + Math.cos(mid - half) * len * 1.5, oy + Math.sin(mid - half) * len * 1.5);
    sides.lineTo(ox, oy);
    sides.lineTo(ox + Math.cos(mid + half) * len * 1.5, oy + Math.sin(mid + half) * len * 1.5);
  }
  return { poly, disc, cone, sides };
}

/** Draws the players' sight as smooth shapes: one picture of the view,
 *  made again only when the shapes, the view or the canvas change (a paint
 *  for anything else draws it as it is, one `drawImage`). Where shapes
 *  overlap the tint is laid once and no line is drawn inside. */
export function shapesPainter(): (ctx: CanvasRenderingContext2D, sets: readonly ShapeSet[], v: ViewNow, dpr: number) => void {
  let layer: HTMLCanvasElement | null = null;
  let made: { sets: readonly ShapeSet[]; key: string } | null = null;
  let paths = new WeakMap<Region, Paths>();
  return (ctx, sets, v, dpr) => {
    if (sets.length === 0) {
      layer = null;
      made = null;
      paths = new WeakMap();
      return;
    }
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    const z = v.zoom * dpr;
    if (W <= 0 || H <= 0 || z <= 0) return;
    const key = `${W}x${H}|${v.scrollX},${v.scrollY}|${z}`;
    if (!layer || !made || made.sets !== sets || made.key !== key) {
      layer ??= document.createElement("canvas");
      if (layer.width !== W || layer.height !== H) {
        layer.width = W;
        layer.height = H;
      }
      const g = layer.getContext("2d");
      if (!g) return;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      g.setTransform(z, 0, 0, z, v.scrollX * z, v.scrollY * z);
      g.lineJoin = "round";
      g.lineWidth = (2 * LINE_PX * dpr) / z;
      g.strokeStyle = LINE;
      for (const set of sets) {
        const far = Math.hypot(set.box.width, set.box.height);
        const box = new Path2D();
        box.rect(set.box.x, set.box.y, set.box.width, set.box.height);
        const ps = set.regions.map((r) => {
          let p = paths.get(r);
          if (!p) paths.set(r, (p = pathsOf(r, far)));
          return p;
        });
        g.save();
        g.clip(box);
        // Each region's edge: the polygon's where in range and cone, the
        // range's circle where in the polygon and cone, the cone's sides
        // where in the polygon and range; twice as wide, its inner half
        // taken away with the insides below.
        const clipped = (clips: (Path2D | null)[], line: Path2D | null): void => {
          if (!line) return;
          g.save();
          for (const c of clips) if (c) g.clip(c);
          g.stroke(line);
          g.restore();
        };
        for (const p of ps) {
          clipped([p.disc, p.cone], p.poly);
          clipped([p.poly, p.cone], p.disc);
          clipped([p.poly, p.disc], p.sides);
        }
        // The insides: what lies under them taken away (lines inside
        // another region too), then the tint laid once.
        g.fillStyle = TINT;
        for (const p of ps) {
          g.save();
          if (p.disc) g.clip(p.disc);
          if (p.cone) g.clip(p.cone);
          g.globalCompositeOperation = "destination-out";
          g.fillStyle = "#000";
          g.fill(p.poly);
          g.globalCompositeOperation = "source-over";
          g.fillStyle = TINT;
          g.fill(p.poly);
          g.restore();
        }
        g.restore();
      }
      made = { sets, key };
    }
    ctx.drawImage(layer, 0, 0);
  };
}
