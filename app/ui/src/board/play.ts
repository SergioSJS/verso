// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The play view and "Bring everyone here" (ADR 0121 item 13, steps T7a and
// T7b), the parts with no DOM: the scenes the board holds as the play view
// reads them, the tokens inside one, the camera (pan, zoom, fit — in the
// board's own convention, where a board point is on the screen at
// `(x + scrollX) * zoom`, so the grid's drawing and Excalidraw's view take
// the same numbers), and the rectangle "bring everyone here" tells.
//
// Nothing here is fetched: the play view draws what the window already
// holds of the board — the elements the server served to this viewer, or
// the whole board's for the game master.

import { type CanvasNode, type El, isMap, nodeData, nodeName } from "./model";
import { type Box, type Grid, sceneOf } from "./scene";
import { type Token, tokensOf } from "./token";

/** The camera: where the board's origin is and how large it is drawn. */
export type Cam = { scrollX: number; scrollY: number; zoom: number };

/** The least and most the play view draws a board unit at, in pixels. The
 *  most is the board's own (Excalidraw's 3000 %, boardNav.ts `ZOOM`): Jogar
 *  stopped at 1600 % where the board went on (the gate of 2026-11-19); its
 *  map is cut to the view at any zoom (pictureCut.ts). */
export const ZOOM_MIN = 0.02;
export const ZOOM_MAX = 30;

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A scene of the board as the play view reads it. */
export type PlayScene = {
  id: string;
  name: string;
  box: Box;
  grid: Grid | null;
  /** The map's picture: the card's file and where it lies on the board. */
  map: { file: string; box: Box } | null;
};

const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i;
export const boxOf = (e: { x: number; y: number; width: number; height: number }): Box => ({ x: e.x, y: e.y, width: e.width, height: e.height });
export const meets = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const within = (a: Box, b: Box): boolean => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5;
const centreIn = (a: Box, b: Box): boolean => {
  const cx = a.x + a.width / 2;
  const cy = a.y + a.height / 2;
  return cx >= b.x && cy >= b.y && cx <= b.x + b.width && cy <= b.y + b.height;
};

/** A scene's map card: the one the scene names (`verso.scene.map`), or the
 *  largest map or picture card lying inside the scene's box. `cards`: the
 *  board's live embeddables. What Jogar draws as the scene's map, and what
 *  never moves but by the scene dialog's align tools (pressHit.ts). */
export function sceneMapCard(named: string | null, box: Box, cards: readonly El[]): El | undefined {
  if (named) return cards.find((c) => c.id === named);
  return cards
    .filter((e) => {
      const n = nodeData(e);
      return n !== null && within(boxOf(e), box) && (isMap(n) || (typeof n.file === "string" && IMAGE.test(n.file)));
    })
    .sort((a, b) => b.width * b.height - a.width * a.height)[0];
}

/** The scenes of the board (a group with `verso.scene`), in the board's
 *  order, each with the picture the scene names as its map, or the largest
 *  map or picture card lying inside it. */
export function playScenes(els: readonly El[], lang: string, strings: { textCard: string; linkCard: string; untitledGroup: string }): PlayScene[] {
  const live = els.filter((e) => !e.isDeleted);
  const cards = live.filter((e) => e.type === "embeddable");
  const out: PlayScene[] = [];
  for (const f of live) {
    if (f.type !== "frame") continue;
    const node = nodeData(f);
    const scene = sceneOf(node, lang);
    if (!node || !scene) continue;
    const box = boxOf(f);
    const picture = (e: El): { file: string; box: Box } | null => {
      const n = nodeData(e);
      return n && typeof n.file === "string" && IMAGE.test(n.file) ? { file: n.file, box: boxOf(e) } : null;
    };
    const card = sceneMapCard(scene.map, box, cards);
    const map: PlayScene["map"] = card ? picture(card) : null;
    out.push({ id: f.id, name: nodeName(node, strings), box, grid: scene.grid, map });
  }
  return out;
}

/** The tokens whose centre lies inside the scene, as the board holds them. */
export function tokensIn(els: readonly El[], scene: PlayScene): { el: El; node: CanvasNode; token: Token }[] {
  return tokensOf(els).filter((t) => centreIn(boxOf(t.el), scene.box));
}

/** Which scene each token stands in (the smallest holding its centre), as
 *  one string: it changes when a token changes scene (a teleport, a drag
 *  across), never at a step inside one. The board hands Play its elements
 *  at once when it changes, not after its pause (view.tsx): the frame that
 *  holds a teleported token holds Play's new scene too (the UX review of
 *  2026-11-19, I5). */
export function tokenHomes(els: readonly El[]): string {
  const scenes: (Box & { id: string })[] = [];
  for (const e of els) {
    if (e.isDeleted || e.type !== "frame") continue;
    const v = (nodeData(e) as { verso?: unknown } | null)?.verso;
    if (v && typeof v === "object" && "scene" in v) scenes.push({ id: e.id, ...boxOf(e) });
  }
  if (scenes.length === 0) return "";
  let out = "";
  for (const t of tokensOf(els)) {
    let best: (Box & { id: string }) | null = null;
    for (const s of scenes) if (centreIn(boxOf(t.el), s) && (!best || s.width * s.height < best.width * best.height)) best = s;
    out += `${t.el.id}:${best?.id ?? ""};`;
  }
  return out;
}

/** The scenes' names as the chip lists them (QA of 2026-11-20, M5c): a name
 *  two scenes or more share is told apart by its number in the board's
 *  reading order (top to bottom, then left to right) — "Cripta (1)",
 *  "Cripta (2)". Only the scenes given are counted: a player's are the ones
 *  she is served, so a hidden scene never shows in her numbers. */
export function distinctNames(scenes: readonly { id: string; name: string; box: Box }[]): { id: string; name: string }[] {
  const order = [...scenes].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  const nth = new Map<string, number>();
  const count = new Map<string, number>();
  for (const s of order) {
    const k = s.name.trim().toLocaleLowerCase();
    count.set(k, (count.get(k) ?? 0) + 1);
    nth.set(s.id, count.get(k) ?? 1);
  }
  return scenes.map((s) => ((count.get(s.name.trim().toLocaleLowerCase()) ?? 0) > 1 ? { id: s.id, name: `${s.name.trim()} (${nth.get(s.id) ?? 1})` } : { id: s.id, name: s.name }));
}

/** The scene a view is looking at: the one the view's middle lies in, else
 *  the one it meets most, else the first. */
export function sceneNear(scenes: readonly PlayScene[], view: Box | null): PlayScene | null {
  if (scenes.length === 0) return null;
  if (!view) return scenes[0] ?? null;
  const middle = scenes.find((s) => centreIn(view, s.box));
  if (middle) return middle;
  const overlap = (s: PlayScene): number => Math.max(0, Math.min(view.x + view.width, s.box.x + s.box.width) - Math.max(view.x, s.box.x)) * Math.max(0, Math.min(view.y + view.height, s.box.y + s.box.height) - Math.max(view.y, s.box.y));
  return [...scenes].sort((a, b) => overlap(b) - overlap(a))[0] ?? null;
}

/** The camera that shows `r` whole in a viewport of `w` by `h` pixels,
 *  with `pad` (a share of the viewport) round it. */
export function fitRect(r: Box, w: number, h: number, pad = 0): Cam {
  const iw = Math.max(1, w * (1 - 2 * pad));
  const ih = Math.max(1, h * (1 - 2 * pad));
  const zoom = clamp(Math.min(iw / Math.max(r.width, 1e-6), ih / Math.max(r.height, 1e-6)), ZOOM_MIN, ZOOM_MAX);
  return { zoom, scrollX: w / (2 * zoom) - (r.x + r.width / 2), scrollY: h / (2 * zoom) - (r.y + r.height / 2) };
}

/** What the camera shows of the board, in board units. */
export const rectOf = (c: Cam, w: number, h: number): Box => ({ x: -c.scrollX, y: -c.scrollY, width: w / c.zoom, height: h / c.zoom });

/** The camera moved by `dx`, `dy` screen pixels (a drag). */
export const panBy = (c: Cam, dx: number, dy: number): Cam => ({ ...c, scrollX: c.scrollX + dx / c.zoom, scrollY: c.scrollY + dy / c.zoom });

/** The camera zoomed by `factor` with the board point under the screen
 *  point (`px`, `py`) staying under it. */
export function zoomAt(c: Cam, factor: number, px: number, py: number): Cam {
  const zoom = clamp(c.zoom * factor, ZOOM_MIN, ZOOM_MAX);
  if (zoom === c.zoom) return c;
  const bx = px / c.zoom - c.scrollX;
  const by = py / c.zoom - c.scrollY;
  return { zoom, scrollX: px / zoom - bx, scrollY: py / zoom - by };
}

/** The camera as it moves by a key, or null when the key is none of its. */
export function keyCam(c: Cam, key: string, shift: boolean, w: number, h: number): Cam | null {
  const step = (shift ? 160 : 48) / c.zoom;
  switch (key) {
    case "ArrowLeft":
      return { ...c, scrollX: c.scrollX + step };
    case "ArrowRight":
      return { ...c, scrollX: c.scrollX - step };
    case "ArrowUp":
      return { ...c, scrollY: c.scrollY + step };
    case "ArrowDown":
      return { ...c, scrollY: c.scrollY - step };
    case "+":
    case "=":
      return zoomAt(c, 1.25, w / 2, h / 2);
    case "-":
    case "_":
      return zoomAt(c, 1 / 1.25, w / 2, h / 2);
    default:
      return null;
  }
}

/** A camera between two, at `t` of the way (0 to 1), eased. The zoom moves
 *  by its logarithm so a long way in or out feels even. */
export function between(a: Cam, b: Cam, t: number): Cam {
  const e = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const zoom = Math.exp(Math.log(a.zoom) + (Math.log(b.zoom) - Math.log(a.zoom)) * e);
  return { zoom, scrollX: a.scrollX + (b.scrollX - a.scrollX) * e, scrollY: a.scrollY + (b.scrollY - a.scrollY) * e };
}

/** "Bring everyone here" as it is told in a presence: a rectangle in board
 *  units and a number that tells one call from the next. Never an element's
 *  id: an id the viewer may not see would be told (ADR 0121 item 13). The
 *  server's form is the same (`presence.rs`, `bring_of`). */
export type Bring = { rect: [number, number, number, number]; n: number };

/** A bring as a presence told it, or null when it is not one. */
export function bringOf(v: unknown): Bring | null {
  if (typeof v !== "object" || v === null) return null;
  const b = v as { rect?: unknown; n?: unknown };
  if (!Array.isArray(b.rect) || b.rect.length !== 4 || !finite(b.n) || !Number.isInteger(b.n) || b.n < 0) return null;
  const [x, y, w, h] = b.rect as unknown[];
  if (![x, y, w, h].every(finite)) return null;
  if (Math.abs(x as number) > 1e9 || Math.abs(y as number) > 1e9 || (w as number) <= 0 || (h as number) <= 0 || (w as number) > 1e8 || (h as number) > 1e8) return null;
  return { rect: [x as number, y as number, w as number, h as number], n: b.n };
}

/** The rectangle the game master brings everyone to: the box of what he has
 *  selected, with a margin, or the view he is looking at. A hidden element
 *  is never the target (its place would be told): `hiddenSelected`. */
export function bringTarget(view: Box, selected: Box | null, hiddenSelected: boolean): Box {
  if (!selected || hiddenSelected) return view;
  const m = Math.max(selected.width, selected.height) * 0.25 + 20;
  return { x: selected.x - m, y: selected.y - m, width: selected.width + 2 * m, height: selected.height + 2 * m };
}

/** The camera a viewer takes at `rect`, in a viewport of `w` by `h`. */
export const cameraAt = (rect: Box, w: number, h: number): Cam => fitRect(rect, w, h);

/** Whether a viewer's drag is under way in Excalidraw's state: the camera
 *  waits for it (a move in the middle of a drag would drop it). */
/** A press held on a board's Tokens layer (`tokensMode.tsx`): a token's
 *  drag or a pan in progress, which Excalidraw's state does not show; a
 *  camera's move waits for it as for Excalidraw's own drags (N-M10). */
export const pressHeld = { now: false };

export function busy(s: { newElement?: unknown; selectedElementsAreBeingDragged?: boolean; isResizing?: boolean; isRotating?: boolean; multiElement?: unknown } | null | undefined): boolean {
  return pressHeld.now || Boolean(s && (s.newElement || s.selectedElementsAreBeingDragged || s.isResizing || s.isRotating || s.multiElement));
}
