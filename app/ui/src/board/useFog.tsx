// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Manual fog on the board (ADR 0121 item 8, steps T11a and T11a′): the game
// master's tools — cover or reveal, by rectangle, polygon, brush, and a
// grid's cells (by pointer or by keys: arrows move the cell, Enter paints
// it), "cover all", "reveal all" — and the fog drawn for everyone
// (`fogDraw.ts`): his strokes half transparent to him, the squares a player
// is served solid to her. Each stroke is written once, when it ends (one
// undo step), as an item of its own (`fog.ts`): one small element, never
// the scene's node with its walls; a rectangle drops the items it wholly
// covers, "cover all" and "reveal all" every one before them. The server
// serves a player only squares, never an item, and nothing that touches
// the squares.
//
// Fog is offered only on a scene whose map is a picture (ADR 0121 Status 5,
// decided 2026-11-17: a drawn dungeon has no fog yet; import it as a
// picture). The first stroke on a scene asks the game master to set the
// map's picture to "Does not see" (Q6b): while the scene has fog its
// picture is served to the players only as tiles (T11b): his device cuts
// them when the server has none (`fogMapView.tsx`); a scene's "players'
// picture" (Watabou's, without the secret rooms) is served in place of his.
// The file itself is the access model's.

import { CaptureUpdateAction, newElementWith, restoreElements, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type KeyboardEvent as ReactKey, type PointerEvent as ReactPointer, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { type Fog, type FogItem, type FogOp, type ItemOp, type Painted, type Sense, PLAYERS, boundsOf, counts, fogOf, isFogItem, itemData, itemOf, paintedOf, sceneItems, squaresOf, stroke, thin, unreadOf } from "./fog";
import { type FogDrawn, drawFogs, squaresImage } from "./fogDraw";
import { useFogUpload } from "./fogMapView";
import { type Squares } from "./fogTiles";
import { type FogStrings, fogStrings } from "./fogStrings";
import { type El, nodeData } from "./model";
import { type Box, type Grid, type Pt, type Scene, cellAt, cellLabel, cornersOf, sceneOf } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { ICO, ToolButton } from "./tools";
import { isToken } from "./token";
import { type BoardHost } from "./types";

/** A scene as the board holds it, as far as the fog needs. */
export type FogSource = { id: string; name: string; box: Box; scene: Scene; map: { id: string; file: string } | null };

type Shape = "rect" | "poly" | "brush" | "cells";
const SHAPES: readonly Shape[] = ["rect", "poly", "brush", "cells"];

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  writable: boolean;
  scenes: readonly FogSource[];
  paint: () => void;
  /** A scene's node written back (its players' picture, Watabou's two
   *  pictures, T11b). */
  write: (id: string, scene: Scene) => void;
};

/** What one stroke written said: refused past the bound, the scene's first
 *  fog, or one more. */
type Put = "full" | "first" | "more";

export type Fog_ = {
  draw: (ctx: CanvasRenderingContext2D, v: ViewNow, dpr: number) => void;
  layer: JSX.Element | null;
  tool: JSX.Element | null;
  verb: { label: string; on: boolean; toggle: () => void } | null;
  /** What a screen reader is told of the fog in view. */
  said: string;
  /** A player's squares of each fogged scene, as the tiles need them. */
  squares: ReadonlyMap<string, Squares>;
};

type Decoded = { cols: number; rows: number; step: number; image: CanvasImageSource; covered: Uint8Array } | null;

const boxOf = (e: { x: number; y: number; width: number; height: number }): Box => ({ x: e.x, y: e.y, width: e.width, height: e.height });

/** The board's fog items, read; and the scenes an item this window cannot
 *  read belongs to ("*": every scene). */
function itemsOf(els: readonly El[]): { items: FogItem[]; bad: Set<string> } {
  const items: FogItem[] = [];
  const bad = new Set<string>();
  for (const e of els) {
    if (!isFogItem(e)) continue;
    const i = itemOf(e);
    if (i) items.push(i);
    const u = unreadOf(e);
    if (u) bad.add(u);
  }
  return { items, bad };
}

const tenth = (n: number): number => Math.round(n * 10) / 10;

export function useFog({ api, host, writable, scenes, paint, write }: Deps): Fog_ {
  const fs = useMemo(() => fogStrings(host.lang), [host.lang]);
  const [open, setOpen] = useState(false);
  const [decoded, setDecoded] = useState<ReadonlyMap<string, Decoded>>(new Map());
  const preview = useRef<{ scene: string; op: FogOp } | null>(null);
  const drawn = useRef<readonly FogDrawn[]>([]);

  const gm = writable && host.tokens?.master() === true;
  // The scenes follow every change of the board's elements (`sceneLayer`),
  // so the items are read again with them.
  const fogs = useMemo(() => {
    const { items, bad } = itemsOf((api.current?.getSceneElementsIncludingDeleted() ?? []) as unknown as El[]);
    return scenes.map((s): { s: FogSource; fog: Fog | null } => {
      const rest = s.scene.rest["fog"];
      const served = fogOf(rest);
      if (served) return { s, fog: served };
      return { s, fog: paintedOf(sceneItems(items, s.id), rest !== undefined, bad.has(s.id) || bad.has("*")) };
    });
  }, [scenes, api]);
  const paintable = useMemo(() => scenes.filter((s) => s.map), [scenes]);
  const can = gm && paintable.length > 0;
  const on = open && can;

  // A player's squares, decoded once per fog served.
  useEffect(() => {
    for (const { fog } of fogs) {
      if (fog?.kind !== "served" || decoded.has(fog.bits)) continue;
      const bits = fog.bits;
      void squaresOf(fog).then((sq) => {
        const image = sq ? squaresImage(fog.cols, fog.rows, sq) : null;
        setDecoded((m) => new Map(m).set(bits, image && sq ? { cols: fog.cols, rows: fog.rows, step: fog.step, image, covered: sq } : null));
      });
    }
  }, [fogs, decoded]);

  const own = (box: Box): Box[] => {
    const movable = host.tokens?.movable;
    if (!movable) return [];
    const out: Box[] = [];
    for (const e of (api.current?.getSceneElements() ?? []) as unknown as El[]) {
      const n = nodeData(e);
      if (!n || !isToken(n) || typeof n.file !== "string" || !movable(n.file)) continue;
      const b = boxOf(e);
      if (b.x < box.x + box.width && b.x + b.width > box.x && b.y < box.y + box.height && b.y + b.height > box.y) out.push(b);
    }
    return out;
  };

  drawn.current = fogs.flatMap(({ s, fog }): FogDrawn[] => {
    if (!fog) return [];
    if (fog.kind === "painted") return [{ box: s.box, painted: fog, preview: preview.current?.scene === s.id ? preview.current.op : null }];
    const d = decoded.get(fog.bits);
    return d === undefined ? [] : [{ box: s.box, squares: d, own: own(s.box) }];
  });
  useEffect(() => paint(), [fogs, decoded, on, paint]);

  // A player's squares, for the map's tiles (T11b): which to ask again.
  const squares = useMemo(() => {
    const out = new Map<string, Squares>();
    for (const { s, fog } of fogs) {
      if (fog?.kind !== "served") continue;
      const d = decoded.get(fog.bits);
      out.set(s.id, { x: s.box.x, y: s.box.y, step: fog.step, cols: fog.cols, rows: fog.rows, covered: d ? d.covered : null });
    }
    return out;
  }, [fogs, decoded]);
  // The game master's device makes the tiles his players need (T11b).
  const uploads = useMemo(
    () =>
      paintable.map((s) => {
        const fog = fogs.find((f) => f.s.id === s.id)?.fog;
        const players = typeof s.scene.rest[PLAYERS] === "string" ? (s.scene.rest[PLAYERS] as string) : null;
        return { id: s.id, name: s.name, picture: players ?? s.map?.file ?? null, fogged: Boolean(fog) || players !== null };
      }),
    [paintable, fogs],
  );
  const preparing = useFogUpload(host, uploads, gm, fs);

  const draw: Fog_["draw"] = (ctx, v, dpr) => {
    const ms = drawFogs(ctx, drawn.current, v, dpr);
    ctx.canvas.dataset["fogMs"] = ms.toFixed(2);
  };

  /** The scene as the board holds it now. */
  const fresh = (id: string): Scene | null => {
    const el = api.current?.getSceneElements().find((e) => e.id === id);
    return el ? sceneOf(nodeData(el as unknown as El), host.lang) : null;
  };

  /** One stroke written as an item of its own, and the items it drops
   *  deleted, in one update (one undo step). */
  const put = (s: FogSource, op: FogOp | ["all", Sense]): Put => {
    const a = api.current;
    const now = fresh(s.id);
    if (!a || !now) return "more";
    const all = a.getSceneElementsIncludingDeleted();
    const { items } = itemsOf(all as unknown as El[]);
    const first = sceneItems(items, s.id).length === 0 && now.rest["fog"] === undefined;
    const next = stroke(items, s.id, op);
    if (next === "full") return "full";
    const b = boundsOf(next.op as ItemOp) ?? [0, 0, s.box.width, s.box.height];
    const [el] = restoreElements(
      [
        {
          type: "rectangle",
          x: tenth(s.box.x + b[0]),
          y: tenth(s.box.y + b[1]),
          width: Math.max(1, tenth(b[2] - b[0])),
          height: Math.max(1, tenth(b[3] - b[1])),
          strokeColor: "transparent",
          backgroundColor: "transparent",
          roughness: 0,
          opacity: 0,
          locked: true,
          customData: itemData(s.id, next.n, next.op),
        },
      ] as never,
      null,
      { refreshDimensions: false },
    );
    if (!el) return "more";
    const gone = new Set(next.drop);
    a.updateScene({
      elements: [...all.map((e) => (gone.has(e.id) ? newElementWith(e, { isDeleted: true }) : e)), el],
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    return first ? "first" : "more";
  };

  const setPlayers = (s: FogSource, path: string | null): void => {
    const now = fresh(s.id);
    if (!now) return;
    const rest = { ...now.rest };
    if (path) rest[PLAYERS] = path;
    else delete rest[PLAYERS];
    write(s.id, { ...now, rest });
    const words = path ? fs.playersSet(path) : fs.playersCleared;
    host.status(words);
  };

  const said = [preparing, ...fogs
    .filter(({ fog }) => fog)
    .map(({ s, fog }) => {
      if ((fog as Fog).kind === "served") return fs.playersSee(s.name);
      const c = counts(fog as Painted);
      return fs.summary(s.name, c.covered, c.covers, c.reveals);
    })]
    .filter((x) => x !== "")
    .join(" ");

  const toggle = (): void => setOpen((o) => !o);
  const layer = on ? <FogLayer fs={fs} api={api} host={host} scenes={paintable} put={put} preview={preview} paint={paint} said={said} setPlayers={setPlayers} onDone={() => setOpen(false)} /> : null;
  const tool = can ? <ToolButton label={fs.fog} title={fs.fogTitle} onClick={toggle} icon={ICO.fog} pressed={on} testId="board-tool-fog" /> : null;
  return { draw, layer, tool, verb: can ? { label: fs.fog, on, toggle } : null, said, squares };
}

type LayerProps = {
  fs: FogStrings;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  scenes: readonly FogSource[];
  put: (s: FogSource, op: FogOp | ["all", Sense]) => Put;
  preview: RefObject<{ scene: string; op: FogOp } | null>;
  paint: () => void;
  said: string;
  setPlayers: (s: FogSource, path: string | null) => void;
  onDone: () => void;
};

function FogLayer({ fs, api, host, scenes, put, preview, paint, said, setPlayers, onDone }: LayerProps): JSX.Element {
  const [sense, setSense] = useState<Sense>("reveal");
  const [shape, setShape] = useState<Shape>("rect");
  const [size, setSize] = useState(40);
  const [target, setTarget] = useState(scenes[0]?.id ?? "");
  const [poly, setPoly] = useState<Pt[]>([]);
  const [cell, setCell] = useState<Pt>([0, 0]);
  const [ask, setAsk] = useState<FogSource | null>(null);
  const [told, setTold] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ start: Pt; points: Pt[] } | null>(null);
  useEffect(() => root.current?.focus({ preventScroll: true }), []);

  const scene = scenes.find((s) => s.id === target) ?? scenes[0];
  const grid = (scene?.scene.grid ?? null) as Grid | null;
  const at = (e: { clientX: number; clientY: number }): Pt | null => {
    const a = api.current;
    if (!a) return null;
    const p = viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, a.getAppState());
    return [p.x, p.y];
  };
  const sceneAt = (p: Pt): FogSource | undefined => scenes.find((s) => p[0] >= s.box.x && p[0] <= s.box.x + s.box.width && p[1] >= s.box.y && p[1] <= s.box.y + s.box.height);
  const rel = (s: FogSource, p: Pt): Pt => [p[0] - s.box.x, p[1] - s.box.y];

  /** One stroke written to its scene's fog, as an item of its own. */
  const commit = (s: FogSource, op: FogOp | "covered" | "clear"): void => {
    const done = put(s, op === "covered" ? ["all", "cover"] : op === "clear" ? ["all", "reveal"] : op);
    if (done === "full") {
      setTold(fs.full);
      return;
    }
    const words = op === "covered" ? fs.allCovered(s.name) : op === "clear" ? fs.allRevealed(s.name) : op[1] === "cover" ? fs.covered : fs.revealed;
    setTold(words);
    host.status(words);
    if (done === "first" && s.map && host.fogPicture) setAsk(s);
  };

  const setPreview = (s: FogSource | undefined, op: FogOp | null): void => {
    preview.current = s && op ? { scene: s.id, op } : null;
    paint();
  };

  const cellOp = (s: FogSource, g: Grid, c: Pt): FogOp => ["poly", sense, cornersOf(g, c).flat()];

  const onDown = (e: ReactPointer): void => {
    const p = at(e);
    const s = p && sceneAt(p);
    if (!p || !s) {
      setTold(fs.outside);
      return;
    }
    setTarget(s.id);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (shape === "poly") {
      setPoly((pts) => [...pts, rel(s, p)]);
      return;
    }
    if (shape === "cells") {
      const g = s.scene.grid as Grid | null;
      if (g) commit(s, cellOp(s, g, cellAt(g, rel(s, p))));
      return;
    }
    drag.current = { start: rel(s, p), points: [rel(s, p)] };
  };
  const strokeOf = (s: FogSource, d: { start: Pt; points: Pt[] }, end: Pt): FogOp =>
    shape === "brush" ? ["brush", sense, size, thin(d.points, size)] : ["rect", sense, Math.min(d.start[0], end[0]), Math.min(d.start[1], end[1]), Math.abs(end[0] - d.start[0]), Math.abs(end[1] - d.start[1])];
  const onMove = (e: ReactPointer): void => {
    const d = drag.current;
    const p = at(e);
    if (!d || !p || !scene) return;
    const r = rel(scene, p);
    d.points.push(r);
    setPreview(scene, strokeOf(scene, d, r));
  };
  const onUp = (e: ReactPointer): void => {
    const d = drag.current;
    drag.current = null;
    const p = at(e);
    setPreview(undefined, null);
    if (!d || !p || !scene) return;
    const r = rel(scene, p);
    const op = strokeOf(scene, d, r);
    if (op[0] === "rect" && (op[4] < 1 || op[5] < 1)) return;
    commit(scene, op);
  };
  const finish = (): void => {
    if (scene && poly.length >= 3) commit(scene, ["poly", sense, poly.flat()]);
    setPoly([]);
  };
  const onKey = (e: ReactKey): void => {
    if (e.key === "Escape") {
      e.preventDefault();
      if (poly.length) setPoly([]);
      else onDone();
      return;
    }
    if (shape === "poly" && e.key === "Enter") {
      e.preventDefault();
      finish();
      return;
    }
    if (shape !== "cells" || !grid || !scene) return;
    const moves: Record<string, Pt> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      setCell(([q, r]) => [q + m[0], r + m[1]]);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      commit(scene, cellOp(scene, grid, cell));
    }
  };
  useEffect(() => {
    if (shape === "cells" && grid && scene) setPreview(scene, cellOp(scene, grid, cell));
    else if (shape !== "cells") setPreview(undefined, null);
  }, [cell, shape, grid, scene, sense]);
  useEffect(() => {
    if (shape === "poly" && scene && poly.length >= 2) setPreview(scene, ["poly", sense, poly.flat()]);
  }, [poly, shape, scene, sense]);
  useEffect(() => () => setPreview(undefined, null), []);

  const hide = (s: FogSource): void => {
    setAsk(null);
    const file = s.map?.file;
    const fp = host.fogPicture;
    if (!file || !fp) return;
    // The players' picture too (Watabou's two pictures, T11b): it is served
    // only as masked tiles, never as a file.
    const players = typeof s.scene.rest[PLAYERS] === "string" ? (s.scene.rest[PLAYERS] as string) : null;
    void Promise.all([file, ...(players ? [players] : [])].map((p) => fp.hide(p))).then((all) => all.every(Boolean)).then((ok) => {
      const words = ok ? fs.mapHidden : fs.mapFailed;
      setTold(words);
      host.status(words);
    });
  };

  const label: Record<Shape, string> = { rect: fs.rect, poly: fs.poly, brush: fs.brush, cells: fs.cells };
  return (
    <div
      className="board-walls board-fog"
      ref={root}
      role="group"
      aria-label={fs.group}
      aria-describedby="board-fog-help"
      tabIndex={0}
      data-testid="board-fog"
      data-shape={shape}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => {
        drag.current = null;
        setPreview(undefined, null);
      }}
      onKeyDown={onKey}
      onWheel={(e) => {
        const a = api.current;
        if (!a) return;
        const st = a.getAppState();
        a.updateScene({ appState: { scrollX: st.scrollX - e.deltaX / st.zoom.value, scrollY: st.scrollY - e.deltaY / st.zoom.value } as never });
      }}
    >
      <div className="board-walls-bar" onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <span id="board-fog-help" className="sr-only">
          {fs.help}
        </span>
        <span className="board-walls-text" data-testid="board-fog-said">
          {said}
        </span>
        <span className="sr-only" role="status" aria-live="polite" data-testid="board-fog-told">
          {told}
        </span>
        {ask && (
          <div className="board-walls-row" role="alertdialog" aria-label={fs.mapAsk} data-testid="board-fog-ask">
            <span className="board-walls-text">{fs.mapAsk}</span>
            <button type="button" onClick={() => hide(ask)} data-testid="board-fog-hide">
              {fs.mapHide}
            </button>
            <button type="button" onClick={() => setAsk(null)}>
              {fs.mapKeep}
            </button>
          </div>
        )}
        {scenes.length > 1 && (
          <div className="board-walls-row">
            <select value={scene?.id ?? ""} onChange={(e) => setTarget(e.target.value)} aria-label={fs.group} data-testid="board-fog-scene">
              {scenes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="board-walls-row" role="radiogroup" aria-label={fs.sense}>
          {(["cover", "reveal"] as const).map((x) => (
            <button key={x} type="button" role="radio" aria-checked={sense === x} className="board-walls-mode" onClick={() => setSense(x)} data-testid={`board-fog-${x}`}>
              {x === "cover" ? fs.cover : fs.reveal}
            </button>
          ))}
        </div>
        <div className="board-walls-row" role="radiogroup" aria-label={fs.shape}>
          {SHAPES.filter((x) => x !== "cells" || grid).map((x) => (
            <button key={x} type="button" role="radio" aria-checked={shape === x} className="board-walls-mode" onClick={() => (setShape(x), setPoly([]), root.current?.focus({ preventScroll: true }))} data-testid={`board-fog-shape-${x}`}>
              {label[x]}
            </button>
          ))}
        </div>
        <div className="board-walls-row">
          {shape === "brush" && (
            <label className="board-walls-check">
              {fs.size}
              <input type="range" min={8} max={200} step={4} value={size} onChange={(e) => setSize(Number(e.target.value))} />
            </label>
          )}
          {shape === "poly" && (
            <button type="button" disabled={poly.length < 3} onClick={finish} data-testid="board-fog-finish">
              {fs.finish}
            </button>
          )}
          {shape === "cells" && grid && <span className="board-walls-text">{fs.cell(cellLabel(grid, cell) ?? `${cell[0]}, ${cell[1]}`)}</span>}
          {scene && (
            <>
              <button
                type="button"
                title={fs.playersTitle}
                onClick={() =>
                  void host.pickFile("png").then((p) => {
                    if (!p) return;
                    setPlayers(scene, p);
                    if (scene.map && host.fogPicture) setAsk(scene);
                  })
                }
                data-testid="board-fog-players"
              >
                {fs.players}
              </button>
              {typeof scene.scene.rest[PLAYERS] === "string" && (
                <button type="button" onClick={() => setPlayers(scene, null)} data-testid="board-fog-players-off">
                  {fs.playersOff}
                </button>
              )}
              <button type="button" onClick={() => commit(scene, "covered")} data-testid="board-fog-cover-all">
                {fs.coverAll}
              </button>
              <button type="button" onClick={() => commit(scene, "clear")} data-testid="board-fog-reveal-all">
                {fs.revealAll}
              </button>
            </>
          )}
          <button type="button" onClick={onDone} data-testid="board-fog-done">
            {fs.done}
          </button>
        </div>
      </div>
    </div>
  );
}
