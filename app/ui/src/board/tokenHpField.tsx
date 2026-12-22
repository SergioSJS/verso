// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The number of a token's bar in its HUD (tokenPanel.tsx), written as well
// as stepped (the play test of 2026-12-22: 9 of damage was nine clicks). A
// click on it opens a field: `-9` takes, `+3` gives, `12` sets, Enter does
// it, Esc leaves it as it was; with a number typed, the − and + beside it
// take and give that number (a phone's number keys have no minus).

import { type JSX, type KeyboardEvent, type RefObject, useEffect, useRef } from "react";
import { amountOf } from "./tokenState";

type Props = {
  /** What the field holds; null: closed, the value shown. */
  draft: string | null;
  setDraft: (v: string | null) => void;
  /** The value as read, and its bar's fill, 0 to 1. */
  value: string;
  fill: number;
  /** The field's words: its name, and how to write in it. */
  label: string;
  hint: string;
  apply: (a: { by: number } | { to: number }) => void;
  field: RefObject<HTMLInputElement | null>;
};

export function HpField({ draft, setDraft, value, fill, label, hint, apply, field }: Props): JSX.Element {
  const open = draft !== null;
  const back = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  useEffect(() => {
    if (open) field.current?.focus({ preventScroll: true });
    else if (was.current && document.activeElement === document.body) back.current?.focus({ preventScroll: true });
    was.current = open;
  }, [open, field]);
  if (!open)
    return (
      <button ref={back} type="button" className="board-token-hud-val" aria-label={`${label}: ${value}. ${hint}`} title={hint} onClick={() => setDraft("")} data-testid="board-token-panel-value">
        <span className="vtt-pill-fill" style={{ width: `${Math.round(fill * 100)}%` }} />
        <span className="vtt-pill-num">{value}</span>
      </button>
    );
  const bad = draft.trim() !== "" && !/^[-−–+]$/.test(draft.trim()) && amountOf(draft) === null;
  const key = (e: KeyboardEvent<HTMLInputElement>): void => {
    // A letter, an arrow, Enter or Esc here is the field's, never a move or the board's.
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      setDraft(null);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const a = amountOf(draft);
      if (a) apply(a);
      if (a || draft.trim() === "") setDraft(null);
    }
  };
  return (
    <input
      ref={field}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      spellCheck={false}
      className="board-token-hud-field"
      aria-label={`${label}. ${hint}`}
      aria-invalid={bad || undefined}
      title={hint}
      placeholder={value}
      value={draft}
      maxLength={7}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onKeyDown={key}
      onBlur={(e) => {
        // The − and + beside it read what it holds: only a press elsewhere closes it.
        const to = e.relatedTarget;
        if (to instanceof Element && to.closest('[data-hud="pill"]')) return;
        if (draft.trim() === "") setDraft(null);
      }}
      data-testid="board-token-panel-field"
    />
  );
}
