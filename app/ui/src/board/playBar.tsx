// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table's bar (ADR 0121 item 13; ADR 0124 item 5, the top bar on the
// mode rail): one row docked above the board's canvas, for the scene nearest
// the view's middle. Icons only, each with its name as a tooltip after
// 200 ms (barTip.tsx) and as its accessible name, in this order
// (barModel.ts):
//   the scene chip  the scene's name; its menu lists the scenes the viewer
//                   is served (choosing one glides there) and, for who runs
//                   the table, the scene's acts (bring, pause, grid,
//                   settings)
//   where           the game master's line of where the players are
//   switches        Modo névoa, the walls shown, the pause: on or off, said
//                   by the icon pressed, never by changing words
//   session         Desfazer (the viewer's last step taken back; a phone has
//                   no ⌘Z) · Trazer todos aqui · Janela do jogador · ⋯
// The where line never wraps and never hides every name: short of room its
// words "Nesta cena:" / "Em outra:" become icons, then the line one chip
// ("2 aqui · 1 fora") that opens the names (whereLine.tsx; a phone starts
// there). Only then, where the row is still short, the first icons stay and
// the rest go behind ⋯ in the same order (on a phone ⋯ is a sheet). ⋯ also
// holds the rare actions: token vision turned on, the fog covered all — in
// a scene with vision, its exploration begun again instead (asked first) —
// or revealed all (asked first).

import { type JSX, type KeyboardEvent as ReactKey, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type PlayStrings } from "./playStrings";
import { ICO } from "./tools";
import { type IconName } from "../icons";
import { Ico } from "./vttUi";
import { type WhereLine } from "./useWhere";
import { WhereLineView, whereItems, whereWords } from "./whereLine";
import { type WhereForm, firstForm, narrowerForm } from "./whereModel";
import { type BarEntry, type BarTool, type MenuItem, asItem, dividers, split } from "./barModel";
import { useBarTip } from "./barTip";

type Act = { label: string; title?: string | undefined; run: () => void };
type Toggle = Act & { on: boolean; inMenu?: { label: string; d: string } | undefined };

export type PlayBarProps = {
  ps: PlayStrings;
  title: string;
  scenes: readonly { id: string; name: string }[];
  /** The scenes hidden from the players, marked beside their names. */
  hiddenScenes?: ReadonlySet<string> | undefined;
  hiddenWord?: string | undefined;
  scene: string;
  onScene: (id: string) => void;
  /** The bar's own name for the tests and its extra classes. */
  testId: string;
  className?: string | undefined;
  /** The viewer's own last step taken back (a phone has no ⌘Z): a
   *  player's token move, or the game master's move or board step. */
  undo?: (Act & { off: boolean }) | undefined;
  /** The switches. */
  seen?: Toggle | undefined;
  fogMode?: Toggle | undefined;
  pause?: Toggle | undefined;
  /** The session. */
  bring?: Act | undefined;
  window?: Act | undefined;
  /** Behind ⋯: token vision turned on in a scene that has none. */
  visionOn?: Act | undefined;
  /** Behind ⋯: the fog covered or revealed all (reveal asks first); in a
   *  scene with vision `restart` in place of cover (asks first). */
  fogAll?: { cover: () => void; reveal: () => void; restart?: (() => void) | undefined } | undefined;
  /** Where the players are: the game master's one line (a chip where it has no room, and on a phone). */
  where?: WhereLine | undefined;
  /** A phone: ⋯ opens a sheet at the foot. */
  sheet?: boolean | undefined;
  /** The scene chip's own acts, after its scenes (ADR 0124 item 10: bring
   *  everyone, pause, the grid, the scene's settings), for the scene it
   *  names. */
  sceneActs?: readonly MenuItem[] | undefined;
};

/** The pane's width under which the bar is narrow: the line of where the
 *  players are starts as its chip. */
export const BAR_FORMS = { icons: 560 } as const;

export function PlayBar(p: PlayBarProps): JSX.Element {
  const { ps } = p;
  const pre = "board-scene-bar";
  const bar = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // How many icons stay on the row; the rest go behind ⋯.
  const [shown, setShown] = useState(Infinity);
  // In the tab's header row: the bar on a line of its own, where the row
  // does not hold it even with its icons behind ⋯ (css/tablebar.css).
  const [ownLine, setOwnLine] = useState(false);
  const [, setSqueezed] = useState(0);
  const [menu, setMenu] = useState(false);
  const [whereOpen, setWhereOpen] = useState(false);
  const [scenesOpen, setScenesOpen] = useState(false);
  // The where line's form: its widest that fits (whereModel.ts).
  const [form, setForm] = useState<WhereForm>("full");
  const whereBox = useRef<HTMLSpanElement>(null);
  const { bind, tip } = useBarTip();
  // The pane's width, read as it changes: the tab's header row the bar
  // sits in (tableLayer.tsx), else the bar's parent. Not the bar's own
  // place there, which narrows as icons go behind ⋯.
  useLayoutEffect(() => {
    const el = bar.current?.closest<HTMLElement>(".leaf-head") ?? bar.current?.parentElement;
    if (!el) return;
    let was = -1;
    // Less the spacers that clear the window's top row (frame.ts), which
    // leave the row's own width as it was.
    const spacer = (side: "l" | "r"): number => (el.classList.contains(`frame-push-${side}`) ? parseFloat(el.style.getPropertyValue(`--frame-${side}`)) || 0 : 0);
    const read = (): void => {
      const w = el.clientWidth - spacer("l") - spacer("r");
      if (w === was) return;
      was = w;
      setWidth(w);
      setShown(Infinity);
      setOwnLine(false);
      setForm(firstForm(w > 0 && w < BAR_FORMS.icons));
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    // Someone came to the board: their mark takes room in the same row.
    const place = bar.current;
    const squeeze = new ResizeObserver(() => {
      if (place && place.scrollWidth > place.clientWidth + 1) setSqueezed((n) => n + 1);
    });
    if (place && place.parentElement !== el) squeeze.observe(place);
    // The row cleared of the window's top row again: read once more.
    addEventListener("verso:frame-avoided", read);
    return () => {
      watch.disconnect();
      squeeze.disconnect();
      el.removeAttribute("data-bar-line");
      removeEventListener("verso:frame-avoided", read);
    };
  }, []);
  const narrow = width > 0 && width < BAR_FORMS.icons;
  // On a phone a chip with nobody to list is a slot taken from the icons.
  const where = p.where && !(narrow && p.where.here.length + p.where.elsewhere.length === 0) ? p.where : undefined;
  // New words (a player came, went, moved): the widest form is tried again.
  const words = where ? whereWords(where) : "";
  useLayoutEffect(() => {
    setForm(firstForm(narrow));
    setOwnLine(false);
  }, [words, narrow]);
  useLayoutEffect(() => {
    bar.current?.closest(".leaf-head")?.toggleAttribute("data-bar-line", ownLine);
  }, [ownLine]);

  const on = ps.stateOn;
  const off = ps.stateOff;
  const entries: BarEntry[] = [];
  const sw = (id: string, t: Toggle | undefined, look: { icon?: IconName; d?: string }, testId: string, alert = false): void => {
    if (t) entries.push({ id, group: "toggles", ...look, label: t.label, desc: t.title, run: t.run, pressed: t.on, inMenu: t.inMenu, alert, testId });
  };
  // Modo névoa, the walls shown, Pausar (ADR 0124 item 5).
  sw("fogMode", p.fogMode, { icon: "eyeOff" }, `${pre}-fog-mode`);
  sw("seen", p.seen, { d: p.seen?.on ? ICO.doors : ICO.doorsOff }, "board-scene-bar-walls");
  sw("pause", p.pause, { d: ICO.pause }, `${pre}-pause`, true);
  if (p.undo) entries.push({ id: "undo", group: "session", icon: "undo", label: p.undo.label, desc: p.undo.title, run: p.undo.run, disabled: p.undo.off, testId: "board-play-undo" });
  if (p.bring) entries.push({ id: "bring", group: "session", d: ICO.bring, label: p.bring.label, desc: p.bring.title, run: p.bring.run, testId: `${pre}-bring` });
  if (p.window) entries.push({ id: "window", group: "session", d: ICO.window, label: p.window.label, desc: p.window.title, run: p.window.run, testId: `${pre}-window` });

  const { row, rest } = split(entries, shown);
  const cut = dividers(row);
  // The where line first: its words cut, it takes its next form (labels to
  // icons, then the chip). Then the row: one icon less, until it fits.
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el || width <= 0) return;
    const line = whereBox.current;
    if (where && form !== "chip" && line && line.scrollWidth > line.clientWidth) {
      setForm(narrowerForm(form, true));
      return;
    }
    if (el.scrollWidth <= el.clientWidth + 1) return;
    if (row.length > 2) setShown(row.length - 1);
    else if (!ownLine && el.closest(".leaf-head")) {
      setOwnLine(true);
      setShown(Infinity);
    }
  });

  // Behind ⋯: what did not fit, then the rare actions.
  const own: MenuItem[] = [];
  if (p.visionOn) own.push({ id: "visionOn", icon: "eye", label: p.visionOn.label, desc: p.visionOn.title, run: p.visionOn.run, testId: `${pre}-vision-on` });
  if (p.fogAll) {
    if (p.fogAll.restart) own.push({ id: "restart", icon: "undo", label: ps.fogRestart, desc: ps.fogRestartTitle, run: p.fogAll.restart, testId: `${pre}-fog-restart` });
    else own.push({ id: "cover", icon: "eyeOff", label: ps.fogCoverAll, run: p.fogAll.cover, testId: `${pre}-fog-cover-all` });
    own.push({ id: "reveal", icon: "eye", label: ps.fogRevealAll, desc: ps.fogRevealAllTitle, run: p.fogAll.reveal, testId: `${pre}-fog-reveal-all` });
  }
  const sep = (id: string): MenuItem => ({ id, label: "", run: () => undefined, sep: true });
  const items: MenuItem[] = [...rest.map(asItem)];
  if (own.length > 0) items.push(...(items.length > 0 ? [sep("own-sep")] : []), ...own);

  // The scenes' menu: each a choice, the one shown checked.
  const sceneId = "board-scene-bar-scene";
  const sceneName = p.scenes.find((s) => s.id === p.scene)?.name ?? p.title;
  const kept = (id: string): string | undefined => (p.hiddenScenes?.has(id) ? p.hiddenWord : undefined);
  const sceneItems: MenuItem[] = p.scenes.map((s) => ({ id: `scene-${s.id}`, label: s.name, hidden: kept(s.id), run: () => p.onScene(s.id), checked: s.id === p.scene, testId: `${sceneId}-${s.id}` }));
  const sceneActs = p.sceneActs ?? [];
  if (sceneActs.length > 0) sceneItems.push(sep("scene-acts-sep"), ...sceneActs);

  const stateOf = (e: BarEntry): string | undefined => (e.group === "toggles" ? (e.id === "pause" ? (e.pressed ? ps.statePaused : ps.stateRunning) : e.pressed ? on : off) : undefined);
  const button = (e: BarEntry): JSX.Element => (
    <button
      key={e.id}
      type="button"
      className={`tbar-btn is-${e.group}${e.alert ? " is-alert" : ""}`}
      aria-label={e.label}
      aria-pressed={e.pressed === undefined ? undefined : e.pressed}
      disabled={e.disabled}
      onClick={e.run}
      data-testid={e.testId}
      data-group={e.group}
      {...bind(e.id, e.label, e.desc, stateOf(e))}
    >
      <Ico {...(e.icon ? { name: e.icon } : {})} {...(e.d ? { d: e.d } : {})} />
    </button>
  );

  return (
    <div className={`board-play-bar board-table-bar is-prepare${narrow ? " is-narrow" : ""}${p.className ? ` ${p.className}` : ""}`} ref={bar} role="toolbar" aria-label={p.title} data-testid={p.testId} data-shown={row.length} data-rest={rest.length}>
      {p.scenes.length > 0 ? (
        <BarMore
          ps={ps}
          items={sceneItems}
          open={scenesOpen}
          setOpen={setScenesOpen}
          sheet={p.sheet === true}
          testId={sceneId}
          tip={bind("scene", ps.scene, sceneName)}
          label={`${ps.scene}: ${sceneName}${kept(p.scene) ? `, ${kept(p.scene)}` : ""}`}
          menuLabel={ps.scene}
          className="board-play-scenes"
          divider={false}
          value={p.scene}
          trigger={
            <>
              {kept(p.scene) && <Ico name="eyeOff" />}
              <span className="board-play-scene-name">{sceneName}</span>
              <Ico name="chevronDown" />
            </>
          }
        />
      ) : (
        <h2 className="board-play-title">{p.title}</h2>
      )}
      {where && form !== "chip" ? (
        <WhereLineView line={where} form={form} boxRef={whereBox} />
      ) : where ? (
        <>
          <BarMore
            ps={ps}
            items={whereItems(where)}
            open={whereOpen}
            setOpen={setWhereOpen}
            sheet={p.sheet === true}
            testId="board-play-where-chip"
            tip={bind("where", where.ws.lineLabel, words)}
            label={where.ws.chipLabel(where.here.length, where.elsewhere.length)}
            menuLabel={where.ws.lineLabel}
            className="board-play-where-wrap"
            divider={false}
            trigger={
              <>
                <Ico name="users" />
                <span className="board-play-where-count">{where.ws.chip(where.here.length, where.elsewhere.length)}</span>
              </>
            }
          />
          <span className="board-play-spacer" />
        </>
      ) : (
        <span className="board-play-spacer" />
      )}
      <span className="board-play-acts tbar-row">
        {row.map((e) => (
          <span key={e.id} className="tbar-slot">
            {cut.has(e.id) && <span className="tbar-div" aria-hidden="true" />}
            {button(e)}
          </span>
        ))}
        {items.length > 0 && <BarMore ps={ps} items={items} open={menu} setOpen={setMenu} sheet={p.sheet === true} testId={`${pre}-more`} tip={bind("more", ps.more)} />}
      </span>
      {tip}
    </div>
  );
}

/** The items of a menu the arrows walk: actions and choices. */
const ITEMS = '[role="menuitem"], [role="menuitemradio"]';

/** ⋯ (or the where chip, `trigger`): a menu under it, or a sheet at the
 *  foot on a phone. Esc or a press outside closes it; the focus goes back
 *  to its button. */
function BarMore({ ps, items, open, setOpen, sheet, testId, tip, trigger, label, menuLabel, className, divider = true, value }: { ps: PlayStrings; items: readonly MenuItem[]; open: boolean; setOpen: (v: boolean) => void; sheet: boolean; testId: string; tip: ReturnType<ReturnType<typeof useBarTip>["bind"]>; trigger?: ReactNode; label?: string; menuLabel?: string; className?: string; divider?: boolean; value?: string }): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // A submenu ("Clima ›", UX 4 of 2026-11-21): its items in the menu's
  // place, a way back first.
  const [subOf, setSubOf] = useState<MenuItem | null>(null);
  useEffect(() => {
    if (!open) setSubOf(null);
  }, [open]);
  // The item that opened the submenu: focused again on the way back, so the
  // keys stay in the menu (I5 of 2026-11-22: the focus fell to the page).
  const opener = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (subOf) {
      opener.current = subOf.testId;
      (box.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? box.current?.querySelector<HTMLElement>(ITEMS))?.focus();
      return;
    }
    const was = opener.current;
    opener.current = undefined;
    if (was === undefined || !box.current) return;
    (box.current.querySelector<HTMLElement>(`[data-testid="${CSS.escape(was)}"]`) ?? box.current.querySelector<HTMLElement>(ITEMS))?.focus();
  }, [subOf]);
  const shown: readonly MenuItem[] = subOf ? [{ id: "sub-back", label: `‹ ${subOf.label.replace(/\s*›$/, "")}`, run: () => setSubOf(null), testId: `${testId}-sub-back` }, ...(subOf.sub ?? [])] : items;
  useEffect(() => {
    if (!open) return;
    // A menu of choices opens on the one chosen, as a select does.
    (box.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? box.current?.querySelector<HTMLElement>(ITEMS))?.focus();
    const away = (e: PointerEvent): void => {
      if (box.current && !box.current.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open, setOpen]);
  const close = (): void => {
    setOpen(false);
    button.current?.focus();
  };
  const onKey = (e: ReactKey): void => {
    if (e.key === "Escape" || (e.key === "ArrowLeft" && subOf)) {
      e.preventDefault();
      e.stopPropagation();
      if (subOf) setSubOf(null);
      else close();
      return;
    }
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = Array.from(box.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []);
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + step + all.length) % all.length]?.focus();
  };
  // A sheet lies in the page itself, over everything: inside the pane, the
  // iPhone's WebKit cut its veil at the pane's edge and the top bar stayed
  // lit (the simulator, 2026-11-25). React still bubbles its keys here.
  const menu = (
    <>
      {sheet && <div className="tbar-sheet-veil" aria-hidden="true" />}
      <div ref={box} className={`vtt-menu tbar-menu${sheet ? " is-sheet" : ""}`} role="menu" aria-label={menuLabel ?? ps.more} data-testid={`${testId}-menu`}>
        {shown.map((it) =>
          it.sep ? (
            <hr key={it.id} className="vtt-menu-sep" role="separator" />
          ) : it.note ? (
            <p key={it.id} className="vtt-menu-note" role="presentation" data-testid={it.testId}>
              {it.label}
            </p>
          ) : (
            <button
              key={it.id}
              type="button"
              role={it.checked === undefined ? "menuitem" : "menuitemradio"}
              aria-haspopup={it.sub ? "menu" : undefined}
              className="vtt-menu-item"
              aria-checked={it.checked}
              aria-pressed={it.pressed}
              aria-disabled={it.disabled ? true : undefined}
              title={it.title}
              data-testid={it.testId}
              data-group={it.group}
              onClick={() => {
                // A disabled icon behind ⋯ stays reachable by the arrows, and does nothing.
                if (it.disabled) return;
                if (it.sub) return setSubOf(it);
                if (it.id === "sub-back") return it.run();
                // A choice made: the focus back on its chip, as a select keeps it.
                if (it.checked === undefined) setOpen(false);
                else close();
                it.run();
              }}
            >
              {(it.icon || it.d) && <Ico {...(it.icon ? { name: it.icon } : {})} {...(it.d ? { d: it.d } : {})} />}
              <span>{it.label}</span>
              {it.hidden && (
                <span className="vtt-menu-hidden" title={it.hidden}>
                  <Ico name="eyeOff" />
                  <span className="sr-only">, {it.hidden}</span>
                </span>
              )}
            </button>
          ),
        )}
      </div>
    </>
  );
  return (
    <span className={`tbar-slot tbar-more-wrap${className ? ` ${className}` : ""}`} onKeyDown={onKey}>
      {divider && <span className="tbar-div" aria-hidden="true" />}
      <button ref={button} type="button" className={`tbar-btn ${trigger ? "is-chip" : "is-more"}`} aria-label={label ?? ps.more} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} data-testid={testId} data-value={value} {...tip}>
        {trigger ?? <Ico name="more" />}
      </button>
      {open && (sheet ? createPortal(menu, document.body) : menu)}
    </span>
  );
}
