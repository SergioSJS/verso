// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Tokens mode on the board (ADR 0124 item 2, step R2): a layer over the
// board's canvas that takes the pointer, so Excalidraw gets none, with
// Jogar's hit rule (`playHit.ts`) on the board's own camera.
//
// - A left click on a token selects it: the square box in the theme's
//   accent (token.css). The RIGHT button opens its floating buttons (the
//   HUD), and on a finger a tap on the token already selected; a click
//   elsewhere puts them away. Shift+F10 or the menu key opens
//   them for the token selected.
// - A drag on a token this person moves carries a ghost of it, snapped to
//   the scene's cells, with the path from where it stands and the distance
//   in the scene's units (Foundry's drag ruler); the drop is the judged
//   move (`useMoves`: the room's for a player, the walls' for the game
//   master, Alt or "Mover livre" passing them). Several selected (Shift +
//   a click or a box) go together, each judged as its own (2026-12-22).
// - A click on a door's button (who runs the scene) opens or shuts it; on
//   a note's card, its note opens beside. A double click on a token opens
//   its note beside.
// - Anything else pans; the wheel and two fingers are the board's
//   (boardNav.ts, through `data-board-tool`). A press held still is a ping
//   (`ping.ts`); the game master's Shift + hold is "Trazer todos aqui".
// - Esc lets go of the drag, then the HUD, then the selection, then this
//   person's targets; never the mode. T over a token targets it (ADR 0124's
//   T, `railLayer.tsx`'s keys, `targets.ts`).
//
// What is served does not change: this layer reads what the board holds.

import { viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type KeyboardEvent as ReactKey, type PointerEvent as ReactPointer, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { type El, nodeData } from "./model";
import { elementsStamp } from "./lightCache";
import { type PlayScene, pressHeld } from "./play";
import { DOUBLE, DRAG_FROM, type HitDoor, hitPile, hitPlay, pileNext, pileTakes } from "./playHit";
import { cardAt, notesIn } from "./playCards";
import { DOOR_MENU } from "./doorButtons";
import { PING, holdState } from "./ping";
import { reading } from "./ruler";
import { type RailStrings } from "./railStrings";
import { contextClick, dropAt } from "./tokenMove";
import { MAC } from "../platform";
import { tokenNote, tokensOf } from "./token";
import { tellHand } from "./tokenHand";
import { type MenuAct, MenuActs } from "./vttUi";

type Box = { x: number; y: number; width: number; height: number };

/** An act of the empty board's right-click menu in Tokens mode. */
export type EmptyItem = MenuAct;

type Props = {
  rs: RailStrings;
  lang: string;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  scenes: readonly PlayScene[];
  elements: readonly El[];
  movable: (el: El) => boolean;
  /** A drag began on a token this person does not move: said (UX 1 of
   *  2026-11-21), the map panned as before. */
  notMine?: (() => void) | undefined;
  /** A token taken with `n` more at the same place: another press takes the
   *  next. Said. */
  under?: ((n: number, finger: boolean) => void) | undefined;
  /** A right click on the empty board: a few acts for who runs the scenes
   *  (UX 6 of 2026-11-21); none, no menu. */
  emptyItems?: ((at: { x: number; y: number }, client: { x: number; y: number }) => readonly EmptyItem[]) | undefined;
  placed: ReadonlyMap<string, { x: number; y: number }>;
  moveTo: (id: string, x: number, y: number, free?: boolean) => void;
  /** The doors' buttons who runs the scene opens and shuts; none for a player. */
  doors: () => HitDoor[];
  flip?: ((scene: string, wall: string) => void) | undefined;
  /** A door's menu, for who runs the scene (a right click, a finger held,
   *  the menu key on its button): open, shut, lock, unlock. */
  doorItems?: { of: (scene: string, wall: string) => readonly EmptyItem[]; label: string } | undefined;
  selected: string | null;
  select: (id: string | null) => void;
  hud: string | null;
  setHud: (id: string | null) => void;
  /** A note's file opened beside the board. */
  open: (file: string) => void;
  /** Several tokens selected (Shift + a click adds one or takes it out,
   *  Shift + a drag on the map takes those in its box, a finger held on
   *  one adds it): dragged, they go together. */
  selectMany?: ((ids: readonly string[]) => void) | undefined;
  moveMany?: ((to: readonly { id: string; x: number; y: number }[], free?: boolean) => void) | undefined;
  /** The right click's menu on one of several tokens selected. */
  groupItems?: ((ids: readonly string[]) => readonly EmptyItem[]) | undefined;
  /** Notas mode: a card clicked is selected too (its tools act on it). */
  pick?: ((id: string) => void) | undefined;
  /** A press held still at a board point; `bring`: with Shift. */
  ping: (at: { x: number; y: number }, bring: boolean) => void;
  /** Where the pointer is, for the others on the board (Excalidraw's own
   *  pointer, which takes no pointer here, told it before). */
  pointer?: ((x: number, y: number, down: boolean) => void) | undefined;
  /** A finger's tap on a scene's map with a token of this person's selected:
   *  a way there is asked (useWalk.ts, ADR 0121 item 5a); whether it was. */
  walkTo?: ((id: string, at: { x: number; y: number }) => boolean) | undefined;
  /** A way asked or walked now is let go of (Esc, a press on a token);
   *  whether there was one. */
  walkOff?: (() => boolean) | undefined;
  /** A finger pressed, or a mouse: the arrows are a finger's. */
  finger?: ((touch: boolean) => void) | undefined;
  /** Esc with nothing else to let go: this person's targets (ADR 0124's
   *  T); whether there were any. */
  letGoTargets?: (() => boolean) | undefined;
};

type Grab = {
  id: number;
  x: number;
  y: number;
  at: number;
  /** The token pressed, the door, the note's card (its file). */
  token: string | null;
  /** The tokens at the place pressed, the one it takes first (playHit.ts). */
  pile: readonly string[];
  door: HitDoor | null;
  card: string | null;
  cardId: string | null;
  /** Where the pointer lies inside the token pressed (board units). */
  dx: number;
  dy: number;
  /** The view when the press began (a pan from where it began). */
  view: { scrollX: number; scrollY: number; zoom: number };
  mode: "press" | "drag" | "pan" | "pinged" | "box" | "added";
  shift: boolean;
  /** Where the press fell on the board. */
  from: { x: number; y: number };
};

/** A token dragged with the one under the pointer: from where, and to where. */
type Mate = { id: string; from: Box; to: { x: number; y: number } };
type Drag = { id: string; from: Box; to: { x: number; y: number }; scene: PlayScene | null; mates: Mate[] };

const centre = (b: Box): { x: number; y: number } => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const holds = (b: Box, p: { x: number; y: number }): boolean => p.x >= b.x && p.y >= b.y && p.x <= b.x + b.width && p.y <= b.y + b.height;
/** The smallest scene holding the point. */
const sceneAt = (scenes: readonly PlayScene[], p: { x: number; y: number }): PlayScene | null =>
  [...scenes].filter((s) => holds(s.box, p)).sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)[0] ?? null;
const coarse = (): boolean => typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

export function TokensMode(p: Props): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const grab = useRef<Grab | null>(null);
  const pointers = useRef(new Set<number>());
  const hold = useRef(0);
  /** The last press's kind of pointer: a finger's long press opens the map's menu. */
  const lastPointer = useRef("");
  /** A finger's long press opened the menu: its lift makes no mouse press
   *  of its own (the browser's would focus the board and close the menu). */
  const heldMenu = useRef(false);
  const lastTap = useRef<{ id: string; at: number; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: readonly EmptyItem[]; label?: string } | null>(null);
  /** The menu of a door, at a point of the window. False: it has none. */
  const doorMenu = (d: { scene: string; wall: string }, client: { x: number; y: number }): boolean => {
    const of = live.current.doorItems;
    const items = of?.of(d.scene, d.wall) ?? [];
    const r = root.current?.getBoundingClientRect();
    if (!of || items.length === 0 || !r) return false;
    live.current.setHud(null);
    setMenu({ x: client.x - r.left, y: client.y - r.top, items, label: of.label });
    return true;
  };
  /** The menu of the several tokens selected, `token` among them, at a point
   *  of the window. False: one at most, or nothing to do to them. */
  const manyMenu = (token: string, client: { x: number; y: number }): boolean => {
    const several = picked();
    const items = several.length > 1 && several.includes(token) ? (live.current.groupItems?.(several) ?? []) : [];
    const r = root.current?.getBoundingClientRect();
    if (items.length === 0 || !r) return false;
    live.current.setHud(null);
    setMenu({ x: client.x - r.left, y: client.y - r.top, items, label: live.current.rs.groupMenu });
    return true;
  };
  useEffect(() => {
    const stage = root.current?.parentElement;
    if (!stage) return;
    const ask = (e: Event): void => {
      const b = (e.target as HTMLElement).getBoundingClientRect();
      doorMenu((e as CustomEvent<{ scene: string; wall: string }>).detail, { x: b.right, y: b.bottom });
    };
    stage.addEventListener(DOOR_MENU, ask);
    return () => stage.removeEventListener(DOOR_MENU, ask);
  }, []);
  const menuBox = useRef<HTMLDivElement>(null);
  // Kept whole inside the board: a right click near its right or bottom
  // edge drew it partly outside (Fable 2026-11-22 ui M9).
  useLayoutEffect(() => {
    const box = menuBox.current;
    const r = root.current?.getBoundingClientRect();
    if (!menu || !box || !r) return;
    const m = box.getBoundingClientRect();
    const fit = (at: number, size: number, room: number): number => Math.max(4, Math.min(at, room - size - 4));
    box.style.left = `${fit(menu.x, m.width, r.width)}px`;
    box.style.top = `${fit(menu.y, m.height, r.height)}px`;
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    menuBox.current?.querySelector<HTMLElement>("button")?.focus();
    const away = (e: PointerEvent): void => {
      if (!menuBox.current?.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [menu]);
  /** The drag as the last pointer move left it, not as last drawn: React
   *  draws a move's update in a later task, and a quick flick's release
   *  came first (the drop lost, or a cell short). */
  const dragNow = useRef<Drag | null>(null);
  const putDrag = (d: Drag | null): void => {
    const was = dragNow.current;
    dragNow.current = d;
    // Who follows the hand (the sight of a scene that is live).
    if (d && (!was || was.to.x !== d.to.x || was.to.y !== d.to.y)) tellHand(p.api, { kind: "drag", id: d.id, x: d.to.x, y: d.to.y });
    else if (!d && was) tellHand(p.api, { kind: "end" });
    setDrag(d);
  };
  const live = useRef(p);
  live.current = p;

  useEffect(
    () => () => {
      window.clearTimeout(hold.current);
      pressHeld.now = false;
      if (dragNow.current) tellHand(live.current.api, { kind: "end" });
    },
    [],
  );

  const appState = () => p.api.current?.getAppState();
  const boardAt = (e: { clientX: number; clientY: number }): { x: number; y: number } | null => {
    const st = appState();
    if (!st) return null;
    const q = viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, st);
    return { x: q.x, y: q.y };
  };
  // Where the tokens are now: the board's own scene, not the elements last
  // drawn into this layer, which follow a move from the room a render late
  // (2026-11-20: the first click on a token another person had just moved
  // hit nothing; the server's board-undo test). Only those this layer is
  // given are counted (a mode with no tokens has none).
  // The tokens themselves are found again only when an element changed
  // (Fable 2026-11-21 board-ui M7: a set of every element and a filter of
  // the board on each pointer move); where each is, read at use.
  const tokCache = useRef<{ given: readonly El[]; stamp: string; toks: ReturnType<typeof tokensOf> } | null>(null);
  const tokenList = () => {
    const all = p.api.current?.getSceneElements() as unknown as readonly El[] | undefined;
    const given = live.current.elements;
    const stamp = all ? elementsStamp(all) : "";
    let c = tokCache.current;
    if (!c || c.given !== given || c.stamp !== stamp) {
      const ids = new Set(given.map((e) => e.id));
      c = { given, stamp, toks: tokensOf(all?.filter((e) => ids.has(e.id)) ?? given) };
      tokCache.current = c;
    }
    return c.toks.map((t) => {
      const at = live.current.placed.get(t.el.id) ?? t.el;
      return { t, box: { x: at.x, y: at.y, width: t.el.width, height: t.el.height } };
    });
  };
  /** The tokens selected now, as the board holds them, of those this layer
   *  is given and this person moves. */
  const picked = (): string[] => {
    const ids = appState()?.selectedElementIds as Record<string, boolean> | undefined;
    if (!ids) return [];
    return live.current.elements.filter((e) => ids[e.id] && !e.isDeleted && live.current.movable(e)).map((e) => e.id);
  };
  const [box, setBox] = useState<Box | null>(null);
  /** The box drawn by Shift + a drag, from the press to the board's `at`. */
  const boxTo = (g: Grab, at: { x: number; y: number }): Box => ({ x: Math.min(g.from.x, at.x), y: Math.min(g.from.y, at.y), width: Math.abs(at.x - g.from.x), height: Math.abs(at.y - g.from.y) });
  /** `id` put into the selection, or taken out of it. */
  const toggle = (id: string): void => {
    const el = live.current.elements.find((e) => e.id === id && !e.isDeleted);
    if (!el || !live.current.movable(el)) return live.current.notMine?.();
    const was = picked();
    live.current.setHud(null);
    live.current.selectMany?.(was.includes(id) ? was.filter((x) => x !== id) : [...was, id]);
  };
  const stopHold = (): void => {
    window.clearTimeout(hold.current);
    hold.current = 0;
  };
  const cancel = (): void => {
    stopHold();
    grab.current = null;
    pressHeld.now = false;
    putDrag(null);
    setBox(null);
  };

  const down = (e: ReactPointer<HTMLDivElement>): void => {
    const st = appState();
    const at = boardAt(e);
    if (!st || !at) return;
    root.current?.focus({ preventScroll: true });
    lastPointer.current = e.pointerType;
    p.finger?.(e.pointerType !== "mouse");
    heldMenu.current = false;
    pointers.current.add(e.pointerId);
    // A second finger: the board's pinch (boardNav.ts), never a drag.
    if (pointers.current.size > 1) return cancel();
    const toks = tokenList();
    const zoom = st.zoom.value;
    const touch = e.pointerType === "touch" || coarse();
    const boxes = toks.map((x) => ({ id: x.t.el.id, ...x.box }));
    const hit = hitPlay(boxes, p.doors(), at.x, at.y, zoom, touch);
    const mine = new Set(toks.filter((x) => live.current.movable(x.t.el)).map((x) => x.t.el.id));
    const pile = hit && "token" in hit ? hitPile(boxes, at.x, at.y, zoom, touch, (id) => mine.has(id)) : [];
    const token = pileTakes(pile, p.selected ? [p.selected] : picked(), e.shiftKey && !!p.selectMany, (id) => mine.has(id));
    // The right button: the token's floating buttons, or none. On a Mac,
    // Ctrl+click is the right click (WebKit gives it as the left button).
    if (contextClick(e, MAC)) {
      e.preventDefault();
      if (token && manyMenu(token, { x: e.clientX, y: e.clientY })) {
        // Theirs is open.
      } else if (token) {
        p.select(token);
        p.setHud(token);
      } else if (hit && "door" in hit && doorMenu(hit.door, { x: e.clientX, y: e.clientY })) {
        // Its menu is open.
      } else {
        p.setHud(null);
        const items = p.emptyItems?.(at, { x: e.clientX, y: e.clientY }) ?? [];
        const r = root.current?.getBoundingClientRect();
        if (items.length > 0 && r) setMenu({ x: e.clientX - r.left, y: e.clientY - r.top, items });
      }
      return;
    }
    setMenu(null);
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const box = token ? toks.find((x) => x.t.el.id === token)?.box : undefined;
    const notes = notesIn(p.elements, { box: { x: -1e9, y: -1e9, width: 2e9, height: 2e9 } });
    const cardId = !hit ? cardAt(notes.map((c) => ({ id: c.el.id, x: c.el.x, y: c.el.y, width: c.el.width, height: c.el.height })), at.x, at.y) : null;
    const g: Grab = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      at: performance.now(),
      token,
      pile,
      door: hit && "door" in hit ? hit.door : null,
      card: cardId ? (notes.find((c) => c.el.id === cardId)?.file ?? null) : null,
      cardId,
      dx: box ? at.x - box.x : 0,
      dy: box ? at.y - box.y : 0,
      view: { scrollX: st.scrollX, scrollY: st.scrollY, zoom },
      mode: "press",
      shift: e.shiftKey,
      from: at,
    };
    grab.current = g;
    pressHeld.now = true;
    // A finger held on a token while another is selected: both are (a
    // mouse has Shift).
    if (token && e.pointerType === "touch" && p.selectMany && picked().some((id) => id !== token)) {
      stopHold();
      hold.current = window.setTimeout(() => {
        if (grab.current !== g || g.mode !== "press") return;
        g.mode = "added";
        toggle(token);
        navigator.vibrate?.(12);
      }, PING.holdMs);
    }
    // Held still off a token: a ping (Shift: everyone brought here).
    if (!token) {
      stopHold();
      const finger = e.pointerType === "touch";
      const client = { x: e.clientX, y: e.clientY };
      hold.current = window.setTimeout(() => {
        const now = grab.current;
        if (now !== g || g.mode !== "press") return;
        g.mode = "pinged";
        // A finger held on a scene's map, for who runs it: the right
        // click's menu (*Mover mapa*, its lock, and the ping among the
        // rest, 2026-11-22), never a ping the table sees by mistake.
        if (finger && g.door && doorMenu(g.door, client)) {
          heldMenu.current = true;
          return;
        }
        const items = finger ? (live.current.emptyItems?.(at, client) ?? []) : [];
        const r = root.current?.getBoundingClientRect();
        if (items.some((it) => it.id.startsWith("map-")) && r) {
          heldMenu.current = true;
          setMenu({ x: client.x - r.left, y: client.y - r.top, items });
          return;
        }
        live.current.ping(at, g.shift);
      }, PING.holdMs);
    }
  };

  /** The view a pan has at `e`: from where the press began, so a move
   *  read late or never loses nothing. */
  const panTo = (g: Grab, e: { clientX: number; clientY: number }): void => {
    p.api.current?.updateScene({ appState: { scrollX: g.view.scrollX + (e.clientX - g.x) / g.view.zoom, scrollY: g.view.scrollY + (e.clientY - g.y) / g.view.zoom } as never });
  };

  const move = (e: ReactPointer<HTMLDivElement>): void => {
    if (p.pointer && e.pointerType === "mouse") {
      const q = boardAt(e);
      if (q) p.pointer(q.x, q.y, e.buttons !== 0);
    }
    const g = grab.current;
    if (!g || g.id !== e.pointerId) {
      // Over a token this person moves the pointer says it.
      if (e.pointerType === "mouse" && !g) {
        const at = boardAt(e);
        const st = appState();
        const over = at && st ? hitPlay(tokenList().map((x) => ({ id: x.t.el.id, ...x.box })), [], at.x, at.y, st.zoom.value, false) : null;
        const el = root.current;
        if (el) el.dataset["over"] = over && "token" in over ? "token" : "";
      }
      return;
    }
    const far = Math.hypot(e.clientX - g.x, e.clientY - g.y);
    // A ping already shown, then a move: the map pans after all.
    if (g.mode === "pinged") {
      if (far <= PING.holdPx || g.token) return;
      g.mode = "pan";
    }
    if (g.mode === "press") {
      if (holdState({ ms: performance.now() - g.at, px: far }) !== "moved" && far < DRAG_FROM) return;
      stopHold();
      if (!g.token && g.shift && p.selectMany && e.pointerType === "mouse") {
        g.mode = "box";
        p.setHud(null);
      }
    }
    if (g.mode === "box") {
      const at = boardAt(e);
      if (at) setBox(boxTo(g, at));
      return;
    }
    if (g.mode === "press") {
      const el = g.token ? live.current.elements.find((x) => x.id === g.token && !x.isDeleted) : undefined;
      if (el && live.current.movable(el)) {
        g.mode = "drag";
        p.setHud(null);
        p.walkOff?.();
      } else {
        if (el) live.current.notMine?.();
        g.mode = "pan";
      }
    }
    if (g.mode === "pan") return panTo(g, e);
    if (g.mode === "drag" && g.token) {
      const was = dragNow.current;
      const next = dragAt(g, e);
      if (!next || (was && was.to.x === next.to.x && was.to.y === next.to.y && was.scene?.id === next.scene?.id)) return;
      putDrag(next);
    }
  };

  /** Where the token dragged by `g` goes with the pointer at `e`. */
  const dragAt = (g: Grab, e: { clientX: number; clientY: number }): Drag | null => {
    const at = boardAt(e);
    const t = g.token ? tokenList().find((x) => x.t.el.id === g.token) : undefined;
    if (!g.token || !at || !t) return null;
    const raw = { x: at.x - g.dx, y: at.y - g.dy, width: t.box.width, height: t.box.height };
    const scene = sceneAt(p.scenes, centre(raw)) ?? sceneAt(p.scenes, centre(t.box));
    const from = dragNow.current?.from ?? t.box;
    const to = dropAt(raw, scene, t.t.token.size);
    // The others selected with it go as far as it does, each on its cell.
    let mates = dragNow.current?.mates;
    if (!mates) {
      const ids = live.current.moveMany ? picked() : [];
      mates = ids.length > 1 && ids.includes(g.token) ? tokenList().filter((x) => x.t.el.id !== g.token && ids.includes(x.t.el.id)).map((x) => ({ id: x.t.el.id, from: x.box, to: x.box })) : [];
    }
    const size = new Map(mates.length > 0 ? tokenList().map((x) => [x.t.el.id, x.t.token.size] as const) : []);
    mates = mates.map((m) => {
      const b = { ...m.from, x: m.from.x + to.x - from.x, y: m.from.y + to.y - from.y };
      return { ...m, to: dropAt(b, sceneAt(p.scenes, centre(b)) ?? sceneAt(p.scenes, centre(m.from)), size.get(m.id) ?? 1) };
    });
    return { id: g.token, from, to, scene, mates };
  };

  const up = (e: ReactPointer<HTMLDivElement>): void => {
    pointers.current.delete(e.pointerId);
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    stopHold();
    grab.current = null;
    pressHeld.now = false;
    // The drop where the button is let go, from the event itself, as a
    // pan's end is (below).
    const d = g.mode === "drag" ? (dragAt(g, e) ?? dragNow.current) : null;
    putDrag(null);
    setBox(null);
    if (g.mode === "drag" && d) {
      if (d.mates.length > 0 && p.moveMany) {
        p.moveMany([{ id: d.id, ...d.to }, ...d.mates.map((m) => ({ id: m.id, ...m.to }))].map(({ id, x, y }) => ({ id, x, y })), e.altKey);
        return;
      }
      p.moveTo(d.id, d.to.x, d.to.y, e.altKey);
      p.select(d.id);
      return;
    }
    // The tokens whose middle the box holds, with those selected before.
    if (g.mode === "box") {
      const at = boardAt(e);
      const b = at ? boxTo(g, at) : null;
      if (!b) return;
      const inside = tokenList().filter((x) => holds(b, centre(x.box)) && live.current.movable(x.t.el)).map((x) => x.t.el.id);
      p.selectMany?.([...new Set([...picked(), ...inside])]);
      return;
    }
    // A pan ends where the button is let go, and is drawn now: React
    // renders a pointer move's update in a later task, so on a busy
    // window the next press read the view from before this drag and put
    // it back (2026-11-22).
    if (g.mode === "pan") {
      flushSync(() => panTo(g, e));
      return;
    }
    if (g.mode !== "press") return;
    // A click: a token is selected (a second one soon after opens its note
    // beside), a door opened or shut, a note's card opened beside; the
    // empty map lets go of the selection and the buttons.
    if (g.token && g.shift && p.selectMany) return toggle(g.token);
    if (g.token) {
      const t = performance.now();
      const last = lastTap.current;
      // In a pile the first press of the two went on to the one under it: the
      // double click is still the first one's, picked again.
      if (last && (last.id === g.token || g.pile.includes(last.id)) && t - last.at < DOUBLE.ms && Math.hypot(e.clientX - last.x, e.clientY - last.y) < DOUBLE.px) {
        lastTap.current = null;
        if (last.id !== g.token) p.select(last.id);
        const el = p.elements.find((x) => x.id === last.id);
        const node = el ? nodeData(el) : null;
        const file = node ? tokenNote(node) : null;
        if (file) p.open(file);
        return;
      }
      lastTap.current = { id: g.token, at: t, x: e.clientX, y: e.clientY };
      // A finger has no right button: a tap on the token already selected
      // opens its buttons, a third lets it go (with the arrows round it);
      // on one of several, the menu of them all.
      if (e.pointerType !== "mouse" && manyMenu(g.token, { x: e.clientX, y: e.clientY })) {
        heldMenu.current = e.pointerType === "touch";
        return;
      }
      if (e.pointerType !== "mouse" && p.selected === g.token) {
        if (p.walkOff?.()) return;
        const open = p.hud === g.token;
        p.setHud(open ? null : g.token);
        // A tap on it brings its view back too, as a click does.
        if (!open) tellHand(p.api, { kind: "click", id: g.token });
        // The next one at the same place, if there is one, before none.
        if (open) p.select(pileNext(g.pile, g.token));
        return;
      }
      p.walkOff?.();
      // The one already selected pressed again: the one under it.
      const id = p.selected === g.token && g.pile.length > 1 ? (pileNext(g.pile, g.token) ?? g.pile[0]!) : g.token;
      if (p.hud !== id) p.setHud(null);
      p.select(id);
      if (g.pile.length > 1) p.under?.(g.pile.length - 1, e.pointerType !== "mouse");
      tellHand(p.api, { kind: "click", id });
      return;
    }
    if (g.door && p.flip) {
      p.flip(g.door.scene, g.door.wall);
      return;
    }
    if (g.card) {
      if (g.cardId) p.pick?.(g.cardId);
      p.open(g.card);
      return;
    }
    // A finger on the map: the buttons put away first, the token kept; then
    // a way there is asked for the token selected.
    if (e.pointerType !== "mouse" && p.selected) {
      if (p.hud) return p.setHud(null);
      const at = boardAt(e);
      if (at && p.walkTo?.(p.selected, at)) return;
    }
    p.walkOff?.();
    p.setHud(null);
    p.select(null);
  };

  const lost = (e: ReactPointer<HTMLDivElement>): void => {
    pointers.current.delete(e.pointerId);
    if (grab.current?.id === e.pointerId) cancel();
  };

  const key = (e: ReactKey<HTMLDivElement>): void => {
    if (e.key === "Escape") {
      // What is in progress, then the buttons, then the selection; never the mode.
      if (dragNow.current || grab.current) {
        e.preventDefault();
        e.stopPropagation();
        return cancel();
      }
      if (p.walkOff?.()) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (p.hud) {
        e.preventDefault();
        e.stopPropagation();
        return p.setHud(null);
      }
      if (p.selected || (p.selectMany && picked().length > 0)) {
        e.preventDefault();
        e.stopPropagation();
        p.select(null);
        return;
      }
      if (p.letGoTargets?.()) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    if ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") {
      if (p.selected) {
        e.preventDefault();
        return p.setHud(p.selected);
      }
      const last = tokenList().filter((x) => picked().includes(x.t.el.id)).pop();
      const st = appState();
      const r = root.current?.getBoundingClientRect();
      if (!last || !st || !r) return;
      const z = st.zoom.value;
      const client = { x: r.left + (last.box.x + last.box.width + st.scrollX) * z, y: r.top + (last.box.y + st.scrollY) * z };
      if (manyMenu(last.t.el.id, client)) e.preventDefault();
    }
  };

  // The drag's ruler, in the layer's own pixels.
  const st = drag ? appState() : undefined;
  const screen = (q: { x: number; y: number }) => (st ? { x: (q.x + st.scrollX) * st.zoom.value, y: (q.y + st.scrollY) * st.zoom.value } : { x: 0, y: 0 });
  let ruler: JSX.Element | null = null;
  if (drag && st) {
    const z = st.zoom.value;
    const a = screen(centre(drag.from));
    const box = { x: drag.to.x, y: drag.to.y, width: drag.from.width, height: drag.from.height };
    const b = screen(centre(box));
    const corner = screen(box);
    const sc = drag.scene;
    const rel = (q: { x: number; y: number }): [number, number] => [q.x - (sc?.box.x ?? 0), q.y - (sc?.box.y ?? 0)];
    const far = sc?.grid ? reading(sc.grid, [rel(centre(drag.from)), rel(centre(box))], p.lang).total : null;
    ruler = (
      <svg className="board-tokens-ruler" aria-hidden="true" data-testid="board-tokens-ruler">
        <line className="board-tokens-path-under" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
        <line className="board-tokens-path" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
        <circle className="board-tokens-from" cx={a.x} cy={a.y} r={4} />
        <rect className="board-tokens-ghost" x={corner.x} y={corner.y} width={box.width * z} height={box.height * z} rx={3} />
        {drag.mates.map((m) => {
          const c = screen(m.to);
          return <rect key={m.id} className="board-tokens-ghost" x={c.x} y={c.y} width={m.from.width * z} height={m.from.height * z} rx={3} data-testid="board-tokens-mate" />;
        })}
        {far && (
          <g transform={`translate(${b.x + Math.max(14, (box.width * z) / 2 + 6)} ${b.y - 12})`}>
            <rect className="board-tokens-far-bg" x={0} y={-12} width={far.length * 8 + 14} height={24} rx={6} />
            <text className="board-tokens-far" x={7} y={5} data-testid="board-tokens-distance">
              {far}
            </text>
          </g>
        )}
      </svg>
    );
  }

  const bst = box ? appState() : undefined;
  const picking = box && bst && (
    <div className="board-tokens-box" aria-hidden="true" data-testid="board-tokens-box" style={{ transform: `translate(${(box.x + bst.scrollX) * bst.zoom.value}px, ${(box.y + bst.scrollY) * bst.zoom.value}px)`, width: box.width * bst.zoom.value, height: box.height * bst.zoom.value }} />
  );
  return (
    <div
      ref={root}
      className={`board-tokens-mode${drag ? " is-dragging" : ""}`}
      data-board-tool=""
      data-testid="board-tokens-mode"
      tabIndex={-1}
      aria-label={p.rs.desc.tokens}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={lost}
      onLostPointerCapture={lost}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        // A finger's long press may end in this event before the hold's
        // own time (Chrome on Android): on a scene's map, the same menu.
        const g = grab.current;
        if (!g || g.mode !== "press" || lastPointer.current !== "touch") return;
        if (g.door && doorMenu(g.door, { x: e.clientX, y: e.clientY })) {
          stopHold();
          g.mode = "pinged";
          heldMenu.current = true;
          return;
        }
        const at = boardAt(e);
        const items = at ? (p.emptyItems?.(at, { x: e.clientX, y: e.clientY }) ?? []) : [];
        const r = root.current?.getBoundingClientRect();
        if (!items.some((it) => it.id.startsWith("map-")) || !r) return;
        stopHold();
        g.mode = "pinged";
        heldMenu.current = true;
        setMenu({ x: e.clientX - r.left, y: e.clientY - r.top, items });
      }}
      onKeyDown={key}
      onTouchEnd={(e) => {
        if (!heldMenu.current) return;
        heldMenu.current = false;
        e.preventDefault();
      }}
    >
      {ruler}
      {picking}
      {menu && (
        <div
          ref={menuBox}
          className="vtt-menu board-empty-menu"
          role="menu"
          aria-label={menu.label ?? p.rs.emptyMenu}
          data-testid="board-empty-menu"
          style={{ left: `${menu.x}px`, top: `${menu.y}px` }}
          onPointerDown={(e) => e.stopPropagation()}
          // Tab out of it closes it, as a press outside does (M9).
          onBlur={(e) => {
            if (e.relatedTarget instanceof Node && !menuBox.current?.contains(e.relatedTarget)) setMenu(null);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") {
              e.preventDefault();
              setMenu(null);
              root.current?.focus({ preventScroll: true });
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
          <MenuActs
            items={menu.items}
            testId="board-empty-menu"
            onPick={(it) => {
              setMenu(null);
              root.current?.focus({ preventScroll: true });
              it.run();
            }}
          />
        </div>
      )}
    </div>
  );
}
