// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The teleport points on the board (ADR 0121 item 21, step T14): who has
// the editor (who runs the scene: the game master, a co-game-master, the
// folder's owner outside a table), the table bar's tool that opens it (one
// tool at a time, sceneLayer.tsx's `extraTools`), what the board's canvas
// draws, and the writing of an edit — every scene it changed at once, one
// step of the board's history. The layer (`teleportLayer.tsx`) is the
// editor itself. A window that does not run the scene draws only the points
// it was served (the server serves a player the shown ones, cut to `id`,
// `at` and `shown`), and draws them as discs, never where they lead.

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { type BarTool } from "./barModel";
import { isHidden } from "./hidden";
import { type El, nodeData } from "./model";
import { isToken } from "./token";
import { type PlayScene } from "./play";
import { type Scene, sceneOf } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { type BoardPoint, type Changed, type TpSource, boardPoints } from "./teleportEdit";
import { NO_TP_LOOK, type TpLook, drawTeleports } from "./teleportDraw";
import { TeleportLayer } from "./teleportLayer";
import { teleportStrings } from "./teleportStrings";
import { useFarOrphans } from "./teleportFarOrphans";
import { ICO } from "./tools";
import { type BoardHost } from "./types";

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  /** This window runs the scenes (the editor and every point drawn). */
  runs: boolean;
  scenes: readonly TpSource[];
  /** The board's scenes as they are now (an edit builds on them, not on a render's copy). */
  fresh: () => readonly TpSource[];
  /** Scenes written back together: one step of the board's history. */
  writeMany: (changed: ReadonlyMap<string, Scene>) => void;
  paint: () => void;
  watch: (cb: (v: ViewNow) => void) => () => void;
};

export type Teleports_ = {
  /** What the board's canvas draws: called before the fog for a viewer
   *  who does not run the scene (her fog covers them), after the walls for
   *  one who does. */
  draw: (ctx: CanvasRenderingContext2D, v: ViewNow, dpr: number) => void;
  /** Whether `draw` goes over the fog and walls. */
  over: boolean;
  layer: JSX.Element | null;
  /** The table bar's tool (null where the editor is not offered). */
  tool: BarTool | null;
};

export function useTeleports({ api, host, runs, scenes, fresh, writeMany, paint, watch }: Deps): Teleports_ {
  const ts = useMemo(() => teleportStrings(host.lang), [host.lang]);
  const [open, setOpen] = useState(false);
  // The bar's two switches, kept while the window lives.
  const [oneWay, setOneWay] = useState(false);
  const [shown, setShown] = useState(false);
  const look = useRef<TpLook>(NO_TP_LOOK);
  const points = useMemo(() => boardPoints(scenes), [scenes]);
  const pointsRef = useRef(points);
  pointsRef.current = points;
  const can = runs && scenes.length > 0;
  const on = open && can;
  useEffect(() => {
    if (open && !can) setOpen(false);
  }, [open, can]);
  // The points to another board no longer there (read once the editor opens).
  const orphans = useFarOrphans(points, on);
  useEffect(() => paint(), [points, on, paint, orphans]);

  const draw: Teleports_["draw"] = (ctx, v, dpr) => {
    // The tokens this window draws (a window that does not run the table
    // draws no hidden one, cards.tsx): the points lie under them.
    const master = host.tokens?.master() ?? false;
    const under = ((api.current?.getSceneElements() ?? []) as unknown as El[]).filter((e) => !e.isDeleted && isToken(nodeData(e)) && (!host.tokens || master || !isHidden(e)));
    const n = drawTeleports(ctx, pointsRef.current, v, dpr, { master: runs, look: on ? look.current : undefined, cell: (id) => scenes.find((s) => s.id === id)?.scene.grid?.size, orphan: (id) => orphans.has(id), under });
    ctx.canvas.dataset["teleports"] = String(n);
  };
  const edit = (f: (scenes: readonly TpSource[]) => Changed): void => {
    const changed = f(fresh());
    if (changed.size > 0) writeMany(changed);
  };
  const close = (): void => {
    look.current = NO_TP_LOOK;
    setOpen(false);
    paint();
  };
  const layer = on ? (
    <TeleportLayer
      ts={ts}
      api={api}
      scenes={scenes}
      points={points}
      look={look}
      paint={paint}
      edit={edit}
      oneWay={{ on: oneWay, toggle: () => setOneWay((v) => !v) }}
      shown={{ on: shown, toggle: () => setShown((v) => !v) }}
      onDone={close}
      status={host.status}
      watch={watch}
      here={host.where?.board() ?? null}
      orphans={orphans}
    />
  ) : null;
  const tool: BarTool | null = can ? { id: "teleports", label: ts.tool, desc: ts.toolDesc, d: ICO.teleport, on, toggle: () => (on ? close() : setOpen(true)), testId: "board-scene-bar-teleports" } : null;
  return { draw, over: runs, layer, tool };
}

/** The points of the board's scenes as Play has them (each scene's name as
 *  the viewer is served it). */
export function pointsOnBoard(elements: readonly El[], scenes: readonly PlayScene[], lang: string): BoardPoint[] {
  const byId = new Map(scenes.map((s) => [s.id, s]));
  const src: TpSource[] = [];
  for (const e of elements) {
    const s = byId.get(e.id);
    if (!s || e.isDeleted) continue;
    const scene = sceneOf(nodeData(e), lang);
    if (scene && Array.isArray(scene.rest["teleports"])) src.push({ id: s.id, name: s.name, box: s.box, scene });
  }
  return boardPoints(src);
}
