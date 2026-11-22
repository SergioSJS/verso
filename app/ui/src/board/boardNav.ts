// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The board's zoom and pan through a tool's layer (the maintainer's report
// of 2026-11-18: with Régua or Paredes on, the wheel — plain, Ctrl or ⌘ —
// and a trackpad's pinch did not zoom). A tool (the ruler, the walls and
// doors, the fog, and any later one) lies over the board as a layer that
// takes the pointer; Excalidraw answers a wheel only over its own canvas,
// so the layers moved the view by the wheel themselves and never zoomed.
// A wheel over a tool's layer then went to Excalidraw's canvas, where a
// plain wheel pans; the maintainer still could not zoom with the wheel in
// those tools (the real-server round of 2026-11-18). Now, while a tool is
// on, the wheel does what it does in Play (`playView.tsx`, `wheelView`, one
// function; decided 2026-11-18 by the maintainer, "como Figma"): a mouse's
// wheel, Ctrl or ⌘ with it, and a trackpad's pinch (a wheel with Ctrl)
// zoom about the pointer; a trackpad's two fingers pan. With no tool on,
// the same on a board that holds a scene, over its drawing (the gate of
// 2026-11-19 (d), I-D: a notch on the plain board panned, Excalidraw's own
// wheel; the maintainer, "a roda do mouse deveria dar zoom"); a board with
// no scene keeps Excalidraw's own wheel. Two fingers on a tool's layer (a phone, a tablet) zoom
// and pan the board; the tool's own stroke under the first finger is
// cancelled. On the ruler a second finger that only taps is a waypoint of
// the drag under the first (the triage of 2026-11-19): its pinch waits
// until it moves or stays, and a quick still tap is told to the ruler's
// layer as `board-second-tap`. Safari's own pinch (gesture events) Excalidraw hears on the
// document.
//
// Panning through a tool's layer (the maintainer's report of 2026-11-18:
// "Space and a drag pan only off the scene"): a tool's layer takes the
// press, so Excalidraw's own pans (Space held, the middle button, its hand
// tool) never reached the board over a scene. Now, over a tool's layer,
// Space held, the middle button or Excalidraw's hand tool pans the board
// here. Space as a tool's key (act at the keyboard's cursor) is told to
// the layer on its release, when no pan was made while it was held: holding
// it to pan never places a wall.

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { flushSync } from "react-dom";

/** The layers that are tools over the board. */
export const TOOL_LAYERS = ".board-ruler, .board-walls, .board-fog, .board-grid-align, [data-board-tool]";
/** Their bars and balloons keep their own wheel and fingers. */
const OWN = ".board-edit, .board-edit-balloon, .board-sub, [role='menu'], .board-grid-strip";

/** Excalidraw's own zoom range (Jogar's most is the same, play.ts). */
export const ZOOM: [number, number] = [0.1, 30];
const HANDED = Symbol("handed");

/** Whether a key is Space let go over a tool's layer with no pan made while
 *  it was held: the layer's own Space (told on its release, below). */
export const spaceTapped = (e: KeyboardEvent): boolean => e.key === " " && (e as unknown as Record<symbol, boolean>)[HANDED] === true;

/** The event a second finger's tap on the ruler's layer is told as. */
export const SECOND_TAP = "board-second-tap";
/** A second finger that lifts within this, having moved no more than
 *  TAP_PX, is a tap; one that moves or stays is a pinch. */
const TAP_MS = 350;
const TAP_PX = 6;

const inTool = (t: EventTarget | null): boolean => t instanceof Element && t.closest(TOOL_LAYERS) !== null && t.closest(OWN) === null;

/** Over the board's drawing itself, with no tool on: Excalidraw's canvas
 *  or the cards drawn over it — never an entered card (its wheel scrolls
 *  it, cards.tsx) nor Excalidraw's menus and islands. */
const onDrawing = (t: EventTarget | null): boolean =>
  t instanceof Element && (t instanceof HTMLCanvasElement || t.closest(".board-cards") !== null) && t.closest(".board-card-slot.is-active") === null && t.closest(OWN) === null;

/** Whether the board holds a scene (a group with `verso.scene`), read once
 *  per list of elements Excalidraw hands back. */
const scened = new WeakMap<object, boolean>();
function holdsScene(els: readonly unknown[]): boolean {
  let got = scened.get(els);
  if (got === undefined) {
    got = els.some((e) => {
      const c = (e as { isDeleted?: boolean; customData?: { canvas?: { type?: unknown; verso?: { scene?: unknown } } } }) ?? {};
      return !c.isDeleted && c.customData?.canvas?.type === "group" && c.customData.canvas.verso?.scene !== undefined;
    });
    scened.set(els, got);
  }
  return got;
}

/** The view after a pinch: the board point under the fingers' first middle
 *  stays under their middle now, the zoom scaled by how far they spread. */
export function pinchView(start: { zoom: number; scrollX: number; scrollY: number }, from: { x: number; y: number; d: number }, to: { x: number; y: number; d: number }): { zoom: number; scrollX: number; scrollY: number } {
  const zoom = Math.min(ZOOM[1], Math.max(ZOOM[0], start.zoom * (from.d > 0 ? to.d / from.d : 1)));
  const bx = from.x / start.zoom - start.scrollX;
  const by = from.y / start.zoom - start.scrollY;
  return { zoom, scrollX: to.x / zoom - bx, scrollY: to.y / zoom - by };
}

/** The most one wheel event zooms by, in or out: one notch of a mouse's
 *  wheel (120 pixels) at the plain wheel's rate, about 1.21×. A mouse's
 *  notch with Ctrl or ⌘ held came at the pinch's finer rate as 3.3× (63f2c365);
 *  a trackpad's pinch sends many small events and stays under it. */
export const WHEEL_STEP = 120 * 0.0016;

/** A notch of a mouse's wheel the system names (the gate of 2026-11-19,
 *  I1: a slow notch, a tenth of a line, zoomed 0.64 %): a fixed step,
 *  about 10 %, times the notches in the event (a line of 40 pixels in the
 *  Mac's web view, one at least), at most `NOTCHES_MOST` an event. */
export const NOTCH_STEP = 1.1;
export const NOTCHES_MOST = 5;
const NOTCH_PX = 40;

/** Whether Space is held now (not while a field types): the board, Play's
 *  stage and the pins pan with it, whatever lies under the pointer. */
let spaceDown = false;
let spaceWatched = false;
const typingIn = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && !["checkbox", "radio", "button", "range"].includes(t.type)));
export function spaceHeld(): boolean {
  if (!spaceWatched && typeof window !== "undefined") {
    spaceWatched = true;
    window.addEventListener("keydown", (e) => void (e.key === " " && !typingIn(e.target) && (spaceDown = true)), true);
    window.addEventListener("keyup", (e) => void (e.key === " " && (spaceDown = false)), true);
    window.addEventListener("blur", () => void (spaceDown = false));
  }
  return spaceDown;
}

// Watched from the start: a Space pressed before the first press counts.
spaceHeld();

/** A view: its zoom, and the board point at the view's corner (negated). */
export type ViewCam = { zoom: number; scrollX: number; scrollY: number };

/** A wheel event, as much of it as the view reads (`wheelDeltaY` is the
 *  older field WebKit and Chromium still send; absent in Firefox). */
export type WheelLike = { deltaX?: number; deltaY: number; deltaMode: number; ctrlKey: boolean; metaKey: boolean; wheelDeltaY?: number; wheelDeltaX?: number };

/** Whether a wheel event looks like a trackpad's two fingers (or a pinch,
 *  which macOS sends with Ctrl), not a mouse's wheel, from its fields
 *  alone: a sideways part (a wheel has none); the older `wheelDeltaY` not a
 *  multiple of 120 (a notch is 120 in it: Chromium's 100-pixel notch,
 *  WebKit's 40-pixel lines, as the Mac's web view sent 3 lines, `deltaY`
 *  −120 and `wheelDeltaY` 360, and the wheel panned; 2026-11-19); Firefox's
 *  wheel counting lines (`deltaMode` 1); and a pixel delta with a fraction,
 *  or under 4, where the older field is absent. WebKit gives a slow notch
 *  and a stroke the same shape (`wheelDeltaY` −3 × `deltaY`, both small):
 *  in the Mac's app the system says which it was (`wheelSense`). */
export function fromTrackpad(e: WheelLike): boolean {
  if (e.deltaMode !== 0) return false;
  if ((e.deltaX ?? 0) !== 0) return true;
  const w = e.wheelDeltaY;
  if (typeof w === "number" && w !== 0) return w % 120 !== 0;
  if (typeof w === "number") return true;
  return !Number.isInteger(e.deltaY) || Math.abs(e.deltaY) < 4;
}

/** What the system says turned the last wheel: `true` a trackpad's (or a
 *  Magic Mouse's) precise deltas, `false` a mouse's notched wheel, `null`
 *  when it cannot tell (`wheel_precise`, app/src-tauri/src/wheel.rs). */
export type WheelAsk = () => Promise<boolean | null>;

/** A pause longer than this between two wheel events starts a new gesture. */
export const GESTURE_GAP = 250;
/** The longest a gesture's first events wait for the system's answer. */
export const ASK_WAIT = 80;
/** How many times a gesture asks while the system cannot tell. */
const RE_ASK = 4;

/** Who turns the wheel, gesture by gesture, for Play's stage and the
 *  table's tools alike. `sense(e, act)` calls `act(pad)`, `pad` true for a
 *  trackpad's two fingers: in order, the system's answer for this gesture,
 *  else its last answer, else the fields' look over the gesture so far
 *  (once a gesture looked like fingers, it stays fingers). With an `ask`, a
 *  gesture's first events wait for the answer (a few milliseconds, at most
 *  `ASK_WAIT`), so a mouse's first notch after a trackpad zooms. A pinch,
 *  Ctrl or ⌘ zooms whoever turns the wheel: acted at once. */
export function makeWheelSense(ask: WheelAsk | null, now: () => number = () => performance.now(), later: (f: () => void, ms: number) => unknown = setTimeout) {
  let last = -Infinity;
  let known: boolean | null = null;
  type Gesture = { said: boolean | null; looked: boolean; held: (() => void)[] | null; asking: boolean; asks: number };
  let g: Gesture | null = null;
  // Asked of the system for gesture `on`; its events held when `hold`.
  const put = (on: Gesture, hold: boolean): void => {
    if (!ask) return;
    on.asking = true;
    on.asks += 1;
    if (hold) on.held = [];
    const release = (): void => {
      const held = on.held;
      on.held = null;
      for (const f of held ?? []) f();
    };
    let answer: Promise<boolean | null>;
    try {
      answer = ask();
    } catch {
      answer = Promise.resolve(null);
    }
    const heard = (said: boolean | null): void => {
      on.asking = false;
      if (typeof said === "boolean") on.said = known = said;
      release();
    };
    answer.then(heard, () => heard(null));
    if (hold) later(release, ASK_WAIT);
  };
  return {
    setAsk(next: WheelAsk | null): void {
      ask = next;
    },
    /** `act(pad, named)`: `named` when the system said who turned it. */
    sense(e: WheelLike, act: (pad: boolean, named: boolean) => void): void {
      if (e.ctrlKey || e.metaKey) return act(false, false);
      const t = now();
      if (!g || t - last > GESTURE_GAP) {
        g = { said: null, looked: false, held: null, asking: false, asks: 0 };
        put(g, true);
      } else if (g.said === null && !g.asking && g.asks < RE_ASK) {
        // The system could not tell (the pointer moved since the wheel):
        // asked again at the gesture's next event, not holding it.
        put(g, false);
      }
      last = t;
      const cur = g;
      cur.looked ||= fromTrackpad(e);
      const decide = (): void => {
        const said = cur.said ?? known;
        act(said ?? cur.looked, said !== null);
      };
      if (cur.held) cur.held.push(decide);
      else decide();
    },
  };
}

/** The window's one: the host's answer set by main.ts on the Mac (and by
 *  the harness). */
export const wheelSense = makeWheelSense(null);

/** What a wheel event does to a view, on Play's stage and over every
 *  table tool alike, one place (decided 2026-11-18 by the maintainer, "como
 *  Figma"): a trackpad's two fingers pan; a pinch (Ctrl with the wheel, as
 *  macOS sends it), Ctrl or ⌘ with any wheel, and a mouse's wheel zoom
 *  about the pointer (`px`, `py` in the view's pixels) by `wheelFactor`,
 *  held to `lo`…`hi`. `pad`: whether a trackpad turned it (`wheelSense`),
 *  else the event's look; `named`: whether the system said so, when a
 *  mouse's notched wheel then zooms by `notchFactor`. */
export function wheelView(c: ViewCam, e: WheelLike, px: number, py: number, lo: number, hi: number, pad: boolean = fromTrackpad(e), named = false): ViewCam {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod && pad) {
    const dx = e.deltaX ?? 0;
    if (dx === 0 && e.deltaY === 0) return c;
    return { zoom: c.zoom, scrollX: c.scrollX - dx / c.zoom, scrollY: c.scrollY - e.deltaY / c.zoom };
  }
  const zoom = Math.min(hi, Math.max(lo, c.zoom * (!mod && named ? notchFactor(e) : wheelFactor(e))));
  if (zoom === c.zoom) return c;
  const bx = px / c.zoom - c.scrollX;
  const by = py / c.zoom - c.scrollY;
  return { zoom, scrollX: px / zoom - bx, scrollY: py / zoom - by };
}

/** How much a wheel's turn zooms, here and on Play's stage (`playView.tsx`):
 *  a pinch (Ctrl, or ⌘) by its finer steps, a wheel by its notches; lines
 *  and pages counted in pixels first; one event never more than
 *  `WHEEL_STEP`. Above 1 zooms in. */
export function wheelFactor(e: { deltaY: number; deltaMode: number; ctrlKey: boolean; metaKey: boolean }): number {
  const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
  const step = -dy * (e.ctrlKey || e.metaKey ? 0.01 : 0.0016);
  return Math.exp(Math.max(-WHEEL_STEP, Math.min(WHEEL_STEP, step)));
}

/** How much a notched wheel the system names zooms: `NOTCH_STEP` a notch,
 *  by the event's sign, its notches counted in lines (one at least, at
 *  most `NOTCHES_MOST`). Above 1 zooms in. */
export function notchFactor(e: { deltaY: number; deltaMode: number }): number {
  if (e.deltaY === 0) return 1;
  const px = Math.abs(e.deltaY) * (e.deltaMode === 1 ? NOTCH_PX : e.deltaMode === 2 ? 10 * NOTCH_PX : 1);
  const n = Math.min(NOTCHES_MOST, Math.max(1, px / NOTCH_PX));
  return NOTCH_STEP ** (e.deltaY < 0 ? n : -n);
}

/** Listens on Excalidraw's own element (`root`, `.excalidraw`), before any
 *  layer does; returns the way to stop. */
export function navThrough(root: HTMLElement, api: () => ExcalidrawImperativeAPI | null): () => void {
  const local = (p: { x: number; y: number }): { x: number; y: number } => {
    const r = root.getBoundingClientRect();
    return { x: p.x - r.left, y: p.y - r.top };
  };
  const wheel = (e: WheelEvent): void => {
    if ((e as unknown as Record<symbol, boolean>)[HANDED]) return;
    const a = api();
    if (!a) return;
    if (!inTool(e.target) && !(onDrawing(e.target) && holdsScene(a.getSceneElements()))) return;
    e.preventDefault();
    e.stopPropagation();
    const p = local({ x: e.clientX, y: e.clientY });
    wheelSense.sense(e, (pad, named) => {
      const b = api();
      if (!b) return;
      // About the pointer: the board's point under it stays under it.
      const st = b.getAppState();
      const v = wheelView({ zoom: st.zoom.value, scrollX: st.scrollX, scrollY: st.scrollY }, e as WheelLike, p.x, p.y, ZOOM[0], ZOOM[1], pad, named);
      if (v.zoom === st.zoom.value && v.scrollX === st.scrollX && v.scrollY === st.scrollY) return;
      b.updateScene({ appState: { zoom: { value: v.zoom }, scrollX: v.scrollX, scrollY: v.scrollY } as never });
    });
  };
  // A pan through a tool's layer: Space held, the middle button, or
  // Excalidraw's hand tool.
  // From where the press began (Excalidraw's state read back between two
  // moves of one frame is the one before the first: deltas were lost).
  let pan: { id: number; x: number; y: number; sx: number; sy: number; z: number; moved: boolean } | null = null;
  let panned = false;
  /** The view a pan has at `e`, from where its press began. */
  const panTo = (g: NonNullable<typeof pan>, e: PointerEvent): void => {
    const a = api();
    if (!a) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (dx === 0 && dy === 0 && !g.moved) return;
    g.moved = panned = true;
    a.updateScene({ appState: { scrollX: g.sx + dx / g.z, scrollY: g.sy + dy / g.z } as never });
  };
  const panMove = (e: PointerEvent): void => {
    if (!pan || e.pointerId !== pan.id) return;
    e.stopPropagation();
    e.preventDefault();
    panTo(pan, e);
  };
  const panEnd = (e: PointerEvent): void => {
    if (!pan || e.pointerId !== pan.id) return;
    e.stopPropagation();
    // A pan ends where the button is let go, and is drawn now: React
    // renders a move's update in a later task, so on a busy window the
    // next press read the view from before this drag and put it back (as
    // Tokens mode's did, 263edad7). A cancel has no place of its own: the
    // last move's stands.
    const g = pan;
    if (e.type === "pointerup") flushSync(() => panTo(g, e));
    pan = null;
    root.classList.remove("is-panning");
    window.removeEventListener("pointermove", panMove, true);
    window.removeEventListener("pointerup", panEnd, true);
    window.removeEventListener("pointercancel", panEnd, true);
  };
  const panStart = (e: PointerEvent): boolean => {
    if (e.pointerType === "touch" || (e as unknown as Record<symbol, boolean>)[HANDED] || !inTool(e.target)) return false;
    const hand = api()?.getAppState().activeTool?.type === "hand";
    if (!(e.button === 1 || (e.button === 0 && (spaceHeld() || hand)))) return false;
    const st = api()?.getAppState();
    if (!st) return false;
    e.stopPropagation();
    e.preventDefault();
    pan = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: st.scrollX, sy: st.scrollY, z: st.zoom.value, moved: false };
    root.classList.add("is-panning");
    window.addEventListener("pointermove", panMove, true);
    window.addEventListener("pointerup", panEnd, true);
    window.addEventListener("pointercancel", panEnd, true);
    return true;
  };
  // Space over a tool's layer: held, it pans; let go with no pan made, it
  // is the layer's key (told then, as a button's Space is).
  let spaceOn: EventTarget | null = null;
  const keyDown = (e: KeyboardEvent): void => {
    if (e.key !== " " || (e as unknown as Record<symbol, boolean>)[HANDED] || !inTool(e.target)) return;
    e.stopPropagation();
    e.preventDefault();
    root.classList.add("is-space");
    if (e.repeat || spaceOn) return;
    spaceOn = e.target;
    panned = false;
  };
  const keyUp = (e: KeyboardEvent): void => {
    if (e.key !== " " || (e as unknown as Record<symbol, boolean>)[HANDED]) return;
    root.classList.remove("is-space");
    const t = spaceOn;
    spaceOn = null;
    if (!t) return;
    e.stopPropagation();
    if (panned || !(t instanceof Element) || !t.isConnected) return;
    for (const type of ["keydown", "keyup"]) {
      const k = new KeyboardEvent(type, { key: " ", code: "Space", bubbles: true, cancelable: true });
      (k as unknown as Record<symbol, boolean>)[HANDED] = true;
      t.dispatchEvent(k);
    }
  };
  // Two fingers on a tool's layer.
  const fingers = new Map<number, { x: number; y: number }>();
  let pinch: { start: { zoom: number; scrollX: number; scrollY: number }; from: { x: number; y: number; d: number } } | null = null;
  const span = (): { x: number; y: number; d: number } | null => {
    const [a, b] = [...fingers.values()];
    if (!a || !b) return null;
    const m = local({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    return { ...m, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  /** A second finger on the ruler, not yet a tap nor a pinch. */
  let second: { id: number; x: number; y: number; t: number; layer: Element } | null = null;
  const startPinch = (target: EventTarget | null): void => {
    second = null;
    const a = api();
    const s = span();
    if (!a || !s) return;
    // The first finger's stroke is the tool's no more: cancelled where it began.
    const [first] = [...fingers.keys()];
    const t = target instanceof Element ? (target.closest(TOOL_LAYERS) ?? target) : null;
    if (t && first !== undefined) {
      const c = new PointerEvent("pointercancel", { bubbles: true, pointerId: first, pointerType: "touch" });
      (c as unknown as Record<symbol, boolean>)[HANDED] = true;
      t.dispatchEvent(c);
    }
    const st = a.getAppState();
    pinch = { start: { zoom: st.zoom.value, scrollX: st.scrollX, scrollY: st.scrollY }, from: s };
  };
  const down = (e: PointerEvent): void => {
    if (panStart(e)) return;
    if (e.pointerType !== "touch" || (e as unknown as Record<symbol, boolean>)[HANDED]) return;
    if (!pinch && !inTool(e.target)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size < 2) return;
    e.stopPropagation();
    e.preventDefault();
    if (pinch || second) return;
    const ruler = e.target instanceof Element ? e.target.closest(".board-ruler") : null;
    if (ruler && fingers.size === 2) {
      second = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, layer: ruler };
      return;
    }
    startPinch(e.target);
  };
  const move = (e: PointerEvent): void => {
    if (e.pointerType !== "touch" || !fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (second) {
      const far = e.pointerId === second.id && Math.hypot(e.clientX - second.x, e.clientY - second.y) > TAP_PX;
      if (far || e.timeStamp - second.t > TAP_MS) startPinch(second.layer);
      // The first finger's drag stays the ruler's while the second waits.
      else return e.pointerId === second.id ? e.stopPropagation() : undefined;
    }
    if (!pinch) return;
    e.stopPropagation();
    e.preventDefault();
    const a = api();
    const s = span();
    if (!a || !s) return;
    const v = pinchView(pinch.start, pinch.from, s);
    a.updateScene({ appState: { zoom: { value: v.zoom }, scrollX: v.scrollX, scrollY: v.scrollY } as never });
  };
  const up = (e: PointerEvent): void => {
    if (e.pointerType !== "touch" || (e as unknown as Record<symbol, boolean>)[HANDED] || !fingers.has(e.pointerId)) return;
    fingers.delete(e.pointerId);
    if (second?.id === e.pointerId) {
      e.stopPropagation();
      const tap = e.timeStamp - second.t <= TAP_MS && Math.hypot(e.clientX - second.x, e.clientY - second.y) <= TAP_PX;
      const layer = second.layer;
      second = null;
      if (tap) layer.dispatchEvent(new CustomEvent(SECOND_TAP));
      return;
    }
    if (!pinch) return;
    e.stopPropagation();
    if (fingers.size === 0) pinch = null;
  };
  root.addEventListener("wheel", wheel, { capture: true, passive: false });
  root.addEventListener("pointerdown", down, true);
  root.addEventListener("pointermove", move, true);
  root.addEventListener("pointerup", up, true);
  root.addEventListener("pointercancel", up, true);
  root.addEventListener("keydown", keyDown, true);
  root.addEventListener("keyup", keyUp, true);
  spaceHeld();
  return () => {
    root.removeEventListener("keydown", keyDown, true);
    root.removeEventListener("keyup", keyUp, true);
    window.removeEventListener("pointermove", panMove, true);
    window.removeEventListener("pointerup", panEnd, true);
    window.removeEventListener("pointercancel", panEnd, true);
    root.removeEventListener("wheel", wheel, { capture: true });
    root.removeEventListener("pointerdown", down, true);
    root.removeEventListener("pointermove", move, true);
    root.removeEventListener("pointerup", up, true);
    root.removeEventListener("pointercancel", up, true);
  };
}
