// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token taken off the board says so, with a way back (the maintainer's
// test of 2026-11-18: a character's token vanished, by the panel's "Tirar
// do board" or the Delete key, and nothing said it). Whatever deleted it —
// the panel, Delete, a cut, another window of the game master's — the board
// sees a token that was on it turn deleted, and the game master's window
// shows one line, "Ana saiu do board · Desfazer", over the board and over
// Play, for eight seconds (held while the pointer or the focus is on it).
// Desfazer puts the token back, one step of the history. A token that goes
// with the board's file read again (gone from the list, not marked deleted)
// is not counted: only a deletion is. A token that took the stairs to
// another board (a teleport, `farAfter`) did not leave the table: the line
// says "Ana foi para Catacumba", with no Desfazer — put back here it stood
// on both boards, two tokens of one character (the play test of 2026-12-22);
// the way back is a move, on the board it went to. A token taken away by an undo (a
// token just dropped, then ⌘Z: the maintainer's test of 2026-11-18 heard
// "Esqueleto 2 saiu do board · Desfazer") was not taken off the board: the
// line says "Desfeito: Esqueleto 2", with no Desfazer (⇧⌘Z redoes).
// A scene that goes — cut, deleted, a copy taken back — is what the line
// says, and its Desfazer puts back all that went with it: cut, it said "6
// tokens saíram do board", and put back the six alone, with no map, wall or
// fog (the play test of 2026-12-22, `scenesGone`).
// An undo or a redo of the board also says so in the status bar, in place
// of a finished action's line ("Esqueleto virou um token." stayed there
// after "Desfeito: Esqueleto 2"), and that line goes at the next press or
// key (`doneLine.ts`).

import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { putAwayDone, sayDone } from "./doneLine";
import { dropAskStrings } from "./dropAskStrings";
import { type El } from "./model";
import type { Rect } from "./moveJudge";
import { rectOf, tookStairs } from "./stairsTaken";
import { boardName } from "./teleportFar";
import { scenesGone } from "./sceneGone";
import { goneTokens, tokensOf } from "./token";
import { typing } from "./tokenGuard";
import { Ico } from "./vttUi";
import { MAC } from "../platform";
import { undoCommandOf } from "../undoKey";

/** How long after an undo (its key, Excalidraw's button) the board's
 *  change is taken as that undo's (ms). */
const UNDO_MS = 1500;
let undoneAt = -Infinity;
/** An undo or a redo asked (not of a field typed in): its notice is due
 *  when a board changes. */
let noticeAt = -Infinity;
let noticeRedo = false;
let hearing = false;
const MODIFIER = /^(Shift|Control|Alt|Meta|CapsLock|Fn)$/;
const statusBar = (): HTMLElement | null => document.getElementById("status");
/** Whether a key may be a board's undo: not one typed in a field (its own
 *  undo). The board takes it from wherever the focus is; its notice is said
 *  only if a board open here changes just after. */
const onBoard = (t: EventTarget | null): boolean => !typing(t);
/** An undo asked of the board, by its key (Jogar's ⌘Z sends the same key to
 *  the board) or by Excalidraw's own button: noted, never stopped. A redo
 *  too, for its notice. Any other press or key puts a finished action's
 *  line away. */
function hearUndo(): void {
  if (hearing || typeof document === "undefined") return;
  hearing = true;
  document.addEventListener(
    "keydown",
    (e) => {
      const cmd = undoCommandOf(e, MAC);
      if (cmd === "undo") undoneAt = performance.now();
      if (cmd && onBoard(e.target)) {
        noticeAt = performance.now();
        noticeRedo = cmd === "redo";
      }
      if (!MODIFIER.test(e.key)) putAwayDone(statusBar());
    },
    true,
  );
  document.addEventListener(
    "pointerdown",
    (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest('[data-testid="button-undo"]')) {
        undoneAt = performance.now();
        noticeAt = undoneAt;
        noticeRedo = false;
      } else if (t?.closest('[data-testid="button-redo"]')) {
        noticeAt = performance.now();
        noticeRedo = true;
      }
      putAwayDone(statusBar());
    },
    true,
  );
}

/** Whether the board's change seen now is an undo's or a redo's, for its
 *  notice: once per undo or redo. */
export function takeNotice(now = performance.now()): "undo" | "redo" | null {
  if (now - noticeAt > UNDO_MS) return null;
  noticeAt = -Infinity;
  return noticeRedo ? "redo" : "undo";
}

/** What tells one state of the board's elements from the next: a change
 *  raises a version, so twice the versions moves by two or more where a
 *  deletion (or its undoing) moves the flag by one. */
export const stamp = (els: readonly El[]): number => els.reduce((n, e) => n + 2 * (typeof e.version === "number" ? e.version : 0) + (e.isDeleted ? 1 : 0), els.length);

/** An undo was asked a moment ago; asking does not take it (`takeUndo`). */
export const undoing = (now = performance.now()): boolean => now - undoneAt <= UNDO_MS;
/** Whether the change seen now is an undo's: once per undo. */
export function takeUndo(now = performance.now()): boolean {
  if (now - undoneAt > UNDO_MS) return false;
  undoneAt = -Infinity;
  return true;
}

/** The tokens the board's last undo took away itself (`useUndo.ts`): only
 *  these are said "Desfeito" when the board hands them over together with
 *  a removal made just after (its elements come a moment late). */
let undoneIds: Set<string> | null = null;
export function undoneTokens(ids: readonly string[]): void {
  undoneIds = new Set(ids);
}

/** An undo asked that changed nothing (nothing to take back, a move back
 *  refused): no later change is its. */
export function forgetUndo(): void {
  undoneIds = null;
  undoneAt = -Infinity;
  noticeAt = -Infinity;
}

/** How long the line stays, unless the pointer or the focus holds it. */
export const GONE_MS = 8000;

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  elements: readonly El[];
  /** The name this window reads of a token. */
  nameOf: (id: string) => string;
  /** Only the game master's window says it (and may put it back). */
  master: boolean;
  lang: string;
  status: (text: string) => void;
  touched: RefObject<boolean>;
};

export function useTokenGone({ api, elements, nameOf, master, lang, status, touched }: Deps): JSX.Element | null {
  const ds = useMemo(() => dropAskStrings(lang), [lang]);
  const live = useRef<Map<string, string> | null>(null);
  const stamped = useRef<number | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const [gone, setGone] = useState<{ ids: string[]; names: string[]; undone?: boolean; went?: string[]; scene?: boolean } | null>(null);
  /** The board's elements when last looked at. */
  const had = useRef<readonly El[]>([]);
  /** Where each token stood when last looked at. */
  const stood = useRef<Map<string, Rect>>(new Map());
  const nameRef = useRef(nameOf);
  nameRef.current = nameOf;
  useEffect(hearUndo, []);
  useEffect(() => {
    const tokens = tokensOf(elements);
    const now = new Map(tokens.map(({ el }) => [el.id, nameRef.current(el.id)] as const));
    const before = live.current;
    live.current = now;
    const places = stood.current;
    stood.current = new Map(tokens.map(({ el }) => [el.id, rectOf(el)]));
    const prior = stamped.current;
    stamped.current = stamp(elements);
    const last = had.current;
    had.current = elements;
    if (!before) return;
    // The elements changed just after an undo or a redo: its notice, in
    // place of the status bar's line (a finished action's said before).
    const changed = prior !== stamped.current;
    const notice = changed ? takeNotice() : null;
    // The first change after an undo is that undo's, whatever it changed:
    // a token taken away by a later press is not (the audit of 2026-11-19:
    // a removal within 1.5 s of an undo was said "Desfeito").
    const undone = changed && takeUndo();
    const all = goneTokens(before, elements);
    // Which of them the undo took away: those it named (useUndo.ts), else
    // all of them when it is that undo's change.
    const named = changed ? undoneIds : null;
    if (changed) undoneIds = null;
    const byUndo = (id: string): boolean => (named ? named.has(id) : undone);
    const whole = changed && master ? scenesGone(last, elements, lang) : null;
    if (whole) {
      const by = undone || (named !== null && all.ids.length > 0 && all.ids.every(byUndo));
      setGone({ ids: whole.ids, names: whole.names, scene: true, undone: by });
      if (by) sayDone(statusRef.current, ds.undone([ds.scenes(whole.names)]));
      else if (notice) sayDone(statusRef.current, notice === "redo" ? ds.redone : ds.undoneAny);
      return;
    }
    const pick = (keep: (id: string) => boolean) => {
      const at = all.ids.flatMap((id, i) => (keep(id) ? [i] : []));
      return { ids: at.map((i) => all.ids[i]!), names: at.map((i) => all.names[i]!) };
    };
    const theirs = pick((id) => !byUndo(id));
    const its = pick(byUndo);
    // Tokens taken away by something else: the line with its Desfazer;
    // those the undo took away: "Desfeito".
    if (theirs.ids.length > 0 && master) {
      const far = tookStairs(theirs.ids, places, elements);
      const went = [...new Set(far.values())].map((b) => ds.went(pick((id) => far.get(id) === b).names, boardName(b)));
      setGone({ ...pick((id) => !byUndo(id) && !far.has(id)), went });
      if (notice) sayDone(statusRef.current, notice === "redo" ? ds.redone : ds.undoneAny);
      return;
    }
    if (its.ids.length > 0 && master) {
      setGone({ ...its, undone: true });
      sayDone(statusRef.current, ds.undone(its.names));
      return;
    }
    if (notice) sayDone(statusRef.current, notice === "redo" ? ds.redone : ds.undoneAny);
    // Put back by other means (⌘Z): the line has nothing left to undo.
    setGone((was) => (was && was.ids.some((id) => now.has(id)) ? null : was));
  }, [elements, master, ds, lang]);

  const held = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const arm = (): void => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!held.current) setGone(null);
    }, GONE_MS);
  };
  useEffect(() => {
    held.current = false;
    if (gone) arm();
    return () => window.clearTimeout(timer.current);
  }, [gone]);
  const hold = (on: boolean): void => {
    held.current = on;
    if (on) window.clearTimeout(timer.current);
    else arm();
  };

  const undo = (): void => {
    const a = api.current;
    const g = gone;
    setGone(null);
    if (!a || !g) return;
    touched.current = true;
    const ids = new Set(g.ids);
    a.updateScene({
      elements: a.getSceneElementsIncludingDeleted().map((e) => (ids.has(e.id) && e.isDeleted ? newElementWith(e, { isDeleted: false }) : e)),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    sayDone(status, g.scene ? ds.sceneBack(g.names) : ds.back(g.names));
  };

  if (!gone) return null;
  return (
    <div
      className="board-token-gone"
      role="status"
      data-testid="board-token-gone"
      onPointerEnter={() => hold(true)}
      onPointerLeave={() => hold(false)}
      onFocus={() => hold(true)}
      onBlur={() => hold(false)}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <span>{[...(gone.went ?? []), ...(gone.undone ? [ds.undone(gone.scene ? [ds.scenes(gone.names)] : gone.names)] : gone.scene ? [ds.sceneGone(gone.names)] : gone.ids.length > 0 ? [ds.gone(gone.names)] : [])].join(" · ")}</span>
      {!gone.undone && gone.ids.length > 0 && (
        <>
          <span aria-hidden="true"> · </span>
          <button type="button" onClick={undo} title={ds.undoTitle} data-testid="board-token-gone-undo">
            <Ico name="undo" />
            {ds.undo}
          </button>
        </>
      )}
    </div>
  );
}
