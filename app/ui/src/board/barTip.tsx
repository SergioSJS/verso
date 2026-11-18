// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table bar's tooltip (the maintainer, 2026-11-18: icons "com hover
// rápido mostrando o que é"): the button's name, and a line of what it
// does, under it after 200 ms of a mouse resting on it — at once when the
// keyboard brings the focus there. One per bar, drawn on the page's top
// layer (never cut by the bar, never widening it), kept inside the
// window. Esc, a press or leaving puts it away (WCAG 1.4.13). The
// browser's own `title` is not used: it comes after a second and would
// say the name twice; the button's name is its `aria-label`, and while the
// tip is shown the line is its description.

import { type FocusEvent, type JSX, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** How long a mouse rests before the tip shows (ms). */
export const TIP_MS = 200;

type Tip = { id: string; label: string; desc?: string | undefined; state?: string | undefined; x: number; y: number; up: boolean };

export type TipProps = {
  onPointerEnter: (e: PointerEvent<HTMLElement>) => void;
  onPointerLeave: () => void;
  onPointerDown: () => void;
  onFocus: (e: FocusEvent<HTMLElement>) => void;
  onBlur: () => void;
  "aria-describedby"?: string;
};

let seq = 0;

export function useBarTip(): { bind: (key: string, label: string, desc?: string, state?: string) => TipProps; tip: JSX.Element | null } {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef(0);
  const id = useRef(`bar-tip-${++seq}`);
  const hide = useCallback((): void => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    setTip(null);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!tip) return;
    const esc = (e: KeyboardEvent): void => {
      if (e.key === "Escape") hide();
    };
    document.addEventListener("keydown", esc, true);
    return () => document.removeEventListener("keydown", esc, true);
  }, [tip, hide]);
  const show = (el: HTMLElement, key: string, label: string, desc?: string, state?: string): void => {
    const r = el.getBoundingClientRect();
    // Under the button, or over it when the window's foot is too near.
    const up = r.bottom + 72 > window.innerHeight;
    setTip({ id: key, label, desc, state, x: r.left + r.width / 2, y: up ? r.top - 6 : r.bottom + 6, up });
  };
  const bind = (key: string, label: string, desc?: string, state?: string): TipProps => ({
    onPointerEnter: (e) => {
      if (e.pointerType === "touch") return;
      const el = e.currentTarget;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => show(el, key, label, desc, state), TIP_MS);
    },
    onPointerLeave: hide,
    onPointerDown: hide,
    onFocus: (e) => {
      const el = e.currentTarget;
      if (el.matches(":focus-visible")) show(el, key, label, desc, state);
    },
    onBlur: hide,
    ...(tip?.id === key ? { "aria-describedby": id.current } : {}),
  });
  // Kept inside the window: its box measured once it is drawn.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || !tip) return;
    const w = el.offsetWidth;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, tip.x - w / 2));
    el.style.left = `${left}px`;
    el.style.visibility = "visible";
  }, [tip]);
  const node = tip
    ? createPortal(
        <div
          ref={box}
          id={id.current}
          role="tooltip"
          className={`bar-tip${tip.up ? " is-up" : ""}`}
          style={{ left: tip.x, top: tip.y, visibility: "hidden" }}
          data-testid="bar-tip"
          data-for={tip.id}
        >
          <span className="bar-tip-label">
            {tip.label}
            {tip.state ? <span className="bar-tip-state">{tip.state}</span> : null}
          </span>
          {tip.desc ? <span className="bar-tip-desc">{tip.desc}</span> : null}
        </div>,
        document.body,
      )
    : null;
  return { bind, tip: node };
}
