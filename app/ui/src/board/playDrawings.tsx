// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The drawings and annotations inside the open scene, in Jogar (ADR 0121
// item 13, P1-3; Status 17, T10b and T10c: every viewer of the scene sees
// the players' annotations): the drawn strokes, shapes, lines, arrows and
// text that lie in the scene (`drawingsIn`, playCards.ts), drawn read-only
// as one picture — Excalidraw's own `exportToSvg`, the path `overlays.ts`
// draws a card's overlay by — between the grid and the fog, so a player's
// fog covers what lies under it as it covers the map. The picture is made
// again only when what it holds changes (an element's id or version, the
// theme, a hidden one's dimming), never for a pan or a zoom: it lies in a
// layer the camera's transform moves. Nothing in it takes the pointer (a
// press on a drawing pans), and nothing here writes: drawing in Jogar is a
// later step (P2). A hidden element is the game master's alone and drawn
// dimmed; a player's window draws only what it holds — what the server
// served her (an annotation wholly in what she is shown, item 10).

import { exportToSvg, getCommonBounds } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { type CSSProperties, type JSX, memo, useEffect, useMemo, useRef, useState } from "react";
import { isHidden } from "./hidden";
import { type El } from "./model";

/** How much of a hidden element the game master's Jogar draws. */
const HIDDEN_OPACITY = 0.35;

type Picture = { key: string; x: number; y: number; svg: string };

/** What the picture is made of: changes only when an element, the theme or
 *  a dimming does. */
const keyOf = (els: readonly El[], dark: boolean): string => `${dark ? "d" : "l"}|${els.map((e) => `${e.id}:${String(e["version"])}${isHidden(e) ? "h" : ""}`).join("|")}`;

function Drawings({ els, dark, world }: { els: readonly El[]; dark: boolean; world: CSSProperties }): JSX.Element | null {
  const key = useMemo(() => keyOf(els, dark), [els, dark]);
  const [pic, setPic] = useState<Picture | null>(null);
  const asked = useRef("");
  const elsRef = useRef(els);
  elsRef.current = els;
  useEffect(() => {
    asked.current = key;
    const now = elsRef.current;
    if (now.length === 0) {
      setPic(null);
      return;
    }
    // A hidden element dimmed (the game master's view only: a player's
    // board never holds one).
    const shown = now.map((e) => (isHidden(e) ? { ...e, opacity: Math.round((typeof e["opacity"] === "number" ? e["opacity"] : 100) * HIDDEN_OPACITY) } : e)) as unknown as ExcalidrawElement[];
    const [minX, minY] = getCommonBounds(shown);
    exportToSvg({
      elements: shown,
      appState: { exportBackground: false, exportWithDarkMode: dark, viewBackgroundColor: "transparent" },
      files: null,
      exportPadding: 0,
      skipInliningFonts: true,
    }).then(
      (svg: SVGSVGElement) => {
        // Only the latest: a slower picture of what was never wins.
        if (asked.current === key) setPic({ key, x: minX, y: minY, svg: svg.outerHTML });
      },
      () => undefined,
    );
  }, [key, dark]);
  if (!pic || els.length === 0) return null;
  return (
    <div className="board-play-world board-play-drawings" style={world} aria-hidden="true" data-testid="board-play-drawings" data-count={els.length}>
      <div className="board-play-drawing" style={{ left: pic.x, top: pic.y }} dangerouslySetInnerHTML={{ __html: pic.svg }} />
    </div>
  );
}

/** The scene's drawings as Jogar draws them (an empty list draws nothing):
 *  a pan or a zoom only moves the layer; a new list (the board changed) is
 *  read for its key, and the picture made again only when that differs. */
export const PlayDrawings = memo(Drawings, (a, b) => a.els === b.els && a.dark === b.dark && a.world.transform === b.world.transform && a.world.visibility === b.world.visibility);
