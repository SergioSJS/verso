// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What Jogar draws and adds beside the tokens (ADR 0121 item 13, as
// requested by the maintainer 2026-11-18), the parts with no DOM:
// - the board's note cards that lie in the open scene or overlap it, drawn
//   for whoever runs the scene as read-only cards (playNotes.tsx), and the
//   one a point of the board falls on (the topmost, as the board draws them);
// - where "＋ Token" puts a new token: the middle of what Jogar shows, held
//   inside the scene, on the first cell nearby no token stands on
//   (playAdd.tsx);
// - a point of the screen as a point of the board under Jogar's camera (a
//   note dropped from the file tree onto the stage, dropActions.ts);
// - the drawn elements that lie in the open scene — the players'
//   annotations and the game master's own drawings (T10b, T10c) — that
//   Jogar draws read-only as one layer between the grid and the fog
//   (playDrawings.tsx).

import { type Cam, meets, type PlayScene } from "./play";
import { type Box } from "./scene";
import { type CanvasNode, type El, isMap, isPin, nodeData } from "./model";
import { isToken } from "./token";
import { isFogItem } from "./fog";
import { isHidden } from "./hidden";
import { isTraced } from "./tracing";

/** A note's card Jogar draws. */
export type PlayCard = { el: El; node: CanvasNode; file: string };

const box = (e: { x: number; y: number; width: number; height: number }): Box => ({ x: e.x, y: e.y, width: e.width, height: e.height });

/** The board's cards of notes (a `.md` file) that lie in the scene or
 *  overlap it, in the board's order (the last drawn on top): never a token,
 *  a pin or a map, which Jogar draws in its own way or not at all. */
export function notesIn(els: readonly El[], scene: Pick<PlayScene, "box">): PlayCard[] {
  const out: PlayCard[] = [];
  for (const e of els) {
    if (e.isDeleted || e.type !== "embeddable") continue;
    const node = nodeData(e);
    if (!node || node.type !== "file" || typeof node.file !== "string" || !/\.md$/i.test(node.file)) continue;
    if (isToken(node) || isPin(node) || isMap(node)) continue;
    if (!meets(box(e), scene.box)) continue;
    out.push({ el: e, node, file: node.file });
  }
  return out;
}

/** The drawn kinds Jogar draws: the server's `board_annotate::DRAWN` —
 *  what a player may add inside a scene, and what the game master draws. */
const DRAWN = new Set(["freedraw", "rectangle", "ellipse", "diamond", "arrow", "line", "text"]);

/** The box a drawn element covers on the board: its points' for a line, an
 *  arrow or a stroke (they lie about its `x`, `y`), else its own; turned,
 *  the circle it turns in. */
export function drawnBox(e: El): Box {
  let x0 = e.x;
  let y0 = e.y;
  let x1 = e.x + Math.max(0, e.width);
  let y1 = e.y + Math.max(0, e.height);
  const points = e.points;
  if (Array.isArray(points) && points.length > 0) {
    x0 = y0 = Infinity;
    x1 = y1 = -Infinity;
    for (const p of points) {
      if (!Array.isArray(p) || typeof p[0] !== "number" || typeof p[1] !== "number" || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
      x0 = Math.min(x0, e.x + p[0]);
      y0 = Math.min(y0, e.y + p[1]);
      x1 = Math.max(x1, e.x + p[0]);
      y1 = Math.max(y1, e.y + p[1]);
    }
    if (!Number.isFinite(x0)) return { x: e.x, y: e.y, width: 0, height: 0 };
  }
  const angle = e.angle;
  if (typeof angle === "number" && angle !== 0) {
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const r = Math.hypot(x1 - x0, y1 - y0) / 2;
    return { x: cx - r, y: cy - r, width: 2 * r, height: 2 * r };
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** The drawn elements Jogar draws in a scene, in the board's order: a
 *  stroke, a shape, a line, an arrow or a text whose frame is the scene or
 *  whose box meets it, and the text bound to one of them (a text bound to
 *  anything else, an edge's label, never). Never a card's
 *  element (a token, a map, a note: drawn in their own way), an edge
 *  between cards, a fog stroke, a map's tracing, an element drawn
 *  invisible, or a deleted one. Only what the window holds — the server's
 *  projection for a player — and of it, a hidden element only for
 *  `hidden` (the game master's own view; Jogar dims it). */
export function drawingsIn(els: readonly El[], scene: Pick<PlayScene, "id" | "box">, hidden: boolean): El[] {
  const shown = (e: El): boolean =>
    !e.isDeleted && DRAWN.has(e.type) && e.customData?.canvas === undefined && !isFogItem(e) && !isTraced(e) && (typeof e["opacity"] === "number" ? e["opacity"] : 100) > 0 && (hidden || !isHidden(e));
  const ids = new Set<string>();
  for (const e of els) {
    // A bound text goes with what holds it (an edge's label never).
    if (typeof e.containerId === "string") continue;
    if (shown(e) && (e.frameId === scene.id || meets(drawnBox(e), scene.box))) ids.add(e.id);
  }
  for (const e of els) {
    if (typeof e.containerId === "string" && ids.has(e.containerId) && shown(e)) ids.add(e.id);
  }
  return els.filter((e) => ids.has(e.id));
}

/** The card a point of the board falls on: the topmost (the last in the
 *  board's order); null on none. */
export function cardAt(cards: readonly { id: string; x: number; y: number; width: number; height: number }[], x: number, y: number): string | null {
  for (let i = cards.length - 1; i >= 0; i--) {
    const c = cards[i]!;
    if (x >= c.x && y >= c.y && x <= c.x + c.width && y <= c.y + c.height) return c.id;
  }
  return null;
}

/** The point of the board at the middle of a view of `w` by `h` pixels. */
export const viewMiddle = (cam: Cam, w: number, h: number): { x: number; y: number } => ({ x: w / (2 * cam.zoom) - cam.scrollX, y: h / (2 * cam.zoom) - cam.scrollY });

/** A point of the screen as a point of the board, in a view whose corner
 *  is at `left`, `top` (the board's convention: on the screen at
 *  `(x + scrollX) * zoom`). */
export const boardPoint = (clientX: number, clientY: number, left: number, top: number, cam: Cam): { x: number; y: number } => ({ x: (clientX - left) / cam.zoom - cam.scrollX, y: (clientY - top) / cam.zoom - cam.scrollY });

/** Where a new token of `side` units goes for a wanted centre: held inside
 *  the scene's box (its whole box when the scene is large enough), and on
 *  the nearest spot a cell's step away — ring by ring, up to four — whose
 *  centre no token's centre is within half a side of; the held centre when
 *  every spot is taken. */
export function spotFor(want: { x: number; y: number }, side: number, scene: Box, taken: readonly Box[]): { x: number; y: number } {
  const hold = (v: number, lo: number, len: number): number => (len <= side ? lo + len / 2 : Math.min(lo + len - side / 2, Math.max(lo + side / 2, v)));
  const at = { x: hold(want.x, scene.x, scene.width), y: hold(want.y, scene.y, scene.height) };
  const inside = (p: { x: number; y: number }): boolean => p.x - side / 2 >= scene.x - 0.5 && p.y - side / 2 >= scene.y - 0.5 && p.x + side / 2 <= scene.x + scene.width + 0.5 && p.y + side / 2 <= scene.y + scene.height + 0.5;
  const free = (p: { x: number; y: number }): boolean => !taken.some((b) => Math.abs(b.x + b.width / 2 - p.x) < side / 2 && Math.abs(b.y + b.height / 2 - p.y) < side / 2);
  if (free(at)) return at;
  for (let ring = 1; ring <= 4; ring++) {
    const spots: { x: number; y: number; d: number }[] = [];
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        spots.push({ x: at.x + i * side, y: at.y + j * side, d: Math.hypot(i, j) });
      }
    }
    // The nearest first; among equals, the upper, then the left (a steady order).
    spots.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
    const hit = spots.find((p) => inside(p) && free(p));
    if (hit) return { x: hit.x, y: hit.y };
  }
  return at;
}
