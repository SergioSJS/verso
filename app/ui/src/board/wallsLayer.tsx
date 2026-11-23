// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The wall and door editor (ADR 0121 item 7, step T8): a layer over the
// board for the game master, with four tools — draw walls (a chain of
// points), place a door (two points), select and move (drag a wall by its
// middle or an end), open and shut doors (a tap) — and, for the one picked,
// the kind (what it blocks), door or wall, open or shut, locked, secret, and
// delete. Everything the pointer does the keyboard does (a crosshair moved
// by the arrows, Enter to act), and everything has a labelled button, so a
// screen reader and a phone reach it all; a pinch or a wheel stays the
// board's. Every change writes the scene's walls once (one undo step); the
// walls are the game master's and reach no player (the core's allowlist).
// While the editor is open the walls are drawn on the grid's canvas
// (`wallsDraw.ts`); the board (`sceneLayer.tsx`) only places what this returns.

import { viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { Ico } from "./vttUi";
import { type JSX, type KeyboardEvent as ReactKey, type PointerEvent as ReactPointer, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Chip, EDIT_ICO, EditBar, MoreMenu, type SegItem, Segmented, balloonRoom } from "./editBar";
import { railedNow } from "./railState";
import { type Box, type Grid, type Pt } from "./scene";
import { BLOCKS, type Blocks, type Line, type Wall, type Walls, WALLS_WARN, add, crossesWarn, describe, edit, endAt, lineCells, make, remove, snapWall, stepWall, toggleDoor, wallAt, wallId } from "./walls";
import type { ViewNow } from "./sceneDraw";
import type { EditorLook } from "./wallsDraw";
import { type Hint, type WallStrings } from "./wallsStrings";
import { ICO } from "./tools";
import { sayTool, toolClosed } from "./doneLine";

/** A scene the editor can edit: its walls as the file holds them. */
export type WallScene = { id: string; name: string; box: Box; grid: Grid | null; walls: Walls };
export type Mode = "draw" | "door" | "select" | "toggle";

/** How near a touch or a click must be to a wall, in screen pixels. */
const REACH_PX = 14;
const TAP_PX = 6;

const inside = (b: Box, p: Pt): boolean => p[0] >= b.x && p[0] <= b.x + b.width && p[1] >= b.y && p[1] <= b.y + b.height;

type Ui = { scene: string | null; mode: Mode; picked: string | null; end: 0 | 1 | null; cursor: Pt | null; preview: Pt[]; chain: string[]; ghost: Wall | null };
const fresh = (): Ui => ({ scene: null, mode: "draw", picked: null, end: null, cursor: null, preview: [], chain: [], ghost: null });

type Props = {
  ws: WallStrings;
  api: RefObject<ExcalidrawImperativeAPI | null>;
  scenes: readonly WallScene[];
  /** The look the board paints (a ref the board reads once a frame). */
  look: RefObject<EditorLook>;
  paint: () => void;
  /** A change finished (never a pointer move): the editor's walls as they are played. */
  commit: (scene: string, walls: Walls) => void;
  /** The doors' state is the table's (kept on the server), not the file's. */
  served: boolean;
  /** A door's state as it is becomes how it starts (written to the file). */
  onStart: (scene: string, wall: string) => void;
  /** Every door starts again as the file has it. */
  onReset: () => void;
  onDone: () => void;
  status: (text: string) => void;
  /** The board's view, told at each change (the balloon follows its piece). */
  watch: (cb: (v: ViewNow) => void) => () => void;
};

export function WallsLayer({ ws, api, scenes, look, paint, commit, served, onStart, onReset, onDone, status, watch }: Props): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const balloon = useRef<HTMLDivElement>(null);
  const [ui, setUiState] = useState<Ui>(fresh);
  const uiRef = useRef(ui);
  const [said, setSaid] = useState("");
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const drag = useRef<{ id: number; x: number; y: number; scene: string; wall: string; kind: "all" | 0 | 1; from: Pt; line: Line; moved: boolean } | null>(null);
  const touches = useRef(new Set<number>());

  const setUi = (to: Partial<Ui>): void => {
    uiRef.current = { ...uiRef.current, ...to };
    setUiState(uiRef.current);
    look.current = { scene: uiRef.current.scene, picked: uiRef.current.picked, end: uiRef.current.end, cursor: uiRef.current.cursor, preview: uiRef.current.preview, ghost: uiRef.current.ghost };
    paint();
  };
  const say = (t: string): void => {
    setSaid(t);
    sayTool(status, t);
  };
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
    setUi({});
    return () => {
      toolClosed(document.getElementById("status"));
      look.current = { scene: null, picked: null, end: null, cursor: null, preview: [], ghost: null };
      paint();
    };
  }, []);

  const sceneOf = (id: string | null): WallScene | undefined => scenesRef.current.find((s) => s.id === id);
  const home = (): WallScene | undefined => sceneOf(ui.scene) ?? scenesRef.current[0];
  const picked = (): { s: WallScene; w: Wall } | null => {
    const s = sceneOf(uiRef.current.scene);
    const w = s?.walls.list.find((x) => x.id === uiRef.current.picked);
    return s && w ? { s, w } : null;
  };
  const at = (s: WallScene) => (p: Pt): string => {
    // In cells across and down (a stretched grid's own sides).
    const kx = s.grid ? s.grid.size : 1;
    const ky = s.grid ? s.grid.sizeY || s.grid.size : 1;
    const f = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
    return ws.at(f.format(p[0] / kx), f.format(p[1] / ky));
  };
  const kinds = { wall: ws.wall, door: ws.door, open: ws.open, shut: ws.shut, locked: ws.locked, secret: ws.secret, blocks: ws.blocks };
  const long = (s: WallScene) => (length: number): string => {
    const f = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
    return s.grid ? ws.cellsLong(f.format(length / s.grid.size)) : ws.unitsLong(f.format(length));
  };
  // A wall's length in cells is measured in the grid's own space.
  const tell = (s: WallScene, w: Wall): string => {
    const g = s.grid;
    const f = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
    return describe(w, kinds, g ? () => ws.cellsLong(f.format(lineCells(g, w.line))) : long(s));
  };
  const reach = (s: WallScene): number => {
    const z = api.current?.getAppState().zoom.value ?? 1;
    return Math.max(REACH_PX / z, 1);
  };

  const write = (s: WallScene, next: Walls, said: string): boolean => {
    commit(s.id, next);
    // Said once, in the move that crosses the warning (ADR 0121 Q19).
    say(crossesWarn(s.walls.list.length, next.list.length) ? `${said} ${ws.many(next.list.length)}` : said);
    return true;
  };

  /** One act at a point of the scene `s` (relative to its corner): the tool's. */
  const act = (s: WallScene, rel: Pt, key: boolean): void => {
    const u = uiRef.current;
    const p = snapWall(s.grid, rel);
    const near = (): Wall | null => wallAt(s.walls.list, rel, key ? Math.max(reach(s), s.grid ? Math.min(s.grid.size, s.grid.sizeY || s.grid.size) / 2 : 0) : reach(s));
    if (u.scene !== s.id) setUi({ scene: s.id, preview: [], chain: [], picked: null, end: null });
    if (u.mode === "draw") {
      const last = u.scene === s.id ? u.preview[0] : undefined;
      if (!last) return setUi({ scene: s.id, preview: [p], chain: [] }), say(ws.placed(1));
      if (last[0] === p[0] && last[1] === p[1]) return setUi({ preview: [], chain: [] }), say(ws.done);
      const w = make(wallId(new Set(s.walls.list.map((x) => x.id))), last, p, false);
      if (w && write(s, add(s.walls, w), ws.addedWall)) setUi({ preview: [p], chain: [...u.chain, w.id], picked: w.id });
      return;
    }
    if (u.mode === "door") {
      const a = u.scene === s.id ? u.preview[0] : undefined;
      if (!a) return setUi({ scene: s.id, preview: [p], chain: [] }), say(ws.placed(1));
      const w = make(wallId(new Set(s.walls.list.map((x) => x.id))), a, p, true);
      if (!w) return setUi({ preview: [] });
      if (write(s, add(s.walls, w), ws.addedDoor)) setUi({ preview: [], chain: [], picked: w.id });
      return;
    }
    const w = near();
    if (u.mode === "toggle") {
      if (!w) return say(ws.nothingNear);
      if (!w.door) return say(ws.notDoor);
      write(s, toggleDoor(s.walls, w.id), w.door.open ? ws.doorShut : ws.doorOpened);
      return void setUi({ picked: w.id, end: null });
    }
    if (!w) {
      setUi({ picked: null, end: null });
      return say(ws.nothingNear);
    }
    setUi({ picked: w.id, end: null });
    say(`${ws.selected}: ${tell(s, w)}`);
  };

  const board = (e: { clientX: number; clientY: number }): Pt | null => {
    const a = api.current;
    if (!a) return null;
    const p = viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, a.getAppState());
    return [p.x, p.y];
  };
  const sceneAt = (p: Pt): WallScene | undefined => scenesRef.current.find((s) => inside(s.box, p)) ?? (uiRef.current.preview.length > 0 ? sceneOf(uiRef.current.scene) : undefined);
  const relIn = (s: WallScene, p: Pt): Pt => [p[0] - s.box.x, p[1] - s.box.y];

  const onDown = (e: ReactPointer<HTMLDivElement>): void => {
    if (e.pointerType === "touch") {
      touches.current.add(e.pointerId);
      if (touches.current.size > 1) {
        drag.current = null;
        return;
      }
    }
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    root.current?.focus({ preventScroll: true });
    const p = board(e);
    if (!p) return;
    const s = sceneAt(p);
    if (!s) return say(scenesRef.current.length === 0 ? ws.noScene : ws.outside);
    const rel = relIn(s, p);
    const u = uiRef.current;
    if (u.mode === "select") {
      const sel = picked();
      if (sel && sel.s.id === s.id) {
        const end = endAt(sel.w, rel, reach(s));
        const body = end === null && wallAt([sel.w], rel, reach(s)) !== null;
        if (end !== null || body) {
          root.current?.setPointerCapture?.(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, scene: s.id, wall: sel.w.id, kind: end ?? "all", from: rel, line: sel.w.line, moved: false };
          return;
        }
      }
      const w = wallAt(s.walls.list, rel, reach(s));
      if (w) {
        root.current?.setPointerCapture?.(e.pointerId);
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, scene: s.id, wall: w.id, kind: "all", from: rel, line: w.line, moved: false };
        return;
      }
    }
    act(s, rel, false);
  };
  const moved = (d: NonNullable<typeof drag.current>, s: WallScene, rel: Pt): Line => {
    const a: Pt = [d.line[0], d.line[1]];
    const b: Pt = [d.line[2], d.line[3]];
    if (d.kind === 0) return [...snapWall(s.grid, rel), ...b] as Line;
    if (d.kind === 1) return [...a, ...snapWall(s.grid, rel)] as Line;
    const to = snapWall(s.grid, [a[0] + rel[0] - d.from[0], a[1] + rel[1] - d.from[1]]);
    const dx = to[0] - a[0];
    const dy = to[1] - a[1];
    return [a[0] + dx, a[1] + dy, b[0] + dx, b[1] + dy];
  };
  const onMove = (e: ReactPointer<HTMLDivElement>): void => {
    const p = board(e);
    if (!p) return;
    const d = drag.current;
    if (d && d.id === e.pointerId) {
      const s = sceneOf(d.scene);
      if (!s) return;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= TAP_PX) return;
      d.moved = true;
      const w = s.walls.list.find((x) => x.id === d.wall);
      if (w) setUi({ scene: s.id, picked: w.id, ghost: { ...w, line: moved(d, s, relIn(s, p)) } });
      return;
    }
    if (e.pointerType === "mouse") {
      const s = sceneAt(p);
      if (s && (uiRef.current.preview.length > 0 || uiRef.current.mode === "draw" || uiRef.current.mode === "door")) {
        const c = snapWall(s.grid, relIn(s, p));
        const was = uiRef.current.cursor;
        if (!was || was[0] !== c[0] || was[1] !== c[1]) setUi({ scene: uiRef.current.preview.length > 0 ? uiRef.current.scene : s.id, cursor: c });
      }
    }
  };
  const onUp = (e: ReactPointer<HTMLDivElement>): void => {
    touches.current.delete(e.pointerId);
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const s = sceneOf(d.scene);
    const w = s?.walls.list.find((x) => x.id === d.wall);
    const g = uiRef.current.ghost;
    setUi({ ghost: null, scene: d.scene, picked: d.wall, end: null });
    if (!s || !w) return;
    if (d.moved && g && (g.line[0] !== w.line[0] || g.line[1] !== w.line[1] || g.line[2] !== w.line[2] || g.line[3] !== w.line[3])) {
      if (g.line[0] === g.line[2] && g.line[1] === g.line[3]) return say(ws.nothingNear);
      return void write(s, edit(s.walls, w.id, { line: g.line }), ws.moved);
    }
    say(`${ws.selected}: ${tell(s, w)}`);
  };

  const patch = (to: Partial<Omit<Wall, "id">>, text: string): void => {
    const sel = picked();
    if (sel) write(sel.s, edit(sel.s.walls, sel.w.id, to), text);
  };
  const del = (): void => {
    const sel = picked();
    if (!sel) return;
    write(sel.s, remove(sel.s.walls, sel.w.id), ws.removed);
    setUi({ picked: null, end: null, ghost: null, chain: uiRef.current.chain.filter((c) => c !== sel.w.id) });
  };
  const flip = (): void => {
    const sel = picked();
    if (!sel?.w.door) return say(ws.notDoor);
    write(sel.s, toggleDoor(sel.s.walls, sel.w.id), sel.w.door.open ? ws.doorShut : ws.doorOpened);
  };
  const lock = (): void => {
    const sel = picked();
    if (sel?.w.door) patch({ door: { ...sel.w.door, locked: !sel.w.door.locked, open: sel.w.door.locked ? sel.w.door.open : false } }, ws.changed);
  };
  const secret = (): void => {
    const sel = picked();
    if (sel?.w.door) patch({ door: { ...sel.w.door, secret: !sel.w.door.secret } }, ws.changed);
  };
  const finish = (): void => {
    setUi({ preview: [], chain: [] });
    say(ws.done);
  };
  const back = (): void => {
    const u = uiRef.current;
    const s = sceneOf(u.scene);
    const last = u.chain[u.chain.length - 1];
    const w = s?.walls.list.find((x) => x.id === last);
    if (!s || !w) return setUi({ preview: [], chain: [] });
    write(s, remove(s.walls, w.id), ws.removed);
    setUi({ preview: [[w.line[0], w.line[1]]], chain: u.chain.slice(0, -1), picked: null });
  };

  /** The crosshair: from the middle of the view the first time. */
  const crosshair = (): { s: WallScene; at: Pt } | null => {
    const a = api.current;
    const u = uiRef.current;
    let s = sceneOf(u.scene) ?? undefined;
    if (!s && a) {
      const st = a.getAppState();
      const mid: Pt = [-st.scrollX + st.width / (2 * st.zoom.value), -st.scrollY + st.height / (2 * st.zoom.value)];
      s = scenesRef.current.find((x) => inside(x.box, mid));
    }
    s = s ?? scenesRef.current[0];
    if (!s) return null;
    if (u.cursor && u.scene === s.id) return { s, at: u.cursor };
    const st = a?.getAppState();
    const mid: Pt = st ? [-st.scrollX + st.width / (2 * st.zoom.value), -st.scrollY + st.height / (2 * st.zoom.value)] : [s.box.x + s.box.width / 2, s.box.y + s.box.height / 2];
    const c = inside(s.box, mid) ? mid : ([s.box.x + s.box.width / 2, s.box.y + s.box.height / 2] as Pt);
    return { s, at: snapWall(s.grid, relIn(s, c)) };
  };

  /** The balloon beside its piece: under a lying wall (over it when there
   *  is no room), right of a standing one (left when there is none), never
   *  over the bar, always inside the board. */
  const placeBalloon = (): void => {
    const b = balloon.current;
    const r = root.current;
    const a = api.current;
    const sel = picked();
    if (!b || !r || !a || !sel) return;
    const st = a.getAppState();
    const z = st.zoom.value;
    const l = sel.w.line;
    const xs = [l[0], l[2]].map((x) => (x + sel.s.box.x + st.scrollX) * z);
    const ys = [l[1], l[3]].map((y) => (y + sel.s.box.y + st.scrollY) * z);
    const W = r.clientWidth;
    const H = r.clientHeight;
    const bw = b.offsetWidth;
    const bh = b.offsetHeight;
    // Never over the bar (or the sub-rail and its rail).
    const { lo, hi, left: minX, right: maxX } = balloonRoom(r);
    const gap = 14;
    const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(v, Math.max(min, max)));
    // Beside a standing one when there is room on a side (a phone's
    // balloon is as wide as the board: under or over it there).
    const right = Math.max(...xs) + gap;
    const left = Math.min(...xs) - gap - bw;
    const standing = Math.abs(xs[1]! - xs[0]!) < Math.abs(ys[1]! - ys[0]!) && (right + bw <= maxX || left >= minX);
    let x: number;
    let y: number;
    if (standing) {
      x = right + bw <= maxX ? right : left;
      y = (ys[0]! + ys[1]!) / 2 - bh / 2;
    } else {
      x = (xs[0]! + xs[1]!) / 2 - bw / 2;
      y = Math.max(...ys) + gap;
      if (y + bh > hi) y = Math.min(...ys) - gap - bh;
    }
    b.style.transform = `translate(${Math.round(clamp(x, minX, maxX - bw))}px, ${Math.round(clamp(y, lo, hi - bh))}px)`;
  };
  useLayoutEffect(placeBalloon);
  useEffect(() => watch(() => placeBalloon()), [watch]);

  const onKey = (e: ReactKey<HTMLDivElement>): void => {
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey) return;
    const u = uiRef.current;
    const k = e.key;
    const stop = (): void => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (k === "Escape") {
      stop();
      if (u.preview.length > 0) return finish();
      if (u.picked) return setUi({ picked: null, end: null });
      // On the rail Esc never leaves the mode (ADR 0124 item 6).
      return railedNow.on ? undefined : onDone();
    }
    if (scenesRef.current.length === 0) return;
    if (k.startsWith("Arrow")) {
      stop();
      const c = crosshair();
      if (!c) return;
      const sel = picked();
      if (e.altKey && sel && sel.s.id === c.s.id) {
        const a: Pt = [sel.w.line[0], sel.w.line[1]];
        const to = stepWall(c.s.grid, k, e.shiftKey, a);
        if (to) write(c.s, edit(c.s.walls, sel.w.id, { line: [to[0], to[1], sel.w.line[2] + to[0] - a[0], sel.w.line[3] + to[1] - a[1]] }), ws.moved);
        return;
      }
      if (sel && u.end !== null && sel.s.id === c.s.id) {
        const from: Pt = u.end === 0 ? [sel.w.line[0], sel.w.line[1]] : [sel.w.line[2], sel.w.line[3]];
        const to = stepWall(c.s.grid, k, e.shiftKey, from);
        if (to) write(c.s, edit(c.s.walls, sel.w.id, { line: u.end === 0 ? [to[0], to[1], sel.w.line[2], sel.w.line[3]] : [sel.w.line[0], sel.w.line[1], to[0], to[1]] }), ws.moved);
        return;
      }
      const to = u.cursor && u.scene === c.s.id ? stepWall(c.s.grid, k, e.shiftKey, c.at) : c.at;
      if (to) {
        setUi({ scene: c.s.id, cursor: to });
        say(ws.cursor(at(c.s)(to)));
      }
      return;
    }
    if (k === "Enter" || k === " ") {
      stop();
      const c = crosshair();
      if (!c) return;
      if (!u.cursor) setUi({ scene: c.s.id, cursor: c.at });
      return act(c.s, c.at, true);
    }
    if (k === "Delete" || k === "Backspace") {
      stop();
      return u.picked ? del() : back();
    }
    const low = k.toLowerCase();
    if (low === "o") return stop(), flip();
    if (low === "l") return stop(), lock();
    if (low === "s") return stop(), secret();
    if (low === "e" && u.picked) return stop(), setUi({ end: u.end === null ? 0 : u.end === 0 ? 1 : null }), say(u.end === null ? ws.endA : u.end === 0 ? ws.endB : ws.endNone);
  };

  const sel = picked();
  const all = scenesRef.current.flatMap((s) => s.walls.list);
  const doors = all.filter((w) => w.door).length;
  const tap = coarse();
  const modes: SegItem<Mode>[] = [
    { id: "draw", label: ws.modeDrawShort, title: ws.modeDraw, icon: EDIT_ICO.draw, testId: "board-walls-mode-draw" },
    { id: "door", label: ws.modeDoorShort, title: ws.modeDoor, icon: EDIT_ICO.door, testId: "board-walls-mode-door" },
    { id: "select", label: ws.modeSelectShort, title: ws.modeSelect, icon: EDIT_ICO.select, testId: "board-walls-mode-select" },
    { id: "toggle", label: ws.modeToggleShort, title: ws.modeToggle, icon: EDIT_ICO.toggle, testId: "board-walls-mode-toggle" },
  ];
  const drawing = ui.preview.length > 0;
  const hint: Hint = ui.mode === "draw" ? (drawing ? "drawMore" : "draw") : ui.mode === "door" ? (drawing ? "doorMore" : "door") : ui.mode === "select" ? (sel ? "picked" : "select") : "toggle";
  // Only what applies now: undo a point while a line has one, end a line
  // being drawn, give up a door half placed.
  const chips: Chip[] = [];
  if (ui.mode === "draw" && (ui.chain.length > 0 || drawing)) chips.push({ label: ws.back, run: back, testId: "board-walls-back" });
  if (ui.mode === "draw" && drawing) chips.push({ label: ws.finish, run: finish, testId: "board-walls-finish" });
  if (ui.mode === "door" && drawing) chips.push({ label: ws.cancelDoor, run: finish, testId: "board-walls-finish" });
  const more = (
    <MoreMenu
      label={ws.more}
      testId="board-walls-more"
      items={served ? [{ note: ws.served, testId: "board-walls-served" }, { label: ws.resetDoors, title: ws.resetDoorsTitle, run: onReset, testId: "board-walls-reset" }] : []}
    />
  );
  // What belongs to the picked piece, beside it, while picking (never while
  // drawing a line, where the last wall placed is picked for the keys).
  const shown = sel && ui.mode === "select" && !ui.ghost ? sel : null;

  return (
    <div
      className="board-walls"
      ref={root}
      role="group"
      aria-label={ws.group}
      aria-describedby="board-walls-help"
      tabIndex={0}
      data-testid="board-walls"
      // The letters its keys answer (O, L, S, E): the rail leaves them here.
      data-keys="olse"
      data-mode={ui.mode}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={(e) => {
        touches.current.delete(e.pointerId);
        drag.current = null;
        setUi({ ghost: null });
      }}
      onKeyDown={onKey}
    >
      <span id="board-walls-help" className="sr-only">
        {ws.help}
      </span>
      <span className="sr-only" role="status" aria-live="polite" data-testid="board-walls-said">
        {said}
      </span>
      <EditBar icon={ICO.walls} title={ws.walls} count={ws.count(all.length - doors, doors)} countTestId="board-walls-text" more={more} doneLabel={ws.done} doneTestId="board-walls-done" onDone={onDone} hint={all.length >= WALLS_WARN ? `${ws.many(all.length)}. ${ws.hint(hint, tap)}` : ws.hint(hint, tap)} chips={chips}>
        <Segmented label={ws.modes} items={modes} value={ui.mode} onPick={(m) => (setUi({ mode: m, preview: [], chain: [] }), root.current?.focus({ preventScroll: true }))} />
      </EditBar>
      {shown && (
        <div
          ref={balloon}
          className="board-edit-balloon board-wall-balloon"
          role="group"
          aria-label={`${ws.selected}: ${tell(shown.s, shown.w)}`}
          data-testid="board-walls-picked"
          data-picked={shown.w.id}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") {
              e.preventDefault();
              setUi({ picked: null, end: null });
              root.current?.focus({ preventScroll: true });
            }
          }}
        >
          {/* A small card (the real-Mac review of 2026-11-23: one wrapped row,
              Apagar alone on a line): its name and Apagar on top, the door's
              state on a row, what turns it into something else under it. */}
          <div className="board-wall-head">
            <span className="board-edit-balloon-name">{shown.w.door ? ws.doorTitle : ws.wallTitle}</span>
            <button type="button" className="board-edit-btn is-danger" onClick={del} data-testid="board-walls-delete">
              <Ico name="trash" />
              {ws.remove}
            </button>
          </div>
          <div className="board-wall-row">
            {shown.w.door ? (
              <>
                <button type="button" className="board-edit-btn" onClick={flip} aria-pressed={shown.w.door.open} data-testid="board-walls-open">
                  <Ico d={EDIT_ICO.toggle} />
                  {shown.w.door.open ? ws.shutAction : ws.openAction}
                </button>
                <label className="board-edit-check">
                  <input type="checkbox" checked={shown.w.door.locked} onChange={lock} data-testid="board-walls-locked" />
                  <Ico name={shown.w.door.locked ? "lock" : "unlock"} />
                  {ws.locked}
                </label>
                <label className="board-edit-check" title={ws.secretTitle}>
                  <input type="checkbox" checked={shown.w.door.secret} onChange={secret} data-testid="board-walls-secret" />
                  <Ico name="eyeOff" />
                  {ws.secret}
                </label>
              </>
            ) : (
              <label className="board-edit-check">
                {ws.kind}
                <select value={shown.w.blocks} onChange={(e) => patch({ blocks: e.target.value as Blocks }, ws.changed)} data-testid="board-walls-kind">
                  {BLOCKS.map((b) => (
                    <option key={b} value={b}>
                      {ws.blocks[b]}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="board-wall-row">
            <button type="button" className="board-edit-btn" onClick={() => patch({ door: shown.w.door ? null : { open: false, locked: false, secret: false } }, ws.changed)} data-testid="board-walls-isdoor">
              <Ico d={shown.w.door ? EDIT_ICO.draw : EDIT_ICO.door} />
              {shown.w.door ? ws.toWall : ws.toDoor}
            </button>
            {served && shown.w.door && (
              <button type="button" className="board-edit-btn" onClick={() => onStart(shown.s.id, shown.w.id)} title={ws.startNowTitle} data-testid="board-walls-start">
                <Ico name="history" />
                {ws.startNow}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** A touch screen: the hints say "tap". */
const coarse = (): boolean => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true;
