// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The grid aligner's strip (useGridAlign.tsx): under the scene's bar on a
// computer and a tablet, a bottom sheet of at most a third of the height on
// a phone (css/scene.css, `.board-grid-strip`), the same controls in the
// same order on every size (the maintainer, 2026-11-19: "TEM QUE TER
// RESPONSIVIDADE"). The type; the cell in the picture's pixels with − and
// +, its width and height linked or apart (a stretched grid); the turn; the
// four nudges; *Detectar*, *Medir N casas*, *Cantos*; the look (line,
// colour, opacity, judged over the map); *Mais da cena…*; *Cancelar*,
// *Pronto*. Under them, what the guess was and why, the live count of the
// map's lines, the size's suggestions as chips one tap applies (A9), the
// measure's cells, and the drift's two ways.

import { type JSX, useEffect, useRef } from "react";
import { type Drift, type Grid, type Pt } from "./scene";
import { type AlignType, type MapFrame, pixelOf } from "./gridAlignModel";
import { type GridAlignStrings } from "./gridAlignStrings";

export type StripState = {
  name: string;
  type: AlignType;
  grid: Grid;
  frame: MapFrame | null;
  linked: boolean;
  busy: boolean;
  said: string;
  hits: { hit: number; lines: number } | null;
  suggestions: number[];
  measuring: { a: Pt | null; b: Pt | null; n: number; m: number } | null;
  corners: boolean;
  look: boolean;
  drift: Drift;
};

type Props = {
  gs: GridAlignStrings;
  lang: string;
  phone: boolean;
  state: StripState;
  corners: Pt[] | null;
  cornerPx: number;
  drawCorner: (im: HTMLCanvasElement, gr: HTMLCanvasElement, at: Pt) => void;
  onType: (t: AlignType) => void;
  onCell: (size: number, sizeY?: number) => void;
  onGrow: (byPx: number) => void;
  onLinked: (on: boolean) => void;
  onAngle: (deg: number) => void;
  onNudge: (dx: number, dy: number) => void;
  onDetect: () => void;
  onMeasure: () => void;
  onMeasureCells: (n: number, m: number) => void;
  onMeasureApply: () => void;
  onCorners: () => void;
  onLook: (patch: Partial<Pick<Grid, "width" | "color" | "opacity">>) => void;
  onLookToggle: () => void;
  onSuggest: (cellPx: number) => void;
  onFollow: () => void;
  onKeep: () => void;
  onMore: () => void;
  onCancel: () => void;
  onDone: () => void;
};

const TYPES: readonly AlignType[] = ["square", "hex-pointy", "hex-flat", "none"];
const num = (s: string): number | null => {
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

export function GridAlignStrip(p: Props): JSX.Element {
  const { gs, lang, state: st } = p;
  const f = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  const [kx, ky] = pixelOf(st.frame);
  // The cell in the picture's pixels when the map's picture is known, else
  // in the board's units.
  const unit = st.frame ? gs.px : gs.units;
  const cx = Math.round((st.grid.size / kx) * 100) / 100;
  const cy = Math.round((st.grid.sizeY / ky) * 100) / 100;
  const none = st.type === "none";
  const typeWord = (t: AlignType): string => (t === "square" ? gs.square : t === "hex-pointy" ? gs.hexPointy : t === "hex-flat" ? gs.hexFlat : gs.none);
  const custom = st.grid.color.startsWith("#");
  const stop = (e: React.PointerEvent | React.MouseEvent): void => e.stopPropagation();
  return (
    <div className={`board-grid-strip${p.phone ? " is-phone" : ""}`} role="toolbar" aria-label={gs.strip(st.name)} onPointerDown={stop} data-testid="board-grid-strip">
      <div className="board-grid-row">
        <div className="board-edit-seg board-grid-types" role="radiogroup" aria-label={gs.type}>
          {TYPES.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={st.type === t} title={typeWord(t)} onClick={() => p.onType(t)} data-testid={`board-grid-type-${t}`}>
              <span className="board-grid-type-icon" data-type={t} aria-hidden="true" />
              <span className="board-edit-word">{typeWord(t)}</span>
            </button>
          ))}
        </div>
        <div className="board-grid-field" role="group" aria-label={gs.cell}>
          <span className="board-grid-label">{gs.cell}</span>
          <button type="button" className="board-edit-btn" aria-label={gs.smaller} onClick={() => p.onGrow(-0.1)} data-testid="board-grid-smaller">−</button>
          <input aria-label={gs.cellX} type="number" inputMode="decimal" step="0.1" min={1} value={cx} onChange={(e) => {
            const v = num(e.target.value);
            if (v && v > 0) p.onCell(v * kx, st.linked ? undefined : st.grid.sizeY);
          }} data-testid="board-grid-cell" />
          {!st.linked && (
            <input aria-label={gs.cellY} type="number" inputMode="decimal" step="0.1" min={1} value={cy} onChange={(e) => {
              const v = num(e.target.value);
              if (v && v > 0) p.onCell(st.grid.size, v * ky);
            }} data-testid="board-grid-cell-y" />
          )}
          <span className="board-grid-unit">{unit}</span>
          <button type="button" className="board-edit-btn" aria-label={gs.bigger} onClick={() => p.onGrow(0.1)} data-testid="board-grid-bigger">+</button>
          <button type="button" className="board-edit-btn board-grid-link" aria-pressed={st.linked} aria-label={gs.linked} title={gs.linkedTitle} onClick={() => p.onLinked(!st.linked)} data-testid="board-grid-linked">
            {st.linked ? "⛓" : "↔↕"}
          </button>
        </div>
        {!none && (
          <div className="board-grid-field" role="group" aria-label={gs.angle}>
            <span className="board-grid-label">{gs.angle}</span>
            <button type="button" className="board-edit-btn" aria-label={gs.angleLeft} onClick={() => p.onAngle(st.grid.angle - 0.1)}>⟲</button>
            <input aria-label={gs.angle} type="number" inputMode="decimal" step="0.1" min={-90} max={90} value={st.grid.angle} onChange={(e) => {
              const v = num(e.target.value);
              if (v !== null) p.onAngle(v);
            }} data-testid="board-grid-angle" />
            <span className="board-grid-unit">°</span>
            <button type="button" className="board-edit-btn" aria-label={gs.angleRight} onClick={() => p.onAngle(st.grid.angle + 0.1)}>⟳</button>
          </div>
        )}
        {!none && (
          <div className="board-grid-field board-grid-nudge" role="group" aria-label={gs.move}>
            <button type="button" className="board-edit-btn" aria-label={gs.left} onClick={() => p.onNudge(-1, 0)} data-testid="board-grid-left">←</button>
            <button type="button" className="board-edit-btn" aria-label={gs.up} onClick={() => p.onNudge(0, -1)}>↑</button>
            <button type="button" className="board-edit-btn" aria-label={gs.down} onClick={() => p.onNudge(0, 1)}>↓</button>
            <button type="button" className="board-edit-btn" aria-label={gs.right} onClick={() => p.onNudge(1, 0)} data-testid="board-grid-right">→</button>
          </div>
        )}
      </div>
      <div className="board-grid-row">
        <button type="button" className="board-edit-btn" title={gs.detectTitle} disabled={!st.frame || st.busy} onClick={p.onDetect} data-testid="board-grid-detect">
          {gs.detect}
        </button>
        <button type="button" className="board-edit-btn" aria-pressed={st.measuring !== null} title={gs.measureTitle} onClick={p.onMeasure} data-testid="board-grid-measure">
          {gs.measure}
        </button>
        {!none && (
          <button type="button" className="board-edit-btn" aria-pressed={st.corners} title={gs.cornersTitle} disabled={!st.frame} onClick={p.onCorners} data-testid="board-grid-corners">
            {gs.corners}
          </button>
        )}
        {!none && (
          <div className="board-grid-field board-grid-look" role="group" aria-label={gs.look}>
            <button type="button" className="board-edit-btn" aria-pressed={st.look} title={gs.lookTitle} onClick={p.onLookToggle} data-testid="board-grid-look">
              {gs.look}
            </button>
            <span className="board-edit-seg" role="group" aria-label={gs.width}>
              {[1, 2, 3].map((w, i) => (
                <button key={w} type="button" aria-pressed={Math.round(st.grid.width) === w} title={gs.widths[i]} onClick={() => p.onLook({ width: w })} data-testid={`board-grid-width-${w}`}>
                  <span className="board-scene-width-sample" style={{ height: `${w}px` }} aria-hidden="true" />
                  <span className="sr-only">{gs.widths[i]}</span>
                </button>
              ))}
            </span>
            <select aria-label={gs.color} value={custom ? "custom" : st.grid.color} onChange={(e) => p.onLook({ color: e.target.value === "custom" ? "#1f6feb" : e.target.value })} data-testid="board-grid-color">
              <option value="auto">{gs.colorAuto}</option>
              <option value="dark">{gs.colorDark}</option>
              <option value="light">{gs.colorLight}</option>
              <option value="custom">{gs.colorCustom}</option>
            </select>
            {custom && <input type="color" aria-label={gs.color} value={st.grid.color} onChange={(e) => p.onLook({ color: e.target.value })} />}
            <label className="board-grid-opacity">
              <span className="board-grid-label">{gs.opacity}</span>
              <input type="range" min={0} max={1} step={0.05} value={st.grid.opacity} onChange={(e) => p.onLook({ opacity: Number(e.target.value) })} data-testid="board-grid-opacity" />
            </label>
          </div>
        )}
        <button type="button" className="board-edit-btn" title={gs.moreTitle} onClick={p.onMore} data-testid="board-grid-more">
          {gs.more}
        </button>
        <span className="board-grid-gap" />
        <button type="button" className="board-edit-btn" onClick={p.onCancel} data-testid="board-grid-cancel">
          {gs.cancel}
        </button>
        <button type="button" className="board-edit-btn board-edit-done" title={gs.doneTitle} onClick={p.onDone} data-testid="board-grid-done">
          ✓ {gs.done}
        </button>
      </div>
      <div className="board-grid-row board-grid-status">
        <span role="status" aria-live="polite" data-testid="board-grid-said">
          {st.said}
        </span>
        {st.hits && !none && (
          <span className="board-grid-hits" title={gs.hits(st.hits.hit, st.hits.lines)} data-testid="board-grid-hits" data-hit={st.hits.hit} data-lines={st.hits.lines}>
            {gs.hitsShort(st.hits.hit, st.hits.lines)}
          </span>
        )}
        {st.suggestions.length > 0 && (
          <span className="board-grid-suggest" data-testid="board-grid-suggest">
            {gs.suggest}
            {st.suggestions.slice(0, 4).map((c) => (
              <button key={c} type="button" className="board-edit-chip" title={gs.suggestTitle(f.format(c))} onClick={() => p.onSuggest(c)} data-testid={`board-grid-suggest-${c}`}>
                {f.format(c)} px
              </button>
            ))}
          </span>
        )}
        {st.measuring?.a && st.measuring.b && (
          <span className="board-grid-measure-cells" role="group" aria-label={gs.measureCells}>
            <input aria-label={gs.measureCols} type="number" inputMode="numeric" min={0} step={1} value={st.measuring.n} onChange={(e) => p.onMeasureCells(Math.max(0, Math.round(num(e.target.value) ?? 0)), st.measuring?.m ?? 0)} data-testid="board-grid-measure-n" />
            {st.type === "square" && (
              <>
                ×
                <input aria-label={gs.measureRows} type="number" inputMode="numeric" min={0} step={1} value={st.measuring.m} onChange={(e) => p.onMeasureCells(st.measuring?.n ?? 0, Math.max(0, Math.round(num(e.target.value) ?? 0)))} data-testid="board-grid-measure-m" />
              </>
            )}
            <button type="button" className="board-edit-btn" onClick={p.onMeasureApply} data-testid="board-grid-measure-apply">
              {gs.measureApply}
            </button>
          </span>
        )}
        {st.drift !== "ok" && (
          <span className="board-grid-drift" role="group" aria-label={gs.drift}>
            {gs.drift}
            {st.drift !== "gone" && (
              <button type="button" className="board-edit-chip" onClick={p.onFollow} data-testid="board-grid-follow">
                {gs.follow}
              </button>
            )}
            <button type="button" className="board-edit-chip" onClick={p.onKeep} data-testid="board-grid-keep">
              {gs.keep}
            </button>
          </span>
        )}
      </div>
      {p.corners && (
        <div className="board-grid-row board-grid-corners" data-testid="board-grid-corner-row">
          {p.corners.map((at, i) => (
            <Corner key={i} label={gs.cornerNames[i] ?? ""} at={at} px={p.cornerPx} draw={p.drawCorner} grid={st.grid} />
          ))}
        </div>
      )}
    </div>
  );
}

function Corner({ label, at, px, draw, grid }: { label: string; at: Pt; px: number; draw: Props["drawCorner"]; grid: Grid }): JSX.Element {
  const im = useRef<HTMLCanvasElement>(null);
  const gr = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (im.current && gr.current) draw(im.current, gr.current, at);
  });
  return (
    <figure className="board-grid-corner" style={{ width: `${px}px`, height: `${px}px` }} aria-label={label} data-grid={`${grid.size},${grid.origin.join(",")}`}>
      <canvas ref={im} />
      <canvas ref={gr} />
    </figure>
  );
}
