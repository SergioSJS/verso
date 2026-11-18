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
// zoom about the pointer; a trackpad's two fingers pan. With no tool on, the board's wheel is
// Excalidraw's own. Two fingers on a tool's layer (a phone, a tablet) zoom
// and pan the board; the tool's own stroke under the first finger is
// cancelled. Safari's own pinch (gesture events) Excalidraw hears on the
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

/** The layers that are tools over the board. */
export const TOOL_LAYERS = ".board-ruler, .board-walls, .board-fog, .board-scene-align, [data-board-tool]";
/** Their bars and balloons keep their own wheel and fingers. */
const OWN = ".board-edit, .board-edit-balloon, [role='menu'], .board-scene-align-bar";

/** Excalidraw's own zoom range. */
const ZOOM: [number, number] = [0.1, 30];
const HANDED = Symbol("handed");

const inTool = (t: EventTarget | null): boolean => t instanceof Element && t.closest(TOOL_LAYERS) !== null && t.closest(OWN) === null;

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

/** Whether a wheel event comes from a trackpad's two fingers (or a pinch,
 *  which macOS sends with Ctrl), not a mouse's wheel. The usual signs: a
 *  sideways part (a wheel has none), WebKit and Chromium's older
 *  `wheelDeltaY` being −3 × `deltaY` for a trackpad and a multiple of 120
 *  a notch for a wheel, Firefox's wheel counting lines (`deltaMode` 1),
 *  and a pixel delta with a fraction where the older field is absent. */
export function fromTrackpad(e: WheelLike): boolean {
  if (e.deltaMode !== 0) return false;
  if ((e.deltaX ?? 0) !== 0) return true;
  const w = e.wheelDeltaY;
  if (typeof w === "number" && w !== 0) {
    if (w === -3 * e.deltaY) return true;
    return w % 120 !== 0;
  }
  if (typeof w === "number") return true;
  return !Number.isInteger(e.deltaY) || Math.abs(e.deltaY) < 4;
}

/** What a wheel event does to a view, on Play's stage and over every
 *  table tool alike, one place (decided 2026-11-18 by the maintainer, "como
 *  Figma"): a trackpad's two fingers pan; a pinch (Ctrl with the wheel, as
 *  macOS sends it), Ctrl or ⌘ with any wheel, and a mouse's wheel zoom
 *  about the pointer (`px`, `py` in the view's pixels) by `wheelFactor`,
 *  held to `lo`…`hi`. */
export function wheelView(c: ViewCam, e: WheelLike, px: number, py: number, lo: number, hi: number): ViewCam {
  if (!e.ctrlKey && !e.metaKey && fromTrackpad(e)) {
    const dx = e.deltaX ?? 0;
    if (dx === 0 && e.deltaY === 0) return c;
    return { zoom: c.zoom, scrollX: c.scrollX - dx / c.zoom, scrollY: c.scrollY - e.deltaY / c.zoom };
  }
  const zoom = Math.min(hi, Math.max(lo, c.zoom * wheelFactor(e)));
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

/** Listens on Excalidraw's own element (`root`, `.excalidraw`), before any
 *  layer does; returns the way to stop. */
export function navThrough(root: HTMLElement, api: () => ExcalidrawImperativeAPI | null): () => void {
  const local = (p: { x: number; y: number }): { x: number; y: number } => {
    const r = root.getBoundingClientRect();
    return { x: p.x - r.left, y: p.y - r.top };
  };
  const wheel = (e: WheelEvent): void => {
    if ((e as unknown as Record<symbol, boolean>)[HANDED] || !inTool(e.target)) return;
    const a = api();
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();
    // About the pointer: the board's point under it stays under it.
    const st = a.getAppState();
    const p = local({ x: e.clientX, y: e.clientY });
    const v = wheelView({ zoom: st.zoom.value, scrollX: st.scrollX, scrollY: st.scrollY }, e as WheelLike, p.x, p.y, ZOOM[0], ZOOM[1]);
    if (v.zoom === st.zoom.value && v.scrollX === st.scrollX && v.scrollY === st.scrollY) return;
    a.updateScene({ appState: { zoom: { value: v.zoom }, scrollX: v.scrollX, scrollY: v.scrollY } as never });
  };
  // A pan through a tool's layer: Space held, the middle button, or
  // Excalidraw's hand tool.
  // From where the press began (Excalidraw's state read back between two
  // moves of one frame is the one before the first: deltas were lost).
  let pan: { id: number; x: number; y: number; sx: number; sy: number; z: number } | null = null;
  let panned = false;
  const panMove = (e: PointerEvent): void => {
    if (!pan || e.pointerId !== pan.id) return;
    e.stopPropagation();
    e.preventDefault();
    const a = api();
    if (!a) return;
    const dx = e.clientX - pan.x;
    const dy = e.clientY - pan.y;
    if (dx === 0 && dy === 0) return;
    panned = true;
    a.updateScene({ appState: { scrollX: pan.sx + dx / pan.z, scrollY: pan.sy + dy / pan.z } as never });
  };
  const panEnd = (e: PointerEvent): void => {
    if (!pan || e.pointerId !== pan.id) return;
    e.stopPropagation();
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
    pan = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: st.scrollX, sy: st.scrollY, z: st.zoom.value };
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
  const down = (e: PointerEvent): void => {
    if (panStart(e)) return;
    if (e.pointerType !== "touch" || (e as unknown as Record<symbol, boolean>)[HANDED]) return;
    if (!pinch && !inTool(e.target)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size < 2) return;
    e.stopPropagation();
    e.preventDefault();
    if (pinch) return;
    const a = api();
    const s = span();
    if (!a || !s) return;
    // The first finger's stroke is the tool's no more: cancelled where it began.
    const [first] = [...fingers.keys()];
    const t = e.target instanceof Element ? (e.target.closest(TOOL_LAYERS) ?? e.target) : null;
    if (t && first !== undefined) {
      const c = new PointerEvent("pointercancel", { bubbles: true, pointerId: first, pointerType: "touch" });
      (c as unknown as Record<symbol, boolean>)[HANDED] = true;
      t.dispatchEvent(c);
    }
    const st = a.getAppState();
    pinch = { start: { zoom: st.zoom.value, scrollX: st.scrollX, scrollY: st.scrollY }, from: s };
  };
  const move = (e: PointerEvent): void => {
    if (e.pointerType !== "touch" || !fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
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
