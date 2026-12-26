// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The lights on the board (ADR 0121 item 11, step T13): who has the editor
// (who runs the scene: the game master, a co-game-master, the folder's
// owner outside a table), the tool that opens it (the rail's Iluminação
// mode, ADR 0124; one tool at a time, sceneLayer.tsx's `extraTools`), what
// the board's canvas draws for him, and the writing of an edit — one step
// of the board's history. A window that does not run the scene draws
// nothing: a player is served no light (only what her token sees lit).

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { type BarTool } from "./barModel";
import { type BoardLight, type LightLevel, boardLights, clearOfTokens, levelOf, scaleOf, setLevel } from "./lights";
import { type LightLook, NO_LIGHT_LOOK, SUN, drawLights } from "./lightDraw";
import { LightLayer } from "./lightLayer";
import { type LightStrings, lightStrings } from "./lightStrings";
import { type Scene } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { type Changed, type TpSource } from "./teleportEdit";
import { type BoardHost } from "./types";

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  runs: boolean;
  scenes: readonly TpSource[];
  fresh: () => readonly TpSource[];
  writeMany: (changed: ReadonlyMap<string, Scene>) => void;
  paint: () => void;
  watch: (cb: (v: ViewNow) => void) => () => void;
};

export type Lights_ = {
  /** What the board's canvas draws (over the walls), for who runs it. */
  draw: (ctx: CanvasRenderingContext2D, v: ViewNow, dpr: number) => void;
  layer: JSX.Element | null;
  tool: BarTool | null;
  /** Dia ↔ Noite (E of 2026-11-20): the scene `id`'s level and its quick
   *  change, for the scene chip's menu; null where he does not run it. */
  daylight: (id: string) => { level: LightLevel; set: (to: LightLevel) => void; ls: LightStrings } | null;
};

export function useLights({ api, host, runs, scenes, fresh, writeMany, paint, watch }: Deps): Lights_ {
  const ls = useMemo(() => lightStrings(host.lang), [host.lang]);
  const [open, setOpen] = useState(false);
  const look = useRef<LightLook>(NO_LIGHT_LOOK);
  const dragged = useRef<{ id: string; x: number; y: number } | null>(null);
  const lights = useMemo(() => (runs ? boardLights(scenes) : []), [scenes, runs]);
  const lightsRef = useRef<readonly BoardLight[]>(lights);
  lightsRef.current = lights;
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const can = runs && scenes.length > 0;
  const on = open && can;
  useEffect(() => {
    if (open && !can) setOpen(false);
  }, [open, can]);
  useEffect(() => paint(), [lights, on, paint]);

  // The icons at rest: worked out again only when the board or a light changes.
  const rest = useRef<{ of: readonly BoardLight[]; els: unknown; list: readonly BoardLight[] } | null>(null);
  const atRest = (): readonly BoardLight[] => {
    const of = lightsRef.current;
    const els = api.current?.getSceneElements() ?? [];
    if (rest.current?.of !== of || rest.current.els !== els) rest.current = { of, els, list: clearOfTokens(of, els as never) };
    return rest.current.list;
  };
  const draw: Lights_["draw"] = (ctx, v, dpr) => {
    if (!runs) return;
    const d = dragged.current;
    const list = d ? lightsRef.current.map((l) => (l.id === d.id ? { ...l, x: d.x, y: d.y } : l)) : on ? lightsRef.current : atRest();
    const scale = (id: string): number => scaleOf(scenesRef.current.find((s) => s.id === id)?.scene.grid ?? null);
    const n = drawLights(ctx, list, v, dpr, { full: on, scale, look: on ? look.current : undefined });
    ctx.canvas.dataset["lights"] = String(n);
  };
  const edit = (f: (scenes: readonly TpSource[]) => Changed): void => {
    const changed = f(fresh());
    if (changed.size > 0) writeMany(changed);
  };
  const close = (): void => {
    look.current = NO_LIGHT_LOOK;
    dragged.current = null;
    setOpen(false);
    paint();
  };
  const layer = on ? <LightLayer ls={ls} lang={host.lang} api={api} scenes={scenes} lights={lights} look={look} dragged={dragged} paint={paint} edit={edit} onDone={close} status={host.status} watch={watch} /> : null;
  const tool: BarTool | null = can ? { id: "lights", label: ls.tool, desc: ls.toolDesc, d: SUN, on, toggle: () => (on ? close() : setOpen(true)), testId: "board-scene-bar-lights" } : null;
  const daylight: Lights_["daylight"] = (id) => {
    const s = runs ? scenes.find((x) => x.id === id) : undefined;
    if (!s) return null;
    return {
      level: levelOf(s.scene),
      ls,
      set: (to) => {
        edit((now) => setLevel(now, id, to));
        host.status(ls.levelSaid(s.name, to));
      },
    };
  };
  return { draw, layer, tool, daylight };
}
