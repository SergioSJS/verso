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
// on, the wheel zooms about the pointer as it does in Play (`playView.tsx`,
// the same rate): the plain wheel, Ctrl or ⌘ with it, and a trackpad's
// pinch (a wheel with Ctrl). With no tool on, the board's wheel is
// Excalidraw's own. Two fingers on a tool's layer (a phone, a tablet) zoom
// and pan the board; the tool's own stroke under the first finger is
// cancelled. Safari's own pinch (gesture events) Excalidraw hears on the
// document.

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

/** The layers that are tools over the board. */
export const TOOL_LAYERS = ".board-ruler, .board-walls, .board-fog, [data-board-tool]";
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
    const v = pinchView({ zoom: st.zoom.value, scrollX: st.scrollX, scrollY: st.scrollY }, { ...p, d: 1 }, { ...p, d: wheelFactor(e) });
    if (v.zoom === st.zoom.value) return;
    a.updateScene({ appState: { zoom: { value: v.zoom }, scrollX: v.scrollX, scrollY: v.scrollY } as never });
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
  return () => {
    root.removeEventListener("wheel", wheel, { capture: true });
    root.removeEventListener("pointerdown", down, true);
    root.removeEventListener("pointermove", move, true);
    root.removeEventListener("pointerup", up, true);
    root.removeEventListener("pointercancel", up, true);
  };
}
