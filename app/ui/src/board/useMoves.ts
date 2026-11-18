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
// teleport point lands at its pair (teleports.ts), one step of the board's
// history. A player's move is the server's to judge and to teleport.

import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { answered } from "./glide";
import { type Asked, releases } from "./moveAsked";
import { type El, nodeData } from "./model";
import { moveFree } from "./moveFree";
import { type JudgeScene, type Rect, judgeMove, judgeScene, sceneAt } from "./moveJudge";
import { type MoveStrings, moveStrings } from "./moveStrings";
import { type PlayScene } from "./play";
import { tokenNote, tokenOf } from "./token";
import { type TpScene, moveFar, pointsOf } from "./teleports";
import { type MoveAnswer, MoveQueue, stepOf } from "./tokenMove";
import { type BoardHost } from "./types";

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
  /** A key press on the token `id`: whether it was a move key. */
  step: (id: string, key: string, shift: boolean) => boolean;
  /** Where a token was just moved, until the drawn elements have it there:
   *  the play view shows it at once. */
  placed: ReadonlyMap<string, { x: number; y: number }>;
  /** The token this window moved in the last few seconds (a view follows
   *  it through a teleport; a move of someone else's later is not his). */
  lastMoved: () => string | null;
};

type Played = JudgeScene & TpScene;

/** How long a move stays this window's own, for the view that follows it. */
const LAST_MS = 5000;

/** Each scene read once per record and box (its walls and points). */
const read = new WeakMap<object, { at: string; scene: Played }>();

/** The board's scenes as the judge and the teleports read them. */
function scenesOf(all: readonly El[]): Played[] {
  const out: Played[] = [];
  for (const e of all) {
    if (e.isDeleted) continue;
    const verso = (nodeData(e) as { verso?: unknown } | null)?.verso;
    const sc = verso && typeof verso === "object" ? (verso as Record<string, unknown>)["scene"] : undefined;
    if (!sc || typeof sc !== "object") continue;
    const at = `${e.id} ${e.x} ${e.y} ${e.width} ${e.height}`;
    const kept = read.get(sc);
    if (kept?.at === at) {
      out.push(kept.scene);
      continue;
    }
    const scene = { ...judgeScene(e.id, e.x, e.y, e.width, e.height, sc), points: pointsOf(sc, e.x, e.y) };
    read.set(sc, { at, scene });
    out.push(scene);
  }
  return out;
}

const versionOf = (e: El): number => (typeof e["version"] === "number" ? e["version"] : 0);

const doorKey = (scene: string, wall: string): string => `${scene}\n${wall}`;

const centreIn = (e: { x: number; y: number; width: number; height: number }, s: PlayScene): boolean => {
  const cx = e.x + e.width / 2;
  const cy = e.y + e.height / 2;
  return cx >= s.box.x && cy >= s.box.y && cx <= s.box.x + s.box.width && cy <= s.box.y + s.box.height;
};

/** Whether a key goes to a field that types. */
const typing = (t: EventTarget | null): boolean => t instanceof HTMLElement && t.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']") !== null;

export function useMoves({ api, host, scenes, elements, master, container, touched }: Deps): Moves {
  const ms = useMemo(() => moveStrings(host.lang), [host.lang]);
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
  useEffect(() => {
    doorsRef.current = new Map();
    if (!master || !doorsApi?.can()) return;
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
  }, [master, doorsApi]);

  const canPause = pause?.can() ?? false;
  const togglePause = (scene: PlayScene): void => {
    if (!pause || !canPause) return;
    const on = !pausedRef.current.has(scene.id);
    void pause.set(scene.id, on).then((list) => {
      if (list === null) return say(ms.pauseFailed);
      setPaused(new Set(list));
      say(on ? ms.pausedSaid(scene.name) : ms.resumedSaid(scene.name));
    });
  };

  const sceneOfEl = (e: El): PlayScene | undefined => scenesRef.current.find((s) => centreIn(e, s));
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
        if (p && releases(p, e)) next.delete(e.id);
      }
      return next.size === was.size ? was : next;
    });
  }, [elements]);
  const told = (a: MoveAnswer): void => {
    // Refused: the token is where the room has it, as drawn.
    setPlaced(new Map());
    if (a.startsWith("there:")) {
      // A shown point's far end paused: its scene by the name this window has.
      const id = a.slice("there:".length);
      return say(ms.pausedThere(scenesRef.current.find((x) => x.id === id)?.name ?? ms.pausedThereUnknown));
    }
    say(a === "blocked" ? ms.blocked : a === "paused" ? ms.paused : ms.refused);
  };
  const last = useRef<{ id: string; at: number } | null>(null);
  const queue = useRef<MoveQueue | null>(null);
  queue.current ??= new MoveQueue((a) => told(a));

  /** The room's answer, told the glide too (the lean waits for it). */
  const answer = (id: string, p: Promise<MoveAnswer>): Promise<MoveAnswer> => {
    void p.then(
      (a) => answered(id, a === "ok"),
      () => answered(id, false),
    );
    return p;
  };

  /** The token `id` to (x, y): put into the room (judged there), or, with no
   *  room, onto the board as any edit of the game master's. A master's move
   *  is judged here when `judged` (Jogar, not free), and lands at the pair
   *  of a teleport point it ends on. */
  const send = (id: string, at: (e: El) => { x: number; y: number } | null, judged: boolean): Promise<MoveAnswer> | null => {
    const a = api.current;
    if (!a) return null;
    const all = a.getSceneElementsIncludingDeleted();
    const cur = all.find((e) => e.id === id && !e.isDeleted) as unknown as El | undefined;
    if (!cur || !movable(cur)) return null;
    const scene = sceneOfEl(cur);
    // The pause is the server's to judge; said here at once, nothing sent.
    if (!master && scene && pausedRef.current.has(scene.id)) return answer(id, Promise.resolve("paused"));
    let to = at(cur);
    if (!to || (to.x === cur.x && to.y === cur.y)) return null;
    if (master) {
      const scenes = scenesOf(all as unknown as readonly El[]);
      const from: Rect = [cur.x, cur.y, cur.x + cur.width, cur.y + cur.height];
      const box: Rect = [to.x, to.y, to.x + cur.width, to.y + cur.height];
      // A token in no scene is his to place anywhere.
      if (judged && sceneAt(scenes, from)) {
        const doors = doorsRef.current;
        const j = judgeMove(scenes, from, box, { door: (s, w) => doors.get(doorKey(s, w)), paused: () => false });
        if (j !== "ok") return answer(id, Promise.resolve("blocked"));
      }
      // Only a judged move teleports (a Jogar move under walls): a nudge in
      // Preparar, an Alt-drag or Mover livre sets the token down on the
      // point (the gate of 2026-11-18). Its far end paused: as the server.
      const far = moveFar(judged, scenes, from, box, (s) => pausedRef.current.has(s));
      if (far?.kind === "paused") return answer(id, Promise.resolve<MoveAnswer>(`there:${far.scene}`));
      if (far?.kind === "lands") to = { x: far.rect[0], y: far.rect[1] };
    }
    const dest = to;
    last.current = { id, at: performance.now() };
    const next = newElementWith(cur as never, { x: dest.x, y: dest.y } as never) as unknown as El;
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
    const asked = host.room?.moveToken ? host.room.moveToken(next) : null;
    if (!asked && touched) touched.current = true;
    a.updateScene({ elements: all.map((e) => (e.id === id ? (next as never) : e)), captureUpdate: asked ? CaptureUpdateAction.NEVER : CaptureUpdateAction.IMMEDIATELY });
    return answer(id, asked ?? Promise.resolve<MoveAnswer>("ok"));
  };

  /** Whether the game master's moves in Jogar are judged by the walls now. */
  const judging = (free: boolean): boolean => master && !free && !moveFree.on();
  const moveTo = (id: string, x: number, y: number, free = false): void => queue.current?.push(() => send(id, () => ({ x, y }), judging(free)));
  /** A key press: in Jogar (`play`) judged as a drop, on the board free. */
  const stepWith = (id: string, key: string, shift: boolean, play: boolean): boolean => {
    const a = api.current;
    const cur = a?.getSceneElements().find((e) => e.id === id) as unknown as El | undefined;
    if (!cur) return false;
    const d = stepOf(sceneOfEl(cur)?.grid ?? null, key, shift);
    if (!d) return false;
    queue.current?.push(() => send(id, (e) => ({ x: Math.round((e.x + d[0]) * 100) / 100, y: Math.round((e.y + d[1]) * 100) / 100 }), play && judging(false)));
    return true;
  };
  const step = (id: string, key: string, shift: boolean): boolean => stepWith(id, key, shift, true);

  // The board's keys: one token selected, no field typing; on the board
  // itself or on its token's HUD (a sibling of the board, tokenPanel.tsx:
  // a button reached by Tab keeps the arrows), never in Play, which moves
  // its own selection (playView.tsx). Excalidraw's own nudge never runs.
  const stepRef = useRef(stepWith);
  stepRef.current = stepWith;
  const movableRef = useRef(movable);
  movableRef.current = movable;
  useEffect(() => {
    const el = container?.current;
    if (!el) return;
    const at = el.closest<HTMLElement>(".board-main") ?? el;
    const ours = (t: EventTarget | null): boolean => t instanceof Node && (el.contains(t) || (t instanceof Element && t.closest(".board-token-hud") !== null && t.closest('.board-play, [role="menu"]') === null));
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || !ours(e.target)) return;
      const a = api.current;
      const st = a?.getAppState();
      if (!a || !st || st.editingTextElement || st.newElement) return;
      const ids = Object.keys(st.selectedElementIds).filter((k) => st.selectedElementIds[k]);
      if (ids.length !== 1) return;
      const tok = a.getSceneElements().find((x) => x.id === ids[0]) as unknown as El | undefined;
      if (!tok || !movableRef.current(tok)) return;
      if (stepRef.current(tok.id, e.key, e.shiftKey, false)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    at.addEventListener("keydown", onKey, true);
    return () => at.removeEventListener("keydown", onKey, true);
  }, [api, container]);

  return { ms, paused, canPause, togglePause, said, movable, moveTo, step, placed, lastMoved: () => (last.current && performance.now() - last.current.at < LAST_MS ? last.current.id : null) };
}
