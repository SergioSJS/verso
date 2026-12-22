// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The lights' editor (ADR 0121 item 11, step T13; ADR 0124's Iluminação
// mode): a layer over the board for who runs the scene. A click (a tap) in
// a scene puts a light — at its cell's centre when the grid snaps — a
// torch's radii to start; a click on a light picks it, a drag moves it
// (written once, on release); beside it its bright and dim radii in the
// grid's units, its colour, removed. The bar holds the scene's darkness:
// Dia · Penumbra · Escuro (the scene of the light picked, else the scene in
// the view's middle). Everything the pointer does the keyboard does (a
// crosshair moved by the arrows, Enter to act, Delete to remove), and every
// action has a labelled button. Each change is one step of the board's
// history.

import { viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type KeyboardEvent as ReactKey, type PointerEvent as ReactPointer, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { EditBar, Segmented, balloonRoom } from "./editBar";
import { type BoardLight, LEVELS, type LightLevel, addLight, levelOf, lightNear, moveLight, removeLight, setLevel, setLight } from "./lights";
import { type LightLook, HALF, LIGHT_RADIUS, MOON, SUN } from "./lightDraw";
import { type LightStrings } from "./lightStrings";
import { hitReach, iconPx } from "./playHit";
import { railedNow } from "./railState";
import { type Pt, fromGridSpace, numberText } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { type Changed, type TpSource, sceneAtPoint, snapped } from "./teleportEdit";
import { shiftHeld } from "./shiftHeld";
import { Ico } from "./vttUi";
import { sayTool, toolClosed } from "./doneLine";
import { colourOf, numberAtLeast } from "./commitBind";
import { CommitInput } from "./commitInput";

const TAP_PX = 6;
const NO_GRID_CELL = 50;

type Props = {
  ls: LightStrings;
  lang: string;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  scenes: readonly TpSource[];
  lights: readonly BoardLight[];
  look: RefObject<LightLook>;
  /** A light dragged, drawn where it is now (null: none). */
  dragged: RefObject<{ id: string; x: number; y: number } | null>;
  paint: () => void;
  edit: (f: (scenes: readonly TpSource[]) => Changed) => void;
  onDone: () => void;
  status: (text: string) => void;
  watch: (cb: (v: ViewNow) => void) => () => void;
};

const coarse = (): boolean => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true;

export function LightLayer({ ls, lang, api, scenes, lights, look, dragged, paint, edit, onDone, status, watch }: Props): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const balloon = useRef<HTMLDivElement>(null);
  const [picked, setPickedState] = useState<string | null>(null);
  const [cursor, setCursorState] = useState<{ scene: string; x: number; y: number } | null>(null);
  const [said, setSaid] = useState("");
  const [, setTick] = useState(0);
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const lightsRef = useRef(lights);
  lightsRef.current = lights;
  const down = useRef<{ id: number; x: number; y: number; many: boolean; light: string | null } | null>(null);
  const touches = useRef(new Set<number>());

  const show = (p: string | null, c: { scene: string; x: number; y: number } | null): void => {
    look.current = { picked: p, cursor: c };
    paint();
  };
  const setPicked = (p: string | null): void => {
    setPickedState(p);
    show(p, cursor);
  };
  const setCursor = (c: { scene: string; x: number; y: number } | null): void => {
    setCursorState(c);
    show(picked, c);
  };
  const say = (t: string): void => {
    setSaid(t);
    sayTool(status, t);
  };
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
    show(null, null);
    return () => toolClosed(document.getElementById("status"));
  }, []);
  useEffect(() => {
    if (picked && !lights.some((l) => l.id === picked)) setPicked(null);
  }, [lights]);
  // The view moved: the scene in its middle may be another.
  useEffect(() => watch(() => setTick((n) => n + 1)), [watch]);

  const zoom = (): number => api.current?.getAppState().zoom.value ?? 1;
  const board = (e: { clientX: number; clientY: number }): Pt | null => {
    const a = api.current;
    if (!a) return null;
    const p = viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, a.getAppState());
    return [p.x, p.y];
  };
  const middle = (): Pt => {
    const st = api.current?.getAppState();
    return st ? [-st.scrollX + st.width / (2 * st.zoom.value), -st.scrollY + st.height / (2 * st.zoom.value)] : [0, 0];
  };

  /** One act at a board point: a light picked, or a light put. */
  const act = (p: Pt, key: boolean, touch = false): void => {
    const reach = Math.max(hitReach(zoom(), touch, iconPx(LIGHT_RADIUS, zoom()) + 6), 1);
    const s = sceneAtPoint(scenesRef.current, p);
    const cell = s?.scene.grid?.size ?? NO_GRID_CELL;
    const near = lightNear(lightsRef.current, p, key ? Math.max(reach, cell / 2) : reach);
    if (near) {
      setPicked(near.id);
      return say(`${ls.light}: ${describe(near)}`);
    }
    if (!s) {
      setPicked(null);
      return say(scenesRef.current.length === 0 ? ls.noScene : ls.outside);
    }
    const rel = snapped(s.scene.grid, [p[0] - s.box.x, p[1] - s.box.y], !key && shiftHeld());
    let id: string | null = null;
    edit((now) => {
      const r = addLight(now, [s.box.x + rel[0], s.box.y + rel[1]]);
      id = r.id;
      return r.changed;
    });
    if (id) setPicked(id);
    say(ls.placed(s.name));
  };

  const unitOf = (scene: string): string => scenesRef.current.find((s) => s.id === scene)?.scene.grid?.unit ?? "";
  const describe = (l: BoardLight): string => {
    const u = unitOf(l.scene);
    return ls.describe(`${numberText(l.bright, lang)} ${u}`.trim(), `${numberText(l.dim, lang)} ${u}`.trim());
  };
  const sel = picked ? (lights.find((l) => l.id === picked) ?? null) : null;
  const remove = (): void => {
    if (!sel) return;
    const id = sel.id;
    edit((now) => removeLight(now, id));
    setPicked(null);
    say(ls.removed);
  };

  // A press on a light drags it; one elsewhere acts when let go without
  // moving. Never under a second finger (two fingers move the board).
  const onDown = (e: ReactPointer<HTMLDivElement>): void => {
    if (e.pointerType === "touch") touches.current.add(e.pointerId);
    if (touches.current.size > 1) {
      if (down.current) down.current.many = true;
      dragged.current = null;
      return;
    }
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    root.current?.focus({ preventScroll: true });
    const p = board(e);
    const reach = Math.max(hitReach(zoom(), e.pointerType === "touch", iconPx(LIGHT_RADIUS, zoom()) + 6), 1);
    const on = p ? lightNear(lightsRef.current, p, reach) : null;
    down.current = { id: e.pointerId, x: e.clientX, y: e.clientY, many: false, light: on?.id ?? null };
    if (on) e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: ReactPointer<HTMLDivElement>): void => {
    const d = down.current;
    if (!d || d.id !== e.pointerId || d.many || !d.light) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= TAP_PX && !dragged.current) return;
    const p = board(e);
    if (!p) return;
    dragged.current = { id: d.light, x: p[0], y: p[1] };
    paint();
  };
  const onUp = (e: ReactPointer<HTMLDivElement>): void => {
    touches.current.delete(e.pointerId);
    const d = down.current;
    if (!d || d.id !== e.pointerId) return;
    down.current = null;
    const drag = dragged.current;
    dragged.current = null;
    if (drag && !d.many) {
      const l = lightsRef.current.find((x) => x.id === drag.id);
      const s = l ? scenesRef.current.find((x) => x.id === l.scene) : undefined;
      if (l && s) {
        const rel = snapped(s.scene.grid, [drag.x - s.box.x, drag.y - s.box.y], shiftHeld());
        edit((now) => moveLight(now, drag.id, [s.box.x + rel[0], s.box.y + rel[1]]));
        setPicked(drag.id);
        say(ls.moved);
      }
      paint();
      return;
    }
    if (d.many || Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_PX) return;
    const p = board(e);
    if (p) act(p, false, e.pointerType === "touch");
  };

  const crosshair = (): { scene: string; x: number; y: number } | null => {
    if (cursor && scenesRef.current.some((s) => s.id === cursor.scene)) return cursor;
    const mid = middle();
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
    if (k === "Escape") {
      stop();
      if (picked) return setPicked(null);
      return railedNow.on ? undefined : onDone();
    }
    if (k.startsWith("Arrow")) {
      stop();
      const c = crosshair();
      const s = c ? scenesRef.current.find((x) => x.id === c.scene) : undefined;
      if (!c || !s) return;
      const g = s.scene.grid;
      const step = (e.shiftKey ? 5 : 1) * (g?.size ?? NO_GRID_CELL);
      const sx = k === "ArrowLeft" ? -step : k === "ArrowRight" ? step : 0;
      const sy = k === "ArrowUp" ? -step : k === "ArrowDown" ? step : 0;
      const o = g ? fromGridSpace(g, [0, 0]) : [0, 0];
      const q = g ? fromGridSpace(g, [sx, sy]) : [sx, sy];
      const to: Pt = cursor ? [c.x + q[0]! - o[0]!, c.y + q[1]! - o[1]!] : [c.x, c.y];
      const there = sceneAtPoint(scenesRef.current, to) ?? s;
      const rel = snapped(there.scene.grid, [to[0] - there.box.x, to[1] - there.box.y]);
      setCursor({ scene: there.id, x: there.box.x + rel[0], y: there.box.y + rel[1] });
      say(ls.cursor(there.name));
      return;
    }
    if (k === "Enter" || k === " ") {
      stop();
      const c = crosshair();
      if (!c) return;
      if (!cursor) setCursor(c);
      return act([c.x, c.y], true);
    }
    if ((k === "Delete" || k === "Backspace") && picked) {
      stop();
      remove();
    }
  };

  /** The balloon beside its light, inside the board, never over the bar. */
  const place = (): void => {
    const b = balloon.current;
    const r = root.current;
    const a = api.current;
    if (!b || !r || !a || !sel) return;
    const st = a.getAppState();
    const z = st.zoom.value;
    const sx = (sel.x + st.scrollX) * z;
    const sy = (sel.y + st.scrollY) * z;
    const { lo, hi, left: minX, right: maxX } = balloonRoom(r);
    const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(v, Math.max(min, max)));
    let y = sy + iconPx(LIGHT_RADIUS, z) + 12;
    if (y + b.offsetHeight > hi) y = sy - iconPx(LIGHT_RADIUS, z) - 12 - b.offsetHeight;
    b.style.transform = `translate(${Math.round(clamp(sx - b.offsetWidth / 2, minX, maxX - b.offsetWidth))}px, ${Math.round(clamp(y, lo, hi - b.offsetHeight))}px)`;
  };
  useLayoutEffect(place);
  useEffect(() => watch(() => place()), [watch, sel]);

  // The scene whose darkness the bar sets: the picked light's, else the
  // one in the view's middle, else the first.
  const target = (sel ? scenes.find((s) => s.id === sel.scene) : undefined) ?? sceneAtPoint(scenes, middle()) ?? scenes[0];
  const level: LightLevel = target ? levelOf(target.scene) : "daylight";
  const pick = (l: LightLevel): void => {
    if (!target) return;
    const id = target.id;
    edit((now) => setLevel(now, id, l));
    say(ls.levelSaid(target.name, l));
  };
  const items = LEVELS.map((l) => ({ id: l, label: ls.levelName[l], title: ls.levelTitle[l], d: l === "daylight" ? SUN : l === "dim" ? HALF : MOON, testId: `board-light-level-${l}` }));
  // The balloon's fields write once, when the edit is done (Fable
  // 2026-11-21 board-ui I4): a radius when the field is left or Enter is
  // pressed, never 0 between two digits; a colour when the picker closes.
  const radius = (k: "bright" | "dim", n: number): void => {
    if (!sel) return;
    const id = sel.id;
    edit((now) => setLight(now, id, { [k]: n }));
  };
  const nonNegative = numberAtLeast(0);
  const unit = sel ? unitOf(sel.scene) : "";
  // The picked light's radii said again once they change (the balloon's
  // fields, an undo): the status line kept the old ones until the next act
  // (the real-app retest of 2026-11-22).
  const radii = sel ? `${sel.id}:${sel.bright}:${sel.dim}` : "";
  const radiiWere = useRef(radii);
  useEffect(() => {
    const was = radiiWere.current;
    radiiWere.current = radii;
    if (!sel || was === radii || !was.startsWith(`${sel.id}:`)) return;
    say(`${ls.light}: ${describe(sel)}`);
  }, [radii]);

  return (
    <div
      className="board-walls board-lights"
      ref={root}
      role="group"
      aria-label={ls.group}
      aria-describedby="board-light-help"
      tabIndex={0}
      data-testid="board-lights"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={(e) => {
        touches.current.delete(e.pointerId);
        down.current = null;
        dragged.current = null;
        paint();
      }}
      onKeyDown={onKey}
    >
      <span id="board-light-help" className="sr-only">
        {ls.help}
      </span>
      <span className="sr-only" role="status" aria-live="polite" data-testid="board-light-said">
        {said}
      </span>
      <EditBar icon={SUN} title={target ? `${ls.tool} · ${target.name}` : ls.tool} count={ls.count(lights.length)} countTestId="board-light-count" more={null} doneLabel={ls.done} doneTestId="board-light-done" onDone={onDone} hint={ls.hint(sel ? "picked" : "place", coarse(), level === "dark")} chips={[]}>
        <Segmented label={ls.level} items={items.map(({ d, ...it }) => ({ ...it, icon: d }))} value={level} onPick={pick} className="board-light-level" />
      </EditBar>
      {sel && (
        <div
          ref={balloon}
          className="board-edit-balloon board-light-balloon"
          role="group"
          aria-label={`${ls.light}: ${describe(sel)}`}
          data-testid="board-light-picked"
          data-picked={sel.id}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") {
              e.preventDefault();
              setPicked(null);
              root.current?.focus({ preventScroll: true });
            }
          }}
        >
          {/* A small card (the real-Mac review of 2026-11-23: one wrapped row,
              Remover alone on a line): its name and Remover on top, the two
              radii side by side with their unit after, then colour and flicker. */}
          <div className="board-light-head">
            <span className="board-edit-balloon-name">{ls.light}</span>
            <button type="button" className="board-edit-btn is-danger" title={ls.removeTitle} onClick={remove} data-testid="board-light-remove">
              <Ico name="trash" />
              {ls.remove}
            </button>
          </div>
          <label className="board-light-field">
            <span>{ls.bright}</span>
            <span className="board-light-num">
              <CommitInput key={sel.id} type="number" min={0} step="any" inputMode="decimal" value={sel.bright} parse={nonNegative} onCommit={(n) => radius("bright", Number(n))} data-testid="board-light-bright" />
              {unit && <span className="board-light-unit">{unit}</span>}
            </span>
          </label>
          <label className="board-light-field">
            <span>{ls.dim}</span>
            <span className="board-light-num">
              <CommitInput key={sel.id} type="number" min={0} step="any" inputMode="decimal" value={sel.dim} parse={nonNegative} onCommit={(n) => radius("dim", Number(n))} data-testid="board-light-dim" />
              {unit && <span className="board-light-unit">{unit}</span>}
            </span>
          </label>
          <div className="board-light-row">
            <label className="board-edit-check">
              {ls.color}
              <CommitInput key={sel.id} type="color" value={sel.color ?? "#d97706"} parse={colourOf} onCommit={(c) => edit((now) => setLight(now, sel.id, { color: String(c) }))} data-testid="board-light-color" />
            </label>
            {sel.color && (
              <button type="button" className="board-edit-btn" onClick={() => edit((now) => setLight(now, sel.id, { color: null }))} data-testid="board-light-nocolor">
                {ls.noColor}
              </button>
            )}
            <label className="board-edit-check" title={ls.flickerTitle}>
              <input type="checkbox" checked={sel.flicker} onChange={(e) => edit((now) => setLight(now, sel.id, { flicker: e.target.checked }))} data-testid="board-light-flicker" /> {ls.flicker}
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

