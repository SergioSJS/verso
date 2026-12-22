// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Manual fog on the board (ADR 0121 item 8, steps T11a and T11a′): the game
// master's tools — cover or reveal, by rectangle, polygon, brush, and a
// grid's cells (by pointer or by keys: arrows move the cell, Enter paints
// it), "cover all", "reveal all" — and the fog drawn for everyone
// (`fogDraw.ts`): his strokes to him only while he paints them (a light
// tint) or in fog mode (`useVision.tsx`), the squares a player
// is served solid to her. Each stroke is written once, when it ends (one
// undo step), as an item of its own (`fog.ts`): one small element, never
// the scene's node with its walls; a rectangle drops the items it wholly
// covers, "cover all" and "reveal all" every one before them. The server
// serves a player only squares, never an item, and nothing that touches
// the squares.
//
// Fog is offered on every scene: one whose map is a picture, and a drawn one
// (the maintainer's decision of 2026-11-19, reversing Status 5 of
// 2026-11-17: a frame's drawing is its map, served to a player only as
// tiles his window cuts of it, `drawnMap.ts`). The first stroke on a
// picture's scene asks the game master to set the
// map's picture to "Does not see" (Q6b): while the scene has fog its
// picture is served to the players only as tiles (T11b): his device cuts
// them when the server has none (`fogMapView.tsx`); a scene's "players'
// picture" (Watabou's, without the secret rooms) is served in place of his.
// The file itself is the access model's.

import { CaptureUpdateAction, newElementWith, restoreElements, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type KeyboardEvent as ReactKey, type PointerEvent as ReactPointer, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { type Fog, type FogItem, type Served, type FogOp, type ItemOp, type Painted, type Sense, FOGGED, PLAYERS, orphaned, boundsOf, counts, fogOf, isFogItem, itemData, itemOf, paintedOf, rectOnScene, sceneItems, stroke, thin, thinOn, unreadOf } from "./fog";
import { type FogDrawn, type GmVeil, drawFogs, fogKeptCount } from "./fogDraw";
import { servedKey, sightBitsOf, visionOf } from "./vision";
import { viewerImage } from "./visionDraw";
import { lostGeneration, onCanvasesLost } from "./canvasLoss";
import { servedRound } from "./lightEdge";
import type { Veil } from "./lightGlow";
import { useFogUpload } from "./fogMapView";
import { DRAWN } from "./drawnMap";
import { drawDrawing } from "./drawnRender";
import { useDrawnSigs } from "./useDrawnMap";
import { type Squares, mapCropped, mapTurned } from "./fogTiles";
import { EDIT_ICO, EditBar, EditChoice, EditRange, MoreMenu, type MoreItem, type SegItem, Segmented } from "./editBar";
import { railedNow } from "./railState";
import { type FogShape, type FogStrings, fogStrings } from "./fogStrings";
import { type El, nodeData } from "./model";
import { type Box, type Grid, type Pt, type Scene, cellAt, cellLabel, cornersOf, firstCell, sceneOf, withScene } from "./scene";
import { CellTrail, outlineOf } from "./fogCells";
import type { ViewNow } from "./sceneDraw";
import { ICO, ToolButton } from "./tools";
import { isToken } from "./token";
import { type BoardHost } from "./types";

/** A scene as the board holds it, as far as the fog needs. */
export type FogSource = { id: string; name: string; box: Box; scene: Scene; map: { id: string; file: string } | null };

type Shape = FogShape;

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  writable: boolean;
  scenes: readonly FogSource[];
  paint: () => void;
  /** A scene's node written back (its players' picture, Watabou's two
   *  pictures, T11b). */
  write: (id: string, scene: Scene) => void;
  /** Token vision's own items of the bar's ⋯ for a scene, and its question
   *  under the bar (T12: reset, forget, the players' sight). */
  extra?: RefObject<FogExtra | null>;
};

export type FogExtra = (scene: string) => { more: MoreItem[]; ask: JSX.Element | null };

/** What one stroke written said: refused past the bound, the scene's first
 *  fog, or one more. */
type Put = "full" | "first" | "more";

export type Fog_ = {
  /** `gm`: how his painted fog is drawn outside the editor (fog mode); in
   *  it, always as he paints it. */
  draw: (ctx: CanvasRenderingContext2D, v: ViewNow, dpr: number, gm?: GmVeil | null) => void;
  layer: JSX.Element | null;
  tool: JSX.Element | null;
  verb: { label: string; on: boolean; toggle: () => void } | null;
  /** What a screen reader is told of the fog in view. */
  said: string;
  /** A player's squares of each fogged scene, as the tiles need them. */
  squares: ReadonlyMap<string, Squares>;
  /** The veil her squares of a scene with vision are drawn with now (the
   *  light's darkness is lifted by it, `lightGlow.ts`). */
  veilOf: (scene: string) => Veil | null;
  /** The play view's quick fog (ADR 0121 P0, the game master's): a scene's
   *  painted fog (a token under it is dimmed), its count in words, cover
   *  or reveal it all, and the full editor (on the board). */
  play: FogPlay | null;
  /** Covers a scene whole (a new video scene, UX 3); false when it could not. */
  cover: (s: FogSource) => boolean;
};

export type FogPlay = {
  painted: (scene: string) => Painted | null;
  countOf: (scene: string) => string;
  all: (scene: string, sense: Sense) => void;
  /** The board's editor opened; `closed` is told once when it closes (Play
   *  comes back where it was: the gate's D8). */
  edit: (closed?: () => void) => void;
};

/** What is being painted, live: `rest`, the other pieces of the same act. */
type Preview = { scene: string; op: FogOp; points?: number | undefined; rest?: readonly FogOp[] | undefined };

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

/** His strokes while the editor is open: as he paints them. */
const PAINTING: GmVeil = { mode: "painting", vision: [] };

/** A scene with no fog yet, its first stroke being dragged over it. */
const NO_FOG: Painted = { kind: "painted", base: "clear", ops: [] };

export function useFog({ api, host, writable, scenes, paint, write, extra }: Deps): Fog_ {
  const fs = useMemo(() => fogStrings(host.lang), [host.lang]);
  const [open, setOpen] = useState(false);
  // Told once when the editor closes: Play, which opened it, comes back.
  const closed = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (open || !closed.current) return;
    const then = closed.current;
    closed.current = null;
    then();
  }, [open]);
  const [decoded, setDecoded] = useState<ReadonlyMap<string, Decoded>>(new Map());
  const decodedRef = useRef(decoded);
  decodedRef.current = decoded;
  const preview = useRef<Preview | null>(null);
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
      const mine = sceneItems(items, s.id);
      return { s, fog: paintedOf(mine, rest !== undefined, bad.has(s.id) || bad.has("*") || orphaned(s.scene.rest, mine)) };
    });
  }, [scenes, api]);
  // Every scene: a picture's, or a drawn one's whose map is the drawing in
  // its frame (the maintainer's decision of 2026-11-19, `drawnMap.ts`).
  const paintable = scenes;
  const can = gm && paintable.length > 0;
  const on = open && can;
  useEffect(() => paint(), [on]);

  // A player's squares, decoded once per fog served: in a scene with
  // vision (T12) with the squares in sight, explored ones dimmed.
  // The served keys now: a picture decoded for a fog no longer served is
  // dropped when the next one lands (one canvas a move piled up).
  const liveKeys = useRef(new Set<string>());
  liveKeys.current = new Set(fogs.flatMap(({ s, fog }) => (fog?.kind === "served" ? [servedKey(fog, s.scene.rest)] : [])));
  const decoding = useRef(new Set<string>());
  useEffect(() => {
    for (const { s, fog } of fogs) {
      if (fog?.kind !== "served") continue;
      const key = servedKey(fog, s.scene.rest);
      if (decoded.has(key) || decoding.current.has(key)) continue;
      decoding.current.add(key);
      const gen = lostGeneration();
      // Her sight round at the lights' reach in a dark scene (the served glow's rings and lit squares).
      void viewerImage(fog.cols, fog.rows, fog.bits, sightBitsOf(s.scene.rest["fog"]), visionOf(s.scene.rest) !== null, null, servedRound(s.scene.rest)).then((got) => {
        // Begun before the canvases were reset: decoded again since.
        if (gen !== lostGeneration()) return;
        decoding.current.delete(key);
        setDecoded((m) => {
          const next = new Map([...m].filter(([k]) => liveKeys.current.has(k)));
          return next.set(key, got ? { cols: fog.cols, rows: fog.rows, step: fog.step, image: got.image, covered: got.covered } : null);
        });
      });
    }
  }, [fogs, decoded]);
  // What each scene's fog was last drawn with, kept until the picture of
  // the squares served since is decoded (the maintainer's phone test of
  // 2026-11-22: each move dropped the scene's fog for the frames of that
  // decoding, and what she never saw flashed the board's paper). The older
  // picture shows no more than was served then; a scene not decoded yet is
  // drawn covered whole, never bare.
  const lastShown = useRef(new Map<string, NonNullable<Decoded>>());
  // The canvases reset by the graphics process (canvasLoss.ts): the decoded
  // squares are blank pictures since, and with them her fog and explored
  // shading; each scene is drawn covered whole until decoded again (the
  // review of 2026-12-06).
  useEffect(
    () =>
      onCanvasesLost(() => {
        lastShown.current.clear();
        decoding.current.clear();
        setDecoded(new Map());
      }),
    [],
  );
  const shownOf = (s: FogSource, fog: Served): Decoded => {
    const d = decoded.get(servedKey(fog, s.scene.rest));
    if (d) lastShown.current.set(s.id, d);
    if (d !== undefined) return d;
    return lastShown.current.get(s.id) ?? null;
  };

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

  // The scenes' fog as last drawn by React; the stroke being dragged is
  // read when the canvas is drawn (`draw`), never through a render.
  const drawnOf = useRef<readonly string[]>([]);
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  for (const id of [...lastShown.current.keys()]) if (!fogs.some(({ s, fog }) => s.id === id && fog?.kind === "served")) lastShown.current.delete(id);
  drawnOf.current = fogs.flatMap(({ s, fog }) => (fog ? [s.id] : []));
  drawn.current = fogs.flatMap(({ s, fog }): FogDrawn[] => {
    if (!fog) return [];
    if (fog.kind === "painted") return [{ id: s.id, box: s.box, painted: fog, preview: null, given: visionOf(s.scene.rest) !== null }];
    return [{ box: s.box, squares: shownOf(s, fog), own: own(s.box) }];
  });
  useEffect(() => paint(), [fogs, decoded, on, paint]);

  // A player's squares, for the map's tiles (T11b): which to ask again.
  const squares = useMemo(() => {
    const out = new Map<string, Squares>();
    for (const { s, fog } of fogs) {
      if (fog?.kind !== "served") continue;
      // The squares drawn now: the tiles follow the fog as it is drawn.
      const d = shownOf(s, fog);
      out.set(s.id, { x: s.box.x, y: s.box.y, step: d ? d.step : fog.step, cols: d ? d.cols : fog.cols, rows: d ? d.rows : fog.rows, covered: d ? d.covered : null });
    }
    return out;
  }, [fogs, decoded]);
  // The game master's device makes the tiles his players need (T11b):
  // whether they need them is the server's answer for every scene with a
  // picture (a scene with vision needs them never painted, Status 11);
  // its fog (each stroke: one that covers may follow reveals that did
  // not), vision and players' picture only say when to ask again.
  // A drawn scene's drawing is cut in place of a picture, asked again once
  // the drawing has been still a moment (`useDrawnMap.ts`).
  // As the server reads it: marked, naming no map (a picture dropped in
  // later is the map once the dialog names it).
  const drawnScenes = useMemo(() => paintable.filter((s) => s.scene.map === null && s.scene.rest[DRAWN] === true), [paintable]);
  const sigs = useDrawnSigs(api, drawnScenes, gm);
  const uploads = useMemo(
    () => {
      // A map card turned or flipped: no tile is served of it under fog
      // (the server fails closed); his window says why, cuts nothing
      // (review 2026-12-06). A cropped one: only its part is cut, the
      // server naming it (the maintainer's decision of 2026-12-06); its
      // crop is part of when to ask again.
      const els = paintable.some((s) => s.map) ? (api.current?.getSceneElements() ?? []) : [];
      const cardOf = (id: string | undefined) => (id === undefined ? undefined : (els.find((e) => e.id === id && !e.isDeleted) as never));
      return paintable.map((s) => {
        const fog = fogs.find((f) => f.s.id === s.id)?.fog;
        const players = typeof s.scene.rest[PLAYERS] === "string" ? (s.scene.rest[PLAYERS] as string) : null;
        const painted = fog?.kind === "painted" ? `${fog.base}${fog.ops.length}` : fog ? "s" : "-";
        const why = `${painted}:${visionOf(s.scene.rest) ? "v" : "-"}:${players ?? ""}`;
        const sig = sigs.get(s.id);
        if (sig !== undefined) {
          const drawing = (): Promise<HTMLCanvasElement | null> => drawDrawing((api.current?.getSceneElements() ?? []) as unknown as El[], s.id, api.current?.getFiles() ?? null);
          return { id: s.id, name: s.name, picture: null, why: `${why}:${sig}`, drawing };
        }
        const card = cardOf(s.map?.id) as { customData?: { canvas?: { verso?: { crop?: unknown } } } } | undefined;
        const turned = mapTurned(card);
        const cropped = mapCropped(card);
        const crop = cropped ? JSON.stringify(card?.customData?.canvas?.verso?.crop ?? null) : "-";
        return { id: s.id, name: s.name, picture: players ?? s.map?.file ?? null, why: `${why}:${turned ? "t" : "-"}:${crop}`, turned, cropped };
      });
    },
    [paintable, fogs, sigs, api],
  );
  // Only the game master himself cuts the tiles (a co-game-master's window
  // is refused by the server: item 22): told by who may pause the scene.
  // A co-game-master's window is refused by the server (item 22): told by the seat itself.
  const upload = useFogUpload(host, uploads, gm && (host.tokens?.seat ? host.tokens.seat() === "master" : true), fs);

  const veilOf: Fog_["veilOf"] = (id) => {
    const f = fogs.find(({ s }) => s.id === id);
    if (f?.fog?.kind !== "served" || visionOf(f.s.scene.rest) === null) return null;
    return shownOf(f.s, f.fog);
  };

  const draw: Fog_["draw"] = (ctx, v, dpr, gm) => {
    const p = preview.current;
    const ids = drawnOf.current;
    let list = p ? drawn.current.map((d, i) => ("painted" in d && ids[i] === p.scene ? { ...d, preview: p.op, points: p.points, more: p.rest } : d)) : drawn.current;
    // A scene's first stroke: no fog yet to draw it over.
    const bare = p && !ids.includes(p.scene) ? scenesRef.current.find((x) => x.id === p.scene) : undefined;
    if (p && bare) list = [...list, { id: bare.id, box: bare.box, painted: NO_FOG, preview: p.op, points: p.points, more: p.rest }];
    const ms = drawFogs(ctx, list, v, dpr, on ? PAINTING : gm);
    ctx.canvas.dataset["fogMs"] = ms.toFixed(2);
    // How many decoded pictures of a player's squares are held (one a scene,
    // and the one coming): never one per move (the phone test of 2026-11-22).
    ctx.canvas.dataset["fogKept"] = String(decodedRef.current.size);
    // His fog composed for the view: one a scene drawn, never one a frame.
    ctx.canvas.dataset["fogComposed"] = String(fogKeptCount(ctx.canvas));
  };

  /** The scene as the board holds it now. */
  const fresh = (id: string): Scene | null => {
    const el = api.current?.getSceneElements().find((e) => e.id === id);
    return el ? sceneOf(nodeData(el as unknown as El), host.lang) : null;
  };

  /** Strokes written, each as an item of its own, and the items they drop
   *  deleted, in one update (one undo step). */
  const put = (s: FogSource, ops: readonly (FogOp | ["all", Sense])[]): Put => {
    const a = api.current;
    const now = fresh(s.id);
    if (!a || !now) return "more";
    const all = a.getSceneElementsIncludingDeleted();
    const { items } = itemsOf(all as unknown as El[]);
    const first = sceneItems(items, s.id).length === 0 && now.rest["fog"] === undefined;
    const gone = new Set<string>();
    const made: unknown[] = [];
    for (const op of ops) {
      const next = stroke(items.filter((i) => !gone.has(i.id)), s.id, op);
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
      const item = el ? itemOf(el as never) : null;
      if (!el || !item) return "more";
      for (const id of next.drop) gone.add(id);
      items.push(item);
      made.push(el);
    }
    // The scene says its fog is painted, with its first item: a copy that
    // leaves the items behind is then covered whole (fog.ts `FOGGED`). A
    // scene with no picture says it is drawn (its drawing is its map:
    // `drawnMap.ts`), in the same write.
    const drawnNow = !s.map && now.map === null;
    const mark = now.rest[FOGGED] === true && (!drawnNow || now.rest[DRAWN] === true) ? null : s.id;
    const marked = (e: (typeof all)[number]): (typeof all)[number] => {
      const n = nodeData(e as unknown as El);
      const rest = { ...now.rest, [FOGGED]: true, ...(drawnNow ? { [DRAWN]: true } : {}) };
      return n ? newElementWith(e, { customData: { ...e.customData, canvas: withScene(n, { ...now, rest }) } } as never) : e;
    };
    a.updateScene({
      elements: [...all.map((e) => (gone.has(e.id) ? newElementWith(e, { isDeleted: true }) : e.id === mark ? marked(e) : e)), ...(made as typeof all)],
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

  const said = [upload.said, ...fogs
    .filter(({ fog }) => fog)
    .map(({ s, fog }) => {
      if ((fog as Fog).kind === "served") return fs.playersSee(s.name);
      const c = counts(fog as Painted);
      return fs.summary(s.name, c.covered, c.covers, c.reveals);
    })]
    .filter((x) => x !== "")
    .join(" ");

  const toggle = (): void => setOpen((o) => !o);
  /** The bar's plain count, for the scene painted. */
  const countOf = (id: string): string => {
    const f = fogs.find((x) => x.s.id === id)?.fog;
    if (!f || f.kind !== "painted") return fs.count(false, 0, 0);
    const c = counts(f);
    return fs.count(c.covered, c.covers, c.reveals);
  };
  const layer = on ? <FogLayer fs={fs} api={api} host={host} scenes={paintable} put={put} preview={preview} paint={paint} countOf={countOf} status={upload.short} setPlayers={setPlayers} extra={extra} onDone={() => setOpen(false)} /> : null;
  const tool = can ? <ToolButton label={fs.fog} title={fs.fogTitle} onClick={toggle} icon={ICO.fog} pressed={on} testId="board-tool-fog" /> : null;
  const play: FogPlay | null = can
    ? {
        painted: (id) => {
          const f = fogs.find((x) => x.s.id === id)?.fog;
          return f && f.kind === "painted" ? f : null;
        },
        countOf,
        all: (id, sense) => {
          const s = paintable.find((x) => x.id === id);
          if (!s) return;
          if (put(s, [["all", sense]]) === "full") return host.status(fs.full);
          host.status(sense === "cover" ? fs.allCovered(s.name) : fs.allRevealed(s.name));
        },
        edit: (then) => {
          closed.current = then ?? null;
          setOpen(true);
        },
      }
    : null;
  /** A scene just made of a video covered whole, as a Watabou import is
   *  (UX 3 of 2026-11-21): the players see nothing of it until he reveals. */
  const cover = (s: FogSource): boolean => put(s, [["all", "cover"]]) !== "full";
  return { draw, layer, tool, verb: can ? { label: fs.fog, on, toggle } : null, said, squares, veilOf, play, cover };
}

type LayerProps = {
  fs: FogStrings;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  scenes: readonly FogSource[];
  put: (s: FogSource, ops: readonly (FogOp | ["all", Sense])[]) => Put;
  preview: RefObject<Preview | null>;
  paint: () => void;
  /** The bar's count of a scene's fog. */
  countOf: (scene: string) => string;
  /** The map's preparing for the players, in a few words. */
  status: string;
  setPlayers: (s: FogSource, path: string | null) => void;
  extra: RefObject<FogExtra | null> | undefined;
  onDone: () => void;
};

function FogLayer({ fs, api, host, scenes, put, preview, paint, countOf, status, setPlayers, extra, onDone }: LayerProps): JSX.Element {
  const [sense, setSense] = useState<Sense>("reveal");
  const [shape, setShape] = useState<Shape>("rect");
  const [size, setSize] = useState(40);
  const [target, setTarget] = useState(scenes[0]?.id ?? "");
  const [poly, setPoly] = useState<Pt[]>([]);
  const [cell, setCell] = useState<Pt>([0, 0]);
  const [ask, setAsk] = useState<FogSource | null>(null);
  const [told, setTold] = useState("");
  const root = useRef<HTMLDivElement>(null);
  // A stroke being dragged: its points, and the brush's thinned as they
  // come (the preview never thins the whole stroke again on a move).
  const drag = useRef<{ start: Pt; points: Pt[]; thin: number[]; last: Pt } | null>(null);
  /** The cells a drag of *Células* has passed over. */
  const trail = useRef<{ s: FogSource; g: Grid; t: CellTrail } | null>(null);
  /** A rectangle begun off every scene: where (board coordinates). */
  const outside = useRef<Pt | null>(null);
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

  /** One act written to its scene's fog: a stroke, as an item of its own
   *  (cells in two pieces are two), or all of it. */
  const commit = (s: FogSource, op: FogOp | "covered" | "clear", more: readonly FogOp[] = []): void => {
    const done = put(s, op === "covered" ? [["all", "cover"]] : op === "clear" ? [["all", "reveal"]] : [op, ...more]);
    if (done === "full") {
      setTold(fs.full);
      return;
    }
    const words = op === "covered" ? fs.allCovered(s.name) : op === "clear" ? fs.allRevealed(s.name) : op[1] === "cover" ? fs.covered : fs.revealed;
    setTold(words);
    host.status(words);
    if (done === "first") askIfShown(s);
  };

  /** Asks to hide the scene's map picture (and its players' picture, or
   *  `more`, one just chosen) from the players — only at a table, and only while one of them is
   *  not hidden from them already (Q6b; the maintainer's test of
   *  2026-11-18: it asked with the picture hidden). Unknown: asked. */
  const askIfShown = (s: FogSource, more: string | null = null): void => {
    const fp = host.fogPicture;
    const file = s.map?.file;
    // Only where players exist, at a table (the UX review of 2026-11-19,
    // I8): a folder of this computer has no server and no player to keep
    // the picture from, and the words would be wrong there.
    if (!fp || !file || host.sight?.there() !== true) return;
    const players = more ?? (typeof s.scene.rest[PLAYERS] === "string" ? (s.scene.rest[PLAYERS] as string) : null);
    const paths = [file, ...(players ? [players] : [])];
    const hidden = fp.hidden;
    if (!hidden) return setAsk(s);
    void Promise.all(paths.map((p) => hidden(p).catch(() => false))).then((all) => {
      if (!all.every(Boolean)) setAsk(s);
    });
  };

  const setPreview = (s: FogSource | undefined, op: FogOp | null, points = 0, rest: readonly FogOp[] = []): void => {
    preview.current = s && op ? { scene: s.id, op, points, rest } : null;
    paint();
  };

  const cellOp = (g: Grid, c: Pt): FogOp => ["poly", sense, cornersOf(g, c).flat()];
  const trailOps = (t: CellTrail, g: Grid): FogOp[] => outlineOf(g, t.cells).map((p) => ["poly", sense, p]);

  /** The view moved just enough to show the cell the arrows are on. */
  const intoView = (s: FogSource, g: Grid, c: Pt): void => {
    const a = api.current;
    if (!a) return;
    const st = a.getAppState();
    const pts = cornersOf(g, c);
    const w = st.width / st.zoom.value;
    const h = st.height / st.zoom.value;
    const room = Math.min(w, h) * 0.15;
    const x = [Math.min(...pts.map((p) => p[0])) + s.box.x - room, Math.max(...pts.map((p) => p[0])) + s.box.x + room] as const;
    const y = [Math.min(...pts.map((p) => p[1])) + s.box.y - room, Math.max(...pts.map((p) => p[1])) + s.box.y + room] as const;
    const fit = (scroll: number, [lo, hi]: readonly [number, number], size: number): number => (lo + scroll < 0 ? -lo : hi + scroll > size ? size - hi : scroll);
    const scrollX = fit(st.scrollX, x, w);
    const scrollY = fit(st.scrollY, y, h);
    if (scrollX !== st.scrollX || scrollY !== st.scrollY) a.updateScene({ appState: { scrollX, scrollY } as never });
  };
  /** The arrows' cell when *Células* is picked: the one in the middle of
   *  what is seen, inside the scene (it began at A1, often out of sight). */
  const startCell = (): void => {
    const a = api.current;
    if (!a || !grid || !scene) return;
    const st = a.getAppState();
    const b = scene.box;
    const inside = (v: number, lo: number, size: number): number => Math.max(1, Math.min(size - 1, v - lo));
    setCell(cellAt(grid, [inside(st.width / 2 / st.zoom.value - st.scrollX, b.x, b.width), inside(st.height / 2 / st.zoom.value - st.scrollY, b.y, b.height)]));
  };

  const onDown = (e: ReactPointer): void => {
    const p = at(e);
    const s = p && sceneAt(p);
    // A rectangle begun off the map (M7 of the real-app test of
    // 2026-11-21: it did nothing, silently): drawn on, then laid on the
    // scene it covers most, cut to it (`onUp`).
    if (p && !s && shape === "rect" && scenes.length > 0) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      outside.current = p;
      return;
    }
    if (!p || !s) {
      setTold(fs.outside);
      host.status(fs.outside);
      return;
    }
    setTarget(s.id);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (shape === "poly") {
      setPoly((pts) => [...pts, rel(s, p)]);
      return;
    }
    if (shape === "cells") {
      // Painted by a drag, written as one act when it ends (one undo).
      const g = s.scene.grid as Grid | null;
      if (!g) return;
      const t = new CellTrail(g, rel(s, p));
      trail.current = { s, g, t };
      setPreview(s, cellOp(g, t.cells[0]!));
      return;
    }
    const r = rel(s, p);
    drag.current = { start: r, points: [r], thin: [r[0], r[1]], last: r };
  };
  const strokeOf = (s: FogSource, d: { start: Pt; points: Pt[] }, end: Pt): FogOp =>
    shape === "brush" ? ["brush", sense, size, thin(d.points, size)] : ["rect", sense, Math.min(d.start[0], end[0]), Math.min(d.start[1], end[1]), Math.abs(end[0] - d.start[0]), Math.abs(end[1] - d.start[1])];
  const onMove = (e: ReactPointer): void => {
    // A polygon's last side follows a mouse (a finger has no place between
    // its touches).
    if (shape === "poly") {
      const p = e.pointerType === "touch" ? null : at(e);
      if (p && scene && poly.length > 0) setPreview(scene, ["poly", sense, [...poly.flat(), ...rel(scene, p)]], poly.length);
      return;
    }
    const cells = trail.current;
    if (cells) {
      const p = at(e);
      // The scene's own cells alone: off its edge there is nothing to paint.
      const inside = p && p[0] >= cells.s.box.x && p[0] < cells.s.box.x + cells.s.box.width && p[1] >= cells.s.box.y && p[1] < cells.s.box.y + cells.s.box.height;
      if (p && inside && cells.t.to(rel(cells.s, p))) {
        const [one, ...rest] = trailOps(cells.t, cells.g);
        if (one) setPreview(cells.s, one, 0, rest);
      }
      return;
    }
    const d = drag.current;
    if (!d || !scene) return;
    const p = at(e);
    if (!p) return;
    const r = rel(scene, p);
    d.points.push(r);
    if (shape !== "brush") return setPreview(scene, strokeOf(scene, d, r));
    // The brush: a point kept a quarter of its size from the last one (as
    // `thin` keeps them on release), the pointer's own as the end.
    d.last = thinOn(d.thin, d.last, r, size);
    const end = d.last === r ? [] : [r[0], r[1]];
    setPreview(scene, ["brush", sense, size, [...d.thin, ...end]]);
  };
  const onUp = (e: ReactPointer): void => {
    // A polygon's point is placed as the pointer comes down: its preview
    // stays when it goes up (it was taken away at every point).
    if (shape === "poly") return;
    const cells = trail.current;
    if (cells) {
      trail.current = null;
      const [one, ...rest] = trailOps(cells.t, cells.g);
      if (one) commit(cells.s, one, rest);
      setCell(cells.t.cells[cells.t.cells.length - 1]!);
      return;
    }
    const d = drag.current;
    drag.current = null;
    const p = at(e);
    setPreview(undefined, null);
    const from = outside.current;
    outside.current = null;
    if (from && p) {
      const laid = rectOnScene(scenes, from, p);
      if (!laid) {
        setTold(fs.outside);
        host.status(fs.outside);
        return;
      }
      setTarget(laid.s.id);
      commit(laid.s, ["rect", sense, laid.r[0], laid.r[1], laid.r[2], laid.r[3]]);
      return;
    }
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
      // Only one thing at a time: the question, the cells or the points in
      // hand, then the tool.
      if (ask) setAsk(null);
      else if (trail.current) {
        trail.current = null;
        setPreview(undefined, null);
      } else if (poly.length) setPoly([]);
      // On the rail Esc never leaves the mode (ADR 0124 item 6).
      else if (!railedNow.on) onDone();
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
      const next: Pt = [cell[0] + m[0], cell[1] + m[1]];
      setCell(next);
      intoView(scene, grid, next);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      commit(scene, cellOp(grid, cell));
    }
  };
  useEffect(() => {
    if (shape === "cells" && grid && scene) setPreview(scene, cellOp(grid, cell));
    else if (shape !== "cells") setPreview(undefined, null);
  }, [cell, shape, grid, scene, sense]);
  useEffect(() => {
    if (shape === "poly") setPreview(scene, poly.length > 0 ? ["poly", sense, poly.flat()] : null, poly.length);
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

  const senses: SegItem<Sense>[] = [
    { id: "cover", label: fs.cover, title: fs.coverTitle, swatch: "dark", testId: "board-fog-cover" },
    { id: "reveal", label: fs.reveal, title: fs.revealTitle, swatch: "light", testId: "board-fog-reveal" },
  ];
  const shapes: SegItem<Shape>[] = (
    [
      { id: "rect", label: fs.rect, title: fs.rect, icon: EDIT_ICO.rect, testId: "board-fog-shape-rect" },
      { id: "poly", label: fs.poly, title: fs.poly, icon: EDIT_ICO.poly, testId: "board-fog-shape-poly" },
      { id: "brush", label: fs.brush, title: fs.brush, icon: EDIT_ICO.brush, testId: "board-fog-shape-brush" },
      { id: "cells", label: fs.cells, title: fs.cells, icon: EDIT_ICO.cells, testId: "board-fog-shape-cells" },
    ] satisfies SegItem<Shape>[]
  ).filter((x) => x.id !== "cells" || grid);
  const more: MoreItem[] = scene
    ? [
        // In a scene with vision cover-all would change nothing to see (the
        // ⋯'s "Reset exploration" does what is meant, 2026-11-19).
        ...(visionOf(scene.scene.rest) ? [] : [{ label: fs.coverAll, run: () => commit(scene, "covered"), testId: "board-fog-cover-all" }]),
        { label: fs.revealAll, run: () => commit(scene, "clear"), testId: "board-fog-reveal-all" },
        // A players' picture is a picture's (Watabou's two pictures): a
        // drawn scene has none.
        ...(scene.map === null ? [] : [{
          label: fs.players,
          title: fs.playersTitle,
          run: () =>
            void host.pickFile("png").then((p) => {
              if (!p) return;
              setPlayers(scene, p);
              askIfShown(scene, p);
            }),
          testId: "board-fog-players",
        }]),
        ...(typeof scene.scene.rest[PLAYERS] === "string" ? [{ label: fs.playersOff, run: () => setPlayers(scene, null), testId: "board-fog-players-off" }] : []),
      ]
    : [];
  const more2 = scene ? extra?.current?.(scene.id) : undefined;
  if (more2) more.push(...more2.more);
  // Numbered as the scene draws them (a turned grid from its first cell in the scene).
  const cellName = grid && scene ? fs.cell(cellLabel(grid, cell, firstCell(grid, [scene.box.width, scene.box.height])) ?? `${cell[0]}, ${cell[1]}`) : "";
  const tap = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true;
  // Only what applies now: a polygon's last point taken back, the polygon closed.
  const chips = shape === "poly" ? [...(poly.length > 0 ? [{ label: fs.undoPoint, run: () => setPoly((p) => p.slice(0, -1)), testId: "board-fog-back" }] : []), ...(poly.length >= 3 ? [{ label: fs.finish, run: finish, testId: "board-fog-finish" }] : [])] : [];
  const askBox = ask ? (
    <div className="board-edit-hint board-edit-ask is-map-ask" role="alertdialog" aria-label={fs.mapAsk} data-testid="board-fog-ask">
      <span className="board-edit-hint-text">{fs.mapAsk}</span>
      <button type="button" className="board-edit-chip" onClick={() => hide(ask)} data-testid="board-fog-hide">
        {fs.mapHide}
      </button>
      <button type="button" className="board-edit-chip" onClick={() => setAsk(null)}>
        {fs.mapKeep}
      </button>
    </div>
  ) : null;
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
        if (shape === "poly") return;
        drag.current = null;
        trail.current = null;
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
      <span id="board-fog-help" className="sr-only">
        {fs.help}
      </span>
      <span className="sr-only" role="status" aria-live="polite" data-testid="board-fog-told">
        {told}
      </span>
      <EditBar
        icon={ICO.fog}
        title={fs.fog}
        count={scene ? countOf(scene.id) : ""}
        countTestId="board-fog-said"
        status={status}
        more={<MoreMenu label={fs.more} items={more} testId="board-fog-more" />}
        doneLabel={fs.done}
        doneTestId="board-fog-done"
        onDone={onDone}
        hint={fs.hint(shape, sense === "cover", tap, poly.length, cellName)}
        chips={chips}
        ask={askBox ?? more2?.ask ?? null}
      >
        {scenes.length > 1 && <EditChoice label={fs.group} value={scene?.id ?? ""} options={scenes} onPick={setTarget} testId="board-fog-scene" d={ICO.map} />}
        <Segmented label={fs.sense} items={senses} value={sense} onPick={setSense} className="board-edit-sense" />
        <Segmented label={fs.shape} items={shapes} value={shape} onPick={(x) => (setShape(x), setPoly([]), x === "cells" && startCell(), root.current?.focus({ preventScroll: true }))} className="board-edit-shapes" />
        {shape === "brush" && <EditRange label={fs.size} value={size} min={8} max={200} step={4} onChange={setSize} testId="board-fog-size" />}
      </EditBar>
    </div>
  );
}

