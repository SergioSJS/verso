// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Excalidraw's own interaction kept off the table's things on the board
// (ADR 0121 P0-1). A token and a map card are Excalidraw embeddables, and
// Excalidraw gives every embeddable what a drawn shape has: a second click
// "enters" it (the card layer then rose over the grid, the fog and the
// walls), and its selection draws eight resize handles and a rotation
// handle. Here:
//
// - a token, a map card and a bare picture are never entered: an entered
//   one is let go at once, and the board never treats it as entered;
// - a selected token, and a map or picture card inside a scene, show no
//   handles and cannot be resized or rotated. The mechanism is Excalidraw's
//   own: while `croppingElementId` names an element that is not an
//   Excalidraw image, its renderer draws no transform handles and its
//   pointer code starts no resize or rotation (`maybeHandleResize` returns
//   at once), while a drag of the element still moves it. Seen in
//   Excalidraw's source (renderInteractiveScene, maybeHandleResize) and
//   held by e2e/board-play-mode.spec.mjs, which fails if a later build
//   changes it;
// - for a window that does not run the scene (a player, a reader), a press
//   on a token selects it (its panel) and never drags it: a player's drag
//   on the board was never sent (the real-server QA, 2026-11-17, M1); she
//   moves her token in Play, or by the arrows, both judged by the server;
// - a double click on a token opens its note beside the board.

import { CaptureUpdateAction, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject, useEffect, useRef } from "react";
import { isBarePicture } from "./cards";
import { type El, isMap, isNode, nodeData } from "./model";
import { sceneOf } from "./scene";
import { isToken, tokenNote } from "./token";
import { type BoardHost } from "./types";

const inside = (e: { x: number; y: number; width: number; height: number }, f: { x: number; y: number; width: number; height: number }): boolean => {
  const cx = e.x + e.width / 2;
  const cy = e.y + e.height / 2;
  return cx >= f.x && cy >= f.y && cx <= f.x + f.width && cy <= f.y + f.height;
};

/** What the guard does to an element: never entered; also no handles. */
export function guardOf(e: El, els: readonly El[], host: BoardHost): { enter: boolean; handles: boolean } {
  if (e.type !== "embeddable" || !isNode(e)) return { enter: false, handles: false };
  const n = nodeData(e);
  if (!n) return { enter: false, handles: false };
  if (isToken(n)) return { enter: true, handles: true };
  const picture = isMap(n) || isBarePicture(n, host);
  if (!picture) return { enter: false, handles: false };
  const inScene = els.some((f) => f.type === "frame" && !f.isDeleted && sceneOf(nodeData(f), host.lang) !== null && inside(e, f));
  return { enter: true, handles: inScene };
}

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  /** This window runs the scene (moves any token on the board). */
  runs: boolean;
  container: RefObject<HTMLDivElement | null>;
};

export type Guard = {
  /** Called from the board's onChange: the entered card, as the board
   *  should take it (null when it is guarded), after setting the state. */
  onChange: (state: AppState) => string | null;
  /** A double click on `hit`: opened beside when it is a token. */
  dblclick: (hit: El) => boolean;
};

export function useTokenGuard({ api, host, runs, container }: Deps): Guard {
  const runsRef = useRef(runs);
  runsRef.current = runs;
  const pending = useRef(false);

  const els = (): El[] => (api.current?.getSceneElements() ?? []) as unknown as El[];

  const onChange = (state: AppState): string | null => {
    const entered = state.activeEmbeddable?.state === "active" ? state.activeEmbeddable.element.id : null;
    const ids = Object.keys(state.selectedElementIds).filter((k) => state.selectedElementIds[k]);
    const all = entered || ids.length === 1 ? els() : [];
    const enteredEl = entered ? all.find((e) => e.id === entered) : undefined;
    const blockEnter = enteredEl ? guardOf(enteredEl, all, host).enter : false;
    const one = ids.length === 1 ? all.find((e) => e.id === ids[0]) : undefined;
    const want = one && guardOf(one, all, host).handles ? one.id : null;
    const cropping = state.croppingElementId ?? null;
    // Only a crop of ours is taken back: an Excalidraw image's own crop stays.
    const ours = cropping === null || all.some((e) => e.id === cropping && e.type === "embeddable");
    const fix = blockEnter || (ours && cropping !== want);
    if (fix && !pending.current) {
      pending.current = true;
      window.setTimeout(() => {
        pending.current = false;
        const a = api.current;
        if (!a) return;
        a.updateScene({ appState: { ...(blockEnter ? { activeEmbeddable: null } : {}), ...(ours ? { croppingElementId: want } : {}) } as never, captureUpdate: CaptureUpdateAction.NEVER });
      }, 0);
    }
    return blockEnter ? null : entered;
  };

  // A press on a token by a window that does not run the scene: selected,
  // never dragged (its own listener, before Excalidraw's).
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const down = (e: PointerEvent): void => {
      if (runsRef.current || (e.button !== 0 && e.pointerType === "mouse")) return;
      const a = api.current;
      if (!a || !(e.target instanceof HTMLCanvasElement)) return;
      const st = a.getAppState();
      if (st.activeTool.type !== "selection") return;
      const p = viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, st);
      const hit = [...els()].reverse().find((x) => x.type === "embeddable" && isToken(nodeData(x)) && p.x >= x.x && p.x <= x.x + x.width && p.y >= x.y && p.y <= x.y + x.height);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      a.updateScene({ appState: { selectedElementIds: { [hit.id]: true }, croppingElementId: hit.id } as never, captureUpdate: CaptureUpdateAction.NEVER });
    };
    el.addEventListener("pointerdown", down, true);
    return () => el.removeEventListener("pointerdown", down, true);
  }, [api, container]);

  const dblclick = (hit: El): boolean => {
    const n = nodeData(hit);
    const note = n && isToken(n) ? tokenNote(n) : null;
    if (!note) return false;
    if (host.exists(note)) host.openFile(note, true);
    return true;
  };

  return { onChange, dblclick };
}
