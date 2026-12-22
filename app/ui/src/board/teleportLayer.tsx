// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The teleport points' editor (ADR 0121 item 21, step T14): a layer over
// the board for who runs the scene. A click (a tap) in a scene puts the
// first point — at its cell's centre when the grid snaps — and a second
// click, in the same scene or another (the board pans and zooms freely
// meanwhile: the wheel, a pinch, two fingers), puts its pair; both are
// written at once, one step of the board's history, two-way unless "Só
// ida" is on, shown to the players when "Visível aos jogadores" is. A point
// on a wall (nearer than a quarter of a cell) is refused, said in words.
// A click on a point picks it: beside it, shown or hidden, one-way or both
// ways, linked again (a point with no pair), removed. Esc gives up a
// half-made link, then lets the picked point go, then closes the editor.
// Everything the pointer does the keyboard does (a crosshair moved by the
// arrows, Enter to act), and every action has a labelled button.

import { CaptureUpdateAction, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type KeyboardEvent as ReactKey, type PointerEvent as ReactPointer, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Chip, EditBar, EditToggle, balloonRoom } from "./editBar";
import { railedNow } from "./railState";
import { type Pt, fromGridSpace } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { type BoardPoint, type Changed, type End, type TpSource, link, pairOf, pointNear, refusal, removePoint, sceneAtPoint, setFar, setShown, setWay, snapped, wayOf } from "./teleportEdit";
import { shiftHeld } from "./shiftHeld";
import { boardName } from "./teleportFar";
import { TeleportFarPicker } from "./teleportFarPicker";
import { hitReach, iconPx } from "./playHit";
import { type TpLook, TP_RADIUS } from "./teleportDraw";
import { type TeleportStrings } from "./teleportStrings";
import { ICO } from "./tools";
import { Ico } from "./vttUi";
import { sayTool, toolClosed } from "./doneLine";

/** How near a click must be to a point, in screen pixels (past its disc);
 *  a finger's reach is 44 px across at any zoom (playHit.ts). */
const TAP_PX = 6;
const NO_GRID_CELL = 50;

type Pending = { end: End; scene: string; name: string; x: number; y: number };
type Ui = { pending: Pending | null; picked: string | null; cursor: { scene: string; x: number; y: number } | null };
type Switch = { on: boolean; toggle: () => void };

type Props = {
  ts: TeleportStrings;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  scenes: readonly TpSource[];
  points: readonly BoardPoint[];
  look: RefObject<TpLook>;
  paint: () => void;
  /** An edit of the scenes as they are now, written in one step. */
  edit: (f: (scenes: readonly TpSource[]) => Changed) => void;
  oneWay: Switch;
  shown: Switch;
  onDone: () => void;
  status: (text: string) => void;
  watch: (cb: (v: ViewNow) => void) => () => void;
  /** This board's path (a point to another board never names it). */
  here?: string | null;
  /** The points leading to a board or a point no longer there. */
  orphans?: ReadonlySet<string>;
  /** The players at the table who do not see a board, by name: a point to
   *  it does not take their tokens. */
  blind?: (board: string) => readonly string[];
};

const coarse = (): boolean => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true;

export function TeleportLayer({ ts, api, scenes, points, look, paint, edit, oneWay, shown, onDone, status, watch, here = null, orphans = new Set(), blind = () => [] }: Props): JSX.Element {
  const [farOpen, setFarOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const balloon = useRef<HTMLDivElement>(null);
  const [ui, setUiState] = useState<Ui>({ pending: null, picked: null, cursor: null });
  const uiRef = useRef(ui);
  const [said, setSaid] = useState("");
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const pointsRef = useRef(points);
  pointsRef.current = points;
  const down = useRef<{ id: number; x: number; y: number; many: boolean } | null>(null);
  const touches = useRef(new Set<number>());

  const setUi = (to: Partial<Ui>): void => {
    uiRef.current = { ...uiRef.current, ...to };
    setUiState(uiRef.current);
    const u = uiRef.current;
    look.current = { picked: u.picked, pending: u.pending ? { x: u.pending.x, y: u.pending.y } : null, cursor: u.cursor };
    paint();
  };
  const say = (t: string): void => {
    setSaid(t);
    sayTool(status, t);
  };
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
    setUi({});
    return () => toolClosed(document.getElementById("status"));
  }, []);
  // A point picked that went (removed, undone): let go.
  useEffect(() => {
    if (ui.picked && !points.some((p) => p.id === ui.picked)) setUi({ picked: null });
  }, [points]);

  const zoom = (): number => api.current?.getAppState().zoom.value ?? 1;
  const nameOf = (id: string): string => scenesRef.current.find((s) => s.id === id)?.name ?? "";

  /** One act at a board point: the second end, a point picked, or the first end. */
  const act = (p: Pt, key: boolean, touch = false): void => {
    const u = uiRef.current;
    const reach = Math.max(hitReach(zoom(), touch, iconPx(TP_RADIUS, zoom()) + 6), 1);
    const s = sceneAtPoint(scenesRef.current, p);
    const cell = s?.scene.grid?.size ?? NO_GRID_CELL;
    const near = pointNear(pointsRef.current, p, key ? Math.max(reach, cell / 2) : reach);
    if (u.pending) {
      if (near) return say(ts.refused("taken"));
      if (!s) return say(ts.outside);
      const rel = snapped(s.scene.grid, [p[0] - s.box.x, p[1] - s.box.y], !key && shiftHeld());
      const why = refusal(s, rel, pointsRef.current);
      if (why) return say(ts.refused(why));
      const pend = u.pending;
      let ok = false;
      edit((now) => {
        const r = link(now, pend.end, { scene: s.id, at: rel }, { oneWay: oneWay.on, shown: shown.on });
        ok = r.changed.size > 0;
        return r.changed;
      });
      setUi({ pending: null, picked: null });
      if (ok) say(ts.linked(pend.name, s.name, oneWay.on));
      return;
    }
    if (near) {
      setUi({ picked: near.id });
      return say(`${ts.point}: ${describe(near)}`);
    }
    if (!s) {
      setUi({ picked: null });
      return say(scenesRef.current.length === 0 ? ts.noScene : ts.outside);
    }
    const rel = snapped(s.scene.grid, [p[0] - s.box.x, p[1] - s.box.y], !key && shiftHeld());
    const why = refusal(s, rel, pointsRef.current);
    if (why) return say(ts.refused(why));
    setUi({ picked: null, pending: { end: { scene: s.id, at: rel }, scene: s.id, name: s.name, x: s.box.x + rel[0], y: s.box.y + rel[1] } });
    say(ts.firstPlaced(s.name));
  };

  const describe = (p: BoardPoint): string => {
    if (p.board !== undefined) return ts.describeFar(boardName(p.board), orphans.has(p.id), p.shown);
    const q = pairOf(pointsRef.current, p.id);
    return ts.describe(wayOf(pointsRef.current, p.id), q ? q.sceneName : null, p.shown);
  };
  const picked = (): BoardPoint | null => pointsRef.current.find((p) => p.id === uiRef.current.picked) ?? null;
  const cancel = (): void => {
    setUi({ pending: null });
    say(ts.cancelled);
  };
  const remove = (): void => {
    const p = picked();
    if (!p) return;
    edit((now) => removePoint(now, p.id));
    setUi({ picked: null });
    say(ts.removed);
  };
  const toggleShown = (): void => {
    const p = picked();
    if (!p) return;
    edit((now) => setShown(now, p.id, !p.shown));
    say(p.shown ? ts.nowHidden : ts.nowShown);
  };
  const toggleWay = (): void => {
    const p = picked();
    if (!p) return;
    const both = wayOf(pointsRef.current, p.id) !== "both";
    edit((now) => setWay(now, p.id, both));
    say(both ? ts.nowBoth : ts.nowOneWay);
  };
  const linkFar = (far: { board: string; to: string } | null): void => {
    const p = picked();
    setFarOpen(false);
    if (!p) return;
    edit((now) => setFar(now, p.id, far));
    say(far ? [ts.linkedFar(boardName(far.board)), ts.farBlind(blind(far.board), boardName(far.board))].filter((t) => t !== "").join(" ") : ts.unlinkedFar);
    root.current?.focus({ preventScroll: true });
  };
  /** The view to the next point whose far end is gone, picked: its balloon
   *  links it again or removes it. */
  const seenOrphan = useRef<string | null>(null);
  const toOrphan = (): void => {
    const a = api.current;
    const lost = pointsRef.current.filter((p) => orphans.has(p.id));
    const p = lost[(lost.findIndex((x) => x.id === seenOrphan.current) + 1) % lost.length];
    if (!a || !p) return;
    seenOrphan.current = p.id;
    const st = a.getAppState();
    const z = st.zoom.value;
    a.updateScene({ appState: { scrollX: st.width / (2 * z) - p.x, scrollY: st.height / (2 * z) - p.y }, captureUpdate: CaptureUpdateAction.NEVER });
    setUi({ picked: p.id });
    say(`${ts.point}: ${describe(p)}`);
    root.current?.focus({ preventScroll: true });
  };
  const relink = (): void => {
    const p = picked();
    if (!p) return;
    setUi({ picked: null, pending: { end: { id: p.id }, scene: p.scene, name: p.sceneName, x: p.x, y: p.y } });
    say(ts.firstPlaced(p.sceneName));
  };

  const board = (e: { clientX: number; clientY: number }): Pt | null => {
    const a = api.current;
    if (!a) return null;
    const p = viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, a.getAppState());
    return [p.x, p.y];
  };
  // A press acts when it is let go without moving, and never under a
  // second finger (two fingers zoom and pan the board, boardNav.ts).
  const onDown = (e: ReactPointer<HTMLDivElement>): void => {
    if (e.pointerType === "touch") touches.current.add(e.pointerId);
    if (touches.current.size > 1) {
      if (down.current) down.current.many = true;
      return;
    }
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    root.current?.focus({ preventScroll: true });
    down.current = { id: e.pointerId, x: e.clientX, y: e.clientY, many: false };
  };
  const onUp = (e: ReactPointer<HTMLDivElement>): void => {
    touches.current.delete(e.pointerId);
    const d = down.current;
    if (!d || d.id !== e.pointerId) return;
    down.current = null;
    if (d.many || Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_PX) return;
    const p = board(e);
    if (p) act(p, false, e.pointerType === "touch");
  };

  /** The crosshair: in the scene of the view's middle the first time. */
  const crosshair = (): { scene: string; x: number; y: number } | null => {
    const c = uiRef.current.cursor;
    if (c && scenesRef.current.some((s) => s.id === c.scene)) return c;
    const st = api.current?.getAppState();
    const mid: Pt = st ? [-st.scrollX + st.width / (2 * st.zoom.value), -st.scrollY + st.height / (2 * st.zoom.value)] : [0, 0];
    const s = sceneAtPoint(scenesRef.current, mid) ?? scenesRef.current[0];
    if (!s) return null;
    const at: Pt = sceneAtPoint([s], mid) ? mid : [s.box.x + s.box.width / 2, s.box.y + s.box.height / 2];
    const rel = snapped(s.scene.grid, [at[0] - s.box.x, at[1] - s.box.y]);
    return { scene: s.id, x: s.box.x + rel[0], y: s.box.y + rel[1] };
  };
  const onKey = (e: ReactKey<HTMLDivElement>): void => {
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    const stop = (): void => {
      e.preventDefault();
      e.stopPropagation();
    };
    const u = uiRef.current;
    if (k === "Escape") {
      stop();
      if (u.pending) return cancel();
      if (u.picked) return setUi({ picked: null });
      // On the rail Esc never leaves the mode (ADR 0124 item 6).
      return railedNow.on ? undefined : onDone();
    }
    if (k.startsWith("Arrow")) {
      stop();
      const c = crosshair();
      if (!c) return;
      const s = scenesRef.current.find((x) => x.id === c.scene);
      if (!s) return;
      const g = s.scene.grid;
      const step = (e.shiftKey ? 5 : 1) * (g?.size ?? NO_GRID_CELL);
      const sx = k === "ArrowLeft" ? -step : k === "ArrowRight" ? step : 0;
      const sy = k === "ArrowUp" ? -step : k === "ArrowDown" ? step : 0;
      // A column or a row of the grid as it lies (stretched, turned).
      const o = g ? fromGridSpace(g, [0, 0]) : [0, 0];
      const q = g ? fromGridSpace(g, [sx, sy]) : [sx, sy];
      const [dx, dy] = [q[0]! - o[0]!, q[1]! - o[1]!];
      const to: Pt = u.cursor ? [c.x + dx, c.y + dy] : [c.x, c.y];
      const there = sceneAtPoint(scenesRef.current, to) ?? s;
      const rel = snapped(there.scene.grid, [to[0] - there.box.x, to[1] - there.box.y]);
      setUi({ cursor: { scene: there.id, x: there.box.x + rel[0], y: there.box.y + rel[1] } });
      say(ts.cursor(there.name));
      return;
    }
    if (k === "Enter" || k === " ") {
      stop();
      const c = crosshair();
      if (!c) return;
      if (!u.cursor) setUi({ cursor: c });
      return act([c.x, c.y], true);
    }
    if ((k === "Delete" || k === "Backspace") && u.picked) {
      stop();
      remove();
    }
  };

  /** The balloon beside its point, inside the board, never over the bar. */
  const place = (): void => {
    const b = balloon.current;
    const r = root.current;
    const a = api.current;
    const p = picked();
    if (!b || !r || !a || !p) return;
    const st = a.getAppState();
    const z = st.zoom.value;
    const sx = (p.x + st.scrollX) * z;
    const sy = (p.y + st.scrollY) * z;
    const { lo, hi, left: minX, right: maxX } = balloonRoom(r);
    const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(v, Math.max(min, max)));
    let y = sy + iconPx(TP_RADIUS, z) + 12;
    if (y + b.offsetHeight > hi) y = sy - iconPx(TP_RADIUS, z) - 12 - b.offsetHeight;
    b.style.transform = `translate(${Math.round(clamp(sx - b.offsetWidth / 2, minX, maxX - b.offsetWidth))}px, ${Math.round(clamp(y, lo, hi - b.offsetHeight))}px)`;
  };
  useLayoutEffect(place);
  useEffect(() => watch(() => place()), [watch]);

  const sel = ui.picked ? (points.find((p) => p.id === ui.picked) ?? null) : null;
  const way = sel ? wayOf(points, sel.id) : "none";
  const chips: Chip[] = ui.pending ? [{ label: ts.cancel, run: cancel, testId: "board-tp-cancel", icon: "close" }] : [];
  // The points whose far end is gone, said until he picks one or begins a
  // link (bare words over the map, 2026-12-22: unread on a dark one).
  const lost =
    orphans.size > 0 && !sel && !ui.pending ? (
      <div className="board-edit-hint board-edit-ask" role="status" aria-live="polite" data-testid="board-tp-orphans">
        <span className="board-edit-hint-text">{ts.orphans(orphans.size)}</span>
        <button type="button" className="board-edit-chip" onClick={toOrphan} data-testid="board-tp-to-orphan">
          {ts.toOrphan(orphans.size)}
        </button>
      </div>
    ) : null;
  const unseen = sel?.board !== undefined && !orphans.has(sel.id) ? ts.farBlind(blind(sel.board), boardName(sel.board)) : "";
  const hint = ts.hint(ui.pending ? "second" : sel ? "picked" : "first", coarse());

  return (
    <div
      className="board-walls board-teleports"
      ref={root}
      role="group"
      aria-label={ts.group}
      aria-describedby="board-tp-help"
      tabIndex={0}
      data-testid="board-teleports"
      data-pending={ui.pending ? "1" : undefined}
      onPointerDown={onDown}
      onPointerUp={onUp}
      onPointerCancel={(e) => {
        touches.current.delete(e.pointerId);
        down.current = null;
      }}
      onKeyDown={onKey}
    >
      <span id="board-tp-help" className="sr-only">
        {ts.help}
      </span>
      <span className="sr-only" role="status" aria-live="polite" data-testid="board-tp-said">
        {said}
      </span>
      <EditBar icon={ICO.teleport} title={ts.tool} count={ts.count(points.length)} countTestId="board-tp-count" more={null} doneLabel={ts.done} doneTestId="board-tp-done" onDone={onDone} hint={hint} chips={chips} ask={lost}>
        <EditToggle label={ts.oneWay} title={ts.oneWayTitle} d={oneWay.on ? ICO.arrow : ICO.swap} pressed={oneWay.on} onClick={oneWay.toggle} testId="board-tp-oneway" className="board-tp-switch" />
        <EditToggle label={ts.shown} title={ts.shownTitle} icon={shown.on ? "eye" : "eyeOff"} pressed={shown.on} onClick={shown.toggle} testId="board-tp-shown" className="board-tp-switch" />
      </EditBar>
      {sel && (
        <div
          ref={balloon}
          className="board-edit-balloon"
          role="group"
          aria-label={`${ts.point}: ${sel.board !== undefined ? ts.describeFar(boardName(sel.board), orphans.has(sel.id), sel.shown) : ts.describe(way, pairOf(points, sel.id)?.sceneName ?? null, sel.shown)}`}
          data-testid="board-tp-picked"
          data-picked={sel.id}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") {
              e.preventDefault();
              setUi({ picked: null });
              root.current?.focus({ preventScroll: true });
            }
          }}
        >
          <span className="board-edit-balloon-name">{ts.point}</span>
          <label className="board-edit-check">
            <input type="checkbox" checked={sel.shown} onChange={toggleShown} data-testid="board-tp-point-shown" />
            <Ico name={sel.shown ? "eye" : "eyeOff"} />
            {ts.shown}
          </label>
          {sel.board !== undefined ? (
            <button type="button" className="board-edit-btn" title={ts.unlinkedFar} onClick={() => linkFar(null)} data-testid="board-tp-far-unlink">
              <Ico name="close" />
              {ts.farUnlink}
            </button>
          ) : null}
          <button type="button" className="board-edit-btn" title={ts.farTitleBtn} onClick={() => setFarOpen(true)} data-testid="board-tp-far">
            <Ico d={ICO.teleport} />
            {ts.far}
          </button>
          {sel.board !== undefined ? null : way === "none" ? (
            <button type="button" className="board-edit-btn" title={ts.relinkTitle} onClick={relink} data-testid="board-tp-relink">
              <Ico name="link" />
              {ts.relink}
            </button>
          ) : (
            <button type="button" className="board-edit-btn" aria-pressed={way !== "both"} title={way === "both" ? ts.makeOneWay : ts.makeBoth} onClick={toggleWay} data-testid="board-tp-way">
              <Ico d={way === "both" ? ICO.swap : ICO.arrow} />
              {ts.oneWay}
            </button>
          )}
          <button type="button" className="board-edit-btn is-danger" title={ts.removeTitle} onClick={remove} data-testid="board-tp-remove">
            <Ico name="trash" />
            {ts.remove}
          </button>
          {unseen !== "" && (
            <span className="board-edit-balloon-note" data-testid="board-tp-far-blind">
              {unseen}
            </span>
          )}
        </div>
      )}
      {farOpen && sel && <TeleportFarPicker ts={ts} here={here} onPick={linkFar} onClose={() => setFarOpen(false)} />}
    </div>
  );
}
