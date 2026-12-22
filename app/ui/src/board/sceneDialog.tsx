// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's settings (ADR 0121 step T1): what does not need the map in
// view — the grid's type, the units and diagonals, snapping and numbers —
// set by fields, so that a keyboard and a screen reader do all of it. The
// grid's size, place, turn and look are set over the map in the grid
// aligner's strip (useGridAlign.tsx, decided 2026-11-19), which the first
// button opens; "Follow the map" / "Keep the grid here" when the scene no
// longer lies as it was aligned. To the
// game master, the switch "Players may annotate here" and "Clear the
// players' annotations" (ADR 0121 T10b), token vision (T12): a change
// of who shares sight is asked first, saying who gains what; and the map
// lock (*Mapa travado*, mapLock.ts, 2026-11-20), the scene's weather
// (weatherFields.tsx, item 11), and *Mostrar meu cursor aos jogadores*
// (masterCursor.ts, ADR 0124 I6).

import { type JSX, useEffect, useRef, useState } from "react";
import { type Diagonals, type Drift, type Grid, type GridType, gridless as noGrid, isGridless, MAX_CELL, MIN_CELL, numberText } from "./scene";
import { type AnnotateStrings } from "./annotateStrings";
import { type SceneStrings } from "./sceneStrings";
import { type SceneVision } from "./vision";
import { ScopeAsk, SceneVisionFields, VisionOffAsk } from "./visionFields";
import { type VisionStrings } from "./visionStrings";
import { type AmbienceStrings } from "./ambienceStrings";
import { type Weather } from "./weather";
import { WeatherFields } from "./weatherFields";
import { type LightLook, LightLookFields } from "./lightLookFields";
import { type LightStrings } from "./lightStrings";
import { distanceOf } from "./sceneDistance";

export type SceneDialogProps = {
  ss: SceneStrings;
  lang: string;
  name: string;
  grid: Grid | null;
  drift: Drift;
  /** The players' annotations (T10b): shown only to who runs the scene. */
  players?: { as: AnnotateStrings; on: boolean; count: number; onClear: () => void };
  /** Token vision (T12): the game master's alone. `table`: at a table, where
   *  a change of scope merges the players' memories (asked first); `bare`:
   *  the fog leaves some of the scene uncovered, which vision going off
   *  would show the players (asked first too). */
  vision?: { vs: VisionStrings; now: SceneVision | null; table: boolean; bare: boolean };
  /** What *Deixar de ser cena* undoes, asked first: something of the scene
   *  goes with it (`loses`), and the players are shown what the fog and the
   *  vision hid (`shows`: then hiding it all from them is offered). */
  unmake: { loses: boolean; shows: boolean };
  /** The map lock (mapLock.ts): who runs a scene that has a map. */
  mapLock?: { label: string; hint: string; on: boolean };
  /** *Show my cursor to players* (masterCursor.ts, ADR 0124 I6): who runs the scene. */
  cursor?: { label: string; hint: string; on: boolean } | undefined;
  /** The scene's weather (item 11): who runs the scene. */
  weather?: { as: AmbienceStrings; now: Weather | null } | undefined;
  /** How the scene's light looks (item 11, decided 2026-11-21): who runs the scene. */
  light?: { ls: LightStrings; now: LightLook } | undefined;
  /** `weather`: the scene's weather now (none: null), undefined where it is not set here; `light` and `cursorOn` likewise; `cover`: the scene covered whole with fog first. */
  onApply: (grid: Grid | null, annotate: boolean, vision: SceneVision | null, mapLocked: boolean | null, weather?: Weather | null, light?: LightLook, cursorOn?: boolean, cover?: boolean) => void;
  /** The grid aligner (useGridAlign.tsx): the size, the place, the turn and the look are set over the map. */
  onAlign: () => void;
  onFollow: () => void;
  onKeep: () => void;
  /** `hide`: what the scene holds is hidden from the players in the same step. */
  onUnmake: (hide: boolean) => void;
  onClose: () => void;
};

export function SceneDialog({ ss, lang, name, grid, drift, players, vision, mapLock, cursor, weather, light, unmake, onApply, onAlign, onFollow, onKeep, onUnmake, onClose }: SceneDialogProps): JSX.Element {
  // "Sem grade" (2026-11-19): a grid neither drawn nor snapped to, kept for
  // its scale; an older scene with no grid at all opens so too.
  const [type, setType] = useState<GridType | "none">(isGridless(grid) ? "none" : (grid?.type ?? "square"));
  const [annotate, setAnnotate] = useState(players?.on ?? true);
  const [locked, setLocked] = useState(mapLock?.on ?? true);
  const lockOut = mapLock ? locked : null;
  const [pointer, setPointer] = useState(cursor?.on ?? false);
  const pointerOut = cursor ? pointer : undefined;
  const [sees, setSees] = useState<SceneVision | null>(vision?.now ?? null);
  const [askScope, setAskScope] = useState(false);
  const [askOff, setAskOff] = useState(false);
  const [askUnmake, setAskUnmake] = useState(false);
  const [sky, setSky] = useState<Weather | null>(weather?.now ?? null);
  const skyOut = weather ? sky : undefined;
  const [look, setLook] = useState<LightLook | null>(light?.now ?? null);
  const lookOut = light && look ? look : undefined;
  const [asking, setAsking] = useState(false);
  const base = grid ?? noGrid(lang);
  const [g, setG] = useState<Grid>(base);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("select, input, button")?.focus();
  }, []);
  const set = <K extends keyof Grid>(k: K, v: Grid[K]): void => setG((was) => ({ ...was, [k]: v }));
  // The distance as typed (sceneDistance.ts): the field keeps the person's
  // text while it is edited, the grid takes each value that reads.
  const [distanceText, setDistanceText] = useState<string | null>(null);
  const size = Math.min(MAX_CELL, Math.max(MIN_CELL, g.size));
  const result = (): Grid | null => (type === "none" ? { ...g, size, shown: false, snap: false } : { ...g, type, size });
  const apply = (cover?: true): void => onApply(result(), annotate, vision ? sees : null, lockOut, skyOut, lookOut, pointerOut, cover);
  const id = (k: string): string => `scene-${k}`;
  const field = (k: string, label: string, input: JSX.Element, hint?: string): JSX.Element => (
    <label className="board-scene-field" htmlFor={id(k)}>
      <span>{label}</span>
      {input}
      {hint && <small>{hint}</small>}
    </label>
  );
  const gridless = type === "none";
  return (
    <div
      className="board-export board-scene-dialog"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="board-export-box" role="dialog" aria-modal="true" aria-label={ss.dialogTitle(name)} ref={box} data-testid="board-scene-dialog">
        <h2>{ss.dialogTitle(name)}</h2>
        {drift !== "ok" && (
          <div className="board-scene-drift" role="status">
            <p>{ss.drift[drift]}</p>
            <div className="board-export-actions">
              {drift !== "gone" && (
                <button type="button" title={ss.followTitle} onClick={onFollow} data-testid="board-scene-follow">
                  {ss.follow}
                </button>
              )}
              <button type="button" title={ss.keepTitle} onClick={onKeep} data-testid="board-scene-keep">
                {ss.keep}
              </button>
            </div>
          </div>
        )}
        <div className="board-scene-grid-fields">
          <fieldset className="board-scene-look">
            <legend>{gridless ? ss.scale : ss.sizeAndPlace}</legend>
            {gridless && <small className="board-scene-hint" data-testid="board-scene-nogrid-hint">{ss.noGridHint}</small>}
            <div className="board-export-actions">
              <button type="button" className="primary" title={ss.alignTitle} onClick={() => onAlign()} data-testid="board-scene-align">
                {ss.alignClicks}
              </button>
            </div>
            {field(
              "type",
              ss.gridType,
              <select
                id={id("type")}
                value={type}
                onChange={(e) => {
                  const to = e.target.value as GridType | "none";
                  // Out of "Sem grade", the grid is drawn and snapped to again.
                  if (type === "none" && to !== "none") setG((was) => ({ ...was, type: to, shown: true, snap: true }));
                  else if (to !== "none") set("type", to);
                  setType(to);
                }}
                data-testid="board-scene-type"
              >
                <option value="square">{ss.square}</option>
                <option value="hex-pointy">{ss.hexPointy}</option>
                <option value="hex-flat">{ss.hexFlat}</option>
                <option value="none">{ss.noGrid}</option>
              </select>,
            )}
          </fieldset>
          <>
              <fieldset className="board-scene-look">
                <legend>{ss.measures}</legend>
                <div className="board-scene-pair">
                  {field("distance", ss.distance, <input
                      id={id("distance")}
                      type="text"
                      inputMode="decimal"
                      value={distanceText ?? numberText(g.distance, lang)}
                      onChange={(e) => {
                        setDistanceText(e.target.value);
                        const n = distanceOf(e.target.value);
                        if (n !== null) set("distance", n);
                      }}
                      onBlur={() => setDistanceText(null)}
                    />)}
                  {field("unit", ss.unit, <input id={id("unit")} type="text" maxLength={16} value={g.unit} onChange={(e) => set("unit", e.target.value)} />)}
                </div>
                {(type === "square" || (gridless && g.type === "square")) &&
                  field(
                    "diagonals",
                    ss.diagonals,
                    <select id={id("diagonals")} value={g.diagonals} onChange={(e) => set("diagonals", e.target.value as Diagonals)}>
                      <option value="5-10-5">{ss.diag5105}</option>
                      <option value="equal">{ss.diagEqual}</option>
                      <option value="euclid">{ss.diagEuclid}</option>
                    </select>,
                  )}
              </fieldset>
              {!gridless && <fieldset className="board-scene-look">
                <legend>{ss.more}</legend>
                <label className="board-scene-check">
                  <input type="checkbox" checked={g.snap} onChange={(e) => set("snap", e.target.checked)} data-testid="board-scene-snap" /> {ss.snap}
                </label>
                <label className="board-scene-check">
                  <input type="checkbox" checked={g.numbers} onChange={(e) => set("numbers", e.target.checked)} /> {ss.numbers}
                </label>
              </fieldset>}
            </>
        </div>
        {mapLock && (
          <fieldset className="board-scene-look" data-testid="board-scene-map">
            <label className="board-scene-check">
              <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} aria-describedby={id("map-lock-hint")} data-testid="board-scene-map-lock" /> {mapLock.label}
            </label>
            <small className="board-scene-hint" id={id("map-lock-hint")}>
              {mapLock.hint}
            </small>
          </fieldset>
        )}
        {players && (
          <fieldset className="board-scene-look" data-testid="board-scene-players">
            <label className="board-scene-check">
              <input type="checkbox" checked={annotate} onChange={(e) => setAnnotate(e.target.checked)} aria-describedby={id("annotate-hint")} data-testid="board-scene-annotate" /> {players.as.annotate}
            </label>
            <small className="board-scene-hint" id={id("annotate-hint")}>
              {players.as.annotateHint}
            </small>
            {asking ? (
              <div className="board-export-actions" role="group" aria-label={players.as.clearAsk(players.count)}>
                <span role="status">{players.as.clearAsk(players.count)}</span>
                <button type="button" onClick={() => setAsking(false)} data-testid="board-scene-clear-no">
                  {players.as.clearNo}
                </button>
                <button type="button" className="primary" onClick={players.onClear} data-testid="board-scene-clear-yes">
                  {players.as.clearYes}
                </button>
              </div>
            ) : (
              <div className="board-export-actions">
                <button type="button" title={players.as.clearTitle} disabled={players.count === 0} onClick={() => setAsking(true)} data-testid="board-scene-clear">
                  {players.count === 0 ? players.as.clearNone : players.as.clear(players.count)}
                </button>
              </div>
            )}
          </fieldset>
        )}
        {cursor && (
          // One switch: no group of its own for a screen reader to announce
          // unnamed (Fable 2026-11-22 ui M12); the frame kept.
          <div className="board-scene-look" data-testid="board-scene-cursor-set">
            <label className="board-scene-check">
              <input type="checkbox" checked={pointer} onChange={(e) => setPointer(e.target.checked)} aria-describedby={id("cursor-hint")} data-testid="board-scene-cursor" /> {cursor.label}
            </label>
            <small className="board-scene-hint" id={id("cursor-hint")}>
              {cursor.hint}
            </small>
          </div>
        )}
        {weather && <WeatherFields as={weather.as} value={sky} onChange={setSky} />}
        {light && look && <LightLookFields ls={light.ls} value={look} onChange={setLook} />}
        {vision && <SceneVisionFields vs={vision.vs} value={sees} onChange={(v) => (setSees(v), setAskScope(false), setAskOff(false))} />}
        {vision && askScope && sees && <ScopeAsk vs={vision.vs} to={sees.scope} onNo={() => setAskScope(false)} onYes={() => apply()} />}
        {vision && askOff && !sees && <VisionOffAsk vs={vision.vs} onNo={() => setAskOff(false)} onAnyway={() => apply()} onCover={() => apply(true)} />}
        {askUnmake && (
          <div className="board-scene-ask" role="alertdialog" aria-label={ss.unmakeAsk(name)} aria-describedby={id("unmake-says")} data-testid="board-scene-unmake-ask">
            <strong>{ss.unmakeAsk(name)}</strong>
            <p id={id("unmake-says")}>
              {unmake.shows ? `${ss.unmakeShows} ` : ""}
              {ss.unmakeLoses}
            </p>
            <div className="board-export-actions">
              <button type="button" onClick={() => setAskUnmake(false)} autoFocus data-testid="board-scene-unmake-no">
                {ss.cancel}
              </button>
              <button type="button" className={unmake.shows ? undefined : "primary"} onClick={() => onUnmake(false)} data-testid="board-scene-unmake-yes">
                {ss.unmakeYes}
              </button>
              {unmake.shows && (
                <button type="button" className="primary" onClick={() => onUnmake(true)} data-testid="board-scene-unmake-hide">
                  {ss.unmakeHide}
                </button>
              )}
            </div>
          </div>
        )}
        <div className="board-export-actions is-foot">
          <button type="button" title={ss.unmakeTitle} onClick={() => (unmake.loses || unmake.shows ? setAskUnmake(true) : onUnmake(false))} data-testid="board-scene-unmake">
            {ss.unmake}
          </button>
          <span className="board-export-gap" />
          <button type="button" onClick={onClose}>
            {ss.cancel}
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => {
              const was = vision?.now;
              if (vision?.table && was && sees && was.scope !== sees.scope) setAskScope(true);
              else if (vision?.table && was && !sees && vision.bare) setAskOff(true);
              else apply();
            }}
            data-testid="board-scene-apply"
          >
            {ss.apply}
          </button>
        </div>
      </div>
    </div>
  );
}
