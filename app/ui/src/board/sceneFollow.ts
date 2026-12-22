// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene follows its map card (the maintainer's A1 of 2026-11-19: "sim,
// junto com tokens e tudo mais"). When whoever runs the scene drags or
// resizes the scene's map card in Prepare, everything of the scene follows
// the card in the same write — one undo step with the drag
// (`useMapFollow.ts`):
//
// - the grid, by `scaleGrid` (origin and cell scaled across and down apart),
//   so its lines lie on the same picture pixels;
// - the anchor rewritten as things now lie (`anchorNow`), the picture's hash
//   kept: the scene never says it needs aligning again;
// - its tokens at their size in cells of the scaled cell, centred where
//   their centre went and snapped as the scene snaps (they keep their cell);
// - its walls and doors, teleport points, lights and fog strokes (each
//   relative to the scene's corner, rebased on the frame's new corner);
// - its areas (their origin carried as a fog stroke's);
// - its pins (their centre), cards, drawn elements and texts;
// - the frame carried with the map, its margins stretched as the map was,
//   and grown to hold all that followed.
//
// The map's motion is the affine map T(p) = to + (p − from)·k, with
// k = (to.w / from.w, to.h / from.h). Every place is carried in board
// units first, then made relative to the new frame's corner.
//
// Chosen in the code:
// - what is of the scene: an element whose `frameId` is the scene's; one
//   with no frame whose centre (as the drag began) lies in the scene, the
//   smallest scene holding it; a fog item by its `of`. Another frame
//   inside the scene is not moved;
// - a pin keeps its size and moves its centre (it is drawn at one size at
//   any zoom);
// - a card (a note, a picture, a text card) scales its box across and down
//   apart, centred where its centre went;
// - a text keeps its proportions: its font and its box scale by the mean
//   of the two (√(kx·ky)), centred where its centre went;
// - a line, an arrow, a stroke: its first point carried, its points scaled
//   across and down; any other drawn shape as a card. A turned element's
//   box scales in the board's axes (close, not exact, when stretched
//   unevenly);
// - a fog stroke's rectangle and outline are carried exactly; a brush's
//   round end cannot stretch, so its radius takes the larger scale when it
//   covers and the smaller when it reveals (fails closed: never less
//   covered); its places kept to the thousandth;
// - walls, doors and teleport points to the hundredth, as their editors
//   write them; a wall this build does not read is carried when it has a
//   `line` of four numbers, else kept as it was;
// - T11a's painted fog kept in the scene's node (`rest.fog`) is left as it
//   is (the core no longer reads it: it covers the scene whole);
// - a token's vision range is in the grid's units: it follows the cell.
//
// Pure: no DOM, no Excalidraw.

import { type El, isPin, nodeData } from "./model";
import { type Box, type Pt, type Scene, anchorNow, scaleGrid, withScene } from "./scene";
import { type FogOp, type ItemOp, boundsOf, isFogItem, itemData, itemOf } from "./fog";
import { areaOf, boundsOf as areaBounds, isArea, outline, withArea } from "./area";
import { boxAt } from "./tokenFit";
import { tokenOf } from "./token";

/** What the drag may have changed of an element, as it was when it began. */
export type Geo = { x: number; y: number; width: number; height: number; points?: readonly (readonly [number, number])[]; fontSize?: number };

export type FollowIn = {
  /** The board's elements as they are now (the drag let go). */
  els: readonly El[];
  /** The scene's frame id. */
  scene: string;
  /** The frame's box (the drag did not move it). */
  frame: Box;
  /** The scene's record now. */
  record: Scene;
  /** The map card's id. */
  map: string;
  /** The map card's box when the drag began, and now. */
  from: Box;
  to: Box;
  /** Elements the drag itself moved (dragged with the map), as they were
   *  when it began: placed from there. */
  before?: ReadonlyMap<string, Geo> | undefined;
  lang?: string | undefined;
};

export type FollowOut = {
  /** By element id, what `newElementWith` takes. */
  patches: Map<string, Record<string, unknown>>;
  /** The scene's new record (also written on the frame's patch). */
  scene: Scene;
  /** The frame's new box. */
  frame: Box;
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const r2 = (n: number): number => Math.round(n * 100) / 100;
const r3 = (n: number): number => Math.round(n * 1000) / 1000;
const tenth = (n: number): number => Math.round(n * 10) / 10;
const EPS = 0.25;

const centreOf = (b: Box): Pt => [b.x + b.width / 2, b.y + b.height / 2];
const holds = (b: Box, p: Pt): boolean => p[0] >= b.x && p[1] >= b.y && p[0] <= b.x + b.width && p[1] <= b.y + b.height;
const area = (b: Box): number => b.width * b.height;
const union = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
};

/** An element's box on the board: a line's from its points. */
function boundsOfGeo(g: Geo): Box {
  if (!g.points || g.points.length === 0) return { x: g.x, y: g.y, width: g.width, height: g.height };
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [px, py] of g.points) {
    x0 = Math.min(x0, px);
    y0 = Math.min(y0, py);
    x1 = Math.max(x1, px);
    y1 = Math.max(y1, py);
  }
  return { x: g.x + x0, y: g.y + y0, width: x1 - x0, height: y1 - y0 };
}

const geoOf = (e: El): Geo => {
  const g: Geo = { x: e.x, y: e.y, width: e.width, height: e.height };
  if (Array.isArray(e.points)) g.points = e.points;
  if (finite(e["fontSize"])) g.fontSize = e["fontSize"];
  return g;
};

/** The scene's elements and their places when the drag began, outside its
 *  fog items and its map. */
function membersOf(inp: FollowIn): { el: El; geo: Geo }[] {
  const frames = inp.els.filter((e) => e.type === "frame" && !e.isDeleted);
  const byId = new Map(inp.els.map((e) => [e.id, e] as const));
  const geo = (e: El): Geo => inp.before?.get(e.id) ?? geoOf(e);
  const ofScene = (e: El): boolean => {
    if (e.frameId) return e.frameId === inp.scene;
    const c = centreOf(boundsOfGeo(geo(e)));
    let best: { id: string; box: Box } | null = null;
    for (const f of frames) {
      const box = f.id === inp.scene ? inp.frame : { x: f.x, y: f.y, width: f.width, height: f.height };
      if (holds(box, c) && (best === null || area(box) < area(best.box))) best = { id: f.id, box };
    }
    return best?.id === inp.scene;
  };
  const out: { el: El; geo: Geo }[] = [];
  for (const e of inp.els) {
    if (e.isDeleted || e.type === "frame" || e.id === inp.map || isFogItem(e) || isArea(e)) continue;
    // A text bound to a container goes with it.
    const container = typeof e.containerId === "string" ? byId.get(e.containerId) : undefined;
    if (container ? container.type !== "frame" && container.id !== inp.map && ofScene(container) : ofScene(e)) out.push({ el: e, geo: geo(e) });
  }
  return out;
}

/** The scene `inp.scene` following its map card from `from` to `to`; null
 *  when there is nothing to follow (the same box, a box with no area). */
export function followMapCard(inp: FollowIn): FollowOut | null {
  const { from, to, frame, record } = inp;
  if (!(from.width > 0 && from.height > 0 && to.width > 0 && to.height > 0)) return null;
  if ([to.x - from.x, to.y - from.y, to.width - from.width, to.height - from.height].every((d) => Math.abs(d) <= EPS / 10)) return null;
  const frameEl = inp.els.find((e) => e.id === inp.scene && e.type === "frame" && !e.isDeleted);
  const frameNode = frameEl ? nodeData(frameEl) : null;
  if (!frameEl || !frameNode) return null;
  const kx = to.width / from.width;
  const ky = to.height / from.height;
  const km = Math.sqrt(kx * ky);
  const T = (p: Pt): Pt => [to.x + (p[0] - from.x) * kx, to.y + (p[1] - from.y) * ky];

  // First pass: where each member goes on the board (tokens unsnapped).
  type Placed = { el: El; patch: Record<string, unknown>; box: Box; token?: { cells: number; centre: Pt } };
  const placed: Placed[] = [];
  for (const { el, geo } of membersOf(inp)) {
    const node = nodeData(el);
    const tok = node && el.type === "embeddable" ? tokenOf(node) : null;
    const b = boundsOfGeo(geo);
    const c = T(centreOf(b));
    if (tok) {
      placed.push({ el, patch: {}, box: { x: c[0] - (b.width * kx) / 2, y: c[1] - (b.height * ky) / 2, width: b.width * kx, height: b.height * ky }, token: { cells: tok.size, centre: c } });
      continue;
    }
    if (node && isPin(node)) {
      const box = { x: r2(c[0] - geo.width / 2), y: r2(c[1] - geo.height / 2), width: geo.width, height: geo.height };
      placed.push({ el, patch: { x: box.x, y: box.y }, box });
      continue;
    }
    if (geo.points) {
      const [x, y] = T([geo.x, geo.y]);
      const points = geo.points.map(([px, py]) => [r2(px * kx), r2(py * ky)] as [number, number]);
      const patch: Record<string, unknown> = { x: r2(x), y: r2(y), width: r2(geo.width * kx), height: r2(geo.height * ky), points };
      placed.push({ el, patch, box: boundsOfGeo({ x, y, width: 0, height: 0, points }) });
      continue;
    }
    if (el.type === "text") {
      const w = geo.width * km;
      const h = geo.height * km;
      const box = { x: r2(c[0] - w / 2), y: r2(c[1] - h / 2), width: r2(w), height: r2(h) };
      const patch: Record<string, unknown> = { ...box };
      if (finite(geo.fontSize)) patch["fontSize"] = r2(geo.fontSize * km);
      placed.push({ el, patch, box });
      continue;
    }
    const w = geo.width * kx;
    const h = geo.height * ky;
    const box = { x: r2(c[0] - w / 2), y: r2(c[1] - h / 2), width: r2(w), height: r2(h) };
    placed.push({ el, patch: { ...box }, box });
  }

  // The frame goes with its map, its margins stretched as the map was, and
  // holds all that followed. It kept its old corner and only grew: a map
  // dragged right or down left a band of grid (and rain) over nothing, for
  // the players too (2026-12-22). A frame inside it, which is not moved
  // (a scene of its own), stays held.
  const [cx, cy] = T([frame.x, frame.y]);
  const carried: Box = { x: cx, y: cy, width: frame.width * kx, height: frame.height * ky };
  const kept = inp.els.filter((e) => e.type === "frame" && !e.isDeleted && e.id !== inp.scene && holds(frame, [e.x, e.y]) && holds(frame, [e.x + e.width, e.y + e.height])).reduce<Box>((acc, e) => union(acc, { x: e.x, y: e.y, width: e.width, height: e.height }), carried);
  const grow = (base: Box): Box => placed.reduce((acc, p) => union(acc, p.box), union(base, to));
  let next = grow(kept);
  // The grid, as it lies on the board, then relative to the frame's corner.
  const gridAt = (f: Box): Scene["grid"] => (record.grid ? scaleGrid(record.grid, { ...from, x: from.x - frame.x, y: from.y - frame.y }, { ...to, x: to.x - f.x, y: to.y - f.y }) : null);
  // Tokens: their size in cells of the new cell, snapped as the scene snaps.
  const fitTokens = (f: Box): void => {
    const g = gridAt(f);
    for (const p of placed) {
      if (!p.token) continue;
      const b = boxAt({ box: f, grid: g }, { x: p.token.centre[0], y: p.token.centre[1] }, p.token.cells, true);
      p.box = b;
      p.patch = { x: b.x, y: b.y, width: b.width, height: b.height };
    }
  };
  fitTokens(next);
  const grown = grow(next);
  if (grown.x < next.x - 1e-9 || grown.y < next.y - 1e-9 || grown.width > next.width + 1e-9 || grown.height > next.height + 1e-9) {
    next = grown;
    // The grid on the board is the same: only its corner changed.
    fitTokens(next);
  }
  next = { x: r2(next.x), y: r2(next.y), width: r2(next.width), height: r2(next.height) };
  // The map is held whole: rounding never cuts it.
  next.width = Math.max(next.width, r2(to.x + to.width - next.x));
  next.height = Math.max(next.height, r2(to.y + to.height - next.y));

  // A place relative to the old corner, relative to the new one.
  const R = (p: readonly number[]): Pt => {
    const q = T([frame.x + (p[0] as number), frame.y + (p[1] as number)]);
    return [q[0] - next.x, q[1] - next.y];
  };

  const rest = { ...record.rest };
  const walls = rest["walls"];
  if (isRecord(walls) && Array.isArray(walls["segments"])) {
    rest["walls"] = {
      ...walls,
      segments: walls["segments"].map((s) => {
        if (!isRecord(s) || !Array.isArray(s["line"]) || s["line"].length !== 4 || !s["line"].every(finite)) return s;
        const l = s["line"] as number[];
        const a = R([l[0] as number, l[1] as number]);
        const b = R([l[2] as number, l[3] as number]);
        return { ...s, line: [r2(a[0]), r2(a[1]), r2(b[0]), r2(b[1])] };
      }),
    };
  }
  const tps = rest["teleports"];
  if (Array.isArray(tps)) {
    rest["teleports"] = tps.map((p) => {
      if (!isRecord(p) || !Array.isArray(p["at"]) || p["at"].length !== 2 || !p["at"].every(finite)) return p;
      const a = R(p["at"] as number[]);
      return { ...p, at: [r2(a[0]), r2(a[1])] };
    });
  }
  // Its lights (ADR 0121 T13): their place from the scene's corner; their
  // radii are in the grid's units and follow the cell.
  const lights = rest["lights"];
  if (Array.isArray(lights)) {
    rest["lights"] = lights.map((l) => {
      if (!isRecord(l) || !finite(l["x"]) || !finite(l["y"])) return l;
      const a = R([l["x"], l["y"]]);
      return { ...l, x: r2(a[0]), y: r2(a[1]) };
    });
  }

  // Its sound sources (ADR 0124 item 11): their place, as the lights'.
  const sounds = rest["sounds"];
  if (Array.isArray(sounds)) {
    rest["sounds"] = sounds.map((l) => {
      if (!isRecord(l) || !finite(l["x"]) || !finite(l["y"])) return l;
      const a = R([l["x"], l["y"]]);
      return { ...l, x: r2(a[0]), y: r2(a[1]) };
    });
  }

  const scene: Scene = {
    ...record,
    rest,
    grid: gridAt(next),
    map: inp.map,
    anchor: anchorNow(next, { id: inp.map, box: to }, record.anchor?.hash ?? null),
  };

  const patches = new Map<string, Record<string, unknown>>();
  patches.set(inp.scene, {
    x: next.x,
    y: next.y,
    width: next.width,
    height: next.height,
    customData: { ...(frameEl.customData ?? {}), canvas: withScene({ ...frameNode, x: next.x, y: next.y, width: next.width, height: next.height }, scene) },
  });
  for (const p of placed) {
    const g = geoOf(p.el);
    const same = Object.entries(p.patch).every(([k, v]) => (k === "points" ? JSON.stringify(v) === JSON.stringify(g.points) : finite(v) && Math.abs(v - ((g as Record<string, unknown>)[k] as number)) < 1e-9));
    if (!same) patches.set(p.el.id, p.patch);
  }

  // The fog strokes of the scene, carried; their (unseen) elements' boxes
  // laid round them as the fog's editor lays them.
  for (const e of inp.els) {
    const it = e.isDeleted ? null : itemOf(e);
    if (!it || it.of !== inp.scene) continue;
    const op = carry(it.op, R, kx, ky);
    const b = boundsOf(op) ?? [0, 0, next.width, next.height];
    patches.set(e.id, {
      x: tenth(next.x + b[0]),
      y: tenth(next.y + b[1]),
      width: Math.max(1, tenth(b[2] - b[0])),
      height: Math.max(1, tenth(b[3] - b[1])),
      customData: { ...(e.customData ?? {}), ...itemData(it.of, it.n, op) },
    });
  }
  // Its areas (ADR 0121 item 3): the origin carried as a fog stroke's
  // place; the size stays in cells, so it follows the cell; the (unseen)
  // element's box laid round the outline.
  for (const e of inp.els) {
    const a = e.isDeleted ? null : areaOf(e);
    if (!a || a.of !== inp.scene) continue;
    const at = R(a.at);
    const moved = { ...a, at: [r2(at[0]), r2(at[1])] as Pt };
    const b = scene.grid ? areaBounds(outline(moved, scene.grid)) : { x: at[0], y: at[1], width: 1, height: 1 };
    patches.set(e.id, { x: tenth(next.x + b.x), y: tenth(next.y + b.y), width: Math.max(1, tenth(b.width)), height: Math.max(1, tenth(b.height)), customData: withArea(e.customData, moved) });
  }
  return { patches, scene, frame: next };
}

/** A fog stroke carried by `R` (relative to the old corner → the new). */
function carry(op: ItemOp, R: (p: readonly number[]) => Pt, kx: number, ky: number): ItemOp {
  if (op[0] === "all") return op;
  const pts = (xs: readonly number[]): number[] => {
    const out: number[] = [];
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const q = R([xs[i] as number, xs[i + 1] as number]);
      out.push(r3(q[0]), r3(q[1]));
    }
    return out;
  };
  if (op[0] === "rect") {
    const [, sense, x, y, w, h] = op;
    const a = R([x, y]);
    const b = R([x + w, y + h]);
    return ["rect", sense, r3(a[0]), r3(a[1]), r3(b[0] - a[0]), r3(b[1] - a[1])];
  }
  if (op[0] === "poly") return ["poly", op[1], pts(op[2])] as FogOp;
  const [, sense, r, xs] = op;
  const k = sense === "cover" ? Math.max(kx, ky) : Math.min(kx, ky);
  return ["brush", sense, r3(r * k), pts(xs)];
}

/* ------------------------------------------------- the drag, held and let go -- */

/** A scene of the board as the window reads it (sceneLayer's `Live`). */
export type FollowLive = { id: string; name?: string; box: Box; scene: Scene; map: { id: string; box: Box } | null };

/** A scene whose map card a press may move: as things lay when it began. */
export type Held = { scene: string; name: string; frame: Box; map: string; from: Box; turn: number; flip: string; geo: Map<string, Geo> };

const near = (a: number, b: number): boolean => Math.abs(a - b) <= 0.5;
const sameBox = (a: Box, b: Box, eps: number): boolean => Math.abs(a.x - b.x) <= eps && Math.abs(a.y - b.y) <= eps && Math.abs(a.width - b.width) <= eps && Math.abs(a.height - b.height) <= eps;
const boxOfEl = (e: { x: number; y: number; width: number; height: number }): Box => ({ x: e.x, y: e.y, width: e.width, height: e.height });

/** Whether the scene lies as it was aligned: it names its map card, and
 *  its anchor holds the frame's size and the card's box in it (the hash is
 *  not asked: a picture's bytes do not move). */
export function liesAligned(s: FollowLive): boolean {
  const a = s.scene.anchor;
  const m = s.map;
  if (!a || !a.box || !m || s.scene.map !== m.id) return false;
  const [x, y, w, h] = a.box;
  return near(a.size[0], s.box.width) && near(a.size[1], s.box.height) && near(x, m.box.x - s.box.x) && near(y, m.box.y - s.box.y) && near(w, m.box.width) && near(h, m.box.height);
}

/** The scenes a press may make follow: those whose map card is among
 *  `ids` (pressed, selected, or grouped with what was pressed) and that
 *  lie as aligned; with the places of all that is theirs then. */
export function heldAt(lives: readonly FollowLive[], els: readonly El[], ids: ReadonlySet<string>): Held[] {
  const out: Held[] = [];
  for (const s of lives) {
    if (!s.map || !ids.has(s.map.id) || !liesAligned(s)) continue;
    const m = els.find((e) => e.id === s.map?.id && !e.isDeleted);
    if (!m) continue;
    const geo = new Map<string, Geo>();
    for (const e of els) {
      if (e.isDeleted || e.type === "frame") continue;
      if (e.frameId === s.id || holds(s.box, centreOf(boundsOfGeo(geoOf(e))))) geo.set(e.id, geoOf(e));
    }
    out.push({ scene: s.id, name: s.name ?? "", frame: s.box, map: m.id, from: boxOfEl(m), turn: finite(m.angle) ? m.angle : 0, flip: JSON.stringify(m["scale"] ?? null), geo });
  }
  return out;
}

/** What the press let go makes follow: each held scene whose map card the
 *  press moved or resized while its frame stayed (a frame moved carries
 *  its contents itself; one resized is a drift, as before), the card not
 *  turned nor flipped. `selected`: what is selected now — the elements the
 *  drag itself moved are placed from where they were when it began; any
 *  other element as it is now (a player's move meanwhile is kept). */
export function followsAfter(held: readonly Held[], els: readonly El[], records: ReadonlyMap<string, Scene>, selected: ReadonlySet<string>, lang = "en"): { held: Held; out: FollowOut }[] {
  const res: { held: Held; out: FollowOut }[] = [];
  for (const h of held) {
    if (!selected.has(h.map)) continue;
    const f = els.find((e) => e.id === h.scene && !e.isDeleted);
    const m = els.find((e) => e.id === h.map && !e.isDeleted);
    const record = records.get(h.scene);
    if (!f || !m || !record || !sameBox(boxOfEl(f), h.frame, 0.5)) continue;
    const to = boxOfEl(m);
    if (sameBox(to, h.from, EPS / 10)) continue;
    if ((finite(m.angle) ? m.angle : 0) !== h.turn || h.turn !== 0 || JSON.stringify(m["scale"] ?? null) !== h.flip) continue;
    const before = new Map<string, Geo>();
    for (const id of selected) {
      const g = h.geo.get(id);
      if (g && id !== h.map) before.set(id, g);
    }
    const out = followMapCard({ els, scene: h.scene, frame: h.frame, record, map: h.map, from: h.from, to, before, lang });
    if (out) res.push({ held: h, out });
  }
  return res;
}
