// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The play view (ADR 0121 item 13, step T7a): "Open the scene". A scene's
// map, its grid and its tokens on a screen of their own, with nothing to
// edit — pan by drag or arrows, zoom by wheel, pinch, + and −, the whole
// scene by 0 — light enough for a phone and a TV. It draws only what the
// board's window already holds (the elements the server served to this
// viewer; the game master's own: hidden things shown dimmed and said), so
// it can never show a player more than the board does. The camera is the
// caller's (`usePlay`), so "bring everyone here" can move it.

import { type JSX, type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { type Cam, type PlayScene, fitRect, keyCam, panBy, tokensIn, zoomAt } from "./play";
import { type MoveStrings } from "./moveStrings";
import { dropAt } from "./tokenMove";
import { shownName } from "./token";
import { type PlayStrings } from "./playStrings";
import { type El } from "./model";
import { isHidden } from "./hidden";
import { drawGrids } from "./sceneDraw";
import { lightOf } from "./mapLight";
import { drawFogs } from "./fogDraw";
import { FogMapTiles, useFogMaps } from "./fogMapView";
import { fogStrings } from "./fogStrings";
import { usePlayFog } from "./playFog";
import { GhostMark, useSightDrag } from "./useVision";
import { visionStrings } from "./visionStrings";
import { MoveNotice } from "./moveNotice";
import { labelsOf } from "./token";
import { TokenCard } from "./tokenCard";
import { ICO, BoardIcon } from "./tools";
import { type BoardHost } from "./types";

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
  /** The viewport's size, told when it is known or changes. */
  onSize: (w: number, h: number) => void;
  /** The viewer moved the camera (a drag, a key, a wheel); the first one is
   *  the fit the view opens with. */
  onCam: (c: Cam) => void;
  /** The viewer is dragging: a camera move the room asks for waits. */
  dragging: { current: boolean };
  onScene: (id: string) => void;
  onClose: () => void;
  /** "Bring everyone here" (the game master of a room only): the view as it is. */
  onBring?: (() => void) | undefined;
  /** The game master's "Player window" (the lens's page for a screen). */
  onWindow?: (() => void) | undefined;
  /** This is the player window (T7b'): whose eyes it shows. It has no way back
   *  to a board, and fills the screen it is on (full screen is its button). */
  windowed?: string | undefined;
  /** Moving tokens and the pause (ADR 0121 T10): which tokens this viewer
   *  moves, a drop, a key press, what was said, whether the scene is paused
   *  and, for the game master, the switch. */
  moves?: {
    ms: MoveStrings;
    movable: (el: El) => boolean;
    moveTo: (id: string, x: number, y: number) => void;
    step: (id: string, key: string, shift: boolean) => boolean;
    said: { text: string; n: number };
    /** Where a token was just moved, before the drawn elements have it. */
    placed: ReadonlyMap<string, { x: number; y: number }>;
    paused: boolean;
    onPause?: (() => void) | undefined;
  };
};

/** How far a token is dragged before it is a drag and not a click (px). */
const DRAG_FROM = 4;

function IconButton({ label, icon, onClick, testId, title }: { label: string; icon: string; onClick: () => void; testId: string; title?: string }): JSX.Element {
  return (
    <button type="button" className="board-play-btn" aria-label={label} title={title ?? label} onClick={onClick} data-testid={testId}>
      <BoardIcon d={icon} />
    </button>
  );
}

export function PlayView({ ps, host, scenes, scene, elements, tick, master, cam, onSize, onCam, dragging, onScene, onClose, onBring, onWindow, windowed, moves }: PlayViewProps): JSX.Element {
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
  const size = useRef({ w: 0, h: 0 });
  const camRef = useRef(cam);
  camRef.current = cam;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);

  useEffect(() => {
    root.current?.focus();
  }, []);

  // The viewport's size, told up; the camera opens fitted to the scene.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const read = (): void => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      size.current = { w: r.width, h: r.height };
      onSize(r.width, r.height);
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [onSize]);

  const labels = useMemo(() => labelsOf(elements), [elements]);
  // The fog and a player's map as tiles (ADR 0121 T11a, T11b), as the board
  // draws them; in a scene with vision (T12) the explored squares dimmed,
  // the ghosts, and a live drag's places told.
  const pf = usePlayFog(scene, elements, host.lang);
  const vs = useMemo(() => visionStrings(host.lang), [host.lang]);
  const sightDrag = useSightDrag(host, pf.live && !master);
  // A token dragged (screen px to board units by the zoom), and where one
  // was let go until the board holds it there (or the room said no).
  const grab = useRef<{ id: string; x: number; y: number; on: boolean } | null>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  // The map's brightness, for the grid's automatic ink (gridInk.ts).
  const [light, setLight] = useState<number | null>(null);
  const mapFile = scene.map?.file ?? null;
  useEffect(() => {
    setLight(null);
    if (mapFile && host.exists(mapFile)) void lightOf(host.fileSrc(mapFile)).then(setLight);
  }, [mapFile, host]);
  const [landed, setLanded] = useState<{ id: string; x: number; y: number } | null>(null);
  useEffect(() => setLanded(null), [elements, moves?.said.n]);
  const tokenDown = (e: ReactPointerEvent<HTMLDivElement>, id: string): void => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { id, x: e.clientX, y: e.clientY, on: false };
    dragging.current = true;
  };
  const tokenMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const g = grab.current;
    const c = camRef.current;
    if (!g || !c) return;
    e.stopPropagation();
    if (!g.on && Math.hypot(e.clientX - g.x, e.clientY - g.y) < DRAG_FROM) return;
    g.on = true;
    const d = { id: g.id, dx: (e.clientX - g.x) / c.zoom, dy: (e.clientY - g.y) / c.zoom };
    setDrag(d);
    // Live sight (T12): the would-be place, paced, in a scene that asks for it.
    const el = elements.find((x) => x.id === g.id);
    const from = el ? (moves?.placed.get(el.id) ?? el) : null;
    if (el && from) {
      const to = dropAt({ x: from.x + d.dx, y: from.y + d.dy, width: el.width, height: el.height }, scene);
      sightDrag.feed(el.id, to.x, to.y);
    }
  };
  const tokenUp = (e: ReactPointerEvent<HTMLDivElement>, el: El): void => {
    const g = grab.current;
    grab.current = null;
    sightDrag.end();
    dragging.current = false;
    e.stopPropagation();
    if (!g || !g.on || !drag || !moves) {
      setDrag(null);
      return;
    }
    const from = moves.placed.get(el.id) ?? el;
    const to = dropAt({ x: from.x + drag.dx, y: from.y + drag.dy, width: el.width, height: el.height }, scene);
    setDrag(null);
    setLanded({ id: el.id, ...to });
    moves.moveTo(el.id, to.x, to.y);
  };
  const tokenKey = (e: React.KeyboardEvent<HTMLDivElement>, id: string): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || !moves) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      stage.current?.focus({ preventScroll: true });
      return;
    }
    if (moves.step(id, e.key, e.shiftKey)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  const fogScene = useMemo(() => ({ id: scene.id, name: scene.name, squares: pf.squares }), [scene.id, scene.name, pf.squares]);
  const fogMap = useFogMaps(host, [fogScene], master).get(scene.id);
  const tokens = useMemo(() => tokensIn(elements, scene), [elements, scene]);
  const shown = useMemo(() => tokens.filter((t) => master || !isHidden(t.el)), [tokens, master]);

  // The grid, drawn for the camera now: once a frame at most.
  const frame = useRef(0);
  useEffect(() => {
    if (frame.current) window.cancelAnimationFrame(frame.current);
    frame.current = window.requestAnimationFrame(() => {
      frame.current = 0;
      const c = canvas.current;
      const { w, h } = size.current;
      if (!c || !cam || w === 0) return;
      const dpr = window.devicePixelRatio || 1;
      const pw = Math.round(w * dpr);
      const ph = Math.round(h * dpr);
      if (c.width !== pw || c.height !== ph) {
        c.width = pw;
        c.height = ph;
      }
      const ctx = c.getContext("2d");
      if (!ctx) return;
      drawGrids(ctx, scene.grid ? [{ box: scene.box, grid: scene.grid, holes: [], light: light ?? (host.dark() ? 0.02 : 0.9) }] : [], { ...cam, width: w, height: h }, dpr);
      if (pf.drawn) drawFogs(ctx, [pf.drawn], { ...cam, width: w, height: h }, dpr);
    });
    return () => {
      if (frame.current) window.cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [cam, scene, size.current.w, size.current.h, pf.drawn, light]);

  const move = (next: Cam): void => onCam(next);
  const onKey = (e: React.KeyboardEvent): void => {
    e.stopPropagation();
    if (e.key === "Escape") {
      // The player window has no board to give back (the browser's own Esc leaves full screen).
      if (windowed !== undefined) return;
      e.preventDefault();
      onClose();
      return;
    }
    if ((e.key === "f" || e.key === "F") && windowed !== undefined && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      toggleFull();
      return;
    }
    const c = camRef.current;
    if (!c || e.ctrlKey || e.metaKey || e.altKey) return;
    const { w, h } = size.current;
    if (e.key === "0") {
      e.preventDefault();
      move(fitRect(scene.box, w, h, 0.03));
      return;
    }
    // Arrows move the map only while the stage itself has the focus (a
    // button or the scene's menu keeps its own keys).
    const target = e.target as HTMLElement;
    if (target !== stage.current && target.tagName !== "DIV") return;
    const next = keyCam(c, e.key, e.shiftKey, w, h);
    if (next) {
      e.preventDefault();
      move(next);
    }
  };

  const down = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragging.current = true;
    stage.current?.focus({ preventScroll: true });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const moved = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const was = pointers.current.get(e.pointerId);
    const c = camRef.current;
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
    move(panBy(c, now.x - was.x, now.y - was.y));
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>): void => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) dragging.current = false;
  };
  // A wheel zooms about the pointer. A listener of its own, not React's:
  // React's wheel is passive, and the page would scroll under the map.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent): void => {
      const c = camRef.current;
      if (!c) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      move(zoomAt(c, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const world = cam ? { transform: `translate(${cam.scrollX * cam.zoom}px, ${cam.scrollY * cam.zoom}px) scale(${cam.zoom})` } : { visibility: "hidden" as const };
  const { w, h } = size.current;
  const zoomBy = (f: number): void => {
    const c = camRef.current;
    if (c) move(zoomAt(c, f, w / 2, h / 2));
  };
  return (
    <div className="board-play" ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label={ps.title(scene.name)} data-testid="board-play" data-scene={scene.id} onKeyDown={onKey}>
      <div className="board-play-bar">
        <h2 className="board-play-title">{ps.title(scene.name)}</h2>
        {windowed !== undefined && (
          <span className="board-play-as" data-testid="board-play-as">
            {ps.asPlayer(windowed)}
          </span>
        )}
        {scenes.length > 1 && (
          <label className="board-play-scenes">
            <span className="sr-only">{ps.scene}</span>
            <select value={scene.id} onChange={(e) => onScene(e.target.value)} data-testid="board-play-scene">
              {scenes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="board-play-spacer" />
        <IconButton label={ps.zoomOut} icon="M3 8h10" onClick={() => zoomBy(1 / 1.25)} testId="board-play-out" />
        <IconButton label={ps.zoomIn} icon="M3 8h10M8 3v10" onClick={() => zoomBy(1.25)} testId="board-play-in" />
        <IconButton label={ps.fit} icon="M2.5 5.5v-3h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3" onClick={() => move(fitRect(scene.box, w, h, 0.03))} testId="board-play-fit" />
        {moves?.onPause && (
          <button type="button" className="board-play-btn" aria-pressed={moves.paused} aria-label={moves.paused ? moves.ms.resume : moves.ms.pause} title={moves.paused ? moves.ms.resumeTitle : moves.ms.pauseTitle} onClick={moves.onPause} data-testid="board-play-pause">
            <BoardIcon d={moves.paused ? ICO.resume : ICO.pause} />
          </button>
        )}
        {onBring && <IconButton label={ps.bring} title={ps.bringTitle} icon={ICO.bring} onClick={onBring} testId="board-play-bring" />}
        {onWindow && <IconButton label={ps.window} title={ps.windowTitle} icon={ICO.window} onClick={onWindow} testId="board-play-window" />}
        {windowed !== undefined ? (
          <button type="button" className="board-play-btn board-play-full" aria-pressed={full} aria-label={full ? ps.exitFullscreen : ps.fullscreen} title={`${full ? ps.exitFullscreen : ps.fullscreen} (F)`} onClick={toggleFull} data-testid="board-play-full">
            <BoardIcon d={full ? "M13.5 6.5h-4v-4M2.5 9.5h4v4M9.5 6.5l4-4M6.5 9.5l-4 4" : "M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5l-4.5 4.5M2.5 13.5l4.5-4.5"} />
          </button>
        ) : (
          <IconButton label={ps.close} title={ps.closeTitle} icon={ICO.close} onClick={onClose} testId="board-play-close" />
        )}
      </div>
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
        onPointerCancel={up}
      >
        <div className="board-play-world" style={world}>
          {scene.map ? (
            <img className="board-play-map" src={host.fileSrc(scene.map.file)} alt="" draggable={false} decoding="async" style={{ left: scene.map.box.x, top: scene.map.box.y, width: scene.map.box.width, height: scene.map.box.height }} data-testid="board-play-map" />
          ) : fogMap?.state === "ready" && cam && cam.zoom > 0 ? (
            <div className="board-fog-map-slot" style={{ left: fogMap.x, top: fogMap.y, width: fogMap.w, height: fogMap.h }}>
              <FogMapTiles
                host={host}
                map={fogMap}
                scene={fogScene}
                view={[-cam.scrollX, -cam.scrollY, -cam.scrollX + size.current.w / cam.zoom, -cam.scrollY + size.current.h / cam.zoom]}
                scale={cam.zoom * (window.devicePixelRatio || 1)}
                label={fogStrings(host.lang).mapOf(scene.name)}
              />
            </div>
          ) : (
            <div className="board-play-blank" style={{ left: scene.box.x, top: scene.box.y, width: scene.box.width, height: scene.box.height }} />
          )}
        </div>
        <canvas className="board-play-grid" ref={canvas} aria-hidden="true" data-testid="board-play-grid" />
        <div className="board-play-world" style={world}>
          {shown.map(({ el, node }) => {
            const hidden = isHidden(el);
            const mine = moves?.movable(el) ?? false;
            const d = drag?.id === el.id ? drag : null;
            const l = landed?.id === el.id ? landed : (moves?.placed.get(el.id) ?? null);
            const base = moves?.placed.get(el.id) ?? el;
            const at = { left: l && !d ? l.x : base.x + (d?.dx ?? 0), top: l && !d ? l.y : base.y + (d?.dy ?? 0), width: el.width, height: el.height };
            const name = labels.own.get(el.id) || shownName(node);
            return (
              <div
                key={el.id}
                className={`board-play-token${hidden ? " is-hidden" : ""}${mine ? " is-mine" : ""}${d ? " is-dragged" : ""}`}
                style={at}
                data-testid="board-play-token"
                data-token={el.id}
                {...(mine && moves
                  ? {
                      tabIndex: 0,
                      role: "button",
                      "aria-label": moves.ms.moveToken(name),
                      "aria-describedby": "board-play-move-help",
                      "aria-disabled": moves.paused && !master ? true : undefined,
                      onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => tokenDown(e, el.id),
                      onPointerMove: tokenMove,
                      onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => tokenUp(e, el),
                      onPointerCancel: () => {
                        sightDrag.end();
                        grab.current = null;
                        dragging.current = false;
                        setDrag(null);
                      },
                      onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => tokenKey(e, el.id),
                      // A picture's own drag would take the pointer away.
                      onDragStart: (e: React.DragEvent<HTMLDivElement>) => e.preventDefault(),
                    }
                  : {})}
              >
                <TokenCard id={el.id} node={node} host={host} tick={tick} label={labels.own.get(el.id) ?? ""} players={null} active={false} />
                {hidden && <span className="sr-only">{ps.hiddenFromPlayers}</span>}
              </div>
            );
          })}
          {pf.ghosts.map((g) => (
            <GhostMark key={g.id} g={g} host={host} vs={vs} style={{ left: scene.box.x + g.x, top: scene.box.y + g.y, width: g.w, height: g.h }} />
          ))}
        </div>
      </div>
      {!scene.map && fogMap?.state !== "ready" && (
        <p className="board-play-note" role="status">
          {fogMap?.state === "missing" ? ps.mapPreparing : ps.noMap}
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
          <MoveNotice said={moves.said} ms={moves.ms} testId="board-play-move-said" />
        </>
      )}
      <p className="sr-only" data-testid="board-play-said">
        {ps.tokens(shown.length)}
        {pf.ghosts.length > 0 ? ` ${vs.inSight(scene.name, shown.map(({ el, node }) => labels.own.get(el.id) || shownName(node) || vs.noName), pf.ghosts.map((g) => g.name || vs.noName))}` : ""}
      </p>
    </div>
  );
}
