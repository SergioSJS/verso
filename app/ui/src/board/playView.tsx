// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Play (ADR 0121 item 13; the table's redesign, P0): a scene as the table,
// over the board in the same window — the board is Prepare, this is Play.
// Only game objects answer the pointer: a token (by its padded circle,
// playHit.ts), a door's button (the game master's), the empty map (pan).
// A click selects a token and shows its panel (the board's own,
// tokenPanel.tsx); a drag moves it without selecting first; a double click
// or Enter opens its sheet beside the table; Esc drops the selection and
// never leaves Play (Preparar, or "Ver o board", does). The layers, bottom
// to top and never moved by a selection: the map (the game master's
// picture, a player's masked tiles), the grid, the drawings and the
// players' annotations inside the scene (one picture, read-only,
// playDrawings.tsx), the fog (his only in fog mode, her squares), the tokens
// (his under the veil dimmed and said "under fog"), the walls and doors
// (his alone), the plates and the ring, then the bars and panels. The
// board's note cards in the scene lie between the fog's veil and the
// tokens, read-only (playNotes.tsx): a click opens one beside the table
// (2026-11-18); a player's window draws those its board holds (a note she
// may not read reaches her as a locked card, never drawn here). The window's own keys
// (⌘P, ⌘K…) still reach the app; ⌘Z is the board's undo for him. It draws only what the board's window holds — what
// the server served this viewer — so it never shows a player more than the
// board does; it writes nothing a board's edit could not.

import { type CSSProperties, type JSX, type KeyboardEvent, type PointerEvent as ReactPointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Cam, type PlayScene, ZOOM_MAX, ZOOM_MIN, keyCam, panBy, tokensIn, zoomAt } from "./play";
import { DOUBLE, DRAG_FROM, hitPlay } from "./playHit";
import { holdOn, keepIn } from "./playCam";
import { BAR_FORMS } from "./playBar";
import { type MoveStrings } from "./moveStrings";
import { dropAt } from "./tokenMove";
import { shownName, labelsOf, tokenNote } from "./token";
import { type PlayStrings } from "./playStrings";
import { type El } from "./model";
import { isHidden } from "./hidden";
import { coveredAt } from "./fog";
import { drawGrids, type ViewNow } from "./sceneDraw";
import { lightOf } from "./mapLight";
import { type GmVeil, drawFogs } from "./fogDraw";
import { fading } from "./visionDraw";
import { drawWallsSeen } from "./wallsDraw";
import { DoorButtons, doorsOf } from "./doorButtons";
import { FogMapTiles, fogMapUnknown, useFogMaps } from "./fogMapView";
import { fogStrings } from "./fogStrings";
import { contain, cutKey, drawCut, pictureCut } from "./pictureCut";
import { usePlayFog } from "./playFog";
import { soloScene, useSoloExplore } from "./useSolo";
import { explorePoints } from "./solo";
import { GhostMark, useSightDrag } from "./useVision";
import { visionStrings } from "./visionStrings";
import { MoveNotice } from "./moveNotice";
import { PlayBar } from "./playBar";
import { glideHud, type PlayTok, PlayPlates, PlayTokenWorld } from "./playTokens";
import { type PanelExtra } from "./tokenLayer";
import { applyHud } from "./tokenPanel";
import { typing } from "./tokenGuard";
import { type FogPlay } from "./useFog";
import { type WallsPlay } from "./useWalls";
import { ICO, BoardIcon } from "./tools";
import { VttButton } from "./vttUi";
import { type BoardHost } from "./types";
import { drawTeleports } from "./teleportDraw";
import { teleportStrings } from "./teleportStrings";
import { pointsOnBoard } from "./useTeleports";
import { cardAt, drawingsIn, notesIn } from "./playCards";
import { PlayNotes } from "./playNotes";
import { PlayDrawings } from "./playDrawings";
import { spaceHeld, wheelSense, wheelView } from "./boardNav";
import { type Sees, seenBy } from "./seeingAs";

export type PlayViewProps = {
  ps: PlayStrings;
  host: BoardHost;
  scenes: readonly PlayScene[];
  scene: PlayScene;
  elements: readonly El[];
  tick: number;
  /** The game master's window: hidden things are drawn (dimmed, and said). */
  master: boolean;
  cam: Cam | null;
  onSize: (w: number, h: number) => void;
  onCam: (c: Cam) => void;
  /** The viewer is dragging: a camera move the room asks for waits. */
  dragging: { current: boolean };
  onScene: (id: string) => void;
  /** A phone's window: the token's panel a sheet. */
  phone: boolean;
  /** The zoom: on the stage's corner (behind the bar's "Mais" when narrow). */
  zoom: { in: () => void; out: () => void; fit: () => void };
  /** The camera glided to a place (a token kept in view). */
  glide: (c: Cam) => void;
  /** This is the player window (T7b'): whose eyes it shows. */
  windowed?: string | undefined;
  moves?: {
    ms: MoveStrings;
    movable: (el: El) => boolean;
    /** `free`: Alt held, the game master's drop passes the walls. */
    moveTo: (id: string, x: number, y: number, free?: boolean) => void;
    step: (id: string, key: string, shift: boolean) => boolean;
    said: { text: string; n: number };
    placed: ReadonlyMap<string, { x: number; y: number }>;
    paused: boolean;
    onPause?: (() => void) | undefined;
  };
  /** The game master's (and a co-game-master's) doors and walls. */
  walls?: WallsPlay | null | undefined;
  /** The game master's quick fog. */
  fog?: FogPlay | null | undefined;
  /** Token vision drawn as the board draws it (the game master's sight views). */
  vision?: ((ctx: CanvasRenderingContext2D, v: ViewNow, dpr: number) => void) | undefined;
  /** The game master's token view (T12) as Jogar shows it: its chip
   *  ("Vendo como Bia · Ver tudo"), and whether one is shown. */
  seeing?: { chip: JSX.Element | null; viewing: boolean; again: () => void; sees?: Sees | null | undefined; veil?: (() => GmVeil) | undefined } | undefined;
  /** A selected token that left the scene is kept selected when the view
   *  follows it (her own token, or the one his view is "Seeing as"). */
  follows?: ((id: string) => boolean) | undefined;
  /** Fog mode on (the game master's, 2026-11-19): in solo play the party's
   *  explored squares are remembered and its teleport points found; what
   *  is drawn is token vision's (`vision`). */
  explore?: boolean | undefined;
  /** A token's panel, the board's own. */
  panelFor?: ((id: string, extra?: PanelExtra) => JSX.Element | null) | undefined;
  /** The selection told to the board (the game master's token view follows it). */
  onSelect?: ((id: string | null) => void) | undefined;
  /** The board's undo (false) and redo (true): ⌘Z in Jogar, for who runs the scene. */
  history?: ((redo: boolean) => void) | undefined;
  /** A table player with no token in this scene (the UX review of
   *  2026-11-19, I6): the line said on the stage, and its ways out. */
  alone?: { text: string; acts: { label: string; run: () => void; testId: string }[] } | undefined;
};

/** The longest a scene arrived at stays covered while its map comes. */
const ARRIVE_MS = 1500;

const coarse = (): boolean => typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

/** The help line, said once per viewer (this browser's memory; nothing
 *  depends on it). */
const HELP_KEY = "verso.play.help";
const helpSeen = (): boolean => {
  try {
    return localStorage.getItem(HELP_KEY) === "1";
  } catch {
    return false;
  }
};

export function PlayView(p: PlayViewProps): JSX.Element {
  const { ps, host, scene, elements, tick, master, cam, onSize, onCam, dragging, moves } = p;
  const [full, setFull] = useState(() => document.fullscreenElement !== null);
  useEffect(() => {
    const sync = (): void => setFull(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleFull = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fogCanvas = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLCanvasElement>(null);
  const size = useRef({ w: 0, h: 0 });
  const camRef = useRef(cam);
  camRef.current = cam;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  const [sel, setSelState] = useState<string | null>(null);
  const setSel = useCallback(
    (id: string | null): void => {
      setSelState(id);
      p.onSelect?.(id);
    },
    [p.onSelect],
  );
  const [help, setHelp] = useState(() => p.windowed === undefined && !helpSeen());

  useEffect(() => {
    root.current?.focus();
  }, []);

  // The token kept in view when the stage narrows (a sheet opened beside,
  // the gate's D14): the last opened, else none.
  const keep = useRef<string | null>(null);
  // The viewport's size, told up; the camera opens on the scene.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const read = (): void => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      const was = size.current;
      size.current = { w: r.width, h: r.height };
      onSize(r.width, r.height);
      const c = camRef.current;
      const t = keep.current ? toksRef.current.find((x) => x.el.id === keep.current) : undefined;
      if (c && t && was.w > 0 && (was.w !== r.width || was.h !== r.height)) {
        const to = keepIn(c, { x: t.at.left, y: t.at.top, width: t.at.width, height: t.at.height }, r.width, r.height);
        if (to) onCam(to);
      }
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [onSize]);

  const labels = useMemo(() => labelsOf(elements), [elements]);
  const pf = usePlayFog(scene, elements, host.lang);
  const vs = useMemo(() => visionStrings(host.lang), [host.lang]);
  const sightDrag = useSightDrag(host, pf.live && !master);
  const grab = useRef<{ id: string | null; door: { scene: string; wall: string } | null; card: string | null; x: number; y: number; on: boolean; pan: boolean; from?: Cam } | null>(null);
  const lastTap = useRef<{ id: string; at: number; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [light, setLight] = useState<number | null>(null);
  const mapFile = scene.map?.file ?? null;
  useEffect(() => {
    setLight(null);
    if (mapFile && host.exists(mapFile)) void lightOf(host.fileSrc(mapFile)).then(setLight);
  }, [mapFile, host]);
  const [landed, setLanded] = useState<{ id: string; x: number; y: number } | null>(null);
  useEffect(() => setLanded(null), [elements, moves?.said.n]);

  const fogScene = useMemo(() => ({ id: scene.id, name: scene.name, squares: pf.squares }), [scene.id, scene.name, pf.squares]);
  const fogMap = useFogMaps(host, [fogScene], master).get(scene.id);
  const tokens = useMemo(() => tokensIn(elements, scene), [elements, scene]);
  // Fog mode in solo play: the party's view, from the host (its explored
  // squares remembered, its teleport points, its ghosts). He still sees
  // every token: the players' fog is translucent to him; a token picked
  // shows only what it sees (`sees`, below).
  const soloOn = master && p.explore === true && soloScene(host, scene, elements, host.lang);
  const se = useSoloExplore(host, scene, elements, soloOn);
  const ghosts = soloOn ? se.ghosts : pf.ghosts;
  const painted = p.fog?.painted(scene.id) ?? null;
  // His token view ("Vendo como Bia"): only the tokens that token sees.
  const sees = master && p.seeing?.viewing ? (p.seeing.sees ?? null) : null;

  // A scene arrived at (a teleport, a call, the scene picked) is shown in
  // one frame: its map, its sight and the camera together (the UX review
  // of 2026-11-19, I5: a frame of a sight disc with no map under it).
  // Until its map picture is drawn (or its tiles' coarse level is here)
  // and the sight this viewer is shown of it has come, a curtain of the
  // stage's own colour covers the stage, and goes in a short fade; never
  // more than ARRIVE_MS, so a picture that fails never hides the scene.
  const mapSrc = scene.map && host.exists(scene.map.file) ? host.fileSrc(scene.map.file) : null;
  const mapImg = useRef<HTMLImageElement>(null);
  const [mapDone, setMapDone] = useState<string | null>(null);
  // The tiles' answer counts only for the squares it was given: her sight
  // decoded changes them, and a tile kept as "not served" under the
  // squares before is asked again (the real table of 2026-11-19: a frame of
  // her sight with no tiles under it).
  const [tilesDone, setTilesDone] = useState<{ scene: string; squares: Uint8Array | null; ready: boolean } | null>(null);
  // (Her decoded squares, kept by identity until the next decode; the
  // squares' record around them is made again at every render.)
  const tilesFor = pf.squares?.covered ?? null;
  const onTiles = useCallback((ready: boolean): void => setTilesDone({ scene: scene.id, squares: tilesFor, ready }), [scene.id, tilesFor]);
  useLayoutEffect(() => {
    const i = mapImg.current;
    if (mapSrc && i && i.complete && i.naturalWidth > 0) setMapDone(mapSrc);
  }, [mapSrc]);
  const mapReady = mapSrc !== null ? mapDone === mapSrc : fogMap?.state === "ready" ? tilesDone?.scene === scene.id && tilesDone.squares === tilesFor && tilesDone.ready : true;
  const sightReady = pf.ready && (!soloOn || se.scene === scene.id) && (!sees || (sees.scene === scene.id && sees.cols > 0));
  const [arrived, setArrived] = useState<string | null>(null);
  const ready = mapReady && sightReady;
  useLayoutEffect(() => {
    if (ready) setArrived(scene.id);
  }, [ready, scene.id]);
  useEffect(() => {
    if (arrived === scene.id) return;
    const t = window.setTimeout(() => setArrived(scene.id), ARRIVE_MS);
    return () => window.clearTimeout(t);
  }, [arrived, scene.id]);
  const covered = arrived !== scene.id;
  // What this viewer sees of the tokens, where, and in what state.
  const toks: PlayTok[] = useMemo(
    () =>
      tokens
        .filter((t) => master || !isHidden(t.el))
        .flatMap(({ el, node }) => {
          const d = drag?.id === el.id ? drag : null;
          const l = landed?.id === el.id ? landed : (moves?.placed.get(el.id) ?? null);
          const base = moves?.placed.get(el.id) ?? el;
          const at = { left: l && !d ? l.x : base.x + (d?.dx ?? 0), top: l && !d ? l.y : base.y + (d?.dy ?? 0), width: el.width, height: el.height };
          const name = labels.own.get(el.id) || shownName(node);
          const fogged = master && painted !== null && coveredAt(painted, at.left + at.width / 2 - scene.box.x, at.top + at.height / 2 - scene.box.y);
          const hidden = isHidden(el);
          if (sees && !seenBy(sees, { id: el.id, hidden, at })) return [];
          return [{ el, node, at, name, label: labels.own.get(el.id) ?? "", hidden, mine: moves?.movable(el) ?? false, fogged, dragged: d !== null, selected: sel === el.id, shared: labels.shared.has(el.id) }];
        }),
    [tokens, master, drag, landed, moves, labels, painted, scene.box, sel, sees],
  );
  const toksRef = useRef(toks);
  toksRef.current = toks;
  // The board's note cards in the scene: the game master's all; a player's
  // those her board holds, never a hidden one; the player window's too.
  const cards = useMemo(() => notesIn(elements, scene).filter((c) => master || !isHidden(c.el)), [master, elements, scene]);
  // The drawings and annotations inside the scene; a hidden one his alone,
  // and not in his token view (it sees what that token sees).
  const drawn = useMemo(() => drawingsIn(elements, scene, master && !sees), [elements, scene, master, sees]);
  const split = drawn.length > 0;
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  const cardHit = (x: number, y: number): string | null => {
    // The player window opens nothing (there is no pane beside it).
    if (p.windowed !== undefined) return null;
    const id = cardAt(cardsRef.current.map((c) => ({ id: c.el.id, x: c.el.x, y: c.el.y, width: c.el.width, height: c.el.height })), x, y);
    return id === null ? null : (cardsRef.current.find((c) => c.el.id === id)?.file ?? null);
  };
  // A selection that left (the token gone, hidden, out of the scene) goes,
  // unless the view follows it to its new scene (a teleport, item 21).
  const followsRef = useRef(p.follows);
  followsRef.current = p.follows;
  useEffect(() => {
    if (sel && !toks.some((t) => t.el.id === sel) && !(followsRef.current?.(sel) ?? false)) setSel(null);
  }, [toks, sel, setSel]);

  // The door buttons follow the camera (they are placed in screen pixels).
  const watchers = useRef(new Set<(v: ViewNow) => void>());
  const viewNow = (): ViewNow | null => (cam && size.current.w > 0 ? { ...cam, width: size.current.w, height: size.current.h } : null);
  const watch = useCallback((cb: (v: ViewNow) => void) => {
    watchers.current.add(cb);
    const c = camRef.current;
    if (c && size.current.w > 0) cb({ ...c, width: size.current.w, height: size.current.h });
    return () => {
      watchers.current.delete(cb);
    };
  }, []);
  const wallsOn = p.walls?.seen.on === true;
  // The teleport points (ADR 0121 item 21, T14): drawn under the tokens
  // (never answering the pointer: tokens win); a player is drawn only those
  // she was served, as discs.
  const tpPoints = useMemo(() => pointsOnBoard(elements, p.scenes, host.lang), [elements, p.scenes, host.lang]);
  // Solo Explorar: the party is the player, drawn the points a player is
  // served — shown, and on a square in sight or explored (gate B2).
  const tpDrawn = useMemo(() => (soloOn ? (se.squares ? explorePoints(tpPoints, scene.id, se.squares) : []) : tpPoints), [soloOn, se.squares, tpPoints, scene.id]);
  const tpHere = tpDrawn.filter((x) => x.scene === scene.id && ((master && !soloOn) || x.shown)).length;
  const wallScenes = useMemo(() => (p.walls ? p.walls.scenes.filter((s) => s.id === scene.id) : []), [p.walls, scene.id]);

  // The canvases, drawn for the camera now, in the same commit as every
  // layer the camera places (the map, the tiles, the tokens, the cards, the
  // plates, the doors): before the page is painted, never a frame after
  // (the maintainer's report of 2026-11-18: zoomed in by a door, the map
  // and the walls drifted apart while the canvases waited for the next
  // frame). Under the tokens the grid, the fog and token vision; over them
  // the walls. A fade of the sight (`visionDraw.ts`) draws again each frame
  // while it lasts.
  const drawNow = useRef<() => void>(() => undefined);
  const again = useRef(0);
  useLayoutEffect(() => {
    drawNow.current = () => {
      const t0 = performance.now();
      const v = viewNow();
      if (!v) return;
      for (const cb of watchers.current) cb(v);
      const dpr = window.devicePixelRatio || 1;
      for (const c of [canvas.current, fogCanvas.current, top.current]) {
        if (!c) continue;
        const pw = Math.round(v.width * dpr);
        const ph = Math.round(v.height * dpr);
        if (c.width !== pw || c.height !== ph) {
          c.width = pw;
          c.height = ph;
        }
      }
      const ctx = canvas.current?.getContext("2d");
      // With drawings in the scene the fog is a canvas of its own, over them.
      const fctx = split ? fogCanvas.current?.getContext("2d") : ctx;
      if (fctx && fctx !== ctx) fctx.clearRect(0, 0, fctx.canvas.width, fctx.canvas.height);
      if (ctx && fctx) {
        drawGrids(ctx, scene.grid ? [{ box: scene.box, grid: scene.grid, holes: [], light: light ?? (host.dark() ? 0.02 : 0.9) }] : [], v, dpr);
        // A player's points under her fog; the game master's over his veil.
        // (Solo Explorar draws them as a player is: under the fog, served.)
        if (!master || soloOn) ctx.canvas.dataset["teleports"] = String(drawTeleports(ctx, tpDrawn, v, dpr, { master: false, only: scene.id }));
        // A token view draws its own squares (his painted fog among them);
        // the players' fog of a scene with vision is token vision's too.
        const fogNow = pf.drawn;
        if (fogNow && !p.seeing?.viewing) drawFogs(fctx, [fogNow], v, dpr, p.seeing?.veil?.());
        p.vision?.(fctx, v, dpr);
        if (master && !soloOn) ctx.canvas.dataset["teleports"] = String(drawTeleports(fctx, tpDrawn, v, dpr, { master, only: scene.id, cell: () => scene.grid?.size }));
      }
      const tctx = top.current?.getContext("2d");
      if (tctx) {
        tctx.clearRect(0, 0, tctx.canvas.width, tctx.canvas.height);
        if (wallsOn && wallScenes.length > 0) drawWallsSeen(tctx, wallScenes, v, dpr);
      }
      // What a frame costs, for a test that asks (never read by the app).
      if (canvas.current) {
        canvas.current.dataset["drawMs"] = (performance.now() - t0).toFixed(2);
        canvas.current.dataset["fading"] = fading() ? "1" : "0";
      }
      if (fading() && !again.current)
        again.current = window.requestAnimationFrame(() => {
          again.current = 0;
          drawNow.current();
        });
    };
    drawNow.current();
  }, [cam, scene, size.current.w, size.current.h, pf.drawn, se.drawn, soloOn, light, wallsOn, wallScenes, p.vision, p.seeing?.viewing, p.seeing?.veil, tick, tpDrawn, master, split]);
  useEffect(
    () => () => {
      if (again.current) window.cancelAnimationFrame(again.current);
      again.current = 0;
    },
    [],
  );

  const move = (next: Cam): void => onCam(next);
  const { w, h } = size.current;

  // The map's picture, drawn for the camera now: only the part on the
  // stage, into a canvas that size, from the picture's own pixels
  // (pictureCut.ts). Laid out whole at the size seen, the real app's web
  // view painted it wrong past about 1500 % (part unpainted, the rest off
  // its walls; the triage of 2026-11-19). In the same commit as the grid's
  // canvases, before the page is painted.
  const mapView = useRef<HTMLCanvasElement>(null);
  const mapDrawn = useRef("");
  const mapBox = scene.map?.box;
  useLayoutEffect(() => {
    const c = mapView.current;
    if (!c) return;
    const img = mapImg.current;
    const natural = img && img.complete && mapDone === mapSrc ? { w: img.naturalWidth, h: img.naturalHeight } : { w: 0, h: 0 };
    const cut =
      cam && mapBox && natural.w > 0 && w > 0
        ? pictureCut(contain({ x: (mapBox.x + cam.scrollX) * cam.zoom, y: (mapBox.y + cam.scrollY) * cam.zoom, w: mapBox.width * cam.zoom, h: mapBox.height * cam.zoom }, natural), { x: 0, y: 0, w, h }, natural, window.devicePixelRatio || 1)
        : null;
    const key = cut && img ? `${img.currentSrc || img.src}|${cutKey(cut)}` : "";
    if (key === mapDrawn.current) return;
    mapDrawn.current = key;
    c.dataset["drawMs"] = drawCut(c, img, cut).toFixed(2);
    c.dataset["cut"] = cut ? `${cut.sx.toFixed(1)},${cut.sy.toFixed(1)},${cut.sw.toFixed(1)},${cut.sh.toFixed(1)}` : "";
  }, [cam, w, h, mapDone, mapSrc, mapBox?.x, mapBox?.y, mapBox?.width, mapBox?.height]);
  const fit = p.zoom.fit;

  // The sheet beside the table: the panel goes (the narrowed stage would
  // leave it over nothing) and the token is kept in view.
  const openSheet = (id: string): void => {
    const t = toksRef.current.find((x) => x.el.id === id);
    const note = t ? tokenNote(t.node) : null;
    if (note && host.exists(note)) {
      keep.current = id;
      setSel(null);
      host.openFile(note, true);
    }
  };
  // A note's card: its note beside the table; Jogar stays.
  const openNote = useCallback(
    (file: string): void => {
      if (!host.exists(file)) return;
      setSel(null);
      host.openFile(file, true);
    },
    [host, setSel],
  );
  // A refused move's line goes when a drag starts or a move is accepted (D11).
  const [hush, setHush] = useState(0);

  // Esc lets the selected token go wherever the focus went (the gate of
  // 2026-11-19 (d): after a click on the window's tab strip, Esc reached
  // nothing of Jogar's and the token stayed boxed). Inside Jogar, `onKey`.
  useEffect(() => {
    if (!sel) return;
    const esc = (e: globalThis.KeyboardEvent): void => {
      if (e.key !== "Escape" || e.defaultPrevented || typing(e.target)) return;
      const t = e.target;
      if (t instanceof Element && t !== document.body && (root.current?.contains(t) || t.closest('[role="dialog"], [role="alertdialog"], [role="menu"]'))) return;
      setSel(null);
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [sel, setSel]);

  const onKey = (e: KeyboardEvent): void => {
    e.stopPropagation();
    if (e.key === "Escape") {
      // The tool first (none in P0), then the selection; Play itself stays.
      if (sel) {
        e.preventDefault();
        setSel(null);
        stage.current?.focus({ preventScroll: true });
      }
      return;
    }
    if ((e.key === "f" || e.key === "F") && p.windowed !== undefined && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      toggleFull();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) {
      // ⌘Z and ⇧⌘Z (⌘Y): the board's history, for who runs the scene (a
      // token just added here taken back, without leaving Jogar).
      const k = e.key.toLowerCase();
      if (master && p.history && (e.ctrlKey || e.metaKey) && !e.altKey && !typing(e.target) && (k === "z" || k === "y")) {
        e.preventDefault();
        p.history(k === "y" || e.shiftKey);
        return;
      }
      // The window's own keys (⌘K, ⌘N, ⌘O…): Jogar keeps them from the
      // board under it, never from the app.
      host.appKey(e.nativeEvent);
      return;
    }
    // A selected token this viewer moves: the arrows and W A S D move it one
    // cell, wherever the focus is in Play (the stage after a click, the
    // HUD's buttons), never while a field types (the maintainer's test of
    // 2026-11-18: after a click they moved the map, or nothing).
    if (sel && moves && !typing(e.target) && toksRef.current.find((t) => t.el.id === sel)?.mine && moves.step(sel, e.key, e.shiftKey)) {
      setHush((n) => n + 1);
      e.preventDefault();
      return;
    }
    const c = camRef.current;
    if (!c) return;
    if (e.key === "0") {
      e.preventDefault();
      fit();
      return;
    }
    // Else the arrows move the map, while the stage itself has the focus.
    if (e.target !== stage.current) return;
    const next = keyCam(c, e.key, e.shiftKey, size.current.w, size.current.h);
    if (next) {
      e.preventDefault();
      move(next);
    }
  };
  const tokenKey = (e: KeyboardEvent<HTMLDivElement>, id: string): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      openSheet(id);
      return;
    }
    if (e.key === "Escape") return;
    if (moves && toksRef.current.find((t) => t.el.id === id)?.mine && moves.step(id, e.key, e.shiftKey)) {
      setHush((n) => n + 1);
      e.preventDefault();
      e.stopPropagation();
    }
  };

  // The stage's pointer: a token by its padded circle, else the map.
  const boardAt = (e: { clientX: number; clientY: number }): { x: number; y: number } | null => {
    const c = camRef.current;
    const r = stage.current?.getBoundingClientRect();
    if (!c || !r) return null;
    return { x: (e.clientX - r.left) / c.zoom - c.scrollX, y: (e.clientY - r.top) / c.zoom - c.scrollY };
  };
  const down = (e: ReactPointerEvent<HTMLDivElement>): void => {
    // The middle button pans; so does any press while Space is held, over a
    // token too (2026-11-18: Space and a drag panned only off the scene).
    const panOnly = (e.button === 1 && e.pointerType === "mouse") || (e.button === 0 && spaceHeld());
    if (e.button !== 0 && !panOnly && e.pointerType === "mouse") return;
    if (panOnly) e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragging.current = true;
    stage.current?.focus({ preventScroll: true });
    setHelp(false);
    if (pointers.current.size === 2) {
      grab.current = null;
      setDrag(null);
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y);
      return;
    }
    if (panOnly) {
      // From where the press began: a move the browser never sent is not lost.
      grab.current = { id: null, door: null, card: null, x: e.clientX, y: e.clientY, on: false, pan: true, ...(camRef.current ? { from: camRef.current } : {}) };
      return;
    }
    const c = camRef.current;
    const at = boardAt(e);
    // A token first, then a door (the game master's), else the map (D1).
    const doors = wallsOn ? doorsOf(wallScenes).map((d) => ({ scene: d.s.id, wall: d.w.id, x: d.x, y: d.y })) : [];
    const hit = c && at ? hitPlay(toksRef.current.map((t) => ({ id: t.el.id, x: t.at.left, y: t.at.top, width: t.at.width, height: t.at.height })), doors, at.x, at.y, c.zoom, e.pointerType === "touch" || coarse()) : null;
    // Then a note's card (who runs the scene), never dragged: a press there pans.
    const card = !hit && at ? cardHit(at.x, at.y) : null;
    grab.current = { id: hit && "token" in hit ? hit.token : null, door: hit && "door" in hit ? hit.door : null, card, x: e.clientX, y: e.clientY, on: false, pan: false };
  };
  const moved = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const was = pointers.current.get(e.pointerId);
    const c = camRef.current;
    if (!was && c && cardsRef.current.length > 0 && e.pointerType === "mouse") {
      // Over a note's card the pointer says it opens.
      const at = boardAt(e);
      const over = at ? cardHit(at.x, at.y) !== null : false;
      if (over !== (e.currentTarget.dataset["over"] === "note")) {
        if (over) e.currentTarget.dataset["over"] = "note";
        else delete e.currentTarget.dataset["over"];
      }
    }
    if (!was || !c) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    const rect = e.currentTarget.getBoundingClientRect();
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 0) move(zoomAt(c, d / pinch.current, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top));
      pinch.current = d;
      return;
    }
    const g = grab.current;
    if (!g) return;
    if (g.from) {
      g.on = true;
      move(panBy(g.from, now.x - g.x, now.y - g.y));
      return;
    }
    if (!g.on && Math.hypot(now.x - g.x, now.y - g.y) < DRAG_FROM) return;
    const tok = g.id ? toksRef.current.find((t) => t.el.id === g.id) : undefined;
    // A token this viewer moves is dragged; anything else pans the map.
    if (tok?.mine && moves && !g.pan) {
      if (!g.on) setHush((n) => n + 1);
      g.on = true;
      const d = { id: tok.el.id, dx: (now.x - g.x) / c.zoom, dy: (now.y - g.y) / c.zoom };
      setDrag(d);
      const from = moves.placed.get(tok.el.id) ?? tok.el;
      const to = dropAt({ x: from.x + d.dx, y: from.y + d.dy, width: tok.el.width, height: tok.el.height }, scene);
      sightDrag.feed(tok.el.id, to.x, to.y);
      return;
    }
    g.on = true;
    g.pan = true;
    move(panBy(c, now.x - was.x, now.y - was.y));
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>): void => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) dragging.current = false;
    const g = grab.current;
    grab.current = null;
    if (!g || pointers.current.size > 0) return;
    if (g.on && !g.pan && g.id && drag && moves) {
      sightDrag.end();
      const tok = toksRef.current.find((t) => t.el.id === g.id);
      setDrag(null);
      if (!tok) return;
      const from = moves.placed.get(tok.el.id) ?? tok.el;
      const to = dropAt({ x: from.x + drag.dx, y: from.y + drag.dy, width: tok.el.width, height: tok.el.height }, scene);
      setLanded({ id: tok.el.id, ...to });
      moves.moveTo(tok.el.id, to.x, to.y, e.altKey);
      // A player's token dropped near the stage's edge brings the camera (D10).
      const c = camRef.current;
      if (!master && c) {
        keep.current = tok.el.id;
        const next = keepIn(c, { x: to.x, y: to.y, width: tok.el.width, height: tok.el.height }, size.current.w, size.current.h);
        // Held on the scene: no band of the board's paper beside it.
        if (next) p.glide(holdOn(next, scene.box, size.current.w, size.current.h));
      }
      return;
    }
    setDrag(null);
    // A drag, or a press that only pans (Space, the middle button), selects nothing.
    if (g.on || g.pan) return;
    // A click: a token is selected (a second one soon after opens its
    // sheet beside the table); the empty map lets go of the selection.
    if (!g.id) {
      if (g.door && p.walls) p.walls.flip(g.door.scene, g.door.wall);
      else if (g.card) openNote(g.card);
      else setSel(null);
      return;
    }
    const t = performance.now();
    const last = lastTap.current;
    if (last && last.id === g.id && t - last.at < DOUBLE.ms && Math.hypot(e.clientX - last.x, e.clientY - last.y) < DOUBLE.px) {
      lastTap.current = null;
      openSheet(g.id);
      return;
    }
    lastTap.current = { id: g.id, at: t, x: e.clientX, y: e.clientY };
    setSel(g.id);
    // A click on a token shows its view again, also after "Ver tudo".
    p.seeing?.again();
  };
  const cancel = (e: ReactPointerEvent<HTMLDivElement>): void => {
    pointers.current.delete(e.pointerId);
    sightDrag.end();
    grab.current = null;
    pinch.current = null;
    if (pointers.current.size === 0) dragging.current = false;
    setDrag(null);
  };
  // A wheel zooms about the pointer (a listener of its own: React's is passive).
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent): void => {
      if (!camRef.current) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const [px, py] = [e.clientX - r.left, e.clientY - r.top];
      // What a wheel does, and who turns it, the board's tools' own
      // (boardNav.ts `wheelView`, `wheelSense`). A gesture's first events
      // may wait for the system's answer, then come one after another
      // before a render: each from the one before.
      wheelSense.sense(e, (pad, named) => {
        const c = camRef.current;
        if (!c) return;
        const next = wheelView(c, e, px, py, ZOOM_MIN, ZOOM_MAX, pad, named);
        camRef.current = next;
        onCam(next);
      });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    // Safari's trackpad pinch comes as gesture events, not as a wheel: they
    // zoom the stage, and never reach the board's own listener on the
    // document (it zoomed the hidden board instead; the maintainer's report
    // of 2026-11-18).
    let from: { cam: Cam; x: number; y: number } | null = null;
    type Gesture = Event & { scale?: number; clientX?: number; clientY?: number };
    const gStart = (e: Event): void => {
      e.preventDefault();
      e.stopPropagation();
      const c = camRef.current;
      const g = e as Gesture;
      const r = el.getBoundingClientRect();
      from = c ? { cam: c, x: (g.clientX ?? r.left + r.width / 2) - r.left, y: (g.clientY ?? r.top + r.height / 2) - r.top } : null;
    };
    const gChange = (e: Event): void => {
      e.preventDefault();
      e.stopPropagation();
      const s = (e as Gesture).scale;
      if (from && typeof s === "number" && s > 0) onCam(zoomAt(from.cam, s, from.x, from.y));
    };
    const gEnd = (e: Event): void => {
      e.preventDefault();
      e.stopPropagation();
      from = null;
    };
    el.addEventListener("gesturestart", gStart);
    el.addEventListener("gesturechange", gChange);
    el.addEventListener("gestureend", gEnd);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("gesturestart", gStart);
      el.removeEventListener("gesturechange", gChange);
      el.removeEventListener("gestureend", gEnd);
    };
  }, [onCam]);

  /** A box of the board in the stage's pixels, for the camera now. */
  const onStage = (b: { x: number; y: number; width: number; height: number }): CSSProperties =>
    cam ? { left: (b.x + cam.scrollX) * cam.zoom, top: (b.y + cam.scrollY) * cam.zoom, width: b.width * cam.zoom, height: b.height * cam.zoom } : {};
  const world = cam ? ({ transform: `translate(${cam.scrollX * cam.zoom}px, ${cam.scrollY * cam.zoom}px) scale(${cam.zoom})`, "--world-zoom": cam.zoom } as CSSProperties) : { visibility: "hidden" as const };
  const selTok = sel ? toks.find((t) => t.el.id === sel) : undefined;
  // The HUD round the selected token (a strip at the foot where it does not fit).
  const hud = useRef<HTMLElement | null>(null);
  const selRef = useRef(selTok);
  selRef.current = selTok;
  const placeHudNow = useCallback((): void => {
    const t = selRef.current;
    const c = camRef.current;
    if (!t || !c) return;
    const on = (a: { left: number; top: number; width: number; height: number }) => ({ left: (a.left + c.scrollX) * c.zoom, top: (a.top + c.scrollY) * c.zoom, width: a.width * c.zoom, height: a.height * c.zoom });
    // The other tokens: the HUD never lies over one (the gate of 2026-11-19).
    const others = toksRef.current.filter((o) => o.el.id !== t.el.id).map((o) => on(o.at));
    applyHud(hud.current, on(t.at), size.current.w, size.current.h, others);
  }, []);
  useLayoutEffect(placeHudNow, [cam, selTok?.at.left, selTok?.at.top, selTok?.at.width, selTok?.at.height, w, h, placeHudNow]);
  // Placed round where the token is, the HUD moves with its glide, as its
  // ring and plate do (playTokens.tsx `glideHud`): followed again when the
  // token or the HUD's element changes.
  const hudGlide = useRef<{ id: string; el: HTMLElement; stop: () => void } | null>(null);
  useLayoutEffect(() => {
    const id = selTok?.el.id;
    const el = hud.current;
    const was = hudGlide.current;
    if (was && was.id === id && was.el === el) return;
    was?.stop();
    hudGlide.current = id && el ? { id, el, stop: glideHud(id, el) } : null;
  });
  useEffect(() => () => hudGlide.current?.stop(), []);
  const letGo = (): void => {
    setSel(null);
    stage.current?.focus({ preventScroll: true });
  };
  // Its HUD waits with the scene it arrived in (it stood over the cover).
  const panel = selTok && p.panelFor && !covered ? p.panelFor(selTok.el.id, { aside: true, onClose: letGo, className: "is-play", panelRef: (e) => void (hud.current = e), place: placeHudNow }) : null;
  const shownCount = toks.length;
  return (
    <div className={`board-play${master ? "" : " is-player"}${p.phone ? " is-phone" : ""}`} ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label={ps.title(scene.name)} data-testid="board-play" data-scene={scene.id} data-mode="play" onKeyDown={onKey}>
      {p.windowed !== undefined && (
        <PlayBar ps={ps} mode="play" title={ps.title(scene.name)} scenes={p.scenes} scene={scene.id} onScene={p.onScene} testId="board-play-bar" windowed={p.windowed} zoom={p.zoom} full={{ on: full, toggle: toggleFull }} />
      )}
      <div
        className="board-play-stage"
        ref={stage}
        tabIndex={0}
        role="group"
        aria-label={ps.stage}
        data-testid="board-play-stage"
        data-zoom={cam ? cam.zoom.toFixed(4) : undefined}
        data-scroll={cam ? `${cam.scrollX.toFixed(2)},${cam.scrollY.toFixed(2)}` : undefined}
        onPointerDown={down}
        onPointerMove={moved}
        onPointerUp={up}
        onPointerCancel={cancel}
        // A card or a token focused off the view would scroll the stage under
        // the camera: the camera alone moves it.
        onScroll={(e) => {
          e.currentTarget.scrollLeft = 0;
          e.currentTarget.scrollTop = 0;
        }}
      >
        {/* The map and its tiles placed in the stage's own pixels, not scaled
            by a transform: WebKit paints a scaled layer once and stretches
            it (blurred, and off the canvases by its own rounding at a high
            zoom); laid out at the size seen, the picture is drawn from its
            full pixels at every zoom. */}
        <div className="board-play-world board-play-under" style={cam ? undefined : { visibility: "hidden" }}>
          {scene.map && host.exists(scene.map.file) ? (
            <>
              {/* Kept for its loading, never painted: the canvas beside it
                  draws the part in view (`mapView`). Decoded before it is
                  said drawn, so no frame of a pan decodes it. */}
              <img
                ref={mapImg}
                className="board-play-map"
                src={host.fileSrc(scene.map.file)}
                alt=""
                draggable={false}
                decoding="async"
                style={{ ...onStage(scene.map.box), visibility: "hidden" }}
                data-testid="board-play-map"
                onLoad={(e) => {
                  const i = e.currentTarget;
                  const src = i.getAttribute("src");
                  void i
                    .decode()
                    .catch(() => undefined)
                    .then(() => setMapDone(src));
                }}
                onError={(e) => setMapDone(e.currentTarget.getAttribute("src"))}
              />
              <canvas ref={mapView} className="board-play-map-view" aria-hidden="true" data-testid="board-play-map-view" style={{ position: "absolute", display: "none" }} />
            </>
          ) : fogMap?.state === "ready" && cam && cam.zoom > 0 ? (
            <div className="board-fog-map-slot" style={onStage({ x: fogMap.x, y: fogMap.y, width: fogMap.w, height: fogMap.h })}>
              <FogMapTiles host={host} map={fogMap} scene={fogScene} view={[-cam.scrollX, -cam.scrollY, -cam.scrollX + w / cam.zoom, -cam.scrollY + h / cam.zoom]} scale={cam.zoom * (window.devicePixelRatio || 1)} label={fogStrings(host.lang).mapOf(scene.name)} onReady={onTiles} />
            </div>
          ) : (
            <div className="board-play-blank" style={onStage(scene.box)} />
          )}
        </div>
        <canvas className="board-play-grid" ref={canvas} aria-hidden="true" data-testid="board-play-grid" />
        <PlayDrawings els={drawn} dark={host.dark()} world={world} />
        {split && <canvas className="board-play-grid board-play-fog" ref={fogCanvas} aria-hidden="true" data-testid="board-play-fog" />}
        {cards.length > 0 && (
          <div className="board-play-world board-play-notes" style={world} data-testid="board-play-notes">
            <PlayNotes cards={cards} host={host} tick={tick} ps={ps} onOpen={openNote} />
          </div>
        )}
        {/* A token held (dragged) is drawn over the walls and the doors (the gate of 2026-11-19 (d)), sceneplay.css. */}
        <div className={`board-play-world${toks.some((t) => t.dragged) ? " is-holding" : ""}`} style={world}>
          <PlayTokenWorld toks={toks} host={host} tick={tick} ps={ps} moveLabel={(n) => moves?.ms.moveToken(n) ?? n} paused={moves?.paused === true && !master} onFocus={(id) => setSel(id)} onKey={tokenKey} said={moves?.said.n} />
          {ghosts.map((g) => (
            <GhostMark key={g.id} g={g} host={host} vs={vs} style={{ left: scene.box.x + g.x, top: scene.box.y + g.y, width: g.w, height: g.h }} />
          ))}
        </div>
        {p.walls && <canvas className="board-play-grid board-play-walls" ref={top} aria-hidden="true" />}
        {cam && <PlayPlates toks={toks} cam={cam} host={host} tick={tick} ps={ps} />}
        {p.walls && wallsOn && wallScenes.length > 0 && <DoorButtons ws={p.walls.ws} scenes={wallScenes} watch={watch} onToggle={p.walls.flip} />}
        <div className={`board-play-curtain${covered ? " is-on" : ""}`} aria-hidden="true" data-testid="board-play-curtain" data-map={mapReady ? "1" : "0"} data-sight={sightReady ? "1" : "0"} />
        {p.alone && (
          <div className="board-play-alone" role="status" data-testid="board-play-alone" onPointerDown={(e) => e.stopPropagation()}>
            <p>{p.alone.text}</p>
            <span className="board-play-alone-acts">
              {p.alone.acts.map((a) => (
                <button key={a.testId} type="button" onClick={a.run} data-testid={a.testId}>
                  {a.label}
                </button>
              ))}
            </span>
          </div>
        )}
        {w >= BAR_FORMS.icons && (
          <div className="board-play-zoom" role="group" aria-label={ps.zoomGroup} onPointerDown={(e) => e.stopPropagation()}>
            <VttButton icon="zoomIn" label={ps.zoomIn} compact onClick={p.zoom.in} testId="board-play-in" />
            <VttButton icon="zoomOut" label={ps.zoomOut} compact onClick={p.zoom.out} testId="board-play-out" />
            <VttButton icon="maximize" label={ps.fit} compact onClick={p.zoom.fit} testId="board-play-fit" />
          </div>
        )}
      </div>
      {p.seeing?.chip && <div className="board-play-vision">{p.seeing.chip}</div>}
      {panel}
      {/* With no token of hers here, the line about hers says what to do instead. */}
      {help && !p.alone && (
        <p className="board-play-help" role="note" data-testid="board-play-help">
          <span>{master ? ps.helpMaster : ps.help}</span>
          <button
            type="button"
            onClick={() => {
              setHelp(false);
              try {
                localStorage.setItem(HELP_KEY, "1");
              } catch {
                // Not kept here: said again next time.
              }
            }}
          >
            {ps.dismissHelp}
          </button>
        </p>
      )}
      {!scene.map && fogMap?.state !== "ready" && (drawn.length === 0 || fogMap?.state === "missing" || fogMapUnknown(fogMap)) && (
        <p className="board-play-note" role="status">
          {fogMapUnknown(fogMap) ? ps.mapUnavailable : fogMap?.state === "missing" ? ps.mapPreparing : ps.noMap}
        </p>
      )}
      {moves?.paused && (
        <p className="board-play-paused" data-testid="board-play-paused">
          <BoardIcon d={ICO.pause} />
          <span>{master ? moves.ms.pausedBannerMaster : moves.ms.pausedBanner}</span>
        </p>
      )}
      {moves && (
        <>
          <p className="sr-only" id="board-play-move-help">
            {moves.ms.moveHelp}
          </p>
          <MoveNotice said={moves.said} ms={moves.ms} testId="board-play-move-said" hush={hush} />
        </>
      )}
      <p className="sr-only" data-testid="board-play-teleports">
        {teleportStrings(host.lang).pointsIn(tpHere, scene.name)}
      </p>
      <p className="sr-only" role="status" aria-live="polite" data-testid="board-play-said">
        {ps.tokens(shownCount)}
        {cards.length > 0 ? ` ${ps.notesIn(cards.length)}` : ""}
        {drawn.length > 0 ? ` ${ps.drawingsIn(drawn.length)}` : ""}
        {selTok ? ` ${ps.selected(selTok.name)}.` : ""}
        {ghosts.length > 0 ? ` ${vs.inSight(scene.name, toks.map((t) => t.name || vs.noName), ghosts.map((g) => g.name || vs.noName))}` : ""}
      </p>
    </div>
  );
}
