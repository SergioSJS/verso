// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Excalidraw's own interaction kept off the table's things on the board
// (ADR 0121 P0-1). A token and a map card are Excalidraw embeddables, and
// Excalidraw gives every embeddable what a drawn shape has: a second click
// "enters" it (the card layer then rose over the grid, the fog and the
// walls), and its selection draws eight resize handles and a rotation
// handle. Here:
//
// - a token, a map card, a bare picture and a bare video are never
//   entered (a video's card is drawn as a picture is; entered, its right
//   click landed on it and the Mac app showed WebKit's own menu, N4 of the
//   real-app retest of 2026-11-22): an entered
//   one is let go at once, and the board never treats it as entered;
// - a selected token, and a map or picture card inside a scene, show no
//   handles and cannot be resized or rotated. The mechanism is Excalidraw's
//   own: while `croppingElementId` names an element that is not an
//   Excalidraw image, its renderer draws no transform handles and its
//   pointer code starts no resize or rotation (`maybeHandleResize` returns
//   at once), while a drag of the element still moves it. Seen in
//   Excalidraw's source (renderInteractiveScene, maybeHandleResize) and
//   held by e2e/board-token-guard.spec.mjs, which fails if a later build
//   changes it;
// - for a window that does not run the scene (a player, a reader), a press
//   on a token selects it (its panel) and never drags it: a player's drag
//   on the board was never sent (the real-server QA, 2026-11-17, M1); she
//   moves her token in Tokens mode (ADR 0124), or by the arrows, both
//   judged by the server — on the rail every window's Desenho is so
//   (Travar, decided 2026-11-19);
// - a map card inside a scene is never nudged by an arrow key nor carried
//   by a selection's drag (pressHit.ts; the maintainer's test, 2026-11-18:
//   the map moved while he only moved a token); in a window that does not
//   run the scene it is never dragged at all. Who runs the scene (decided
//   2026-11-19, A1) moves and resizes it on purpose once he unlocked it
//   (*Destravar mapa*, the scene's own switch, mapLock.ts, 2026-11-20): a
//   first press selects it alone, with Excalidraw's handles; a press on it
//   then selected drags it, and its handles resize it — its scene follows
//   (useMapFollow.ts). Locked (the default), nobody does;
// - a finger's press is judged as in Tokens mode (pressHit.ts `touchHit`, the
//   polish round of 2026-11-19): a token, then a door button, each 44 px
//   across at any zoom, the nearest winning and a token always before a
//   door; a token grabbed near it, not on it, is handed to Excalidraw as a
//   press inside it, the whole gesture moved by the same offset, so a drag
//   carries it as far as the finger goes;
// - a double click on a token opens its note beside the board;
// - a right click on the one picture card selected is the window's picture
//   menu, as it was while the picture was entered.

import { CaptureUpdateAction, sceneCoordsToViewportCoords, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject, useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { isBarePicture, isBareVideo } from "./cards";
import { type El, isMap, isNode, nodeData } from "./model";
import { DRAG_FROM } from "./playHit";
import { isMapInScene, mapFree, topHit, touchHit, withoutMaps } from "./pressHit";
import { sceneOf } from "./scene";
import { isToken, tokenNote } from "./token";
import { boardIndex, cropIn, withoutTokens } from "./tokenSelection";
import { type BoardHost } from "./types";

const inside = (e: { x: number; y: number; width: number; height: number }, f: { x: number; y: number; width: number; height: number }): boolean => {
  const cx = e.x + e.width / 2;
  const cy = e.y + e.height / 2;
  return cx >= f.x && cy >= f.y && cx <= f.x + f.width && cy <= f.y + f.height;
};

const NO_ELS: readonly El[] = [];

/** Where a key is typed, not a command of the board's. */
export const typing = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || !!t.closest(".board-card-editor") || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && !["checkbox", "radio", "button", "range"].includes(t.type)));

/** What the guard does to an element: never entered; also no handles.
 *  `frames`: the board's frames, when they are at hand (`boardIndex`). */
export function guardOf(e: El, els: readonly El[], host: BoardHost, mapRuns = false, frames: readonly El[] = els): { enter: boolean; handles: boolean } {
  if (e.type !== "embeddable" || !isNode(e)) return { enter: false, handles: false };
  const n = nodeData(e);
  if (!n) return { enter: false, handles: false };
  if (isToken(n)) return { enter: true, handles: true };
  const picture = isMap(n) || isBarePicture(n, host) || isBareVideo(n, host);
  if (!picture) return { enter: false, handles: false };
  const inScene = frames.some((f) => f.type === "frame" && !f.isDeleted && inside(e, f) && sceneOf(nodeData(f), host.lang) !== null);
  // Who runs the scene keeps the handles of its map while it is unlocked
  // (A1, 2026-11-19; the lock, 2026-11-20).
  return { enter: true, handles: inScene && !mapFree(e, els, host.lang, mapRuns) };
}

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  /** This window runs the scene (moves any token on the board). */
  runs: boolean;
  container: RefObject<HTMLDivElement | null>;
};

export type Guard = {
  /** Called from the board's onChange: the entered card, as the board
   *  should take it (null when it is guarded), after setting the state. */
  onChange: (state: AppState) => string | null;
  /** A double click on `hit`: opened beside when it is a token. */
  dblclick: (hit: El) => boolean;
};

export function useTokenGuard({ api, host, runs, container }: Deps): Guard {
  const runsRef = useRef(runs);
  runsRef.current = runs;
  // Who runs the scene, for its map (not its tokens: Travar keeps those in
  // Desenho): the game master, a co-game-master, the folder's owner.
  const mapRuns = (): boolean => !(host.readOnly?.() ?? false) && (host.tokens ? host.tokens.master() : true);
  const pending = useRef(false);

  const els = (): El[] => (api.current?.getSceneElements() ?? []) as unknown as El[];

  /** What a state asks of the guard: an entered card let go, the crop
   *  (no handles) on the one element selected that takes none. */
  const plan = (state: AppState): { entered: string | null; blockEnter: boolean; ours: boolean; want: string | null; fix: boolean } => {
    const entered = state.activeEmbeddable?.state === "active" ? state.activeEmbeddable.element.id : null;
    const ids = Object.keys(state.selectedElementIds).filter((k) => state.selectedElementIds[k]);
    const all = entered || ids.length > 0 || state.croppingElementId ? els() : NO_ELS;
    // Indexed once per list of elements (tokenSelection.ts `boardIndex`): a
    // drag's every change looks up only what is selected.
    const { byId } = boardIndex(all);
    const enteredEl = entered ? byId.get(entered) : undefined;
    const blockEnter = enteredEl ? guardOf(enteredEl, all, host).enter : false;
    // One element, or several of which one takes no handles (two tokens, a
    // token with a drawing): the crop, so the selection's handles, drawn
    // or not, never resize or rotate it.
    const runsMap = mapRuns();
    const want = cropIn(ids, all, (e, frames) => guardOf(e, all, host, runsMap, frames).handles);
    const cropping = state.croppingElementId ?? null;
    // Only a crop of ours is taken back: an Excalidraw image's own crop stays.
    const ours = cropping === null || byId.get(cropping)?.type === "embeddable";
    return { entered, blockEnter, ours, want, fix: blockEnter || (ours && cropping !== want) };
  };
  // The selection as the last change left it: Excalidraw enters a card
  // clicked on its centre 100 ms after the click, and selects it again as
  // it does (App.tsx, `setTimeout(… activeEmbeddable …, 100)`). A token let
  // go by Esc within those 100 ms came back selected (e2e
  // board-token-escape, most runs in WebKit): an entry the guard refuses
  // gives back the selection it found.
  const lastIds = useRef<string[]>([]);
  const restore = useRef<{ entered: string; ids: string[] } | null>(null);
  const onChange = (state: AppState): string | null => {
    const { entered, blockEnter, fix } = plan(state);
    const ids = Object.keys(state.selectedElementIds).filter((k) => state.selectedElementIds[k]);
    if (blockEnter && entered && !lastIds.current.includes(entered) && ids.length === 1 && ids[0] === entered) restore.current = { entered, ids: lastIds.current };
    lastIds.current = ids;
    if (fix && !pending.current) {
      pending.current = true;
      window.setTimeout(() => {
        pending.current = false;
        const a = api.current;
        if (!a) return;
        // Planned again from the state as it is now, never the one that asked.
        const st = a.getAppState();
        const back = restore.current;
        restore.current = null;
        const sel = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
        const undo = back && sel.length === 1 && sel[0] === back.entered ? { selectedElementIds: Object.fromEntries(back.ids.map((k) => [k, true])) } : null;
        const now = plan(undo ? ({ ...st, ...undo, activeEmbeddable: null } as AppState) : st);
        if (!now.fix && !undo) return;
        a.updateScene({ appState: { ...(undo ?? {}), ...(now.blockEnter || undo ? { activeEmbeddable: null } : {}), ...(now.ours ? { croppingElementId: now.want } : {}) } as never, captureUpdate: CaptureUpdateAction.NEVER });
      }, 0);
    }
    return blockEnter ? null : entered;
  };

  // A press on a token by a window that does not run the scene, and a
  // press on a map card inside a scene by any window: selected, never
  // dragged (its own listener, before Excalidraw's). A drag of a selection
  // that holds such a map leaves the map behind. A finger kept from
  // Excalidraw is handed to it after all when a second one comes down: a
  // pinch that starts on the map still zooms.
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const ours = new WeakSet<Event>();
    // `door`: a door button a finger's tap opens or shuts when let go.
    let held: { id: number; x: number; y: number; target: EventTarget; door?: HTMLElement } | null = null;
    // A token a finger grabbed near it, not on it: the whole gesture is
    // handed to Excalidraw moved by (dx, dy), so it starts inside the token
    // and the token travels as far as the finger does.
    let shift: { id: number; dx: number; dy: number; door: boolean; to: HTMLCanvasElement } | null = null;
    // A door's own click after a press the board took (ms, performance.now()).
    let swallow = 0;
    const replay = (h: { id: number; x: number; y: number; target: EventTarget }): void => {
      const ev = new PointerEvent("pointerdown", { pointerId: h.id, pointerType: "touch", isPrimary: true, clientX: h.x, clientY: h.y, button: 0, buttons: 1, bubbles: true, cancelable: true, composed: true });
      ours.add(ev);
      h.target.dispatchEvent(ev);
    };
    const relay = (e: PointerEvent, dx: number, dy: number, target: EventTarget | null = e.target): void => {
      e.preventDefault();
      e.stopPropagation();
      const ev = new PointerEvent(e.type, { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, clientX: e.clientX + dx, clientY: e.clientY + dy, screenX: e.screenX + dx, screenY: e.screenY + dy, button: e.button, buttons: e.buttons, width: e.width, height: e.height, pressure: e.pressure, shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, bubbles: true, cancelable: true, composed: true });
      ours.add(ev);
      target?.dispatchEvent(ev);
    };
    const canvas = (): HTMLCanvasElement | null => el.querySelector<HTMLCanvasElement>("canvas.excalidraw__canvas.interactive");
    // The Prepare board's door buttons (doorButtons.tsx) on the screen; Play's take no pointer.
    const doorButtons = (): HTMLElement[] => Array.from(el.querySelectorAll<HTMLElement>(".board-doors .board-door")).filter((b) => b.style.display !== "none" && b.getClientRects().length > 0);
    const doorOf = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? (t.closest<HTMLElement>(".board-door") ?? null) : null);
    const down = (e: PointerEvent): void => {
      if (ours.has(e) || (e.button !== 0 && e.pointerType === "mouse")) return;
      const a = api.current;
      const onDoor = doorOf(e.target);
      if (!a || !(e.target instanceof HTMLCanvasElement || (onDoor && e.pointerType === "touch"))) return;
      if (e.pointerType === "touch" && held && held.id !== e.pointerId) {
        const h = held;
        held = null;
        replay(h);
        return;
      }
      const st = a.getAppState();
      if (st.activeTool.type !== "selection") return;
      const p = viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, st);
      const all = els();
      // A finger: a token, then a door, 44 px across at any zoom (pressHit.ts).
      const buttons = e.pointerType === "touch" ? doorButtons() : [];
      const middles = buttons.map((b) => {
        const r = b.getBoundingClientRect();
        return viewportCoordsToSceneCoords({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }, st);
      });
      const finger = e.pointerType === "touch" ? touchHit(all, middles, p, st.zoom.value) : null;
      if (finger && "door" in finger) {
        const b = buttons[finger.door];
        if (!b || b === onDoor) return;
        // Another door is nearer than the one pressed, or the press is on the board: on release.
        e.preventDefault();
        e.stopPropagation();
        const c = canvas();
        held = { id: e.pointerId, x: e.clientX, y: e.clientY, target: c ?? e.target!, door: b };
        return;
      }
      const near = finger && "token" in finger ? finger : null;
      if (near && runsRef.current && (onDoor || !near.inside)) {
        const c = canvas();
        if (!c) return;
        const at = sceneCoordsToViewportCoords({ sceneX: near.grab.x, sceneY: near.grab.y }, st);
        shift = { id: e.pointerId, dx: at.x - e.clientX, dy: at.y - e.clientY, door: onDoor !== null, to: c };
        relay(e, shift.dx, shift.dy, c);
        return;
      }
      if (onDoor && !near) return;
      const token = runsRef.current ? undefined : (near?.token ?? [...all].reverse().find((x) => x.type === "embeddable" && isToken(nodeData(x)) && p.x >= x.x && p.x <= x.x + x.width && p.y >= x.y && p.y <= x.y + x.height));
      const top = token ? undefined : topHit(all, p);
      const map = top && isMapInScene(top, all, host.lang) ? top : undefined;
      // Who runs the scene, pressing its unlocked map already selected
      // alone: Excalidraw's own drag (A1, 2026-11-19; the lock, 2026-11-20);
      // the scene follows when it is let go.
      const sel = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
      const free = map !== undefined && mapFree(map, all, host.lang, mapRuns());
      if (map && !token && free && !e.shiftKey && sel.length === 1 && sel[0] === map.id) return;
      const hit = token ?? map;
      if (!hit) {
        // A selection dragged or pressed: its maps inside a scene let go first.
        // So do its tokens when it holds other things: a token moves by itself.
        const ids = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
        const noMaps = withoutMaps(ids, all, host.lang);
        const kept = withoutTokens(noMaps ?? ids, new Map(all.map((x) => [x.id, x] as const))) ?? noMaps;
        if (kept) flushSync(() => a.updateScene({ appState: { selectedElementIds: Object.fromEntries(kept.map((k) => [k, true])) } as never, captureUpdate: CaptureUpdateAction.NEVER }));
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (onDoor) swallow = performance.now() + 1500;
      if (e.pointerType === "touch") held = { id: e.pointerId, x: e.clientX, y: e.clientY, target: onDoor ? (canvas() ?? e.target!) : e.target! };
      // ⇧ adds the map to the selection, or takes it out, as Excalidraw would.
      const was = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
      const next = map && e.shiftKey ? (was.includes(hit.id) ? was.filter((k) => k !== hit.id) : [...was, hit.id]) : [hit.id];
      a.updateScene({ appState: { selectedElementIds: Object.fromEntries(next.map((k) => [k, true])), croppingElementId: next.length === 1 && !free ? next[0] : null } as never, captureUpdate: CaptureUpdateAction.NEVER });
    };
    const move = (e: PointerEvent): void => {
      if (ours.has(e)) return;
      if (shift && shift.id === e.pointerId) return relay(e, shift.dx, shift.dy, shift.to);
      if (!held || held.id !== e.pointerId) return;
      if (held.door && Math.hypot(e.clientX - held.x, e.clientY - held.y) > DRAG_FROM) {
        // Not a tap on the door: the board's own press after all, from where it began.
        const h = held;
        held = null;
        replay(h);
        return;
      }
      if (!held.door) held = { ...held, x: e.clientX, y: e.clientY };
    };
    const up = (e: PointerEvent): void => {
      if (ours.has(e)) return;
      if (shift && shift.id === e.pointerId) {
        const s = shift;
        shift = null;
        relay(e, s.dx, s.dy, s.to);
        if (s.door) swallow = performance.now() + 600;
        return;
      }
      if (held && held.id === e.pointerId) {
        const door = e.type === "pointerup" ? held.door : undefined;
        held = null;
        if (door) {
          e.preventDefault();
          e.stopPropagation();
          door.click();
          swallow = performance.now() + 600;
        }
      }
    };
    // The click a finger's tap leaves on a door button the board took the press from.
    const click = (e: MouseEvent): void => {
      if (performance.now() < swallow && doorOf(e.target) && e.isTrusted) {
        swallow = 0;
        e.preventDefault();
        e.stopPropagation();
      }
    };
    // An arrow key nudges what is selected: never a map inside a scene.
    const key = (e: KeyboardEvent): void => {
      if (!e.key.startsWith("Arrow") || typing(e.target)) return;
      const a = api.current;
      if (!a) return;
      const st = a.getAppState();
      if (st.editingTextElement) return;
      const ids = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
      if (ids.length === 0) return;
      const all = els();
      const byId = new Map(all.map((x) => [x.id, x] as const));
      const maps = ids.filter((id) => isMapInScene(byId.get(id), all, host.lang));
      if (maps.length === ids.length) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const noMaps = ids.filter((id) => !maps.includes(id));
      // Nor a token with other things: it moves by itself (its arrows, alone).
      const kept = withoutTokens(noMaps, byId) ?? noMaps;
      if (kept.length === ids.length) return;
      flushSync(() => a.updateScene({ appState: { selectedElementIds: Object.fromEntries(kept.map((k) => [k, true])) } as never, captureUpdate: CaptureUpdateAction.NEVER }));
    };
    // A picture card is never entered, so a right click on it, selected,
    // lands on Excalidraw's canvas and opened the board's menu: the
    // window's picture menu (open, download, copy) was lost with the
    // entering (e2e/menus.spec.mjs). The click goes on to the picture
    // itself, where the window's menu answers; before Excalidraw's own
    // listener, which never sees it. Only the one picture selected and
    // topmost at the point, as when it was entered.
    const menu = (e: MouseEvent): void => {
      const a = api.current;
      if (!a || !(e.target instanceof HTMLCanvasElement)) return;
      const st = a.getAppState();
      const ids = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
      if (ids.length !== 1) return;
      const all = els();
      const top = topHit(all, viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, st));
      if (!top || top.id !== ids[0] || top.type !== "embeddable") return;
      const n = nodeData(top);
      if (!n || isToken(n) || isMap(n) || !isBarePicture(n, host)) return;
      const img = Array.from(el.querySelectorAll<HTMLImageElement>(`.board-card-slot[data-card="${CSS.escape(top.id)}"] .board-card-image img`)).find((i) => i.getClientRects().length > 0);
      if (!img) return;
      e.preventDefault();
      e.stopPropagation();
      img.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, button: 2, buttons: 2 }));
    };
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true);
    el.addEventListener("pointercancel", up, true);
    el.addEventListener("keydown", key, true);
    el.addEventListener("contextmenu", menu, true);
    el.addEventListener("click", click, true);
    return () => {
      el.removeEventListener("contextmenu", menu, true);
      el.removeEventListener("click", click, true);
      el.removeEventListener("pointerdown", down, true);
      el.removeEventListener("pointermove", move, true);
      el.removeEventListener("pointerup", up, true);
      el.removeEventListener("pointercancel", up, true);
      el.removeEventListener("keydown", key, true);
    };
  }, [api, container, host]);

  const dblclick = (hit: El): boolean => {
    const n = nodeData(hit);
    const note = n && isToken(n) ? tokenNote(n) : null;
    if (!note) return false;
    if (host.exists(note)) host.openFile(note, true);
    return true;
  };

  return { onChange, dblclick };
}
