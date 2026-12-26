// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A mode's tools on the rail (ADR 0124 item 4; the maintainer, 2026-11-19:
// "os botões que abrem a partir do primeiro trilho deveriam abrir um novo
// trilho logo ao lado, coladinho do primeiro, e não uma janela gigante"):
// a second narrow column of icons, flush against the mode rail on its left,
// as Foundry's layer tools stand beside its layers. Icons only, each named
// by its `aria-label` and by the bar's tooltip after 200 ms (`barTip.tsx`).
// A tool's own options (the brush's size, a menu of rare actions, the scene
// painted) open as a small pop-out beside its icon, never a panel. The
// column has no head of its own: it and the chosen mode's button are one
// tab (railTab.ts), and the mode's icon again at its top said nothing new
// (the maintainer's shot of 2026-11-22). The count ("32 paredes, 5
// portas") is the chosen mode's button's tooltip (modeRail.tsx, from
// `RAIL_COUNT`) and the toolbar's description. On a phone the column is a
// row of the same icons, in the same order, just above the bottom bar of
// modes.
//
// Keys: its own toolbar with roving focus (↑ ↓ Home End; ← → on a phone's
// row); from the mode rail → or ← enters it, and from it ← or → goes back
// (↑ and ↓ on a phone, where the row stands above the bar). A tool chosen
// is said politely.

import { type JSX, type KeyboardEvent as ReactKey, type ReactNode, type Ref, createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type IconName } from "../icons";
import { type TipProps, useBarTip } from "./barTip";
import { tabPlace } from "./railTab";
import { Ico } from "./vttUi";

const WORDS = {
  pt: { on: "ligado", off: "desligado" },
  en: { on: "on", off: "off" },
};
const wordsOf = (lang: string): (typeof WORDS)["pt"] => (lang.toLowerCase().startsWith("pt") ? WORDS.pt : WORDS.en);

type Ctx = {
  bind: (key: string, label: string, desc?: string, state?: string) => TipProps;
  /** The one tool with a tab stop (roving focus). */
  cur: string | null;
  setCur: (id: string) => void;
  say: (s: string) => void;
  /** Where the pop-outs are drawn: beside the column, never cut by it. */
  pops: HTMLElement | null;
  /** A phone's row (horizontal), not a column. */
  flat: boolean;
  words: (typeof WORDS)["pt"];
};

const SubCtx = createContext<Ctx | null>(null);

/** The tools of the board's rail, focusable, in their order. */
const itemsOf = (el: HTMLElement | null): HTMLButtonElement[] => Array.from(el?.querySelectorAll<HTMLButtonElement>(".board-sub-col [data-sub-item]:not(:disabled)") ?? []);

/** The mode rail's button with the tab stop, beside a sub-rail. */
const railButton = (el: HTMLElement): HTMLElement | null => el.closest(".board-root")?.querySelector<HTMLElement>('.board-rail .board-rail-btn[tabindex="0"]') ?? null;

/** From the mode rail, the sub-rail's tool with the tab stop (`null`: no sub-rail). */
export function subRailEntry(from: HTMLElement): HTMLElement | null {
  return from.closest(".board-root")?.querySelector<HTMLElement>('[data-testid="board-rail-sub"] [data-sub-item][tabindex="0"]') ?? null;
}

/** The event the board's root hears when the shown tools' count changes
 *  (`detail`: the count, or null), the count also kept on the root as
 *  `data-rail-count`: the chosen mode's button says it in its tooltip. */
export const RAIL_COUNT = "verso:rail-count";

type RailProps = {
  /** The toolbar's name: the mode's tools. */
  label: string;
  /** What the mode holds ("32 paredes, 5 portas"): the toolbar's description and the mode button's tooltip. */
  count?: string | undefined;
  countTestId?: string | undefined;
  lang: string;
  children: ReactNode;
};

/** The second rail: its tools and their pop-outs. */
export function SubRail({ label, count, countTestId, lang, children }: RailProps): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const { bind, tip } = useBarTip();
  const [cur, setCur] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [pops, setPops] = useState<HTMLElement | null>(null);
  const [flat, setFlat] = useState(false);
  const countId = useId();
  // A phone's bar of modes: the tools are a row above it.
  useLayoutEffect(() => {
    const read = (): void => setFlat(box.current?.closest(".board-root")?.querySelector(".board-rail.is-phone") != null);
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  // One tab with the chosen mode's button (railTab.ts; css/rail.css draws
  // it): placed again as the rail, the column or the window change.
  useLayoutEffect(() => {
    const el = box.current;
    const rail = el?.closest(".board-root")?.querySelector<HTMLElement>(".board-rail");
    if (!el || !rail) return;
    const place = (): void => {
      const on = rail.querySelector<HTMLElement>(".board-rail-btn.is-on");
      const inBox = (el.offsetParent as HTMLElement | null)?.getBoundingClientRect();
      // The column's bottom level with the rail's, and the chosen button at
      // the rail's head or foot: css/rail.css squares and fills that end.
      const mark = (name: string, value: string | null): void => {
        if (value === null) el.removeAttribute(name);
        else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
      };
      if (!on || !inBox) {
        for (const name of ["data-tab", "data-tab-foot", "data-tab-end"]) mark(name, null);
        return;
      }
      const flatNow = rail.classList.contains("is-phone");
      const shift = Number.parseFloat(el.style.getPropertyValue("--sub-shift")) || 0;
      const s = el.getBoundingClientRect();
      const sub = { left: s.left, right: s.right, top: s.top - shift, bottom: s.bottom - shift };
      const p = tabPlace(flatNow, rail.getBoundingClientRect(), on.getBoundingClientRect(), sub, inBox);
      if (p.tab === "flat") {
        el.style.setProperty("--sub-left", `${p.left}px`);
        el.style.setProperty("--sub-bottom", `${p.bottom}px`);
        el.style.removeProperty("--sub-shift");
        mark("data-tab-foot", null);
        mark("data-tab-end", null);
      } else {
        el.style.setProperty("--sub-shift", `${p.shift}px`);
        el.style.removeProperty("--sub-left");
        el.style.removeProperty("--sub-bottom");
        mark("data-tab-foot", p.foot ? "" : null);
        mark("data-tab-end", p.end);
      }
      mark("data-tab", p.tab);
    };
    place();
    const sized = new ResizeObserver(place);
    sized.observe(el);
    sized.observe(rail);
    // The chosen mode changes the rail's classes, not its size.
    const marked = new MutationObserver(place);
    marked.observe(rail, { subtree: true, attributes: true, attributeFilter: ["class"] });
    window.addEventListener("resize", place);
    return () => {
      sized.disconnect();
      marked.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [flat]);
  // The count to the chosen mode's button (modeRail.tsx), while shown.
  useLayoutEffect(() => {
    const root = box.current?.closest<HTMLElement>(".board-root");
    if (!root) return;
    const tell = (c: string | null): void => {
      if (c === null) delete root.dataset["railCount"];
      else root.dataset["railCount"] = c;
      root.dispatchEvent(new CustomEvent(RAIL_COUNT, { detail: c }));
    };
    tell(count || null);
    return () => tell(null);
  }, [count]);
  // One tab stop: the one kept, else the tool chosen, else the first.
  useLayoutEffect(() => {
    const items = itemsOf(box.current);
    if (items.some((b) => b.dataset["subItem"] === cur)) return;
    const next = items.find((b) => b.getAttribute("aria-pressed") === "true") ?? items[0];
    const id = next?.dataset["subItem"] ?? null;
    if (id !== cur && id !== null) setCur(id);
  });
  const onKey = (e: ReactKey<HTMLDivElement>): void => {
    // The pop-outs' own keys are theirs.
    if (!(e.target instanceof HTMLElement) || e.target.closest(".board-sub-pop")) return;
    const back = flat ? e.key === "ArrowDown" : e.key === "ArrowLeft" || e.key === "ArrowRight";
    if (back) {
      const to = box.current ? railButton(box.current) : null;
      if (to) {
        e.preventDefault();
        to.focus();
      }
      return;
    }
    const prev = flat ? "ArrowLeft" : "ArrowUp";
    const next = flat ? "ArrowRight" : "ArrowDown";
    const items = itemsOf(box.current);
    const at = items.indexOf(e.target as HTMLButtonElement);
    if (at < 0 || items.length === 0) return;
    const to = e.key === prev ? (at - 1 + items.length) % items.length : e.key === next ? (at + 1) % items.length : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    const b = items[to]!;
    setCur(b.dataset["subItem"] ?? null);
    b.focus();
  };
  const ctx: Ctx = { bind, cur, setCur, say: setSaid, pops, flat, words: wordsOf(lang) };
  return (
    <SubCtx.Provider value={ctx}>
      <div
        className={`board-sub${flat ? " is-flat" : ""}`}
        ref={box}
        role="toolbar"
        aria-orientation={flat ? "horizontal" : "vertical"}
        aria-label={label}
        aria-describedby={count ? countId : undefined}
        data-flat={flat ? "1" : undefined}
        data-testid="board-rail-sub"
        // The editor's layer under it neither paints nor moves for these.
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          // The board's plain keys are not its keys while the focus is
          // here; the app's own (⌘⇧P, ⌘Z) still are.
          if (!e.metaKey && !e.ctrlKey) e.stopPropagation();
          onKey(e);
        }}
      >
        <div className="board-sub-col">{children}</div>
        <div className="board-sub-pops" ref={setPops} />
        {count !== undefined && (
          <span id={countId} className="sr-only" data-testid={countTestId}>
            {count}
          </span>
        )}
        <span className="sr-only" role="status" aria-live="polite" data-testid="board-sub-said">
          {said}
        </span>
        {tip}
      </div>
    </SubCtx.Provider>
  );
}

type Look = { icon?: IconName | undefined; d?: string | undefined; glyph?: ReactNode };

const Glyph = ({ icon, d, glyph }: Look): JSX.Element | null => (glyph ? <>{glyph}</> : icon || d ? <Ico {...(icon ? { name: icon } : {})} {...(d ? { d } : {})} /> : null);

type BtnProps = Look & {
  id: string;
  label: string;
  title?: string | undefined;
  /** A choice of a few (a radio's part) or a switch: shown pressed. */
  pressed?: boolean | undefined;
  /** A switch: said "on" / "off" when pressed. */
  toggle?: boolean | undefined;
  run: () => void;
  testId: string;
  disabled?: boolean | undefined;
  danger?: boolean | undefined;
  popup?: { open: boolean } | undefined;
  btnRef?: Ref<HTMLButtonElement> | undefined;
};

/** One tool: an icon button, named by its label, its tip after 200 ms. */
export function SubBtn({ id, label, title, pressed, toggle, run, testId, disabled, danger, popup, btnRef, ...look }: BtnProps): JSX.Element {
  const ctx = useContext(SubCtx);
  const state = toggle && pressed !== undefined && ctx ? (pressed ? ctx.words.on : ctx.words.off) : undefined;
  const tip = ctx?.bind(id, label, title && title !== label ? title : undefined, state);
  return (
    <button
      ref={btnRef}
      type="button"
      className={`board-sub-btn${danger ? " is-danger" : ""}`}
      aria-label={label}
      aria-pressed={pressed}
      aria-haspopup={popup ? "true" : undefined}
      aria-expanded={popup ? popup.open : undefined}
      tabIndex={ctx?.cur === id ? 0 : -1}
      disabled={disabled}
      data-sub-item={id}
      data-testid={testId}
      {...tip}
      onFocus={(e) => {
        ctx?.setCur(id);
        tip?.onFocus(e);
      }}
      onClick={(e) => {
        const self = e.currentTarget;
        run();
        // Chosen by a key (Enter or Space): the focus stays on the tool, in
        // its toolbar, though the editor took it to draw by keys.
        if (e.detail === 0 && self.isConnected && !popup) self.focus({ preventScroll: true });
        // A switch says its new state; a choice its name.
        if (!popup && ctx) ctx.say(toggle ? `${label}: ${pressed ? ctx.words.off : ctx.words.on}` : label);
      }}
    >
      <Glyph {...look} />
    </button>
  );
}

/** A group of tools (a choice of a few), set apart by a hairline. */
export function SubGroup({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div className="board-sub-group" role="group" aria-label={label}>
      {children}
    </div>
  );
}

type PopProps = Look & {
  id: string;
  label: string;
  title?: string | undefined;
  testId: string;
  popTestId?: string | undefined;
  pressed?: boolean | undefined;
  /** A menu (its items move by ↑ ↓) or a small group of controls. */
  menu?: boolean;
  children: (close: () => void) => ReactNode;
};

/** A tool's options: a small pop-out beside its icon (above it on a phone's
 *  row), kept inside the board; Esc or a press elsewhere puts it away. */
export function SubPop({ id, label, title, testId, popTestId, pressed, menu = false, children, ...look }: PopProps): JSX.Element {
  const ctx = useContext(SubCtx);
  const [open, setOpen] = useState(false);
  const trig = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = (): void => {
    setOpen(false);
    trig.current?.focus();
  };
  useLayoutEffect(() => {
    const p = panel.current;
    const t = trig.current;
    const sub = p?.closest<HTMLElement>(".board-sub");
    const room = sub?.offsetParent as HTMLElement | null;
    if (!open || !p || !t || !sub || !room) return;
    const s = sub.getBoundingClientRect();
    const r = t.getBoundingClientRect();
    const b = room.getBoundingClientRect();
    if (ctx?.flat) {
      // Above the row, under its icon, inside the board.
      const left = Math.max(b.left + 8 - s.left, Math.min(r.left - s.left, b.right - 8 - s.left - p.offsetWidth));
      p.style.left = `${Math.round(left)}px`;
      p.style.bottom = `calc(100% + 6px)`;
    } else {
      // Left of the column, level with its icon, inside the board.
      const top = Math.max(b.top + 8 - s.top, Math.min(r.top - s.top, b.bottom - 8 - s.top - p.offsetHeight));
      p.style.top = `${Math.round(top)}px`;
      p.style.right = `calc(100% + 6px)`;
    }
    p.style.visibility = "visible";
  }, [open, ctx?.flat]);
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemradio"], input, select, button')?.focus();
    const away = (e: PointerEvent): void => {
      const t = e.target as Node;
      // A dialog it opened (Escolher som…) is not "elsewhere": the pop-out
      // stays for what comes next (UX 9 of the real-app test of 2026-11-21).
      if ((t as Element).closest?.(".confirm, [role='dialog'], [role='alertdialog']")) return;
      if (!panel.current?.contains(t) && !trig.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open]);
  const onKey = (e: ReactKey<HTMLDivElement>): void => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (!menu) return;
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? []);
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(at + step + all.length) % all.length]?.focus();
  };
  return (
    <>
      <SubBtn id={id} label={label} title={title} pressed={pressed} popup={{ open }} run={() => setOpen((o) => !o)} testId={testId} btnRef={trig} {...look} />
      {open &&
        ctx?.pops &&
        createPortal(
          <div ref={panel} className={`board-sub-pop${menu ? " is-menu" : ""}`} role={menu ? "menu" : "group"} aria-label={label} data-testid={popTestId} style={{ visibility: "hidden" }} onKeyDown={onKey}>
            {children(close)}
          </div>,
          ctx.pops,
        )}
    </>
  );
}
