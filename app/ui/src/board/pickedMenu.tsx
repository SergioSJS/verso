// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The menu of what an editor has picked on the map: a teleport point, a
// light, a sound source, a wall, a door, several walls (ADR 0121, the
// round of 2026-12-22). A narrow column, one thing on each line, as the
// board's right-click menu: its name and what it is on top, its fields and
// switches, and what removes it apart, last and red. It stood as a strip of
// buttons that grew sideways and wrapped over the tokens; every editor's
// menu is this one, never its own.

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { type JSX, type MouseEvent, type ReactNode, type RefObject, useEffect, useRef } from "react";
import { type RowIcon } from "../icons";
import { balloonRoom } from "./editBar";
import { type Rect, type Side, UPRIGHT, around, placeBeside } from "./pickedPlace";
import { tokensOf } from "./token";
import { RowIco, lookOf } from "./vttUi";

type MenuProps = {
  refEl: RefObject<HTMLDivElement | null>;
  /** What it is ("Porta"), and a line on it ("ida e volta com Torre"). */
  name: string;
  nameTestId?: string;
  line?: string | undefined;
  /** What a screen reader hears of the whole. */
  label: string;
  testId: string;
  picked?: string;
  count?: number;
  /** Esc: lets it go. */
  onLetGo: () => void;
  children: ReactNode;
};

export function PickedMenu({ refEl, name, nameTestId, line, label, testId, picked, count, onLetGo, children }: MenuProps): JSX.Element {
  // The tap that picks a thing opens its menu under the same finger when no
  // side has room (a phone): the click that ends that tap is not a line's.
  // It opened the light's colours (2026-12-22).
  const inside = useRef(false);
  useEffect(() => {
    const down = (e: PointerEvent): void => {
      inside.current = e.target instanceof Element && e.target.closest(".board-picked") !== null;
    };
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, []);
  const own = (e: MouseEvent): void => {
    // `detail` 0: a key's press, or a screen reader's.
    if (inside.current || e.detail === 0) return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div
      ref={refEl}
      className="board-picked"
      role="group"
      aria-label={label}
      data-testid={testId}
      data-picked={picked}
      data-count={count}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onMouseDownCapture={own}
      onClickCapture={own}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          return onLetGo();
        }
        // The arrows go from line to line, as in the right-click menu; a
        // number, a volume and a list keep them.
        const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        const from = e.target as HTMLElement;
        if (!by || !from.matches('button, input[type="checkbox"]')) return;
        e.preventDefault();
        const all = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input, select"));
        all[(all.indexOf(from) + by + all.length) % all.length]?.focus();
      }}
    >
      <div className="board-picked-head">
        <span className="board-picked-name" data-testid={nameTestId}>
          {name}
        </span>
        {line ? <span className="board-picked-line">{line}</span> : null}
      </div>
      {children}
    </div>
  );
}

const Look = (p: RowIcon): JSX.Element => (
  <span className="board-picked-ico">
    <RowIco {...lookOf(p)} />
  </span>
);

/** A line that does something; `pressed` for one that stays on. */
export function PickedButton({ label, name, title, pressed, danger, disabled, onClick, testId, ...look }: RowIcon & { label: string; /** What a screen reader hears, when it says more. */ name?: string; title?: string; pressed?: boolean; danger?: boolean; disabled?: boolean; onClick: () => void; testId: string }): JSX.Element {
  return (
    <button type="button" className={`board-picked-row${danger ? " is-danger" : ""}`} aria-label={name} aria-pressed={pressed} title={title} disabled={disabled} onClick={onClick} data-testid={testId}>
      <Look {...look} />
      <span className="board-picked-word">{label}</span>
    </button>
  );
}

/** A line that is on or off: its box at the end. */
export function PickedCheck({ label, title, checked, onChange, testId, ...look }: RowIcon & { label: string; title?: string; checked: boolean; onChange: (on: boolean) => void; testId: string }): JSX.Element {
  return (
    <label className="board-picked-row" title={title}>
      <Look {...look} />
      <span className="board-picked-word">{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid={testId} />
    </label>
  );
}

/** A line with a value: its words, then the field at the end. Words and
 *  field that do not fit on one line make two, the field under the words:
 *  the words are never squeezed into a narrow column. */
export function PickedField({ label, title, unit, children, ...look }: RowIcon & { label: string; title?: string; unit?: string | undefined; children: ReactNode }): JSX.Element {
  return (
    <label className="board-picked-row is-field" title={title}>
      <span className="board-picked-lead">
        <Look {...look} />
        <span className="board-picked-word">{label}</span>
      </span>
      <span className="board-picked-value">
        {children}
        {unit ? <span className="board-picked-unit">{unit}</span> : null}
      </span>
    </label>
  );
}

/** What empties a line's value, beside it. */
export const PickedClear = ({ label, onClick, testId }: { label: string; onClick: () => void; testId: string }): JSX.Element => (
  <button type="button" className="board-picked-clear" aria-label={label} title={label} onClick={onClick} data-testid={testId}>
    <RowIco {...lookOf({ icon: "close" })} />
  </button>
);

export const PickedNote = ({ children, testId }: { children: ReactNode; testId?: string }): JSX.Element => (
  <p className="board-picked-note" data-testid={testId}>
    {children}
  </p>
);

export const PickedSep = (): JSX.Element => <hr className="board-picked-sep" />;

/** Puts the menu beside `at` (the board's own units; `grow` pixels round
 *  it, an icon's), inside its layer. A token that stands on it counts as
 *  part of it: the menu goes beside the token. */
export function placePicked(menu: HTMLElement | null, layer: HTMLElement | null, api: ExcalidrawImperativeAPI | null, at: Rect | null, grow = 0, sides: readonly Side[] = UPRIGHT): void {
  if (!menu || !layer || !api || !at) return;
  const st = api.getAppState();
  const z = st.zoom.value;
  const px = (r: Rect): Rect => ({ x: (r.x + st.scrollX) * z, y: (r.y + st.scrollY) * z, w: r.w * z, h: r.h * z });
  const own = px(at);
  let thing: Rect = { x: own.x - grow, y: own.y - grow, w: own.w + 2 * grow, h: own.h + 2 * grow };
  const mid = { x: at.x + at.w / 2, y: at.y + at.h / 2 };
  const others: Rect[] = [];
  for (const { el } of tokensOf(api.getSceneElements())) {
    const box = { x: el.x, y: el.y, w: el.width, h: el.height };
    const on = at.w === 0 && at.h === 0 && mid.x >= box.x && mid.x <= box.x + box.w && mid.y >= box.y && mid.y <= box.y + box.h;
    if (on) thing = around(thing, px(box));
    else others.push(px(box));
  }
  const room = balloonRoom(layer);
  // The line of what to do now, at a desktop's foot: not covered either.
  const line = layer.querySelector(".board-edit-foot")?.getBoundingClientRect();
  if (line && line.height > 0) {
    const l = layer.getBoundingClientRect();
    others.push({ x: line.left - l.left, y: line.top - l.top, w: line.width, h: line.height });
  }
  // A short window (a phone lying down): the menu scrolls inside itself.
  const most = `${Math.max(120, Math.floor(room.hi - room.lo))}px`;
  if (menu.style.maxHeight !== most) menu.style.maxHeight = most;
  const p = placeBeside({ w: menu.offsetWidth, h: menu.offsetHeight }, room, thing, others, sides);
  menu.dataset["side"] = p.side;
  menu.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
}
