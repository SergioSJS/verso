// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Scenes on the board (ADR 0121 step T1): what makes a group a scene and
// back, its settings, aligning its grid by two clicks, the grid drawn over
// the board (`sceneDraw.ts`), the scenes that no longer lie as they were
// aligned told so, cards dropped in a gridded scene snapped to its cells,
// and Excalidraw's own grid turned off while a scene has one (so two grids
// are never shown, ADR 0121 item 2). The board (`view.tsx`) only places what
// this returns.

import { sayHeld } from "./heldLine";
import { CaptureUpdateAction, getSceneVersion, hashElementsVersion, newElementWith, restoreElements, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
/** How a write is kept in the board's history. */
type Capture = (typeof CaptureUpdateAction)[keyof typeof CaptureUpdateAction];
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isDrawnScene, withDrawn } from "./drawnMap";
import { DrawnPreview } from "./drawnPreview";
import { useDrawnSigs } from "./useDrawnMap";
import { annotates, annotationsIn, withAnnotate } from "./annotations";
import { annotateStrings } from "./annotateStrings";
import { isBarePicture, isBareVideo } from "./cards";
import { isVideoFile, videoTurn } from "./videoMap";
import { VideoCard } from "./videoCard";
import { WeatherCanvas } from "./weatherLayer";
import { type Weather, weatherOf, withWeather } from "./weather";
import { darknessOf, huesOf, withDarkness, withHues } from "./lightLook";
import { cursorShown, cursorStrings, withCursorShown } from "./masterCursor";
import { finger } from "./finger";
import { lightStrings } from "./lightStrings";
import { ambienceStrings } from "./ambienceStrings";
import { type CanvasNode, type El, cardCrop, isMap, isNode, isPin, nodeData, nodeName, toElements } from "./model";
import { drawMap, drawWaiting, mapBytes, mapFor, mapGaveUp } from "./sceneMaps";
import { useTableMemory } from "./useTableMemory";
import { type PlayerDoorsPlay, usePlayerDoors } from "./playerDoors";
import { wallStrings } from "./wallsStrings";
import { type TokenFace, type TokenFaces, type TokenInk, drawToken, tokenInk } from "./tokenDraw";
import { discsOf } from "./auras";
import { rgba } from "./auraLayer";
import { isToken, tokenOf } from "./token";
import { followMapCard } from "./sceneFollow";
import { type Box, type Drift, type Grid, type Pt, type Scene, aligned, anchorNow, defaultGrid, driftOf, followMap, gridless, perCell, pictureHash, sceneOf, snapBox, withScene } from "./scene";
import { type AlignLive, type AlignPreview, useGridAlign } from "./useGridAlign";
import { type MapLock, useMapFollow } from "./useMapFollow";
import { mapLocked, withMapLock } from "./mapLock";
import { mapFollowStrings } from "./mapFollowStrings";
import { type SceneEntry, sceneEntry } from "./sceneEntry";
import { useSceneMenu } from "./sceneMenu";
import { type MapItem, useMapMove } from "./mapMoveLayer";
import { importVerb } from "./importPlace";
import { flagged, mapAt } from "./maps";
import { isHidden } from "./hidden";
import { sceneEnds } from "./sceneEnds";
import { bareUnder, leaving } from "./sceneLeaves";
import { type Ruler, reading } from "./ruler";
import { type DrawnRuler, drawRulers } from "./rulerDraw";
import { RulerLayer } from "./rulerLayer";
import { type Areas_, MeasureChoice, useAreas } from "./areaLayer";
import { SceneDialog } from "./sceneDialog";
import { type Drawn, drawGrids, type Hole, type ViewNow } from "./sceneDraw";
import { SceneOffer } from "./sceneOffer";
import { lightOf } from "./mapLight";
import { pictureBlob } from "./pictureBlob";
import { pictureSample } from "./pictureCopy";
import { openStep } from "./openTimes";
import { type SceneStrings, sceneStrings } from "./sceneStrings";
import { BoardIcon, ICO, ToolButton } from "./tools";
import { type BoardHost } from "./types";
import { randomId } from "./util";
import { type Walls_, type WallsPlay, useWalls } from "./useWalls";
import { type FogExtra, type FogPlay, type Fog_, useFog } from "./useFog";
import { type Vision_, useVision } from "./useVision";
import { visionOf, withVision } from "./vision";
import { givePartySight, sightSaid } from "./visionQuick";
import { visionStrings } from "./visionStrings";
import { toneKey, toneOf } from "./tileTone";
import { FogMapTiles, type TileCanvas, type TileDraw, fogMapPending, placeOf, useFogMaps } from "./fogMapView";
import { rectOf, sceneNear } from "./play";
import { fogStrings } from "./fogStrings";
import { type Overlay, type View } from "./cards";
import { type OverBox } from "./overlays";
import { type BarTool } from "./barModel";
import { navThrough } from "./boardNav";
import { useOneTool } from "./useOneTool";
import { Railed, railedNow } from "./railState";
import { remNow } from "../screen/size";
import { waitDown, waitFit } from "./waitFit";
import { useTeleports } from "./useTeleports";
import { type Lights_, useLights } from "./useLights";
import { useLightGlow } from "./useLightGlow";
import { useSounds } from "./useSounds";
import { boxAt, dropCentre, sceneHolding } from "./tokenFit";

/** A map that cannot be read here (a player's, served as tiles): taken as
 *  a game map usually is, dark. */
const DARK_MAP = 0.06;
/** The pen's first colour on a board with a map scene: an orange that
 *  stands out over dark and light maps (Excalidraw's own palette). */
const SCENE_INK = "#f08c00";



/** A scene of the board as it is now. */
type Live = {
  id: string;
  name: string;
  box: Box;
  scene: Scene;
  /** The card the grid is aligned on (or would be): the anchor's, else the
   *  largest map or picture in the scene. */
  map: { id: string; box: Box; file: string; canvas: boolean } | null;
  holes: Hole[];
  drift: Drift;
};

const boxOf = (e: { x: number; y: number; width: number; height: number }): Box => ({ x: e.x, y: e.y, width: e.width, height: e.height });
const meets = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const within = (a: Box, b: Box): boolean => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5;

function livesOf(els: readonly El[], host: BoardHost, hashes: ReadonlyMap<string, string | null>): Live[] {
  const live = els.filter((e) => !e.isDeleted);
  const out: Live[] = [];
  for (const f of live) {
    if (f.type !== "frame") continue;
    const node = nodeData(f);
    const scene = sceneOf(node, host.lang);
    if (!node || !scene) continue;
    const box = boxOf(f);
    const cards = live.filter((e) => e.type === "embeddable" && isNode(e));
    const inside = cards.filter((e) => e.frameId === f.id || meets(boxOf(e), box));
    const named = scene.map;
    const pictureOf = (e: El): Live["map"] => {
      const n = nodeData(e);
      // A picture, upright, uncut — the scene's map marked as one too, as
      // every scene made by Verso marks it: drawn on the table's canvas
      // (sceneMaps.ts) from the same camera as its walls. Left as a card it
      // was laid out again after each zoom and drawn off its walls (the
      // real-Mac review of 2026-11-23). A video or a cut one stays a card.
      const canvas = n !== null && isBarePicture(n, host) && !cardCrop(n) && !(typeof e.angle === "number" && e.angle !== 0);
      return n && typeof n.file === "string" ? { id: e.id, box: boxOf(e), file: n.file, canvas } : null;
    };
    let map: Live["map"] = null;
    if (named) {
      const e = cards.find((c) => c.id === named);
      map = e ? pictureOf(e) : null;
    } else {
      const candidates = inside.filter((e) => {
        const n = nodeData(e);
        return n && within(boxOf(e), box) && (isMap(n) || isBarePicture(n, host) || isBareVideo(n, host));
      });
      const biggest = candidates.sort((a, b) => b.width * b.height - a.width * a.height)[0];
      map = biggest ? pictureOf(biggest) : null;
    }
    const holes = inside
      .filter((e) => {
        const n = nodeData(e);
        return e.id !== map?.id && n && !isMap(n) && !isPin(n);
      })
      .map((e) => ({ ...boxOf(e), round: isToken(nodeData(e)) }));
    const hash = named && map ? hashes.get(map.file) : undefined;
    out.push({ id: f.id, name: nodeName(node, host.strings), box, scene, map, holes, drift: driftOf(scene, box, named ? (map?.box ?? null) : null, hash) });
  }
  return out;
}

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  /** The board may be written here (not read-only, not viewed as a reader). */
  writable: boolean;
  selected: El | undefined;
  data: CanvasNode | null | undefined;
  watch: (cb: (v: ViewNow) => void) => () => void;
  live: RefObject<ViewNow>;
  /** Excalidraw is up and its root holds the board's layers. */
  ready: boolean;
  /** The phone's board keeps its verbs in the top bar's sheet, not on the canvas. */
  phone: boolean;
  /** A player's fogged maps, told to the overlays (what is drawn in them is
   *  drawn again over their tiles), and how to ask for them again. */
  fogBoxes: RefObject<readonly OverBox[]>;
  reoverlay: (els: readonly ExcalidrawElement[]) => void;
  /** The board's box: its right-click menu gets "Fazer uma cena". */
  container?: RefObject<HTMLDivElement | null>;
  /** The mode rail is on (ADR 0124): the editors' bars are its sub-columns. */
  railed?: boolean;
};

type BarSwitch = { on: boolean; toggle: () => void };
/** What the table's bar takes from the scenes in Prepare (playBar.tsx,
 *  docked above the board): who runs the scene, the walls' and the fog's
 *  editors, the walls shown or not, the ruler on a scene it measures. */
export type SceneBarBits = { runs: boolean; ss: SceneStrings; walls: BarSwitch | null; seen: BarSwitch | null; fog: BarSwitch | null; ruler: BarSwitch | null; tools: readonly BarTool[] };

/** A tool of the bar opened from Play (it comes back to Play when closed). */

/** What the play view takes from the scenes: the doors and walls, the quick
 *  fog, the scene's dialog, the board's editors put away, and the bar's
 *  Prepare verbs. */
export type ScenesPlay = { /** *Mover mapa* and the map's lock at a board point (mapMoveLayer.tsx); none off a scene's map. */ mapItems: (at: { x: number; y: number }) => MapItem[]; /** A player's doors (playerDoors.tsx); null for who runs the table. */ playerDoors: PlayerDoorsPlay | null; walls: WallsPlay | null; fog: FogPlay | null; settings: (id: string) => void; align: (id: string) => void; mapLock: MapLock["of"]; daylight: Lights_["daylight"]; weather: (id: string) => { now: Weather | null; set: (w: Weather | null) => void } | null; bar: (id: string) => SceneBarBits; seeing: Pick<Vision_, "viewing" | "fogMode" | "sees" | "restart"> };

/** Your own ruler's colour: dark enough on the white edge it is drawn with. */
const OWN_RULER = "#c2410c";

type Switch = { label: string; on: boolean; toggle: () => void };
/** The scene's verbs on a phone's ⋯ sheet (phoneVerbs.ts). */
export type SceneVerbs = { ruler?: Switch | undefined; walls?: Switch | undefined; fog?: Switch | undefined; scene?: { label: string; run: () => void } | undefined; wallsShown?: Switch | undefined; importMap?: { label: string; title: string; run: () => void } | undefined };

export function useScenes({ api, host, writable, selected, data, watch, live, ready, phone, fogBoxes, reoverlay, container, railed = false }: Deps): { tools: JSX.Element | null; layer: JSX.Element | null; dialog: JSX.Element | null; verbs: SceneVerbs; under: (v: View, over: ReadonlyMap<string, Overlay>) => JSX.Element | null; any: boolean; offer: (id: string | null) => void; ground: JSX.Element; canvasMaps: ReadonlySet<string>; tokenFaces: TokenFaces; play: ScenesPlay; convert: { label: string; title: string; can: (id: string) => boolean; run: (id: string) => void }; ends: ReturnType<typeof sceneEnds> } {
  const ss = useMemo(() => sceneStrings(host.lang), [host.lang]);
  const railedAs = useMemo(() => (railed ? { lang: host.lang } : null), [railed, host.lang]);
  const [hashes, setHashes] = useState<ReadonlyMap<string, string | null>>(new Map());
  /** The settings being applied, written once this is done. */
  const applying = useRef<Promise<void>>(Promise.resolve());
  const hashesRef = useRef(hashes);
  hashesRef.current = hashes;
  const [scenes, setScenes] = useState<Live[]>([]);
  // Each map's mean brightness, for its grid's automatic ink (gridInk.ts).
  const lightsRef = useRef(new Map<string, number | null>());
  const fogMapsRef = useRef<ReturnType<typeof useFogMaps>>(new Map());
  const scenesRef = useRef<Live[]>([]);
  const [open, setOpen] = useState<{ id: string; grid?: Grid } | null>(null);
  // The grid aligner's preview, drawn in place of the scene's grid (useGridAlign.tsx).
  const alignPreview = useRef<() => AlignPreview | null>(() => null);
  // The ruler (ADR 0121 item 3): the mode, this window's ruler and the
  // others', both a presence — told through the room, never written.
  const [ruling, setRuling] = useState(false);
  const [mine, setMine] = useState<Ruler | null>(null);
  // The Medir mode's two tools (ADR 0121 item 3, amended 2026-11-20): the
  // ruler, and the area templates drawn over everything (`areaLayer.tsx`).
  const [measureTool, setMeasureTool] = useState<"ruler" | "area">("ruler");
  const areaDraw = useRef<Areas_["draw"] | null>(null);
  const [others, setOthers] = useState<{ id: string; name: string; color: string; ruler: Ruler }[]>([]);
  const rulersRef = useRef<{ mine: Ruler | null; others: typeof others }>({ mine: null, others: [] });
  const canvas = useRef<HTMLCanvasElement>(null);
  /** The scenes' maps (sceneMaps.ts), under every card. */
  const mapCanvas = useRef<HTMLCanvasElement>(null);
  /** The tokens (tokenDraw.ts), over every card and under the light. */
  const tokenCanvas = useRef<HTMLCanvasElement>(null);
  const faces = useRef(new Map<string, TokenFace>());
  /** Bumped when the board's elements change (a player's doors ask again). */
  const [boardChanged, setBoardChanged] = useState(0);
  /** The board's elements by id, as of the last change (the tokens' places). */
  const elsById = useRef(new Map<string, El>());
  const inkRef = useRef<{ key: string; ink: TokenInk } | null>(null);
  /** The players' tiles drawn there, per scene (fogMapView.tsx). */
  const tileDraws = useRef(new Map<string, TileDraw>());
  const badges = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  // The wall and door editor draws on this canvas too (`useWalls.tsx`).
  const wallsDraw = useRef<Walls_["draw"] | null>(null);
  // And the fog (`useFog.tsx`), under the walls; token vision over the fog.
  const fogDraw = useRef<Fog_["draw"] | null>(null);
  const visionDraw = useRef<Vision_["draw"] | null>(null);
  const visionOver = useRef<Vision_["over"] | null>(null);
  const visionVeil = useRef<Vision_["veil"] | null>(null);
  // The teleport points (ADR 0121 item 21, T14): under the fog for a
  // viewer who does not run the scene, over the walls for one who does.
  const tpDraw = useRef<{ draw: (ctx: CanvasRenderingContext2D, v: ViewNow, dpr: number) => void; over: boolean } | null>(null);
  // The lights (ADR 0121 item 11, T13): drawn for who runs the scene only.
  const ltDraw = useRef<((ctx: CanvasRenderingContext2D, v: ViewNow, dpr: number) => void) | null>(null);
  // The light's look (B–E of 2026-11-20): its own canvas, under this one.
  const lightPaint = useRef<(() => void) | null>(null);
  // The sound sources (ADR 0124 item 11): drawn for who runs the scene, in Som.
  const soDraw = useRef<((ctx: CanvasRenderingContext2D, v: ViewNow, dpr: number) => void) | null>(null);
  const fogExtra = useRef<FogExtra | null>(null);

  // The grid and the badges, drawn for the view now; once a frame at most.
  const memory = useRef<ReturnType<typeof useTableMemory> | null>(null);
  const phoneNow = useRef(phone);
  phoneNow.current = phone;
  const paint = useCallback((): void => {
    if (frame.current) return;
    frame.current = window.requestAnimationFrame(() => {
      frame.current = 0;
      const c = canvas.current;
      const v = live.current;
      if (!c || !v || v.width === 0) return;
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(v.width * dpr);
      const h = Math.round(v.height * dpr);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
        c.style.width = `${v.width}px`;
        c.style.height = `${v.height}px`;
      }
      const ctx = c.getContext("2d");
      if (!ctx) return;
      // The maps first, from the same view as everything drawn over them.
      const mc = mapCanvas.current;
      if (mc) {
        if (mc.width !== w || mc.height !== h) {
          mc.width = w;
          mc.height = h;
          mc.style.width = `${v.width}px`;
          mc.style.height = `${v.height}px`;
        }
        const mctx = mc.getContext("2d");
        if (mctx) {
          mctx.setTransform(1, 0, 0, 1, 0, 0);
          mctx.clearRect(0, 0, w, h);
          mctx.imageSmoothingEnabled = true;
          mctx.imageSmoothingQuality = "high";
          let n = 0;
          const t0 = performance.now();
          const held = memory.current?.maps.current;
          held?.begin();
          const unread: string[] = [];
          for (const s of scenesRef.current) {
            const m = s.map;
            if (!m?.canvas || !held) continue;
            const src = host.fileSrc(m.file);
            const pic = mapFor(src, m.box, v, () => paint(), held);
            if (!pic) {
              if (mapGaveUp(src)) unread.push(s.id);
              drawWaiting(mctx, m.box, v, dpr, getComputedStyle(mc).getPropertyValue("--paper-3") || "#eee");
              continue;
            }
            const lv = drawMap(mctx, pic, m.box, v, dpr);
            if (n === 0) mc.dataset["level"] = String(lv);
            n++;
          }
          memory.current?.saw(unread);
          for (const d of tileDraws.current.values()) d(mctx, v, dpr);
          mc.dataset["maps"] = String(n);
          // What the maps hold decoded (MB): bounded, let go with the board.
          mc.dataset["mapMb"] = (mapBytes() / 1048576).toFixed(1);
          mc.dataset["drawMs"] = (performance.now() - t0).toFixed(2);
        }
      }
      // The tokens, from the same view.
      const tc = tokenCanvas.current;
      if (tc) {
        if (tc.width !== w || tc.height !== h) {
          tc.width = w;
          tc.height = h;
          tc.style.width = `${v.width}px`;
          tc.style.height = `${v.height}px`;
        }
        const tctx = tc.getContext("2d");
        if (tctx) {
          tctx.setTransform(1, 0, 0, 1, 0, 0);
          tctx.clearRect(0, 0, w, h);
          // The theme's colours, read again when the theme changes.
          const cs = getComputedStyle(tc);
          const key = `${host.dark()}|${cs.getPropertyValue("--seal")}|${cs.getPropertyValue("--ink")}|${cs.getPropertyValue("--paper")}|${cs.getPropertyValue("--paper-2")}`;
          if (!inkRef.current || inkRef.current.key !== key) inkRef.current = { key, ink: tokenInk(tc) };
          // The auras under every token, over the maps.
          const shown = [...faces.current.keys()].flatMap((id) => {
            const e = elsById.current.get(id);
            const t = e && !e.isDeleted ? tokenOf(nodeData(e)) : null;
            return e && t ? [{ id, x: e.x, y: e.y, width: e.width, height: e.height, token: t }] : [];
          });
          const k = v.zoom * dpr;
          for (const d of discsOf(shown)) {
            const cx = (d.cx + v.scrollX) * k;
            const cy = (d.cy + v.scrollY) * k;
            const r = d.r * k;
            if (cx + r < 0 || cy + r < 0 || cx - r > w || cy - r > h) continue;
            tctx.beginPath();
            tctx.arc(cx, cy, r, 0, Math.PI * 2);
            tctx.fillStyle = rgba(d.color, 0.16);
            tctx.fill();
            tctx.beginPath();
            tctx.arc(cx, cy, Math.max(0, r - dpr), 0, Math.PI * 2);
            tctx.lineWidth = 2 * dpr;
            tctx.strokeStyle = rgba(d.color, 0.7);
            tctx.stroke();
          }
          let n = 0;
          const art = memory.current?.tokens.current;
          art?.begin();
          // In the board's order, as a press takes them, the ones selected
          // over the others: of two in one cell, the one taken is seen.
          const over: string[] = [];
          const draw = (id: string, face: TokenFace, e: El): void => {
            if (!art || !inkRef.current) return;
            drawToken(tctx, face, e, v, dpr, inkRef.current.ink, (p) => host.fileSrc(p), () => paint(), art);
            n++;
          };
          for (const [id, e] of elsById.current) {
            const face = faces.current.get(id);
            if (!face || e.isDeleted) continue;
            if (face.selected) over.push(id);
            else draw(id, face, e);
          }
          for (const id of over) draw(id, faces.current.get(id)!, elsById.current.get(id)!);
          tc.dataset["tokens"] = String(n);
        }
      }
      // The board's own ground under a scene whose map cannot be read.
      const ground = host.dark() ? 0.02 : 0.9;
      // While aligning, the scene's preview in place of its grid, whatever
      // its drift (nothing written yet: only this window draws it).
      const pv = alignPreview.current();
      const drawn: Drawn[] = scenesRef.current.flatMap((s): Drawn[] => {
        // A player's map comes in pieces; a drawn scene stands on the page's ground.
        const m = fogMapsRef.current.get(s.id);
        const pieces = m && m.drawn !== true ? (toneOf(toneKey(host.path(), s.id, m.picture)) ?? DARK_MAP) : null;
        const light = s.map ? (lightsRef.current.get(s.map.file) ?? pieces ?? DARK_MAP) : (pieces ?? ground);
        if (pv && pv.id === s.id) return pv.grid ? [{ box: s.box, grid: pv.grid, holes: s.holes, light, align: pv.align }] : [];
        return s.scene.grid && s.drift === "ok" ? [{ box: s.box, grid: s.scene.grid, holes: s.holes, light }] : [];
      });
      // The light (ADR 0121 item 11): the darkness and the glow, on its own canvas.
      lightPaint.current?.();
      const ms = drawGrids(ctx, drawn, v, dpr);
      if (drawn.length > 0) openStep("grid");
      c.dataset["drawMs"] = ms.toFixed(2);
      if (tpDraw.current && !tpDraw.current.over) tpDraw.current.draw(ctx, v, dpr);
      fogDraw.current?.(ctx, v, dpr, visionVeil.current?.());
      // The players' sight outlined lies over the walls' lines (its edge
      // runs along them, I7); a token view's mask under them.
      const over = visionOver.current?.() ?? false;
      if (!over) visionDraw.current?.(ctx, v, dpr);
      wallsDraw.current?.(ctx, v, dpr);
      if (over) visionDraw.current?.(ctx, v, dpr);
      if (tpDraw.current?.over) tpDraw.current.draw(ctx, v, dpr);
      ltDraw.current?.(ctx, v, dpr);
      soDraw.current?.(ctx, v, dpr);
      const rulers: DrawnRuler[] = [];
      const add = (r: Ruler, color: string): void => {
        const s = scenesRef.current.find((x) => x.id === r.scene && x.scene.grid && x.drift === "ok");
        if (!s || !s.scene.grid) return;
        const rel = r.points.map((p) => [p[0] - s.box.x, p[1] - s.box.y] as Pt);
        rulers.push({ points: r.points, color, label: r.points.length > 1 ? reading(s.scene.grid, rel, host.lang).total : "" });
      };
      for (const o of rulersRef.current.others) add(o.ruler, o.color);
      if (rulersRef.current.mine) add(rulersRef.current.mine, OWN_RULER);
      // The areas over the fog, the sight and the walls (answers 4 and 5),
      // under the rulers.
      areaDraw.current?.(ctx, v, dpr);
      drawRulers(ctx, rulers, v, dpr);
      c.dataset["rulers"] = String(rulers.length);
      for (const b of Array.from(badges.current?.children ?? []) as HTMLElement[]) {
        const s = scenesRef.current.find((x) => x.id === b.dataset["scene"]);
        if (!s) continue;
        const bx = Math.round((s.box.x + v.scrollX) * v.zoom);
        const by = Math.round((s.box.y + v.scrollY) * v.zoom);
        b.style.transform = `translate(${bx}px, ${by}px)`;
        // Its words kept inside the view (`--wait-x`, `--wait-w`; the
        // real-server round of 2026-11-20, F12: a pasted copy's corner near
        // the view's right edge sent "O mestre precisa abrir esta cena…" off it).
        const fit = waitFit(bx, Math.round(s.box.width * v.zoom), v.width, railedNow.on && !phoneNow.current ? 60 : 8);
        b.style.setProperty("--wait-x", `${fit.x}px`);
        b.style.setProperty("--wait-w", `${fit.w}px`);
        // The scene's top edge out of the view: its words come down with it,
        // under the board's ☰ when they would lie on it (2026-12-23).
        b.style.setProperty("--wait-y", `${waitDown(by, bx + fit.x, phoneNow.current, remNow())}px`);
      }
    });
  }, [live, host]);

  // The maps and the tokens' art held while the board is open (useTableMemory.ts).
  const mem = useTableMemory(host.fileSrc, paint, ready, [mapCanvas, tokenCanvas, canvas]);
  memory.current = mem;
  useEffect(() => watch(() => paint()), [watch, paint]);
  useEffect(() => {
    scenesRef.current = scenes;
    paint();
  }, [scenes, paint]);
  useEffect(() => () => window.cancelAnimationFrame(frame.current), []);
  useEffect(() => {
    rulersRef.current = { mine, others };
    paint();
  }, [mine, others, paint]);
  // This window's ruler, told to the others; put down when it is, and when
  // the board goes.
  const room = host.room;
  useEffect(() => {
    room?.ruler(mine);
  }, [mine, room]);
  useEffect(() => () => room?.ruler(null), [room]);
  // The others' rulers, as the room tells them.
  useEffect(() => {
    if (!room) return;
    const take = (): void => {
      const next = [...room.people()].flatMap(([id, p]) => (p.ruler ? [{ id, name: p.username, color: p.color.stroke, ruler: p.ruler }] : []));
      setOthers((was) => (was.length === 0 && next.length === 0 ? was : next));
    };
    take();
    return room.watchPeople(take);
  }, [room]);

  const asked = useRef(new Map<string, Promise<string | null>>());
  const hashOf = useCallback(
    (file: string): Promise<string | null> => {
      const was = asked.current.get(file);
      if (was) return was;
      // A video map is never downloaded whole to be hashed: its anchor
      // names no hash (an unknown hash says nothing).
      if (isVideoFile(file)) return Promise.resolve(null);
      // The bytes the card's copy and the brightness read too: one download.
      // Hashed once the card's copy is made: the map drawn first, its check
      // after (the grid is drawn meanwhile, an unknown hash says nothing).
      const src = host.fileSrc(file);
      const p = (pictureSample(src) ?? Promise.resolve(null))
        .then(() => pictureBlob(src))
        .then((b) => (b ? b.arrayBuffer() : Promise.reject(new Error("unread"))))
        .then(pictureHash)
        .catch(() => null)
        .then((h) => {
          openStep(`hash:${file}`);
          return h;
        });
      asked.current.set(file, p);
      void p.then((h) => setHashes((m) => new Map(m).set(file, h)));
      return p;
    },
    [host],
  );
  // Each scene's map read once for its brightness: the picture made small
  // (a bitmap from the file's bytes, never a page's tainted canvas).
  useEffect(() => {
    for (const s of scenes) {
      const f = s.map?.file;
      // A file this window does not hold (a player's map, served as tiles;
      // one gone) is not asked for: it counts as a dark map.
      if (!f || lightsRef.current.has(f) || !host.exists(f) || isVideoFile(f)) continue;
      lightsRef.current.set(f, null);
      void lightOf(host.fileSrc(f)).then((l) => {
        lightsRef.current.set(f, l);
        paint();
      });
    }
  }, [scenes, host, paint]);
  // The pictures' hashes the anchors name (the drift check), once each;
  // the scenes judged again as each comes in.
  useEffect(() => {
    for (const s of scenes) {
      const f = s.scene.anchor?.hash && s.scene.map && s.map ? s.map.file : null;
      if (f && !hashes.has(f)) void hashOf(f);
    }
  }, [scenes, hashes, hashOf]);
  useEffect(() => {
    const a = api.current;
    if (a && ready) setScenes(livesOf(a.getSceneElements() as unknown as El[], host, hashes));
  }, [hashes, ready, api, host]);

  // The scene follows the board's elements; a drag that ends in a gridded
  // scene snaps what was dragged; Excalidraw's own grid is off while a
  // scene draws one.
  const seen = useRef({ version: "", dragging: false, ids: new Set<string>(), first: true, hashes: hashes, inked: false });
  useEffect(() => {
    const a = api.current;
    if (!ready || !a) return;
    const on = (els: readonly ExcalidrawElement[], state: AppState): void => {
      const s = seen.current;
      // The scene's versions summed, and hashed as view.tsx does: a sum
      // alone came back the same when a token hidden from a player came back
      // at the version its deletion had, and her window kept drawing it
      // where it stood before (the real-Mac review of 2026-11-23: a goblin
      // shown was drawn at its old place).
      const version = `${getSceneVersion(els as never)}:${hashElementsVersion(els as never)}`;
      if (version !== s.version || s.hashes !== hashesRef.current) {
        if (version !== s.version) {
          elsById.current = new Map((els as unknown as El[]).map((e) => [e.id, e]));
          // A player's doors are asked again a moment after (playerDoors.tsx).
          setBoardChanged((n) => n + 1);
          if (faces.current.size > 0) paint();
        }
        s.version = version;
        s.hashes = hashesRef.current;
        const next = livesOf(els as unknown as El[], host, hashesRef.current);
        setScenes(next);
        // Drawn at the next frame, not after the render the new scenes
        // bring: the grid comes with the board's first frame (measured
        // 2026-11-18: 0.3 s later otherwise, behind the cards' render).
        scenesRef.current = next;
        paint();
        // A stroke drawn on a dark map in Excalidraw's black vanishes: on a
        // board with a scene on a map, the pen starts in a colour seen over
        // dark and light maps alike (only while it is still the default).
        if (!s.inked && next.some((x) => x.map)) {
          s.inked = true;
          if (state.currentItemStrokeColor === "#1e1e1e") window.setTimeout(() => a.updateScene({ appState: { currentItemStrokeColor: SCENE_INK } as never, captureUpdate: CaptureUpdateAction.NEVER }), 0);
        }
        if (next.some((x) => x.scene.grid?.shown) && state.gridModeEnabled) {
          window.setTimeout(() => a.updateScene({ appState: { gridModeEnabled: false } as never, captureUpdate: CaptureUpdateAction.NEVER }), 0);
        }
      }
      const dragging = state.selectedElementsAreBeingDragged;
      const ids = new Set(els.filter((e) => !e.isDeleted && isNode(e as unknown as El)).map((e) => e.id));
      const picked = Object.keys(state.selectedElementIds).filter((k) => state.selectedElementIds[k]);
      // What was dragged and let go; and a card just put on the board
      // (dropped, added), selected as the board selects what it adds.
      const fresh = s.first ? [] : picked.filter((id) => !s.ids.has(id));
      const dropped = s.dragging && !dragging ? picked : fresh;
      s.dragging = dragging;
      s.ids = ids;
      s.first = false;
      if (dropped.length > 0 && writable) window.setTimeout(() => snap(dropped), 0);
    };
    const off = a.onChange(on);
    // A drag let go: also told by the pointer's release, which every
    // engine reports alike (a drag's flag in the state may pass unseen).
    const offUp = a.onPointerUp((_tool, down) => {
      if (!writable || !down.drag.hasOccurred) return;
      const st = a.getAppState();
      const picked = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
      // Snapped in the drag's own step: one ⌘Z takes both back (the audit
      // of 2026-11-19: two presses), and a token's drag is one move.
      if (picked.length > 0) snap(picked, CaptureUpdateAction.EVENTUALLY, picked.length === 1 ? down.lastCoords : null);
    });
    on(a.getSceneElements(), a.getAppState());
    return () => {
      off();
      offUp();
    };
    // `snap` reads the latest scenes through its ref.
  }, [ready, api, host, writable, paint]);

  const snap = (ids: readonly string[], capture: Capture = CaptureUpdateAction.IMMEDIATELY, at: { x: number; y: number } | null = null): void => {
    const a = api.current;
    if (!a) return;
    const els = a.getSceneElements();
    const lives = livesOf(els as unknown as El[], host, hashesRef.current);
    const moved = new Map<string, { x: number; y: number; width?: number; height?: number }>();
    for (const id of ids) {
      const e = els.find((x) => x.id === id);
      if (!e || e.type !== "embeddable" || e.locked) continue;
      const n = nodeData(e as unknown as El);
      // A scene's map card is never snapped: it follows its scene (useMapFollow.ts).
      if (!n || isMap(n) || isPin(n) || lives.some((s) => s.scene.map === id)) continue;
      const b = boxOf(e);
      const centre = { x: b.x + b.width / 2, y: b.y + b.height / 2, width: 0, height: 0 };
      // A token let go in a scene (dragged from another, pasted, dropped)
      // takes its size in cells of that scene's cell, snapped as it snaps
      // (2026-11-19: its size is in cells, never in units; tokenFit.ts).
      const tok = tokenOf(n);
      const home = tok ? sceneHolding(lives, centre) : null;
      if (tok && home) {
        // A new size there: about the pointer it was let go at (tokenFit.ts `dropCentre`).
        const to = boxAt({ box: home.box, grid: home.scene.grid }, dropCentre(b, at, tok.size, home.scene.grid), tok.size, home.drift === "ok");
        const far = (a: number, c: number): boolean => Math.abs(a - c) > 0.25;
        if (far(to.x, b.x) || far(to.y, b.y) || far(to.width, b.width) || far(to.height, b.height)) moved.set(id, to);
        continue;
      }
      const s = lives.find((x) => x.scene.grid?.snap && x.drift === "ok" && within(centre, x.box));
      if (!s || !s.scene.grid) continue;
      const to = snapBox(s.scene.grid, { ...b, x: b.x - s.box.x, y: b.y - s.box.y });
      const x = Math.round((to.x + s.box.x) * 100) / 100;
      const y = Math.round((to.y + s.box.y) * 100) / 100;
      if (Math.abs(x - b.x) > 0.25 || Math.abs(y - b.y) > 0.25) moved.set(id, { x, y });
    }
    if (moved.size === 0) return;
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().map((e) => {
        const to = moved.get(e.id);
        return to ? newElementWith(e, to) : e;
      }),
      captureUpdate: capture,
    });
  };

  // Scenes' nodes written back on their frames: one step of the history,
  // however many (a teleport link changes both its scenes at once).
  const writeMany = (changed: ReadonlyMap<string, Scene | null>, capture: Capture = CaptureUpdateAction.IMMEDIATELY): void => {
    const a = api.current;
    if (!a || changed.size === 0) return;
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().map((e) => {
        if (!changed.has(e.id)) return e;
        const node = nodeData(e as unknown as El);
        if (!node) return e;
        return newElementWith(e, { customData: { ...(e.customData ?? {}), canvas: withScene(node, changed.get(e.id) ?? null) } } as never);
      }),
      captureUpdate: capture,
    });
  };
  // The scene's node written back on its frame.
  const write = (id: string, scene: Scene | null, capture?: Capture): void => writeMany(new Map([[id, scene]]), capture);

  /** *Seguir o mapa*: the grid lies on the map again, and all that stands
   *  on it follows; the aligner's button and the scene settings' alike. */
  const followNow = (s: AlignLive): void => {
    const m = s.map;
    void (m ? hashOf(m.file) : Promise.resolve(null)).then((h) => {
      const a = api.current;
      // The map moved outside the board's own drag: all that stands on
      // it follows, as a drag's does (sceneFollow.ts), from where the
      // anchor says it lay.
      const was = s.scene.anchor?.box;
      const out =
        a && m && was
          ? followMapCard({ els: a.getSceneElements() as unknown as El[], scene: s.id, frame: s.box, record: s.scene, map: m.id, from: { x: s.box.x + was[0], y: s.box.y + was[1], width: was[2], height: was[3] }, to: m.box, lang: host.lang })
          : null;
      if (!a || !m || !out) return write(s.id, followMap(s.scene, s.box, m ? { id: m.id, box: m.box } : null, h));
      const frame = out.patches.get(s.id);
      const canvas = (frame?.["customData"] as { canvas?: CanvasNode } | undefined)?.canvas;
      if (frame && canvas) frame["customData"] = { ...(frame["customData"] as object), canvas: withScene(canvas, { ...out.scene, anchor: anchorNow(out.frame, m, h) }) };
      a.updateScene({
        elements: a.getSceneElementsIncludingDeleted().map((e) => {
          const p = out.patches.get(e.id);
          return p && !e.isDeleted ? newElementWith(e, p as never) : e;
        }),
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    });
  };
  // The grid aligner (decisions of 2026-11-19): its strip, its preview
  // drawn by `paint`, one write at *Pronto*.
  const align = useGridAlign({
    api,
    host,
    phone,
    watch,
    live,
    paint,
    scenes,
    hashOf,
    save: (s, grid) => void anchored(s as Live, { ...s.scene, grid }).then((sc) => write(s.id, sc)),
    more: (id) => setOpen({ id }),
    follow: followNow,
    keep: (s) => void anchored(s as Live, s.scene).then((sc) => write(s.id, sc)),
  });
  alignPreview.current = align.preview;
  // A scene's map card moved or resized by its handles: the grid, the
  // anchor and everything of the scene follow in the drag's own step (A1).
  const mapRuns = writable && (host.tokens ? host.tokens.master() : true);
  const follow = useMapFollow({ api, host, writable, runs: mapRuns, ready, scenesOf: () => livesOf((api.current?.getSceneElements() ?? []) as unknown as El[], host, hashesRef.current) });
  // *Mover mapa* (mapMove.ts, 2026-11-22): the scene dragged whole from a
  // right click on its map, in any mode, its map left locked.
  const mover = useMapMove({ api, host, runs: mapRuns, scenes, lockOf: (id) => follow.lock?.of(id) ?? null, container });

  // The walls and doors (ADR 0121 item 7, T8): the game master's editor, and what it draws.
  const walls = useWalls({ api, host, writable, scenes, write: (id, scene) => write(id, scene), paint, watch });
  // A player's doors (decided 2026-11-22): the icons of the doors she sees, a click turns one.
  const playerDoors = usePlayerDoors({ host, ws: wallStrings(host.lang), watch, changed: boardChanged, cellOf: (id) => scenesRef.current.find((s) => s.id === id)?.scene.grid?.size ?? 64 });
  wallsDraw.current = walls.draw;
  // The fog (ADR 0121 item 8, T11a): the game master's tools, and what everyone is drawn.
  const fog = useFog({ api, host, writable, scenes, paint, write: (id, scene) => write(id, scene), extra: fogExtra });
  const fogNow = useRef(fog.play);
  fogNow.current = fog.play;
  const servedNow = (): boolean => host.secret?.served() === true || host.sight?.there() === true;
  // A scene with fog asks before it is deleted.
  const ends = useMemo(() => sceneEnds({ api: () => api.current, lang: host.lang, served: servedNow, painted: (id) => fogNow.current?.painted(id) ?? null }), [api, host]);
  // Token vision (ADR 0121 item 10, T12): what a player was served of sight,
  // the game master's token view, the players' sight, his acts.
  // Any table tool open (walls, fog, the ruler, the scene's settings, the
  // teleport points) puts the token view away (2026-11-19).
  const [tpOn, setTpOn] = useState(false);
  const vision = useVision({ api, host, writable, scenes, selected, data, editing: walls.verb?.on === true || fog.verb?.on === true || ruling || open !== null || align.on || tpOn, ready, paint, doors: walls.played });
  visionDraw.current = vision.draw;
  visionOver.current = vision.over;
  visionVeil.current = vision.veil;
  fogExtra.current = vision.extra;
  // A player's map under fog, as tiles (ADR 0121 item 9, T11b): drawn
  // beneath the cards, the fog's squares over them.
  const fogScenes = useMemo(() => scenes.map((s) => ({ id: s.id, name: s.name, squares: fog.squares.get(s.id) ?? null, place: placeOf(s.box, s.scene.grid), cardless: s.scene.map !== null && s.map?.id !== s.scene.map })), [scenes, fog.squares]);
  // The scene the view is on (as the chip names it): a player's map is
  // asked again when she picks or lands on another (N2 of the real-app
  // retest of 2026-11-22: her map stayed white after a change by the chip).
  const [looking, setLooking] = useState<string | null>(null);
  const lookScenes = useRef(scenes);
  lookScenes.current = scenes;
  useEffect(
    () =>
      watch((v) => {
        if (v.width <= 0 || v.zoom <= 0) return;
        const near = sceneNear(
          lookScenes.current.map((s) => ({ id: s.id, name: s.name, box: s.box, grid: null, map: null })),
          rectOf(v, v.width, v.height),
        );
        setLooking(near?.id ?? null);
      }),
    [watch],
  );
  const fogMaster = host.tokens?.master() === true;
  const fogMaps = useFogMaps(host, fogScenes, fogMaster, looking);
  fogMapsRef.current = fogMaps;
  // Her own drawing on a fogged map is drawn again over its tiles, as over
  // a card (the tiles lie above Excalidraw's canvas): the boxes told to the
  // overlays, which are asked again when a map comes or goes.
  const boxes = fogScenes.flatMap((sc) => {
    const m = fogMaps.get(sc.id);
    return m && shownAsMap(m) ? [{ id: sc.id, x: m.x, y: m.y, w: m.w, h: m.h }] : [];
  });
  const boxKey = boxes.map((b) => `${b.id}:${b.x},${b.y},${b.w},${b.h}`).join("|");
  useEffect(() => {
    fogBoxes.current = boxes;
    reoverlay(api.current?.getSceneElements() ?? []);
  }, [boxKey]);
  // The game master's token view in fog mode, of a drawn scene (item 9,
  // DECIDED 2026-11-21): the drawing as its player is shown it, the bake
  // her tiles are cut from (drawnPreview.tsx), never his raw drawing.
  const seesScene = vision.sees?.scene ?? null;
  const previews = useMemo(() => (seesScene ? scenes.filter((s) => s.id === seesScene && isDrawnScene(s.scene)).map((s) => ({ id: s.id, box: s.box })) : []), [scenes, seesScene]);
  const previewSigs = useDrawnSigs(api, previews, previews.length > 0);
  // The map cards drawn on the table's canvas, not as cards.
  const tokenFaces = useMemo<TokenFaces>(
    () => ({
      set: (id, face) => {
        if (face) faces.current.set(id, face);
        else faces.current.delete(id);
        paint();
      },
    }),
    [paint],
  );
  const tileCanvas = useMemo<TileCanvas>(() => ({ set: (id, d) => void (d ? tileDraws.current.set(id, d) : tileDraws.current.delete(id)), paint: () => paint() }), [paint]);
  const canvasMaps = useMemo(() => new Set(scenes.flatMap((s) => (s.map?.canvas ? [s.map.id] : []))), [scenes]);
  const under = (v: View, over: ReadonlyMap<string, Overlay>): JSX.Element | null => {
    const shownMaps = fogScenes.flatMap((sc) => {
      const m = fogMaps.get(sc.id);
      return m && shownAsMap(m) ? [{ sc, m }] : [];
    });
    if ((shownMaps.length === 0 && previews.length === 0) || v.zoom <= 0) return null;
    const z = v.zoom;
    const view = [-v.scrollX, -v.scrollY, -v.scrollX + v.width / z, -v.scrollY + v.height / z] as const;
    const fsx = fogStrings(host.lang);
    return (
      <>
        {previews.map((p) => (
          <div key={`preview:${p.id}`} className="board-fog-map-slot" style={{ left: `${(p.box.x + v.scrollX) * z}px`, top: `${(p.box.y + v.scrollY) * z}px`, width: `${p.box.width * z}px`, height: `${p.box.height * z}px` }}>
            <DrawnPreview api={api} scene={p.id} sig={previewSigs.get(p.id) ?? ""} dark={host.dark()} />
          </div>
        ))}
        {shownMaps.map(({ sc, m }) => (
          <div key={sc.id} className="board-fog-map-slot" style={{ left: `${(m.x + v.scrollX) * z}px`, top: `${(m.y + v.scrollY) * z}px`, width: `${m.w * z}px`, height: `${m.h * z}px` }}>
            {m.state === "video" ? (
              // A video map that hides nothing from her: read at the scene's
              // own address, never its path (B1 of 2026-11-21).
              // Turned as his card is (2026-12-06: it was drawn upright).
              <div className="board-fog-video-turn" style={videoTurn(m.angle)}>
                <VideoCard file={m.video ?? ""} host={host} name={fsx.mapOf(sc.name)} unreadable={ambienceStrings(host.lang).videoUnreadable} />
              </div>
            ) : (
              <FogMapTiles host={host} map={m} scene={sc} view={view} scale={z * (window.devicePixelRatio || 1)} label={fsx.mapOf(sc.name)} loading={fsx.loading} looked={looking === sc.id} canvas={tileCanvas} watch={watch} />
            )}
            {over.has(`fog:${sc.id}`) && <MapOver over={over.get(`fog:${sc.id}`)!} map={m} z={z} />}
          </div>
        ))}
      </>
    );
  };
  const missing = fogScenes.flatMap((sc) => (fogMaps.get(sc.id)?.state === "missing" ? [sc.squares ? fogStrings(host.lang).missing(sc.name) : fogStrings(host.lang).missingOpen(sc.name)] : [])).join(" ");
  fogDraw.current = fog.draw;

  // The scene chip's "Clima ›" (UX 4 of the real-app test of 2026-11-21):
  // the scene's weather, read and written as its settings write it.
  const weatherOfScene = (id: string): { now: Weather | null; set: (w: Weather | null) => void } | null => {
    const s = scenes.find((x) => x.id === id);
    if (!s || !writable) return null;
    return {
      now: weatherOf(s.scene.rest),
      set: (w) => {
        const live = liveOf(id);
        if (live) write(id, withWeather(live.scene, w));
      },
    };
  };

  const liveOf = (id: string): Live | undefined => livesOf((api.current?.getSceneElements() ?? []) as unknown as El[], host, hashesRef.current).find((s) => s.id === id);

  /** The anchor of the scene as it lies now, the picture's hash read. */
  const anchored = async (s: Live, scene: Scene): Promise<Scene> => {
    const hash = s.map ? await hashOf(s.map.file) : null;
    return aligned(scene, s.box, s.map ? { id: s.map.id, box: s.map.box } : null, hash);
  };

  const makeOf = async (frameId: string, plain = false): Promise<void> => {
    const s0 = (api.current?.getSceneElements() ?? []).find((e) => e.id === frameId);
    if (!s0) return;
    // One step of the history, with the group a picture was wrapped in
    // (the audit of 2026-11-19: three presses took a scene back). An
    // earlier reference map becomes a scene with no grid drawn ("Sem grade").
    // A frame drawn with no name is given one ("Cena 2"): the title over it
    // read Excalidraw's "Frame", and the scene's chip "Grupo sem nome".
    if (s0.type === "frame" && !s0.name) {
      const names = new Set(livesOf((api.current?.getSceneElements() ?? []) as unknown as El[], host, hashesRef.current).map((x) => x.name));
      let n = names.size + 1;
      while (names.has(ss.numbered(n))) n += 1;
      const name = ss.numbered(n);
      api.current?.updateScene({ elements: api.current.getSceneElementsIncludingDeleted().map((e) => (e.id === frameId ? newElementWith(e, { name } as never) : e)), captureUpdate: CaptureUpdateAction.EVENTUALLY });
    }
    const first: Scene = { grid: plain ? gridless(host.lang) : defaultGrid(host.lang), map: null, anchor: null, rest: {} };
    write(frameId, first, CaptureUpdateAction.EVENTUALLY);
    const s = liveOf(frameId);
    // A frame with no picture: its drawing is its map (drawnMap.ts).
    write(frameId, s ? withDrawn(await anchored(s, s.scene), s.map !== null) : first);
    // A video map starts covered, as a Watabou import (UX 3 of 2026-11-21):
    // a video cannot be masked, so until he reveals, his players are served
    // its still frame's tiles, never the video.
    const live = liveOf(frameId);
    const covered = !plain && !!live?.map && isVideoFile(live.map.file) && fog.cover(live);
    // Held its reading time: the map made ready for the players waits (heldLine.ts).
    sayHeld(host.status, plain ? ss.sceneConverted(s?.name ?? ss.untitled) : s && s.map === null ? ss.sceneMadeDrawn(s.name) : covered ? ss.sceneMadeCovered(s?.name ?? ss.untitled) : ss.sceneMade(s?.name ?? ss.untitled));
    // The aligner, its guess drawn over the map (decided 2026-11-19).
    align.open(frameId, "made");
  };

  /** A new group round a picture card, made a scene; `plain`: an earlier
   *  reference map turned into one, with no grid drawn, the cards on it
   *  (its pins) in the group as the file will read them. */
  const wrap = (pic: El, node: CanvasNode, plain = false): void => {
    const a = api.current;
    if (!a) return;
    const id = randomId();
    const label = typeof node.file === "string" ? (node.file.split("/").pop() ?? "").replace(/\.[^.]+$/, "") : ss.untitled;
    const group = { id, type: "group", label, x: pic.x, y: pic.y, width: pic.width, height: pic.height };
    const [frameEl] = restoreElements(toElements({ nodes: [group], edges: [] }) as never, null, { refreshDimensions: false });
    if (!frameEl) return;
    const all = a.getSceneElementsIncludingDeleted();
    const at = all.findIndex((e) => e.id === pic.id);
    const box = boxOf(pic);
    const next = all.map((e) => (e.id === pic.id || (plain && !e.isDeleted && !e.frameId && e.type === "embeddable" && isNode(e as unknown as El) && within(boxOf(e), box)) ? newElementWith(e, { frameId: id }) : e));
    next.splice(Math.max(0, at), 0, frameEl);
    a.updateScene({ elements: next, appState: { selectedElementIds: { [id]: true } } as never, captureUpdate: CaptureUpdateAction.EVENTUALLY });
    void makeOf(id, plain);
  };

  // The one way into a scene (sceneEntry.ts): what the element selected
  // offers, here as in the right-click menu.
  const entryOf = (el: El | undefined, node: CanvasNode | null | undefined, list: readonly Live[]): SceneEntry | null =>
    writable && el && node ? sceneEntry(el, node, { picture: isBarePicture(node, host) || isBareVideo(node, host), map: isMap(node), scene: list.some((x) => x.id === el.id) }, list.map((x) => x.box)) : null;
  const runEntry = (kind: SceneEntry, el: El, node: CanvasNode): void => (kind === "frame" ? void makeOf(el.id) : wrap(el, node, kind === "convert"));
  const fresh = (): { els: El[]; lives: Live[] } => {
    const els = (api.current?.getSceneElements() ?? []) as unknown as El[];
    return { els, lives: livesOf(els, host, hashesRef.current) };
  };
  useSceneMenu(container, api, (at) => {
    const a = api.current;
    if (!a) return null;
    const { els, lives } = fresh();
    const st = a.getAppState();
    const ids = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
    // A map an earlier version marked is locked: a right-click selects it
    // with the pins grouped with it (the map is the one that is no pin),
    // or nothing, and it is found under the pointer.
    const picked = ids.flatMap((id) => els.filter((e) => e.id === id));
    const main = picked.filter((e) => {
      const n = nodeData(e);
      return !(n && isPin(n));
    });
    const el = main.length === 1 ? main[0] : ids.length === 0 && at ? mapAt(els, at.x, at.y) : undefined;
    const node = el ? nodeData(el) : null;
    const kind = entryOf(el, node, lives);
    // A scene's map: *Destravar mapa* / *Travar mapa*, the scene's own
    // switch (mapLock.ts, 2026-11-20), as in the scene chip's menu.
    if (!kind || !el || !node) {
      // *Mover mapa* first, then the lock (mapMoveLayer.tsx).
      const mv = el ? mover.itemsOf(el.id) : [];
      if (mv.length > 0) return mv;
      // The empty board: a Watabou map into it (ADR 0120, "Into a board that is open").
      return (ids.length === 0 && !el && importVerb(api, host, writable && (host.tokens ? host.tokens.master() : true), container)) || null;
    }
    return { label: kind === "convert" ? ss.convertScene : ss.makeScene, title: kind === "convert" ? ss.convertSceneTitle : ss.makeSceneTitle, run: () => runEntry(kind, el, node) };
  }, (id) => {
    // The picture card right-clicked, whatever is selected.
    const { els, lives } = fresh();
    const el = els.find((e) => e.id === id);
    const node = el ? nodeData(el) : null;
    const kind = entryOf(el, node, lives);
    if (!kind || !el || !node) return null;
    return { label: kind === "convert" ? ss.convertScene : ss.makeScene, title: kind === "convert" ? ss.convertSceneTitle : ss.makeSceneTitle, run: () => runEntry(kind, el, node) };
  });
  /** "Transformar em cena" for a map of the maps panel (mapsPanel.tsx). */
  const convert = {
    label: ss.convertScene,
    title: ss.convertSceneTitle,
    can: (id: string): boolean => {
      const { els, lives } = fresh();
      const el = els.find((e) => e.id === id);
      return entryOf(el, el ? nodeData(el) : null, lives) === "convert";
    },
    run: (id: string): void => {
      const el = fresh().els.find((e) => e.id === id);
      const node = el ? nodeData(el) : null;
      if (el && node) wrap(el, node, true);
    },
  };

  const measurable = scenes.filter((s) => s.scene.grid && s.drift === "ok");
  const measuredScenes = useMemo(() => measurable.map((s) => ({ id: s.id, box: s.box, grid: s.scene.grid as Grid })), [scenes]);
  const canRule = measurable.length > 0;
  // No scene to measure on any more: the ruler is put down.
  useEffect(() => {
    if (ruling && !canRule) {
      setRuling(false);
      setMine(null);
    }
  }, [ruling, canRule]);
  // What the others measure, said to a screen reader once they pause.
  const [othersSaid, setOthersSaid] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => {
      setOthersSaid(
        others
          .map((o) => {
            const s = scenes.find((x) => x.id === o.ruler.scene);
            if (!s?.scene.grid || o.ruler.points.length < 2) return "";
            const rel = o.ruler.points.map((p) => [p[0] - s.box.x, p[1] - s.box.y] as Pt);
            return ss.rulerOf(o.name, reading(s.scene.grid, rel, host.lang).total);
          })
          .filter(Boolean)
          .join(". "),
      );
    }, 1200);
    return () => window.clearTimeout(t);
  }, [others, scenes, ss, host.lang]);
  const toggleRuler = (): void => {
    if (ruling) setMine(null);
    setRuling(!ruling);
  };
  const ruler = canRule ? { label: ss.ruler, on: ruling, toggle: toggleRuler } : null;

  // The teleport points (ADR 0121 item 21, T14): the editor and what is drawn.
  const tp = useTeleports({ api, host, runs: writable && (host.tokens ? host.tokens.master() : true), scenes, fresh: () => livesOf((api.current?.getSceneElements() ?? []) as unknown as El[], host, hashesRef.current), writeMany, paint, watch });
  tpDraw.current = tp;
  const lt = useLights({ api, host, runs: writable && (host.tokens ? host.tokens.master() : true), scenes, fresh: () => livesOf((api.current?.getSceneElements() ?? []) as unknown as El[], host, hashesRef.current), writeMany, paint, watch });
  ltDraw.current = lt.draw;
  const glow = useLightGlow({ api, runs: writable && (host.tokens ? host.tokens.master() : true), scenes, doors: walls.played, movable: host.looks?.hers ?? host.tokens?.movable, live, veil: (id) => fog.veilOf(id) ?? vision.veilOf(id) });
  lightPaint.current = glow.paint;
  const so = useSounds({ api, host, runs: writable && (host.tokens ? host.tokens.master() : true), scenes, doors: walls.played, fresh: () => livesOf((api.current?.getSceneElements() ?? []) as unknown as El[], host, hashesRef.current), writeMany, paint, watch });
  soDraw.current = so.draw;
  // The tools one at a time (2026-11-18): opening one closes the other,
  // whichever way it was opened; one opened from Play comes back to Play.
  const extraTools: BarTool[] = [...(tp.tool ? [tp.tool] : []), ...(lt.tool ? [lt.tool] : []), ...(so.tool ? [so.tool] : [])];
  useEffect(() => setTpOn(tp.tool?.on === true), [tp.tool?.on]);
  useOneTool([
    { id: "ruler", on: ruling, close: () => (setRuling(false), setMine(null)) },
    { id: "walls", on: walls.verb?.on === true, close: () => walls.verb?.toggle() },
    { id: "fog", on: fog.verb?.on === true, close: () => fog.verb?.toggle() },
    { id: "grid", on: open !== null || align.on, close: () => (setOpen(null), align.close()) },
    ...extraTools.map((t) => ({ id: t.id, on: t.on, close: t.toggle })),
  ]);
  // One tool looks active (the UX review of 2026-11-19, I9): while a table
  // tool is on, Excalidraw's own toolbar shows none of its tools pressed.
  const tableTool = ruling || align.on || walls.verb?.on === true || fog.verb?.on === true || extraTools.some((t) => t.on);
  useEffect(() => {
    const root = canvas.current?.closest<HTMLElement>(".excalidraw");
    if (!ready || !root) return;
    root.classList.toggle("is-table-tool", tableTool);
    return () => root.classList.remove("is-table-tool");
  }, [ready, tableTool]);
  // A wheel and two fingers over a tool's layer move the board (boardNav.ts).
  useEffect(() => {
    const root = canvas.current?.closest<HTMLElement>(".excalidraw");
    if (!ready || !root) return;
    return navThrough(root, () => api.current);
  }, [ready, api]);

  // Who runs the scene: the game master, a co-game-master; the folder's
  // owner outside a table. The server judges every change anyway.
  const runs = writable && (host.tokens ? host.tokens.master() : true);
  const sel = selected && data ? selected : undefined;
  const selScene = sel && data?.type === "group" ? scenes.find((s) => s.id === sel.id) : undefined;
  // The scene a toolbar's "Scene and grid…" opens: the selected one, the
  // one the selection lies in, else the one nearest the view's middle.
  const target = (): Live | undefined => {
    if (selScene) return selScene;
    const inside = sel ? scenes.find((s) => within(boxOf(sel), s.box)) : undefined;
    if (inside) return inside;
    const v = live.current;
    const cx = v && v.zoom > 0 ? -v.scrollX + v.width / v.zoom / 2 : 0;
    const cy = v && v.zoom > 0 ? -v.scrollY + v.height / v.zoom / 2 : 0;
    const far = (s: Live): number => Math.hypot(s.box.x + s.box.width / 2 - cx, s.box.y + s.box.height / 2 - cy);
    return [...scenes].sort((a, b) => far(a) - far(b))[0];
  };
  // One button, its name shown: "Fazer uma cena", or "Transformar em cena"
  // on a map an earlier version marked (the polish round of 2026-11-19).
  const entry = entryOf(sel, data, scenes);
  // Beside a picture just put on the board, plain to see (sceneOffer.tsx).
  const [offered, setOffered] = useState<string | null>(null);
  const offeredEl = offered && writable ? ((api.current?.getSceneElements() ?? []) as unknown as El[]).find((e) => e.id === offered) : undefined;
  const offeredNode = offeredEl ? nodeData(offeredEl) : null;
  const offer =
    offeredEl && offeredNode && entryOf(offeredEl, offeredNode, scenes) === "picture" ? (
      <SceneOffer
        label={ss.makeScene}
        title={ss.makeSceneTitle}
        box={boxOf(offeredEl)}
        live={live}
        watch={watch}
        onMake={() => {
          setOffered(null);
          runEntry("picture", offeredEl, offeredNode);
        }}
        onGone={() => setOffered(null)}
      />
    ) : null;
  const tools: JSX.Element | null =
    entry && sel && data ? <ToolButton named label={entry === "convert" ? ss.convertScene : ss.makeScene} title={entry === "convert" ? ss.convertSceneTitle : ss.makeSceneTitle} onClick={() => runEntry(entry, sel, data)} icon={ICO.grid} testId="board-tool-scene" /> : null;

  // The areas (ADR 0121 item 3): anyone who sees the board places them; the
  // server judges whose each is.
  const areas = useAreas({ api, host, ready, scenes: measuredScenes, runs, places: writable || (host.room?.reader === true && !host.looks), reads: !writable && host.room?.reader === true, paint });
  areaDraw.current = areas.draw;
  const measure = <MeasureChoice lang={host.lang} value={measureTool} onPick={setMeasureTool} />;

  railedNow.on = railed;
  // The scenes' weather (item 11, "As built (weather)"): everyone served a
  // scene is served its weather (a public key of its record).
  const weathers = useMemo(() => scenes.map((s) => ({ id: s.id, box: s.box, weather: weatherOf(s.scene.rest) })), [scenes]);
  const as = ambienceStrings(host.lang);
  const weatherSaid = (name: string, w: ReturnType<typeof weatherOf>): string => (w ? as.weatherOf(name, as.kinds[w.kind], as.strengths[w.strength]) : "");
  // A player's board with nothing on it (its one scene hidden from them) was
  // a white sheet with no word (2026-12-22). Said without what is missing.
  const bare = ready && !writable && host.room?.reader === true && (api.current?.getSceneElements().length ?? 1) === 0;
  const layer = ready ? (
    <Railed.Provider value={railedAs}>
      {bare && (
        <p className="board-nothing" role="status" data-testid="board-nothing">
          {ss.nothingSeen}
        </p>
      )}
      <div className="sr-only" role="status" aria-live="polite" data-testid="board-ruler-others">
        {othersSaid}
      </div>
      {ruling && canRule && measureTool === "ruler" && <RulerLayer ss={ss} lang={host.lang} api={api} scenes={measuredScenes} mine={mine} setMine={setMine} onDone={toggleRuler} measure={measure} />}
      {areas.layer(ruling && canRule && measureTool === "area", toggleRuler, measure)}
      {mover.layer}
      <canvas className="board-scene-tokens" ref={tokenCanvas} aria-hidden="true" data-testid="board-scene-tokens" />
      <WeatherCanvas scenes={weathers} live={live} watch={watch} fps={() => host.prefs.weatherFps} />
      <canvas className="board-scene-light" ref={glow.canvas} aria-hidden="true" data-testid="board-scene-light" />
      <canvas className="board-scene-grid" ref={canvas} aria-hidden="true" data-testid="board-scene-grid" />
      <div className="board-scene-badges" ref={badges}>
        {scenes.map((s) => (
          <div key={s.id} className="board-scene-badge" data-scene={s.id}>
            {s.scene.grid && <span className="sr-only">{ss.gridOf(s.name, kindOf(ss, s.scene.grid), perCell(s.scene.grid, host.lang))}</span>}
            {weathers.find((w) => w.id === s.id)?.weather && <span className="sr-only" data-testid="board-scene-weather-said">{weatherSaid(s.name, weathers.find((w) => w.id === s.id)?.weather ?? null)}</span>}
            <div className="board-scene-said">
              {mem.unread.has(s.id) && (
                <div className="board-fog-wait" role="status" data-testid="board-map-unread">
                  {ss.mapUnread}
                </div>
              )}
              {fogMaps.get(s.id)?.state === "missing" && (
                <div className="board-fog-wait" role="status" data-testid="board-fog-wait">
                  {fogScenes.find((f) => f.id === s.id)?.squares ? fogStrings(host.lang).waiting : fogStrings(host.lang).waitingOpen}
                </div>
              )}
              {!fogMaster && host.fogTiles && fogMapPending(fogMaps.get(s.id), fogScenes.find((f) => f.id === s.id) ?? { id: s.id, name: s.name, squares: null }) && (
                <div className="board-fog-wait" role="status" data-testid="board-fog-map-pending">
                  {fogStrings(host.lang).loading}
                </div>
              )}
              {s.drift !== "ok" &&
                (runs ? (
                  <button type="button" className="board-scene-needs" title={ss.drift[s.drift]} onClick={() => align.open(s.id, "drift")} data-testid="board-scene-needs">
                    {ss.needsAlign}
                  </button>
                ) : (
                  <span className="board-scene-needs" role="status" data-testid="board-scene-needs">
                    {ss.needsAlignReader}
                  </span>
                ))}
            </div>
          </div>
        ))}
      </div>
      <div className="sr-only" role="status" aria-live="polite" data-testid="board-fog-status">
        {fog.said} {missing} {vision.said}
      </div>
      {vision.layer}
      {fog.layer}
      {walls.layer}
      {playerDoors.layer}
      {tp.layer}
      {lt.layer}
      {so.layer}
      {align.layer}
      {offer}
    </Railed.Provider>
  ) : null;

  const shown = open ? scenes.find((s) => s.id === open.id) : undefined;
  // The players' annotations (ADR 0121 T10b): the switch and the clearing
  // are who runs the scene's (the game master, a co-game-master; the
  // folder's owner outside a table). The server judges every change anyway.
  // Token vision is the game master's (T12): at a table his alone, never a
  // co-game-master's; in a folder of this computer, its owner's.
  const sees = runs && (host.sight?.there() ? host.sight.master() : true);
  /** The scene is hidden whole from the players (its chip's menu). */
  const hiddenNow = (id: string): boolean => {
    const f = elsById.current.get(id);
    return f !== undefined && isHidden(f);
  };
  const annotationsOf = (s: Live): string[] => annotationsIn((api.current?.getSceneElements() ?? []) as unknown as El[], s.id, s.box);
  const clear = (s: Live): void => {
    const a = api.current;
    const ids = new Set(annotationsOf(s));
    if (!a || ids.size === 0) return;
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().map((e) => (ids.has(e.id) ? newElementWith(e, { isDeleted: true }) : e)),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    host.status(annotateStrings(host.lang).cleared(ids.size, s.name));
  };
  const dialog =
    open && shown ? (
      <SceneDialog
        key={`${open.id}-${open.grid ? "aligned" : "read"}`}
        ss={ss}
        lang={host.lang}
        name={shown.name}
        grid={open.grid ?? shown.scene.grid}
        drift={shown.drift}
        players={
          runs
            ? {
                as: annotateStrings(host.lang),
                on: annotates(shown.scene),
                count: annotationsOf(shown).length,
                onClear: () => {
                  setOpen(null);
                  clear(shown);
                },
              }
            : undefined
        }
        vision={
          sees
            ? {
                vs: visionStrings(host.lang),
                now: visionOf(shown.scene.rest),
                table: host.sight?.there() === true,
                bare: !hiddenNow(shown.id) && bareUnder(fog.play?.painted(shown.id) ?? null),
                noTable: host.noTable?.there()
                  ? {
                      // Once what was applied with it is in the room.
                      make: host.noTable.make() && (() => void applying.current.then(() => host.room?.settled?.()).then(() => host.noTable?.make()?.())),
                    }
                  : undefined,
              }
            : undefined
        }
        weather={runs ? { as, now: weatherOf(shown.scene.rest) } : undefined}
        light={runs ? { ls: lightStrings(host.lang), now: { darkness: darknessOf(shown.scene.rest), hues: huesOf(shown.scene.rest) } } : undefined}
        cursor={runs ? { ...cursorStrings(host.lang, finger()), on: cursorShown(shown.scene.rest) } : undefined}
        mapLock={runs && follow.lock && shown.map ? { label: mapFollowStrings(host.lang).mapLocked, hint: mapFollowStrings(host.lang).mapLockedHint, on: mapLocked(shown.scene) } : undefined}
        onClose={() => setOpen(null)}
        onAlign={() => {
          setOpen(null);
          align.open(shown.id, "bar");
        }}
        unmake={leaving(shown.scene.rest, fog.play?.painted(shown.id) ?? null, servedNow(), hiddenNow(shown.id))}
        onApply={(grid, annotate, sight, lockNow, weatherNow, lightNow, cursorNow, cover) => {
          setOpen(null);
          // Covered first, then vision goes: at no moment is it all shown.
          if (cover && !fog.cover(shown)) return host.status(fogStrings(host.lang).full);
          const scene0 = (cover ? liveOf(shown.id)?.scene : undefined) ?? shown.scene;
          const was = visionOf(shown.scene.rest);
          applying.current = (async () => {
            // A new scope merges the players' memories on the server first
            // (T12); refused, the scope stays as it was.
            let to = sight;
            if (sees && to && was && to.scope !== was.scope && host.sight?.there()) {
              if (!(await host.sight.scope(shown.id, to.scope))) {
                host.status(visionStrings(host.lang).scopeFailed);
                to = { ...to, scope: was.scope };
              }
            }
            const annotated = runs ? withAnnotate(scene0, annotate) : scene0;
            const seen = sees ? withVision(annotated, to) : annotated;
            const locked = lockNow === null ? seen : withMapLock(seen, lockNow);
            const skied = runs && weatherNow !== undefined ? withWeather(locked, weatherNow) : locked;
            const lit = runs && lightNow ? withHues(withDarkness(skied, lightNow.darkness), lightNow.hues) : skied;
            const scene = runs && cursorNow !== undefined ? withCursorShown(lit, cursorNow) : lit;
            const s = await anchored(shown, { ...scene, grid });
            // The map card's own lock in the same step (useMapFollow.ts).
            if (lockNow !== null && lockNow !== mapLocked(shown.scene)) follow.lock?.set(shown.id, lockNow, CaptureUpdateAction.EVENTUALLY);
            // Vision going on here is the quick switch's act: the party sees.
            const a = api.current;
            const given = sees && to && !was && a ? givePartySight(a, shown.box, grid, host.tokens?.playerEdits) : null;
            write(shown.id, withDrawn(s, shown.map !== null));
            if (given) sayHeld(host.status, host.noTable?.there() ? visionStrings(host.lang).noTableDone : sightSaid(visionStrings(host.lang), given, host.lang));
            else host.status(ss.sceneSaved);
          })();
        }}
        onFollow={() => {
          setOpen(null);
          followNow(shown);
        }}
        onKeep={() => {
          setOpen(null);
          void anchored(shown, shown.scene).then((s) => write(shown.id, s));
        }}
        onUnmake={(hide) => {
          setOpen(null);
          const a = api.current;
          if (!a) return;
          a.updateScene({
            elements: a.getSceneElementsIncludingDeleted().map((e) => {
              const node = e.id === shown.id ? nodeData(e as unknown as El) : null;
              if (!node) return e;
              const plain = withScene(node, null);
              return newElementWith(e, { customData: { ...(e.customData ?? {}), canvas: hide ? flagged(plain, { secret: true }) : plain } } as never);
            }),
            captureUpdate: CaptureUpdateAction.IMMEDIATELY,
          });
          sayHeld(host.status, (hide ? ss.sceneUnmadeHidden : ss.sceneUnmade)(shown.name));
        }}
      />
    ) : null;

  // The ruler, the walls, the fog and the scene's settings live on the
  // table's bar (playBar.tsx) and a phone's ⋯ sheet, not in the toolbar.
  return {
    tools,
    convert,
    ends,
    layer,
    dialog,
    verbs: {
      ruler: ruler ?? undefined,
      walls: walls.verb ?? undefined,
      fog: fog.verb ?? undefined,
      scene: runs && scenes.length > 0 ? { label: ss.sceneSettings, run: () => {
        const t = target();
        if (t) setOpen({ id: t.id });
      } } : undefined,
      wallsShown: walls.seen ? { label: ss.wallsShownVerb, on: walls.seen.on, toggle: walls.seen.toggle } : undefined,
      importMap: importVerb(api, host, runs, container),
    },
    under,
    any: scenes.length > 0,
    offer: setOffered,
    ground: <canvas className="board-scene-map" ref={mapCanvas} aria-hidden="true" data-testid="board-scene-map" />,
    canvasMaps,
    tokenFaces,
    play: { mapItems: mover.items, playerDoors: playerDoors.play, walls: walls.play, fog: fog.play, settings: (id: string) => setOpen({ id }), align: (id: string) => align.open(id, "bar"), mapLock: (id) => follow.lock?.of(id) ?? null, daylight: lt.daylight, weather: weatherOfScene, seeing: { viewing: vision.viewing, fogMode: vision.fogMode, sees: vision.sees, restart: vision.restart }, bar: (id) => ({ runs, ss, walls: walls.verb, seen: walls.seen, fog: fog.verb, ruler: canRule && measurable.some((m) => m.id === id) ? { on: ruling, toggle: toggleRuler } : null, tools: extraTools }) },
  };
}

function kindOf(ss: SceneStrings, g: Grid): string {
  return g.type === "square" ? ss.square : g.type === "hex-pointy" ? ss.hexPointy : ss.hexFlat;
}

/** What is drawn on a player's fogged map, again over its tiles (in the
 *  map's box, scaled to the view; a card's overlay is the same picture). */
/** Whether a player's scene map is drawn by this layer: its tiles, or its
 *  video at the scene's address. */
function shownAsMap(m: { state: string; video?: string }): boolean {
  return m.state === "ready" || (m.state === "video" && !!m.video);
}

function MapOver({ over, map, z }: { over: Overlay; map: { x: number; y: number }; z: number }): JSX.Element {
  return (
    <div className="board-fog-map-over" data-testid="board-fog-map-over">
      <div className="board-card-over" style={{ left: `${(over.x - map.x) * z}px`, top: `${(over.y - map.y) * z}px`, transform: `scale(${z})`, transformOrigin: "0 0" }} dangerouslySetInnerHTML={{ __html: over.svg }} />
    </div>
  );
}
