// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Hiding what is on a board from the players (ADR 0121 step T5): the
// selection's mark, the game master's "new items hidden" mode (item 6,
// decided 2026-11-16), "show everything hidden", the mark drawn on a hidden
// drawn element, and the right-click menu's item. The pure parts are in
// hidden.ts.

import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { type JSX, type KeyboardEvent, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { canHide, hiddenCount, hiddenData, isHidden, isScene, newBorn, pass, seenFromRoom, withHidden } from "./hidden";
import { hiddenStrings } from "./hiddenStrings";
import { drawnIsSecret } from "./maps";
import { type El, isNode, nodeData, nodeName } from "./model";
import { boardNumbering } from "./token";
import { heardFromRoom, newNumberMemory, numberPass, withOwed } from "./tokenNumbers";
import { type ViewNow } from "./sceneDraw";
import { ICO, ToolButton } from "./tools";
import { type PhoneHidden } from "./phoneVerbs";
import { type BoardHost } from "./types";
import { type Api } from "./view";

type Els = readonly ExcalidrawElement[];

/** The eye struck through with a plus: what is placed from now on is born
 *  hidden. Hidden from the players is the eye struck through everywhere, as
 *  the token's "Esconder" (the polish round of 2026-11-19; a lock was read
 *  as "locked"). */
const NEW_HIDDEN_ICON = `${ICO.eyeOff}M13.5 11.5v4M11.5 13.5h4`;
const asEl = (e: ExcalidrawElement): El => e as unknown as El;

/** Whether this window may hide from the players: at a table, only who runs
 *  it. The server refuses a player's hiding whatever she may edit, and a
 *  button it always refuses is no button; a board of no table is its
 *  writer's. */
export const mayHide = (host: BoardHost): boolean => host.secret !== undefined && (host.tokens?.master() ?? true);

/** The game master's mode and what it does to the scene sent out; and the
 *  numbers his window stores on the tokens it writes (tokenNumbers.ts). */
export function useBorn({ api, host, touched, initial }: { api: RefObject<Api | null>; host: BoardHost; touched: RefObject<boolean>; initial: Els }) {
  const [memory] = useState(() => newBorn(initial as unknown as El[]));
  const [numbers] = useState(newNumberMemory);
  const numberTimer = useRef(0);
  const [kept, setOn] = useState(() => host.newHidden?.() ?? false);
  // The mode is remembered by the device; the seat is asked at each drawing.
  const on = kept && mayHide(host);
  const onRef = useRef(on);
  onRef.current = on;
  const timer = useRef(0);
  const s = useMemo(() => hiddenStrings(host.lang), [host.lang]);

  /** Put the flag on what was born hidden into the board's own scene, once
   *  nothing is under way in it (an element being drawn is Excalidraw's,
   *  held by reference, and is not swapped under it). What went out before
   *  already carried the flag: this is only the window agreeing. */
  const settle = useCallback((): void => {
    timer.current = 0;
    const a = api.current;
    if (!a) return;
    const els = a.getSceneElementsIncludingDeleted();
    if (!els.some((e) => memory.born.has(e.id) && canHide(asEl(e)) && !isHidden(asEl(e)))) return;
    const st = a.getAppState();
    if (st.newElement || st.multiElement || st.editingTextElement || st.resizingElement || st.selectedElementsAreBeingDragged || st.selectedLinearElement?.isEditing) {
      timer.current = window.setTimeout(settle, 200);
      return;
    }
    touched.current = true;
    a.updateScene({
      elements: els.map((e) => (memory.born.has(e.id) && canHide(asEl(e)) && !isHidden(asEl(e)) ? newElementWith(e, { customData: hiddenData(asEl(e), true) } as never) : e)),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }, [api, memory, touched]);
  /** What the tokens are owed (their numbers, hit points of their own)
   *  put on the board's own scene, as `settle` does the flag. */
  const settleNumbers = useCallback((): void => {
    numberTimer.current = 0;
    const a = api.current;
    if (!a) return;
    const els = a.getSceneElementsIncludingDeleted();
    const owed = new Map<string, El>();
    for (const e of els) {
      const p = withOwed(asEl(e), numbers);
      if (p) owed.set(e.id, p);
    }
    if (owed.size === 0) return;
    const st = a.getAppState();
    if (st.newElement || st.multiElement || st.editingTextElement || st.resizingElement || st.selectedElementsAreBeingDragged || st.selectedLinearElement?.isEditing) {
      numberTimer.current = window.setTimeout(settleNumbers, 200);
      return;
    }
    touched.current = true;
    a.updateScene({
      elements: els.map((e) => {
        const p = owed.get(e.id);
        return p ? newElementWith(e, { customData: p.customData } as never) : e;
      }),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }, [api, numbers, touched]);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(numberTimer.current);
    },
    [],
  );

  /** The scene as it goes out (to the room, to the file): what the window
   *  placed while the mode is on is hidden in it — the same update that
   *  first carries it, so no version of it goes out without the flag. With
   *  `user` (a change of the person's own, the board's `edited`), the game
   *  master's window owes the tokens it placed or touched their numbers,
   *  carried the same way (tokenNumbers.ts). */
  const outgoing = useCallback(
    (els: Els, user = false): Els => {
      const numbering = !(host.readOnly?.() ?? false) && (host.tokens ? host.tokens.master() : true);
      const n = numberPass(els as unknown as El[], memory.seen, numbers, boardNumbering(host.path()).own, user && numbering);
      if (n.changed && numberTimer.current === 0) numberTimer.current = window.setTimeout(settleNumbers, 0);
      const { elements, changed } = pass(n.elements, memory, onRef.current, (e) => withHidden(e, true));
      if (changed && timer.current === 0) timer.current = window.setTimeout(settle, 0);
      return elements as unknown as Els;
    },
    [host, memory, numbers, settle, settleNumbers],
  );
  /** Elements the room brought in: seen, never born, never his to number. */
  const fromRoom = useCallback(
    (ids: readonly string[]): void => {
      seenFromRoom(memory, ids);
      heardFromRoom(numbers, ids);
    },
    [memory, numbers],
  );
  const set = useCallback(
    (next: boolean): void => {
      onRef.current = next;
      setOn(next);
      host.rememberNewHidden?.(next);
      host.status(next ? s.newHiddenOn : s.newHiddenOff);
    },
    [host, s],
  );
  return { memory, on, set, outgoing, fromRoom };
}

export type Born = ReturnType<typeof useBorn>;

type Deps = {
  api: RefObject<Api | null>;
  host: BoardHost;
  /** The board may be written here (not read-only, not viewed as a reader). */
  writable: boolean;
  touched: RefObject<boolean>;
  born: Born;
  selected: readonly string[];
  elements: readonly El[];
  watch: (cb: (v: ViewNow) => void) => () => void;
  live: RefObject<ViewNow>;
  ready: boolean;
  phone: boolean;
  container: RefObject<HTMLDivElement | null>;
};

/** The box of a drawn element (a line's, its points'), in the board's units. */
function boxOf(e: El): { x: number; y: number; w: number; h: number } {
  const pts = Array.isArray(e.points) && e.points.length > 0 ? e.points : null;
  if (!pts) return { x: e.x, y: e.y, w: e.width, h: e.height };
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return { x: e.x + x0, y: e.y + y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
}

export function useHiddenUi({ api, host, writable, touched, born, selected, elements, watch, live, ready, phone, container }: Deps) {
  const s = useMemo(() => hiddenStrings(host.lang), [host.lang]);
  const can = writable && mayHide(host);
  const [asking, setAsking] = useState<number | null>(null);
  const marks = useRef<HTMLDivElement>(null);

  const everything = useCallback((): readonly ExcalidrawElement[] => api.current?.getSceneElementsIncludingDeleted() ?? [], [api]);
  /** `on` for each of `targets`, as one step of the history. */
  const apply = useCallback(
    (targets: readonly ExcalidrawElement[], on: boolean): void => {
      const a = api.current;
      if (!a || targets.length === 0) return;
      const ids = new Set(targets.map((e) => e.id));
      touched.current = true;
      if (!on) for (const id of ids) born.memory.born.delete(id);
      a.updateScene({
        elements: everything().map((e) => (ids.has(e.id) ? newElementWith(e, { customData: hiddenData(asEl(e), on) } as never) : e)),
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      const only = targets.length === 1 ? asEl(targets[0]!) : null;
      if (only && isScene(only)) host.status((on ? s.sceneHidden : s.sceneShown)(sceneName(only)));
      else host.status((on ? s.hiddenNow : s.shownNow)(ids.size));
    },
    [api, born.memory, everything, host, s, touched],
  );

  /** What is selected now, read from the board itself (the right-click menu
   *  opens before this component has drawn again). */
  const targets = useCallback((): ExcalidrawElement[] => {
    const ids = api.current?.getAppState().selectedElementIds ?? {};
    return everything().filter((e) => ids[e.id] === true && (canHide(asEl(e)) || isScene(asEl(e))));
  }, [api, everything]);
  const toggleSelection = (): void => {
    const t = targets();
    apply(t, !t.every((e) => isHidden(asEl(e))));
  };
  const hiddenOnes = (): ExcalidrawElement[] => everything().filter((e) => canHide(asEl(e)) && isHidden(asEl(e)));
  const askShowAll = (): void => {
    const n = hiddenOnes().length;
    if (n > 0) setAsking(n);
  };
  const showAll = (): void => {
    setAsking(null);
    apply(hiddenOnes(), false);
    container.current?.querySelector<HTMLElement>(".excalidraw")?.focus({ preventScroll: true });
  };

  const count = useMemo(() => hiddenCount(elements), [elements]);
  const sel = useMemo(() => {
    const ids = new Set(selected);
    return elements.filter((e) => ids.has(e.id) && canHide(e));
  }, [elements, selected]);
  // A single card has its own button (maps tools); the rest of what can be
  // selected, drawn elements and arrows above all, has this one.
  const own = sel.length > 0 && !(sel.length === 1 && sel[0] && isNode(sel[0]));
  const allHidden = sel.length > 0 && sel.every(isHidden);

  // Excalidraw takes Enter and Space on the canvas (to edit, to pan): kept
  // for the button that has the focus, as the search field keeps its keys.
  const keep = (e: KeyboardEvent<HTMLElement>): void => {
    if (e.key === "Enter" || e.key === " ") e.stopPropagation();
  };
  const tools: JSX.Element | null = can ? (
    <span className="board-hidden-tools" onKeyDown={keep}>
      {own && <ToolButton label={s.hide} title={s.hideTitle} onClick={toggleSelection} icon={ICO.eyeOff} pressed={allHidden} testId="board-tool-hide" />}
      {(!phone || born.on) && <ToolButton label={s.newHidden} title={s.newHiddenTitle} onClick={() => born.set(!born.on)} icon={NEW_HIDDEN_ICON} pressed={born.on} testId="board-tool-new-hidden" />}
      {!phone && count > 0 && <ToolButton label={s.showAll} title={s.showAllTitle} onClick={askShowAll} icon={ICO.reader} testId="board-tool-show-hidden" />}
    </span>
  ) : null;

  /** What the phone's ⋯ sheet shows for it (phoneVerbs.ts). */
  const verbs = (): PhoneHidden | undefined => {
    if (!can) return undefined;
    // Counted when the sheet opens, from the board itself.
    const n = hiddenOnes().length;
    return { newItems: { label: s.newHidden, on: born.on, toggle: () => born.set(!born.on) }, showAll: n > 0 ? { label: s.showAll, run: askShowAll } : undefined };
  };

  // The right-click menu (Excalidraw's) gets one more item while something
  // that can be hidden is selected: the same as the button.
  const menuRef = useRef({ can, words: s, toggle: toggleSelection, targets });
  menuRef.current = { can, words: s, toggle: toggleSelection, targets };
  useEffect(() => {
    const c = container.current;
    if (!c) return;
    const put = (): void => {
      const menu = c.querySelector<HTMLElement>(".context-menu");
      const m = menuRef.current;
      if (!menu || !m.can || menu.querySelector("[data-verso-hide]")) return;
      const picked = m.targets();
      if (picked.length === 0) return;
      const hidden = picked.every((e) => isHidden(asEl(e)));
      const li = document.createElement("li");
      li.dataset["versoHide"] = "";
      li.dataset["testid"] = "board-menu-hide";
      const b = document.createElement("button");
      b.type = "button";
      b.className = "context-menu-item" + (hidden ? " checkmark" : "");
      b.setAttribute("role", "menuitemcheckbox");
      b.setAttribute("aria-checked", String(hidden));
      const label = document.createElement("div");
      label.className = "context-menu-item__label";
      label.textContent = hidden ? m.words.menuShow : m.words.menuHide;
      b.append(label);
      b.addEventListener("click", () => {
        menuRef.current.toggle();
        api.current?.updateScene({ appState: { contextMenu: null } as never });
      });
      li.append(b);
      menu.append(li);
    };
    const mo = new MutationObserver(put);
    mo.observe(c, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [container, api]);

  const sceneName = (e: El): string => {
    const n = nodeData(e);
    return n ? nodeName(n, host.strings) : "";
  };
  // The mark on a hidden drawn element, and on a hidden scene's frame: the
  // eye struck through and a dashed outline (not colour alone), and the
  // words for a screen reader.
  const lockedOnes = useMemo(() => (can ? elements.filter((e) => !e.isDeleted && ((isScene(e) && isHidden(e)) || (!isNode(e) && canHide(e) && (isHidden(e) || drawnIsSecret(e) || born.memory.born.has(e.id))))) : []), [can, elements, born.memory]);
  const place = useCallback(
    (v: ViewNow): void => {
      for (const m of Array.from(marks.current?.children ?? []) as HTMLElement[]) {
        const e = lockedOnes.find((x) => x.id === m.dataset["id"]);
        if (!e) continue;
        const b = boxOf(e);
        m.style.transform = `translate(${Math.round((b.x + v.scrollX) * v.zoom)}px, ${Math.round((b.y + v.scrollY) * v.zoom)}px)`;
        m.style.width = `${Math.max(14, Math.round(b.w * v.zoom))}px`;
        m.style.height = `${Math.max(14, Math.round(b.h * v.zoom))}px`;
      }
    },
    [lockedOnes],
  );
  useLayoutEffect(() => {
    if (live.current.width > 0) place(live.current);
  }, [place, live, ready]);
  useEffect(() => watch(place), [watch, place]);

  const layer: JSX.Element | null = ready && can ? (
    <>
      <div className="board-hidden-marks" ref={marks} data-testid="board-hidden-marks">
        {lockedOnes.map((e) => (
          <div key={e.id} className={`board-hidden-mark${isScene(e) || e.type === "frame" ? " is-frame" : ""}`} data-id={e.id} title={s.markTitle}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
<path d="M2 8s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4z" />
              <path d="M3 13 13 3M8 6.2a1.8 1.8 0 0 1 1.8 1.8" />
            </svg>
            <span className="sr-only">{s.mark(isScene(e) ? s.things.scene(sceneName(e)) : e.type === "arrow" || e.type === "line" ? s.things.edge : s.things.drawn)}</span>
          </div>
        ))}
      </div>
      {asking !== null && (
        <div
          className="board-hidden-ask"
          role="alertdialog"
          aria-label={s.showAllAsk(asking)}
          data-testid="board-hidden-ask"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setAsking(null);
              container.current?.querySelector<HTMLElement>(".excalidraw")?.focus({ preventScroll: true });
            }
          }}
        >
          <span>{s.showAllAsk(asking)}</span>
          <button type="button" autoFocus onClick={showAll} data-testid="board-hidden-ask-yes">
            {s.showAllYes}
          </button>
          <button type="button" onClick={() => setAsking(null)} data-testid="board-hidden-ask-no">
            {s.showAllNo}
          </button>
        </div>
      )}
    </>
  ) : null;

  return { tools, verbs, layer };
}
