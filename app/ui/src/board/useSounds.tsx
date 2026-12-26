// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Sound per scene on the board (ADR 0124 item 11): who has the Som editor
// (who runs the scene: the game master, a co-game-master, the folder's
// owner outside a table), the tool that opens it (the rail's Som mode, one
// tool at a time, sceneLayer.tsx's `extraTools`), the sources drawn for him
// while it is open, and what this window hears of them when it runs the
// scene — worked out here from the scene's record, from the middle of the
// view (`[PROPOSED]`: the game master and solo play hear from where they
// look); a player's window asks the server instead (`table/sound/ambience.ts`).

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { type BarTool } from "./barModel";
import { scaleOf } from "./lights";
import { type BoardSound, boardSounds, doorsOf, heardIn } from "./sounds";
import { NO_SOUND_LOOK, SPEAKER, type SoundLook, drawSounds } from "./soundDraw";
import { SoundLayer } from "./soundLayer";
import { soundStrings } from "./soundStrings";
import { type Scene, sceneData } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { type Changed, type TpSource, sceneAtPoint } from "./teleportEdit";
import { type BoardHost } from "./types";
import { setHeardHere } from "../table/sound/ambience";
import type { DoorPlay } from "../bindings";

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  runs: boolean;
  scenes: readonly TpSource[];
  /** The doors as the table plays them (`useWalls`' `played`): a door opened at the table lets the sound through. */
  doors: ReadonlyMap<string, DoorPlay>;
  fresh: () => readonly TpSource[];
  writeMany: (changed: ReadonlyMap<string, Scene>) => void;
  paint: () => void;
  watch: (cb: (v: ViewNow) => void) => () => void;
};

export type Sounds_ = {
  draw: (ctx: CanvasRenderingContext2D, v: ViewNow, dpr: number) => void;
  layer: JSX.Element | null;
  tool: BarTool | null;
};

/** How often the hearing of the view's middle is worked out again, at most. */
const HEAR_MS = 250;

export function useSounds({ api, host, runs, scenes, doors, fresh, writeMany, paint, watch }: Deps): Sounds_ {
  const ss = useMemo(() => soundStrings(host.lang), [host.lang]);
  const [open, setOpen] = useState(false);
  const look = useRef<SoundLook>(NO_SOUND_LOOK);
  const dragged = useRef<{ id: string; x: number; y: number } | null>(null);
  const sounds = useMemo(() => (runs ? boardSounds(scenes) : []), [scenes, runs]);
  const soundsRef = useRef<readonly BoardSound[]>(sounds);
  soundsRef.current = sounds;
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  // This board, to the window's hearing: another board open beside it keeps its own (split view).
  const me = useRef({}).current;
  const doorsRef = useRef(doors);
  doorsRef.current = doors;
  const can = runs && scenes.length > 0;
  const on = open && can;
  useEffect(() => {
    if (open && !can) setOpen(false);
  }, [open, can]);
  useEffect(() => paint(), [sounds, on, paint]);

  // What this window hears, when it runs the scene: from the view's middle.
  useEffect(() => {
    if (!runs) return;
    let last = 0;
    let timer: number | null = null;
    const work = (): void => {
      timer = null;
      last = Date.now();
      const st = api.current?.getAppState();
      if (!st) return;
      const mid: [number, number] = [-st.scrollX + st.width / (2 * st.zoom.value), -st.scrollY + st.height / (2 * st.zoom.value)];
      const s = sceneAtPoint(scenesRef.current, mid);
      setHeardHere(me, s ? heardIn(s.box, sceneData(s.scene), [mid], doorsOf(doorsRef.current, s.id)) : []);
    };
    const soon = (): void => {
      if (timer !== null) return;
      timer = window.setTimeout(work, Math.max(0, HEAR_MS - (Date.now() - last)));
    };
    soon();
    const off = watch(soon);
    return () => {
      off();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [runs, watch, scenes, doors]);
  useEffect(() => (runs ? () => setHeardHere(me, null) : undefined), [runs, me]);

  const draw: Sounds_["draw"] = (ctx, v, dpr) => {
    if (!on) return;
    const d = dragged.current;
    const list = d ? soundsRef.current.map((l) => (l.id === d.id ? { ...l, x: d.x, y: d.y } : l)) : soundsRef.current;
    const scale = (id: string): number => scaleOf(scenesRef.current.find((s) => s.id === id)?.scene.grid ?? null);
    ctx.canvas.dataset["sounds"] = String(drawSounds(ctx, list, v, dpr, { scale, look: look.current }));
  };
  const edit = (f: (scenes: readonly TpSource[]) => Changed): void => {
    const changed = f(fresh());
    if (changed.size > 0) writeMany(changed);
  };
  const close = (): void => {
    look.current = NO_SOUND_LOOK;
    dragged.current = null;
    setOpen(false);
    paint();
  };
  const board = (): string | null => host.where?.board() ?? null;
  const layer = on ? <SoundLayer ss={ss} lang={host.lang} api={api} board={board} scenes={scenes} sounds={sounds} look={look} dragged={dragged} paint={paint} edit={edit} onDone={close} status={host.status} watch={watch} /> : null;
  const tool: BarTool | null = can ? { id: "sounds", label: ss.tool, desc: ss.toolDesc, d: SPEAKER, on, toggle: () => (on ? close() : setOpen(true)), testId: "board-scene-bar-sounds" } : null;
  return { draw, layer, tool };
}
