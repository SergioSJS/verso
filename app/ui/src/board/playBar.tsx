// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table's bar (ADR 0121 item 13; the gate's D5; redone at the
// maintainer's word of 2026-11-18, "faz mais sentido serem apenas ícones
// com hover rápido mostrando o que é"): one row docked above the board's
// canvas and Play's stage alike, in the same place and order in both
// modes, for the scene nearest the view's middle (when the board has
// several, its name is a chip that opens their menu, as ⋯ does: the bar's
// own look, never the system's bare select, 2026-11-19). Icons only, each with its name as a tooltip after 200 ms
// (barTip.tsx) and as its accessible name, in four groups with a divider
// between them (barModel.ts):
//   mode     ▶ Jogar · ✎ Preparar (a player: Ver o board), one switch
//   tools    Régua · Paredes · Névoa · Grade (and a slot for more): one at
//            a time, each its own small bar under this one while open
//   switches the walls shown, fog mode (2026-11-19: the game master sees
//            everything unless it is on), the pause: on or off, said by
//            the icon pressed, never by changing words
//   session  (a player: Meu token) · Desfazer (the viewer's last step
//            taken back; a game master's too, as on a phone he has no ⌘Z,
//            2026-11-19) · Trazer todos · Chamar todos · Janela do jogador · in Jogar
//            ＋ Token (a note picked, its token at the view's middle;
//            2026-11-18, last so the others keep their place) · ⋯
// The game master's line of where the players are sits between the title
// and the icons. It never wraps and never hides every name: short of room
// its words "Nesta cena:" / "Em outra:" become icons, then the line one
// chip ("2 aqui · 1 fora") that opens the names (whereLine.tsx; a phone
// starts there). Only then, where the row is still short, the first icons
// stay and the rest go behind ⋯ in the same order (on a phone ⋯ is a
// sheet). ⋯ also holds the rare actions: token vision turned on, the fog
// covered all — in a scene with vision, its exploration begun again instead
// (asked first) — or revealed all (asked first).

import { type JSX, type KeyboardEvent as ReactKey, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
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
type Toggle = Act & { on: boolean };

export type PlayBarProps = {
  ps: PlayStrings;
  mode: "prepare" | "play";
  title: string;
  scenes: readonly { id: string; name: string }[];
  scene: string;
  onScene: (id: string) => void;
  /** The bar's own name for the tests and its extra classes. */
  testId: string;
  className?: string | undefined;
  /** The player window: whose eyes it shows. */
  windowed?: string | undefined;
  /** ▶ Jogar and ✎ Preparar; `player`: the second is "Ver o board". */
  modes?: { play: () => void; prepare: () => void; player?: boolean } | undefined;
  /** "Meu token": the camera to the viewer's own token (Play, a player). */
  mine?: Act | undefined;
  /** The viewer's own last step taken back (a phone has no ⌘Z): a
   *  player's token move, or the game master's move or board step. */
  undo?: (Act & { off: boolean }) | undefined;
  /** The tools, one at a time. */
  ruler?: Toggle | undefined;
  walls?: Toggle | undefined;
  fog?: Toggle | undefined;
  grid?: Act | undefined;
  /** Jogar's "＋ Token": a note picked, its token at the view's middle. */
  addToken?: Act | undefined;
  /** Tools given by other parts of the board, after these (the teleport points). */
  tools?: readonly BarTool[] | undefined;
  /** The switches. */
  seen?: Toggle | undefined;
  fogMode?: Toggle | undefined;
  pause?: Toggle | undefined;
  /** The session. */
  bring?: Act | undefined;
  callAll?: Act | undefined;
  window?: Act | undefined;
  /** Behind ⋯: token vision turned on in a scene that has none. */
  visionOn?: Act | undefined;
  /** Behind ⋯: the fog covered or revealed all (reveal asks first); in a
   *  scene with vision `restart` in place of cover (asks first). */
  fogAll?: { cover: () => void; reveal: () => void; restart?: (() => void) | undefined } | undefined;
  /** Where the players are: the game master's one line (a chip where it has no room, and on a phone). */
  where?: WhereLine | undefined;
  /** Play's zoom, shown here only behind ⋯ on a narrow pane. */
  zoom?: { in: () => void; out: () => void; fit: () => void } | undefined;
  full?: { on: boolean; toggle: () => void } | undefined;
  /** A phone: ⋯ opens a sheet at the foot. */
  sheet?: boolean | undefined;
  /** Behind ⋯, last: the mode rail's switch, and on the rail the scene's
   *  settings and Jogar (ADR 0124, until steps R3 and R7). */
  extra?: readonly MenuItem[] | undefined;
  /** The bar on the mode rail: its switches in the ADR's order. */
  railed?: boolean | undefined;
  /** The scene chip's own acts, after its scenes (ADR 0124 item 10: bring
   *  everyone, pause, the grid, the scene's settings), for the scene it
   *  names. On the rail the chip is shown even for one scene. */
  sceneActs?: readonly MenuItem[] | undefined;
};

/** The pane's width under which the bar is narrow: Play's zoom goes behind
 *  ⋯ and the line of where the players are starts as its chip. */
export const BAR_FORMS = { icons: 560 } as const;

export function PlayBar(p: PlayBarProps): JSX.Element {
  const { ps } = p;
  const play = p.mode === "play";
  const pre = play ? "board-play" : "board-scene-bar";
  const bar = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // How many icons stay on the row; the rest go behind ⋯.
  const [shown, setShown] = useState(Infinity);
  const [menu, setMenu] = useState(false);
  const [whereOpen, setWhereOpen] = useState(false);
  const [scenesOpen, setScenesOpen] = useState(false);
  // The where line's form: its widest that fits (whereModel.ts).
  const [form, setForm] = useState<WhereForm>("full");
  const whereBox = useRef<HTMLSpanElement>(null);
  const { bind, tip } = useBarTip();
  // The pane's width (the bar's parent), read as it changes.
  useLayoutEffect(() => {
    const el = bar.current?.parentElement;
    if (!el) return;
    let was = -1;
    const read = (): void => {
      const w = el.clientWidth;
      if (w === was) return;
      was = w;
      setWidth(w);
      setShown(Infinity);
      setForm(firstForm(w > 0 && w < BAR_FORMS.icons));
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const narrow = width > 0 && width < BAR_FORMS.icons;
  // On a phone a chip with nobody to list is a slot taken from the icons.
  const where = p.where && !(narrow && p.where.here.length + p.where.elsewhere.length === 0) ? p.where : undefined;
  // New words (a player came, went, moved): the widest form is tried again.
  const words = where ? whereWords(where) : "";
  useLayoutEffect(() => {
    setForm(firstForm(narrow));
  }, [words, narrow]);

  const on = ps.stateOn;
  const off = ps.stateOff;
  const entries: BarEntry[] = [];
  if (p.modes) {
    const m = p.modes;
    entries.push({ id: "play", group: "mode", d: ICO.resume, label: ps.open, desc: ps.openDesc, run: play ? () => undefined : m.play, pressed: play, testId: play ? "board-play-play" : "board-scene-bar-play" });
    entries.push({ id: "prepare", group: "mode", icon: m.player ? "board" : "edit", label: m.player ? ps.seeBoard : ps.prepare, desc: m.player ? ps.seeBoardTitle : ps.prepareTitle, run: play ? m.prepare : () => undefined, pressed: !play, testId: play ? "board-play-prepare" : "board-scene-bar-prepare" });
  }
  const tool = (id: string, t: Toggle | undefined, d: string, testId: string): void => {
    if (t) entries.push({ id, group: "tools", d, label: t.label, desc: t.title, run: t.run, pressed: t.on, testId });
  };
  tool("ruler", p.ruler, ICO.ruler, `${pre}-ruler`);
  tool("walls", p.walls, ICO.walls, play ? "board-play-walls-edit" : "board-scene-bar-walls-edit");
  tool("fog", p.fog, ICO.fog, play ? "board-play-fog" : "board-scene-bar-fog");
  if (p.grid) entries.push({ id: "grid", group: "tools", d: ICO.grid, label: p.grid.label, desc: p.grid.title, run: p.grid.run, testId: play ? "board-play-grid-settings" : "board-scene-bar-settings" });
  for (const t of p.tools ?? []) entries.push({ id: t.id, group: "tools", ...(t.icon ? { icon: t.icon } : {}), ...(t.d ? { d: t.d } : {}), label: t.label, desc: t.desc, run: t.toggle, pressed: t.on, testId: t.testId ?? `${pre}-${t.id}` });
  const sw = (id: string, t: Toggle | undefined, look: { icon?: IconName; d?: string }, testId: string, alert = false): void => {
    if (t) entries.push({ id, group: "toggles", ...look, label: t.label, desc: t.title, run: t.run, pressed: t.on, alert, testId });
  };
  // On the mode rail (ADR 0124 item 5): Modo névoa, the walls shown, Pausar.
  if (p.railed) sw("fogMode", p.fogMode, { icon: "eyeOff" }, `${pre}-fog-mode`);
  sw("seen", p.seen, { d: p.seen?.on ? ICO.doors : ICO.doorsOff }, play ? "board-play-walls" : "board-scene-bar-walls");
  if (!p.railed) sw("fogMode", p.fogMode, { icon: "eyeOff" }, `${pre}-fog-mode`);
  sw("pause", p.pause, { d: ICO.pause }, `${pre}-pause`, true);
  if (p.mine) entries.push({ id: "mine", group: "session", d: ICO.bring, label: p.mine.label, desc: p.mine.title, run: p.mine.run, testId: "board-play-mine" });
  if (p.undo) entries.push({ id: "undo", group: "session", icon: "undo", label: p.undo.label, desc: p.undo.title, run: p.undo.run, disabled: p.undo.off, testId: "board-play-undo" });
  if (p.bring) entries.push({ id: "bring", group: "session", d: ICO.bring, label: p.bring.label, desc: p.bring.title, run: p.bring.run, testId: `${pre}-bring` });
  if (p.callAll) entries.push({ id: "callAll", group: "session", icon: "bell", label: p.callAll.label, desc: p.callAll.title, run: p.callAll.run, testId: `${pre}-call-all` });
  if (p.window) entries.push({ id: "window", group: "session", d: ICO.window, label: p.window.label, desc: p.window.title, run: p.window.run, testId: `${pre}-window` });
  if (p.addToken) entries.push({ id: "addToken", group: "session", icon: "plus", label: p.addToken.label, desc: p.addToken.title, run: p.addToken.run, testId: "board-play-add-token" });
  if (p.full) entries.push({ id: "full", group: "session", icon: "maximize", label: p.full.on ? ps.exitFullscreen : ps.fullscreen, desc: "F", run: p.full.toggle, pressed: p.full.on, testId: "board-play-full" });

  const { row, rest } = split(entries, shown);
  const cut = dividers(row);
  // The where line first: its words cut, it takes its next form (labels to
  // icons, then the chip). Then the row: one icon less, until it fits.
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el || width <= 0) return;
    const line = whereBox.current;
    if (where && form !== "chip" && line && line.scrollWidth > line.clientWidth + 1) {
      setForm(narrowerForm(form, true));
      return;
    }
    if (el.scrollWidth > el.clientWidth + 1 && row.length > 2) setShown(row.length - 1);
  });

  // Behind ⋯: what did not fit, then the rare actions, then (narrow) the names and the zoom.
  const own: MenuItem[] = [];
  if (p.visionOn) own.push({ id: "visionOn", icon: "eye", label: p.visionOn.label, desc: p.visionOn.title, run: p.visionOn.run, testId: `${pre}-vision-on` });
  if (p.fogAll) {
    if (p.fogAll.restart) own.push({ id: "restart", icon: "undo", label: ps.fogRestart, desc: ps.fogRestartTitle, run: p.fogAll.restart, testId: `${pre}-fog-restart` });
    else own.push({ id: "cover", icon: "eyeOff", label: ps.fogCoverAll, run: p.fogAll.cover, testId: `${pre}-fog-cover-all` });
    own.push({ id: "reveal", icon: "eye", label: ps.fogRevealAll, desc: ps.fogRevealAllTitle, run: p.fogAll.reveal, testId: `${pre}-fog-reveal-all` });
  }
  const zooms: MenuItem[] = p.zoom && narrow
    ? [
        { id: "out", icon: "zoomOut", label: ps.zoomOut, run: p.zoom.out, testId: "board-play-out" },
        { id: "in", icon: "zoomIn", label: ps.zoomIn, run: p.zoom.in, testId: "board-play-in" },
        { id: "fit", icon: "maximize", label: ps.fit, run: p.zoom.fit, testId: "board-play-fit" },
      ]
    : [];
  const sep = (id: string): MenuItem => ({ id, label: "", run: () => undefined, sep: true });
  const items: MenuItem[] = [...rest.map(asItem)];
  if (own.length > 0) items.push(...(items.length > 0 ? [sep("own-sep")] : []), ...own);
  if (zooms.length > 0) items.push(...(items.length > 0 ? [sep("zoom-sep")] : []), ...zooms);
  if (p.extra && p.extra.length > 0) items.push(...(items.length > 0 ? [sep("extra-sep")] : []), ...p.extra);

  // The scenes' menu: each a choice, the one shown checked.
  const sceneId = play ? "board-play-scene" : "board-scene-bar-scene";
  const sceneName = p.scenes.find((s) => s.id === p.scene)?.name ?? p.title;
  const sceneItems: MenuItem[] = p.scenes.map((s) => ({ id: `scene-${s.id}`, label: s.name, run: () => p.onScene(s.id), checked: s.id === p.scene, testId: `${sceneId}-${s.id}` }));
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
  const modes = row.filter((e) => e.group === "mode");
  const others = row.filter((e) => e.group !== "mode");

  return (
    <div className={`board-play-bar board-table-bar is-${p.mode}${narrow ? " is-narrow" : ""}${p.className ? ` ${p.className}` : ""}`} ref={bar} role="toolbar" aria-label={p.title} data-testid={p.testId} data-shown={row.length} data-rest={rest.length}>
      {p.scenes.length > 1 || sceneActs.length > 0 || p.railed ? (
        <BarMore
          ps={ps}
          items={sceneItems}
          open={scenesOpen}
          setOpen={setScenesOpen}
          sheet={p.sheet === true}
          testId={sceneId}
          tip={bind("scene", ps.scene, sceneName)}
          label={`${ps.scene}: ${sceneName}`}
          menuLabel={ps.scene}
          className="board-play-scenes"
          divider={false}
          value={p.scene}
          trigger={
            <>
              <span className="board-play-scene-name">{sceneName}</span>
              <Ico name="chevronDown" />
            </>
          }
        />
      ) : (
        <h2 className="board-play-title">{p.title}</h2>
      )}
      {p.windowed !== undefined && (
        <span className="board-play-as" data-testid="board-play-as">
          {ps.asPlayer(p.windowed)}
        </span>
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
        {modes.length > 0 && (
          <span className="tbar-mode" role="group" aria-label={ps.modeGroup} data-testid={`${pre}-mode`}>
            {modes.map(button)}
          </span>
        )}
        {others.map((e) => (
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
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = Array.from(box.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []);
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[(at + step + all.length) % all.length]?.focus();
  };
  return (
    <span className={`tbar-slot tbar-more-wrap${className ? ` ${className}` : ""}`} onKeyDown={onKey}>
      {divider && <span className="tbar-div" aria-hidden="true" />}
      <button ref={button} type="button" className={`tbar-btn ${trigger ? "is-chip" : "is-more"}`} aria-label={label ?? ps.more} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} data-testid={testId} data-value={value} {...tip}>
        {trigger ?? <Ico name="more" />}
      </button>
      {open && (
        <>
          {sheet && <div className="tbar-sheet-veil" aria-hidden="true" />}
          <div ref={box} className={`vtt-menu tbar-menu${sheet ? " is-sheet" : ""}`} role="menu" aria-label={menuLabel ?? ps.more} data-testid={`${testId}-menu`}>
            {items.map((it) =>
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
                    // A choice made: the focus back on its chip, as a select keeps it.
                    if (it.checked === undefined) setOpen(false);
                    else close();
                    it.run();
                  }}
                >
                  {(it.icon || it.d) && <Ico {...(it.icon ? { name: it.icon } : {})} {...(it.d ? { d: it.d } : {})} />}
                  <span>{it.label}</span>
                </button>
              ),
            )}
          </div>
        </>
      )}
    </span>
  );
}
