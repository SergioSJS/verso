// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The play view and "Bring everyone here" on the board (ADR 0121 item 13,
// steps T7a and T7b): the buttons that open the scene, the play view over
// the board, the game master's action that moves every viewer's camera to a
// rectangle, and what a viewer does when it comes — the camera glides there
// (jumps, with reduced motion), waits for a drag in progress, announces it
// politely without naming the place, and keeps "Back to where I was". The
// board (`view.tsx`) only places what this returns. What is sent is a
// rectangle and a number, never an element's id; the server relays it only
// from the game master (`presence.rs`).

import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isHidden } from "./hidden";
import { coveredAt } from "./fog";
import { type El } from "./model";
import { type Cam, type PlayScene, between, boxOf, bringTarget, busy, cameraAt, distinctNames, fitRect, meets, playScenes, rectOf, sceneNear, tokensIn, zoomAt } from "./play";
import { type PlayTool, type ScenesPlay } from "./sceneLayer";
import { PlayBar } from "./playBar";
import { keepIn, landCam, mineCam, openCam } from "./playCam";
import { type Box } from "./scene";
import { type Watch } from "./mapsView";
import { ask } from "../dialog";
import { type PanelExtra } from "./tokenLayer";
import { PlayView } from "./playView";
import { type PlayStrings, playStrings } from "./playStrings";
import { type ViewNow } from "./sceneDraw";
import { MoveNotice } from "./moveNotice";
import { BoardIcon, ICO } from "./tools";
import { type BoardHost, type BoardVerb } from "./types";
import { useMoves } from "./useMoves";
import { useUndo } from "./useUndo";
import { nodeData } from "./model";
import { sceneOf } from "./scene";
import { visionOf } from "./vision";
import { visionStrings } from "./visionStrings";
import { turnVisionOn } from "./visionQuick";
import { type Land, useWhere } from "./useWhere";
import { useTeleportFollow } from "./teleportFollow";
import { addTokenFromPicker } from "./playAdd";
import { guardedOf, useMapGuard } from "./mapPicture";
import { Ico } from "./vttUi";
import { PLAYERS } from "./fog";
import { MAC } from "../platform";
import { type RailState } from "./railState";
import { useRail } from "./railLayer";
import { useRailPlay } from "./railPlay";
import { type NotesActs } from "./railNotes";
import { railStrings } from "./railStrings";
import { askLeft, PING } from "./ping";
import { type MenuItem } from "./barModel";

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  writable: boolean;
  selected: El | undefined;
  elements: readonly El[];
  tick: number;
  live: RefObject<ViewNow>;
  phone: boolean;
  /** The board's own element: its keys move a selected token (T10). */
  container?: RefObject<HTMLDivElement | null>;
  /** Set when the person changed the board: what the board then saves. */
  touched?: { current: boolean };
  /** What the scenes give Play (doors, quick fog, the grid's dialog, token
   *  vision, the board's editors put away). */
  sp?: ScenesPlay;
  /** A token's panel, the board's own. */
  panelFor?: (id: string, extra?: PanelExtra) => JSX.Element | null;
  /** The board's view as it moves: the bar names the scene nearest its middle. */
  watch?: Watch;
  /** The mode rail's state (ADR 0124), the board's. */
  rail?: RailState | undefined;
  /** Notas mode's acts (R8), the board's. */
  notes?: NotesActs | undefined;
};

/** This page is the player window (ADR 0121 T7b'): the lens's page opened for
 *  a screen, which shows one scene as the chosen player is served it, follows
 *  the game master's "Bring everyone here" and edits nothing. */
const windowedAs = (): { name: string; scene: string | null } | null => {
  const d = document.documentElement.dataset;
  return d["playWindow"] === "1" ? { name: d["playAs"] ?? "", scene: d["playScene"] || null } : null;
};

/** Excalidraw's own zoom range. */
const BOARD_ZOOM: [number, number] = [0.1, 30];
/** How long a glide takes, and how long a viewer's drag is waited for. */
const GLIDE_MS = 380;
const WAIT_MS = 5000;

/** The box round some boxes; null for none. */
function boundsOf(bs: readonly Box[]): Box | null {
  if (bs.length === 0) return null;
  const x = Math.min(...bs.map((b) => b.x));
  const y = Math.min(...bs.map((b) => b.y));
  return { x, y, width: Math.max(...bs.map((b) => b.x + b.width)) - x, height: Math.max(...bs.map((b) => b.y + b.height)) - y };
}

const reduced = (): boolean => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The camera that shows `rect` in Excalidraw: its zoom held to its range. */
function boardCamera(rect: { x: number; y: number; width: number; height: number }, w: number, h: number): Cam {
  const c = cameraAt(rect, w, h);
  const zoom = Math.min(BOARD_ZOOM[1], Math.max(BOARD_ZOOM[0], c.zoom));
  return { zoom, scrollX: w / (2 * zoom) - (rect.x + rect.width / 2), scrollY: h / (2 * zoom) - (rect.y + rect.height / 2) };
}

export function usePlay({ api, host, writable, selected, elements, tick, live, phone, container, touched, sp, panelFor, watch, rail, notes }: Deps): { tools: JSX.Element | null; dialog: JSX.Element | null; panel: JSX.Element | null; verbs: () => BoardVerb[]; playing: boolean; bar: JSX.Element | null; layer: JSX.Element | null } {
  const ps: PlayStrings = useMemo(() => playStrings(host.lang), [host.lang]);
  const rs = useMemo(() => railStrings(host.lang), [host.lang]);
  const windowed = useMemo(windowedAs, []);
  // The player window is never the game master's: whatever the board holds, a hidden thing is not drawn.
  const master = !windowed && writable && (host.tokens?.master() ?? false);
  const scenes = useMemo(() => playScenes(elements, host.lang, host.strings), [elements, host.lang, host.strings]);
  // Tokens moved by keys and drops, and the scene's pause (ADR 0121 T10):
  // the player window moves nothing.
  const mv = useMoves({ api, host, scenes, elements, master, container: windowed ? undefined : container, touched });
  // ⌘Z: the board's steps and this window's own moves, one order (the decision of 2026-11-19).
  const undo = useUndo({ api, container: windowed ? undefined : container, mv, master });
  const movable = windowed ? () => false : mv.movable;
  const [open, setOpen] = useState<string | null>(null);
  const [cam, setCam] = useState<Cam | null>(null);
  const camRef = useRef<Cam | null>(null);
  camRef.current = cam;
  const size = useRef({ w: 0, h: 0 });
  const [sized, setSized] = useState(0);
  const dragging = useRef(false);
  const glide = useRef(0);
  // Where this viewer was before the game master moved them: the way back.
  const before = useRef<{ kind: "board" | "play"; scene: string | null; cam: Cam } | null>(null);
  const [moved, setMoved] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  // The board glided to a scene (set once `toScene` is made, below).
  const toSceneRef = useRef<(id: string) => void>(() => undefined);
  // On the rail, where a call or a "go there" lands (set by useRailPlay, below).
  const railLanding = useRef<((id: string, at: Land) => void) | null>(null);

  const shown: PlayScene | undefined = open ? scenes.find((s) => s.id === open) : undefined;
  // The scene went (made a plain group again, deleted): the play view closes.
  // The player window opens the scene it was asked for (else the first the
  // viewer is served) as soon as there is one, and again after one goes.
  useEffect(() => {
    if (open && !shown) setOpen(null);
    if (windowed && !shown && scenes.length > 0) {
      setCam(null);
      setOpen((scenes.find((x) => x.id === windowed.scene) ?? scenes[0])?.id ?? null);
    }
  }, [open, shown, windowed, scenes]);

  const stop = (): void => {
    if (glide.current) window.cancelAnimationFrame(glide.current);
    glide.current = 0;
  };
  /** Move a camera from one place to another: at once with reduced motion. */
  const run = (from: Cam, to: Cam, apply: (c: Cam) => void): void => {
    stop();
    if (reduced()) {
      apply(to);
      return;
    }
    const t0 = performance.now();
    const step = (now: number): void => {
      const t = (now - t0) / GLIDE_MS;
      apply(between(from, to, t));
      glide.current = t < 1 ? window.requestAnimationFrame(step) : 0;
    };
    glide.current = window.requestAnimationFrame(step);
  };
  useEffect(() => stop, []);

  const onSize = useCallback((w: number, h: number): void => {
    size.current = { w, h };
    setSized((n) => n + 1);
  }, []);
  const onCam = useCallback((c: Cam): void => {
    stop();
    setCam(c);
  }, []);

  // Play opens where the board was looking when that lies on the scene —
  // the same scroll and zoom, the stage and the canvas starting at the same
  // place under the one docked bar (the gate's D5: no jump) — else fitted;
  // never with a cell under 32 px (D2). A player lands round her tokens (D10).
  const from = useRef<{ kind: "board"; cam: Cam } | Exclude<Land, null> | null>(null);
  useEffect(() => {
    if (!shown || cam !== null || size.current.w <= 0) return;
    const f = from.current;
    from.current = null;
    const { w, h } = size.current;
    if (f?.kind === "token") {
      setCam(landCam(f.box, f.side, shown.grid?.size ?? f.side, shown.box, w, h));
      return;
    }
    // A place the game master gave with his call (ADR 0121 item 13).
    if (f?.kind === "rect") {
      setCam(fitRect(f.box, w, h, 0.03));
      return;
    }
    const toks = tokensIn(elementsRef.current, shown).map((t) => boxOf(t.el));
    // The tokens players move are not known to his window; they stand where
    // the fog is open and are not hidden, where the monsters wait under it.
    const painted = sp?.fog?.painted(shown.id) ?? null;
    const clear = (b: Box): boolean => !painted || !coveredAt(painted, b.x + b.width / 2 - shown.box.x, b.y + b.height / 2 - shown.box.y);
    const players = tokensIn(elementsRef.current, shown).filter((t) => !isHidden(t.el) && clear(boxOf(t.el))).map((t) => boxOf(t.el));
    setCam(openCam(f ? f.cam : fitRect(shown.box, w, h, 0.03), shown.box, shown.grid?.size ?? null, players, toks, w, h));
  }, [shown, cam, sized]);

  const boardCam = (): Cam => {
    const s = api.current?.getAppState();
    return { scrollX: s?.scrollX ?? 0, scrollY: s?.scrollY ?? 0, zoom: s?.zoom?.value ?? 1 };
  };
  const setBoard = (c: Cam): void => {
    // The view is set on purpose (Play's camera handed back, a bring): the
    // board no longer fits itself to its pane when the pane settles.
    if (touched) touched.current = true;
    api.current?.updateScene({ appState: { scrollX: c.scrollX, scrollY: c.scrollY, zoom: { value: c.zoom } } as never, captureUpdate: CaptureUpdateAction.NEVER });
  };

  const openScene = (id?: string): void => {
    const v = live.current;
    const near = id ? scenesRef.current.find((s) => s.id === id) : sceneNear(scenesRef.current, v && v.width > 0 ? rectOf(v, v.width, v.height) : null);
    if (!near) return;
    stop();
    sp?.editing();
    const view = v && v.width > 0 ? rectOf(v, v.width, v.height) : null;
    from.current = view && v && meets(view, near.box) && view.width < near.box.width * 3 ? { kind: "board", cam: { scrollX: v.scrollX, scrollY: v.scrollY, zoom: v.zoom } } : null;
    setCam(null);
    setOpen(near.id);
  };
  /** Preparar: the board again, at the place Play was looking (the same
   *  scroll and zoom: the canvas starts where the stage did). */
  const close = (): void => {
    stop();
    const c = camRef.current;
    const v = live.current;
    if (c && size.current.w > 0 && v && v.width > 0) {
      const zoom = Math.min(BOARD_ZOOM[1], Math.max(BOARD_ZOOM[0], c.zoom));
      if (zoom === c.zoom) setBoard(c);
      else {
        const mid = { x: size.current.w / (2 * c.zoom) - c.scrollX, y: size.current.h / (2 * c.zoom) - c.scrollY };
        setBoard({ zoom, scrollX: v.width / (2 * zoom) - mid.x, scrollY: v.height / (2 * zoom) - mid.y });
      }
    }
    setOpen(null);
    setCam(null);
    left.current = true;
    const opener = document.querySelector<HTMLElement>('[data-testid="board-scene-bar-play"]');
    (opener ?? document.querySelector<HTMLElement>(".excalidraw"))?.focus({ preventScroll: true });
  };

  // Bring everyone here: the rectangle of what this window shows (or of the
  // one thing selected on the board), told to the room.
  const canBring = master && host.room !== undefined;
  const bring = (): void => {
    if (!canBring) return;
    const v = live.current;
    let view = null as ReturnType<typeof rectOf> | null;
    if (shown && camRef.current && size.current.w > 0) view = rectOf(camRef.current, size.current.w, size.current.h);
    else if (v && v.width > 0) view = rectOf(v, v.width, v.height);
    if (!view) return;
    // A selected element that is hidden is never the place: where it is would be told.
    const picked = !shown && selected && !selected.isDeleted ? selected : null;
    const rect = bringTarget(view, picked ? { x: picked.x, y: picked.y, width: picked.width, height: picked.height } : null, picked ? isHidden(picked) : false);
    bringAll(rect);
  };
  /** Everyone's view to `rect`: the room's viewers of this board (the TV
   *  too); on the rail (Juntar, decided 2026-11-19) also every player who
   *  is elsewhere, called to the scene the place lies on — her window asks
   *  her first and lands on her token there (play/where.ts). */
  const bringAll = (rect: Box): void => {
    host.room?.bring([rect.x, rect.y, rect.width, rect.height]);
    host.status(ps.brought);
    const w = host.where;
    if (!rail?.on || shown || !w || !w.runs()) return;
    const mid = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    // The scene the place lies on, else the one nearest it (the chip's).
    const sc = scenesRef.current.filter((x) => mid.x >= x.box.x && mid.y >= x.box.y && mid.x <= x.box.x + x.box.width && mid.y <= x.box.y + x.box.height).sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)[0] ?? sceneNear(scenesRef.current, rect);
    const away = (w.people() ?? []).filter((p) => p.board !== w.board()).map((p) => p.by_id);
    if (!sc || away.length === 0) return;
    void w.summon(sc.id, away, [rect.x, rect.y, rect.width, rect.height]).then((r) => host.status(r ? `${ps.brought} ${rs.called(r.reached)}` : rs.callFailed));
  };

  // "Trazer todos aqui" on the rail (ADR 0124, Juntar decided 2026-11-19):
  // a player's window asks first, and moves after 5 s with no "Não"; the
  // player window (the TV) always follows, with no question.
  const [asking, setAsking] = useState<{ who: string; started: number; go: () => void; left: number } | null>(null);
  useEffect(() => {
    if (!asking) return;
    const t = window.setInterval(() => {
      const left = askLeft(asking.started, performance.now());
      if (left > 0) return setAsking((a) => (a && a.left !== left ? { ...a, left } : a));
      window.clearInterval(t);
      setAsking(null);
      asking.go();
    }, 200);
    return () => window.clearInterval(t);
  }, [asking?.started]);
  // What a viewer does when the game master brings everyone to `rect`.
  const arrive = (rect: { x: number; y: number; width: number; height: number }, who = ""): void => {
    if (windowed && scenesRef.current.length === 0) return;
    if (rail?.on && !windowed && !master) {
      setAsking({ who, started: performance.now(), left: PING.askMs / 1000, go: () => arriveNow(rect) });
      return;
    }
    arriveNow(rect);
  };
  const arriveNow = (rect: { x: number; y: number; width: number; height: number }): void => {
    if (!before.current) {
      const id = openRef.current;
      before.current = id && camRef.current ? { kind: "play", scene: id, cam: camRef.current } : { kind: "board", scene: null, cam: boardCam() };
    }
    setMoved(true);
    const go = (): void => {
      const id = openRef.current;
      const scene = id ? scenesRef.current.find((s) => s.id === id) : undefined;
      // The player window has no board to hand over to: it goes to the scene
      // the place lies on (the one it shows first), else stays where it is.
      if (windowed) {
        const there = scene && meets(rect, scene.box) ? scene : scenesRef.current.find((s) => meets(rect, s.box));
        if (!there || size.current.w <= 0) return;
        const to = fitRect(rect, size.current.w, size.current.h);
        if (there.id === id && camRef.current) run(camRef.current, to, setCam);
        else {
          stop();
          setOpen(there.id);
          setCam(to);
        }
        return;
      }
      if (scene && camRef.current && size.current.w > 0) {
        // The play view follows it when the place is on its scene; else the
        // board takes the viewer there, and the play view gives way.
        if (meets(rect, scene.box)) {
          run(camRef.current, fitRect(rect, size.current.w, size.current.h), setCam);
          return;
        }
        setOpen(null);
        setCam(null);
      }
      const v = live.current;
      if (!v || v.width <= 0) return;
      run(boardCam(), boardCamera(rect, v.width, v.height), setBoard);
    };
    // A drag in progress is not dropped by the camera (N-M10): the move waits.
    const began = performance.now();
    const wait = (): void => {
      if ((busy(api.current?.getAppState() as never) || dragging.current) && performance.now() - began < WAIT_MS) window.setTimeout(wait, 150);
      else go();
    };
    wait();
  };
  const arriveRef = useRef(arrive);
  arriveRef.current = arrive;

  useEffect(() => {
    const room = host.room;
    if (!room) return;
    const seen = new Map<string, number>();
    // A bring already in the presence when this window comes is old.
    for (const [id, p] of room.people()) if (p.bring) seen.set(id, p.bring.n);
    return room.watchPeople(() => {
      for (const [id, p] of room.people()) {
        const b = p.bring;
        if (!b || seen.get(id) === b.n) continue;
        seen.set(id, b.n);
        arriveRef.current({ x: b.rect[0], y: b.rect[1], width: b.rect[2], height: b.rect[3] }, p.username);
      }
    });
  }, [host.room]);

  const back = (): void => {
    // A glide still under way would carry the camera on to the place after it was sent back.
    stop();
    const b = before.current;
    before.current = null;
    setMoved(false);
    if (!b) return;
    if (b.kind === "play" && b.scene && scenesRef.current.some((s) => s.id === b.scene)) {
      if (openRef.current !== b.scene) setOpen(b.scene);
      setCam(b.cam);
      return;
    }
    if (b.kind === "board") {
      run(boardCam(), b.cam, setBoard);
      return;
    }
    // It was in a scene that is gone: the board, where it is.
  };
  const dismiss = (): void => {
    before.current = null;
    setMoved(false);
  };

  // The player window (T7b'): the game master of a table on a server opens
  // this scene as a chosen player sees it, on a screen of its own.
  const playerWindow = master && !windowed && host.tokens?.playWindow?.can() ? host.tokens.playWindow : undefined;
  const openWindow = (testId: string): void => {
    if (!playerWindow) return;
    const v = live.current;
    const scene = shown ?? sceneNear(scenesRef.current, v && v.width > 0 ? rectOf(v, v.width, v.height) : null);
    const r = document.querySelector(`[data-testid="${testId}"]`)?.getBoundingClientRect();
    playerWindow.open({ x: r ? r.left : 40, y: r ? r.bottom : 80 }, scene?.id ?? null);
  };

  // The game master pauses the scene in view (the open one in the play view).
  const pauseScene = (): PlayScene | null => {
    const v = live.current;
    return shown ?? sceneNear(scenesRef.current, v && v.width > 0 ? rectOf(v, v.width, v.height) : null);
  };
  const near = mv.canPause && !windowed ? pauseScene() : null;
  const nearPaused = near ? mv.paused.has(near.id) : false;
  const togglePause = (): void => {
    const sc = pauseScene();
    if (sc) mv.togglePause(sc);
  };
  const pausedNames = scenes.filter((x) => mv.paused.has(x.id)).map((x) => x.name);

  // The table's verbs left the board's toolbar for the scene's bar (sceneBar.tsx).
  const tools = null;

  // A table player opens a board with a scene straight into Play (ADR 0121
  // item 13, decided 2026-11-17 (a)), on the scene of her token, else the
  // first; once per board opened: "Ver o board" leaves, and Play is not
  // forced on her again until she opens the board again.
  const left = useRef(false);
  // Where everyone is (ADR 0121 item 13): this window says where it plays;
  // a call or the game master's "go there" opens a scene here.
  const landAt = (id: string | null, at: Land): void => {
    left.current = true;
    // On the rail, the board itself goes there (ADR 0124 item 6).
    if (railLanding.current && !windowed) {
      if (id !== null) railLanding.current(id, at);
      return;
    }
    if (id === null) {
      if (openRef.current) close();
      return;
    }
    stop();
    sp?.editing();
    from.current = at;
    setCam(null);
    setOpen(id);
  };
  // The board's scene the bar names in Prepare: the one nearest the view's middle.
  const [nearId, setNearId] = useState<string | null>(null);
  // And whether the pane is narrow (the pause note lifts over its tools).
  const [narrowPane, setNarrowPane] = useState(false);
  useEffect(
    () =>
      watch
        ? watch((v) => {
            setNearId(sceneNear(scenesRef.current, v.width > 0 ? rectOf(v, v.width, v.height) : null)?.id ?? null);
            setNarrowPane(v.width > 0 && v.width < 760);
          })
        : undefined,
    [watch],
  );
  const playView = (): Box | null => (shown && camRef.current && size.current.w > 0 ? rectOf(camRef.current, size.current.w, size.current.h) : null);
  // Out of Play ("Ver o board"), this window is where its bar's scene is.
  const looking = (scenes.find((x) => x.id === nearId) ?? scenes[0])?.id ?? null;
  const wh = useWhere({ host, scenes, elements, open: shown?.id ?? null, looking, master, windowed: windowed !== null, movable: mv.movable, land: landAt, view: playView, container, railed: rail?.on === true });
  const player = !windowed && !master && host.tokens?.seat?.() === "player" && host.pause?.there() === true && host.pause.solo?.() !== true;
  useEffect(() => {
    // On the mode rail she lands on the board, in Tokens mode (ADR 0124 item 6).
    if (!player || left.current || open || scenes.length === 0 || wh.waiting() || rail?.on) return;
    const mine = scenes.find((sc) => tokensIn(elements, sc).some((t) => mv.movable(t.el)));
    left.current = true;
    openScene((mine ?? scenes[0])?.id);
    // The camera on her token (decided (a): "camera on his token").
    const own = mine ? tokensIn(elements, mine).filter((t) => mv.movable(t.el)).map((t) => boxOf(t.el)) : [];
    const box = boundsOf(own);
    if (box) from.current = { kind: "token", box, side: Math.min(...own.map((b) => Math.min(b.width, b.height))) };
  }, [player, scenes, open]);

  const panel =
    scenes.length > 0 && !windowed ? (
      <section className="board-play-panel" data-testid="board-play-panel">
        <h3>{ps.scenes}</h3>
        <ul aria-label={ps.scenes}>
          {scenes.map((s) => (
            <li key={s.id}>
              <button type="button" className="board-outline-item" onClick={() => (rail?.on ? toSceneRef.current(s.id) : openScene(s.id))} data-scene-row={s.id}>
                {rail?.on ? rs.sceneGo(s.name) : ps.sceneRow(s.name)}
              </button>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  // The camera moved by a glide (at once with reduced motion).
  const glideTo = (to: Cam): void => {
    const c = camRef.current;
    if (c) run(c, to, setCam);
    else setCam(to);
  };
  const zoomBy = (f: number): void => {
    const c = camRef.current;
    if (c && size.current.w > 0) onCam(zoomAt(c, f, size.current.w / 2, size.current.h / 2));
  };
  const fitShown = (): void => {
    if (shown && size.current.w > 0) onCam(fitRect(shown.box, size.current.w, size.current.h, 0.03));
  };
  const zoom = { in: () => zoomBy(1.25), out: () => zoomBy(1 / 1.25), fit: fitShown };
  // "Meu token": her first token in the scene, where it is now.
  const herToken = (): Box | null => {
    if (!shown || master || windowed) return null;
    const t = tokensIn(elements, shown).find((x) => movable(x.el));
    if (!t) return null;
    const at = mv.placed.get(t.el.id) ?? t.el;
    return { x: at.x, y: at.y, width: t.el.width, height: t.el.height };
  };
  const hasMine = herToken() !== null;
  // A table player with no token in the scene she plays (the UX review of
  // 2026-11-19, I6: a dark box and no word): a line on the stage says it,
  // with the board's view and, when she has one in another scene, her
  // token there, the camera on it.
  const mineIn = (sc: PlayScene): Box[] =>
    tokensIn(elements, sc)
      .filter((t) => movable(t.el))
      .map((t) => {
        const at = mv.placed.get(t.el.id) ?? t.el;
        return { x: at.x, y: at.y, width: t.el.width, height: t.el.height };
      });
  const elsewhere = shown && !hasMine ? scenes.find((sc) => sc.id !== shown.id && mineIn(sc).length > 0) : undefined;
  const goMine = (sc: PlayScene): void => {
    const own = mineIn(sc);
    const box = boundsOf(own);
    stop();
    sp?.editing();
    from.current = box ? { kind: "token", box, side: Math.min(...own.map((b) => Math.min(b.width, b.height))) } : null;
    setCam(null);
    setOpen(sc.id);
  };
  const alone =
    shown && !master && !windowed && !hasMine && host.tokens?.seat?.() === "player"
      ? {
          text: ps.alone,
          acts: [...(elsewhere ? [{ label: ps.aloneMine(elsewhere.name), run: () => goMine(elsewhere), testId: "board-play-alone-mine" }] : []), { label: ps.seeBoard, run: close, testId: "board-play-alone-board" }],
        }
      : undefined;
  const toMine = (): void => {
    const b = herToken();
    const c = camRef.current;
    if (b && c && size.current.w > 0) glideTo(mineCam(c, b, size.current.w, size.current.h));
  };

  // A teleported token takes the view with it (ADR 0121 item 21, T14): in
  // Play the scene it arrived in opens, the camera on it at the same zoom, at once;
  // on the board the view goes there (only for the token this window moved).
  const centredOn = (b: Box, zoom: number, w: number, h: number): Cam => ({ zoom, scrollX: w / (2 * zoom) - (b.x + b.width / 2), scrollY: h / (2 * zoom) - (b.y + b.height / 2) });
  // His view "Seeing as" a token follows it as hers does (2026-11-18).
  const seeingAs = master && sp?.seeing.viewing ? (sp.seeing.sees?.token ?? selected?.id ?? null) : null;
  // A selected token that left the open scene is followed there: its
  // selection stays (her own token; the one he moved or sees as).
  const follows = (id: string): boolean => {
    const e = elementsRef.current.find((x) => x.id === id && !x.isDeleted);
    if (!e || windowed) return false;
    return master ? mv.lastMoved() === id || seeingAs === id : movable(e);
  };
  const followNote = useTeleportFollow({
    elements,
    scenes,
    open: shown?.id ?? null,
    master,
    windowed: windowed !== null,
    movable: mv.movable,
    lastMoved: mv.lastMoved,
    selected: selected?.id ?? null,
    seeingAs,
    lang: host.lang,
    // The scene and the camera on the token in one frame: a cut, not a
    // glide across the board (the UX review of 2026-11-19, I5: the glide
    // drew the other scene half-way, a sight disc with no map). Play
    // covers the new scene until its map and sight are there (playView.tsx).
    toScene: (id, box) => {
      const c = camRef.current;
      stop();
      setOpen(id);
      if (!c || size.current.w <= 0) {
        from.current = { kind: "token", box, side: Math.min(box.width, box.height) };
        setCam(null);
        return;
      }
      setCam(centredOn(box, c.zoom, size.current.w, size.current.h));
    },
    toBox: (box) => {
      const v = live.current;
      if (v && v.width > 0) run(boardCam(), centredOn(box, v.zoom, v.width, v.height), setBoard);
    },
  });

  const barScene = shown ?? scenes.find((x) => x.id === nearId) ?? scenes[0];
  const toScene = (id: string): void => {
    const sc = scenesRef.current.find((x) => x.id === id);
    const v = live.current;
    if (!sc || !v || v.width <= 0) return;
    setNearId(id);
    run(boardCam(), boardCamera(sc.box, v.width, v.height), setBoard);
  };
  toSceneRef.current = toScene;
  // The fog painted from Play comes back to Play on the same scene (D8).
  const openSceneRef = useRef(openScene);
  openSceneRef.current = openScene;
  // So does any tool opened from Play (2026-11-18): Régua, Paredes, Névoa
  // open on the board and Pronto or Concluir comes back to Play.
  const toolFrom = (tool: PlayTool, id: string): void => {
    close();
    sp?.tool(tool, () => {
      if (scenesRef.current.some((x) => x.id === id)) openSceneRef.current(id);
    }, id);
  };
  const revealAll = (id: string): void => {
    void ask(ps.fogRevealAsk, { yes: ps.fogRevealYes, no: ps.cancel }).then((yes) => {
      if (yes) sp?.fog?.all(id, "reveal");
    });
  };
  // The pause is one switch: its name stays, its icon pressed says it (2026-11-18).
  const pauseOf = (sc: PlayScene): { on: boolean; run: () => void; label: string; title: string } | undefined => {
    if (!mv.canPause || windowed) return undefined;
    const on = mv.paused.has(sc.id);
    return { on, run: () => mv.togglePause(sc), label: mv.ms.pause, title: on ? mv.ms.resumeTitle : mv.ms.pauseTitle };
  };
  const bring_ = canBring ? { label: ps.bringShort, title: ps.bringTitle, run: bring } : undefined;
  const playerClass = master ? undefined : `is-player${phone ? " is-phone" : ""}`;
  // One bar, docked above the canvas and the stage alike (D5); the player
  // window's own is drawn by Play itself.
  const scenesShort = distinctNames(scenes);
  // Token vision on the bars: fog mode (useVision.tsx) and the quick switch.
  const vsw = visionStrings(host.lang);
  const hasVision = (id: string): boolean => {
    const f = elements.find((e) => e.id === id && !e.isDeleted);
    const rest = f ? sceneOf(nodeData(f), host.lang)?.rest : undefined;
    return rest !== undefined && visionOf(rest) !== null;
  };
  const visionOnOf = (s: PlayScene) =>
    master && !hasVision(s.id) && tokensIn(elements, s).length > 0
      ? {
          label: vsw.quickOn,
          title: vsw.quickOnTitle,
          run: () => {
            const a = api.current;
            const r = a ? turnVisionOn(a, s.id, s.box, host.lang) : null;
            if (!r) return;
            if (touched) touched.current = true;
            host.status(vsw.quickDone(r.names, r.range === null ? "" : `${r.range.toLocaleString(host.lang)} ${r.unit}`.trim()));
          },
        }
      : undefined;
  // The map picture of a scene with vision or fog, kept from the players
  // (the gate's B1): asked when vision is turned on and when Jogar opens on
  // one, a chip in Preparar while one is readable (mapPicture.tsx).
  const restOf = (id: string): Record<string, unknown> | undefined => {
    const f = elements.find((e) => e.id === id && !e.isDeleted);
    return f ? sceneOf(nodeData(f), host.lang)?.rest : undefined;
  };
  const sceneIds = useMemo(() => new Set(scenes.map((s) => s.id)), [scenes]);
  const visionIds = useMemo(() => new Set(scenes.filter((s) => hasVision(s.id)).map((s) => s.id)), [scenes, elements]);
  const guarded = useMemo(
    () =>
      guardedOf(
        scenes,
        (id) => visionIds.has(id) || (sp?.fog?.painted(id) ?? null) !== null,
        (id) => {
          const p = restOf(id)?.[PLAYERS];
          return typeof p === "string" ? p : null;
        },
      ),
    [scenes, elements, visionIds, sp?.fog],
  );
  const guard = useMapGuard({ host, active: master && !windowed && host.sight?.there() === true, guarded, scenes: sceneIds, vision: visionIds, open: shown?.id ?? null, raised: pausedNames.length > 0 });
  // The same bar, the same order, in both modes (D5; the icons of 2026-11-18).
  const modes = master ? { play: (id: string) => () => openScene(id), prepare: close } : { play: (id: string) => () => openScene(id), prepare: close, player: true };
  const callAll = wh.callAll ? { label: wh.callAll.label, title: wh.callAll.title, run: wh.callAll.run } : undefined;
  const window_ = playerWindow ? (testId: string) => ({ label: ps.windowShort, title: ps.windowTitle, run: () => openWindow(testId) }) : undefined;
  // In a scene with vision cover-all does nothing to see (painted fog never
  // hides sight): its exploration begun again instead, asked first (the
  // maintainer, 2026-11-19: "não faz porra nenhuma").
  const restartOf = (id: string): (() => void) | undefined => {
    const r = sp?.seeing.restart;
    if (!r || !hasVision(id)) return undefined;
    const name = scenes.find((x) => x.id === id)?.name ?? "";
    return () =>
      void ask(vsw.resetAsk(name), { yes: vsw.resetYes, no: ps.cancel }).then((yes) => {
        if (yes) r(id);
      });
  };
  const fogAll = (id: string) => (sp?.fog ? { cover: () => sp.fog?.all(id, "cover"), reveal: () => revealAll(id), restart: restartOf(id) } : undefined);
  const wallsSeen = (sw: { on: boolean; toggle: () => void } | null | undefined) => (sw ? { label: ps.wallsShown, title: ps.wallsTitle, on: sw.on, run: sw.toggle } : undefined);
  // "＋ Token" (2026-11-18): who runs the scene puts a note's token at the middle of Jogar's view.
  const addToken = (sc: PlayScene) => (master ? { label: ps.addToken, title: ps.addTokenTitle, run: () => camRef.current && size.current.w > 0 && addTokenFromPicker({ api, host, ps, touched, focus: focusStage }, sc, camRef.current, size.current.w, size.current.h) } : undefined);
  const focusStage = (): void => container?.current?.closest(".board-main")?.querySelector<HTMLElement>(".board-play-stage")?.focus({ preventScroll: true });
  // ⌘Z in Jogar: the board's own history, as its keys would run it on the board.
  const history = (redo: boolean): void => {
    const ex = container?.current?.querySelector<HTMLElement>(".excalidraw");
    ex?.dispatchEvent(new KeyboardEvent("keydown", { key: redo ? "Z" : "z", code: "KeyZ", shiftKey: redo, metaKey: MAC, ctrlKey: !MAC, bubbles: true, cancelable: true }));
  };
  // The mode rail (ADR 0124): its modes, Tokens mode and the ping over the
  // board; Jogar stays, behind ⋯, until step R7.
  const bringTo = canBring ? (r: Box): void => bringAll(r) : undefined;
  // Jogar's pieces on the board (R4): her landing, Meu token, C, her lines.
  const railActive = rail?.on === true && scenes.length > 0 && windowed === null && shown === undefined;
  const rp = useRailPlay({
    on: railActive,
    player,
    host,
    ps,
    rs,
    scenes,
    elements,
    selected,
    movable: mv.movable,
    placed: mv.placed,
    live,
    move: (to, glide) => {
      const v = live.current;
      if (!v || v.width <= 0) return;
      const zoom = Math.min(BOARD_ZOOM[1], Math.max(BOARD_ZOOM[0], to.zoom));
      const mid = { x: v.width / (2 * to.zoom) - to.scrollX, y: v.height / (2 * to.zoom) - to.scrollY };
      const c = { zoom, scrollX: v.width / (2 * zoom) - mid.x, scrollY: v.height / (2 * zoom) - mid.y };
      if (glide) run(boardCam(), c, setBoard);
      else {
        stop();
        setBoard(c);
      }
    },
    waiting: wh.waiting,
  });
  railLanding.current = rail?.on ? rp.landOn : null;
  const boardAddToken = master
    ? (sc: PlayScene): void => {
        const v = live.current;
        if (v && v.width > 0) addTokenFromPicker({ api, host, ps, touched, focus: () => container?.current?.querySelector<HTMLElement>(".board-tokens-mode")?.focus({ preventScroll: true }) }, sc, { scrollX: v.scrollX, scrollY: v.scrollY, zoom: v.zoom }, v.width, v.height);
      }
    : undefined;
  const railed = useRail({ rail: rail ?? NO_RAIL, host, api, container, live, watch, phone, scenes, elements, selected, master, writable, hidden: windowed !== null || shown !== undefined, sp, mv, bringTo, bringHere: canBring ? bring : undefined, addToken: boardAddToken, mine: rp.mine, sheet: rp.sheet, notes });
  const railOn = rail?.on === true;
  const railItems = (id: string): MenuItem[] =>
    rail
      ? [
          ...(railOn ? [{ id: "rail-play", d: ICO.resume, label: rs.playOld, desc: ps.openDesc, run: () => openScene(id), testId: "board-scene-bar-play" }] : []),
          { id: "rail-switch", icon: "panelRight" as const, label: rs.switchOn, desc: rs.switchTitle, run: () => rail.setOn(!railOn), pressed: railOn, testId: "board-rail-switch" },
        ]
      : [];
  // The scene chip's acts on the rail (ADR 0124 item 10), for the scene it
  // names: bring everyone (Foundry's Activate), pause it, its grid (the
  // aligner) and its settings — who runs the table only.
  const sceneActs = (sc: PlayScene, runs: boolean): MenuItem[] => {
    if (!runs || !sp) return [];
    const out: MenuItem[] = [];
    if (canBring) out.push({ id: "scene-bring", d: ICO.bring, label: rs.sceneBring, desc: rs.sceneBringTitle, title: rs.sceneBringTitle, run: bring, testId: "board-scene-bar-scene-bring" });
    const pz = pauseOf(sc);
    if (pz) out.push({ id: "scene-pause", d: ICO.pause, label: rs.scenePause, title: pz.title, run: pz.run, pressed: pz.on, testId: "board-scene-bar-scene-pause" });
    out.push({ id: "scene-grid", d: ICO.grid, label: ps.grid, title: ps.gridTitle, run: () => sp.align(sc.id), testId: "board-scene-bar-settings" });
    out.push({ id: "scene-settings", icon: "gear", label: rs.sceneSettings, title: rs.sceneSettingsTitle, run: () => sp.settings(sc.id), testId: "board-scene-bar-scene-settings" });
    return out;
  };
  let bar: JSX.Element | null = null;
  if (shown && !windowed) {
    const b = sp?.bar(shown.id);
    const ss = b?.ss;
    const runs = master && sp !== undefined && ss !== undefined;
    bar = (
      <PlayBar
        ps={ps}
        mode="play"
        title={ps.title(shown.name)}
        scenes={scenesShort}
        scene={shown.id}
        onScene={(id) => {
          openScene(id);
          // Another scene from Jogar's chip: fitted, never the board's view
          // left behind on the last one (the Mac review of 2026-11-20, M3).
          if (id !== shown.id) from.current = null;
        }}
        testId="board-play-bar"
        className={playerClass}
        sheet={phone}
        modes={{ ...modes, play: () => undefined }}
        mine={hasMine ? { label: ps.mine, title: ps.mineTitle, run: toMine } : undefined}
        undo={{ label: mv.ms.undo, title: master ? mv.ms.undoMasterTitle : mv.ms.undoTitle, run: () => undo.run(false), off: !undo.can.undo }}
        ruler={runs && b?.ruler ? { label: ss.ruler, title: ps.rulerPlay, on: false, run: () => toolFrom("ruler", shown.id) } : undefined}
        walls={runs && b?.walls ? { label: ss.barWalls, title: ps.wallsEditPlay, on: false, run: () => toolFrom("walls", shown.id) } : undefined}
        fog={runs && sp.fog ? { label: ss.barFog, title: ps.fogEditTitle, on: false, run: () => toolFrom("fog", shown.id) } : undefined}
        grid={runs ? { label: ps.grid, title: ps.gridTitle, run: () => toolFrom("grid", shown.id) } : undefined}
        addToken={addToken(shown)}
        seen={wallsSeen(sp?.walls?.seen)}
        fogMode={master && sp?.seeing.fogMode ? sp.seeing.fogMode : undefined}
        pause={pauseOf(shown)}
        bring={bring_}
        callAll={callAll}
        window={window_?.("board-play-window")}
        visionOn={visionOnOf(shown)}
        fogAll={master ? fogAll(shown.id) : undefined}
        where={wh.line ?? undefined}
        zoom={zoom}
      />
    );
  } else if (barScene && !windowed && sp) {
    const b = sp.bar(barScene.id);
    const ss = b.ss;
    bar = railOn ? (
      // On the rail (ADR 0124 item 5): the scene chip, the where line, the
      // switches, then Desfazer · Trazer todos aqui · Janela do jogador · ⋯.
      <PlayBar
        ps={ps}
        mode="prepare"
        title={ps.title(barScene.name)}
        scenes={scenesShort}
        scene={barScene.id}
        onScene={toScene}
        testId={b.runs ? "board-scene-bar" : "board-scene-bar-player"}
        className={`is-railed${b.runs ? "" : " is-player"}`}
        railed
        sheet={phone}
        undo={{ label: mv.ms.undo, title: master ? mv.ms.undoMasterTitle : mv.ms.undoTitle, run: () => undo.run(false), off: !undo.can.undo }}
        seen={b.runs ? wallsSeen(b.seen) : undefined}
        fogMode={b.runs && sp.seeing.fogMode ? sp.seeing.fogMode : undefined}
        pause={pauseOf(barScene)}
        bring={b.runs && bringTo ? { label: rs.bring, title: rs.bringTitle, run: bring } : undefined}
        window={b.runs ? window_?.("board-scene-bar-window") : undefined}
        visionOn={b.runs ? visionOnOf(barScene) : undefined}
        fogAll={b.runs && master ? fogAll(barScene.id) : undefined}
        where={b.runs ? (wh.line ?? undefined) : undefined}
        extra={railItems(barScene.id)}
        sceneActs={sceneActs(barScene, b.runs)}
      />
    ) : (
      <PlayBar
        ps={ps}
        mode="prepare"
        title={ps.title(barScene.name)}
        scenes={scenesShort}
        scene={barScene.id}
        onScene={toScene}
        testId={b.runs ? "board-scene-bar" : "board-scene-bar-player"}
        className={b.runs ? undefined : "is-player"}
        sheet={phone}
        extra={railItems(barScene.id)}
        modes={{ ...modes, play: modes.play(barScene.id) }}
        ruler={b.ruler ? { label: ss.ruler, title: ss.rulerTitle, on: b.ruler.on, run: b.ruler.toggle } : undefined}
        walls={b.runs && b.walls ? { label: ss.barWalls, title: ss.barWallsTitle, on: b.walls.on, run: b.walls.toggle } : undefined}
        fog={b.runs && b.fog ? { label: ss.barFog, title: ss.barFogTitle, on: b.fog.on, run: b.fog.toggle } : undefined}
        grid={b.runs ? { label: ss.barGrid, title: ss.alignTitle, run: () => sp.align(barScene.id) } : undefined}
        tools={b.runs ? b.tools : undefined}
        seen={b.runs ? wallsSeen(b.seen) : undefined}
        fogMode={b.runs && sp.seeing.fogMode ? sp.seeing.fogMode : undefined}
        pause={pauseOf(barScene)}
        bring={b.runs ? bring_ : undefined}
        callAll={b.runs ? callAll : undefined}
        window={b.runs ? window_?.("board-scene-bar-window") : undefined}
        visionOn={b.runs ? visionOnOf(barScene) : undefined}
        fogAll={b.runs && master ? fogAll(barScene.id) : undefined}
        where={b.runs ? (wh.line ?? undefined) : undefined}
      />
    );
  }
  const verbs = (): BoardVerb[] => {
    if (scenes.length === 0 || windowed) return [];
    const out: BoardVerb[] = [{ id: "play", label: ps.open, icon: ICO.play, run: () => openScene() }];
    if (near) out.push({ id: "pause", label: nearPaused ? mv.ms.resume : mv.ms.pause, icon: nearPaused ? ICO.resume : ICO.pause, run: togglePause });
    if (canBring) out.push({ id: "bring", label: ps.bring, icon: ICO.bring, run: bring });
    if (wh.callAll) out.push({ id: "callAll", label: wh.callAll.label, icon: ICO.bring, run: wh.callAll.run });
    if (playerWindow) out.push({ id: "window", label: ps.window, icon: ICO.window, run: () => openWindow("none") });
    return out;
  };

  // A bring's question (Juntar): Não within 5 s keeps her view.
  const askNote = asking ? (
    <div className="board-bring-note is-on board-bring-ask" data-testid="board-bring-ask">
      <span role="status" aria-live="polite">
        {rs.bringAsk(asking.who)}
      </span>
      <button
        type="button"
        title={rs.bringNoTitle}
        onClick={() => {
          setAsking(null);
          host.status(rs.bringStayed);
        }}
        data-testid="board-bring-no"
      >
        {rs.bringNo} <span className="board-bring-left" data-testid="board-bring-left">{rs.bringLeft(asking.left)}</span>
      </button>
    </div>
  ) : null;
  // Moved by the game master: the way back.
  const bringNote = (
    <div className={`board-bring-note${moved ? " is-on" : ""}`} data-testid="board-bring-note">
      <span role="status" aria-live="polite" data-testid="board-bring-said">
        {moved ? ps.moved : ""}
      </span>
      {moved && (
        <>
          <button type="button" onClick={back} data-testid="board-bring-back">
            <Ico name="arrowLeft" />
            {ps.back}
          </button>
          <button type="button" onClick={dismiss} aria-label={ps.dismiss} title={ps.dismiss} data-testid="board-bring-dismiss">
            <Ico name="close" />
          </button>
        </>
      )}
    </div>
  );
  const pauseNote =
    pausedNames.length > 0 && !shown ? (
      <p className={`board-pause-note${narrowPane ? " is-narrow" : ""}${railed.active ? " is-railed" : ""}`} data-testid="board-pause-note">
        <BoardIcon d={ICO.pause} />
        <span>
          {mv.canPause ? mv.ms.pausedBannerMaster : mv.ms.pausedBanner}: {pausedNames.join(", ")}
        </span>
      </p>
    ) : null;
  const dialog = (
    <>
      {shown && (
        <PlayView
          ps={ps}
          host={host}
          scenes={scenes}
          scene={shown}
          elements={elements}
          tick={tick}
          master={master}
          cam={cam}
          onSize={onSize}
          onCam={onCam}
          dragging={dragging}
          onScene={(id) => openScene(id)}
          phone={phone}
          zoom={zoom}
          glide={glideTo}
          walls={sp?.walls}
          fog={sp?.fog}
          vision={sp?.vision}
          seeing={master ? sp?.seeing : undefined}
          follows={follows}
          explore={sp?.seeing.fogMode?.on === true}
          panelFor={windowed ? undefined : panelFor}
          onSelect={(id) => api.current?.updateScene({ appState: { selectedElementIds: id ? { [id]: true } : {} } as never, captureUpdate: CaptureUpdateAction.NEVER })}
          history={master ? history : undefined}
          alone={alone}
          windowed={windowed?.name}
          moves={{ ms: mv.ms, movable, moveTo: mv.moveTo, step: mv.step, said: mv.said, placed: mv.placed, paused: mv.paused.has(shown.id), onPause: mv.canPause && !windowed ? () => mv.togglePause(shown) : undefined }}
        />
      )}
      {windowed && !shown && (
        <div className="board-play board-play-wait" role="status" data-testid="board-play-wait">
          <p>{ps.waiting}</p>
        </div>
      )}
      {!railed.active && pauseNote}
      {!shown && (
        <MoveNotice said={mv.said} ms={mv.ms} testId="board-move-said" />
      )}
      {guard.chip}
      {guard.box}
      {!railed.active && wh.notice}
      {followNote}
      {!railed.active && askNote}
      {!railed.active && bringNote}
    </>
  );
  // On the rail the notes stand in one stack at the board's top, inside its
  // canvas, under its top tools and clear of the rail's foot line and a
  // phone's rows (pause B2's and R4's layout): the pause, a bring's or a
  // call's question, Back, the call's notice, her own lines.
  const layer = railed.active ? (
    <>
      {railed.layer}
      <div className="board-rail-stack" data-testid="board-rail-stack">
        {pauseNote}
        {askNote}
        {bringNote}
        {wh.notice}
        {rp.notes}
      </div>
    </>
  ) : (
    railed.layer
  );
  return { tools, dialog, panel, verbs, playing: shown !== undefined, bar, layer };
}

/** No rail (a board without the board's own state, as in a test). */
const NO_RAIL: RailState = { on: false, setOn: () => undefined, mode: "tokens", setMode: () => undefined, hud: null, setHud: () => undefined };
