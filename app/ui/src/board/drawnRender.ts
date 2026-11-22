// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A drawn scene's drawing made one picture by the game master's window
// (`drawnMap.ts`), for the cutter: Excalidraw's own renderer, so the tiles
// look as the drawing does on the board.

import { exportToCanvas } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import { bakeable, scaleFor } from "./drawnMap";
import { SIDE_MOST } from "./fogTiles";
import { type El } from "./model";
import { type Box } from "./scene";

/** The scene's drawing as one picture of its frame's exact box, in light
 *  colours on nothing (the player's window draws it in the board's theme);
 *  null when the frame is not on the board. Excalidraw's own renderer, the
 *  frame as the export's frame: no outline, no name, clipped to it; a
 *  picture of the drawing drawn from the board's `files` (the server
 *  withholds it from her as it does a stroke: Fable 2026-11-21 server M7). */
export async function drawDrawing(els: readonly El[], frameId: string, files: BinaryFiles | null): Promise<HTMLCanvasElement | null> {
  const frame = els.find((e) => e.id === frameId && !e.isDeleted && e.type === "frame");
  if (!frame) return null;
  const box: Box = { x: frame.x, y: frame.y, width: frame.width, height: frame.height };
  const k = scaleFor(box);
  const w = Math.max(1, Math.min(SIDE_MOST, Math.round(box.width * k)));
  const h = Math.max(1, Math.min(SIDE_MOST, Math.round(box.height * k)));
  const drawing = bakeable(els, { id: frameId, box });
  return exportToCanvas({
    elements: [frame, ...drawing] as unknown as ExcalidrawElement[],
    appState: { exportBackground: false, exportWithDarkMode: false, viewBackgroundColor: "transparent" },
    files,
    exportingFrame: frame as never,
    getDimensions: () => ({ width: w, height: h, scale: w / Math.max(1, box.width) }),
  });
}
