// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// *Mover mapa* (the maintainer, 2026-11-22: "não era mais fácil
// simplesmente ter a opção com botão direito pra destravar? eu tenho que
// abrir a merda da cena pra destravar?"): a right click on a scene's map
// (a long press on a phone), in any mode, offers to move it; who runs the
// scene then drags it, and the whole scene goes with it in every frame —
// its frame, map, grid, tokens, cards, pins, drawings, fog strokes and
// areas — the walls, doors, teleport points, lights and sounds with them,
// as they lie relative to the scene's corner. Let go, it is written as one
// step of the board's history, and the map stays locked: the move never
// unlocks it (mapLock.ts keeps *Destravar mapa* for a longer while).
//
// A pure translation, not the map card's follow (sceneFollow.ts, where the
// card moves inside a frame that stays and grows): here the frame moves
// with everything in it, its size kept, so the scene still lies as it was
// aligned. What is of the scene is what the follow takes (an element whose
// frame is the scene's; one with no frame whose centre lies in the scene,
// the smallest scene holding it; a text bound to such a container), and
// the scene's own fog strokes and areas (by their `of`). Another frame
// inside it, and what is in that frame, stay.
//
// Pure: no DOM, no Excalidraw. Light: one pass over the board's elements
// when the drag begins; each frame of the drag then patches only the
// scene's own, from where they were when it began.

import { areaOf } from "./area";
import { itemOf } from "./fog";
import { type El, nodeData } from "./model";

type Box = { x: number; y: number; width: number; height: number };

/** A scene's move as it began: each member's place then (the frame first). */
export type MoveStart = { scene: string; from: Map<string, { x: number; y: number }>; frameData: Record<string, unknown> | null };

const holds = (b: Box, x: number, y: number): boolean => x >= b.x && y >= b.y && x <= b.x + b.width && y <= b.y + b.height;
const area = (b: Box): number => b.width * b.height;
const r2 = (n: number): number => Math.round(n * 100) / 100;

/** The scene `scene`'s elements, as the move begins; null: no such scene. */
export function moveStart(els: readonly El[], scene: string): MoveStart | null {
  const frame = els.find((e) => e.id === scene && e.type === "frame" && !e.isDeleted);
  if (!frame) return null;
  const frames = els.filter((e) => e.type === "frame" && !e.isDeleted);
  const byId = new Map(els.map((e) => [e.id, e] as const));
  const ofScene = (e: El): boolean => {
    if (e.frameId) return e.frameId === scene;
    const cx = e.x + e.width / 2;
    const cy = e.y + e.height / 2;
    let best: El | null = null;
    for (const f of frames) if (holds(f, cx, cy) && (best === null || area(f) < area(best))) best = f;
    return best?.id === scene;
  };
  const from = new Map<string, { x: number; y: number }>([[frame.id, { x: frame.x, y: frame.y }]]);
  for (const e of els) {
    if (e.isDeleted || e.type === "frame") continue;
    const fog = itemOf(e);
    const ar = fog ? null : areaOf(e);
    if (fog || ar) {
      if ((fog ?? ar)?.of === scene) from.set(e.id, { x: e.x, y: e.y });
      continue;
    }
    const containerId = (e as { containerId?: unknown }).containerId;
    const container = typeof containerId === "string" ? byId.get(containerId) : undefined;
    if (container ? container.type !== "frame" && ofScene(container) : ofScene(e)) from.set(e.id, { x: e.x, y: e.y });
  }
  // The frame's canvas node keeps its place too (sceneFollow.ts writes it so).
  const data = nodeData(frame) && frame.customData ? (frame.customData as Record<string, unknown>) : null;
  return { scene, from, frameData: data };
}

/** What `newElementWith` takes for each member, the scene moved by (dx, dy)
 *  board units from where it began; (0, 0) puts it back. */
export function movePatches(start: MoveStart, dx: number, dy: number): Map<string, Record<string, unknown>> {
  const out = new Map<string, Record<string, unknown>>();
  for (const [id, p] of start.from) {
    const x = r2(p.x + dx);
    const y = r2(p.y + dy);
    const d = id === start.scene ? start.frameData : null;
    if (d) out.set(id, { x, y, customData: { ...d, canvas: { ...(d["canvas"] as Record<string, unknown>), x, y } } });
    else out.set(id, { x, y });
  }
  return out;
}
