// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A selected token's HUD (ADR 0121 item 4; the maintainer, 2026-11-18: "eu
// clico no token e fica um card gigante ocupando a tela", then "quando
// clica no token aparecem botões flutuantes em volta"), on the board: small
// round icon buttons standing round the token, never over it, its centre
// left free to drag it. On its left the game master's Esconder / Mostrar
// and the sheet (Ficha); on its right ⋯,
// a small menu with Ajustes, Imagem, Tamanho − / +, Estados, Auras, Iniciativa, Duplicar and, last
// and asked first, Tirar do board; a small pill above it with the token's
// name (always, whether or not it is written on the token: the maintainer's
// decision of 2026-11-24, "é importante" — a token is pure at rest, and its
// name, hit points and other indicators show here, when it is acted on),
// its hit points (− value +), named by its tracker (the one the game master
// chose in Ajustes, 2026-11-18), the second bar he chose, and for whoever
// reads no number of it the coarse state she is served. A player is shown
// only what she may do: her sheet, and her hit points when she edits the
// note. Everyone's right column ends with Alvo, their target on it (ADR
// 0124's T). Where the ring does not fit, one slim strip at the pane's foot
// (panelPlace.ts). Its place follows the view without drawing React again
// (`applyHud`, called by the board's `watch`). A click on a button leaves
// the keyboard focus where it was, so the arrows keep moving the token;
// the buttons are still reached by Tab. Every write is judged by the server whatever this shows.

import { type JSX, type KeyboardEvent, type Ref, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFileText } from "./dataCard";
import { type CanvasNode } from "./model";
import { type HudSizes, type ScreenBox, placeHud, rightEnd } from "./panelPlace";
import { FLAME, SUN } from "./lightDraw";
import { CARRY_ICO, CARRY_KINDS, type Carry } from "./lights";
import { type BarState, MAX_SIZE, MIN_SIZE, STATE_FILL, type Token, barChoice, barMax, ownHp, sizeStep, tokenNote } from "./token";
import { noteBar, withBar } from "./tokenBar";
import { HP_KEY } from "../statblock/tracker";
import { inTurn } from "./tokenSteps";
import { HpField } from "./tokenHpField";
import { MARKS, MARK_LOOK, type Mark, isMark, stepOf } from "./tokenState";
import { type TokenStrings } from "./tokenStrings";
import { type TokenPanelStrings } from "./tokenPanelStrings";
import { type BoardHost } from "./types";
import { Ico, MenuRow, VttButton } from "./vttUi";
import { TargetButton } from "./targetMarks";
import { whereStrings } from "../play/whereStrings";

export type TokenPanelProps = {
  ts: TokenStrings;
  ps: TokenPanelStrings;
  host: BoardHost;
  node: CanvasNode;
  token: Token;
  /** The name this window reads (the note's for the game master, the
   *  public face's for a player who does not see the note), or a
   *  placeholder where it reads none: the HUD's accessible name. */
  name: string;
  /** The name this viewer was served (token.ts `labelsOf`), never the
   *  placeholder: written in the pill; empty, none. */
  label: string;
  tick: number;
  /** Who runs the scene: the game master's verbs. */
  master: boolean;
  /** Whether this window may move the token (a player: she edits its note). */
  movable: boolean;
  hidden: boolean;
  /** Not hidden, yet no player is served it (no face, its note unseen):
   *  the eye shows it to them (`onHide`). */
  unseen?: boolean;
  /** A state put on the token or taken off (tokenState.ts), the game master's. */
  onMark?: ((m: Mark) => void) | undefined;
  onSize: (n: number) => void;
  onSettings: () => void;
  onMaker: (() => void) | null;
  onInitiative: (() => void) | null;
  /** "Call here": the token's player called to its scene (ADR 0121 item 13). */
  onSummon?: (() => void) | null;
  onHide: (() => void) | null;
  onRemove: () => void;
  /** A further token of its note (token.ts `labelsOf`): its bar is its own
   *  hit points, written on the token (`onOwnHp`), not the note's. */
  shared?: boolean;
  /** A creature's token, whose damage is its own from the first: never the
   *  note's, which the next one made of it starts from. */
  creature?: boolean;
  onOwnHp?: (current: number, max: number) => void;
  /** The note's hit points about to change by this token's − or +: the
   *  other tokens of the note keep their own (tokenLayer.tsx `settleHp`). */
  onSheetStep?: (() => void) | undefined;
  /** The HUD's way out: Esc, the strip's ×. */
  onClose?: () => void;
  /** The HUD's element: placed round its token as the view moves. */
  panelRef?: Ref<HTMLElement> | undefined;
  /** Place the HUD now (after it drew: a pill that came, a menu opened). */
  place?: (() => void) | undefined;
  /** The token's id, for this person's target on it (ADR 0124's T): its
   *  button on the HUD's right. Absent: none (the player window). */
  targetId?: string | undefined;
  /** The game master's "Auras…" in the ⋯ (ADR 0121, built 2026-11-21). */
  onAuras?: (() => void) | null;
  /** What it carries lit (lights.ts), and a choice of it; `day`: its scene
   *  is in daylight, where no light shows. The game master's. */
  light?: { now: Carry | "other" | null; day: boolean; radii: (k: Carry) => string; set: (k: Carry | null) => void } | null;
  /** Whether the light her token carries is lit, and its turning (the
   *  maintainer, 2026-12-23): its owner's; the game master has his own
   *  (`light`, and the flame on the token). */
  torch?: { lit: boolean; turn: (lit: boolean) => void } | null;
  /** A copy of it on the nearest free cell (tokenAdd.ts). */
  onCopy?: (() => void) | null;
};

/** A bar of hit points, by its key (the sheet's own label may be in
 *  another language than the window's). */
const HP = HP_KEY;

let fingerQuery: MediaQueryList | null | undefined;
/** A finger's window: 44 px buttons. */
const finger = (): boolean => {
  if (fingerQuery === undefined) fingerQuery = typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia("(pointer: coarse)") : null;
  return fingerQuery?.matches === true;
};

/** The pill's size, measured once per drawing of the HUD (never per frame),
 *  and its width made narrow for a crowd (`data-narrow`: the name cut to
 *  `NARROW_NAME_REM`, the bars' labels away; token.css). */
const pillSize = new WeakMap<HTMLElement, { width: number; height: number; narrow?: number }>();
/** The name's room in a narrow pill, in rem (token.css, `[data-narrow]`). */
const NARROW_NAME_REM = 3.2;

/** The pill's whole and narrow sizes, read with its `data-narrow` off. */
function measurePill(pill: HTMLElement, btn: number): { width: number; height: number; narrow?: number } {
  const was = pill.hasAttribute("data-narrow");
  if (was) pill.removeAttribute("data-narrow");
  const width = Math.ceil(pill.offsetWidth);
  const height = Math.ceil(pill.offsetHeight) || btn;
  const title = pill.querySelector<HTMLElement>(":scope > .board-token-hud-title");
  const labels = [...pill.querySelectorAll<HTMLElement>(":scope > .board-token-hud-label")];
  const gap = parseFloat(getComputedStyle(pill).columnGap) || 0;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const titleW = title ? title.offsetWidth : 0;
  const cut = Math.max(0, titleW - NARROW_NAME_REM * rem) + labels.reduce((a, l) => a + l.offsetWidth + gap, 0);
  if (was) pill.setAttribute("data-narrow", "");
  return cut >= 8 ? { width, height, narrow: Math.ceil(width - cut) } : { width, height };
}

/** The bars that lie on the pane's top, which the HUD keeps clear of: the
 *  table bar where it floats (a player's phone), a tool's bar and its hint,
 *  "Vendo como" (an EditBar too), a mode's sub-rail, Excalidraw's own
 *  tools on the board. */
const BARS = ".board-table-bar, .board-edit-bar, .board-edit-hint, .board-sub, .excalidraw .App-toolbar-container";
/** How long the bars' places are kept before they are read again (ms):
 *  never read per frame, where the view pans. */
const BARS_MS = 400;
const barsKept = new WeakMap<HTMLElement, { at: number; w: number; h: number; bands: ScreenBox[] }>();

/** The bars over the top half of the HUD's pane, in the pane's pixels. */
function barsOver(root: HTMLElement, w: number, h: number): ScreenBox[] {
  const kept = barsKept.get(root);
  const now = performance.now();
  if (kept && kept.w === w && kept.h === h && now - kept.at < BARS_MS) return kept.bands;
  const pane = (root.offsetParent as HTMLElement | null)?.getBoundingClientRect();
  const bands: ScreenBox[] = [];
  if (pane) {
    const scope = root.closest(".board-root") ?? root.parentElement ?? document;
    for (const e of Array.from(scope.querySelectorAll<HTMLElement>(BARS))) {
      if (root.contains(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      const b = { left: r.left - pane.left, top: r.top - pane.top, width: r.width, height: r.height };
      // Lying on the pane, in its top half: a bar above the pane is not over it.
      if (b.top + b.height <= 0 || b.top >= h / 2 || b.left >= w || b.left + b.width <= 0) continue;
      bands.push(b);
    }
  }
  barsKept.set(root, { at: now, w, h, bands });
  return bands;
}

/** The bars lying on the pane's foot: a phone's tool bar and the sub-rail
 *  standing on it (the ⋯ menu is held above them; the real round of
 *  2026-11-24: its last row, "Tirar do board", was behind them). */
const FOOT_BARS = ".board-rail.is-phone, .board-rail.is-phone ~ .board-sub, .excalidraw .App-bottom-bar";
const footKept = new WeakMap<HTMLElement, { at: number; w: number; h: number; foot: number }>();

/** How tall the foot's bars are over the pane, in px from its bottom edge. */
function footOver(root: HTMLElement, w: number, h: number): number {
  const kept = footKept.get(root);
  const now = performance.now();
  if (kept && kept.w === w && kept.h === h && now - kept.at < BARS_MS) return kept.foot;
  const pane = (root.offsetParent as HTMLElement | null)?.getBoundingClientRect();
  let foot = 0;
  if (pane) {
    const scope = root.closest(".board-root") ?? root.parentElement ?? document;
    for (const e of Array.from(scope.querySelectorAll<HTMLElement>(FOOT_BARS))) {
      if (root.contains(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || getComputedStyle(e).visibility === "hidden") continue;
      const top = r.top - pane.top;
      // Lying on the pane's lower half.
      if (top < h / 2 || top >= h || r.left - pane.left >= w || r.right - pane.left <= 0) continue;
      foot = Math.max(foot, h - top);
    }
  }
  footKept.set(root, { at: now, w, h, foot });
  return foot;
}

/** The columns standing at the pane's right, drawn over the HUD: the modes'
 *  rail and, beside it, a mode's tools (a phone's lie at the foot). */
const SIDE_BARS = ".board-rail:not(.is-phone), .board-sub:not(.is-flat)";
/** The ⋯ menu's width in rem (token.css `.board-token-hud-menu`). */
const MENU_REM = 15.5;
type Sides = { sides: ScreenBox[]; menu: number };
const sidesKept = new WeakMap<HTMLElement, { at: number; w: number; h: number } & Sides>();

/** Those columns' boxes, and how wide the ⋯ menu is, in the pane's pixels. */
function sidesOver(root: HTMLElement, w: number, h: number): Sides {
  const kept = sidesKept.get(root);
  const now = performance.now();
  if (kept && kept.w === w && kept.h === h && now - kept.at < BARS_MS) return kept;
  const pane = (root.offsetParent as HTMLElement | null)?.getBoundingClientRect();
  const sides: ScreenBox[] = [];
  if (pane) {
    const scope = root.closest(".board-root") ?? root.parentElement ?? document;
    for (const e of Array.from(scope.querySelectorAll<HTMLElement>(SIDE_BARS))) {
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || getComputedStyle(e).visibility === "hidden") continue;
      // Standing in the pane's right half.
      if (r.left - pane.left < w / 2 || r.left - pane.left >= w) continue;
      sides.push({ left: r.left - pane.left, top: r.top - pane.top, width: r.width, height: r.height });
    }
  }
  const read = { at: now, w, h, sides, menu: MENU_REM * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) };
  sidesKept.set(root, read);
  return read;
}

/** The HUD `root` placed round the token whose box on screen is `tok`, in a
 *  pane `w` × `h`: styles written straight on the elements, no React. */
export function applyHud(root: HTMLElement | null, tok: ScreenBox | null, w: number, h: number, tokens: readonly ScreenBox[] = []): void {
  if (!root) return;
  const btn = finger() ? 44 : 32;
  const left = root.querySelector<HTMLElement>(':scope > [data-hud="left"]');
  const right = root.querySelector<HTMLElement>(':scope > [data-hud="right"]');
  const pill = root.querySelector<HTMLElement>(':scope > [data-hud="pill"]');
  let ps: { width: number; height: number; narrow?: number } | null = null;
  if (pill) {
    ps = pillSize.get(pill) ?? null;
    if (!ps) {
      ps = measurePill(pill, btn);
      // Not laid out yet (hidden): measured when it is.
      if (ps.width > 0) pillSize.set(pill, ps);
    }
  }
  const { sides, menu } = sidesOver(root, w, h);
  const sizes: HudSizes = { btn, menu, left: left ? left.querySelectorAll(":scope > .board-token-hud-btn").length : 0, right: right ? right.querySelectorAll(":scope > .board-token-hud-btn").length : 0, pill: ps };
  const at = tok ? placeHud(tok, w, h, sizes, barsOver(root, w, h), { tokens, sides }, footOver(root, w, h)) : ({ mode: "none" } as const);
  if (root.dataset["mode"] !== at.mode) root.dataset["mode"] = at.mode;
  if (at.mode !== "ring") {
    root.style.transform = "";
    root.style.width = "";
    root.style.height = "";
    for (const e of [left, right, pill]) if (e) e.style.transform = "";
    root.style.removeProperty("--hud-mh");
    return;
  }
  const { box } = at;
  root.style.transform = `translate(${Math.round(box.left)}px, ${Math.round(box.top)}px)`;
  const bw = `${Math.round(box.width)}px`;
  const bh = `${Math.round(box.height)}px`;
  if (root.style.width !== bw) root.style.width = bw;
  if (root.style.height !== bh) root.style.height = bh;
  const put = (e: HTMLElement | null, p: { x: number; y: number } | null): void => {
    if (e && p) e.style.transform = `translate(${Math.round(p.x - box.left)}px, ${Math.round(p.y - box.top)}px)`;
  };
  put(left, at.left);
  put(right, at.right);
  put(pill, at.pill);
  if (pill && pill.hasAttribute("data-narrow") !== at.narrow) pill.toggleAttribute("data-narrow", at.narrow);
  // The ⋯ menu's place, read by its CSS when it opens.
  root.style.setProperty("--hud-mx", `${Math.round(at.menu.left)}px`);
  root.style.setProperty("--hud-my", at.menu.up ? "auto" : `${Math.round(at.menu.top)}px`);
  root.style.setProperty("--hud-mb", at.menu.up ? `${Math.round(at.menu.top)}px` : "auto");
  root.style.setProperty("--hud-mh", `${Math.floor(at.menu.max)}px`);
}

/** Keys that move a token (tokenMove.ts `keyDirection`): inside the ⋯ menu
 *  they are the menu's, never a move. */
const MOVE_KEY = /^(Arrow(Up|Down|Left|Right)|[wasdqezcWASDQEZC])$/;

type Menu = "closed" | "open" | "ask" | "states" | "light";

export function TokenPanel({ ts, ps, host, node, token, name, label, tick, master, movable, hidden, unseen = false, onMark, onSize, onSettings, onMaker, onInitiative, onSummon = null, onHide, onRemove, shared = false, creature = false, onOwnHp, onSheetStep, onClose, panelRef, place, targetId, onAuras = null, onCopy = null, light = null, torch = null }: TokenPanelProps): JSX.Element {
  const note = tokenNote(node);
  const ws = whereStrings(host.lang);
  const seen = note !== null && host.exists(note);
  const text = useFileText(host, note ?? "", tick, seen);
  // The tracker the game master chose (absent: the first; none: no bar).
  const choice = barChoice(token).main;
  const second = barChoice(token).second;
  const sheet = useMemo(() => (typeof text === "string" ? noteBar(text, choice) : null), [text, choice]);
  // A further token's own value is the game master's: anyone else is
  // never served it (the core's allowlist), and sees no number for it.
  const own = shared ? ownHp(token, sheet?.max ?? 0) : null;
  // Whose value a change writes: this token's own, or the note's.
  const ownBar = shared || (creature && master && onOwnHp !== undefined);
  const bar = sheet && shared ? (master ? { ...sheet, current: own ?? sheet.max } : null) : sheet;
  const shortLabel = (b: NonNullable<typeof bar>): string => (HP.test(b.key) ? ps.hpShort : b.label || ps.bar);
  const hpLabel = (b: NonNullable<typeof bar>): string => (HP.test(b.key) ? (ownBar ? ps.hpToken : ps.hpSheet) : ownBar ? ps.barToken(b.label || ps.bar) : ps.barSheet(b.label || ps.bar));
  /** The bar changed: `by` more or less, or set `to` a value. */
  const change = async (a: { by: number } | { to: number }): Promise<void> => {
    const from = (current: number): number => ("to" in a ? a.to : current + a.by);
    if (ownBar) {
      if (bar && onOwnHp) onOwnHp(from(bar.current), bar.max);
      return;
    }
    const tokens = host.tokens;
    if (!bar || !note || !tokens) return;
    onSheetStep?.();
    // One after another: a quick second click reads what the first wrote.
    const done = await inTurn(note, () => tokens.write(note, (t) => withBar(t, from(noteBar(t, bar.key)?.current ?? bar.current), bar.key)));
    if (done === "refused") host.status(ts.barRefused);
    else if (done === "changed") host.status(ts.barChanged);
  };
  // The bar's number being written (tokenHpField.tsx); with one there, the
  // − and + beside it take and give that number.
  const [draft, setDraft] = useState<string | null>(null);
  const field = useRef<HTMLInputElement | null>(null);
  const each = stepOf(draft);
  const step = (sign: 1 | -1): void => {
    // What is typed gives no number: it stays, marked, and nothing is taken.
    if (each === null) return field.current?.focus({ preventScroll: true });
    setDraft(null);
    if (each > 0) void change({ by: sign * each });
  };
  const fill = bar && bar.max > 0 && !bar.noMax ? Math.max(0, Math.min(1, bar.current / bar.max)) : 0;
  // A player sees her hit points only when she edits the note (she moves it).
  const showBar = bar !== null && (master || movable);
  const stepper = showBar && host.tokens !== undefined && (!shared || onOwnHp !== undefined);
  // The second bar, as the token showed it (tokenCard.tsx): for whoever
  // reads the numbers, never on a further token (it would be the note's).
  const bar2 = useMemo(() => (typeof text === "string" && second && !shared && (master || movable) ? noteBar(text, second) : null), [text, second, shared, master, movable]);
  // Whoever reads no number of it: the coarse state she is served, while
  // the game master shows it (`bar`), never a number.
  const state: BarState | null = !showBar && token.bar && token.state ? token.state : null;
  // The pill's indicators, said (its name where it holds none: the HUD
  // itself is named for its token).
  const said = [showBar && bar ? `${hpLabel(bar)}: ${bar.current} / ${barMax(bar)}` : null, bar2 ? `${hpLabel(bar2)}: ${bar2.current} / ${barMax(bar2)}` : null, state ? ts.barState(ts.state[state]) : null].filter(Boolean).join(", ");
  const marks = (token.marks ?? []).filter(isMark);
  const dead = marks.includes("dead");
  // The dead sign's button beside the hit points stands for its mark too.
  const deadButton = onMark !== undefined && showBar && bar !== null && !bar.noMax && (bar.current === 0 || dead);
  const shownMarks = deadButton ? marks.filter((m) => m !== "dead") : marks;
  const pillShown = marks.length > 0 || label.trim() !== "" || (showBar && bar !== null) || bar2 !== null || state !== null;

  const [menu, setMenu] = useState<Menu>("closed");
  const menuBox = useRef<HTMLDivElement>(null);
  const moreBtn = useRef<HTMLDivElement>(null);
  const rootEl = useRef<HTMLElement | null>(null);
  // Placed again after each drawing: a pill that came with the note's text,
  // its width changed, the menu opened.
  useLayoutEffect(() => {
    const pill = rootEl.current?.querySelector<HTMLElement>(':scope > [data-hud="pill"]');
    if (pill) pillSize.delete(pill);
    if (rootEl.current) barsKept.delete(rootEl.current);
    if (rootEl.current) sidesKept.delete(rootEl.current);
    place?.();
    // The states' menu is wider than the room it was given: held in the
    // pane, and clear of the columns at its right.
    const list = menuBox.current;
    if (!list) return;
    list.style.marginLeft = "";
    const pane = list.closest(".board-main")?.getBoundingClientRect();
    const main = rootEl.current?.offsetParent?.getBoundingClientRect();
    if (!pane || !main || !rootEl.current) return;
    const r = list.getBoundingClientRect();
    const end = rightEnd(sidesOver(rootEl.current, main.width, main.height).sides, r.top - main.top, r.bottom - main.top, pane.right - main.left);
    const over = r.right - main.left - end + 8;
    if (over > 0) list.style.marginLeft = `${-over}px`;
  });
  /** The size changed from the menu, which stays where it is meanwhile (tokenLayer.tsx). */
  const resize = (way: -1 | 1): void => {
    if (rootEl.current) rootEl.current.dataset["hold"] = "";
    onSize(sizeStep(token.size, way));
  };
  useEffect(() => {
    if (menu !== "closed" || rootEl.current?.dataset["hold"] === undefined) return;
    delete rootEl.current.dataset["hold"];
    place?.();
  }, [menu]);
  // The menu closes on a press outside it (its own button toggles it).
  useEffect(() => {
    if (menu === "closed") return;
    const away = (e: PointerEvent): void => {
      const t = e.target as Node;
      if (menuBox.current?.contains(t) || moreBtn.current?.contains(t)) return;
      setMenu("closed");
    };
    // And on Escape wherever the focus is, before the board hears it: a
    // finger leaves the focus on the map, and a phone's Back put away the
    // token's buttons with the menu.
    const esc = (e: globalThis.KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      closeMenu();
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc, true);
    };
  }, [menu]);
  const focusMore = (): void => moreBtn.current?.querySelector<HTMLElement>('[data-testid="board-token-panel-menu"]')?.focus({ preventScroll: true });
  const closeMenu = (): void => {
    const inside = menuBox.current?.contains(document.activeElement) === true;
    setMenu("closed");
    if (inside) focusMore();
  };
  const items = (): HTMLElement[] => Array.from(menuBox.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled), [role="menuitemcheckbox"], [role="menuitemradio"]') ?? []);
  // Opened by a key, the menu takes the focus; by a click it leaves it.
  const openMenu = (byKey: boolean): void => {
    setMenu((m) => (m === "closed" ? "open" : "closed"));
    if (byKey) window.requestAnimationFrame(() => items()[0]?.focus({ preventScroll: true }));
  };

  const onKey = (e: KeyboardEvent<HTMLElement>): void => {
    // Excalidraw takes Enter and Space on the canvas: kept for the buttons.
    if (e.key === "Enter" || e.key === " ") e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (menu !== "closed") closeMenu();
      else onClose?.();
    }
  };
  const menuKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const list = items();
      const at = list.indexOf(document.activeElement as HTMLElement);
      const next = list[(at + (e.key === "ArrowDown" ? 1 : list.length - 1)) % Math.max(1, list.length)];
      next?.focus({ preventScroll: true });
    }
    // Inside the menu a move key is the menu's, never the token's.
    if (MOVE_KEY.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  const run = (f: () => void): void => {
    setMenu("closed");
    f();
  };
  const btnCls = "board-token-hud-btn";
  return (
    <section
      ref={(e) => {
        rootEl.current = e;
        if (typeof panelRef === "function") panelRef(e);
        else if (panelRef) (panelRef as { current: HTMLElement | null }).current = e;
      }}
      className="board-token-panel board-token-hud"
      aria-label={ps.panel(name)}
      onKeyDown={onKey}
      onPointerDown={(e) => e.stopPropagation()}
      // A click leaves the keyboard's focus where it was (the board, the
      // stage): the arrows keep moving the token.
      onMouseDown={(e) => {
        if (!(e.target instanceof HTMLElement) || !e.target.closest("input, select, textarea")) e.preventDefault();
      }}
      data-testid="board-token-panel"
    >
      <h3 className="sr-only">{name}</h3>
      <div className="board-token-hud-col" data-hud="left">
        {master && onHide && (
          <VttButton icon={hidden || unseen ? "eyeOff" : "eye"} label={hidden || unseen ? ps.show : ps.hide} title={hidden ? ps.showTitle : unseen ? ps.unseenTitle : ps.hideTitle} pressed={hidden || unseen} compact onClick={onHide} className={btnCls} testId="board-token-panel-hide" />
        )}
        {seen && <VttButton icon="note" label={ps.noteShort} title={ps.openNoteTitle} compact onClick={() => host.openFile(note, false)} className={btnCls} testId="board-token-panel-open" />}
        {torch && movable && <VttButton d={FLAME} label={torch.lit ? ps.torchOut : ps.torchLight} title={torch.lit ? ps.torchOutTitle : ps.torchLightTitle} compact onClick={() => torch.turn(!torch.lit)} className={`${btnCls} board-token-hud-torch${torch.lit ? " is-lit" : ""}`} testId="board-token-panel-torch" />}
      </div>
      {pillShown && (
        <div className="board-token-hud-pill" data-hud="pill" role="group" aria-label={said || label} title={showBar && bar ? hpLabel(bar) : said || label}>
          {label.trim() !== "" && (
            <span className="board-token-hud-title" data-testid="board-token-panel-name">
              {label}
            </span>
          )}
          {showBar && bar && (
            <>
              {stepper && (
                <button type="button" aria-label={each === null || each === 1 ? ts.barLess(hpLabel(bar)) : ps.lessBy(hpLabel(bar), each)} title={each === null || each === 1 ? ts.barLess(hpLabel(bar)) : ps.lessBy(hpLabel(bar), each)} onClick={() => step(-1)} data-testid="board-token-panel-less">
                  <Ico name="minus" />
                </button>
              )}
              <span className="board-token-hud-label" aria-hidden="true" data-testid="board-token-panel-label">
                {shortLabel(bar)}
              </span>
              {stepper ? (
                <HpField draft={draft} setDraft={setDraft} value={`${bar.current} / ${barMax(bar)}`} fill={fill} label={hpLabel(bar)} hint={ps.amountHint} apply={(a) => void change(a)} field={field} />
              ) : (
                <span className="board-token-hud-val" data-testid="board-token-panel-value">
                  <span className="vtt-pill-fill" style={{ width: `${Math.round(fill * 100)}%` }} />
                  <span className="vtt-pill-num">
                    {bar.current} / {barMax(bar)}
                  </span>
                </span>
              )}
              {stepper && (
                <button type="button" aria-label={each === null || each === 1 ? ts.barMore(hpLabel(bar)) : ps.moreBy(hpLabel(bar), each)} title={each === null || each === 1 ? ts.barMore(hpLabel(bar)) : ps.moreBy(hpLabel(bar), each)} onClick={() => step(1)} data-testid="board-token-panel-more">
                  <Ico name="plus" />
                </button>
              )}
              {/* At 0 the sign is one click away; never put by itself, or
                  it would tell a number the table does not see. */}
              {deadButton && (
                <button type="button" className="board-token-hud-dead" aria-label={dead ? ps.undead : ps.dead} aria-pressed={dead} title={dead ? ps.undead : `${ps.dead}. ${ps.deadTitle}`} onClick={() => onMark?.("dead")} data-testid="board-token-panel-dead">
                  <Ico d={MARK_LOOK.dead.d} />
                </button>
              )}
            </>
          )}
          {bar2 && (
            <>
              <span className="board-token-hud-label" aria-hidden="true">
                {shortLabel(bar2)}
              </span>
              <span className="board-token-hud-val is-second" data-testid="board-token-panel-value2" data-bar={bar2.key}>
                <span className="vtt-pill-fill" style={{ width: `${Math.round((bar2.max > 0 && !bar2.noMax ? Math.max(0, Math.min(1, bar2.current / bar2.max)) : 0) * 100)}%` }} />
                <span className="vtt-pill-num">
                  {bar2.current} / {barMax(bar2)}
                </span>
              </span>
            </>
          )}
          {shownMarks.length > 0 && (
            <span className="board-token-hud-marks" data-testid="board-token-panel-marks">
              {shownMarks.map((m) => (
                <span key={m} className="board-token-mark" role="img" aria-label={ts.marks[m]} title={ts.marks[m]} style={{ background: MARK_LOOK[m].color }}>
                  <Ico d={MARK_LOOK[m].d} />
                </span>
              ))}
            </span>
          )}
          {state && (
            <span className={`board-token-hud-val is-state is-${state}`} data-testid="board-token-panel-state" data-state={state}>
              <span className="vtt-pill-fill" style={{ width: `${Math.round(STATE_FILL[state] * 100)}%` }} />
              <span className="vtt-pill-num">{ts.state[state]}</span>
            </span>
          )}
        </div>
      )}
      {(master || targetId !== undefined) && (
        <div className="board-token-hud-col" data-hud="right" ref={moreBtn}>
          {master && (
          <button type="button" className={`vtt-btn is-compact ${btnCls}`} aria-label={ps.more} title={ps.more} aria-haspopup="menu" aria-expanded={menu !== "closed"} onClick={(e) => openMenu(e.detail === 0)} data-testid="board-token-panel-menu">
            <Ico name="more" />
          </button>
          )}
          {master && menu !== "closed" && (
            <div className={`vtt-menu board-token-hud-menu${menu === "states" ? " is-states" : ""}`} role="menu" aria-label={ps.more} ref={menuBox} onKeyDown={menuKey} data-testid="board-token-panel-menu-list">
              <p className="vtt-menu-note board-token-hud-name" role="presentation">
                {name}
              </p>
              {menu === "states" ? (
                <>
                  <MenuRow icon="chevronLeft" label={ps.statesBack} testId="board-token-panel-states-back" onClick={() => setMenu("open")} />
                  <div className="board-token-hud-states" role="group" aria-label={ps.states}>
                    {MARKS.map((m) => (
                      <MenuRow
                        key={m}
                        d={MARK_LOOK[m].d}
                        face={
                          <span className="board-token-mark" aria-hidden="true" style={{ background: MARK_LOOK[m].color }}>
                            <Ico d={MARK_LOOK[m].d} />
                          </span>
                        }
                        label={ts.marks[m]}
                        role="menuitemcheckbox"
                        checked={marks.includes(m)}
                        testId={`board-token-panel-state-${m}`}
                        onClick={() => onMark?.(m)}
                      />
                    ))}
                  </div>
                </>
              ) : menu === "light" && light ? (
                <>
                  <MenuRow icon="chevronLeft" label={ps.lightBack} testId="board-token-panel-light-back" onClick={() => setMenu("open")} />
                  <div className="board-token-hud-lights" role="group" aria-label={ps.light}>
                    {([null, ...CARRY_KINDS] as const).map((k) => (
                      <MenuRow key={k ?? "none"} d={CARRY_ICO[k ?? "none"]} label={k ? ps.lights[k] : ps.lightNone} role="menuitemradio" checked={light.now === k} testId={`board-token-panel-light-${k ?? "none"}`} onClick={() => light.set(k)}>
                        {k && <small className="board-token-hud-reach">{light.radii(k)}</small>}
                      </MenuRow>
                    ))}
                    <MenuRow icon="gear" label={ps.lightOther} title={ps.lightOtherTitle} role="menuitemradio" checked={light.now === "other"} testId="board-token-panel-light-other" onClick={() => run(onSettings)} />
                  </div>
                  {light.day && light.now !== null && <p className="vtt-menu-note">{ps.lightDay}</p>}
                </>
              ) : menu === "ask" ? (
                <div className="board-token-hud-ask" role="group" aria-label={ps.removeAsk(name)}>
                  <p>{ps.removeAsk(name)}</p>
                  <div>
                    <button type="button" role="menuitem" className="vtt-btn" onClick={() => setMenu("open")} data-testid="board-token-panel-remove-no">
                      {ps.removeNo}
                    </button>
                    <button type="button" role="menuitem" className="vtt-btn is-danger" onClick={() => run(onRemove)} data-testid="board-token-panel-remove-yes">
                      <Ico name="trash" />
                      {ps.removeYes}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {seen && !bar && <p className="vtt-menu-note">{choice === null ? ps.barOff : ps.noBar}</p>}
                  <MenuRow icon="gear" label={ps.settingsShort} title={ps.settingsTitle} testId="board-token-panel-settings" onClick={() => run(onSettings)} />
                  {onMaker && (
                    <MenuRow icon="image" label={ps.makerShort} title={ps.maker} testId="board-token-panel-maker" onClick={() => run(onMaker)} />
                  )}
                  <div className="board-token-hud-size" role="group" aria-label={`${ps.size}: ${ts.cellsSaid(token.size)}`}>
                    <span>{ps.size}</span>
                    <button type="button" role="menuitem" className="vtt-pill-step" aria-label={ps.sizeLess} title={ps.sizeLess} disabled={token.size <= MIN_SIZE} onClick={() => resize(-1)} data-testid="board-token-panel-size-less">
                      <Ico name="minus" />
                    </button>
                    <span className="board-token-hud-size-value" data-testid="board-token-panel-size">
                      {ts.cells(token.size)}
                    </span>
                    <button type="button" role="menuitem" className="vtt-pill-step" aria-label={ps.sizeMore} title={ps.sizeMore} disabled={token.size >= MAX_SIZE} onClick={() => resize(1)} data-testid="board-token-panel-size-more">
                      <Ico name="plus" />
                    </button>
                  </div>
                  {onMark && (
                    <MenuRow icon="tag" label={ps.states} title={ps.statesTitle} testId="board-token-panel-states" onClick={(e) => { setMenu("states"); if (e.detail === 0) window.requestAnimationFrame(() => items()[0]?.focus({ preventScroll: true })); }} />
                  )}
                  {light && (
                    <MenuRow d={SUN} label={ps.light} title={ps.lightTitle} testId="board-token-panel-light" onClick={(e) => { setMenu("light"); if (e.detail === 0) window.requestAnimationFrame(() => items()[0]?.focus({ preventScroll: true })); }} />
                  )}
                  {onAuras && (
                    <MenuRow d="M8 5.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M8 1.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13" label={ps.auras} title={ps.aurasTitle} testId="board-token-panel-auras" onClick={() => run(onAuras)} />
                  )}
                  {onInitiative && (
                    <MenuRow icon="list" label={ps.initiativeShort} title={ts.addInitiativeTitle} testId="board-token-panel-initiative" onClick={() => run(onInitiative)} />
                  )}
                  {onCopy && (
                    <MenuRow d="M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3" label={ps.copy} title={ps.copyTitle} testId="board-token-panel-copy" onClick={() => run(onCopy)} />
                  )}
                  {onSummon && (
                    <MenuRow icon="bell" label={ws.callHere} title={ws.callHereTitle} testId="board-token-panel-call" onClick={() => run(onSummon)} />
                  )}
                  <hr className="vtt-menu-sep" role="separator" />
                  <MenuRow
                    icon="trash"
                    label={ps.remove}
                    title={ps.removeTitle}
                    danger
                    testId="board-token-panel-remove"
                    onClick={(e) => {
                      setMenu("ask");
                      if (e.detail === 0) window.requestAnimationFrame(() => items()[0]?.focus({ preventScroll: true }));
                    }}
                  />
                </>
              )}
            </div>
          )}
          {/* Everyone's target on it, after the ⋯ (whose menu opens from the column's top). */}
          {targetId !== undefined && <TargetButton host={host} id={targetId} name={name} className={btnCls} />}
        </div>
      )}
      {onClose && <VttButton icon="close" label={ps.close} compact onClick={onClose} className="board-token-hud-close" testId="board-token-panel-close" />}
    </section>
  );
}
