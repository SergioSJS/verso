// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The quick "Visão dos tokens" switch (ADR 0121 item 10, 2026-11-18: the
// maintainer's test world was made before token vision and had no vision
// keys; turning it on should be one click). It writes, as one step of the
// board's history: the scene's vision at its defaults, and for the party's
// tokens with no vision yet a darkvision of 12 cells in the grid's units
// (decided 2026-11-21: in light a token sees its whole line of sight), the
// party marked (`solo.ts`). Undo takes it all back.

import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type El, nodeData } from "./model";
import { type Box, type Grid, sceneOf, withScene } from "./scene";
import { quickRange, quickVision, sceneTokens } from "./solo";
import { tokenNote, withToken } from "./token";
import { DEFAULT_VISION, withVision } from "./vision";
import { type VisionStrings } from "./visionStrings";

/** Who was given sight, and how far in the dark (null: none). */
export type SightGiven = { names: string[]; range: number | null; unit: string };

/** Whether a player of the table edits the note: her character's. */
type Player = ((note: string) => boolean) | undefined;

/** What vision going on writes to the tokens of the scene in `box`: the
 *  party's with no vision yet. */
function givenIn(els: readonly El[], box: Box, grid: Grid | null, player?: Player): { changes: ReturnType<typeof quickVision>; said: SightGiven } {
  const tokens = sceneTokens(els as El[], box);
  const players = new Set(player ? tokens.flatMap((t) => (player(tokenNote(nodeData(t.el)!) ?? "") ? [t.el.id] : [])) : []);
  const changes = quickVision(tokens, grid, players);
  const names = tokens
    .filter((t) => changes.has(t.el.id))
    .map((t) => {
      const n = nodeData(t.el);
      const f = typeof n?.["file"] === "string" ? n["file"] : "";
      return (f.split("/").pop() ?? f).replace(/\.md$/i, "");
    });
  return { changes, said: { names, range: quickRange(grid), unit: grid?.unit ?? "" } };
}

/** The party's tokens given sight, in the same step of the history as the
 *  write that follows: vision turned on in the scene's settings left them
 *  blind in the dark, where the quick switch did not (2026-12-22). */
export function givePartySight(api: ExcalidrawImperativeAPI, box: Box, grid: Grid | null, player?: Player): SightGiven {
  const { changes, said } = givenIn(api.getSceneElements() as unknown as El[], box, grid, player);
  if (changes.size > 0) {
    api.updateScene({
      elements: api.getSceneElementsIncludingDeleted().map((e) => {
        const t = e.isDeleted ? undefined : changes.get(e.id);
        const n = t ? nodeData(e as unknown as El) : null;
        return t && n ? newElementWith(e, { customData: { ...(e.customData ?? {}), canvas: withToken(n, t) } } as never) : e;
      }),
      captureUpdate: CaptureUpdateAction.EVENTUALLY,
    });
  }
  return said;
}

/** Turn token vision on for the scene `id` (its frame's box `box`): the
 *  names of the tokens given sight, and the darkvision given (null: none). */
export function turnVisionOn(api: ExcalidrawImperativeAPI, id: string, box: Box, lang: string, player?: Player): SightGiven | null {
  const els = api.getSceneElements() as unknown as El[];
  const frame = els.find((e) => e.id === id);
  const node = frame ? nodeData(frame) : null;
  const scene = node ? sceneOf(node, lang) : null;
  if (!frame || !node || !scene) return null;
  const { changes, said } = givenIn(els, box, scene.grid, player);
  api.updateScene({
    elements: api.getSceneElementsIncludingDeleted().map((e) => {
      if (e.isDeleted) return e;
      const n = nodeData(e as unknown as El);
      if (!n) return e;
      if (e.id === id) return newElementWith(e, { customData: { ...(e.customData ?? {}), canvas: withScene(n, withVision(scene, { ...DEFAULT_VISION })) } } as never);
      const t = changes.get(e.id);
      return t ? newElementWith(e, { customData: { ...(e.customData ?? {}), canvas: withToken(n, t) } } as never) : e;
    }),
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return said;
}

/** The line said once vision is on: who sees in the dark, and how far. */
export const sightSaid = (vs: VisionStrings, r: SightGiven, lang: string): string => vs.quickDone(r.names, r.range === null ? "" : `${r.range.toLocaleString(lang)} ${r.unit}`.trim());
