// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a press on the board lands on, for the guard that keeps a scene's
// map card in place (tokenGuard.ts; the maintainer's test of 2026-11-18: the
// map dragged 160 px in Preparar left the picture off its grid and walls).
// A scene's map card moves only by the scene dialog's align tools:
// a press on it selects it (its menu) and never drags it, an arrow key does
// not nudge it, and a drag of a selection that holds it leaves it behind.
// Pure: no Excalidraw, no DOM.

import { type El, isMap, nodeData } from "./model";
import { sceneOf } from "./scene";

type Box = { x: number; y: number; width: number; height: number };

/** The box an element covers: a line's or a drawing's from its points (its
 *  `x`, `y` are its first point's, not its corner). */
export function boxOf(e: El): Box {
  const pts = e.points;
  if (Array.isArray(pts) && pts.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [px, py] of pts) {
      minX = Math.min(minX, px);
      minY = Math.min(minY, py);
      maxX = Math.max(maxX, px);
      maxY = Math.max(maxY, py);
    }
    return { x: e.x + minX, y: e.y + minY, width: maxX - minX, height: maxY - minY };
  }
  return { x: e.x, y: e.y, width: e.width, height: e.height };
}

const holds = (b: Box, p: { x: number; y: number }): boolean => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.width && p.y <= b.y + b.height;

/** The topmost element whose box holds the point, as Excalidraw would be
 *  pressed: frames (pressed by their name, not their inside) and locked
 *  elements (never hit) passed through. By box: an element drawn over the
 *  map is taken as hit wherever its box lies, so the map is guarded only
 *  where nothing else may be (it fails open, to Excalidraw's own press). */
export function topHit(els: readonly El[], p: { x: number; y: number }): El | undefined {
  for (let i = els.length - 1; i >= 0; i--) {
    const e = els[i]!;
    if (e.isDeleted || e.type === "frame" || e["locked"] === true) continue;
    if (holds(boxOf(e), p)) return e;
  }
  return undefined;
}

/** Whether the element is a scene's map: the card a scene names as its
 *  map (`verso.scene.map`), or a card marked a map (`verso.map`) whose
 *  centre lies inside a scene. */
export function isMapInScene(e: El | undefined, els: readonly El[], lang: string): boolean {
  if (!e || e.isDeleted || e.type !== "embeddable") return false;
  const n = nodeData(e);
  if (!n) return false;
  const marked = isMap(n);
  const cx = e.x + e.width / 2;
  const cy = e.y + e.height / 2;
  return els.some((f) => {
    if (f.type !== "frame" || f.isDeleted) return false;
    const sc = sceneOf(nodeData(f), lang);
    if (!sc) return false;
    return sc.map === e.id || (marked && cx >= f.x && cy >= f.y && cx <= f.x + f.width && cy <= f.y + f.height);
  });
}

/** A selection of several elements without its maps inside a scene (they
 *  stay behind when the rest is dragged or nudged); null when it holds
 *  none of them or nothing else. */
export function withoutMaps(ids: readonly string[], els: readonly El[], lang: string): string[] | null {
  if (ids.length < 2) return null;
  const byId = new Map(els.map((e) => [e.id, e] as const));
  const kept = ids.filter((id) => !isMapInScene(byId.get(id), els, lang));
  return kept.length === ids.length || kept.length === 0 ? null : kept;
}
