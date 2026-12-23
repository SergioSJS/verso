// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The wall and door editor's place on the board (ADR 0121 item 7, step T8):
// who may have it (the game master, or whoever edits a board that is no
// table's), the walls as they are played, the writing of a change to where
// it belongs, and what the board draws. The layer (`wallsLayer.tsx`) is the
// editor itself; `sceneLayer.tsx` only places what this returns.
//
// Where a change goes (Status item 18 (b), decided 2026-11-17):
// - the walls' geometry, kinds and a door's secret mark, to the scene's
//   `verso.scene.walls` in the file — only when a drag, a click or a key
//   has finished (never per pointer move), once, one undo step;
// - a door's open and locked state, at a table of a server, to the server's
//   database (`host.doors`): one small message per toggle, the scene's node
//   (up to 0.28 MB at the 4,000-segment cap) never sent for it. The file's
//   door says only how a door starts. Outside a table the state stays in
//   the file, as before.
// A door's state is told to no one but the game master (the server).

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type { DoorPlay } from "../bindings";
import { type El, nodeData } from "./model";
import { type Box, type Grid, type Scene, sceneOf } from "./scene";
import { ICO, ToolButton } from "./tools";
import { type RowIcon } from "../icons";
import { EDIT_ICO } from "./editBar";
import { type MenuAct } from "./vttUi";
import { type BoardHost } from "./types";
import { type Door, type Played, type Walls, readable, restWith, sameWalls, split, toggleDoor, lockDoor, unlockDoor, edit, wallsOf, withPlay } from "./walls";
import { type EditorLook, NO_LOOK, drawWalls, drawWallsSeen } from "./wallsDraw";
import { DoorButtons } from "./doorButtons";
import { type WallScene, WallsLayer } from "./wallsLayer";
import { wallStrings } from "./wallsStrings";
import type { ViewNow } from "./sceneDraw";
import { doorKey, playMap } from "../play/doors";
import { sayDone } from "./doneLine";

/** A scene as the board holds it, as far as the editor needs. */
export type WallSource = { id: string; name: string; box: Box; scene: Scene };

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  /** The board may be written here (not read-only, not viewed as a reader). */
  writable: boolean;
  scenes: readonly WallSource[];
  /** The scene's node written back on its frame. */
  write: (id: string, scene: Scene) => void;
  paint: () => void;
  /** The board's view, told at each change. */
  watch: (cb: (v: ViewNow) => void) => () => void;
};

export type Walls_ = {
  /** The editor's drawing on the grid's canvas (nothing when it is closed). */
  draw: (ctx: CanvasRenderingContext2D, v: ViewNow, dpr: number) => void;
  layer: JSX.Element | null;
  tool: JSX.Element | null;
  /** The same as a verb of the phone's ⋯ sheet. */
  verb: { label: string; on: boolean; toggle: () => void } | null;
  /** The doors' play state, a new value on every toggle (sight follows). */
  played: ReadonlyMap<string, DoorPlay>;
  /** "Walls" shown or not outside the editor, in this window (the scene's
   *  bar and the phone's sheet); none where no wall can be seen. */
  seen: { on: boolean; toggle: () => void } | null;
  /** The doors and walls in the play view (ADR 0121 P0-4), for the game
   *  master and a co-game-master only: the walls as played, a door's
   *  toggle, and the same "Walls" switch. Never for a player (the walls are
   *  not served to one). */
  play: WallsPlay | null;
};

/** One line of a door's menu. */
export type DoorItem = MenuAct;
export type WallsPlay = { scenes: readonly (WallScene & { list: Walls["list"] })[]; flip: (scene: string, wall: string) => void; doorMenu: (scene: string, wall: string) => DoorItem[]; seen: { on: boolean; toggle: () => void }; ws: ReturnType<typeof wallStrings> };

export function useWalls({ api, host, writable, scenes, write, paint, watch }: Deps): Walls_ {
  const ws = useMemo(() => wallStrings(host.lang), [host.lang]);
  const [open, setOpen] = useState(false);
  // The walls and doors drawn outside the editor, for the game master (on
  // by default; this window's choice, never written).
  const [shown, setShown] = useState(true);
  const [played, setPlayed] = useState<ReadonlyMap<string, DoorPlay>>(new Map());
  const [served, setServed] = useState(false);
  const look = useRef<EditorLook>(NO_LOOK);
  const drawn = useRef<readonly (WallScene & { list: Walls["list"] })[]>([]);

  // The game master's, or whoever edits a board of no table: the seat the window was told.
  const may = writable && host.tokens?.master() === true;
  const editable = useMemo(() => scenes.filter((s) => readable(s.scene.rest["walls"])), [scenes]);
  const can = may && editable.length > 0;
  const on = open && can;
  const hasWalls = useMemo(() => editable.some((s) => wallsOf(s.scene.rest["walls"]).list.length > 0), [editable]);
  const seeing = can && !on && shown && hasWalls;
  const live = on || seeing;

  // The table's keeping of the doors, asked when the editor opens (or the
  // walls are shown) and heard while it is.
  useEffect(() => {
    if (!live) return;
    const doors = host.doors;
    if (!doors?.can()) {
      setServed(false);
      setPlayed(new Map());
      return;
    }
    let alive = true;
    setServed(true);
    void doors.list().then((l) => {
      if (alive) setPlayed(playMap(l ?? []));
    });
    const stop = doors.heard((c) =>
      setPlayed((was) => {
        const next = new Map(was);
        if (c.kind === "reset") next.clear();
        else if (c.kind === "forget") next.delete(doorKey(c.scene, c.wall));
        else next.set(doorKey(c.scene, c.wall), { scene: c.scene, wall: c.wall, open: c.open, locked: c.locked });
        return next;
      }),
    );
    return () => {
      alive = false;
      stop();
    };
  }, [live, host]);

  /** The walls of each scene as they are played: the file's, with the table's doors. */
  const sceneWalls = useMemo<(WallScene & { list: Walls["list"] })[]>(
    () =>
      editable.map((s) => {
        const mine = new Map<string, { open: boolean; locked: boolean }>();
        if (served) for (const d of played.values()) if (d.scene === s.id) mine.set(d.wall, d);
        const walls = withPlay(wallsOf(s.scene.rest["walls"]), mine);
        return { id: s.id, name: s.name, box: s.box, grid: s.scene.grid as Grid | null, walls, list: walls.list };
      }),
    [editable, played, served],
  );
  drawn.current = sceneWalls;
  useEffect(() => paint(), [sceneWalls, on, seeing, paint]);

  /** The scene as the board holds it now: the edit builds on it, not on a render's copy. */
  const fresh = (id: string): { scene: Scene; walls: Walls } | null => {
    const el = api.current?.getSceneElements().find((e) => e.id === id);
    const scene = el ? sceneOf(nodeData(el as unknown as El), host.lang) : null;
    return scene && readable(scene.rest["walls"]) ? { scene, walls: wallsOf(scene.rest["walls"]) } : null;
  };
  const playedNow = useRef(played);
  playedNow.current = played;
  const playedOf = (scene: string, from: ReadonlyMap<string, DoorPlay> = playedNow.current): Played => {
    const m = new Map<string, { open: boolean; locked: boolean }>();
    for (const d of from.values()) if (d.scene === scene) m.set(d.wall, d);
    return m;
  };

  const send = (scene: string, wall: string, state: { open: boolean; locked: boolean } | null): void => {
    const doors = host.doors;
    if (!doors) return;
    setPlayed((was) => {
      const next = new Map(was);
      if (state) next.set(doorKey(scene, wall), { scene, wall, ...state });
      else next.delete(doorKey(scene, wall));
      return next;
    });
    void doors.set(state ? { kind: "set", scene, wall, ...state } : { kind: "forget", scene, wall }).then((ok) => {
      // Not kept (said already): what the table holds is shown again.
      if (!ok) void doors.list().then((l) => setPlayed(playMap(l ?? [])));
    });
  };

  /** A change the editor made to the walls of a scene, to where it belongs. */
  const commit = (id: string, next: Walls): void => {
    const f = fresh(id);
    if (!f) return;
    const doors = host.doors;
    if (!served || !doors?.can()) {
      if (!sameWalls(f.walls, next)) write(id, { ...f.scene, rest: restWith(f.scene.rest, next) });
      return;
    }
    const { file, plays } = split(f.walls, playedOf(id), next);
    if (!sameWalls(f.walls, file)) write(id, { ...f.scene, rest: restWith(f.scene.rest, file) });
    for (const p of plays) send(id, p.wall, p.state);
  };

  /** A door's state as it is now becomes how it starts: written to the file, the table's forgotten. */
  const startAs = (id: string, wall: string): void => {
    const f = fresh(id);
    const now = playedOf(id).get(wall);
    if (!f || !now) return;
    const list = f.walls.list.map((w) => (w.id === wall && w.door ? { ...w, door: { ...w.door, open: now.open, locked: now.locked } } : w));
    write(id, { ...f.scene, rest: restWith(f.scene.rest, { ...f.walls, list }) });
    send(id, wall, null);
    host.status(ws.startedAs);
  };

  /** Every door of the board starts again as the file has it. */
  const reset = (): void => {
    const doors = host.doors;
    if (!doors) return;
    setPlayed(new Map());
    void doors.set({ kind: "reset" });
    host.status(ws.doorsReset);
  };

  const close = (): void => {
    setOpen(false);
    look.current = NO_LOOK;
    paint();
  };
  // The scenes it edits are gone, or the right to: the editor goes with them.
  useEffect(() => {
    if (open && !can) close();
  }, [open, can]);

  const toggle = (): void => setOpen((o) => !o);
  const draw: Walls_["draw"] = (ctx, v, dpr) => {
    if (seeing) return drawWallsSeen(ctx, drawn.current, v, dpr);
    if (!on) return;
    const ms = drawWalls(ctx, drawn.current, look.current, v, dpr);
    ctx.canvas.dataset["wallsMs"] = ms.toFixed(2);
  };

  /** A door opened or shut outside the editor (its button). */
  const flip = (scene: string, wall: string): void => {
    const s = sceneWalls.find((x) => x.id === scene);
    const w = s?.list.find((x) => x.id === wall);
    if (!s || !w?.door) return;
    // A locked door is unlocked first; the next click opens it.
    if (w.door.locked && !w.door.open) {
      commit(scene, unlockDoor(s.walls, wall));
      sayDone(host.status, ws.doorUnlocked);
      return;
    }
    commit(scene, toggleDoor(s.walls, wall));
    // A finished action's line: the next press or key puts it away (doneLine.ts).
    sayDone(host.status, w.door.open ? ws.doorShut : ws.doorOpened);
  };
  /** What a right click (or a finger held) on a door offers in Tokens mode:
   *  play needs a door locked without the wall editor (2026-12-22). Each act
   *  is done to the walls as they are when it is pressed: a wall another
   *  window drew while the menu stood open was undone. */
  const doorMenu = (scene: string, wall: string): DoorItem[] => {
    const s = sceneWalls.find((x) => x.id === scene);
    const door = s?.list.find((x) => x.id === wall)?.door;
    if (!s || !door) return [];
    const does = (id: string, look: RowIcon, label: string, to: (w: Walls, d: Door) => Walls, said: string, title?: string): DoorItem => ({
      ...look,
      id: `door-${id}`,
      label,
      title: title ?? label,
      run: () => {
        const now = drawn.current.find((x) => x.id === scene);
        const d = now?.list.find((x) => x.id === wall)?.door;
        if (!now || !d) return;
        commit(scene, to(now.walls, d));
        sayDone(host.status, said);
      },
    });
    const lock = does("lock", { icon: "lock" }, door.open ? ws.shutAndLock : ws.lockAction, (w) => lockDoor(w, wall), ws.doorLocked, ws.lockTitle);
    // Opened or shut meanwhile by another: it is as the line says already.
    const turn = (w: Walls, d: Door): Walls => (d.open === door.open ? toggleDoor(w, wall) : w);
    return [
      does(door.open ? "shut" : "open", { d: door.open ? EDIT_ICO.door : EDIT_ICO.toggle }, door.open ? ws.shutAction : ws.openAction, turn, door.open ? ws.doorShut : ws.doorOpened),
      door.locked ? does("unlock", { icon: "unlock" }, ws.unlockAction, (w) => unlockDoor(w, wall), ws.doorUnlocked) : lock,
      ...(door.secret ? [does("reveal", { icon: "eye" }, ws.revealAction, (w, d) => edit(w, wall, { door: { ...d, secret: false } }), ws.doorRevealed, ws.revealTitle)] : []),
    ];
  };
  const doors = seeing ? <DoorButtons ws={ws} scenes={sceneWalls} watch={watch} onToggle={flip} /> : null;
  const layer = on ? <WallsLayer ws={ws} api={api} scenes={sceneWalls} look={look} paint={paint} commit={commit} served={served} onStart={startAs} onReset={reset} onDone={close} status={host.status} watch={watch} /> : doors;
  const tool = can ? <ToolButton label={ws.walls} title={ws.wallsTitle} onClick={toggle} icon={ICO.walls} pressed={on} testId="board-tool-walls" /> : null;
  const seenSwitch = can && hasWalls ? { on: shown, toggle: () => setShown((v) => !v) } : null;
  return { draw, layer, tool, verb: can ? { label: ws.walls, on, toggle } : null, played, seen: seenSwitch, play: seenSwitch ? { scenes: sceneWalls, flip, doorMenu, seen: seenSwitch, ws } : null };
}
