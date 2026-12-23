// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Moving tokens and the scene's pause in a board's window (ADR 0121 items 5
// and 20, step T10). Who runs the table moves any token; a player the tokens
// of a note they edit, inside a scene — by a drag in the play view (the drop
// is the move), by a drag on the board (held until the drop,
// `boardRoom.ts`), and by keys: in the play view on the token that has the
// focus, on the board while one token is selected and no text field has the
// focus. Each move is put into the board's room and judged there; presses
// go one at a time and a refusal drops those still waiting. The pause is the
// game master's switch, kept on the server; every viewer is told, in words
// and an icon, and politely announced.
//
// The moves no server judges (ADR 0121 T14 and the maintainer's report of
// 2026-11-18) — the game master's, a co-game-master's, solo play, a folder
// with no table — are judged here: in Jogar his key moves and drops by the
// walls as a player's (moveJudge.ts; the doors as the table plays them, the
// scene's bounds), unless he holds Alt or turns "Mover livre" on
// (moveFree.ts); on the board his moves stay free. A move that ends on a
// teleport point lands at its pair (teleports.ts). A player's move is the
// server's to judge and to teleport.
//
// ⌘Z takes back this window's own last move (the maintainer's decision of
// 2026-11-19), never another person's: each move taken (the room's "ok",
// or at once where no room judges) is kept in the board's one order of
// undo (`undoOrder.ts`, run by `useUndo.ts`), out of Excalidraw's history.
// Its undo is a move back to where the token stood, sent as any move: a
// player's is judged by the room (the room's `back:` fact, which lets her
// teleport's undo cross back and never fires a point), refused with words
// if a door shut since or the scene is paused; the game master's judged
// move (Jogar) is judged here as it was made, his free ones (Preparar,
// Alt, Mover livre) go back freely; an undo never fires a teleport. An
// entry whose token another person moved since is dropped. The explored
// memory is never taken back: an undo is a move.

import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type ModeId, stepIn, stepKey } from "./railModel";
import { TOOL_LAYERS } from "./boardNav";
import { type Asked, releases } from "./moveAsked";
import { type CanvasNode, type El, nodeData } from "./model";
import { lessMaps } from "./pressHit";
import { moveFree } from "./moveFree";
import { type Rect, judgeMove, sceneAt } from "./moveJudge";
import { type MoveStrings, moveStrings } from "./moveStrings";
import { type PlayScene } from "./play";
import { torchOf, withTorch } from "./lights";
import { tokenNote, tokenOf, withToken } from "./token";
import { coveredBy, keepInView } from "./viewPan";
import { PAD_BTN, padRing, padSteps } from "./walk";
import { moveFar, tokenCells } from "./teleports";
import { scenesOf } from "./playedScenes";
import { wentFar } from "./stairsTaken";
import { type Far, farAfter } from "./teleportFar";
import { followFar, giveFar } from "./teleportFarMove";
import { takenBy } from "./landing";
import { fitToken, sceneHolding } from "./tokenFit";
import { type Dropped, HexChord, type MoveAnswer, MoveQueue, chordName, dropAt, stepOf } from "./tokenMove";
import { type BoardHost } from "./types";
import { downNow } from "./roomDown";
import { type OwnMove, type Pt, UndoOrder, samePt } from "./undoOrder";

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  host: BoardHost;
  scenes: readonly PlayScene[];
  /** The board's elements as the window last drew them (a moment behind). */
  elements: readonly El[];
  /** The window runs the table (or owns a folder with no table). */
  master: boolean;
  /** The board's own element, for its keys. */
  container?: RefObject<HTMLDivElement | null>;
  /** Set when the person changed the board: a move with no room is saved as
   *  any edit of theirs. */
  touched?: { current: boolean } | undefined;
};

export type Moves = {
  ms: MoveStrings;
  paused: ReadonlySet<string>;
  /** This person pauses (the game master of a server's table). */
  canPause: boolean;
  togglePause: (scene: PlayScene) => void;
  /** What was said last, for a polite live region; `n` changes each time. */
  said: { text: string; n: number };
  movable: (el: El) => boolean;
  /** A drop in Jogar: the token `id` to (x, y); `free` (Alt held) lets
   *  the game master's drop pass the walls. */
  moveTo: (id: string, x: number, y: number, free?: boolean) => void;
  /** A drop of several tokens dragged together (Tokens mode): each judged
   *  as its own, all of them one step to take back. */
  moveMany: (to: readonly { id: string; x: number; y: number }[], free?: boolean) => void;
  /** One move of a walk (useWalk.ts), judged as a drop: what the room, or
   *  the walls here, answered of it; null when nothing was asked. */
  hop: (id: string, x: number, y: number) => Promise<MoveAnswer | null>;
  /** One cell by an arrow round the token (walkLayer.tsx); `held`: its
   *  repeat, one waiting at most, dropped by `letGo` of the same key. */
  nudge: (id: string, d: readonly [number, number], key: string, held: boolean) => void;
  letGo: (key: string) => void;
  /** The light of a token of hers lit or put out (tokenPanel.tsx). */
  torch: (id: string, lit: boolean) => void;
  /** A line said as a move's refusal is. */
  tell: (text: string) => void;
  /** A key press on the token `id`: whether it was a move key. */
  step: (id: string, keys: string | readonly string[]) => boolean;
  /** Where a token was just moved, until the drawn elements have it there:
   *  the play view shows it at once. */
  placed: ReadonlyMap<string, { x: number; y: number }>;
  /** The token this window moved in the last few seconds (a view follows
   *  it through a teleport; a move of someone else's later is not his). */
  lastMoved: () => string | null;
  /** ⌘Z's one order: this window's own moves among the board's steps. */
  order: UndoOrder;
  /** A move of this window's own taken back (`redo` false) or given again:
   *  whether it was done. */
  replay: (m: OwnMove, redo: boolean) => Promise<boolean>;
  /** Whether the move's token stands where this window left it (`redo`:
   *  where its undo left it): nobody moved it since. */
  stands: (m: OwnMove, redo: boolean) => boolean;
  /** Told when the moves waiting to be taken back change (the buttons). */
  changed: { current: () => void };
};

/** What a move is to the order: a new one, an undo of `m`, or a redo of it. */
type Replay = { kind: "new" } | { kind: "back" | "again"; move: OwnMove };
const NEW: Replay = { kind: "new" };
/** How long after a move the room's landing elsewhere is its teleport's. */
const LANDS_MS = 5000;
/** How long an undo the room refused plainly waits to be asked again. */
const RETRY_MS = 1200;

/** How long a move stays this window's own, for the view that follows it. */
const LAST_MS = 5000;

const versionOf = (e: El): number => (typeof e["version"] === "number" ? e["version"] : 0);

const doorKey = (scene: string, wall: string): string => `${scene}\n${wall}`;

/** The cards of the board, each at its element's box now. */
const nodesOn = (all: readonly El[]): CanvasNode[] =>
  all.flatMap((e) => {
    const n = e.isDeleted ? null : nodeData(e);
    return n ? [{ ...n, id: e.id, x: e.x, y: e.y, width: e.width, height: e.height }] : [];
  });

/** Whether a key goes to a field that types. */
const typing = (t: EventTarget | null): boolean => t instanceof HTMLElement && t.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']") !== null;

export function useMoves({ api, host, scenes, elements, master, container, touched }: Deps): Moves {
  // Solo play's pause speaks of no game master (answer B2, 2026-11-19).
  const solo = host.pause?.solo?.() === true;
  const ms = useMemo(() => moveStrings(host.lang, solo), [host.lang, solo]);
  const [paused, setPaused] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState({ text: "", n: 0 });
  const say = useCallback((text: string) => setSaid((s) => ({ text, n: s.n + 1 })), []);
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  // The pause: read once, then followed as it changes; a change of a scene
  // the viewer sees is said.
  const pause = host.pause;
  useEffect(() => {
    if (!pause?.there()) return;
    let alive = true;
    const take = (list: string[], tell: boolean): void => {
      if (!alive) return;
      const now = new Set(list);
      if (tell) {
        for (const s of scenesRef.current) {
          const was = pausedRef.current.has(s.id);
          if (was !== now.has(s.id)) say(now.has(s.id) ? ms.pausedSaid(s.name) : ms.resumedSaid(s.name));
        }
      }
      pausedRef.current = now;
      setPaused(now);
    };
    void pause.list().then((l) => take(l, false));
    const stop = pause.heard((l) => take(l, true));
    return () => {
      alive = false;
      stop();
    };
  }, [pause, ms, say]);

  // The doors as the table plays them, for the game master's judged moves
  // (none kept: each door as its file starts it).
  const doorsRef = useRef<ReadonlyMap<string, boolean>>(new Map());
  const doorsApi = host.doors;
  // Asked again once the table is known to be his (the seat comes late).
  const doorsCan = doorsApi?.can() ?? false;
  useEffect(() => {
    doorsRef.current = new Map();
    if (!master || !doorsCan || !doorsApi) return;
    let alive = true;
    void doorsApi.list().then((l) => {
      if (alive && l) doorsRef.current = new Map(l.map((d) => [doorKey(d.scene, d.wall), d.open]));
    });
    const stop = doorsApi.heard((c) => {
      const next = new Map(doorsRef.current);
      if (c.kind === "reset") next.clear();
      else if (c.kind === "forget") next.delete(doorKey(c.scene, c.wall));
      else next.set(doorKey(c.scene, c.wall), c.open);
      doorsRef.current = next;
    });
    return () => {
      alive = false;
      stop();
    };
  }, [master, doorsApi, doorsCan]);

  const canPause = pause?.can() ?? false;
  const togglePause = (scene: PlayScene): void => {
    if (!pause || !canPause) return;
    const on = !pausedRef.current.has(scene.id);
    void pause.set(scene.id, on).then((list) => {
      if (list === null) return say(ms.pauseFailed);
      // Solo play's own change is heard at once (scenePause.ts): said there.
      const heard = pausedRef.current.has(scene.id) === on;
      const now = new Set(list);
      pausedRef.current = now;
      setPaused(now);
      if (!heard) say(on ? ms.pausedSaid(scene.name) : ms.resumedSaid(scene.name));
    });
  };

  // The token's scene: the smallest holding its centre, as the judge, the
  // core and the snaps read it (overlapping scenes, review of 2026-12-06).
  const sceneOfEl = (e: El): PlayScene | undefined => sceneHolding(scenesRef.current, { x: e.x + e.width / 2, y: e.y + e.height / 2 }) ?? undefined;
  const movable = useCallback(
    (el: El): boolean => {
      const node = nodeData(el);
      if (!tokenOf(node) || el.isDeleted) return false;
      if (master) return true;
      const note = node ? tokenNote(node) : null;
      return note !== null && (host.tokens?.movable?.(note) ?? false) && sceneOfEl(el) !== undefined;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [master, host],
  );

  const [placed, setPlaced] = useState<ReadonlyMap<string, Asked>>(new Map());
  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  // A place is let go once the drawn elements have the token there, a later
  // version of it, or the token anywhere it was not before the move was
  // asked: the room put it elsewhere (a teleport, T14). A player's shadow
  // counts versions of its own (`renumber` on the server), so the landing
  // may come at the very version her move had: where it is decides, and a
  // landing from the room always wins over the place she asked (the
  // maintainer's real-server test of 2026-11-18: her token stayed drawn on
  // the stairs in the Cripta, and "Meu token" went there, until a reload).
  useEffect(() => {
    setPlaced((was) => {
      if (was.size === 0) return was;
      const next = new Map(was);
      for (const e of elements) {
        const p = next.get(e.id);
        if (!p || !releases(p, e)) continue;
        next.delete(e.id);
        // Put elsewhere by the room just after her move: its teleport's
        // landing, where her undo starts from.
        if (e.x !== p.x || e.y !== p.y) landed(e.id, { x: p.x, y: p.y }, { x: e.x, y: e.y });
      }
      return next.size === was.size ? was : next;
    });
    // A move of hers sent a moment ago, now in another scene: the room's
    // teleport landed it (whatever the place asked was let go by).
    const now = performance.now();
    for (const [id, r] of sentLately.current) {
      const e = elements.find((x) => x.id === id && !x.isDeleted);
      if (now - r.t > LANDS_MS || !e) {
        sentLately.current.delete(id);
        continue;
      }
      if (samePt({ x: e.x, y: e.y }, r.asked) || sceneOfEl(e)?.id === r.scene) continue;
      sentLately.current.delete(id);
      landed(id, r.asked, { x: e.x, y: e.y });
    }
  }, [elements]);
  /** Her moves sent in the last seconds, by token: the place asked and its scene. */
  const sentLately = useRef(new Map<string, { asked: Pt; scene: string | undefined; t: number }>());

  // ⌘Z's order, and the landings the room made of this window's moves.
  const order = useRef<UndoOrder | null>(null);
  order.current ??= new UndoOrder();
  const changed = useRef<() => void>(() => {});
  const landings = useRef(new Map<string, { asked: Pt; at: Pt; t: number }>());
  /** The room landed the token `id` asked to `asked` at `at` (a teleport):
   *  her move's entry ends there, and its way back starts from the point. */
  const landed = (id: string, asked: Pt, at: Pt): void => {
    // The room lands a player's move only (`board_moves.rs`); his own
    // teleport is landed here as it is sent (`send`). Elsewhere than asked,
    // his token was moved by another person after him: never his move's
    // end, or his ⌘Z would take hers back with it (the board's elements
    // come a moment behind, view.tsx: a player's move in that moment read
    // as a landing, 2026-11-26).
    if (master) return;
    if (order.current?.landed(id, asked, at)) return;
    landings.current.set(id, { asked, at, t: performance.now() });
  };
  /** A move of this window's own, as it is sent: into the order at once (a
   *  ⌘Z pressed before the room's answer takes it back, after it), out of
   *  it if the room refuses it. */
  const seq = useRef(0);
  const kept = (m: OwnMove): void => {
    const l = landings.current.get(m.id);
    landings.current.delete(m.id);
    const move = l && !m.via && samePt(l.asked, m.to) && performance.now() - l.t < LANDS_MS ? { ...m, to: l.at, via: l.asked } : m;
    order.current?.own(move);
    changed.current();
  };
  /** Whether the refusal told now is of an undo or a redo (its words). */
  const replaying = useRef(false);
  /** An undo's first try: a plain refusal of it is tried again, unsaid. */
  const quiet = useRef(false);
  const told = (a: MoveAnswer): void => {
    // Refused: the token is where the room has it, as drawn.
    setPlaced(new Map());
    if (replaying.current) {
      replaying.current = false;
      const hush = quiet.current && a === "refused";
      quiet.current = false;
      if (hush) return;
      return say(a === "full" ? ms.full : a === "blocked" ? ms.undoBlocked : a === "paused" || a.startsWith("there:") ? ms.undoPaused : ms.undoRefused);
    }
    if (a.startsWith("there:")) {
      // A shown point's far end paused: its scene by the name this window
      // has; on another board, by the name the room gave after a line break
      // (board_far.rs: a scene she sees there).
      const [id = "", far = ""] = a.slice("there:".length).split("\n");
      return say(ms.pausedThere(scenesRef.current.find((x) => x.id === id)?.name ?? (far || ms.pausedThereUnknown)));
    }
    const wall = !master ? ms.blocked : window.matchMedia?.("(pointer: coarse)").matches ? ms.blockedMasterTouch : ms.blockedMaster;
    say(a === "blocked" ? wall : a === "full" ? ms.full : a === "paused" ? ms.paused : ms.refused);
  };
  const last = useRef<{ id: string; at: number } | null>(null);
  const queue = useRef<MoveQueue | null>(null);
  queue.current ??= new MoveQueue((a) => told(a));

  /** The token `id` onto the point `far` of another board, from where it was
   *  set down at `asked`: given to that board, then let go of here, the far
   *  board opened on it. Not given: a shown point says "blocked", or that
   *  there is no room there; a hidden one sets the token down on its square,
   *  as a plain move (Status 15). */
  const goFar = async (id: string, far: Far, cells: number, asked: { x: number; y: number }): Promise<MoveAnswer> => {
    const a = api.current;
    const cur = a?.getSceneElementsIncludingDeleted().find((e) => e.id === id && !e.isDeleted) as unknown as El | undefined;
    const land = a && cur ? await giveFar(cur, far, cells, host.where?.board() ?? null) : null;
    if (!a || !cur || !land || land === "full") return far.shown ? (land === "full" ? "full" : "blocked") : ((await send(id, () => asked, false)) ?? "ok");
    last.current = { id, at: performance.now() };
    // Gone from the point, as the room leaves a player's: who else runs the
    // table reads there where it went (tokenGone.tsx).
    wentFar(id, far.board);
    a.updateScene({ elements: a.getSceneElementsIncludingDeleted().map((e) => (e.id === id ? newElementWith(e, { ...asked, isDeleted: true }) : e)), captureUpdate: CaptureUpdateAction.NEVER });
    if (touched) touched.current = true;
    const note = (nodeData(cur) as { file?: unknown } | null)?.file;
    followFar(far.board, land, typeof note === "string" ? (host.where?.editors(note) ?? null) : null);
    return "ok";
  };

  /** The token `id` to (x, y): put into the room (judged there), or, with no
   *  room, onto the board as any edit of the game master's. A master's move
   *  is judged here when `judged` (Jogar, not free), and lands at the pair
   *  of a teleport point it ends on. */
  const send = (id: string, at: (e: El) => { x: number; y: number } | null, judged: boolean, replay: Replay = NEW): Promise<MoveAnswer> | null => {
    const a = api.current;
    if (!a) return null;
    replaying.current = replay.kind !== "new";
    const all = a.getSceneElementsIncludingDeleted();
    const cur = all.find((e) => e.id === id && !e.isDeleted) as unknown as El | undefined;
    if (!cur || !movable(cur)) return null;
    // The room out of reach: no move, by drag, keys or an undo (roomDown.ts).
    if (downNow(host.room)) return null;
    const scene = sceneOfEl(cur);
    // The pause is the server's to judge; said here at once, nothing sent.
    if (!master && scene && pausedRef.current.has(scene.id)) return Promise.resolve<MoveAnswer>("paused");
    let to = at(cur);
    if (!to || (to.x === cur.x && to.y === cur.y)) return null;
    let via: Pt | null = null;
    // A token's size is in cells (2026-11-19): set down in a scene of
    // another cell, its box becomes its cells of that scene's cell — an
    // undo at the very corner it left, any other move about the asked
    // box's centre, snapped as that scene snaps.
    const cells = tokenCells(nodeData(cur));
    let size = { width: cur.width, height: cur.height };
    // An undo puts it back at the very box it left, its size there kept (a
    // free-sized token's teleport: the gate of 2026-11-19); a move the
    // order kept no size of fits it as any other.
    const left = replay.kind === "back" ? replay.move.size : undefined;
    const fit = left ? null : fitToken(scenesRef.current, { x: to.x, y: to.y, ...size }, cells, replay.kind === "back" ? "corner" : "centre");
    if (left) size = { ...left };
    if (fit) {
      to = { x: fit.x, y: fit.y };
      size = { width: fit.width, height: fit.height };
    }
    if (master) {
      const scenes = scenesOf(all as unknown as readonly El[]);
      const from: Rect = [cur.x, cur.y, cur.x + cur.width, cur.y + cur.height];
      const box: Rect = [to.x, to.y, to.x + size.width, to.y + size.height];
      // An undo of a teleport is judged from the point it stepped onto,
      // in the scene it left (at the size it had there); any other from
      // where the token stands.
      const back = replay.kind === "back" ? replay.move.via : null;
      const start: Rect = back ? [back.x, back.y, back.x + size.width, back.y + size.height] : from;
      // A token in no scene is his to place anywhere.
      if (judged && sceneAt(scenes, start)) {
        const doors = doorsRef.current;
        // A new size (its cells of its scene, or an undo's own box) is
        // judged as a move too, as the server judges hers (I2).
        const resized = size.width !== cur.width || size.height !== cur.height;
        const j = judgeMove(scenes, start, box, { door: (s, w) => doors.get(doorKey(s, w)), paused: () => false }, resized);
        if (j !== "ok") return Promise.resolve<MoveAnswer>("blocked");
      }
      // Only a judged move teleports (a Jogar move under walls): a nudge in
      // Preparar, an Alt-drag or Mover livre sets the token down on the
      // point (the gate of 2026-11-18). Its far end paused: as the server.
      // An undo never fires a point.
      // Onto a point of another board: the far board given the token
      // first, then it goes from this one (teleportFarMove.ts).
      const away = replay.kind === "back" || !judged ? null : farAfter(scenes, from, box);
      if (away) return goFar(id, away, cells, { x: to.x, y: to.y });
      const doors = doorsRef.current;
      const nodes = replay.kind === "back" || !judged ? [] : nodesOn(all as unknown as readonly El[]);
      const mover = nodes.find((n) => n.id === id);
      const ground = { taken: mover ? takenBy(nodes, mover) : [], door: (s: string, w: string) => doors.get(doorKey(s, w)) };
      const far = replay.kind === "back" ? null : moveFar(judged, scenes, from, box, (s) => pausedRef.current.has(s), cells, ground);
      if (far?.kind === "paused") return Promise.resolve<MoveAnswer>(`there:${far.scene}`);
      if (far?.kind === "full") return Promise.resolve<MoveAnswer>("full");
      if (far?.kind === "lands") {
        via = { x: to.x, y: to.y };
        to = { x: far.rect[0], y: far.rect[1] };
        size = { width: far.rect[2] - far.rect[0], height: far.rect[3] - far.rect[1] };
      }
    }
    const dest = to;
    last.current = { id, at: performance.now() };
    const resized = size.width !== cur.width || size.height !== cur.height;
    const next = newElementWith(cur as never, (resized ? { x: dest.x, y: dest.y, ...size } : { x: dest.x, y: dest.y }) as never) as unknown as El;
    // Where it stood when asked: the board's own, and the drawn elements'
    // (a moment behind, so a step queued after another is not let go early).
    const drawn = elementsRef.current.find((e) => e.id === id);
    const before: [number, number][] = [[cur.x, cur.y]];
    if (drawn && (drawn.x !== cur.x || drawn.y !== cur.y)) before.push([drawn.x, drawn.y]);
    setPlaced((was) => {
      // Still waiting for an earlier ask: where that one put it counts as before too.
      const prior = was.get(id);
      const from = prior ? [...before, [prior.x, prior.y] as [number, number], ...prior.before] : before;
      return new Map(was).set(id, { x: dest.x, y: dest.y, version: versionOf(next), before: from.slice(0, 8) });
    });
    const asked = host.room?.moveToken ? host.room.moveToken(next, !master && replay.kind === "back") : null;
    if (!asked && touched) touched.current = true;
    // Never into the board's own history: ⌘Z takes it back from the order.
    a.updateScene({ elements: all.map((e) => (e.id === id ? (next as never) : e)), captureUpdate: CaptureUpdateAction.NEVER });
    const p = asked ?? Promise.resolve<MoveAnswer>("ok");
    if (replay.kind === "new") {
      if (!master) sentLately.current.set(id, { asked: { x: dest.x, y: dest.y }, scene: scene?.id, t: performance.now() });
      const n = ++seq.current;
      const g = groupNow.current;
      kept({ id, from: { x: cur.x, y: cur.y }, size: { width: cur.width, height: cur.height }, to: dest, via, judged, seq: n, ...(g === null ? {} : { group: g }) });
      void p.then(
        (r) => r !== "ok" && (order.current?.drop(n), changed.current()),
        () => (order.current?.drop(n), changed.current()),
      );
    }
    return p;
  };

  /** The light of a token of hers lit or put out (the maintainer,
   *  2026-12-23): asked of the room as a move that stays in place, after
   *  the moves waiting, and refused with a move's words. */
  const torch = (id: string, lit: boolean): void =>
    queue.current?.push(() => {
      const a = api.current;
      const all = a?.getSceneElementsIncludingDeleted();
      const cur = all?.find((e) => e.id === id && !e.isDeleted) as unknown as El | undefined;
      const node = cur ? nodeData(cur) : null;
      const token = tokenOf(node);
      if (!a || !all || !cur || !node || !token || torchOf(token) === null || torchOf(token) === lit) return null;
      if (!movable(cur) || !host.room?.moveToken || downNow(host.room)) return null;
      replaying.current = false;
      const scene = sceneOfEl(cur);
      if (scene && pausedRef.current.has(scene.id)) return Promise.resolve<MoveAnswer>("paused");
      const next = newElementWith(cur as never, { customData: { ...(cur["customData"] as object | undefined), canvas: withToken(node, withTorch(token, lit)) } } as never) as unknown as El;
      const asked = host.room.moveToken(next);
      a.updateScene({ elements: all.map((e) => (e.id === id ? (next as never) : e)), captureUpdate: CaptureUpdateAction.NEVER });
      return asked;
    });

  /** A move of this window's own taken back, or given again: its token to
   *  where it stood (an undo) or to where it went (a redo; a teleport's
   *  redo steps onto its point again), after the moves waiting. */
  const replay = (m: OwnMove, redo: boolean): Promise<boolean> =>
    new Promise((done) => {
      const target = redo ? (m.via ?? m.to) : m.from;
      // Let go unasked by the queue (a refusal before it, said already; or
      // the queue full): not done, so its marks go back to the order
      // (useUndo.ts), and ⌘Z is free again.
      const dropped = (why: Dropped): void => {
        if (why === "full") say(ms.undoBusy);
        done(false);
      };
      // A player's: the room may be taking its state in again just then (a
      // refusal of something else, as her window's word after a teleport):
      // its plain "refused" is asked once more a moment later, unsaid.
      const tryIt = (again: boolean): void => {
        const ask = (): Promise<MoveAnswer> | null => {
          quiet.current = again && !master;
          const p = send(m.id, () => target, m.judged, { kind: redo ? "again" : "back", move: m });
          if (!p) {
            replaying.current = false;
            quiet.current = false;
            done(false);
            return null;
          }
          void p.then(
            (r) => {
              if (r === "refused" && again && !master) window.setTimeout(() => (stands(m, redo) ? tryIt(false) : done(false)), RETRY_MS);
              else done(r === "ok");
            },
            () => done(false),
          );
          return p;
        };
        if (queue.current) queue.current.push(ask, { dropped });
        else done(false);
      };
      tryIt(true);
    });
  /** Whether nobody moved the move's token since this window left it. */
  const stands = (m: OwnMove, redo: boolean): boolean => {
    const e = api.current?.getSceneElements().find((x) => x.id === m.id);
    return !!e && !e.isDeleted && samePt({ x: e.x, y: e.y }, redo ? m.from : m.to);
  };

  /** Whether the game master's moves in Jogar are judged by the walls now. */
  const judging = (free: boolean): boolean => master && !free && !moveFree.on();
  /** A token stepped by an arrow or walked stays on screen, with room for
   *  the arrows round it (2026-12-22: on a phone it walked off the edge,
   *  and its arrows were gone with it). Only a move taken moves the view. */
  const followed = (id: string, p: Promise<MoveAnswer> | null): Promise<MoveAnswer> | null => {
    void p?.then(
      (r) => {
        const a = api.current;
        const e = r === "ok" ? (a?.getSceneElements().find((x) => x.id === id) as unknown as El | undefined) : undefined;
        if (!a || !e) return;
        const side = Math.max(e.width, e.height) * a.getAppState().zoom.value;
        const steps = padSteps(sceneOfEl(e)?.grid ?? null).length;
        keepInView(a, { x: e.x, y: e.y, width: e.width, height: e.height }, padRing(side, steps) - side / 2 + PAD_BTN / 2 + 4, coveredBy(container?.current));
      },
      () => {},
    );
    return p;
  };
  const moveTo = (id: string, x: number, y: number, free = false): void => queue.current?.push(() => send(id, () => ({ x, y }), judging(free)));
  const hop = (id: string, x: number, y: number): Promise<MoveAnswer | null> =>
    new Promise((done) => {
      if (!queue.current) return done(null);
      queue.current.push(
        () => {
          const p = followed(id, send(id, () => ({ x, y }), judging(false)));
          if (!p) {
            done(null);
            return null;
          }
          void p.then(done, () => done("refused"));
          return p;
        },
        { dropped: () => done(null) },
      );
    });
  const nudge = (id: string, d: readonly [number, number], key: string, held: boolean): void =>
    queue.current?.push(() => followed(id, send(id, (e) => ({ x: Math.round((e.x + d[0]) * 100) / 100, y: Math.round((e.y + d[1]) * 100) / 100 }), judging(false))), held ? { held: [key] } : {});
  /** A key press: in Tokens mode (`play`) judged as a drop, in Desenho free.
   *  `held`: the keys, when the press is a key's repeat (MoveQueue.push). */
  const stepWith = (id: string, keys: string | readonly string[], play: boolean, held?: readonly string[]): boolean => {
    const a = api.current;
    const cur = a?.getSceneElements().find((e) => e.id === id) as unknown as El | undefined;
    if (!cur) return false;
    const d = stepOf(sceneOfEl(cur)?.grid ?? null, keys);
    if (!d) return false;
    queue.current?.push(() => followed(id, send(id, (e) => ({ x: Math.round((e.x + d[0]) * 100) / 100, y: Math.round((e.y + d[1]) * 100) / 100 }), play && judging(false))), held ? { held } : {});
    return true;
  };
  const step = (id: string, keys: string | readonly string[]): boolean => stepWith(id, keys, true);
  /** Whether a token stands in a scene of a hex grid (its keys chord). */
  const onHex = (el: El): boolean => {
    const g = sceneOfEl(el)?.grid;
    return !!g && g.type !== "square";
  };
  /** A key press on several tokens selected on the board (the triage of
   *  2026-11-19: a group moved one unit a press): each a cell, snapped to
   *  its scene's grid, each judged as a move as one token's is (`play`:
   *  Tokens mode, Fable 2026-11-21 board-ui M5; in Desenho the game
   *  master's are free); asked together, one step to take back. */
  const stepGroup = (ids: readonly string[], keys: string | readonly string[], play: boolean, held?: readonly string[]): boolean => {
    const a = api.current;
    if (!a) return false;
    const all = a.getSceneElements() as unknown as El[];
    const plan: { id: string; d: [number, number] }[] = [];
    for (const id of ids) {
      const cur = all.find((e) => e.id === id);
      if (!cur) return false;
      const d = stepOf(sceneOfEl(cur)?.grid ?? null, keys);
      if (!d) return false;
      plan.push({ id, d });
    }
    const steps = plan.map(({ id, d }) => ({
      id,
      at: (e: El) => {
        const scene = sceneOfEl(e);
        return dropAt({ x: e.x + d[0], y: e.y + d[1], width: e.width, height: e.height }, scene ? { box: scene.box, grid: scene.grid } : null, tokenCells(nodeData(e)));
      },
    }));
    queue.current?.push(() => together(steps, play && judging(false)), held ? { held } : {});
    return true;
  };
  /** Several moves asked at once, one group of the order of undo. */
  const together = (moves: readonly { id: string; at: (e: El) => { x: number; y: number } | null }[], judged: boolean): Promise<MoveAnswer> | null => {
    groupNow.current = ++groups.current;
    const asked: Promise<MoveAnswer>[] = [];
    try {
      for (const m of moves) {
        const p = send(m.id, m.at, judged);
        if (p) asked.push(p);
      }
    } finally {
      groupNow.current = null;
    }
    if (asked.length === 0) return null;
    return Promise.all(asked).then((rs) => rs.find((r) => r !== "ok") ?? "ok");
  };
  const moveMany = (to: readonly { id: string; x: number; y: number }[], free = false): void => queue.current?.push(() => together(to.map(({ id, x, y }) => ({ id, at: () => ({ x, y }) })), judging(free)));
  /** The group the moves sent now belong to (one press of the arrows on a
   *  selection), or none. */
  const groupNow = useRef<number | null>(null);
  const groups = useRef(0);

  // The board's keys: one token selected, or several and nothing else (a
  // group, each a cell), no field typing; on the board
  // itself or on its token's HUD (a sibling of the board, tokenPanel.tsx:
  // a button reached by Tab keeps the arrows), never in the HUD's ⋯ menu.
  // Excalidraw's own nudge never runs.
  const stepRef = useRef(stepWith);
  stepRef.current = stepWith;
  const groupRef = useRef(stepGroup);
  groupRef.current = stepGroup;
  const movableRef = useRef(movable);
  movableRef.current = movable;
  const hexRef = useRef(onHex);
  hexRef.current = onHex;
  useEffect(() => {
    const el = container?.current;
    if (!el) return;
    // A hex grid's chords (ADR 0124, DECIDED 2026-11-21): W+D the
    // north-east, S+D the south-east, Up+Right likewise.
    const chord = new HexChord();
    /** Nothing held any more: no chord, and no key's repeat waits to move. */
    const letGo = (): void => {
      chord.reset();
      queue.current?.letGo();
    };
    const at = el.closest<HTMLElement>(".board-main") ?? el;
    const ours = (t: EventTarget | null): boolean => t instanceof Node && (el.contains(t) || (t instanceof Element && t.closest(".board-token-hud") !== null && t.closest('[role="menu"]') === null));
    const onKey = (e: KeyboardEvent): void => {
      // ⌘ or Ctrl down: a key let go under it sends no key-up (macOS), so
      // the chord forgets what it held (I4 of 2026-11-22).
      if (e.ctrlKey || e.metaKey) letGo();
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || !ours(e.target)) return;
      // The mode rail's and a tool's own arrows (roving focus, ADR 0124) are theirs.
      if (e.target instanceof Element && e.target.closest(".board-rail, .board-sub, .board-edit") !== null) return;
      const a = api.current;
      const st = a?.getAppState();
      if (!a || !st || st.editingTextElement || st.newElement) return;
      // Esc lets a selected token go (the gate of 2026-11-19 (d)), as in
      // Jogar: a selection of tokens alone is emptied. The rail's Tokens
      // mode has its own (ADR 0124 R2): what is in progress, then the
      // buttons, then the selection, one per press.
      if (e.key === "Escape") {
        if (e.target instanceof Element && e.target.closest(".board-tokens-mode") !== null) return;
        const picked = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
        const all = a.getSceneElements() as unknown as El[];
        if (picked.length > 0 && picked.every((id) => tokenOf(nodeData(all.find((x) => x.id === id) ?? ({} as El))) !== null)) {
          e.preventDefault();
          a.updateScene({ appState: { selectedElementIds: {} } as never, captureUpdate: CaptureUpdateAction.NEVER });
        }
        return;
      }
      // A scene's map in the selection is not counted (it never moves but by
      // the scene dialog, pressHit.ts): a token selected with it is stepped
      // a cell, and Excalidraw's nudge never runs (the maintainer's report
      // of 2026-11-19: the map nudged to 1,1 while he moved a token).
      // The mode says how a key steps (Fable 2026-11-21 board-ui I1): in an
      // editor's mode the arrows are its own cursor's (a key on its layer
      // goes on to it); elsewhere in that mode a step key moves nothing,
      // and Excalidraw's nudge never runs on the token left selected.
      const mode = el.querySelector<HTMLElement>(".excalidraw")?.dataset["railMode"] as ModeId | undefined;
      const how = stepIn(mode);
      const all = a.getSceneElements() as unknown as El[];
      const ids = lessMaps(
        Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]),
        all,
        host.lang,
      );
      // Several tokens and nothing else: the group steps a cell (the triage
      // of 2026-11-19); with anything else selected, Excalidraw's nudge.
      if (how === null) {
        if (ids.length === 0 || !stepKey(e, mode)) return;
        if (e.target instanceof Element && e.target.closest(TOOL_LAYERS) !== null) return;
        if (!ids.some((id) => tokenOf(nodeData(all.find((x) => x.id === id) ?? ({} as El))) !== null)) return;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const judged = how === "judged";
      // A key's repeat: its step waits at most one behind the one on its way,
      // and is dropped when the key is let go (MoveQueue.push).
      const held = (keys: string | readonly string[]): readonly string[] | undefined => (e.repeat ? (typeof keys === "string" ? [chordName(keys)] : keys.map(chordName)) : undefined);
      if (ids.length > 1) {
        if (!stepKey(e, mode)) return;
        const toks = ids.map((id) => all.find((x) => x.id === id));
        if (!toks.every((t) => t !== undefined && movableRef.current(t))) return;
        if (toks.some((t) => t !== undefined && hexRef.current(t))) {
          e.preventDefault();
          e.stopPropagation();
          chord.down(e.key, e.repeat, (keys) => void groupRef.current(ids, keys, judged, held(keys)));
          return;
        }
        if (groupRef.current(ids, e.key, judged, held(e.key))) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      if (ids.length !== 1) return;
      const tok = all.find((x) => x.id === ids[0]);
      if (!tok || !movableRef.current(tok)) return;
      // In the rail's Tokens mode a key is judged as a drop is there (Jogar's
      // rule, ADR 0124 item 6: the walls stop it, a teleport point carries
      // it); in Desenho the game master's is free, as before (`stepIn`).
      // W A S D as the arrows outside Desenho; Desenho's letters are
      // Excalidraw's (the maintainer, 2026-11-20).
      if (!stepKey(e, mode)) return;
      if (hexRef.current(tok)) {
        e.preventDefault();
        e.stopPropagation();
        chord.down(e.key, e.repeat, (keys) => void stepRef.current(tok.id, keys, judged, held(keys)));
        return;
      }
      if (stepRef.current(tok.id, e.key, judged, held(e.key))) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    at.addEventListener("keydown", onKey, true);
    // A key let go: the steps its repeats asked that still wait go too (a
    // held key stops where it is let go, the coordinator's decision of
    // 2026-12-06; at a table over the internet they went on for up to 8
    // cells, one a round trip).
    const onUp = (e: KeyboardEvent): void => {
      chord.up(e.key);
      queue.current?.letGo(chordName(e.key));
    };
    const onBlur = (): void => letGo();
    // The focus gone from the board (the chat, another pane, a dialog): its
    // keys' key-ups go elsewhere, so nothing counts as held any more.
    const onOut = (e: FocusEvent): void => {
      if (!(e.relatedTarget instanceof Node && at.contains(e.relatedTarget))) letGo();
    };
    const onHidden = (): void => {
      if (document.visibilityState === "hidden") letGo();
    };
    at.addEventListener("keyup", onUp, true);
    at.addEventListener("focusout", onOut);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onHidden);
    // The focus left on the page (a click on the window's tab strip, a
    // dialog closed): Esc still lets a selected token go on the board in
    // front, as Jogar's did (the gate of 2026-11-19 (d); Jogar went, ADR
    // 0124 R7).
    const onBody = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || e.defaultPrevented || e.target !== document.body) return;
      if (!at.isConnected || at.offsetParent === null) return;
      const pane = at.closest(".pane");
      if (pane && !pane.classList.contains("focused") && document.querySelectorAll(".pane").length > 1) return;
      const a = api.current;
      const st = a?.getAppState();
      if (!a || !st) return;
      const picked = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
      const all = a.getSceneElements() as unknown as El[];
      if (picked.length > 0 && picked.every((id) => tokenOf(nodeData(all.find((x) => x.id === id) ?? ({} as El))) !== null)) {
        e.preventDefault();
        a.updateScene({ appState: { selectedElementIds: {} } as never, captureUpdate: CaptureUpdateAction.NEVER });
      }
    };
    document.addEventListener("keydown", onBody);
    return () => {
      at.removeEventListener("keydown", onKey, true);
      at.removeEventListener("keyup", onUp, true);
      at.removeEventListener("focusout", onOut);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onHidden);
      chord.reset();
      document.removeEventListener("keydown", onBody);
    };
  }, [api, container, host.lang]);

  return {
    ms,
    paused,
    canPause,
    togglePause,
    said,
    movable,
    moveTo,
    moveMany,
    hop,
    nudge,
    letGo: (key) => queue.current?.letGo(key),
    torch,
    tell: say,
    step,
    placed,
    lastMoved: () => (last.current && performance.now() - last.current.at < LAST_MS ? last.current.id : null),
    order: order.current,
    replay,
    stands,
    changed,
  };
}
