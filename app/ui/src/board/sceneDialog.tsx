// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A scene's settings (ADR 0121 step T1): its grid — first what a game
// master changes most (shown or not, the line's width, opacity and colour),
// then the cell's size (and aligning by clicks), the type and where it
// starts, the units and diagonals, snapping and numbers — set by fields,
// so that a keyboard and a screen reader do all of it; aligning by two
// clicks on the map is offered beside them, and "Follow the map" / "Keep
// the grid here" when the scene no longer lies as it was aligned. To the
// game master, the switch "Players may annotate here" and "Clear the
// players' annotations" (ADR 0121 T10b), and token vision (T12): a change
// of who shares sight is asked first, saying who gains what.

import { type JSX, useEffect, useRef, useState } from "react";
import { type Diagonals, type Drift, type Grid, type GridType, gridless as noGrid, isGridless, MAX_CELL, MIN_CELL } from "./scene";
import { type AnnotateStrings } from "./annotateStrings";
import { type SceneStrings } from "./sceneStrings";
import { type SceneVision } from "./vision";
import { ScopeAsk, SceneVisionFields } from "./visionFields";
import { type VisionStrings } from "./visionStrings";

export type SceneDialogProps = {
  ss: SceneStrings;
  lang: string;
  name: string;
  grid: Grid | null;
  /** The map picture's width on the board, when the scene has one. */
  mapWidth: number | null;
  drift: Drift;
  /** The players' annotations (T10b): shown only to who runs the scene. */
  players?: { as: AnnotateStrings; on: boolean; count: number; onClear: () => void };
  /** Token vision (T12): the game master's alone. `table`: at a table, where
   *  a change of scope merges the players' memories (asked first). */
  vision?: { vs: VisionStrings; now: SceneVision | null; hasMap: boolean; table: boolean };
  onApply: (grid: Grid | null, annotate: boolean, vision: SceneVision | null) => void;
  onAlign: (grid: Grid) => void;
  onFollow: () => void;
  onKeep: () => void;
  onUnmake: () => void;
  onClose: () => void;
};

/** The line's widths offered, in the screen's pixels (gridInk.ts). */
const WIDTHS = [
  [1, "widthThin"],
  [2, "widthMedium"],
  [3, "widthThick"],
] as const;

const num = (s: string, fallback: number): number => {
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : fallback;
};

export function SceneDialog({ ss, lang, name, grid, mapWidth, drift, players, vision, onApply, onAlign, onFollow, onKeep, onUnmake, onClose }: SceneDialogProps): JSX.Element {
  // "Sem grade" (2026-11-19): a grid neither drawn nor snapped to, kept for
  // its scale; an older scene with no grid at all opens so too.
  const [type, setType] = useState<GridType | "none">(isGridless(grid) ? "none" : (grid?.type ?? "square"));
  const [annotate, setAnnotate] = useState(players?.on ?? true);
  const [sees, setSees] = useState<SceneVision | null>(vision?.now ?? null);
  const [askScope, setAskScope] = useState(false);
  const [asking, setAsking] = useState(false);
  const base = grid ?? noGrid(lang);
  const [g, setG] = useState<Grid>(base);
  const [across, setAcross] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("select, input, button")?.focus();
  }, []);
  const set = <K extends keyof Grid>(k: K, v: Grid[K]): void => setG((was) => ({ ...was, [k]: v }));
  const size = Math.min(MAX_CELL, Math.max(MIN_CELL, g.size));
  const result = (): Grid | null => (type === "none" ? { ...g, size, shown: false, snap: false } : { ...g, type, size });
  const custom = g.color.startsWith("#");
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
          {!gridless && (
            <fieldset className="board-scene-look">
              <legend>{ss.look}</legend>
              <label className="board-scene-check">
                <input type="checkbox" checked={g.shown} onChange={(e) => set("shown", e.target.checked)} data-testid="board-scene-shown" /> {ss.shown}
              </label>
              <div className="board-scene-field" role="group" aria-label={ss.width}>
                <span>{ss.width}</span>
                <div className="board-export-row board-scene-widths">
                  {WIDTHS.map(([w, word]) => (
                    <button key={w} type="button" aria-pressed={Math.round(g.width) === w} onClick={() => set("width", w)} data-testid={`board-scene-width-${w}`}>
                      <span className="board-scene-width-sample" style={{ height: `${w}px` }} aria-hidden="true" />
                      {ss[word]}
                    </button>
                  ))}
                </div>
              </div>
              {field("opacity", ss.opacity, <input id={id("opacity")} type="range" min={0.1} max={1} step={0.05} value={g.opacity} onChange={(e) => set("opacity", num(e.target.value, g.opacity))} data-testid="board-scene-opacity" />)}
              <div className="board-scene-pair">
                {field(
                  "color",
                  ss.color,
                  <select id={id("color")} value={custom ? "custom" : g.color} onChange={(e) => set("color", e.target.value === "custom" ? "#1f6feb" : e.target.value)} data-testid="board-scene-color">
                    <option value="auto">{ss.colorAuto}</option>
                    <option value="dark">{ss.colorDark}</option>
                    <option value="light">{ss.colorLight}</option>
                    <option value="custom">{ss.colorCustom}</option>
                  </select>,
                )}
                {custom && <input type="color" aria-label={ss.color} value={g.color} onChange={(e) => set("color", e.target.value)} />}
              </div>
              {g.color === "auto" && <small className="board-scene-hint">{ss.colorAutoHint}</small>}
            </fieldset>
          )}
          <fieldset className="board-scene-look">
            <legend>{gridless ? ss.scale : ss.sizeAndPlace}</legend>
            {gridless && <small className="board-scene-hint" data-testid="board-scene-nogrid-hint">{ss.noGridHint}</small>}
            <>
                {field("size", ss.cellSize, <input id={id("size")} type="number" inputMode="decimal" min={MIN_CELL} max={MAX_CELL} step="any" value={g.size} onChange={(e) => set("size", num(e.target.value, g.size))} data-testid="board-scene-size" />, ss.cellSizeHint)}
                <div className="board-export-actions">
                  <button type="button" onClick={() => onAlign({ ...g, type: type === "none" ? g.type : type })} data-testid="board-scene-align">
                    {ss.alignClicks}
                  </button>
                </div>
                {mapWidth !== null ? (
                  <div className="board-scene-pair">
                    {field("across", ss.across, <input id={id("across")} type="number" inputMode="numeric" min={1} step={1} value={across} onChange={(e) => setAcross(e.target.value)} />)}
                    <button
                      type="button"
                      className="board-scene-fit"
                      title={ss.acrossTitle}
                      disabled={!(num(across, 0) >= 1)}
                      onClick={() => {
                        const n = Math.round(num(across, 0));
                        if (n >= 1) set("size", Math.round((mapWidth / n) * 1000) / 1000);
                      }}
                    >
                      {ss.acrossApply}
                    </button>
                  </div>
                ) : (
                  <small className="board-scene-hint">{ss.noMap}</small>
                )}
              </>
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
            {!gridless && (
              <>
                <div className="board-scene-pair">
                  {field("ox", ss.originX, <input id={id("ox")} type="number" inputMode="decimal" step="any" value={g.origin[0]} onChange={(e) => set("origin", [num(e.target.value, g.origin[0]), g.origin[1]])} />)}
                  {field("oy", ss.originY, <input id={id("oy")} type="number" inputMode="decimal" step="any" value={g.origin[1]} onChange={(e) => set("origin", [g.origin[0], num(e.target.value, g.origin[1])])} />)}
                </div>
                <small className="board-scene-hint">{ss.originHint}</small>
              </>
            )}
          </fieldset>
          <>
              <fieldset className="board-scene-look">
                <legend>{ss.measures}</legend>
                <div className="board-scene-pair">
                  {field("distance", ss.distance, <input id={id("distance")} type="number" inputMode="decimal" min={0} step="any" value={g.distance} onChange={(e) => set("distance", Math.max(0, num(e.target.value, g.distance)))} />)}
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
        {vision && <SceneVisionFields vs={vision.vs} value={sees} onChange={(v) => (setSees(v), setAskScope(false))} hasMap={vision.hasMap} />}
        {vision && askScope && sees && <ScopeAsk vs={vision.vs} to={sees.scope} onNo={() => setAskScope(false)} onYes={() => onApply(result(), annotate, sees)} />}
        <div className="board-export-actions">
          <button type="button" title={ss.unmakeTitle} onClick={onUnmake} data-testid="board-scene-unmake">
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
              else onApply(result(), annotate, vision ? sees : null);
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
