// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table's controls, one look for all of them (ADR 0121 P0; the
// maintainer, 2026-11-17: "cadê ícones?"): an icon and a short word, the
// app's own icon set (`icons.ts`, the 16-unit stroke drawing of every
// toolbar), and only where space forces it an icon alone — then with its
// words as the tooltip and the accessible name. The scene's bar, the play
// view's bar, the token's panel, the fog and walls bars and the door
// buttons all take it.

import { type JSX, type ReactNode, useEffect, useRef } from "react";
import { type IconName, pathOf } from "../icons";

/** An icon of the app's set by name, or a board path (`tools.tsx` ICO). */
export function Ico({ name, d }: { name?: IconName; d?: string }): JSX.Element {
  return (
    <svg className="vtt-ico" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 2.6 : 1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d={name ? pathOf(name) : (d ?? "")} />
    </svg>
  );
}

export type VttButtonProps = {
  /** The app's icon, or a board path. */
  icon?: IconName;
  d?: string;
  label: string;
  title?: string | undefined;
  onClick: () => void;
  pressed?: boolean | undefined;
  /** An icon alone: the words are the tooltip and the accessible name. */
  compact?: boolean;
  danger?: boolean;
  primary?: boolean;
  disabled?: boolean;
  testId?: string;
  children?: ReactNode;
  /** Extra classes (the bar's own). */
  className?: string;
  ariaExpanded?: boolean;
  ariaHaspopup?: boolean;
};

export function VttButton({ icon, d, label, title, onClick, pressed, compact, danger, primary, disabled, testId, children, className, ariaExpanded, ariaHaspopup }: VttButtonProps): JSX.Element {
  const cls = ["vtt-btn", compact ? "is-compact" : "", danger ? "is-danger" : "", primary ? "is-primary" : "", className ?? ""].filter(Boolean).join(" ");
  return (
    <button
      type="button"
      className={cls}
      aria-label={compact ? label : undefined}
      title={title ?? label}
      aria-pressed={pressed === undefined ? undefined : pressed}
      aria-expanded={ariaExpanded}
      aria-haspopup={ariaHaspopup ? "menu" : undefined}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
    >
      {(icon || d) && <Ico {...(icon ? { name: icon } : {})} {...(d ? { d } : {})} />}
      {!compact && <span className="vtt-btn-text">{label}</span>}
      {children}
    </button>
  );
}

/** A stepper as one pill: − value + (a token's bar, its size). */
export function VttStepper({ label, value, less, more, onLess, onMore, fill, lessOff, moreOff, testIds }: { label: string; value: string; less: string; more: string; onLess: () => void; onMore: () => void; fill?: number | null; lessOff?: boolean; moreOff?: boolean; testIds?: { less?: string; more?: string; value?: string } }): JSX.Element {
  return (
    <div className="vtt-pill" role="group" aria-label={`${label}: ${value}`}>
      <span className="vtt-pill-label">{label}</span>
      <button type="button" className="vtt-pill-step" aria-label={less} title={less} disabled={lessOff} onClick={onLess} data-testid={testIds?.less}>
        <Ico name="minus" />
      </button>
      <span className="vtt-pill-value" data-testid={testIds?.value}>
        {fill !== undefined && fill !== null && <span className="vtt-pill-fill" style={{ width: `${Math.round(Math.max(0, Math.min(1, fill)) * 100)}%` }} />}
        <span className="vtt-pill-num">{value}</span>
      </span>
      <button type="button" className="vtt-pill-step" aria-label={more} title={more} disabled={moreOff} onClick={onMore} data-testid={testIds?.more}>
        <Ico name="plus" />
      </button>
    </div>
  );
}

export type VttItem = { id: string; icon?: IconName; d?: string; label: string; title?: string | undefined; run: () => void; pressed?: boolean | undefined; testId?: string; note?: boolean; sep?: boolean };

/** A small menu under its button: items with an icon and their words, a
 *  line of text where an item is only a note. Esc or a press outside
 *  closes it; the focus goes back to the button. */
export function VttMenu({ label, items, open, setOpen, button, testId }: { label: string; items: readonly VttItem[]; open: boolean; setOpen: (v: boolean) => void; button: (toggle: () => void) => JSX.Element; testId?: string }): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const away = (e: PointerEvent): void => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open, setOpen]);
  const close = (): void => {
    setOpen(false);
    box.current?.querySelector<HTMLElement>("button")?.focus();
  };
  return (
    <div
      className="vtt-menu-wrap"
      ref={box}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
    >
      {button(() => setOpen(!open))}
      {open && (
        <div className="vtt-menu" role="menu" aria-label={label} data-testid={testId}>
          {items.map((it) =>
            it.sep ? (
              <hr key={it.id} className="vtt-menu-sep" role="separator" />
            ) : it.note ? (
              <p key={it.id} className="vtt-menu-note" role="presentation">
                {it.label}
              </p>
            ) : (
              <button
                key={it.id}
                type="button"
                role="menuitem"
                className="vtt-menu-item"
                title={it.title ?? it.label}
                aria-pressed={it.pressed}
                data-testid={it.testId}
                onClick={() => {
                  setOpen(false);
                  it.run();
                }}
              >
                {(it.icon || it.d) && <Ico {...(it.icon ? { name: it.icon } : {})} {...(it.d ? { d: it.d } : {})} />}
                <span>{it.label}</span>
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
