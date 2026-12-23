// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where a token stands when a teleport brings it to a point (ADR 0121 item
// 21): a mirror of `verso_core::board_landing`, the same vectors
// (`crates/verso-core/src/board_landing_vectors.json`, read by both tests),
// for the moves no server judges (teleports.ts, teleportFar.ts). A box of
// the token's size there that holds the point, the snapping's own first,
// then one within REACH cells, the nearest first; inside the scene; with no
// wall nor shut door from the point to the middle of every cell it covers;
// off the other tokens when one such is, else over them. None that fits:
// there is no room there, and the token stays where it is.

import { type JudgeWall, type Rect, crosses, sceneAt } from "./moveJudge";
import { type Cell, type TpScene, boxIn } from "./teleports";
import { type CanvasNode, isSecret } from "./model";
import { isToken, sizeOf } from "./token";

/** How many cells off the boxes that hold the point a place is looked for. */
export const REACH = 3;
/** How much of the smaller of two tokens the other covers for its place to
 *  be taken: side by side on a turned grid their boxes' corners overlap. */
const OVER = 0.25;

/** What stands on the ground a token lands on: the boxes of the tokens
 *  there (the one that lands left out) and the doors as the table keeps
 *  them (undefined: as the file starts them). */
export type Ground = { taken: readonly Rect[]; door: (scene: string, wall: string) => boolean | undefined };
export const BARE: Ground = { taken: [], door: () => undefined };

/** The boxes of the tokens among `nodes`, but the one that lands (`mover`).
 *  One the game master hides counts for another hidden one alone: a
 *  player's token he moves would step aside, before her, from nothing she
 *  sees (the server counts none of them for her, `board_ground.rs`). */
export function takenBy(nodes: readonly CanvasNode[], mover: CanvasNode): Rect[] {
  return nodes.filter((n) => n.id !== mover.id && isToken(n) && (isSecret(mover) || !isSecret(n))).map((n) => [n.x, n.y, n.x + n.width, n.y + n.height]);
}

type Pt = [number, number];
const middle = (r: Rect): Pt => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
const hundredths = (n: number): number => Math.floor(n * 100 + 0.5);
const meets = (r: Rect, s: Rect): boolean => r[0] <= s[2] && s[0] <= r[2] && r[1] <= s[3] && s[1] <= r[3];
const inside = (a: Rect, b: Rect): boolean => a[0] >= b[0] - 0.5 && a[1] >= b[1] - 0.5 && a[2] <= b[2] + 0.5 && a[3] <= b[3] + 0.5;
const area = (r: Rect): number => (r[2] - r[0]) * (r[3] - r[1]);

/** The box moved into the scene, along each side it sticks out of and fits. */
function slid(r: Rect, scene: Rect): Rect {
  const along = (a: number, b: number, lo: number, hi: number): number => (b - a > hi - lo ? 0 : Math.max(lo - a, 0) - Math.max(b - hi, 0));
  const dx = along(r[0], r[2], scene[0], scene[2]);
  const dy = along(r[1], r[3], scene[1], scene[3]);
  return [r[0] + dx, r[1] + dy, r[2] + dx, r[3] + dy];
}

/** The boxes of a token of `n` cells, in the order they are tried. */
function boxes(cell: Cell, scene: Rect, at: Pt, n: number): Rect[] {
  const hex = cell.hex ?? null;
  let first = boxIn(cell, at, n);
  if (!cell.square && !hex) first = slid(first, scene);
  const w = first[2] - first[0];
  const h = first[3] - first[1];
  // A token under one cell steps by its own side; on hexes, by a hex.
  const part = hex ? 1 : Math.min(n, 1);
  const sx = cell.size * part;
  const sy = cell.sizeY * part;
  const sin = Math.sin((cell.angle * Math.PI) / 180);
  const cos = Math.cos((cell.angle * Math.PI) / 180);
  const tall = (sx * Math.sqrt(3)) / 2;
  const shift = (i: number, j: number): Pt => {
    const [x, up] = hex === "pointy" ? [sx * (i + j / 2), j * tall] : hex === "flat" ? [i * tall, sx * (j + i / 2)] : [i * sx, j * sx];
    const y = (up * sy) / sx;
    return cell.angle === 0 ? [x, y] : [x * cos - y * sin, x * sin + y * cos];
  };
  const most = Math.round((Math.max(n, 1) - 1 + REACH) / part);
  const out: { key: [number, number, number, number, number]; r: Rect }[] = [];
  for (let j = -most; j <= most; j++) {
    for (let i = -most; i <= most; i++) {
      if (i === 0 && j === 0) {
        out.push({ key: [0, -1, 0, 0, 0], r: first });
        continue;
      }
      const [dx, dy] = shift(i, j);
      let x = first[0] + dx;
      let y = first[1] + dy;
      if (hex || cell.angle !== 0) [x, y] = [hundredths(x) / 100, hundredths(y) / 100];
      const r: Rect = [x, y, x + w, y + h];
      const m = middle(r);
      const holds = at[0] >= r[0] && at[0] < r[2] && at[1] >= r[1] && at[1] < r[3];
      out.push({ key: [holds ? 0 : 1, hundredths(Math.hypot(m[0] - at[0], m[1] - at[1])), Math.abs(i) + Math.abs(j), j, i], r });
    }
  }
  out.sort((a, b) => {
    for (let k = 0; k < 5; k++) if (a.key[k] !== b.key[k]) return a.key[k]! - b.key[k]!;
    return 0;
  });
  return out.map((o) => o.r);
}

const liesOn = (b: Rect, taken: readonly Rect[]): boolean =>
  taken.some((t) => {
    const w = Math.min(b[2], t[2]) - Math.max(b[0], t[0]);
    const h = Math.min(b[3], t[3]) - Math.max(b[1], t[1]);
    return w > 0 && h > 0 && w * h > OVER * Math.min(area(b), area(t));
  });

/** Where a token of `cells` cells stands in `scene` (one of `scenes`),
 *  whose cell is `cell`, brought to the point `at` of it; null: there is no
 *  room for it there. */
export function placeAt(scenes: readonly TpScene[], scene: TpScene, cell: Cell, at: Pt, cells: number, ground: Ground = BARE): Rect | null {
  const n = sizeOf(cells);
  const tried = boxes(cell, scene.rect, at, n);
  const all = tried.reduce<Rect>((a, r) => [Math.min(a[0], r[0]), Math.min(a[1], r[1]), Math.max(a[2], r[2]), Math.max(a[3], r[3])], [at[0], at[1], at[0], at[1]]);
  // The walls by the point, once: a door that stands open is none.
  const walls: JudgeWall[] = [];
  for (const s of scenes) {
    if (!meets(all, s.rect)) continue;
    for (const w of s.walls ?? []) if (meets(all, w.box) && !(w.door !== null && (ground.door(s.id, w.id) ?? w.door))) walls.push(w);
  }
  // The middles of the cells a box covers, from its own.
  const sin = Math.sin((cell.angle * Math.PI) / 180);
  const cos = Math.cos((cell.angle * Math.PI) / 180);
  const side = Math.max(1, Math.floor(n));
  const under: Pt[] = [];
  for (let b = 0; b < side; b++) {
    for (let a = 0; a < side; a++) {
      const x = (a - (side - 1) / 2) * cell.size;
      const y = (b - (side - 1) / 2) * cell.sizeY;
      under.push(!cell.square || cell.angle === 0 ? [x, y] : [x * cos - y * sin, x * sin + y * cos]);
    }
  }
  const fits = (r: Rect): boolean => {
    const m = middle(r);
    if (!inside(r, scene.rect) || sceneAt(scenes, r)?.id !== scene.id) return false;
    return !under.some((u) => walls.some((w) => crosses(at, [m[0] + u[0], m[1] + u[1]], w.line)));
  };
  let over: Rect | null = null;
  for (const r of tried) {
    const taken = liesOn(r, ground.taken);
    if ((taken && over) || !fits(r)) continue;
    if (!taken) return r;
    over = r;
  }
  return over;
}
