// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a press on the board lands on, for the guard that keeps a scene's
// map card in place (tokenGuard.ts; the maintainer's test of 2026-11-18: the
// map dragged 160 px in Preparar left the picture off its grid and walls).
// A scene's map card is locked unless the game master unlocks it
// (mapLock.ts): a press on it selects it (its menu) and never drags it, an
// arrow key does not nudge it, and a drag of a selection that holds it
// leaves it behind; unlocked, who runs the scene drags and resizes it.
// Pure: no Excalidraw, no DOM.

import { type El, isMap, nodeData } from "./model";
import { sceneMapCard } from "./play";
import { hitPlay } from "./playHit";
import { mapLocked } from "./mapLock";
import { type Scene, sceneOf } from "./scene";
import { isToken } from "./token";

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
 *  map (`verso.scene.map`), a card marked a map (`verso.map`) whose centre
 *  lies inside a scene, or the picture a scene that names none takes as
 *  its map (play.ts `sceneMapCard`: the largest inside it; the maintainer's
 *  report of 2026-11-19, a map moved from 0,0 to 1,1 by the arrows while
 *  he only moved a token, the scene drawn on it in Jogar all the same). */
export function isMapInScene(e: El | undefined, els: readonly El[], lang: string): boolean {
  return sceneOfMap(e, els, lang) !== null;
}

/** The scene whose map the element is (`isMapInScene`'s rule), or null. */
export function sceneOfMap(e: El | undefined, els: readonly El[], lang: string): Scene | null {
  if (!e || e.isDeleted || e.type !== "embeddable") return null;
  const n = nodeData(e);
  if (!n || isToken(n)) return null;
  const marked = isMap(n);
  const cx = e.x + e.width / 2;
  const cy = e.y + e.height / 2;
  let cards: El[] | null = null;
  for (const f of els) {
    if (f.type !== "frame" || f.isDeleted) continue;
    const sc = sceneOf(nodeData(f), lang);
    if (!sc) continue;
    if (sc.map === e.id || (marked && cx >= f.x && cy >= f.y && cx <= f.x + f.width && cy <= f.y + f.height)) return sc;
    if (sc.map) continue;
    cards ??= els.filter((x) => x.type === "embeddable" && !x.isDeleted);
    if (sceneMapCard(null, { x: f.x, y: f.y, width: f.width, height: f.height }, cards)?.id === e.id) return sc;
  }
  return null;
}

/** Whether a scene's map may be moved and resized here: its scene's map
 *  unlocked (mapLock.ts, the game master's switch) and this window runs
 *  the scene (`runs`). A locked map, or anyone else's window: never. */
export function mapFree(e: El | undefined, els: readonly El[], lang: string, runs: boolean): boolean {
  if (!runs) return false;
  const sc = sceneOfMap(e, els, lang);
  return sc !== null && !mapLocked(sc);
}

/** The ids of a selection less the scenes' maps in it (`isMapInScene`). */
export function lessMaps(ids: readonly string[], els: readonly El[], lang: string): string[] {
  const byId = new Map(els.map((e) => [e.id, e] as const));
  return ids.filter((id) => !isMapInScene(byId.get(id), els, lang));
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

/** What a finger's press on the Prepare board lands on (the polish round
 *  of 2026-11-19: at a low zoom a token shrank with the map and a finger
 *  missed it): Play's rule (playHit.ts) — a token, then a door, each
 *  answering 44 px across at any zoom, the nearest winning — where nothing
 *  else is pressed (a press on another card stays that card's; the map
 *  inside a scene does not count). `doors`: the door buttons' middles, in
 *  board units; `zoom`: the board's. A token pressed outside its box is
 *  grabbed at the point of it nearest the finger (`grab`), so a drag moves
 *  it as far as the finger goes. */
export type TouchHit = { token: El; inside: boolean; grab: { x: number; y: number } } | { door: number } | null;

export function touchHit(els: readonly El[], doors: readonly { x: number; y: number }[], p: { x: number; y: number }, zoom: number): TouchHit {
  if (!(zoom > 0)) return null;
  const tokens = els.filter((e) => !e.isDeleted && e.type === "embeddable" && isToken(nodeData(e)));
  // A press inside a token's box is that token's (the topmost), as Excalidraw has it.
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i]!;
    if (holds(t, p)) return { token: t, inside: true, grab: { x: p.x, y: p.y } };
  }
  const top = topHit(els, p);
  if (top && !isMapInScene(top, els, "en")) return null;
  const hit = hitPlay(
    tokens.map((t) => ({ id: t.id, x: t.x, y: t.y, width: t.width, height: t.height })),
    doors.map((d, i) => ({ scene: "", wall: String(i), x: d.x, y: d.y })),
    p.x,
    p.y,
    zoom,
    true,
  );
  if (!hit) return null;
  if ("door" in hit) return { door: Number(hit.door.wall) };
  const t = tokens.find((e) => e.id === hit.token)!;
  const pad = Math.min(1, t.width / 4, t.height / 4);
  const grab = { x: Math.min(Math.max(p.x, t.x + pad), t.x + t.width - pad), y: Math.min(Math.max(p.y, t.y + pad), t.y + t.height - pad) };
  return { token: t, inside: false, grab };
}
