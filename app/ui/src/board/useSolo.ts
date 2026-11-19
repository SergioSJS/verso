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
import { type ExploreSquares, partyOf, sceneTokens, soloElements } from "./solo";
import { bitsOf } from "./fog";
import { edgeShapesOf } from "./sightShape";
import { type EdgeShape } from "./sightEdge";
import { type BoardHost } from "./types";
import { type Ghost, viewGhosts, visionOf } from "./vision";
import { viewerImage } from "./visionDraw";

/** `scene`: the scene the answer is of (Play shows a scene it arrived at
 *  only once its view is here, I5); null for none yet. */
export type SoloExplore = { drawn: FogDrawn | null; ghosts: Ghost[]; seen: ReadonlySet<string> | null; squares: ExploreSquares | null; scene: string | null };

const NONE: SoloExplore = { drawn: null, ghosts: [], seen: null, squares: null, scene: null };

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
  // Asked at once, one at a time (2026-11-18: a wait of 120 ms before
  // asking left the sight a glide behind the token): a change while one is
  // asked is asked for next, the last one only.
  const want = useRef({ json: "", elements, scene, gen: 0 });
  want.current = { json, elements, scene, gen: want.current.gen };
  const busy = useRef(false);
  const asked = useRef("");
  useEffect(() => {
    if (!on || !host.solo) {
      asked.current = "";
      want.current.gen++;
      setGot(NONE);
      return;
    }
    const gen = want.current.gen;
    const pump = async (): Promise<void> => {
      if (busy.current) return;
      busy.current = true;
      try {
        while (want.current.gen === gen && want.current.json !== asked.current) {
          const { json: j, elements: els, scene: sc } = want.current;
          asked.current = j;
          const r = await host.solo?.sight(sc.id, j, null, true);
          if (want.current.gen !== gen) return;
          if (!r) {
            setGot(NONE);
            continue;
          }
          // The edge along the party's true sight, swept here from the
          // walls this window holds (sightEdge.ts).
          const bits = r.sight ? await bitsOf(r.sight, r.cols * r.rows) : null;
          const pic = await viewerImage(r.cols, r.rows, r.covered, r.sight || null, true, bits ? partyShapes(els, sc, r, bits) : null);
          if (want.current.gen !== gen) return;
          setGot({
            drawn: pic ? { box: sc.box, squares: { cols: r.cols, rows: r.rows, step: r.step ?? 8, image: pic.image }, own: [] } : null,
            ghosts: viewGhosts(r.ghosts),
            seen: new Set(r.seen),
            squares: pic ? { x: sc.box.x, y: sc.box.y, step: r.step ?? 8, cols: r.cols, rows: r.rows, covered: pic.covered } : null,
            scene: sc.id,
          });
        }
      } finally {
        busy.current = false;
      }
    };
    void pump();
  }, [on, json, host, scene.id, scene.box]);
  useEffect(
    () => () => {
      want.current.gen++;
    },
    [],
  );
  return got;
}

/** The party's sight in a scene, swept from its walls (the doors as its
 *  file starts them, a local folder's), in the answer's squares. */
function partyShapes(els: readonly El[], scene: PlayScene, r: { cols: number; rows: number; step?: number | null }, bits: Uint8Array): EdgeShape[] | null {
  const el = els.find((e) => e.id === scene.id && !e.isDeleted);
  if (!el) return null;
  const rect: [number, number, number, number] = [Math.min(el.x, el.x + el.width), Math.min(el.y, el.y + el.height), Math.max(el.x, el.x + el.width), Math.max(el.y, el.y + el.height)];
  const list = sceneTokens(els, scene.box);
  const party = new Set(partyOf(list));
  const tokens = list
    .filter((t) => party.has(t.el.id))
    .map((t) => ({ id: t.el.id, rect: [t.el.x, t.el.y, t.el.x + t.el.width, t.el.y + t.el.height] as [number, number, number, number], has: "vision" in t.token.rest, vision: t.token.rest["vision"] }));
  return edgeShapesOf({ rect, origin: [el.x, el.y], scene: (nodeData(el)?.["verso"] as Record<string, unknown> | undefined)?.["scene"], open: new Map(), tokens, sight: bits, raster: { x: rect[0], y: rect[1], step: r.step ?? 8, cols: r.cols, rows: r.rows } });
}
