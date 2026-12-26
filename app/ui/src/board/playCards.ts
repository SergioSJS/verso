// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table's cards and spots on the board (ADR 0121 item 13; ADR 0124,
// Tokens mode), the parts with no DOM:
// - the board's note cards that lie in a scene or overlap it, and the one a
//   point of the board falls on (the topmost, as the board draws them):
//   Tokens and Notas modes open its note beside (tokensMode.tsx);
// - where "＋ Token" puts a new token: the middle of the view, held inside
//   the scene, on the first cell nearby no token stands on (playAdd.tsx).

import { type Cam, meets, type PlayScene } from "./play";
import { type Box } from "./scene";
import { type CanvasNode, type El, isMap, isPin, nodeData } from "./model";
import { isToken } from "./token";

/** A note's card in a scene. */
export type PlayCard = { el: El; node: CanvasNode; file: string };

const box = (e: { x: number; y: number; width: number; height: number }): Box => ({ x: e.x, y: e.y, width: e.width, height: e.height });

/** The board's cards of notes (a `.md` file) that lie in the scene or
 *  overlap it, in the board's order (the last drawn on top): never a token,
 *  a pin or a map. */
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

/** Where a new token of `side` units goes for a wanted centre: held inside
 *  the scene's box (its whole box when the scene is large enough), and on
 *  the nearest spot a cell's step away — ring by ring, up to eight — whose
 *  centre no token's centre is within half a side of; the held centre when
 *  every spot is taken. `snap`: each spot as the scene snaps a token there,
 *  before it is judged free (the play test of 2026-12-22: the wanted middle
 *  lay on a crossing of the grid, was free, and snapped onto the token
 *  before it: four goblins on one cell). */
export function spotFor(want: { x: number; y: number }, side: number, scene: Box, taken: readonly Box[], snap: (p: { x: number; y: number }) => { x: number; y: number } = (p) => p): { x: number; y: number } {
  const hold = (v: number, lo: number, len: number): number => (len <= side ? lo + len / 2 : Math.min(lo + len - side / 2, Math.max(lo + side / 2, v)));
  const at = snap({ x: hold(want.x, scene.x, scene.width), y: hold(want.y, scene.y, scene.height) });
  const inside = (p: { x: number; y: number }): boolean => p.x - side / 2 >= scene.x - 0.5 && p.y - side / 2 >= scene.y - 0.5 && p.x + side / 2 <= scene.x + scene.width + 0.5 && p.y + side / 2 <= scene.y + scene.height + 0.5;
  const free = (p: { x: number; y: number }): boolean => !taken.some((b) => Math.abs(b.x + b.width / 2 - p.x) < side / 2 && Math.abs(b.y + b.height / 2 - p.y) < side / 2);
  if (free(at)) return at;
  for (let ring = 1; ring <= 8; ring++) {
    const spots: { x: number; y: number; d: number }[] = [];
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        spots.push({ x: at.x + i * side, y: at.y + j * side, d: Math.hypot(i, j) });
      }
    }
    // The nearest first; among equals, the upper, then the left (a steady order).
    spots.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
    for (const s of spots) {
      const p = snap({ x: s.x, y: s.y });
      if (inside(p) && free(p)) return p;
    }
  }
  return at;
}
