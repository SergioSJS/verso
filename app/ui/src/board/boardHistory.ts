// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The board's own history (Excalidraw's), as ⌘Z's one order needs it
// (`undoOrder.ts`): how long its stacks are, its undo and redo run, the
// step a token's drag just recorded taken out of it (the move is the
// window's own, `useUndo.ts`), and its buttons told when this window's own
// moves wait. Excalidraw's API gives only `history.clear`; the rest is its
// App's `history` and `actionManager`, reached once from the board's
// element through React's own link to the component that drew it. Every
// read is checked: nothing found, the board's history runs as before
// (its own keys) and no step is taken out of it.

type HistoryLike = {
  undoStack: unknown[];
  redoStack: unknown[];
  onHistoryChangedEmitter: { trigger: (e: { isUndoStackEmpty: boolean; isRedoStackEmpty: boolean }) => void };
};
type ActionsLike = { actions: Record<string, unknown>; executeAction: (action: unknown, source?: string) => void };
export type BoardApp = { history: HistoryLike; actionManager: ActionsLike };

const isApp = (v: unknown): v is BoardApp => {
  if (typeof v !== "object" || v === null) return false;
  const h = (v as { history?: unknown }).history as Partial<HistoryLike> | undefined;
  const am = (v as { actionManager?: unknown }).actionManager as Partial<ActionsLike> | undefined;
  return !!h && Array.isArray(h.undoStack) && Array.isArray(h.redoStack) && typeof h.onHistoryChangedEmitter?.trigger === "function" && !!am && typeof am.executeAction === "function" && typeof am.actions === "object";
};

const found = new WeakMap<Element, BoardApp>();

/** Excalidraw's App behind the board's element `.excalidraw`, or null. */
export function boardApp(el: Element | null | undefined): BoardApp | null {
  if (!el) return null;
  const kept = found.get(el);
  if (kept) return kept;
  const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
  let f = key ? (el as unknown as Record<string, { return?: unknown; stateNode?: unknown } | undefined>)[key] : undefined;
  for (let i = 0; f && i < 60; i++) {
    if (isApp(f.stateNode)) {
      found.set(el, f.stateNode);
      return f.stateNode;
    }
    f = f.return as typeof f;
  }
  return null;
}

/** Whether a step of the board's history changes elements (one that only
 *  changes the selection is passed over by its undo, and is no step of
 *  ⌘Z's order). */
const changesElements = (d: unknown): boolean => {
  const els = (d as { elements?: { isEmpty?: () => boolean } } | null)?.elements;
  return typeof els?.isEmpty === "function" ? !els.isEmpty() : true;
};

/** How many steps of the board's stacks change elements. */
export const stackLengths = (app: BoardApp): [number, number] => [app.history.undoStack.filter(changesElements).length, app.history.redoStack.filter(changesElements).length];

/** Run the board's own undo or redo (as its key or button would). */
export function runHistory(app: BoardApp, redo: boolean): boolean {
  const action = app.actionManager.actions[redo ? "redo" : "undo"];
  if (!action) return false;
  app.actionManager.executeAction(action, "keyboard");
  return true;
}

/** The step the board recorded last, taken out of its history (a token's
 *  drag, kept as the window's own move). */
export function takeLastStep(app: BoardApp): void {
  app.history.undoStack.pop();
}

/** Nothing of the board's own to redo any more (a move of this window's own
 *  was made after its undo). */
export function endRedo(app: BoardApp): void {
  app.history.redoStack.length = 0;
}

/** The board's undo and redo buttons usable while this window's own moves
 *  wait, though its own history is empty (`own`): told now, and each time
 *  the history tells them. Returns the way to stop. */
export function shareButtons(app: BoardApp, own: () => { undo: boolean; redo: boolean }): { tell: () => void; stop: () => void } {
  const h = app.history;
  const was = h.onHistoryChangedEmitter.trigger;
  const tell = (): void => {
    const o = own();
    was.call(h.onHistoryChangedEmitter, { isUndoStackEmpty: h.undoStack.length === 0 && !o.undo, isRedoStackEmpty: h.redoStack.length === 0 && !o.redo });
  };
  h.onHistoryChangedEmitter.trigger = () => tell();
  return {
    tell,
    stop: () => {
      h.onHistoryChangedEmitter.trigger = was;
    },
  };
}
