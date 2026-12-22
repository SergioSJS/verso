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

import { Fragment, type JSX, type MouseEvent as ReactMouse, type ReactNode } from "react";
import { type IconName, type RowIcon, pathOf } from "../icons";

/** An icon of the app's set by name, or a board path (`tools.tsx` ICO). */
export function Ico({ name, d }: { name?: IconName; d?: string }): JSX.Element {
  return (
    <svg className="vtt-ico" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 2.6 : 1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d={name ? pathOf(name) : (d ?? "")} />
    </svg>
  );
}

/** The drawing of a row or a button, whichever way it is given. */
export const RowIco = (p: RowIcon): JSX.Element => (p.icon ? <Ico name={p.icon} /> : <Ico d={p.d} />);
/** That drawing alone, to hand on to another row. */
export const lookOf = (p: RowIcon): RowIcon => (p.icon ? { icon: p.icon } : { d: p.d });

export type VttButtonProps = RowIcon & {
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
      {icon ? <Ico name={icon} /> : <Ico d={d ?? ""} />}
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

type MenuRowProps = RowIcon & {
  label: string;
  title?: string | undefined;
  onClick: (e: ReactMouse<HTMLButtonElement>) => void;
  /** One of a list (a radio) or one that is on or off: the tick is at its end. */
  role?: "menuitem" | "menuitemradio" | "menuitemcheckbox";
  checked?: boolean | undefined;
  pressed?: boolean | undefined;
  /** Destroys: red, and the last of its menu, after a line. */
  danger?: boolean | undefined;
  disabled?: boolean | undefined;
  /** Opens a list in the menu's place. */
  opens?: boolean | undefined;
  group?: string | undefined;
  testId?: string | undefined;
  /** What stands in the icon's place, when it says more than the icon (a mark in its colour). */
  face?: ReactNode;
  /** After its words. */
  children?: ReactNode;
};

/** The line of every menu of the board (ADR 0126): an icon, then a short
 *  word. No other file writes one by hand (`scripts/check-ui-shape.mjs`). */
export function MenuRow(p: MenuRowProps): JSX.Element {
  return (
    <button
      type="button"
      role={p.role ?? "menuitem"}
      className={`vtt-menu-item${p.danger ? " is-danger" : ""}`}
      aria-haspopup={p.opens ? "menu" : undefined}
      aria-checked={p.checked}
      aria-pressed={p.pressed}
      aria-disabled={p.disabled ? true : undefined}
      title={p.title}
      data-testid={p.testId}
      data-group={p.group}
      onClick={p.onClick}
    >
      {p.face ?? <RowIco {...lookOf(p)} />}
      <span>{p.label}</span>
      {p.children}
    </button>
  );
}

/** What a right-click menu of the board offers: one that destroys is given last. */
export type MenuAct = RowIcon & { id: string; label: string; title?: string | undefined; run: () => void; danger?: boolean };

/** Those lines, the one that destroys apart. */
export function MenuActs({ items, testId, onPick }: { items: readonly MenuAct[]; testId: string; onPick: (it: MenuAct) => void }): JSX.Element {
  return (
    <>
      {items.map((it, i) => (
        <Fragment key={it.id}>
          {it.danger && i > 0 && <hr className="vtt-menu-sep" role="separator" />}
          <MenuRow {...lookOf(it)} label={it.label} title={it.title} danger={it.danger} testId={`${testId}-${it.id}`} onClick={() => onPick(it)} />
        </Fragment>
      ))}
    </>
  );
}
