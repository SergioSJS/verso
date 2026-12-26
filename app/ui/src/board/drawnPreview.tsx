// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The game master's token view of a drawn scene (ADR 0121 item 9, DECIDED
// 2026-11-21 by the maintainer: *ver como jogador* shows the drawn scene's
// drawing exactly as a player would see it). A player of a fogged drawn
// scene is served no stroke of it, only the tiles his window cut of the
// bake (`drawnRender.ts`, `drawnMap.ts bakeable`: never a hidden shape, a
// card, an area nor an annotation), masked by her squares. So the token
// view, in fog mode, lays that very bake over the scene — on the board's
// own ground, in the board's theme as her tiles are drawn — hiding his raw
// drawing beneath, and the token view's mask covers it as the server's
// mask covers her tiles. Made once per settled drawing (`useDrawnSigs`),
// never per frame.

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useEffect, useRef, useState } from "react";
import { drawDrawing } from "./drawnRender";
import { type El } from "./model";

type Props = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  /** The drawn scene (its frame's id). */
  scene: string;
  /** Its drawing's settled signature: the bake is made again when it changes. */
  sig: string;
  /** The board in its dark theme (Excalidraw's own filter over it). */
  dark: boolean;
};

export function DrawnPreview({ api, scene, sig, dark }: Props): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let gone = false;
    const els = (api.current?.getSceneElements() ?? []) as unknown as El[];
    void drawDrawing(els, scene, api.current?.getFiles() ?? null)
      .then((c) => {
        if (gone || !c || !box.current) return;
        c.style.width = "100%";
        c.style.height = "100%";
        c.style.display = "block";
        box.current.replaceChildren(c);
        setReady(true);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [api, scene, sig]);
  const ground = api.current?.getAppState().viewBackgroundColor ?? "#ffffff";
  return (
    <div
      ref={box}
      className={dark ? "board-fog-map is-drawn-dark" : "board-fog-map"}
      style={{ background: ground }}
      aria-hidden="true"
      data-testid="board-drawn-preview"
      data-scene={scene}
      data-ready={ready ? "1" : "0"}
    />
  );
}
