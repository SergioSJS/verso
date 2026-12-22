// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The bar of the board's scene editors (the walls and doors, ADR 0121
// item 7; the fog, item 8), redesigned on 2026-11-17 at the maintainer's
// request: a thin bar docked under the board's toolbar — the tool's name,
// its modes as one segmented control, a plain count, a "⋯" for the rare
// actions, "Done" — with one line under it that says what to do now and
// offers only what applies now (a button that would do nothing is not
// shown). On a narrow board (a phone) the same bar, in the same order, is a
// sheet at the foot. What belongs to a picked piece is the editor's own
// menu beside it (`pickedMenu.tsx`), never this bar.

import { type JSX, type KeyboardEvent as ReactKey, type ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BoardIcon } from "./tools";
import { Ico } from "./vttUi";
import { type IconName } from "../icons";
import { Railed } from "./railState";
import { SubBtn, SubGroup, SubPop, SubRail } from "./subRail";

/** The bar's icons (16 × 16 strokes, as `ICO` in `tools.tsx`). */
export const EDIT_ICO = {
  /** Draw walls: a line of joined points. */
  draw: "M2.5 12.5 6.5 5.5l3.5 5 3.5-7",
  /** A half wall: the walls' brick wall, its lower two courses (a low wall). */
  half: "M2.5 7.5h11v5h-11zM2.5 10h11M6.5 7.5V10M10 10v2.5",
  /** A door in its frame, its handle. */
  door: "M4 13.5V2.5h8v11M2.5 13.5h11M10 8h.01",
  /** Select: the pointer. */
  select: "M4.5 2.5v10l2.8-2.6 1.9 3.9 1.6-.8-1.9-3.8h3.6z",
  /** Open and shut: a door ajar. */
  toggle: "M3.5 13.5V2.5h9v11M2 13.5h12M3.5 2.5l5 1.8v10.4l-5-1.2",
  rect: "M2.5 4h11v8h-11z",
  poly: "M3 12.5 2.5 6.5 7.5 2.5l6 3-1.5 7z",
  brush: "M13.5 2.5 8.2 7.8M8.2 7.8a2 2 0 0 0-2.8 0c-1.2 1.2-.6 3-2.9 5.7 2.7 0 4.8-.6 5.7-1.6a2 2 0 0 0 0-2.8z",
  cells: "M2.5 2.5h11v11h-11zM2.5 6.2h11M2.5 9.8h11M6.2 2.5v11M9.8 2.5v11",
};

export type SegItem<T extends string> = {
  id: T;
  /** The visible word, and the button's name. */
  label: string;
  /** What it does, as a tip. */
  title: string;
  icon?: string;
  /** A small square of colour before the word (decorative; the word says it). */
  swatch?: "dark" | "light";
  testId: string;
};

/** One choice of a few, lit: a radio group (one tab stop; arrows move and
 *  choose), in the clothes of the window's own segmented control (`.modes`). */
export function Segmented<T extends string>({ label, items, value, onPick, className = "" }: { label: string; items: readonly SegItem<T>[]; value: T; onPick: (id: T) => void; className?: string }): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  // On the rail: icons in the sub-rail, the one chosen pressed (ADR 0124 item 4).
  if (useContext(Railed))
    return (
      <SubGroup label={label}>
        {items.map((it) => (
          <SubBtn
            key={it.id}
            id={it.testId}
            label={it.label}
            title={it.title}
            pressed={value === it.id}
            d={it.icon}
            glyph={it.swatch ? <span className={`board-edit-swatch is-${it.swatch}`} aria-hidden="true" /> : undefined}
            run={() => onPick(it.id)}
            testId={it.testId}
          />
        ))}
      </SubGroup>
    );
  const onKey = (e: ReactKey<HTMLButtonElement>, i: number): void => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const next = items[(i + step + items.length) % items.length];
    if (!next) return;
    onPick(next.id);
    box.current?.querySelector<HTMLButtonElement>(`[data-seg="${next.id}"]`)?.focus();
  };
  return (
    <div className={`modes board-edit-seg ${className}`} role="radiogroup" aria-label={label} ref={box}>
      {items.map((it, i) => (
        <button
          key={it.id}
          type="button"
          role="radio"
          aria-checked={value === it.id}
          aria-label={it.label}
          tabIndex={value === it.id ? 0 : -1}
          title={it.title}
          data-seg={it.id}
          data-testid={it.testId}
          onClick={() => onPick(it.id)}
          onKeyDown={(e) => onKey(e, i)}
        >
          {it.icon && (
            <span className="icon">
              <BoardIcon d={it.icon} />
            </span>
          )}
          {it.swatch && <span className={`board-edit-swatch is-${it.swatch}`} aria-hidden="true" />}
          <span className="board-edit-word">{it.label}</span>
        </button>
      ))}
    </div>
  );
}

export type MoreItem = { label: string; title?: string; run: () => void; testId: string } | { note: string; testId?: string };

/** "⋯": the rare actions, in a menu. Nothing to offer, no button. */
export function MoreMenu({ label, items, testId }: { label: string; items: readonly MoreItem[]; testId: string }): JSX.Element | null {
  const railed = useContext(Railed);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const acts = items.filter((i) => "run" in i);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const away = (e: PointerEvent): void => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open]);
  if (acts.length === 0) return null;
  if (railed)
    return (
      <SubPop id={testId} label={label} icon="more" testId={testId} popTestId={`${testId}-menu`} menu>
        {(close) =>
          items.map((it, i) =>
            "run" in it ? (
              <button
                key={it.testId}
                type="button"
                role="menuitem"
                className="board-sub-menuitem"
                title={it.title}
                data-testid={it.testId}
                onClick={() => {
                  close();
                  it.run();
                }}
              >
                {it.label}
              </button>
            ) : (
              <p key={`note-${i}`} className="board-edit-note" data-testid={it.testId}>
                {it.note}
              </p>
            ),
          )
        }
      </SubPop>
    );
  const close = (): void => {
    setOpen(false);
    trigger.current?.focus();
  };
  const onKey = (e: ReactKey<HTMLDivElement>): void => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = Array.from(box.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(at + step + all.length) % all.length]?.focus();
  };
  return (
    <div className="board-edit-more" ref={box} onKeyDown={onKey}>
      <button ref={trigger} type="button" className="board-edit-btn board-edit-dots" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} data-testid={testId} onClick={() => setOpen((o) => !o)}>
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div className="board-edit-menu" role="menu" aria-label={label}>
          {items.map((it, i) =>
            "run" in it ? (
              <button
                key={it.testId}
                type="button"
                role="menuitem"
                title={it.title}
                data-testid={it.testId}
                onClick={() => {
                  setOpen(false);
                  trigger.current?.focus();
                  it.run();
                }}
              >
                {it.label}
              </button>
            ) : (
              <p key={`note-${i}`} className="board-edit-note" data-testid={it.testId}>
                {it.note}
              </p>
            ),
          )}
        </div>
      )}
    </div>
  );
}

export type Chip = {
  label: string;
  title?: string;
  run: () => void;
  testId: string;
  icon?: IconName;
  disabled?: boolean;
  /** On the rail, a tool of the sub-rail (an icon) rather than a chip of
   *  the line at the foot: the ruler's two, always there. */
  tool?: boolean;
};

type BarProps = {
  /** The tool's icon and name, at the bar's start. */
  icon: string;
  title: string;
  /** The name inside `title` that must stay when the bar is short ("Vendo
   *  como" a token, on a phone: whose view matters more than the count):
   *  the words before it give way first, it is shortened last. */
  who?: string | undefined;
  /** The modes and the tool's own controls, in order. */
  children: ReactNode;
  /** A plain count ("37 walls, 5 doors"). */
  count: string;
  countTestId: string;
  /** A short status after the count (an upload's progress). */
  status?: string;
  more: JSX.Element | null;
  doneLabel: string;
  doneTestId: string;
  onDone: () => void;
  /** What to do now, one line, and what applies now. */
  hint: string;
  chips: readonly Chip[];
  /** Asked under the bar, in the hint's place (a question with its answers). */
  ask?: JSX.Element | null;
};

/** The bar and its line. Its pointer and keys are its own: the editor's
 *  layer under it does not paint or move for them. */
export function EditBar({ icon, title, who, children, count, countTestId, status, more, doneLabel, doneTestId, onDone, hint, chips, ask }: BarProps): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  // On the mode rail (ADR 0124 item 4) the bar is the mode's sub-column,
  // beside the rail, with no Concluir (leaving a mode is choosing another);
  // its line of what to do now stays at the foot of the board.
  const railed = useContext(Railed);
  // Docked under the board's own toolbar, wherever it ends.
  useLayoutEffect(() => {
    const el = box.current;
    const root = el?.closest(".excalidraw");
    if (!el || !root || railed) return;
    const place = (): void => {
      // The tools' island itself: the top row's left column grows with
      // Excalidraw's shape properties while something is selected.
      const bar = root.querySelector(".App-menu_top .App-toolbar") ?? root.querySelector(".App-menu_top .shapes-section");
      const top = bar ? bar.getBoundingClientRect().bottom - root.getBoundingClientRect().top : 0;
      if (top > 0) el.style.setProperty("--edit-top", `${Math.round(top + 6)}px`);
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [railed]);
  const line = ask ?? (
    <div className="board-edit-hint">
      <span className="board-edit-count is-phone">
        {count}
      </span>
      <span className="board-edit-hint-text" key={hint}>{hint}</span>
      {chips.map((c) => (
        <button key={c.testId} type="button" className={`board-edit-chip${c.icon ? " has-icon" : ""}`} title={c.title} onClick={c.run} disabled={c.disabled} data-testid={c.testId}>
          {c.icon && <Ico name={c.icon} />}
          {c.label}
        </button>
      ))}
    </div>
  );
  if (railed) {
    // The foot's line keeps what applies now; the rail's own tools are icons.
    const line = ask ?? (
      <div className="board-edit-hint">
        <span className="board-edit-count is-phone">{count}</span>
        {status ? (
          <span className="board-edit-status" data-testid="board-edit-status">
            {status}
          </span>
        ) : null}
        <span className="board-edit-hint-text" key={hint}>{hint}</span>
        {chips
          .filter((c) => !c.tool)
          .map((c) => (
            <button key={c.testId} type="button" className={`board-edit-chip${c.icon ? " has-icon" : ""}`} title={c.title} onClick={c.run} disabled={c.disabled} data-testid={c.testId}>
              {c.icon && <Ico name={c.icon} />}
              {c.label}
            </button>
          ))}
      </div>
    );
    return (
      <>
        <SubRail label={title} count={count} countTestId={countTestId} lang={railed.lang}>
          {children}
          {chips
            .filter((c) => c.tool)
            .map((c) => (
              <SubBtn key={c.testId} id={c.testId} label={c.label} title={c.title} icon={c.icon} run={c.run} disabled={c.disabled} testId={c.testId} />
            ))}
          {more}
        </SubRail>
        <div className="board-edit-foot" onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {line}
        </div>
      </>
    );
  }
  return (
    <div className="board-edit" ref={box} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <div className="board-edit-bar">
        <span className="board-edit-title">
          <span className="icon">
            <BoardIcon d={icon} />
          </span>
          {who && title.endsWith(who) ? (
            <span className="board-edit-name has-who" title={title}>
              <span className="board-edit-lead">{title.slice(0, title.length - who.length)}</span>
              <span className="board-edit-who" data-testid="board-edit-who">
                {who}
              </span>
            </span>
          ) : (
            <span className="board-edit-name">{title}</span>
          )}
        </span>
        {children}
        <span className="board-edit-count" data-testid={countTestId}>
          {count}
        </span>
        {status ? (
          <span className="board-edit-status" data-testid="board-edit-status">
            {status}
          </span>
        ) : null}
        {more}
        <button type="button" className="board-edit-btn board-edit-done" onClick={onDone} data-testid={doneTestId}>
          <Ico name="check" />
          {doneLabel}
        </button>
      </div>
      {line}
    </div>
  );
}

/** A switch of the tool's (a teleport's one way, its points shown): a
 *  button with its word on the bar, an icon toggle on the rail. */
export function EditToggle({ label, title, icon, d, pressed, onClick, testId, className = "" }: { label: string; title: string; icon?: IconName | undefined; d?: string | undefined; pressed: boolean; onClick: () => void; testId: string; className?: string }): JSX.Element {
  if (useContext(Railed)) return <SubBtn id={testId} label={label} title={title} icon={icon} d={d} pressed={pressed} toggle run={onClick} testId={testId} />;
  return (
    <button type="button" className={`board-edit-btn ${className}`} aria-pressed={pressed} title={title} onClick={onClick} data-testid={testId}>
      <Ico {...(icon ? { name: icon } : {})} {...(d ? { d } : {})} />
      <span className="board-edit-word">{label}</span>
    </button>
  );
}

/** A size (the brush's): a slider on the bar; on the rail an icon (a dot
 *  as big as the size) whose pop-out holds the slider. */
export function EditRange({ label, value, min, max, step, onChange, testId }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; testId: string }): JSX.Element {
  const input = (
    <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} data-testid={testId} />
  );
  if (!useContext(Railed))
    return (
      <label className="board-edit-size" title={label}>
        {input}
      </label>
    );
  // The dot: 4 px for the least, 14 px for the most.
  const dot = Math.round(4 + (10 * (value - min)) / Math.max(1, max - min));
  return (
    <SubPop id={`${testId}-pop`} label={label} title={String(value)} testId={`${testId}-open`} popTestId={`${testId}-pop`} glyph={<span className="board-sub-dot" style={{ width: dot, height: dot }} aria-hidden="true" />}>
      {() => (
        <label className="board-edit-size board-sub-size">
          <span>{label}</span>
          {input}
          <output className="board-sub-value">{value}</output>
        </label>
      )}
    </SubPop>
  );
}

/** One of a few named things (the scene a tool works on): a select on the
 *  bar; on the rail an icon whose pop-out lists them. */
export function EditChoice({ label, value, options, onPick, testId, d }: { label: string; value: string; options: readonly { id: string; name: string }[]; onPick: (id: string) => void; testId: string; d: string }): JSX.Element {
  if (!useContext(Railed))
    return (
      <select className="board-edit-select" value={value} onChange={(e) => onPick(e.target.value)} aria-label={label} data-testid={testId}>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    );
  const now = options.find((o) => o.id === value)?.name;
  return (
    <SubPop id={testId} label={label} title={now} testId={testId} popTestId={`${testId}-menu`} d={d} menu>
      {(close) =>
        options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="menuitemradio"
            aria-checked={o.id === value}
            className="board-sub-menuitem"
            data-testid={`${testId}-${o.id}`}
            onClick={() => {
              close();
              onPick(o.id);
            }}
          >
            {o.name}
          </button>
        ))
      }
    </SubPop>
  );
}

/** Where an editor's menu (a picked wall's, a teleport point's) may
 *  stand inside its layer `r`: never over the bar, the sub-rail and its
 *  rail, nor the foot's line on a phone. */
export function balloonRoom(r: HTMLElement): { lo: number; hi: number; left: number; right: number } {
  const rr = r.getBoundingClientRect();
  const W = r.clientWidth;
  const H = r.clientHeight;
  const sub = r.querySelector<HTMLElement>(".board-sub");
  if (sub) {
    const s = sub.getBoundingClientRect();
    // A phone's row at the foot: above it, and above the line of what to do
    // now, which lies over the map there. A column beside the rail: left of it.
    if (!sub.dataset["flat"]) return { lo: 8, hi: H - 8, left: 8, right: s.left - rr.left - 8 };
    const line = r.querySelector(".board-edit-foot")?.getBoundingClientRect();
    const top = line && line.height > 0 ? Math.min(s.top, line.top) : s.top;
    return { lo: 8, hi: top - rr.top - 8, left: 8, right: W - 8 };
  }
  const bar = r.querySelector(".board-edit")?.getBoundingClientRect();
  // The bar at the top (a desktop) or at the foot (a sheet, on a phone).
  const sheet = bar ? bar.top - rr.top > H / 2 : false;
  return { lo: bar && !sheet ? bar.bottom - rr.top + 8 : 8, hi: bar && sheet ? bar.top - rr.top - 8 : H - 8, left: 8, right: W - 8 };
}
