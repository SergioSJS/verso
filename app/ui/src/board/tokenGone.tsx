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
// is not counted: only a deletion is. A token taken away by an undo (a
// token just dropped, then ⌘Z: the maintainer's test of 2026-11-18 heard
// "Esqueleto 2 saiu do board · Desfazer") was not taken off the board: the
// line says "Desfeito: Esqueleto 2", with no Desfazer (⇧⌘Z redoes).

import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { dropAskStrings } from "./dropAskStrings";
import { type El } from "./model";
import { goneTokens, tokensOf } from "./token";
import { MAC } from "../platform";
import { undoCommandOf } from "../undoKey";

/** How long after an undo (its key, Excalidraw's button) the board's
 *  change is taken as that undo's (ms). */
const UNDO_MS = 1500;
let undoneAt = -Infinity;
let hearing = false;
/** An undo asked of the board, by its key (Jogar's ⌘Z sends the same key to
 *  the board) or by Excalidraw's own button: noted, never stopped. */
function hearUndo(): void {
  if (hearing || typeof document === "undefined") return;
  hearing = true;
  document.addEventListener(
    "keydown",
    (e) => {
      if (undoCommandOf(e, MAC) === "undo") undoneAt = performance.now();
    },
    true,
  );
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.target instanceof Element && e.target.closest('[data-testid="button-undo"]')) undoneAt = performance.now();
    },
    true,
  );
}

/** Whether the change seen now is an undo's: once per undo. */
export function takeUndo(now = performance.now()): boolean {
  if (now - undoneAt > UNDO_MS) return false;
  undoneAt = -Infinity;
  return true;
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
  const [gone, setGone] = useState<{ ids: string[]; names: string[]; undone?: boolean } | null>(null);
  const nameRef = useRef(nameOf);
  nameRef.current = nameOf;
  useEffect(hearUndo, []);
  useEffect(() => {
    const now = new Map(tokensOf(elements).map(({ el }) => [el.id, nameRef.current(el.id)] as const));
    const before = live.current;
    live.current = now;
    if (!before) return;
    const out = goneTokens(before, elements);
    // Tokens taken away just after an undo: that undo's.
    if (out.ids.length > 0 && master) setGone(takeUndo() ? { ...out, undone: true } : out);
    // Put back by other means (⌘Z): the line has nothing left to undo.
    else setGone((was) => (was && was.ids.some((id) => now.has(id)) ? null : was));
  }, [elements, master]);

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
    status(ds.back(g.names));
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
      <span>{gone.undone ? ds.undone(gone.names) : ds.gone(gone.names)}</span>
      {!gone.undone && (
        <>
          <span aria-hidden="true"> · </span>
          <button type="button" onClick={undo} title={ds.undoTitle} data-testid="board-token-gone-undo">
            {ds.undo}
          </button>
        </>
      )}
    </div>
  );
}
