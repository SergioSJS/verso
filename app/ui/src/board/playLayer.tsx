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
import { type El } from "./model";
import { type Cam, type PlayScene, between, bringTarget, busy, cameraAt, fitRect, meets, playScenes, rectOf, sceneNear, tokensIn } from "./play";
import { type PlayBar } from "./sceneBar";
import { type ScenesPlay } from "./sceneLayer";
import { type PanelExtra } from "./tokenLayer";
import { PlayView } from "./playView";
import { type PlayStrings, playStrings } from "./playStrings";
import { type ViewNow } from "./sceneDraw";
import { MoveNotice } from "./moveNotice";
import { BoardIcon, ICO } from "./tools";
import { type BoardHost, type BoardVerb } from "./types";
import { useMoves } from "./useMoves";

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
  /** What Play adds to each scene's bar on the board, set here. */
  playBar?: { current: ((scene: string) => PlayBar | null) | null };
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

const reduced = (): boolean => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The camera that shows `rect` in Excalidraw: its zoom held to its range. */
function boardCamera(rect: { x: number; y: number; width: number; height: number }, w: number, h: number): Cam {
  const c = cameraAt(rect, w, h);
  const zoom = Math.min(BOARD_ZOOM[1], Math.max(BOARD_ZOOM[0], c.zoom));
  return { zoom, scrollX: w / (2 * zoom) - (rect.x + rect.width / 2), scrollY: h / (2 * zoom) - (rect.y + rect.height / 2) };
}

export function usePlay({ api, host, writable, selected, elements, tick, live, phone, container, touched, sp, panelFor, playBar }: Deps): { tools: JSX.Element | null; dialog: JSX.Element | null; panel: JSX.Element | null; verbs: () => BoardVerb[]; playing: boolean } {
  const ps: PlayStrings = useMemo(() => playStrings(host.lang), [host.lang]);
  const windowed = useMemo(windowedAs, []);
  // The player window is never the game master's: whatever the board holds, a hidden thing is not drawn.
  const master = !windowed && writable && (host.tokens?.master() ?? false);
  const scenes = useMemo(() => playScenes(elements, host.lang, host.strings), [elements, host.lang, host.strings]);
  // Tokens moved by keys and drops, and the scene's pause (ADR 0121 T10):
  // the player window moves nothing.
  const mv = useMoves({ api, host, scenes, elements, master, container: windowed ? undefined : container, touched });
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

  // Play opens where the board was looking when that lies on the scene (the
  // same middle, the same zoom: one place seen two ways), else fitted.
  const from = useRef<{ x: number; y: number; zoom: number | null; side?: number } | null>(null);
  useEffect(() => {
    if (!shown || cam !== null || size.current.w <= 0) return;
    const f = from.current;
    from.current = null;
    const { w, h } = size.current;
    const fit = fitRect(shown.box, w, h, 0.03);
    // A zoom of null: near a player's own token (a few cells round it).
    // (Her token at least 44 px across, a finger's size, on a phone too.)
    const zoom = f ? (f.zoom ?? Math.min(1.5, Math.max(fit.zoom * 2.5, 44 / Math.max(1, f.side ?? 64)))) : fit.zoom;
    let c = f ? { zoom, scrollX: w / (2 * zoom) - f.x, scrollY: h / (2 * zoom) - f.y } : fit;
    // Near her token, the view stays on the scene where the scene is wider
    // than the screen (no band of the board's paper above or beside it).
    if (f && f.zoom === null) {
      const b = shown.box;
      const vw = w / zoom;
      const vh = h / zoom;
      const x0 = vw < b.width ? Math.min(Math.max(-c.scrollX, b.x), b.x + b.width - vw) : -c.scrollX;
      const y0 = vh < b.height ? Math.min(Math.max(-c.scrollY, b.y), b.y + b.height - vh) : -c.scrollY;
      c = { zoom, scrollX: -x0, scrollY: -y0 };
    }
    setCam(c);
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
    from.current = view && v && meets(view, near.box) && view.width < near.box.width * 3 ? { x: view.x + view.width / 2, y: view.y + view.height / 2, zoom: v.zoom } : null;
    setCam(null);
    setOpen(near.id);
  };
  /** Preparar: the board again, at the place Play was looking. */
  const close = (): void => {
    stop();
    const c = camRef.current;
    const v = live.current;
    if (c && size.current.w > 0 && v && v.width > 0) {
      const mid = { x: size.current.w / (2 * c.zoom) - c.scrollX, y: size.current.h / (2 * c.zoom) - c.scrollY };
      const zoom = Math.min(BOARD_ZOOM[1], Math.max(BOARD_ZOOM[0], c.zoom));
      setBoard({ zoom, scrollX: v.width / (2 * zoom) - mid.x, scrollY: v.height / (2 * zoom) - mid.y });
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
    host.room?.bring([rect.x, rect.y, rect.width, rect.height]);
    host.status(ps.brought);
  };

  // What a viewer does when the game master brings everyone to `rect`.
  const arrive = (rect: { x: number; y: number; width: number; height: number }): void => {
    if (windowed && scenesRef.current.length === 0) return;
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
        arriveRef.current({ x: b.rect[0], y: b.rect[1], width: b.rect[2], height: b.rect[3] });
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
  const player = !windowed && !master && host.tokens?.seat?.() === "player" && host.pause?.there() === true;
  useEffect(() => {
    if (!player || left.current || open || scenes.length === 0) return;
    const mine = scenes.find((sc) => tokensIn(elements, sc).some((t) => mv.movable(t.el)));
    left.current = true;
    openScene((mine ?? scenes[0])?.id);
    // The camera on her token (decided (a): "camera on his token").
    const tok = mine ? tokensIn(elements, mine).find((t) => mv.movable(t.el)) : undefined;
    if (tok) from.current = { x: tok.el.x + tok.el.width / 2, y: tok.el.y + tok.el.height / 2, zoom: null, side: tok.el.width };
  }, [player, scenes, open]);

  // What Play adds to each scene's bar on the board.
  if (playBar)
    playBar.current = windowed
      ? null
      : (id: string) => {
          const sc = scenesRef.current.find((x) => x.id === id);
          if (!sc) return null;
          const on = mv.paused.has(id);
          return {
            play: () => openScene(id),
            pause: mv.canPause ? { on, toggle: () => mv.togglePause(sc), label: on ? mv.ms.resume : mv.ms.pause, title: on ? mv.ms.resumeTitle : mv.ms.pauseTitle } : undefined,
            bring: canBring ? { run: bring, label: ps.bring, title: ps.bringTitle } : undefined,
            window: playerWindow ? { run: () => openWindow("board-scene-bar-window"), label: ps.window, title: ps.windowTitle } : undefined,
          };
        };

  const panel =
    scenes.length > 0 && !windowed ? (
      <section className="board-play-panel" data-testid="board-play-panel">
        <h3>{ps.scenes}</h3>
        <ul aria-label={ps.scenes}>
          {scenes.map((s) => (
            <li key={s.id}>
              <button type="button" className="board-outline-item" onClick={() => openScene(s.id)} data-scene-row={s.id}>
                {ps.sceneRow(s.name)}
              </button>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  const verbs = (): BoardVerb[] => {
    if (scenes.length === 0 || windowed) return [];
    const out: BoardVerb[] = [{ id: "play", label: ps.open, icon: ICO.play, run: () => openScene() }];
    if (near) out.push({ id: "pause", label: nearPaused ? mv.ms.resume : mv.ms.pause, icon: nearPaused ? ICO.resume : ICO.pause, run: togglePause });
    if (canBring) out.push({ id: "bring", label: ps.bring, icon: ICO.bring, run: bring });
    if (playerWindow) out.push({ id: "window", label: ps.window, icon: ICO.window, run: () => openWindow("none") });
    return out;
  };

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
          prepare={windowed ? undefined : master ? { label: ps.prepare, title: ps.prepareTitle, icon: "edit", run: close } : { label: ps.seeBoard, title: ps.seeBoardTitle, icon: "board", run: close }}
          walls={sp?.walls}
          fog={sp?.fog}
          grid={master && sp ? () => sp.settings(shown.id) : undefined}
          vision={sp?.vision}
          panelFor={windowed ? undefined : panelFor}
          onSelect={(id) => api.current?.updateScene({ appState: { selectedElementIds: id ? { [id]: true } : {} } as never, captureUpdate: CaptureUpdateAction.NEVER })}
          onBring={canBring ? bring : undefined}
          onWindow={playerWindow ? () => openWindow("board-play-window") : undefined}
          windowed={windowed?.name}
          moves={{ ms: mv.ms, movable, moveTo: mv.moveTo, step: mv.step, said: mv.said, placed: mv.placed, paused: mv.paused.has(shown.id), onPause: mv.canPause && !windowed ? () => mv.togglePause(shown) : undefined }}
        />
      )}
      {windowed && !shown && (
        <div className="board-play board-play-wait" role="status" data-testid="board-play-wait">
          <p>{ps.waiting}</p>
        </div>
      )}
      {pausedNames.length > 0 && !shown && (
        <p className="board-pause-note" data-testid="board-pause-note">
          <BoardIcon d={ICO.pause} />
          <span>
            {mv.canPause ? mv.ms.pausedBannerMaster : mv.ms.pausedBanner}: {pausedNames.join(", ")}
          </span>
        </p>
      )}
      {!shown && (
        <MoveNotice said={mv.said} ms={mv.ms} testId="board-move-said" />
      )}
      <div className={`board-bring-note${moved ? " is-on" : ""}`} data-testid="board-bring-note">
        <span role="status" aria-live="polite" data-testid="board-bring-said">
          {moved ? ps.moved : ""}
        </span>
        {moved && (
          <>
            <button type="button" onClick={back} data-testid="board-bring-back">
              {ps.back}
            </button>
            <button type="button" onClick={dismiss} aria-label={ps.dismiss} title={ps.dismiss} data-testid="board-bring-dismiss">
              ×
            </button>
          </>
        )}
      </div>
    </>
  );
  return { tools, dialog, panel, verbs, playing: shown !== undefined };
}
