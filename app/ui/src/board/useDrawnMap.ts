// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The game master's window and his drawn scenes (`drawnMap.ts`): each drawn
// scene's drawing signature, told only once the drawing has been still for
// DRAWN_SETTLE_MS — a drag or a stroke being drawn changes it at every
// frame, and each new signature asks the server whether the players' tiles
// are stale ("lightest and fastest": one question after the edit, not one a
// frame). Meanwhile the server, whose stamp changed at the first put, serves
// the players the scene covered where its tiles were (fails closed).

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject, useEffect, useRef, useState } from "react";
import { DRAWN_SETTLE_MS, drawnSig } from "./drawnMap";
import { type El } from "./model";
import { type Box } from "./scene";

/** Each drawn scene's settled drawing signature, by its id. `scenes`
 *  changes with every change of the board's elements (`sceneLayer`). */
export function useDrawnSigs(api: RefObject<ExcalidrawImperativeAPI | null>, scenes: readonly { id: string; box: Box }[], on: boolean): ReadonlyMap<string, string> {
  const [sigs, setSigs] = useState<ReadonlyMap<string, string>>(new Map());
  const timer = useRef<number | undefined>(undefined);
  const now = useRef(sigs);
  now.current = sigs;
  useEffect(() => {
    if (!on || scenes.length === 0) {
      if (now.current.size > 0) setSigs(new Map());
      return;
    }
    const els = (api.current?.getSceneElements() ?? []) as unknown as El[];
    const next = new Map(scenes.map((s) => [s.id, drawnSig(els, s)] as const));
    const same = next.size === now.current.size && [...next].every(([k, v]) => now.current.get(k) === v);
    window.clearTimeout(timer.current);
    if (same) return;
    // The first one at once (the scene just opened): nothing to wait for.
    if (now.current.size === 0) {
      setSigs(next);
      return;
    }
    timer.current = window.setTimeout(() => setSigs(next), DRAWN_SETTLE_MS);
  }, [api, scenes, on]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return sigs;
}
