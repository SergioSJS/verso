// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// "Importar mapa do Watabou…" inside an open board (ADR 0120, "Into a board
// that is open"): the board's Insert menu, the right-click on the empty
// board and the phone's ⋯ sheet open the window's import; the board it
// would have made is laid into this one (`intoBoard.ts`) in one step of the
// history — one change sent to the room, as a paste is — selected and
// brought into view.

import { CaptureUpdateAction, restoreElements } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { RefObject } from "react";
import { intoBoard } from "./intoBoard";
import { type CanvasDoc, type El, toElements } from "./model";
import { sceneStrings } from "./sceneStrings";
import { type BoardHost } from "./types";
import { margined } from "./util";

/** Lay the import's board `made` into the board of `a`; the line to say,
 *  or null when nothing was laid (no board, nothing in it). */
export function placeImport(a: ExcalidrawImperativeAPI | null, made: CanvasDoc, folder: string, lang: string): string | null {
  if (!a) return null;
  const all = a.getSceneElementsIncludingDeleted() as unknown as El[];
  const laid = intoBoard(made, all, Math.random, lang);
  const els = restoreElements(toElements(laid.doc) as never, null, { refreshDimensions: true, repairBindings: true });
  if (els.length === 0) return null;
  a.updateScene({
    elements: [...a.getSceneElementsIncludingDeleted(), ...els],
    appState: { selectedElementIds: Object.fromEntries(laid.scenes.map((s) => [s.id, true] as const)) } as never,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  // Shown whole, as a group chosen in the outline is (view.tsx).
  a.setViewport({ target: margined(els), fit: "scale-down", animation: true });
  return sceneStrings(lang).importPlaced(Math.max(1, laid.scenes.length), folder);
}

/** The verb, for who runs the board's scenes where the window imports;
 *  undefined otherwise. */
export function importVerb(api: RefObject<ExcalidrawImperativeAPI | null>, host: BoardHost, runs: boolean): { label: string; title: string; run: () => void } | undefined {
  const open = host.importMap;
  if (!runs || !open) return undefined;
  const ss = sceneStrings(host.lang);
  return { label: ss.importMap, title: ss.importMapTitle, run: () => open((doc, folder) => placeImport(api.current, doc, folder, host.lang)) };
}
