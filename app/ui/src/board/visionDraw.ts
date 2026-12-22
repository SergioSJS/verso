// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Token vision drawn (ADR 0121 item 10, T12; item 16: not by colour
// alone). One small picture per decoded mask, scaled to the scene with one
// `drawImage` (`fogDraw.ts`), made again only when the served fog or the
// view asked of the server changes, never per pointer move:
//
// - a viewer's squares (a player's served fog, the game master's token
//   view): covered solid; explored and remembered an even half shade, the
//   map readable under it (no hatch: the maintainer, 2026-11-19); in sight
//   clear. Three states told apart by how dark they are, not by colour;
//   each edge drawn soft on its clear side and the picture scaled smoothly
//   (the maintainer, 2026-11-18: "todo quadriculado"; `softMask.ts`), what
//   was served covered never lighter;
// - the players' fog for the game master (his switch, decided by the
//   maintainer 2026-11-19): their view as a viewer's squares, above, and
//   their sight's edge drawn smooth, along the line of sight
//   (`sightShape.ts`), one thin line (the cue that is no colour); inside
//   it nothing, what they see is clear.

import { lostGeneration } from "./canvasLoss";
import { layerOf } from "./vision";
import { bitsOf } from "./fog";
import { type Look, PX, SOLID, softPixels } from "./softMask";
import { type EdgeShape, straightEdge, straightRegion } from "./sightEdge";
import type { SightGlow } from "../bindings";
import { type Ring, inCone, ringDisc, servedRound } from "./lightEdge";
import type { Box } from "./scene";
import type { ViewNow } from "./sceneDraw";
import type { Region } from "./sightShape";

/** The players' sight's edge: its colour. */
const LINE = "rgba(255, 176, 32, 0.9)";
/** The line's width in CSS pixels, at any zoom. */
const LINE_PX = 2;

/** Pixels a square's side gets: 4, or 2 past 512 × 512 squares (a picture
 *  of at most 4 million pixels). */
export const pixelsOf = (cols: number, rows: number): number => (cols * rows <= 512 * 512 ? 4 : 2);

/** The pictures drawn soft (`softMask.ts`): one pixel of edge round them. */
const soft = new WeakSet<CanvasImageSource>();

/** How far inside a light's reach a square's centre is to be wholly in its
 *  disc (its fade and half a diagonal), and how far out from the reach no
 *  square is touched by it, in squares. */
const RING_IN = 1.7;
const RING_OUT = 1.5;
/** How far past the reach what lies beyond it is looked for, in turn. */
const BEYOND = [0.1, 0.6, 1.1, RING_OUT] as const;
const EPS = 1e-9;

/** The picture of a viewer's squares (see `layerOf`): covered solid,
 *  explored an even half shade (or as `look` says), each edge soft on its
 *  clear side. */
/** Her sight round at the lights' reach (the maintainer, 2026-11-23): in
 *  the squares a light holds (`lit`) and that border what she does not
 *  see, the veil comes back beyond the lights' discs as it is beyond her
 *  sight — so the edge of what she sees in the dark is the lights' circle,
 *  not the squares' steps. Only darker: nothing more is shown. */
function roundSight(pic: { width: number; data: Uint8ClampedArray }, cols: number, rows: number, layer: Uint8Array, k: number, rings: readonly Ring[], lit: Uint8Array, look: Look): void {
  const PW = pic.width;
  const out = new Uint32Array(pic.data.buffer, pic.data.byteOffset, pic.data.byteLength >> 2);
  const toneOf = (kind: number): number => (kind === 1 ? look.covered : kind === 2 ? look.explored : -1);
  const squareAt = (x: number, y: number): number => Math.min(rows - 1, Math.max(0, Math.floor(y))) * cols + Math.min(cols - 1, Math.max(0, Math.floor(x)));
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const i = r * cols + q;
      if (layer[i] !== 0 || !lit[i]) continue;
      // Wholly inside a light's disc: nothing to round.
      if (rings.some((g) => g.angle >= 360 && g.dim - Math.hypot(q + 0.5 - g.x, r + 0.5 - g.y) > RING_IN)) continue;
      // Beside a square not in sight (covered wins): a cone's sides.
      let beside = -1;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const y = r + dy;
          const x = q + dx;
          if (y < 0 || y >= rows || x < 0 || x >= cols) continue;
          beside = Math.max(beside, toneOf(layer[y * cols + x]!));
        }
      for (let yy = 0; yy < k; yy++)
        for (let xx = 0; xx < k; xx++) {
          const X = q * k + xx;
          const Y = r * k + yy;
          const px = (X + 0.5) / k;
          const py = (Y + 0.5) / k;
          const held = ringDisc(rings, px, py) / 255;
          if (held >= 1) continue;
          // What lies beyond the circle, straight out from its centre: the
          // fade is wider than a square, so the squares beside are not all
          // it crosses (a torch's circle in small teeth). In sight there
          // (her darkvision, another light): the light is no edge, whatever
          // lies beside the square (the review of 2026-12-22: a dark band
          // between a token's darkvision and a torch's circle, by a wall).
          // Off every circle (a cone's sides), the squares beside say it.
          let beyond = -1;
          let told = false;
          for (const g of rings) {
            const dx = px - g.x;
            const dy = py - g.y;
            const d = Math.hypot(dx, dy);
            if (d < EPS || Math.abs(d - g.dim) > RING_OUT || !inCone(g, dx, dy)) continue;
            told = true;
            // The first square out there that no light holds: a wall a square
            // further on is not what this edge borders.
            for (const out of BEYOND) {
              const f = (g.dim + out) / d;
              const j = squareAt(g.x + dx * f, g.y + dy * f);
              if (out < RING_OUT && layer[j] === 0 && lit[j]) continue;
              beyond = Math.max(beyond, toneOf(layer[j]!));
              break;
            }
          }
          if (!told) beyond = beside;
          if (beyond < 0) continue;
          // The veil's colour with it (`PX`): a pixel that was clear holds
          // no colour, and its alpha alone drew it black (the real-Mac
          // review of 2026-11-23: black steps along the torch's circle).
          const at = (Y + 1) * PW + X + 1;
          const a = Math.round((1 - held) * beyond);
          if (a > pic.data[at * 4 + 3]!) out[at] = PX[a]!;
        }
    }
}

export function layerImage(cols: number, rows: number, layer: Uint8Array, edge?: { shapes: readonly EdgeShape[] | null; round?: { rings: readonly Ring[]; lit: Uint8Array } | undefined }, look: Look = SOLID): HTMLCanvasElement | null {
  const k = pixelsOf(cols, rows);
  const pic = softPixels(cols, rows, layer, k, look);
  // The edge of sight straight (sightEdge.ts): along chords of the squares
  // in sight, or along the true sight where the window sweeps it.
  if (edge) straightEdge(pic, cols, rows, layer, k, edge.shapes, look, edge.round?.rings ?? []);
  if (edge?.round && edge.round.rings.length > 0) roundSight(pic, cols, rows, layer, k, edge.round.rings, edge.round.lit, look);
  // The edge of what is covered straight too (the maintainer, 2026-11-22:
  // "faz a luz bonita em linha reta e a porra da escuridão quadriculada"):
  // along chords inside the squares not covered, solid beyond them.
  const open = new Uint8Array(cols * rows);
  for (let i = 0; i < open.length; i++) open[i] = layer[i] === 1 ? 0 : 1;
  straightRegion(pic, cols, rows, open, k, look.covered, edge?.round?.rings ?? []);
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

/** A viewer's picture drawn over the scene's squares (x, y, w, h on the
 *  canvas): a soft one scaled smoothly, its edge pixel left out; any other
 *  as before, square by square. A new picture is drawn at once, with
 *  nothing of the one before (the maintainer, 2026-11-20, ADR 0124 fork 2:
 *  a token's sight comes with its drop or its key step, no fade). */
export function drawMask(ctx: CanvasRenderingContext2D, image: CanvasImageSource, x: number, y: number, w: number, h: number): void {
  plain(ctx, image, x, y, w, h);
}

/** A viewer's squares decoded and drawn: the covered bits, and the sight's
 *  in a scene with vision (`vision`), as one picture. Null: not read. */
export async function viewerImage(cols: number, rows: number, covered: string, sight: string | null, vision: boolean, shapes: readonly EdgeShape[] | null = null, round: { rings: readonly Ring[]; lit: string | Uint8Array } | null = null): Promise<{ image: HTMLCanvasElement; covered: Uint8Array } | null> {
  const total = cols * rows;
  const cov = covered === "" ? new Uint8Array(total) : await bitsOf(covered, total);
  if (!cov) return null;
  // No vision: covered or clear (T11's squares); with it, explored too.
  const s = vision && sight ? await bitsOf(sight, total) : null;
  const held = round && round.rings.length > 0 ? (typeof round.lit === "string" ? await bitsOf(round.lit, total) : round.lit) : null;
  const image = layerImage(cols, rows, vision ? layerOf(cov, s) : cov, vision && s ? { shapes, round: round && held ? { rings: round.rings, lit: held } : undefined } : undefined);
  return image ? { image, covered: cov } : null;
}

/** The lights' reach over the squares in sight and the lit ones among
 *  them, from the glow a game master's view answers (`table_sight_view`,
 *  `board_solo_sight`: the core's, by the rule a player's served glow is
 *  made by), read as hers is (`servedRound`): his masks are round where
 *  hers are. None (no light, not dark, or a server older than the field):
 *  his masks square-edged. */
export async function answeredRound(r: { cols: number; rows: number; glow?: SightGlow | null }): Promise<{ rings: Ring[]; lit: Uint8Array } | null> {
  const g = servedRound({ glow: r.glow });
  const lit = g ? await bitsOf(g.lit, r.cols * r.rows) : null;
  return g && lit ? { rings: g.rings, lit } : null;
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
 *  made again only when the shapes, the view or the canvas change, or the
 *  graphics process reset the canvases (its picture blank since; the
 *  review of 2026-12-06) — a paint for anything else draws it as it is,
 *  one `drawImage`. Where shapes overlap no line is drawn inside. */
export function shapesPainter(): (ctx: CanvasRenderingContext2D, sets: readonly ShapeSet[], v: ViewNow, dpr: number) => void {
  let layer: HTMLCanvasElement | null = null;
  let made: { sets: readonly ShapeSet[]; key: string; gen: number } | null = null;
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
    const gen = lostGeneration();
    if (!layer || !made || made.sets !== sets || made.key !== key || made.gen !== gen) {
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
        // another region too); what they see is left clear.
        for (const p of ps) {
          g.save();
          if (p.disc) g.clip(p.disc);
          if (p.cone) g.clip(p.cone);
          g.globalCompositeOperation = "destination-out";
          g.fillStyle = "#000";
          g.fill(p.poly);
          g.restore();
        }
        g.restore();
      }
      made = { sets, key, gen };
    }
    ctx.drawImage(layer, 0, 0);
  };
}
