// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The layer that takes the ruler's gestures (ADR 0121 item 3, step T3),
// over the board while the ruler is on: press and drag measures, a tap adds
// a corner to a ruler already there, and the keyboard does the same by cells
// (arrows move the last point, Enter fixes it, Backspace takes it back, Esc
// clears; reachable with Tab, announced by a status line). The points are
// the centres of cells of the scene the first one lies in. A pinch or a
// wheel is the board's: two fingers move the view, never the ruler.

import { viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type KeyboardEvent as ReactKey, type PointerEvent as ReactPointer, type RefObject, useEffect, useRef, useState } from "react";
import { RULER_POINTS_MOST, type Ruler, reading, snapToCell, stepKey } from "./ruler";
import { type Box, type Grid, type Pt } from "./scene";
import { type SceneStrings } from "./sceneStrings";

/** A scene the ruler may measure on. */
export type RulerScene = { id: string; box: Box; grid: Grid };

type Props = {
  ss: SceneStrings;
  lang: string;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  scenes: readonly RulerScene[];
  mine: Ruler | null;
  setMine: (r: Ruler | null) => void;
  onDone: () => void;
};

const TAP_PX = 6;

const inside = (b: Box, p: Pt): boolean => p[0] >= b.x && p[0] <= b.x + b.width && p[1] >= b.y && p[1] <= b.y + b.height;

export function RulerLayer({ ss, lang, api, scenes, mine, setMine, onDone }: Props): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState("");
  const [shown, setShown] = useState("");
  const down = useRef<{ id: number; x: number; y: number; fresh: boolean; scene: RulerScene | null } | null>(null);
  const touches = useRef(new Set<number>());
  const mineRef = useRef(mine);
  mineRef.current = mine;
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;

  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);

  const sceneOf = (r: Ruler | null): RulerScene | undefined => (r ? scenesRef.current.find((s) => s.id === r.scene) : undefined);
  const text = (r: Ruler | null): string => {
    const s = sceneOf(r);
    if (!r || !s) return "";
    const rel = r.points.map((p) => [p[0] - s.box.x, p[1] - s.box.y] as Pt);
    if (r.points.length < 2) return ss.rulerPlaced(r.points.length);
    const t = reading(s.grid, rel, lang);
    return ss.rulerReading(t.total, t.cells, t.per, r.points.length);
  };
  const put = (r: Ruler | null, say: boolean): void => {
    setMine(r);
    setShown(text(r));
    if (say) setSaid(r ? text(r) : "");
  };
  useEffect(() => setShown(text(mine)), [mine, scenes]);

  /** A point of the view as a point of the board. */
  const board = (e: { clientX: number; clientY: number }): Pt | null => {
    const a = api.current;
    if (!a) return null;
    const p = viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, a.getAppState());
    return [p.x, p.y];
  };
  /** The centre of the cell of `s` that holds the board's point `p`, in the board. */
  const snapIn = (s: RulerScene, p: Pt): Pt => {
    const c = snapToCell(s.grid, [p[0] - s.box.x, p[1] - s.box.y]);
    return [Math.round((c[0] + s.box.x) * 100) / 100, Math.round((c[1] + s.box.y) * 100) / 100];
  };

  const onDown = (e: ReactPointer<HTMLDivElement>): void => {
    if (e.pointerType === "touch") {
      touches.current.add(e.pointerId);
      // A second finger is the board's pinch: the ruler stays as it was.
      if (touches.current.size > 1) {
        down.current = null;
        return;
      }
    }
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    root.current?.focus({ preventScroll: true });
    const p = board(e);
    if (!p) return;
    const was = mineRef.current;
    const held = sceneOf(was);
    const scene = scenesRef.current.find((s) => inside(s.box, p)) ?? null;
    if (!scene) {
      setSaid(ss.rulerOutside);
      return;
    }
    root.current?.setPointerCapture?.(e.pointerId);
    const extending = held && was && inside(held.box, p) && was.points.length >= 1;
    down.current = { id: e.pointerId, x: e.clientX, y: e.clientY, fresh: !extending, scene: extending ? held : scene };
    // A new ruler starts at once; one already there waits to learn whether
    // this is a tap (a corner) or a drag (a new ruler).
    if (!extending) put({ scene: scene.id, points: [snapIn(scene, p)] }, false);
  };
  const onMove = (e: ReactPointer<HTMLDivElement>): void => {
    const d = down.current;
    if (!d || d.id !== e.pointerId) return;
    const p = board(e);
    if (!p || !d.scene) return;
    if (!d.fresh && Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_PX) {
      // A drag over a ruler already there: a new one from where it began.
      const a = board({ clientX: d.x, clientY: d.y });
      if (!a) return;
      d.fresh = true;
      put({ scene: d.scene.id, points: [snapIn(d.scene, a)] }, false);
    }
    if (!d.fresh) return;
    const r = mineRef.current;
    if (!r) return;
    const end = snapIn(d.scene, p);
    const start = r.points[0]!;
    put({ scene: r.scene, points: start[0] === end[0] && start[1] === end[1] ? [start] : [start, end] }, false);
  };
  const onUp = (e: ReactPointer<HTMLDivElement>): void => {
    touches.current.delete(e.pointerId);
    const d = down.current;
    if (!d || d.id !== e.pointerId) return;
    down.current = null;
    const r = mineRef.current;
    if (!r) return;
    if (!d.fresh && d.scene) {
      // A tap: a corner more, where it was made.
      const p = board(e);
      if (p && r.points.length < RULER_POINTS_MOST) {
        const next = snapIn(d.scene, p);
        const last = r.points[r.points.length - 1]!;
        if (next[0] !== last[0] || next[1] !== last[1]) return put({ scene: r.scene, points: [...r.points, next] }, true);
      }
    }
    setSaid(text(r));
  };

  const onKey = (e: ReactKey<HTMLDivElement>): void => {
    const r = mineRef.current;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (r) put(null, true);
      else onDone();
      return;
    }
    if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      back();
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!r) return start();
      const last = r.points[r.points.length - 1]!;
      if (r.points.length >= 2 && r.points.length < RULER_POINTS_MOST) put({ scene: r.scene, points: [...r.points, last] }, true);
      return;
    }
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    if (!r) return start();
    const s = sceneOf(r);
    if (!s) return;
    const last = r.points[r.points.length - 1]!;
    const to = stepKey(s.grid, e.key, e.altKey, e.shiftKey, [last[0] - s.box.x, last[1] - s.box.y]);
    if (!to) return;
    const moved: Pt = [Math.round((to[0] + s.box.x) * 100) / 100, Math.round((to[1] + s.box.y) * 100) / 100];
    // The first arrow takes the single point on; later ones move the last.
    put({ scene: r.scene, points: r.points.length === 1 ? [...r.points, moved] : [...r.points.slice(0, -1), moved] }, true);
  };
  /** A ruler from the middle of the view, in the scene that holds it. */
  const start = (): void => {
    const a = api.current;
    if (!a) return;
    const st = a.getAppState();
    const mid: Pt = [-st.scrollX + st.width / (2 * st.zoom.value), -st.scrollY + st.height / (2 * st.zoom.value)];
    const s = scenesRef.current.find((x) => inside(x.box, mid)) ?? scenesRef.current[0];
    if (!s) return setSaid(ss.rulerOutside);
    const at = inside(s.box, mid) ? mid : [s.box.x + s.box.width / 2, s.box.y + s.box.height / 2];
    put({ scene: s.id, points: [snapIn(s, at as Pt)] }, true);
  };
  const back = (): void => {
    const r = mineRef.current;
    if (!r) return;
    put(r.points.length <= 1 ? null : { scene: r.scene, points: r.points.slice(0, -1) }, true);
  };

  return (
    <div
      className="board-ruler"
      ref={root}
      role="group"
      aria-label={ss.rulerGroup}
      aria-describedby="board-ruler-help"
      tabIndex={0}
      data-testid="board-ruler"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={(e) => {
        touches.current.delete(e.pointerId);
        down.current = null;
      }}
      onKeyDown={onKey}
      onWheel={(e) => {
        const a = api.current;
        if (!a) return;
        const st = a.getAppState();
        a.updateScene({ appState: { scrollX: st.scrollX - e.deltaX / st.zoom.value, scrollY: st.scrollY - e.deltaY / st.zoom.value } as never });
      }}
    >
      <div className="board-ruler-bar" onPointerDown={(e) => e.stopPropagation()}>
        <span id="board-ruler-help" className="sr-only">
          {ss.rulerStart}
        </span>
        <span className="board-ruler-help" aria-hidden="true" data-testid="board-ruler-text">
          {shown || ss.rulerStart}
        </span>
        <span className="sr-only" role="status" aria-live="polite" data-testid="board-ruler-said">
          {said}
        </span>
        <button type="button" onClick={back} disabled={!mine} data-testid="board-ruler-back">
          {ss.rulerBack}
        </button>
        <button type="button" onClick={() => put(null, true)} disabled={!mine} data-testid="board-ruler-clear">
          {ss.rulerClear}
        </button>
        <button type="button" onClick={onDone} data-testid="board-ruler-done">
          {ss.rulerDone}
        </button>
      </div>
    </div>
  );
}
