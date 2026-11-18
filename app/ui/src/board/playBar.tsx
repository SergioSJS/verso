// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The table's bar (ADR 0121 P0-4, P0-5; item 16; the gate's D5): one row
// docked above the board's canvas and Play's stage alike, in the same
// place for both modes, for the scene nearest the view's middle (a menu
// when the board has several). Its first verb is ▶ Jogar in Prepare and
// Preparar in Play (a player: "Ver o board", then "Meu token"); the rest
// keep one order — Paredes · Névoa · Grade… · Pausar · Régua (Prepare) ·
// Trazer todos · Chamar todos · Janela dos jogadores; the game master's
// line of where the players are sits between the title and the verbs. In Prepare it carries the walls
// and fog editors and the ruler; in Play the walls' switch and the fog's
// quick verbs, "Revelar tudo…" last and asked first (the gate's D6).
// It never wraps: its pane's width picks the form — from 900 px an icon
// and a word, from 560 px icons only (the words their tooltip and name),
// under it the first four and "Mais" in the same order (one order on
// every size); a bar whose words still do not fit steps down a form. The
// zoom is on Play's stage, except behind "Mais" on a narrow pane.

import { type JSX, useLayoutEffect, useRef, useState } from "react";
import { type PlayStrings } from "./playStrings";
import { ICO } from "./tools";
import { type IconName } from "../icons";
import { type VttItem, VttButton, VttMenu } from "./vttUi";
import { type WhereLine } from "./useWhere";
import { WhereLineView, whereItems } from "./whereLine";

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
  /** ▶ Jogar (Prepare), Preparar or "Ver o board" (Play). */
  first?: (Act & { icon?: IconName; d?: string; primary?: boolean; testId: string }) | undefined;
  /** "Meu token": the camera to the viewer's own token (Play, a player). */
  mine?: Act | undefined;
  /** The walls: the editor in Prepare, shown or not in Play. */
  walls?: Toggle | undefined;
  /** The walls shown or not, beside the editor (Prepare). */
  seen?: Toggle | undefined;
  /** The fog: the editor in Prepare; Play's quick verbs. */
  fog?: Toggle | undefined;
  /** The players' sight outlined, on or off (the game master's, a scene with vision). */
  sight?: Toggle | undefined;
  /** Explorar or see all (solo play, a scene with vision). */
  explore?: Toggle | undefined;
  /** Turn token vision on in a scene that has none (the game master's). */
  visionOn?: Act | undefined;
  fogPlay?: { count: string; cover: () => void; reveal: () => void; edit: () => void } | undefined;
  grid?: Act | undefined;
  pause?: Toggle | undefined;
  ruler?: Toggle | undefined;
  bring?: Act | undefined;
  /** "Call everyone" to this scene, whichever board they are on (ADR 0121 item 13). */
  callAll?: Act | undefined;
  window?: Act | undefined;
  /** Where the players are: the game master's one line (behind "More" on a narrow bar). */
  where?: WhereLine | undefined;
  /** Play's zoom, shown here only behind "Mais" on a narrow pane. */
  zoom?: { in: () => void; out: () => void; fit: () => void } | undefined;
  full?: { on: boolean; toggle: () => void } | undefined;
};

type Entry = { id: string; icon?: IconName; d?: string; label: string; title?: string | undefined; run: () => void; pressed?: boolean | undefined; primary?: boolean; testId: string; menu?: VttItem[] };

/** How many verbs a narrow pane shows before "Mais". */
export const NARROW_SHOWN = 4;
/** The pane's widths where the bar changes form (px). */
export const BAR_FORMS = { words: 900, icons: 560 } as const;

/** The form for a pane `w` px wide: 0 words, 1 icons, 2 narrow. */
export const formOf = (w: number): 0 | 1 | 2 => (w >= BAR_FORMS.words ? 0 : w >= BAR_FORMS.icons ? 1 : 2);

export function PlayBar(p: PlayBarProps): JSX.Element {
  const { ps } = p;
  const [menu, setMenu] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [squeeze, setSqueeze] = useState(0);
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
      setSqueeze(0);
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const form = Math.min(2, (width > 0 ? formOf(width) : 0) + squeeze) as 0 | 1 | 2;
  // Words that still do not fit in a row: one form down.
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el || form >= 2 || width <= 0) return;
    if (el.scrollWidth > el.clientWidth + 1) setSqueeze((n) => n + 1);
  });

  const play = p.mode === "play";
  const pre = play ? "board-play" : "board-scene-bar";
  const entries: Entry[] = [];
  if (p.first) entries.push({ id: "first", ...(p.first.icon ? { icon: p.first.icon } : {}), ...(p.first.d ? { d: p.first.d } : {}), label: p.first.label, title: p.first.title, run: p.first.run, primary: p.first.primary === true, testId: p.first.testId });
  if (p.mine) entries.push({ id: "mine", d: ICO.bring, label: p.mine.label, title: p.mine.title, run: p.mine.run, testId: "board-play-mine" });
  if (p.walls) entries.push({ id: "walls", d: ICO.walls, label: p.walls.label, title: p.walls.title, run: p.walls.run, pressed: p.walls.on, testId: play ? "board-play-walls" : "board-scene-bar-walls-edit" });
  if (p.seen) entries.push({ id: "seen", icon: p.seen.on ? "eye" : "eyeOff", label: p.seen.label, title: p.seen.title, run: p.seen.run, pressed: p.seen.on, testId: "board-scene-bar-walls" });
  if (p.fog) entries.push({ id: "fog", d: ICO.fog, label: p.fog.label, title: p.fog.title, run: p.fog.run, pressed: p.fog.on, testId: "board-scene-bar-fog" });
  if (p.fogPlay)
    entries.push({
      id: "fog",
      d: ICO.fog,
      label: ps.fog,
      title: ps.fogTitle,
      run: () => setMenu(menu === "fog" ? null : "fog"),
      testId: "board-play-fog",
      // Painting first, covering next; revealing all apart and last, asked
      // first (one stray tap showed the whole dungeon to every player).
      menu: [
        { id: "count", label: p.fogPlay.count, run: () => undefined, note: true },
        { id: "edit", icon: "edit", label: ps.fogEdit, title: ps.fogEditTitle, run: p.fogPlay.edit, testId: "board-play-fog-edit" },
        { id: "cover", icon: "eyeOff", label: ps.fogCoverAll, run: p.fogPlay.cover, testId: "board-play-fog-cover-all" },
        { id: "sep", label: "", run: () => undefined, sep: true },
        { id: "reveal", icon: "eye", label: ps.fogRevealAll, title: ps.fogRevealAllTitle, run: p.fogPlay.reveal, testId: "board-play-fog-reveal-all" },
      ],
    });
  if (p.grid) entries.push({ id: "grid", d: ICO.grid, label: p.grid.label, title: p.grid.title, run: p.grid.run, testId: play ? "board-play-grid-settings" : "board-scene-bar-settings" });
  if (p.pause) entries.push({ id: "pause", d: p.pause.on ? ICO.resume : ICO.pause, label: p.pause.label, title: p.pause.title, run: p.pause.run, pressed: p.pause.on, testId: `${pre}-pause` });
  if (p.explore) entries.push({ id: "explore", icon: "eye", label: p.explore.label, title: p.explore.title, run: p.explore.run, pressed: p.explore.on, testId: "board-play-explore" });
  if (p.visionOn) entries.push({ id: "visionOn", icon: "eye", label: p.visionOn.label, title: p.visionOn.title, run: p.visionOn.run, testId: play ? "board-play-vision-on" : "board-scene-bar-vision-on" });
  if (p.sight) entries.push({ id: "sight", icon: "eye", label: p.sight.label, title: p.sight.title, run: p.sight.run, pressed: p.sight.on, testId: play ? "board-play-sight" : "board-scene-bar-sight" });
  if (p.ruler) entries.push({ id: "ruler", d: ICO.ruler, label: p.ruler.label, title: p.ruler.title, run: p.ruler.run, pressed: p.ruler.on, testId: `${pre}-ruler` });
  if (p.bring) entries.push({ id: "bring", d: ICO.bring, label: p.bring.label, title: p.bring.title, run: p.bring.run, testId: `${pre}-bring` });
  if (p.callAll) entries.push({ id: "callAll", icon: "bell", label: p.callAll.label, title: p.callAll.title, run: p.callAll.run, testId: `${pre}-call-all` });
  if (p.window) entries.push({ id: "window", d: ICO.window, label: p.window.label, title: p.window.title, run: p.window.run, testId: `${pre}-window` });
  const zooms: Entry[] = p.zoom
    ? [
        { id: "out", icon: "zoomOut", label: ps.zoomOut, run: p.zoom.out, testId: "board-play-out" },
        { id: "in", icon: "zoomIn", label: ps.zoomIn, run: p.zoom.in, testId: "board-play-in" },
        { id: "fit", icon: "maximize", label: ps.fit, run: p.zoom.fit, testId: "board-play-fit" },
      ]
    : [];

  const button = (e: Entry, compact: boolean): JSX.Element => {
    const b = (toggle?: () => void): JSX.Element => (
      <VttButton
        key={e.id}
        {...(e.icon ? { icon: e.icon } : {})}
        {...(e.d ? { d: e.d } : {})}
        label={e.label}
        title={e.title}
        compact={compact}
        primary={e.primary === true}
        pressed={e.pressed}
        onClick={toggle ?? e.run}
        testId={e.testId}
        ariaHaspopup={e.menu !== undefined}
        ariaExpanded={e.menu ? menu === e.id : undefined}
      />
    );
    return e.menu ? <VttMenu key={e.id} label={e.label} items={e.menu} open={menu === e.id} setOpen={(v) => setMenu(v ? e.id : null)} button={(t) => b(t)} testId={`${e.testId}-menu`} /> : b();
  };

  const narrow = form === 2;
  // ▶ Jogar keeps its word on a pane wide enough for icons: it is the way in.
  const compactOf = (e: Entry): boolean => form >= 1 && !(e.primary && form === 1);
  const shown = narrow ? entries.slice(0, NARROW_SHOWN) : entries;
  const rest = narrow ? [...entries.slice(NARROW_SHOWN), ...zooms] : [];
  // A verb behind "Mais" with a menu of its own opens its items in place.
  const restOwn: VttItem[] = rest.flatMap((e) => (e.menu ? e.menu.filter((m) => !m.note && !m.sep).map((m) => ({ ...m, label: `${e.label}: ${m.label}` })) : [{ id: e.id, ...(e.icon ? { icon: e.icon } : {}), ...(e.d ? { d: e.d } : {}), label: e.label, title: e.title, run: e.run, pressed: e.pressed, testId: e.testId }]));
  // Where the players are, behind "More" on a narrow bar, after the verbs.
  const restItems: VttItem[] = p.where && narrow ? [...restOwn, ...whereItems(p.where)] : restOwn;
  return (
    <div className={`board-play-bar board-table-bar is-${p.mode} is-form-${form}${p.className ? ` ${p.className}` : ""}`} ref={bar} role="toolbar" aria-label={p.title} data-testid={p.testId} data-form={form}>
      {p.scenes.length > 1 ? (
        <label className="board-play-scenes">
          <span className="sr-only">{ps.scene}</span>
          <select value={p.scene} onChange={(e) => p.onScene(e.target.value)} data-testid={play ? "board-play-scene" : "board-scene-bar-scene"}>
            {p.scenes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <h2 className="board-play-title">{p.title}</h2>
      )}
      {p.windowed !== undefined && (
        <span className="board-play-as" data-testid="board-play-as">
          {ps.asPlayer(p.windowed)}
        </span>
      )}
      {p.where && !narrow ? <WhereLineView line={p.where} /> : <span className="board-play-spacer" />}
      <span className="board-play-acts">{shown.map((e) => button(e, compactOf(e)))}</span>
      {restItems.length > 0 && (
        <VttMenu label={ps.more} items={restItems} open={menu === "more"} setOpen={(v) => setMenu(v ? "more" : null)} testId={play ? "board-play-more-menu" : "board-scene-bar-more-menu"} button={(t) => <VttButton icon="more" label={ps.more} compact onClick={t} ariaHaspopup ariaExpanded={menu === "more"} testId={play ? "board-play-more" : "board-scene-bar-more"} />} />
      )}
      {p.full && <VttButton icon="maximize" label={p.full.on ? ps.exitFullscreen : ps.fullscreen} title={`${p.full.on ? ps.exitFullscreen : ps.fullscreen} (F)`} compact pressed={p.full.on} onClick={p.full.toggle} className="board-play-full" testId="board-play-full" />}
    </div>
  );
}
