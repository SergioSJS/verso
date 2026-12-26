// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A drawn frame made a scene, with fog and vision (the maintainer's
// decision of 2026-11-19: "pq não posso transformar um quadro da
// ferramenta de quadro em uma cena? deveria ser possível"). A scene that
// names no map picture is a drawn scene: its map is the drawing inside its
// frame. Under fog a player is served that drawing only as tiles, masked by
// the server as a picture map's are; its strokes are never served to her
// (`verso_core::scene_drawing`). This is the game master's half: the
// drawing made one picture (`drawnRender.ts`), the frame's exact box at
// DRAWN_SCALE pixels a board unit, for the cutter (`cutPicture`), and the
// drawing's signature, which says when to ask the server whether the tiles
// are stale. Pure: no DOM, no Excalidraw.
//
// What is made into the picture is only what a player would be served of
// the drawing with no fog: a scene's drawings (`drawingsIn`: no card, token,
// pin, fog item or tracing; nothing hidden, nor the bound text of a hidden
// shape), and neither an area (drawn over the fog for the whole table) nor
// a player's annotation (served by its own rule), nor anything bound to a
// hidden card. The server names the tiles by its own reading of the
// drawing (its stamp): the window never says which drawing they are of.

import { isArea } from "./area";
import { isFogItem } from "./fog";
import { SIDE_MOST } from "./fogTiles";
import { isHidden } from "./hidden";
import { type El, nodeData } from "./model";
import { meets, type PlayScene } from "./play";
import { type Box, type Scene } from "./scene";
import { isTraced } from "./tracing";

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

/** The drawn elements of a scene (once Jogar's, now the bake's, moved
 *  here when Jogar was deleted, ADR 0124 R7), in the board's order: every
 *  element of the drawing whose frame is the scene or whose box meets it —
 *  a stroke, a shape, a line, an arrow, a text, a picture or a frame drawn
 *  in it, any kind the server withholds from a player under the scene's
 *  fog (`verso_core::scene_drawing::is_drawing`: whatever is no card), so
 *  that what it withholds reaches her as tiles (Fable 2026-11-21 server
 *  M7) — and the text bound to one of them (a text bound to anything
 *  else, an edge's label, never). Never the scene's own frame, a card's
 *  element (a token, a map, a note: drawn in their own way), an edge
 *  between cards, a fog stroke, a map's tracing, an element drawn
 *  invisible, or a deleted one. Only what the window holds — the server's
 *  projection for a player — and of it, a hidden element only for
 *  `hidden` (the game master's own view). */
export function drawingsIn(els: readonly El[], scene: Pick<PlayScene, "id" | "box">, hidden: boolean): El[] {
  const shown = (e: El): boolean =>
    !e.isDeleted && e.id !== scene.id && e.customData?.canvas === undefined && !isFogItem(e) && !isTraced(e) && (typeof e["opacity"] === "number" ? e["opacity"] : 100) > 0 && (hidden || !isHidden(e));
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

/** The scene record's key that marks it drawn (`verso_core::scene_drawing`):
 *  the game master's alone, never served to a player. */
export const DRAWN = "drawn";

/** Whether the scene is a drawn scene: marked, naming no map picture. */
export const isDrawnScene = (scene: Scene): boolean => scene.map === null && scene.rest[DRAWN] === true;

/** The scene marked drawn when it has no picture to be its map (`picture`:
 *  the frame holds one, which the scene's alignment names); as it is
 *  otherwise. Written by his window when the frame is made a scene, saved
 *  in its dialog, or given its first fog: never read from a missing map
 *  alone (a player's projection cuts `map` too). */
export function withDrawn(scene: Scene, picture: boolean): Scene {
  if (picture || scene.map !== null || scene.rest[DRAWN] === true) return scene;
  return { ...scene, rest: { ...scene.rest, [DRAWN]: true } };
}

/** Pixels a board unit of a drawn scene's picture (more where the zoom
 *  asks: the pyramid's top level; fewer for a frame past SIDE_MOST). */
export const DRAWN_SCALE = 2;

/** How long the drawing is still before his window asks again (ms). */
export const DRAWN_SETTLE_MS = 1200;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Whether a player wrote the element (an annotation: the server's
 *  `board_vision::is_annotation`, any `by` but null). */
function annotated(e: El): boolean {
  const v = e.customData?.["verso"];
  return isRecord(v) && "by" in v && v["by"] !== null && v["by"] !== undefined;
}

/** The element a binding names. */
const bound = (b: unknown): string | null => (isRecord(b) && typeof b["elementId"] === "string" ? b["elementId"] : null);

/** The drawing of the scene `frame` as a player would be served it with no
 *  fog: what is made into its picture. */
export function bakeable(els: readonly El[], frame: { id: string; box: Box }): El[] {
  const hiddenCards = new Set<string>();
  const hiddenGroups = new Set<string>();
  for (const e of els) {
    if (e.isDeleted || !nodeData(e) || !isHidden(e)) continue;
    hiddenCards.add(e.id);
    for (const g of (e as unknown as { groupIds?: readonly string[] }).groupIds ?? []) hiddenGroups.add(g);
  }
  return drawingsIn(els, frame, false).filter((e) => {
    if (isArea(e) || annotated(e)) return false;
    const r = e as unknown as { startBinding?: unknown; endBinding?: unknown; groupIds?: readonly string[] };
    if ([bound(r.startBinding), bound(r.endBinding)].some((id) => id !== null && hiddenCards.has(id))) return false;
    return !(r.groupIds ?? []).some((g) => hiddenGroups.has(g));
  });
}

/** What the drawing of a scene is, for the window: changes when an element
 *  of it does (its id, its version) or the frame's box. Not the server's
 *  stamp (that one names the tiles); only a reason to ask it again. */
export function drawnSig(els: readonly El[], frame: { id: string; box: Box }): string {
  const b = frame.box;
  return `${b.x},${b.y},${b.width},${b.height}|${bakeable(els, frame)
    .map((e) => `${e.id}:${String(e["version"])}`)
    .join(",")}`;
}

/** The pixels a board unit a frame of `box` is drawn at: DRAWN_SCALE, less
 *  for a frame whose longer side would pass SIDE_MOST. */
export function scaleFor(box: Box): number {
  const side = Math.max(box.width, box.height, 1);
  return Math.min(DRAWN_SCALE, SIDE_MOST / side);
}
