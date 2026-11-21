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
import { type Box, sceneOf, withScene } from "./scene";
import { quickRange, quickVision, sceneTokens } from "./solo";
import { withToken } from "./token";
import { DEFAULT_VISION, withVision } from "./vision";

/** Turn token vision on for the scene `id` (its frame's box `box`): the
 *  names of the tokens given sight, and the darkvision given (null: none). */
export function turnVisionOn(api: ExcalidrawImperativeAPI, id: string, box: Box, lang: string): { names: string[]; range: number | null; unit: string } | null {
  const els = api.getSceneElements() as unknown as El[];
  const frame = els.find((e) => e.id === id);
  const node = frame ? nodeData(frame) : null;
  const scene = node ? sceneOf(node, lang) : null;
  if (!frame || !node || !scene) return null;
  const tokens = sceneTokens(els, box);
  const changes = quickVision(tokens, scene.grid);
  const names = tokens.filter((t) => changes.has(t.el.id)).map((t) => {
    const n = nodeData(t.el);
    const f = typeof n?.["file"] === "string" ? n["file"] : "";
    return (f.split("/").pop() ?? f).replace(/\.md$/i, "");
  });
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
  return { names, range: quickRange(scene.grid), unit: scene.grid?.unit ?? "" };
}
