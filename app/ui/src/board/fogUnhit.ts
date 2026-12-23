// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The fog's items take no press in Desenho (2026-12-22). Each is a locked
// rectangle of Excalidraw's that nobody draws (fog.ts), and Excalidraw
// answers a press on a locked thing: a padlock and a dashed outline over
// nothing, in place of what lies there — after *Cobrir tudo* the scene's own
// border, whose box the item has — and the padlock let the fog be dragged
// away. Here a press that would land on one is what is under it: selected a
// moment before Excalidraw reads the press, so that a drag carries it too;
// and where nothing is under it, the padlock goes as it comes.

import { hitElementItself } from "@excalidraw/element";
import { CaptureUpdateAction, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { type RefObject, useCallback, useEffect } from "react";
import { flushSync } from "react-dom";
import { isFogItem } from "./fog";
import { underFog } from "./fogUnder";

/** How far from a line a press still lands on it, on the screen (Excalidraw's own). */
const NEAR = 7;

export function useFogUnhit(api: RefObject<ExcalidrawImperativeAPI | null>, container: RefObject<HTMLElement | null>): { onChange: (els: readonly ExcalidrawElement[], st: AppState) => void } {
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const down = (e: PointerEvent): void => {
      const a = api.current;
      if (!a || e.defaultPrevented || e.shiftKey || !(e.target instanceof HTMLCanvasElement)) return;
      const st = a.getAppState();
      if (st.activeTool.type !== "selection") return;
      const els = a.getSceneElements();
      if (!els.some(isFogItem)) return;
      const p = viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, st);
      const byId = new Map(els.map((x) => [x.id, x] as const));
      const hits = (x: ExcalidrawElement): boolean => hitElementItself({ point: [p.x, p.y] as never, element: x as never, threshold: NEAR / st.zoom.value, elementsMap: byId as never, frameNameBound: null });
      const under = underFog(els, hits);
      if (under === null || under === "nothing" || st.selectedElementIds[under.id]) return;
      flushSync(() => a.updateScene({ appState: { selectedElementIds: { [under.id]: true } } as never, captureUpdate: CaptureUpdateAction.NEVER }));
    };
    el.addEventListener("pointerdown", down, true);
    return () => el.removeEventListener("pointerdown", down, true);
  }, [api, container]);

  // The padlock, and the right-click menu, of a fog item: put away.
  const onChange = useCallback(
    (els: readonly ExcalidrawElement[], st: AppState): void => {
      const locked = st.activeLockedId;
      const picked = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
      if (!locked && picked.length === 0) return;
      const fog = (id: string): boolean => els.some((x) => x.id === id && isFogItem(x));
      const lock = locked !== null && fog(locked);
      const kept = picked.length === 1 && fog(picked[0]!) ? [] : picked;
      if (!lock && kept.length === picked.length) return;
      window.setTimeout(
        () =>
          api.current?.updateScene({
            appState: { ...(lock ? { activeLockedId: null } : {}), ...(kept.length < picked.length ? { selectedElementIds: {}, contextMenu: null } : {}) } as never,
            captureUpdate: CaptureUpdateAction.NEVER,
          }),
        0,
      );
    },
    [api],
  );
  return { onChange };
}
