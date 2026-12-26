// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// ⌘Z and ⇧⌘Z (⌃Y off a Mac) on a board, wherever its keys are: on the board
// itself, in Jogar's stage, in a tool's bar (Paredes, Névoa, Teleporte: the
// tool's last act, which is a step of the board's history), and with the
// focus left on the page after a dialog or a tool's "Concluído" (the audit
// of 2026-11-19: ⌘Z did nothing there). One order (`undoOrder.ts`) holds
// the board's steps and this window's own token moves (`useMoves.ts`): the
// newest is taken back, the newest taken back given again. A token dragged
// on the board is a move of the window's own too: its step, snap included,
// leaves the board's history at once (`boardHistory.ts`) and is kept as a
// move, so that an undo never mixes another person's later move into it.
// The board's own undo and redo buttons run the same order, and are usable
// while a move waits to be taken back.

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { type BoardApp, boardApp, endRedo, runHistory, shareButtons, stackLengths, takeLastStep } from "./boardHistory";
import { type El, nodeData } from "./model";
import { type Moves } from "./useMoves";
import { tokenOf } from "./token";
import { forgetUndo, undoneTokens } from "./tokenGone";
import { typing } from "./tokenGuard";
import { type OwnMove, draggedToken } from "./undoOrder";
import { MAC } from "../platform";
import { undoCommandOf } from "../undoKey";

type Inc = Parameters<typeof draggedToken>[0];

type Deps = {
  api: RefObject<ExcalidrawImperativeAPI | null>;
  /** The board's canvas element (`.board-canvas`); none: no keys here. */
  container: RefObject<HTMLDivElement | null> | undefined;
  mv: Moves;
  /** Who runs the scene: a drag of his on the board is free (Preparar). */
  master: boolean;
  /** Whether an undo or a redo is refused now (the board's room out of
   *  reach, roomDown.ts `downNow`, which tells the window). */
  refused?: () => boolean;
};

/** Whether a key is meant for something other than the board's history:
 *  a field that types, a card's own editor, a modal dialog. */
const notOurs = (t: EventTarget | null): boolean => typing(t) || (t instanceof Element && t.closest(".board-card, .cm-editor, [aria-modal='true']") !== null);

export function useUndo({ api, container, mv, master, refused }: Deps): { run: (redo: boolean) => void; can: { undo: boolean; redo: boolean } } {
  const order = mv.order;
  const [can, setCan] = useState({ undo: false, redo: false });
  const appNow = useCallback((): BoardApp | null => boardApp(container?.current?.querySelector(".excalidraw")), [container]);
  const buttons = useRef<{ tell: () => void; stop: () => void } | null>(null);
  const sync = (): BoardApp | null => {
    const app = appNow();
    if (app) {
      const [u, r] = stackLengths(app);
      order.sync(u, r);
    }
    return app;
  };
  const tell = (): void => {
    buttons.current?.tell();
    const a = order.any();
    setCan((was) => (was.undo === a.undo && was.redo === a.redo ? was : a));
  };
  const tellRef = useRef(tell);
  tellRef.current = tell;

  // A move of this window's own taken: the board's redo ends with it.
  mv.changed.current = () => {
    const app = appNow();
    if (app) endRedo(app);
    sync();
    tell();
  };

  const busy = useRef(false);
  const run = (redo: boolean): void => {
    if (busy.current || refused?.()) return;
    const app = sync();
    // One step: a board's, or this window's moves of one press (a group of
    // tokens stepped by the arrows is taken back together).
    const mine = redo ? order.ownRedo() : order.ownUndo();
    const marks = redo ? order.nextRedoGroup((m) => mv.stands(m, true)) : order.nextUndoGroup((m) => mv.stands(m, false));
    const mark = marks[0];
    if (!mark) {
      forgetUndo();
      // Said: the key looked broken where another person had moved the
      // token since, and his step was rightly left alone (2026-12-22).
      const s = mv.ms;
      mv.tell(redo ? (mine ? s.redoMoved : s.redoNone) : mine ? s.undoMoved : s.undoNone);
      return tell();
    }
    if (mark.kind === "x") {
      (redo ? order.redone : order.undone).call(order, mark);
      if (app) {
        // The tokens this undo itself takes away: said "Desfeito", and no
        // other removal that comes with it in one update (tokenGone.tsx).
        const live = (): Set<string> => new Set(api.current?.getSceneElements().filter((e) => tokenOf(nodeData(e as unknown as El))).map((e) => e.id) ?? []);
        const was = live();
        runHistory(app, redo);
        const now = live();
        undoneTokens([...was].filter((id) => !now.has(id)));
      }
      return tell();
    }
    busy.current = true;
    // A move takes no token away: a removal that comes with it is not the undo's.
    undoneTokens([]);
    const moves = marks.filter((m): m is Extract<typeof m, { kind: "m" }> => m.kind === "m");
    // Kept back in the order they were made (the oldest first), whichever came back first.
    // A replay the move queue let go unasked comes back not done, its marks
    // given back here; `busy` ends whatever happens, or ⌘Z and the board's
    // buttons would do nothing for the board's life (review of 2026-12-06).
    void Promise.all(moves.map((m) => mv.replay(m.move, redo).catch(() => false)))
      .then((oks) => {
        if (oks.some((ok) => !ok)) forgetUndo();
        for (let i = moves.length - 1; i >= 0; i--) {
          const m = moves[i]!;
          if (oks[i]) (redo ? order.redone : order.undone).call(order, m);
          else (redo ? order.keptRedo : order.keptUndo).call(order, m);
        }
      })
      .finally(() => {
        busy.current = false;
        tell();
      });
  };
  const runRef = useRef(run);
  runRef.current = run;

  // The board's steps as they are recorded; a token's drag leaves the
  // board's history and is kept as a move of this window's own.
  const [api0, setApi0] = useState<ExcalidrawImperativeAPI | null>(null);
  // The board's API comes a moment after the first render: waited for.
  useEffect(() => {
    if (api0 || !container) return;
    let n = 0;
    const look = (): void => {
      if (api.current) setApi0(api.current);
      else if (n++ < 100) t = window.setTimeout(look, 50);
    };
    let t = window.setTimeout(look, 0);
    return () => window.clearTimeout(t);
  }, [api, api0, container]);
  useEffect(() => {
    const a = api0;
    if (!a || !container) return;
    const off = a.onIncrement((inc) => {
      if (inc.type !== "durable") return;
      const app = appNow();
      if (!app) return;
      const ids = Object.keys((inc as unknown as Inc).delta?.elements?.updated ?? {});
      const el = ids.length === 1 ? (a.getSceneElements().find((e) => e.id === ids[0]) as unknown as El | undefined) : undefined;
      const d = el ? draggedToken(inc as unknown as Inc, { x: el.x, y: el.y }) : null;
      if (d && el && tokenOf(nodeData(el)) && mv.movable(el) && (d.from.x !== d.to.x || d.from.y !== d.to.y)) {
        takeLastStep(app);
        const move: OwnMove = { id: d.id, from: d.from, to: d.to, via: null, judged: !master };
        sync();
        order.own(move);
      } else sync();
      tellRef.current();
    });
    return off;
    // The order and the moves are this board's for its life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api0, container, master, appNow]);

  // The board's buttons share the order's state.
  useEffect(() => {
    let stop = (): void => {};
    const t = window.setTimeout(() => {
      const app = appNow();
      if (!app) return;
      buttons.current = shareButtons(app, () => ({ undo: order.ownUndo(), redo: order.ownRedo() }));
      stop = buttons.current.stop;
      sync();
      tellRef.current();
    }, 0);
    return () => {
      window.clearTimeout(t);
      stop();
      buttons.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appNow, api0]);

  // The keys and the buttons: on the board, its tools and Jogar (all under
  // the board's root), and on the page's body when this board is in front.
  useEffect(() => {
    const root = container?.current?.closest<HTMLElement>(".board-root");
    if (!root) return;
    const onKey = (e: KeyboardEvent): void => {
      const cmd = undoCommandOf(e, MAC);
      if (!cmd || e.defaultPrevented || notOurs(e.target)) return;
      // The board's history out of reach: its own keys run it, as before;
      // only this window's own moves are taken here.
      if (!appNow() && !(cmd === "redo" ? order.ownRedo() : order.ownUndo())) return;
      e.preventDefault();
      e.stopPropagation();
      runRef.current(cmd === "redo");
    };
    const onClick = (e: MouseEvent): void => {
      const b = e.target instanceof Element ? e.target.closest('[data-testid="button-undo"], [data-testid="button-redo"]') : null;
      if (!b || !root.contains(b)) return;
      e.preventDefault();
      e.stopPropagation();
      runRef.current(b.getAttribute("data-testid") === "button-redo");
    };
    // The focus left on the page (a dialog closed, a tool's "Concluído"):
    // the board in front answers.
    const onBody = (e: KeyboardEvent): void => {
      const cmd = undoCommandOf(e, MAC);
      if (!cmd || e.defaultPrevented || e.target !== document.body) return;
      if (!root.isConnected || root.offsetParent === null) return;
      const pane = root.closest(".pane");
      if (pane && !pane.classList.contains("focused") && document.querySelectorAll(".pane").length > 1) return;
      e.preventDefault();
      runRef.current(cmd === "redo");
    };
    root.addEventListener("keydown", onKey, true);
    root.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onBody);
    return () => {
      root.removeEventListener("keydown", onKey, true);
      root.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onBody);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [container, appNow]);

  return { run, can };
}
