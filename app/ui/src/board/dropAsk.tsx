// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// "Token ou cartão?" (ADR 0121 P1-6): notes dropped on a scene are asked
// once, for the whole drop, what they become there — a token (the first
// choice, focused), a plain card, or a pin on the scene's map when one lies
// under the drop (ADR 0090's pins stay an option). Esc, Cancelar or a click
// beside the box put nothing on the board. Remembered for that drop only.

import { type JSX, type KeyboardEvent, type Ref, useEffect, useMemo, useRef, useState } from "react";
import { dropAskStrings } from "./dropAskStrings";
import { type IconName } from "../icons";
import { Ico } from "./vttUi";

export type DropChoice = "token" | "card" | "pin";

type Asking = { names: readonly string[]; pinnable: boolean; done: (c: DropChoice | null) => void };

/** The question and the dialog that asks it (null while nothing is asked). */
export function useDropAsk(lang: string): { ask: (names: readonly string[], pinnable: boolean) => Promise<DropChoice | null>; dialog: JSX.Element | null } {
  const [asking, setAsking] = useState<Asking | null>(null);
  const open = useRef<Asking | null>(null);
  const ask = (names: readonly string[], pinnable: boolean): Promise<DropChoice | null> =>
    new Promise((resolve) => {
      // A question still open is answered "nothing" by the new one.
      open.current?.done(null);
      const next: Asking = {
        names,
        pinnable,
        done: (c) => {
          if (open.current !== next) return;
          open.current = null;
          setAsking(null);
          resolve(c);
        },
      };
      open.current = next;
      setAsking(next);
    });
  const dialog = asking ? <DropAskDialog lang={lang} names={asking.names} pinnable={asking.pinnable} onDone={asking.done} /> : null;
  return { ask, dialog };
}

function DropAskDialog({ lang, names, pinnable, onDone }: { lang: string; names: readonly string[]; pinnable: boolean; onDone: (c: DropChoice | null) => void }): JSX.Element {
  const ds = useMemo(() => dropAskStrings(lang), [lang]);
  const box = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const back = useRef<Element | null>(null);
  const board = useRef<HTMLElement | null>(null);
  const chose = useRef(false);
  useEffect(() => {
    back.current = document.activeElement;
    // In Jogar its stage has the keys (⌘Z there is the board's undo).
    const main = box.current?.closest(".board-main, .leaf");
    board.current = main?.querySelector<HTMLElement>(".board-play-stage") ?? main?.querySelector<HTMLElement>(".board-canvas .excalidraw") ?? null;
    first.current?.focus();
    return () => {
      // Answered, the board has the keys: one ⌘Z takes what was put back
      // (the maintainer's test of 2026-11-18: the focus went back to the
      // file tree the note was dragged from, and ⌘Z did nothing there).
      // Cancelled, the focus goes back where it was.
      const was = chose.current && board.current?.isConnected ? board.current : back.current;
      if (was instanceof HTMLElement && was.isConnected && !(chose.current && was.contains(document.activeElement))) was.focus({ preventScroll: true });
    };
  }, []);
  const done = (c: DropChoice | null): void => {
    chose.current = c !== null;
    onDone(c);
  };
  // Tab stays inside the box.
  const key = (e: KeyboardEvent<HTMLDivElement>): void => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      done(null);
      return;
    }
    if (e.key !== "Tab") return;
    const all = Array.from(box.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? []);
    if (all.length === 0) return;
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = e.shiftKey ? (at <= 0 ? all.length - 1 : at - 1) : at === all.length - 1 ? 0 : at + 1;
    e.preventDefault();
    all[next]?.focus();
  };
  // Each choice with the app's icon, as the HUD and the token dialog (the gate of 2026-11-18).
  const choice = (c: DropChoice, icon: IconName, label: string, hint: string, ref?: Ref<HTMLButtonElement>, primary = false): JSX.Element => (
    <button type="button" ref={ref} className={`board-drop-ask-choice${primary ? " primary" : ""}`} onClick={() => done(c)} aria-describedby={`board-drop-ask-${c}-hint`} data-testid={`board-drop-ask-${c}`}>
      <Ico name={icon} />
      <span className="board-drop-ask-words">
        <span>{label}</span>
        <small id={`board-drop-ask-${c}-hint`}>{hint}</small>
      </span>
    </button>
  );
  const title = pinnable ? ds.titlePin : ds.title;
  return (
    <div
      className="board-export board-drop-ask"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) done(null);
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={key}
    >
      <div className="board-export-box board-drop-ask-box" role="dialog" aria-modal="true" aria-labelledby="board-drop-ask-title" aria-describedby="board-drop-ask-lead" ref={box} data-testid="board-drop-ask">
        <h2 id="board-drop-ask-title">{title}</h2>
        <p id="board-drop-ask-lead">{ds.lead(names)}</p>
        <div className="board-drop-ask-choices" role="group" aria-label={title}>
          {choice("token", "user", ds.token, ds.tokenHint, first, true)}
          {choice("card", "note", ds.card, ds.cardHint)}
          {pinnable && choice("pin", "pin", ds.pin, ds.pinHint)}
        </div>
        <div className="board-export-actions">
          <span className="board-export-gap" />
          <button type="button" className="board-drop-ask-cancel" onClick={() => done(null)} data-testid="board-drop-ask-cancel">
            <Ico name="close" />
            {ds.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}
