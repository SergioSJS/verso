// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// *Mover mapa* on the board (mapMove.ts): who runs the scene chooses it
// from a right click on a scene's map — Desenho's menu (sceneMenu.ts),
// Tokens mode's (tokensMode.tsx; a long press with a finger), and in any
// other mode this layer's own small menu — and then drags: a layer over
// the whole board takes the press, the scene goes with the pointer in
// every frame (each frame one write that the board's history keeps for
// later, `EVENTUALLY`), and the press let go writes it as one step (one
// ⌘Z puts the scene back). Esc, or a press outside the scene, gives it up
// and puts the scene back. The map's lock is never touched.

import { CaptureUpdateAction, newElementWith, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type PointerEvent as ReactPointer, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { mapFollowStrings } from "./mapFollowStrings";
import { type MoveStart, movePatches, moveStart } from "./mapMove";
import { type El } from "./model";
import { type BoardHost } from "./types";

type Box = { x: number; y: number; width: number; height: number };
/** A scene as the layer needs it: its frame's box and its map's. */
export type MoveScene = { id: string; name: string; box: Box; map: { id: string; box: Box } | null };
/** An act of a map's menu. */
export type MapItem = { id: string; label: string; title: string; run: () => void };

const holds = (b: Box, p: { x: number; y: number }): boolean => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.width && p.y <= b.y + b.height;

/** The scene whose map lies under a board point: the smallest. */
export function mapSceneAt(scenes: readonly MoveScene[], at: { x: number; y: number }): MoveScene | null {
  return [...scenes].filter((s) => s.map && holds(s.map.box, at) && holds(s.box, at)).sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)[0] ?? null;
}

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  /** Who runs the scene, in a window that may write the board. */
  runs: boolean;
  scenes: readonly MoveScene[];
  /** The map's lock switch of a scene (useMapFollow.ts), offered beside. */
  lockOf: (id: string) => { label: string; title: string; run: () => void } | null;
  container: RefObject<HTMLDivElement | null> | undefined;
};

type Drag = { id: number; x: number; y: number; zoom: number; start: MoveStart; frame: number; dx: number; dy: number };

export function useMapMove({ api, host, runs, scenes, lockOf, container }: Deps): { items: (at: { x: number; y: number }) => MapItem[]; itemsOf: (id: string) => MapItem[]; start: (scene: string) => void; layer: JSX.Element | null } {
  const ms = mapFollowStrings(host.lang);
  const [moving, setMoving] = useState<{ id: string; name: string } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MapItem[] } | null>(null);
  const drag = useRef<Drag | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const menuBox = useRef<HTMLDivElement>(null);
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const live = useRef({ runs, lockOf, host });
  live.current = { runs, lockOf, host };

  const start = (scene: string): void => {
    const s = scenesRef.current.find((x) => x.id === scene);
    if (!s || !runs) return;
    setMenu(null);
    setMoving({ id: s.id, name: s.name });
    host.status(ms.moveHint(s.name));
  };
  /** The acts for a scene's map, by the scene's id or its map card's. */
  const itemsOf = (id: string): MapItem[] => {
    const s = scenesRef.current.find((x) => x.id === id || x.map?.id === id);
    return runs && s?.map ? itemsFor(s) : [];
  };
  /** The acts for a right click at a board point: none off a scene's map. */
  const items = (at: { x: number; y: number }): MapItem[] => {
    const s = runs ? mapSceneAt(scenesRef.current, at) : null;
    return s ? itemsFor(s) : [];
  };
  const itemsFor = (s: MoveScene): MapItem[] => {
    const out: MapItem[] = [{ id: "map-move", label: ms.move, title: ms.moveTitle, run: () => start(s.id) }];
    const lk = lockOf(s.id);
    if (lk) out.push({ id: "map-lock", label: lk.label, title: lk.title, run: lk.run });
    return out;
  };

  /** The scene moved by (dx, dy) from where it began; `capture` its history. */
  const apply = (d: Drag, dx: number, dy: number, capture: (typeof CaptureUpdateAction)[keyof typeof CaptureUpdateAction]): void => {
    const a = api.current;
    if (!a) return;
    const patches = movePatches(d.start, dx, dy);
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().map((e) => {
        const p = patches.get(e.id);
        return p ? newElementWith(e as ExcalidrawElement, p as never) : e;
      }),
      captureUpdate: capture,
    });
  };
  const stop = (put: "back" | "keep" | null): void => {
    const d = drag.current;
    drag.current = null;
    if (d) cancelAnimationFrame(d.frame);
    const name = moving?.name ?? "";
    // Each frame of the drag is drawn with no step of the history (and
    // the history's own picture follows it, so nothing else written during
    // the drag takes a part of the move for its step). Let go: the scene
    // put back where it began, then moved where it went in one step — one
    // ⌘Z puts it all back (the e2e run of 2026-11-23: a step taken in
    // between left the scene moved after two).
    if (d) apply(d, 0, 0, CaptureUpdateAction.NEVER);
    if (d && put === "keep") apply(d, d.dx, d.dy, CaptureUpdateAction.IMMEDIATELY);
    setMoving(null);
    host.status(put === "keep" ? ms.moved(name) : ms.moveCancelled);
  };

  // Esc gives the move up, wherever the focus is.
  useEffect(() => {
    if (!moving) return;
    const key = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      stop("back");
    };
    window.addEventListener("keydown", key, true);
    box.current?.focus({ preventScroll: true });
    return () => window.removeEventListener("keydown", key, true);
  }, [moving]);
  // The scene gone (or the right to move it): the move with it.
  useEffect(() => {
    if (moving && (!runs || !scenes.some((s) => s.id === moving.id))) stop("back");
  }, [moving, runs, scenes]);

  // This layer's own menu, in a mode with no menu of its own: a right
  // click on a scene's map (Desenho has Excalidraw's, Tokens and Notes the
  // Tokens layer's).
  useEffect(() => {
    const c = container?.current;
    if (!c || !runs) return;
    const asked = (e: MouseEvent): void => {
      const mode = c.querySelector<HTMLElement>(".board-rail")?.dataset["mode"];
      if (!mode || mode === "draw" || mode === "tokens" || mode === "notes") return;
      const a = api.current;
      if (!a) return;
      const at = viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, a.getAppState());
      const got = items(at);
      if (got.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      const r = box.current?.parentElement?.getBoundingClientRect() ?? c.getBoundingClientRect();
      setMenu({ x: e.clientX - r.left, y: e.clientY - r.top, items: got });
    };
    c.addEventListener("contextmenu", asked, true);
    return () => c.removeEventListener("contextmenu", asked, true);
  });
  useLayoutEffect(() => {
    const m = menuBox.current;
    if (!menu || !m) return;
    m.querySelector<HTMLElement>("button")?.focus();
    const away = (e: PointerEvent): void => {
      if (!m.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [menu]);

  const boardAt = (e: { clientX: number; clientY: number }): { x: number; y: number } | null => {
    const a = api.current;
    return a ? viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, a.getAppState()) : null;
  };
  const down = (e: ReactPointer<HTMLDivElement>): void => {
    e.preventDefault();
    e.stopPropagation();
    if (!moving || drag.current) return;
    const a = api.current;
    const s = scenesRef.current.find((x) => x.id === moving.id);
    const at = boardAt(e);
    // A press outside the scene gives the move up.
    if (!a || !s || !at || !holds(s.box, at) || e.button !== 0) return stop(null);
    const st = moveStart(a.getSceneElements() as unknown as El[], s.id);
    if (!st) return stop(null);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // A pointer the browser no longer knows: the moves still come here, over the whole board.
    }
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, zoom: a.getAppState().zoom.value, start: st, frame: 0, dx: 0, dy: 0 };
  };
  const move = (e: ReactPointer<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.dx = (e.clientX - d.x) / d.zoom;
    d.dy = (e.clientY - d.y) / d.zoom;
    // One write a frame, however many moves the pointer sends.
    if (d.frame) return;
    d.frame = requestAnimationFrame(() => {
      d.frame = 0;
      if (drag.current === d) apply(d, d.dx, d.dy, CaptureUpdateAction.NEVER);
    });
  };
  const up = (e: ReactPointer<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.dx = (e.clientX - d.x) / d.zoom;
    d.dy = (e.clientY - d.y) / d.zoom;
    stop(Math.abs(d.dx) < 1e-3 && Math.abs(d.dy) < 1e-3 ? "back" : "keep");
  };
  const lost = (e: ReactPointer<HTMLDivElement>): void => {
    if (drag.current?.id === e.pointerId) stop("back");
  };

  const layer = (
    <>
      {moving && (
        <div
          ref={box}
          className="board-map-move"
          tabIndex={-1}
          role="application"
          aria-label={ms.moveHint(moving.name)}
          data-testid="board-map-move"
          data-scene={moving.id}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={lost}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="board-map-move-hint" aria-hidden="true">
            {ms.moveHint(moving.name)}
          </div>
        </div>
      )}
      {menu && (
        <div
          ref={menuBox}
          className="vtt-menu board-empty-menu board-map-menu"
          role="menu"
          aria-label={ms.menu}
          data-testid="board-map-menu"
          style={{ left: `${menu.x}px`, top: `${menu.y}px` }}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") {
              e.preventDefault();
              setMenu(null);
              return;
            }
            const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
            if (!step) return;
            e.preventDefault();
            const all = Array.from(menuBox.current?.querySelectorAll<HTMLElement>("button") ?? []);
            const i = all.indexOf(document.activeElement as HTMLElement);
            all[(i + step + all.length) % all.length]?.focus();
          }}
        >
          {menu.items.map((it) => (
            <button
              key={it.id}
              type="button"
              role="menuitem"
              className="vtt-menu-item"
              title={it.title}
              data-testid={`board-map-menu-${it.id}`}
              onClick={() => {
                setMenu(null);
                it.run();
              }}
            >
              <span>{it.label}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
  return { items, itemsOf, start, layer: runs ? layer : null };
}
