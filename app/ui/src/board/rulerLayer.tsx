// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The layer that takes the ruler's gestures (ADR 0121 item 3, step T3),
// over the board while the ruler is on, as VTT users expect it (the triage
// of 2026-11-19, item 3): a drag measures a straight line; while dragging,
// a click (another mouse button), a second finger's tap or Space adds a
// waypoint where the line has got to; releasing ends that measurement,
// which stays shown until the next drag, Esc or Pronto. A click with no
// drag changes nothing. The keyboard measures by cells (arrows move the
// last point, Enter fixes it, Backspace takes it back, Esc clears;
// reachable with Tab, announced by a status line). The points are the
// centres of cells of the scene the first one lies in. A pinch or a wheel
// is the board's (boardNav.ts): two fingers moving move the view, never
// the ruler. Its bar is the other tools' one (editBar.tsx, 2026-11-18): the
// name, the reading, Pronto, and one short line with its two buttons.

import { viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type KeyboardEvent as ReactKey, type PointerEvent as ReactPointer, type RefObject, useEffect, useRef, useState } from "react";
import { type Ruler, reading, released, snapToCell, stepKey, withWaypoint } from "./ruler";
import { type Box, type Grid, type Pt } from "./scene";
import { type SceneStrings } from "./sceneStrings";
import { EditBar } from "./editBar";
import { railedNow } from "./railState";
import { SECOND_TAP } from "./boardNav";
import { ICO } from "./tools";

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
  /** The Medir mode's choice, *Régua · Área* (`areaLayer.tsx`), first in its bar. */
  measure?: JSX.Element;
};

const TAP_PX = 6;

const inside = (b: Box, p: Pt): boolean => p[0] >= b.x && p[0] <= b.x + b.width && p[1] >= b.y && p[1] <= b.y + b.height;

export function RulerLayer({ ss, lang, api, scenes, mine, setMine, onDone, measure }: Props): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState("");
  const [shown, setShown] = useState("");
  /** The drag measuring now: its pointer, the buttons it holds (another
   *  pressed is a click, a waypoint) and the scene it measures on. */
  const down = useRef<{ id: number; buttons: number; scene: RulerScene; x: number; y: number; from: Pt; begun: boolean } | null>(null);

  const touches = useRef(new Set<number>());
  const mineRef = useRef(mine);
  mineRef.current = mine;
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;

  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);
  // A second finger's tap while a finger drags (boardNav.ts): a waypoint.
  const waypointRef = useRef<() => void>(() => {});
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const tap = (): void => waypointRef.current();
    el.addEventListener(SECOND_TAP, tap);
    return () => el.removeEventListener(SECOND_TAP, tap);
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
    // Known at once: the same event may go on from it (a waypoint, then the
    // move that carried it).
    mineRef.current = r;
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

  /** A waypoint where the drag's line has got to. */
  const waypoint = (): void => {
    if (down.current && !down.current.begun) return;
    const r = mineRef.current;
    const next = r ? withWaypoint(r.points) : null;
    if (r && next) put({ scene: r.scene, points: next }, true);
  };

  waypointRef.current = waypoint;

  const onDown = (e: ReactPointer<HTMLDivElement>): void => {
    if (e.pointerType === "touch") {
      touches.current.add(e.pointerId);
      // A second finger is the board's (boardNav.ts): a pinch, or a tap
      // told back as SECOND_TAP, a waypoint.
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
    const scene = scenesRef.current.find((s) => inside(s.box, p)) ?? null;
    if (!scene) {
      setSaid(ss.rulerOutside);
      return;
    }
    try {
      root.current?.setPointerCapture?.(e.pointerId);
    } catch {
      // A pointer the browser no longer knows: the drag goes on uncaptured.
    }
    // A new measurement once the press moves; a press with no drag leaves
    // the last one as it was.
    down.current = { id: e.pointerId, buttons: e.buttons, scene, x: e.clientX, y: e.clientY, from: snapIn(scene, p), begun: false };
  };
  const onMove = (e: ReactPointer<HTMLDivElement>): void => {
    const d = down.current;
    if (!d || d.id !== e.pointerId) return;
    if (e.pointerType === "mouse") {
      // Another mouse button pressed while dragging: a click, a waypoint.
      if ((e.buttons & ~d.buttons) !== 0) waypoint();
      d.buttons = e.buttons;
      // The drag's own button let go while another is held: released.
      if ((e.buttons & 1) === 0) return finish();
    }
    const p = board(e);
    if (!p) return;
    const end = snapIn(d.scene, p);
    if (!d.begun) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= TAP_PX) return;
      // The drag begins: the last measurement goes.
      d.begun = true;
      put({ scene: d.scene.id, points: [d.from] }, false);
    }
    const r = mineRef.current;
    if (!r) return;
    const fixed = r.points.length >= 2 ? r.points.slice(0, -1) : r.points;
    const from = fixed[fixed.length - 1]!;
    put({ scene: r.scene, points: from[0] === end[0] && from[1] === end[1] && fixed.length === 1 ? fixed : [...fixed, end] }, false);
  };
  const onUp = (e: ReactPointer<HTMLDivElement>): void => {
    touches.current.delete(e.pointerId);
    const d = down.current;
    if (!d || d.id !== e.pointerId) return;
    finish();
  };
  /** Released: this measurement ends, and stays shown. */
  const finish = (): void => {
    const d = down.current;
    down.current = null;
    if (!d?.begun) return;
    const r = mineRef.current;
    if (!r) return;
    const kept = released(r.points);
    put(kept ? { scene: r.scene, points: kept } : null, true);
  };

  const onKey = (e: ReactKey<HTMLDivElement>): void => {
    const r = mineRef.current;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (r) put(null, true);
      // On the rail Esc never leaves the mode (ADR 0124 item 6).
      else if (!railedNow.on) onDone();
      return;
    }
    if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      back();
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      // While dragging: a waypoint where the line has got to.
      if (down.current) return waypoint();
      if (!r) return start();
      const next = withWaypoint(r.points);
      if (next) put({ scene: r.scene, points: next }, true);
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
      // The right button is a waypoint while dragging, never a menu.
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={onKey}
    >
      <span id="board-ruler-help" className="sr-only">
        {ss.rulerStart}
      </span>
      <span className="sr-only" role="status" aria-live="polite" data-testid="board-ruler-said">
        {said}
      </span>
      <EditBar
        icon={ICO.ruler}
        title={ss.ruler}
        count={shown || ss.rulerNone}
        countTestId="board-ruler-text"
        more={null}
        doneLabel={ss.rulerDone}
        doneTestId="board-ruler-done"
        onDone={onDone}
        hint={window.matchMedia?.("(pointer: coarse)").matches ? ss.rulerHintTouch : ss.rulerHint}
        chips={[
          { label: ss.rulerBack, icon: "undo", run: back, testId: "board-ruler-back", disabled: !mine, tool: true },
          { label: ss.rulerClear, icon: "trash", run: () => put(null, true), testId: "board-ruler-clear", disabled: !mine, tool: true },
        ]}
      >
        {measure ?? null}
      </EditBar>
    </div>
  );
}
