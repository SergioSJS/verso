// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Explorar, Jogar's solo view (ADR 0121 item 10, "solo and local play",
// decided 2026-11-18): in a folder of this computer with no table, a scene
// with vision shows what the party's tokens see — covered where they never
// looked, the explored squares dimmed and hatched, the rest clear — and
// only the tokens in sight; it reveals as they move. The host works it out
// and remembers it outside the folder (`board_solo_sight`, explore); the
// window asks again a moment after the scene's tokens or fog change. "Ver
// tudo" (the switch off) is the game master's view as before.

import { useEffect, useMemo, useRef, useState } from "react";
import { type FogDrawn } from "./fogDraw";
import { type El, nodeData } from "./model";
import { type PlayScene } from "./play";
import { sceneOf } from "./scene";
import { soloElements } from "./solo";
import { type BoardHost } from "./types";
import { type Ghost, viewGhosts, visionOf } from "./vision";
import { viewerImage } from "./visionDraw";

export type SoloExplore = { drawn: FogDrawn | null; ghosts: Ghost[]; seen: ReadonlySet<string> | null };

const NONE: SoloExplore = { drawn: null, ghosts: [], seen: null };

/** Whether Explorar applies to this scene: solo play and the scene has vision. */
export function soloScene(host: BoardHost, scene: PlayScene, elements: readonly El[], lang: string): boolean {
  if (host.solo?.there() !== true) return false;
  const frame = elements.find((e) => e.id === scene.id && !e.isDeleted);
  const rest = frame ? sceneOf(nodeData(frame), lang)?.rest : undefined;
  return rest !== undefined && visionOf(rest) !== null;
}

export function useSoloExplore(host: BoardHost, scene: PlayScene, elements: readonly El[], on: boolean): SoloExplore {
  const json = useMemo(() => (on ? soloElements(elements, scene.id, scene.box) : ""), [on, elements, scene.id, scene.box]);
  const [got, setGot] = useState<SoloExplore>(NONE);
  const asked = useRef("");
  useEffect(() => {
    if (!on || !host.solo) {
      asked.current = "";
      setGot(NONE);
      return;
    }
    if (json === asked.current) return;
    let gone = false;
    // A moment after the last change: a drag's frames are not each asked.
    const t = window.setTimeout(() => {
      asked.current = json;
      void (async () => {
        const r = await host.solo?.sight(scene.id, json, null, true);
        if (gone) return;
        if (!r) {
          setGot(NONE);
          return;
        }
        const pic = await viewerImage(r.cols, r.rows, r.covered, r.sight || null, true);
        if (gone) return;
        setGot({
          drawn: pic ? { box: scene.box, squares: { cols: r.cols, rows: r.rows, step: r.step ?? 8, image: pic.image }, own: [] } : null,
          ghosts: viewGhosts(r.ghosts),
          seen: new Set(r.seen),
        });
      })();
    }, 120);
    return () => {
      gone = true;
      window.clearTimeout(t);
    };
  }, [on, json, host, scene.id, scene.box]);
  return got;
}
