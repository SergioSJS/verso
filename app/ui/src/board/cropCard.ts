// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A picture card's crop (ADR 0057 point 10): the dialog over the board;
// applied, the card's node keeps the crop and the card takes its shape.
// Moved out of view.tsx to keep it under the size limit (Fable 2026-11-21
// board-ui M15).

import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject, useState } from "react";
import { isBarePicture } from "./cards";
import { type CanvasNode, type Crop, type El, cardCrop, nodeData, withCrop } from "./model";
import { type BoardHost } from "./types";

type Cropping = { id: string; file: string; crop: Crop | null };

export function useCropCard(d: { api: RefObject<ExcalidrawImperativeAPI | null>; host: BoardHost; readOnly: boolean; touched: RefObject<boolean>; selected: El | undefined; data: CanvasNode | null }): {
  cropping: Cropping | null;
  close: () => void;
  /** The card picked is a bare picture the board may crop: open the dialog. */
  cropPicture: (() => void) | null;
  apply: (crop: Crop | null, aspect: number) => void;
} {
  const [cropping, setCropping] = useState<Cropping | null>(null);
  const { selected, data } = d;
  const cropPicture = !d.readOnly && selected && data && isBarePicture(data, d.host) ? () => setCropping({ id: selected.id, file: String(data.file), crop: cardCrop(data) }) : null;
  const apply = (crop: Crop | null, aspect: number): void => {
    const a = d.api.current;
    const at = cropping;
    setCropping(null);
    if (!a || !at) return;
    d.touched.current = true;
    a.updateScene({
      elements: a.getSceneElements().map((x) => {
        if (x.id !== at.id) return x;
        const node = nodeData(x as unknown as El);
        if (!node) return x;
        const height = Math.max(20, Math.round(x.width / Math.max(0.05, aspect)));
        return newElementWith(x, { height, customData: { ...(x.customData ?? {}), canvas: withCrop(node, crop) } });
      }),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };
  return { cropping, close: () => setCropping(null), cropPicture, apply };
}
