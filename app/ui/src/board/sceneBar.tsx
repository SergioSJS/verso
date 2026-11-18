// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The scene's bar on the board (ADR 0121 P0-5): words with icons at the
// scene's top edge, in one order — ▶ Jogar · Grade… · Paredes · (show the
// walls) · Névoa · Pausar · Régua · Trazer todos · Janela dos jogadores.
// The table's verbs left Excalidraw's top-right toolbar for here (that
// toolbar is the board's again) and for the phone's ⋯ sheet, where a
// phone's bar keeps ▶ Jogar, the grid and the walls shown or not (as
// icons). Who does not run the scene (a player) gets ▶ Jogar and the ruler.

import { type JSX } from "react";
import { ICO } from "./tools";
import { type SceneStrings } from "./sceneStrings";
import { VttButton } from "./vttUi";

type Switch = { on: boolean; toggle: () => void };
type Act = { run: () => void; label: string; title: string };

/** What the play view adds to a scene's bar (`playLayer.tsx`), read when
 *  the bar is drawn. */
export type PlayBar = { play: () => void; pause?: (Switch & { label: string; title: string }) | undefined; bring?: Act | undefined; window?: Act | undefined };

export type SceneBarProps = {
  ss: SceneStrings;
  id: string;
  name: string;
  /** Who runs the scene (the game master, a co-game-master). */
  runs: boolean;
  phone: boolean;
  nameWidth: number;
  settings: () => void;
  walls: Switch | null;
  seen: Switch | null;
  fog: Switch | null;
  ruler: (Switch & { title: string }) | null;
  play: { current: ((scene: string) => PlayBar | null) | null };
};

export function SceneBar({ ss, id, name, runs, phone, nameWidth, settings, walls, seen, fog, ruler, play }: SceneBarProps): JSX.Element {
  const p = play.current?.(id) ?? null;
  return (
    <div className={`board-scene-bar${runs ? "" : " is-player"}`} role="toolbar" aria-label={ss.sceneBar(name)} style={{ ["--name" as string]: `${nameWidth}px` }} data-testid={runs ? "board-scene-bar" : "board-scene-bar-player"}>
      {p && <VttButton d={ICO.resume} label={ss.barPlay} title={ss.barPlayTitle} primary onClick={p.play} testId="board-scene-bar-play" />}
      {runs && <VttButton d={ICO.grid} label={ss.barGrid} title={ss.sceneSettingsTitle} compact={phone} onClick={settings} testId="board-scene-bar-settings" />}
      {runs && !phone && walls && <VttButton d={ICO.walls} label={ss.barWalls} title={ss.barWallsTitle} pressed={walls.on} onClick={walls.toggle} testId="board-scene-bar-walls-edit" />}
      {runs && seen && <VttButton icon={seen.on ? "eye" : "eyeOff"} label={seen.on ? ss.barWallsHide : ss.barWallsShow} title={ss.wallsShownTitle} compact pressed={seen.on} onClick={seen.toggle} testId="board-scene-bar-walls" />}
      {runs && !phone && fog && <VttButton d={ICO.fog} label={ss.barFog} title={ss.barFogTitle} pressed={fog.on} onClick={fog.toggle} testId="board-scene-bar-fog" />}
      {runs && !phone && p?.pause && <VttButton d={p.pause.on ? ICO.resume : ICO.pause} label={p.pause.label} title={p.pause.title} pressed={p.pause.on} onClick={p.pause.toggle} testId="board-scene-bar-pause" />}
      {ruler && !phone && <VttButton d={ICO.ruler} label={ss.ruler} title={ruler.title} pressed={ruler.on} onClick={ruler.toggle} testId="board-scene-bar-ruler" />}
      {runs && !phone && p?.bring && <VttButton d={ICO.bring} label={p.bring.label} title={p.bring.title} compact onClick={p.bring.run} testId="board-scene-bar-bring" />}
      {runs && !phone && p?.window && <VttButton d={ICO.window} label={p.window.label} title={p.window.title} compact onClick={p.window.run} testId="board-scene-bar-window" />}
    </div>
  );
}
