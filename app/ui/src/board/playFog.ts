// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The fog in the play view (ADR 0121 items 8 and 9, T11a and T11b): the
// view drew only the map, the grid and the tokens, and a player saw no fog
// there (found by the screenshots of 2026-11-17). Now it draws what the
// board draws: to a player the squares she is served, solid, over her map's
// tiles; to the game master his strokes half transparent over his picture.
// Read from the elements the board's window already holds, nothing more.

import { useEffect, useMemo, useState } from "react";
import { type FogItem, fogOf, itemOf, orphaned, paintedOf, sceneItems, unreadOf, isFogItem } from "./fog";
import { type FogDrawn } from "./fogDraw";
import { type Ghost, ghostsOf, servedKey, sightBitsOf, visionOf } from "./vision";
import { viewerImage } from "./visionDraw";
import { type Squares } from "./fogTiles";
import { type El, nodeData } from "./model";
import { type PlayScene } from "./play";
import { sceneOf } from "./scene";

type Decoded = { bits: string; image: CanvasImageSource; covered: Uint8Array } | null;

/** The scene's fog as the play view draws it, and a player's squares (for
 *  her map's tiles). */
export function usePlayFog(scene: PlayScene, elements: readonly El[], lang: string): { drawn: FogDrawn | null; squares: Squares | null; ghosts: Ghost[]; live: boolean; ready: boolean } {
  const frame = elements.find((e) => e.id === scene.id);
  const sceneRest = frame ? sceneOf(nodeData(frame), lang)?.rest : undefined;
  const rest = sceneRest?.["fog"];
  const served = fogOf(rest);
  // The squares in sight and the ghosts of a scene with vision (T12).
  const key = served && sceneRest ? servedKey(served, sceneRest) : "";
  const [decoded, setDecoded] = useState<Decoded>(null);
  useEffect(() => {
    if (!served || !sceneRest || decoded?.bits === key) return;
    let gone = false;
    void viewerImage(served.cols, served.rows, served.bits, sightBitsOf(rest), visionOf(sceneRest) !== null).then((got) => {
      if (!gone) setDecoded(got ? { bits: key, image: got.image, covered: got.covered } : null);
    });
    return () => {
      gone = true;
    };
  }, [key]);
  const ghosts = useMemo(() => (sceneRest && visionOf(sceneRest)?.ghosts !== false ? ghostsOf(rest) : []), [rest, sceneRest]);
  const live = sceneRest ? visionOf(sceneRest)?.live === true : false;
  return useMemo(() => {
    if (served) {
      const d = decoded?.bits === key ? decoded : null;
      return {
        drawn: d ? { box: scene.box, squares: { cols: served.cols, rows: served.rows, step: served.step, image: d.image }, own: [] } : null,
        squares: { x: scene.box.x, y: scene.box.y, step: served.step, cols: served.cols, rows: served.rows, covered: d ? d.covered : null },
        ghosts,
        live,
        // Her squares decoded for this scene: Play shows it only then (I5).
        ready: d !== null,
      };
    }
    // The game master's: his strokes, as the board draws them to him.
    const items: FogItem[] = [];
    let bad = false;
    for (const e of elements) {
      if (!isFogItem(e)) continue;
      const i = itemOf(e);
      if (i) items.push(i);
      const u = unreadOf(e);
      if (u === scene.id || u === "*") bad = true;
    }
    const mine = sceneItems(items, scene.id);
    const painted = paintedOf(mine, rest !== undefined, bad || orphaned(sceneRest, mine));
    return { drawn: painted ? { box: scene.box, painted, preview: null } : null, squares: null, ghosts: [], live, ready: true };
  }, [served, decoded, elements, scene, rest, key, ghosts, live]);
}
