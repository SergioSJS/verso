// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The play view's bar (ADR 0121 P0-4, P0-5; item 16): the scene's name (a
// menu when the board has several), then in one order — Preparar (or "Ver
// o board" for a player), Paredes (the game master's switch), Névoa (his
// quick verbs and the count of what is covered), Grade…, Pausar, Trazer
// todos, Janela dos jogadores, the zoom. An icon and a word each; on a
// phone the first ones as icons with their words as names, the rest behind
// "Mais" in the same order (one order on every size), so nothing is hidden
// without a way to it.

import { type JSX, useState } from "react";
import { type PlayStrings } from "./playStrings";
import { ICO } from "./tools";
import { type IconName } from "../icons";
import { type VttItem, VttButton, VttMenu } from "./vttUi";

type Act = { label: string; title?: string; run: () => void };

export type PlayBarProps = {
  ps: PlayStrings;
  title: string;
  scenes: readonly { id: string; name: string }[];
  scene: string;
  onScene: (id: string) => void;
  phone: boolean;
  /** The player window: whose eyes it shows. */
  windowed?: string | undefined;
  /** Preparar (who runs the scene: the board to edit), or "Ver o board". */
  prepare?: (Act & { icon: IconName }) | undefined;
  walls?: { on: boolean; toggle: () => void } | undefined;
  fog?: { count: string; cover: () => void; reveal: () => void; edit: () => void } | undefined;
  grid?: (() => void) | undefined;
  pause?: { on: boolean; toggle: () => void; label: string; title: string } | undefined;
  bring?: Act | undefined;
  window?: Act | undefined;
  zoom: { in: () => void; out: () => void; fit: () => void };
  full?: { on: boolean; toggle: () => void } | undefined;
};

type Entry = { id: string; icon?: IconName; d?: string; label: string; title?: string; run: () => void; pressed?: boolean; testId: string; menu?: VttItem[] };

/** How many of the bar's verbs a phone shows as icons before "Mais". */
const PHONE_SHOWN = 4;

export function PlayBar(p: PlayBarProps): JSX.Element {
  const { ps } = p;
  const [menu, setMenu] = useState<string | null>(null);
  const entries: Entry[] = [];
  if (p.prepare) entries.push({ id: "prepare", icon: p.prepare.icon, label: p.prepare.label, title: p.prepare.title, run: p.prepare.run, testId: "board-play-prepare" });
  if (p.walls) entries.push({ id: "walls", d: ICO.walls, label: ps.walls, title: ps.wallsTitle, run: p.walls.toggle, pressed: p.walls.on, testId: "board-play-walls" });
  if (p.fog)
    entries.push({
      id: "fog",
      d: ICO.fog,
      label: ps.fog,
      title: ps.fogTitle,
      run: () => setMenu(menu === "fog" ? null : "fog"),
      testId: "board-play-fog",
      menu: [
        { id: "count", label: p.fog.count, run: () => undefined, note: true },
        { id: "reveal", icon: "eye", label: ps.fogRevealAll, run: p.fog.reveal, testId: "board-play-fog-reveal-all" },
        { id: "cover", icon: "eyeOff", label: ps.fogCoverAll, run: p.fog.cover, testId: "board-play-fog-cover-all" },
        { id: "edit", icon: "edit", label: ps.fogEdit, title: ps.fogEditTitle, run: p.fog.edit, testId: "board-play-fog-edit" },
      ],
    });
  if (p.grid) entries.push({ id: "grid", d: ICO.grid, label: ps.grid, title: ps.gridTitle, run: p.grid, testId: "board-play-grid-settings" });
  if (p.pause) entries.push({ id: "pause", d: p.pause.on ? ICO.resume : ICO.pause, label: p.pause.label, title: p.pause.title, run: p.pause.toggle, pressed: p.pause.on, testId: "board-play-pause" });
  if (p.bring) entries.push({ id: "bring", d: ICO.bring, label: p.bring.label, title: p.bring.title, run: p.bring.run, testId: "board-play-bring" });
  if (p.window) entries.push({ id: "window", d: ICO.window, label: p.window.label, title: p.window.title, run: p.window.run, testId: "board-play-window" });
  const zooms: Entry[] = [
    { id: "out", icon: "zoomOut", label: ps.zoomOut, run: p.zoom.out, testId: "board-play-out" },
    { id: "in", icon: "zoomIn", label: ps.zoomIn, run: p.zoom.in, testId: "board-play-in" },
    { id: "fit", icon: "maximize", label: ps.fit, run: p.zoom.fit, testId: "board-play-fit" },
  ];

  const button = (e: Entry, compact: boolean): JSX.Element => {
    const b = (toggle?: () => void): JSX.Element => (
      <VttButton
        key={e.id}
        {...(e.icon ? { icon: e.icon } : {})}
        {...(e.d ? { d: e.d } : {})}
        label={e.label}
        title={e.title}
        compact={compact}
        pressed={e.pressed}
        onClick={toggle ?? e.run}
        testId={e.testId}
        ariaHaspopup={e.menu !== undefined}
        ariaExpanded={e.menu ? menu === e.id : undefined}
      />
    );
    return e.menu ? <VttMenu key={e.id} label={e.label} items={e.menu} open={menu === e.id} setOpen={(v) => setMenu(v ? e.id : null)} button={(t) => b(t)} testId={`${e.testId}-menu`} /> : b();
  };

  const shown = p.phone ? entries.slice(0, PHONE_SHOWN) : entries;
  const rest = p.phone ? [...entries.slice(PHONE_SHOWN), ...zooms] : [];
  // A verb behind "Mais" with a menu of its own opens its items in place.
  const restItems: VttItem[] = rest.flatMap((e) => (e.menu ? e.menu.filter((m) => !m.note).map((m) => ({ ...m, label: `${e.label}: ${m.label}` })) : [{ id: e.id, ...(e.icon ? { icon: e.icon } : {}), ...(e.d ? { d: e.d } : {}), label: e.label, title: e.title, run: e.run, pressed: e.pressed, testId: e.testId }]));
  return (
    <div className="board-play-bar" role="toolbar" aria-label={p.title}>
      <h2 className="board-play-title">{p.title}</h2>
      {p.windowed !== undefined && (
        <span className="board-play-as" data-testid="board-play-as">
          {ps.asPlayer(p.windowed)}
        </span>
      )}
      {p.scenes.length > 1 && (
        <label className="board-play-scenes">
          <span className="sr-only">{ps.scene}</span>
          <select value={p.scene} onChange={(e) => p.onScene(e.target.value)} data-testid="board-play-scene">
            {p.scenes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <span className="board-play-spacer" />
      <span className="board-play-acts">{shown.map((e) => button(e, p.phone))}</span>
      {p.fog && !p.phone && (
        <span className="board-play-count" data-testid="board-play-fog-count">
          {p.fog.count}
        </span>
      )}
      {!p.phone && <span className="board-play-zoom">{zooms.map((e) => button(e, true))}</span>}
      {restItems.length > 0 && (
        <VttMenu label={ps.more} items={restItems} open={menu === "more"} setOpen={(v) => setMenu(v ? "more" : null)} testId="board-play-more-menu" button={(t) => <VttButton icon="more" label={ps.more} compact onClick={t} ariaHaspopup ariaExpanded={menu === "more"} testId="board-play-more" />} />
      )}
      {p.full && <VttButton icon="maximize" label={p.full.on ? ps.exitFullscreen : ps.fullscreen} title={`${p.full.on ? ps.exitFullscreen : ps.fullscreen} (F)`} compact pressed={p.full.on} onClick={p.full.toggle} className="board-play-full" testId="board-play-full" />}
    </div>
  );
}
