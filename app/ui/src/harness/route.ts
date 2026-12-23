// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The way of a token to a place tapped (ADR 0121 item 5a), played in the
// page: `verso_core::board_route`'s answer worked out plainly (a flood over
// the cells round the token, each step judged by the window's own
// `moveJudge.ts`), for the harness's `table_sight_route` and
// `board_solo_route`. The core's own is the one tested for its ways.

import type { SightRoute } from "../bindings";
import { type Rect, judgeMove, judgeScene, sceneAt } from "../board/moveJudge";
import { sceneOf } from "../board/scene";
import { padSteps } from "../board/walk";

type Box = { id: string; x: number; y: number; width: number; height: number };

const REACH = 40;

export function harnessRoute(frames: readonly (Box & { scene: unknown })[], token: Box, x: number, y: number): SightRoute {
  const none: SightRoute = { found: false, paused: false, way: [] };
  const scenes = frames.map((f) => judgeScene(f.id, f.x, f.y, f.width, f.height, f.scene));
  const from: Rect = [token.x, token.y, token.x + token.width, token.y + token.height];
  const here = sceneAt(scenes, from);
  const frame = frames.find((f) => f.id === here?.id);
  if (!here || !frame) return none;
  const steps = padSteps(sceneOf({ type: "group", verso: { scene: frame.scene } })?.grid ?? null);
  const cell = Math.hypot(...steps[0]!.d);
  const key = (p: readonly [number, number]): string => `${Math.round(p[0])} ${Math.round(p[1])}`;
  const start: [number, number] = [token.x + token.width / 2, token.y + token.height / 2];
  const box = (p: readonly [number, number]): Rect => [p[0] - token.width / 2, p[1] - token.height / 2, p[0] + token.width / 2, p[1] + token.height / 2];
  const before = new Map<string, [number, number] | null>([[key(start), null]]);
  let edge: [number, number][] = [start];
  const near = (p: readonly [number, number]): boolean => Math.abs(p[0] - x) <= cell / 2 && Math.abs(p[1] - y) <= cell / 2;
  for (let n = 0; n < REACH && edge.length > 0; n++) {
    const next: [number, number][] = [];
    for (const p of edge) {
      if (near(p)) {
        const way: [number, number][] = [];
        for (let q: [number, number] | null = p; q && key(q) !== key(start); q = before.get(key(q)) ?? null) way.unshift(q);
        return { found: true, paused: false, way };
      }
      // Straight ways first, so a slanted one is taken only when shorter.
      for (const s of [...steps].sort((a, b) => Math.hypot(...a.d) - Math.hypot(...b.d))) {
        const q: [number, number] = [p[0] + s.d[0], p[1] + s.d[1]];
        if (before.has(key(q)) || judgeMove(scenes, box(p), box(q)) !== "ok" || sceneAt(scenes, box(q))?.id !== here.id) continue;
        before.set(key(q), p);
        next.push(q);
      }
    }
    edge = next;
  }
  return none;
}
