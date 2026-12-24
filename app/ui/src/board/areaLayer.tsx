// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Area templates on the board, *Área* (ADR 0121 item 3, amended
// 2026-11-20): a tool of the Medir mode (ADR 0124's sub-rail: *Régua ·
// Área*, and on the old bar the ruler's bar), placed by anyone who sees
// the board — the game master, a player, one who only sees it (answer 1)
// — anywhere in a scene with a grid, the fog too (answer 5).
//
// - **Placing**: a press where it starts — at the grid intersection, the
//   cell's centre or a token, as the settings choose (answer 2; a scene
//   with no snap, or Alt, takes the point itself) — and a drag to aim it
//   (eight directions on a square grid, twelve on a hex one, Alt free). A
//   tap places it with the last aim. Its size is the settings' (in cells,
//   said in the scene's units). One write on release; nothing is told
//   while aiming (answer 9).
// - **Afterwards**: a press on the origin of an area of yours (the game
//   master: any) chooses it, framed in the accent; a drag moves it, its
//   origin snapped again on release. Arrows move it a cell, R turns it,
//   + and − resize it, Delete deletes it, Esc lets go. Each a step of
//   the window's own history (⌘Z undoes only what this window did).
// - **Who placed it**: the pointer over an origin says it (answer 7); a
//   tap on another's origin says it in the line at the foot.
//
// Only the pause stops it (answer 6); the server judges every put
// (`board_annotate::judge_area`).

import { finger } from "./finger";
import { digitOf } from "./keyRead";
import { CaptureUpdateAction, newElementWith, restoreElements, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type KeyboardEvent as ReactKey, type PointerEvent as ReactPointer, type RefObject, useEffect, useRef, useState } from "react";
import { type Area, type AreaFrom, type AreaItem, type AreaShape, COLORS, CONE_ANGLES, FIRST_SIZE, MOST_CELLS, MOST_WIDTH, SHAPES, aimAt, areasIn, boundsOf, compass, holds, mayChange, outline, sizeText, snapOrigin, stepOrigin, tokenOrigin, withArea } from "./area";
import { type DrawnArea, drawAreas } from "./areaDraw";
import { type AreaStrings, areaStrings } from "./areaStrings";
import { EditBar, Segmented, type SegItem } from "./editBar";
import { type El, nodeData } from "./model";
import { railedNow } from "./railState";
import { type Box, type Grid, type Pt } from "./scene";
import type { ViewNow } from "./sceneDraw";
import { SubPop } from "./subRail";
import { ICO } from "./tools";
import { tokenOf } from "./token";
import type { BoardHost } from "./types";
import { downNow } from "./roomDown";

/** A scene areas are placed on: its frame's id, its box, its grid. */
export type AreaScene = { id: string; box: Box; grid: Grid };

/** The shapes' icons (16 × 16 strokes). */
export const AREA_ICO: Record<AreaShape | "area", string> = {
  area: "M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11zM8 8h.01",
  circle: "M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z",
  square: "M3 3h10v10H3z",
  cone: "M2.5 8 12.6 3.4a6.5 6.5 0 0 1 0 9.2z",
  line: "M2 11.2 12.2 2.8l1.8 2.1L3.8 13.3z",
};

const TAP_PX = 6;

/** A custom property of the style sheet as a colour a canvas reads: the
 *  value computed on a probe beside `at` (`light-dark()`, `oklch()` and
 *  `color-mix()` resolved by the browser). */
function colourOf(at: HTMLElement, name: string, fallback: string): string {
  const host = at.parentElement;
  if (!host) return fallback;
  const probe = document.createElement("span");
  probe.style.cssText = `position:absolute;visibility:hidden;color:var(${name})`;
  host.appendChild(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c || fallback;
}
/** How near an origin a press or the pointer must be, in the view's pixels. */
const NEAR_PX = 12;

/** What this window's tool keeps: the shape, where an origin is taken, the
 *  size of each shape (in cells), a line's width, a cone's opening, the
 *  colour, the last aim. The window's own, never written. */
type Kit = { shape: AreaShape; from: AreaFrom; sizes: Record<AreaShape, number>; width: number; angle: number; color: string; dir: number };
const FIRST_KIT: Kit = { shape: "circle", from: "corner", sizes: { ...FIRST_SIZE }, width: 1, angle: CONE_ANGLES[0], color: COLORS[0], dir: 0 };

const inside = (b: Box, p: Pt): boolean => p[0] >= b.x && p[0] <= b.x + b.width && p[1] >= b.y && p[1] <= b.y + b.height;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  ready: boolean;
  /** The scenes areas are drawn and placed on (a grid, aligned). */
  scenes: readonly AreaScene[];
  /** Who runs the scene: changes any area. */
  runs: boolean;
  /** Whether this window may place one (it sees the board at a table, or it is the folder's). */
  places: boolean;
  /** One who only sees the board: her board sends the room nothing by
   *  itself where she may not annotate, so the tool hands it its writes. */
  reads: boolean;
  paint: () => void;
};

export type Areas_ = {
  /** Draws the board's areas (and the one aimed) for the view. */
  draw: (ctx: CanvasRenderingContext2D, v: ViewNow, dpr: number) => void;
  /** The tool's layer, while it is on. */
  layer: (on: boolean, onDone: () => void, measure: JSX.Element) => JSX.Element | null;
  /** Whether the board holds any live area (for the tests' attribute). */
  count: () => number;
};

/** The board's areas, drawn; the tool that places and changes them. */
export function useAreas({ api, host, ready, scenes, runs, places, reads, paint }: Deps): Areas_ {
  const s = areaStrings(host.lang);
  const items = useRef<AreaItem[]>([]);
  const version = useRef("");
  const [picked, setPicked] = useState<string | null>(null);
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  /** The area being aimed or moved: drawn, never written until released. */
  const aim = useRef<{ id: string | null; area: Area } | null>(null);
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const [, setTick] = useState(0);

  // The board's areas, read when its elements change (a scan of the list,
  // only when the scene's version moved).
  useEffect(() => {
    const a = api.current;
    if (!a || !ready) return;
    const take = (els: readonly { id: string; version: number; isDeleted?: boolean; customData?: unknown }[]): void => {
      let sum = 0;
      for (const e of els) sum = (sum + e.version * 31) % 2147483647;
      const key = `${els.length}:${sum}`;
      if (key === version.current) return;
      version.current = key;
      const next = areasIn(els);
      const was = items.current;
      items.current = next;
      if (was.length !== 0 || next.length !== 0) {
        paint();
        setTick((t) => t + 1);
      }
    };
    take(a.getSceneElementsIncludingDeleted() as never);
    return a.onChange((els) => take(els as never));
  }, [api, ready, paint]);

  const me = host.room?.me || null;
  const may = (a: Area): boolean => mayChange(a, runs, me);

  const sceneOf = (id: string): AreaScene | undefined => scenesRef.current.find((x) => x.id === id);
  /** Each area's outline, kept while the area (read anew only when the
   *  board's elements change), its scene's grid and corner stay: a pan
   *  draws, it computes nothing (measured: 200 areas' outlines 0.45 ms). */
  const outlines = useRef(new WeakMap<Area, { g: Grid; x: number; y: number; points: Pt[]; origin: Pt }>());
  /** An area's outline and origin in board units. */
  const placed = (a: Area): { points: Pt[]; origin: Pt } | null => {
    const sc = sceneOf(a.of);
    if (!sc) return null;
    const kept = outlines.current.get(a);
    if (kept && kept.g === sc.grid && kept.x === sc.box.x && kept.y === sc.box.y) return kept;
    const off = (p: Pt): Pt => [p[0] + sc.box.x, p[1] + sc.box.y];
    const made = { g: sc.grid, x: sc.box.x, y: sc.box.y, points: outline(a, sc.grid).map(off), origin: off(a.at) };
    outlines.current.set(a, made);
    return made;
  };
  const label = (a: Area): string => {
    const sc = sceneOf(a.of);
    return sc ? sizeText(a, sc.grid, host.lang) : "";
  };

  const draw: Areas_["draw"] = (ctx, v, dpr) => {
    const live: DrawnArea[] = [];
    const now = aim.current;
    for (const it of items.current) {
      if (it.deleted || (now && now.id === it.id)) continue;
      const p = placed(it.area);
      if (!p) continue;
      const one: DrawnArea = { id: it.id, ...p, color: it.area.color ?? COLORS[0] };
      if (it.id === pickedRef.current) {
        one.picked = true;
        one.label = label(it.area);
      }
      live.push(one);
    }
    if (now) {
      const p = placed(now.area);
      if (p) live.push({ id: now.id ?? "aim", ...p, color: now.area.color ?? COLORS[0], aiming: true, picked: now.id !== null, label: label(now.area) });
    }
    // The theme's accent and paper as colours a canvas reads (they are
    // `light-dark(…)` in the style sheet), only when something is framed.
    const framed = live.some((x) => x.picked);
    const n = drawAreas(ctx, live, v, dpr, framed ? colourOf(ctx.canvas, "--seal", "#c2410c") : "", framed ? colourOf(ctx.canvas, "--paper", "#fff") : "");
    ctx.canvas.dataset["areas"] = String(n);
  };

  /** An area written: a new element, or the one `id` changed; one step of
   *  this window's history. */
  const write = (id: string | null, a: Area): string | null => {
    const ed = api.current;
    const sc = sceneOf(a.of);
    // The room out of reach: nothing placed nor changed (roomDown.ts).
    if (!ed || !sc || downNow(host.room)) return null;
    const area: Area = { ...a };
    // A new one in her own name (answer 7; who runs the scene too, when
    // known); one changed keeps the name of who placed it (the game
    // master moving a player's area leaves it hers).
    if (!id && me) area.who = me;
    const b = boundsOf(outline(area, sc.grid).map((p) => [p[0] + sc.box.x, p[1] + sc.box.y] as Pt));
    const box = { x: r2(b.x), y: r2(b.y), width: Math.max(1, r2(b.width)), height: Math.max(1, r2(b.height)) };
    const all = ed.getSceneElementsIncludingDeleted();
    if (id) {
      ed.updateScene({ elements: all.map((e) => (e.id === id ? newElementWith(e, { ...box, isDeleted: false, customData: withArea(e.customData, area) } as never) : e)), captureUpdate: CaptureUpdateAction.IMMEDIATELY });
      told();
      return id;
    }
    const [el] = restoreElements(
      [{ type: "rectangle", ...box, strokeColor: "transparent", backgroundColor: "transparent", roughness: 0, opacity: 0, locked: true, frameId: sc.id, customData: withArea(undefined, area) }] as never,
      null,
      { refreshDimensions: false },
    );
    if (!el) return null;
    ed.updateScene({ elements: [...all, el], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    told();
    return el.id;
  };
  const remove = (ids: readonly string[]): void => {
    const ed = api.current;
    if (!ed || ids.length === 0 || downNow(host.room)) return;
    const gone = new Set(ids);
    ed.updateScene({ elements: ed.getSceneElementsIncludingDeleted().map((e) => (gone.has(e.id) ? newElementWith(e, { isDeleted: true }) : e)), captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    told();
  };
  /** One who only sees the board: her write handed to the room at once (it
   *  sends only her areas, `boardRoom.ts areasIn`); her board's own path
   *  sends only where she may annotate. */
  function told(): void {
    const ed = api.current;
    const room = host.room;
    if (!reads || !ed || !room) return;
    room.scene(ed.getSceneElementsIncludingDeleted() as unknown as El[], ed.getAppState().viewBackgroundColor, true);
    room.push();
  }

  const layer: Areas_["layer"] = (on, onDone, measure) =>
    on && ready ? (
      <AreaLayer
        s={s}
        lang={host.lang}
        api={api}
        scenes={scenes}
        items={items.current}
        may={may}
        places={places}
        runs={runs}
        picked={picked}
        setPicked={(id) => {
          pickedRef.current = id;
          setPicked(id);
          paint();
        }}
        aim={(x) => {
          aim.current = x;
          paint();
        }}
        write={write}
        remove={remove}
        onDone={onDone}
        measure={measure}
      />
    ) : null;

  // The tool closed: nothing is chosen any more.
  return { draw, layer, count: () => items.current.filter((i) => !i.deleted).length };
}

type LayerProps = {
  s: AreaStrings;
  lang: string;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  scenes: readonly AreaScene[];
  items: readonly AreaItem[];
  may: (a: Area) => boolean;
  places: boolean;
  runs: boolean;
  picked: string | null;
  setPicked: (id: string | null) => void;
  aim: (a: { id: string | null; area: Area } | null) => void;
  write: (id: string | null, a: Area) => string | null;
  remove: (ids: readonly string[]) => void;
  onDone: () => void;
  /** The Medir mode's choice, *Régua · Área*, first in the bar. */
  measure: JSX.Element;
};

/** The tool's layer over the board, its bar (the sub-rail on the rail). */
function AreaLayer({ s, lang, api, scenes, items, may, places, runs, picked, setPicked, aim, write, remove, onDone, measure }: LayerProps): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const [kit, setKit] = useState<Kit>(FIRST_KIT);
  const kitRef = useRef(kit);
  kitRef.current = kit;
  const [said, setSaid] = useState("");
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const touches = useRef(new Set<number>());
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const down = useRef<{ id: number; x: number; y: number; scene: AreaScene; begun: boolean; alt: boolean; moving: { id: string; area: Area; from: Pt } | null; origin: Pt; token: Box | null; area: Area } | null>(null);

  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);
  // Let go when the tool closes.
  useEffect(() => () => aim(null), []);

  const live = items.filter((i) => !i.deleted && scenes.some((x) => x.id === i.area.of));
  const pickedItem = live.find((i) => i.id === picked) ?? null;

  /** A point of the view as a point of the board, and the view's zoom. */
  const board = (e: { clientX: number; clientY: number }): Pt | null => {
    const a = api.current;
    if (!a) return null;
    const p = viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, a.getAppState());
    return [p.x, p.y];
  };
  const zoom = (): number => api.current?.getAppState().zoom.value ?? 1;
  const sceneAt = (p: Pt): AreaScene | undefined => scenes.find((x) => inside(x.box, p));
  const rel = (sc: AreaScene, p: Pt): Pt => [p[0] - sc.box.x, p[1] - sc.box.y];

  /** The area whose origin lies nearest `p` within reach, among `list`. */
  const originNear = (p: Pt, list: readonly AreaItem[]): AreaItem | null => {
    const reach = NEAR_PX / zoom();
    let best: AreaItem | null = null;
    let d = reach;
    for (const it of list) {
      const sc = scenes.find((x) => x.id === it.area.of);
      if (!sc) continue;
      const e = Math.hypot(sc.box.x + it.area.at[0] - p[0], sc.box.y + it.area.at[1] - p[1]);
      if (e <= d) {
        d = e;
        best = it;
      }
    }
    return best;
  };
  const whoOf = (a: Area): string => (a.who ? s.by(a.who) : s.byNone);
  const describe = (a: Area): string => {
    const sc = scenes.find((x) => x.id === a.of);
    const size = sc ? sizeText(a, sc.grid, lang) : "";
    const toward = a.shape === "circle" ? null : (s.toward[compass(a.dir ?? 0)] ?? null);
    return s.describe(s.shape[a.shape], size, toward);
  };

  /** A new area of the kit at origin `at` of the scene `sc`. */
  const fresh = (sc: AreaScene, at: Pt, dir: number, from: AreaFrom): Area => {
    const k = kitRef.current;
    const a: Area = { of: sc.id, shape: k.shape, at, size: k.sizes[k.shape], from, color: k.color, dir };
    if (k.shape === "line") a.width = k.width;
    if (k.shape === "cone") a.angle = k.angle;
    return a;
  };
  /** The token whose box holds `p` in the scene `sc`, relative to it. */
  const tokenAt = (sc: AreaScene, p: Pt): Box | null => {
    const els = (api.current?.getSceneElements() ?? []) as unknown as El[];
    for (let i = els.length - 1; i >= 0; i--) {
      const e = els[i]!;
      if (e.isDeleted || !tokenOf(nodeData(e))) continue;
      if (inside({ x: e.x, y: e.y, width: e.width, height: e.height }, p)) return { x: e.x - sc.box.x, y: e.y - sc.box.y, width: e.width, height: e.height };
    }
    return null;
  };

  const onDown = (e: ReactPointer<HTMLDivElement>): void => {
    if (e.pointerType === "touch") {
      touches.current.add(e.pointerId);
      // A second finger is the board's (boardNav.ts): a pinch.
      if (touches.current.size > 1) {
        down.current = null;
        aim(null);
        return;
      }
    }
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    root.current?.focus({ preventScroll: true });
    setTip(null);
    const p = board(e);
    if (!p) return;
    // An origin of one's own: chosen, and a drag moves it.
    const mine = originNear(p, live.filter((i) => may(i.area)));
    const pickedHit = pickedItem && may(pickedItem.area) ? (() => {
      const sc = scenes.find((x) => x.id === pickedItem.area.of);
      return sc && holds(outline(pickedItem.area, sc.grid), rel(sc, p)) ? pickedItem : null;
    })() : null;
    const hit = mine ?? pickedHit;
    if (hit) {
      const sc = scenes.find((x) => x.id === hit.area.of);
      if (!sc) return;
      setPicked(hit.id);
      setSaid(s.picked(describe(hit.area)));
      capture(e);
      down.current = { id: e.pointerId, x: e.clientX, y: e.clientY, scene: sc, begun: false, alt: e.altKey, moving: { id: hit.id, area: hit.area, from: rel(sc, p) }, origin: hit.area.at, token: null, area: hit.area };
      return;
    }
    // Another's origin: who placed it, said (on touch no pointer hovers).
    const other = originNear(p, live);
    if (other) {
      setPicked(null);
      setSaid(whoOf(other.area));
      return;
    }
    if (!places) return;
    const sc = sceneAt(p);
    if (!sc) {
      setSaid(s.outside);
      return;
    }
    setPicked(null);
    const k = kitRef.current;
    const at = rel(sc, p);
    let token: Box | null = null;
    let origin: Pt;
    if (k.from === "token") {
      token = tokenAt(sc, p);
      if (!token) {
        setSaid(s.noToken);
        return;
      }
      origin = tokenOrigin(sc.grid, token, k.shape, k.dir);
    } else origin = snapOrigin(sc.grid, at, e.altKey ? "free" : k.from);
    capture(e);
    const area = fresh(sc, origin, k.dir, e.altKey && k.from !== "token" ? "free" : k.from);
    down.current = { id: e.pointerId, x: e.clientX, y: e.clientY, scene: sc, begun: false, alt: e.altKey, moving: null, origin, token, area };
    aim({ id: null, area });
  };
  const capture = (e: ReactPointer<HTMLDivElement>): void => {
    try {
      root.current?.setPointerCapture?.(e.pointerId);
    } catch {
      // A pointer the browser no longer knows: the drag goes on uncaptured.
    }
  };

  const onMove = (e: ReactPointer<HTMLDivElement>): void => {
    const d = down.current;
    const p = board(e);
    if (!p) return;
    if (!d || d.id !== e.pointerId) {
      // Hover: who placed the area under the pointer's origin (answer 7).
      if (e.pointerType !== "mouse") return;
      const o = originNear(p, live);
      const r = root.current?.getBoundingClientRect();
      if (o && r) setTip({ x: e.clientX - r.left, y: e.clientY - r.top, text: whoOf(o.area) });
      else if (tip) setTip(null);
      return;
    }
    if (!d.begun) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= TAP_PX) return;
      d.begun = true;
    }
    const sc = d.scene;
    if (d.moving) {
      const m = d.moving;
      const now = rel(sc, p);
      const at: Pt = [m.area.at[0] + now[0] - m.from[0], m.area.at[1] + now[1] - m.from[1]];
      d.area = { ...m.area, at };
      aim({ id: m.id, area: d.area });
      return;
    }
    const dir = aimAt(sc.grid, d.origin, rel(sc, p), e.altKey);
    if (dir === null) return;
    const origin = d.token ? tokenOrigin(sc.grid, d.token, d.area.shape, dir) : d.origin;
    d.area = { ...d.area, dir, at: origin };
    aim({ id: null, area: d.area });
  };

  const finish = (e: ReactPointer<HTMLDivElement>): void => {
    touches.current.delete(e.pointerId);
    const d = down.current;
    if (!d || d.id !== e.pointerId) return;
    down.current = null;
    aim(null);
    if (d.moving) {
      if (!d.begun) return;
      const sc = d.scene;
      // The origin snapped again where it was let go, as it was taken.
      const from = d.area.from ?? "free";
      const at = from === "token" || e.altKey ? d.area.at : snapOrigin(sc.grid, d.area.at, from);
      const id = write(d.moving.id, { ...d.area, at });
      if (id) setSaid(describe({ ...d.area, at }));
      return;
    }
    const id = write(null, d.area);
    if (!id) return;
    if (d.area.dir !== undefined) setKit((k) => ({ ...k, dir: d.area.dir ?? k.dir }));
    setPicked(id);
    setSaid(s.placed(describe(d.area)));
  };

  /** The chosen area changed by `f`, written as one step. */
  const change = (f: (a: Area, g: Grid) => Area | null): void => {
    const it = pickedItem;
    if (!it || !may(it.area)) return;
    const sc = scenes.find((x) => x.id === it.area.of);
    if (!sc) return;
    const next = f(it.area, sc.grid);
    if (!next) return;
    write(it.id, next);
    setSaid(describe(next));
  };
  const resize = (by: number): void => change((a) => ({ ...a, size: clamp(a.size + by, 1, MOST_CELLS) }));
  const turn = (by: number): void =>
    change((a, g) => {
      if (a.shape === "circle") return null;
      const step = g.type === "square" ? 45 : 30;
      return { ...a, dir: ((((a.dir ?? 0) + by * step) % 360) + 360) % 360 };
    });
  const removePicked = (): void => {
    const it = pickedItem;
    if (!it || !may(it.area)) return;
    remove([it.id]);
    setPicked(null);
    setSaid(s.removed);
  };
  const mine = live.filter((i) => may(i.area));
  const clearAll = (): void => {
    if (mine.length === 0) return;
    remove(mine.map((i) => i.id));
    setPicked(null);
    setSaid(s.cleared(mine.length));
  };

  /** A new area by the keyboard: at the middle of the view, in the scene that holds it. */
  const placeAtMiddle = (): void => {
    const a = api.current;
    if (!a || !places) return;
    const st = a.getAppState();
    const mid: Pt = [-st.scrollX + st.width / (2 * st.zoom.value), -st.scrollY + st.height / (2 * st.zoom.value)];
    const sc = sceneAt(mid) ?? scenes[0];
    if (!sc) return setSaid(s.outside);
    const k = kitRef.current;
    const at = inside(sc.box, mid) ? rel(sc, mid) : ([sc.box.width / 2, sc.box.height / 2] as Pt);
    const from: AreaFrom = k.from === "token" ? "corner" : k.from;
    const area = fresh(sc, snapOrigin(sc.grid, at, from), k.dir, from);
    const id = write(null, area);
    if (!id) return;
    setPicked(id);
    setSaid(s.placed(describe(area)));
  };

  const onKey = (e: ReactKey<HTMLDivElement>): void => {
    const done = (): void => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (e.key === "Escape") {
      done();
      if (down.current) {
        down.current = null;
        aim(null);
      } else if (picked) setPicked(null);
      // On the rail Esc never leaves the mode (ADR 0124 item 6).
      else if (!railedNow.on) onDone();
      return;
    }
    if (e.metaKey || e.ctrlKey) return;
    if (e.key === "Enter") {
      done();
      if (!picked) placeAtMiddle();
      return;
    }
    const shape = SHAPES[(digitOf(e) ?? 0) - 1];
    if (shape) {
      done();
      setKit((k) => ({ ...k, shape }));
      setSaid(s.shape[shape]);
      return;
    }
    if (!pickedItem) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      done();
      return removePicked();
    }
    if (e.key === "+" || e.key === "=") {
      done();
      return resize(1);
    }
    if (e.key === "-" || e.key === "_") {
      done();
      return resize(-1);
    }
    if (e.key.toLowerCase() === "r" && !e.altKey) {
      done();
      return turn(e.shiftKey ? -1 : 1);
    }
    if (e.key.startsWith("Arrow")) {
      done();
      change((a, g) => {
        const at = stepOrigin(g, a.at, e.key, e.shiftKey);
        return at ? { ...a, at } : null;
      });
    }
  };

  // The bar: the shapes, the settings, delete. Its choices change the
  // chosen area too, when it is one's own.
  const pickShape = (shape: AreaShape): void => {
    setKit((k) => ({ ...k, shape }));
  };
  const setSize = (n: number): void => {
    const size = clamp(Math.round(n), 1, MOST_CELLS);
    setKit((k) => ({ ...k, sizes: { ...k.sizes, [kitRef.current.shape]: size } }));
    if (pickedItem && pickedItem.area.shape === kitRef.current.shape) change((a) => ({ ...a, size }));
  };
  const setWidth = (n: number): void => {
    const width = clamp(Math.round(n), 1, MOST_WIDTH);
    setKit((k) => ({ ...k, width }));
    if (pickedItem?.area.shape === "line") change((a) => ({ ...a, width }));
  };
  const setAngle = (angle: number): void => {
    setKit((k) => ({ ...k, angle }));
    if (pickedItem?.area.shape === "cone") change((a) => ({ ...a, angle }));
  };
  const setColor = (color: string): void => {
    setKit((k) => ({ ...k, color }));
    if (pickedItem) change((a) => ({ ...a, color }));
  };
  const shapes: SegItem<AreaShape>[] = SHAPES.map((id) => ({ id, label: s.shape[id], title: s.shapeTitle[id], icon: AREA_ICO[id], testId: `board-area-shape-${id}` }));
  const sc0 = scenes[0];
  const unitOf = (n: number): string => (sc0 ? sizeText({ size: n }, sc0.grid, lang) : String(n));
  const settings = (
    <div className="board-area-settings" data-testid="board-area-settings">
      <div className="board-area-row board-area-from" role="radiogroup" aria-label={s.from}>
        <span className="board-area-label">{s.from}</span>
        {(["corner", "centre", "token"] as const).map((f) => (
          <button key={f} type="button" role="radio" aria-checked={kit.from === f} className="board-area-chip" data-testid={`board-area-from-${f}`} onClick={() => setKit((k) => ({ ...k, from: f }))}>
            {s.fromName[f]}
          </button>
        ))}
      </div>
      <div className="board-area-row" role="group" aria-label={s.size}>
        <span className="board-area-label">{s.size}</span>
        <button type="button" className="board-area-step" aria-label={s.smaller} onClick={() => setSize(kit.sizes[kit.shape] - 1)} data-testid="board-area-smaller">
          −
        </button>
        <output className="board-area-value" data-testid="board-area-size">
          {unitOf(kit.sizes[kit.shape])}
        </output>
        <button type="button" className="board-area-step" aria-label={s.bigger} onClick={() => setSize(kit.sizes[kit.shape] + 1)} data-testid="board-area-bigger">
          +
        </button>
      </div>
      {kit.shape === "line" && (
        <div className="board-area-row" role="group" aria-label={s.width}>
          <span className="board-area-label">{s.width}</span>
          <button type="button" className="board-area-step" aria-label={s.narrower} onClick={() => setWidth(kit.width - 1)} data-testid="board-area-narrower">
            −
          </button>
          <output className="board-area-value">{unitOf(kit.width)}</output>
          <button type="button" className="board-area-step" aria-label={s.wider} onClick={() => setWidth(kit.width + 1)} data-testid="board-area-wider">
            +
          </button>
        </div>
      )}
      {kit.shape === "cone" && (
        <div className="board-area-row" role="radiogroup" aria-label={s.angle}>
          <span className="board-area-label">{s.angle}</span>
          {CONE_ANGLES.map((g) => (
            <button key={g} type="button" role="radio" aria-checked={kit.angle === g} className="board-area-chip" onClick={() => setAngle(g)} data-testid={`board-area-angle-${Math.round(g)}`}>
              {Math.round(g)}°
            </button>
          ))}
        </div>
      )}
      <div className="board-area-row" role="radiogroup" aria-label={s.color}>
        <span className="board-area-label">{s.color}</span>
        {COLORS.map((c, i) => (
          <button key={c} type="button" role="radio" aria-checked={kit.color === c} aria-label={s.colorName[i]} title={s.colorName[i]} className="board-area-swatch" style={{ background: c }} onClick={() => setColor(c)} data-testid={`board-area-color-${i}`} />
        ))}
      </div>
      <button type="button" className="board-area-clear" disabled={mine.length === 0} onClick={clearAll} data-testid="board-area-clear">
        {mine.length === 0 ? s.clearNone : runs ? s.clear(mine.length) : s.clearMine(mine.length)}
      </button>
    </div>
  );
  const railed = railedNow.on;
  const count = s.count(live.length);
  return (
    <div
      className="board-area"
      ref={root}
      role="group"
      aria-label={s.group}
      aria-describedby="board-area-help"
      tabIndex={0}
      data-board-tool=""
      data-testid="board-area"
      data-picked={picked ?? undefined}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={finish}
      onPointerCancel={(e) => {
        touches.current.delete(e.pointerId);
        down.current = null;
        aim(null);
      }}
      onPointerLeave={() => setTip(null)}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={onKey}
    >
      <span id="board-area-help" className="sr-only">
        {s.hint} {s.hintPicked}
      </span>
      <span className="sr-only" role="status" aria-live="polite" data-testid="board-area-said">
        {said}
      </span>
      {tip && (
        <span className="board-area-tip" style={{ left: tip.x + 14, top: tip.y + 14 }} data-testid="board-area-tip">
          {tip.text}
        </span>
      )}
      <EditBar
        icon={AREA_ICO.area}
        title={s.area}
        count={count}
        countTestId="board-area-count"
        more={null}
        doneLabel={s.area}
        doneTestId="board-area-done"
        onDone={onDone}
        hint={pickedItem ? `${describe(pickedItem.area)} · ${whoOf(pickedItem.area)}${finger() ? "" : ` · ${s.hintPicked}`}` : kit.from === "token" ? s.hintToken : s.hint}
        chips={[{ label: s.remove, title: s.removeTitle, icon: "trash", run: removePicked, testId: "board-area-remove", disabled: !pickedItem || !may(pickedItem.area), tool: true }]}
      >
        {measure}
        <Segmented label={s.shapes} items={shapes} value={kit.shape} onPick={pickShape} />
        {railed ? (
          <SubPop id="board-area-settings-open" label={s.settings} title={`${s.shape[kit.shape]} · ${unitOf(kit.sizes[kit.shape])}`} testId="board-area-settings-open" popTestId="board-area-settings-pop" icon="gear">
            {() => settings}
          </SubPop>
        ) : (
          settings
        )}
      </EditBar>
    </div>
  );
}

/** The Medir mode's choice, *Régua · Área*: the ruler's and the area's
 *  bars both begin with it. */
export function MeasureChoice({ lang, value, onPick }: { lang: string; value: "ruler" | "area"; onPick: (v: "ruler" | "area") => void }): JSX.Element {
  const s = areaStrings(lang);
  const items: SegItem<"ruler" | "area">[] = [
    { id: "ruler", label: s.ruler, title: s.rulerTitle, icon: ICO.ruler, testId: "board-measure-ruler" },
    { id: "area", label: s.area, title: s.areaTitle, icon: AREA_ICO.area, testId: "board-measure-area" },
  ];
  return <Segmented label={s.measure} items={items} value={value} onPick={onPick} />;
}
