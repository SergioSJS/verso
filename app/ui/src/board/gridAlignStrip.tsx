// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The grid aligner's strip (useGridAlign.tsx): under the scene's bar on a
// computer and a tablet, a bottom sheet of at most a third of the height on
// a phone (css/scene.css, `.board-grid-strip`), the same controls in the
// same order on every size (the maintainer, 2026-11-19: "TEM QUE TER
// RESPONSIVIDADE"). Three groups, each with its title (the redesign of
// 2026-11-26, "essa tela tá ruim demais"):
//
//   Alinhar    the type; the cell in the picture's pixels with − and +,
//              stretched or not; the turn; the four nudges; *Detectar*,
//              *Medir N casas*, *Cantos*; the picture's sizes as chips one
//              tap applies (A9); what the guess was and why, and how many
//              of the map's lines the grid lies on. Folded to one line that
//              says the grid when the grid already lies on its map (a map
//              from Watabou or Universal VTT, or one aligned before): such a
//              map needs only its scale, and a drag then moves the view,
//              never the grid.
//   Escala     what a cell is worth and its unit (the scene's own values,
//              the ones *Mais da cena…* edits), the diagonals on a square
//              grid.
//   Aparência  the line's thickness, its colour, its opacity, and the
//              preview of the grid as it will look.
//
// Then *Mais da cena…*, *Cancelar*, *Pronto*, in view at the sheet's foot.

import { type JSX, useEffect, useId, useRef, useState } from "react";
import { type Diagonals, type Drift, type Grid, type Pt, numberText } from "./scene";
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
  /** Alinhar's tools unfolded. */
  tools: boolean;
};

type Props = {
  gs: GridAlignStrings;
  lang: string;
  phone: boolean;
  state: StripState;
  corners: Pt[] | null;
  cornerPx: number;
  drawCorner: (im: HTMLCanvasElement, gr: HTMLCanvasElement, at: Pt) => void;
  onTools: (open: boolean) => void;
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
  onScale: (patch: Partial<Pick<Grid, "distance" | "unit" | "diagonals">>) => void;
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
  return Number.isFinite(n) && s.trim() !== "" ? n : null;
};

export function GridAlignStrip(p: Props): JSX.Element {
  const { gs, lang, state: st } = p;
  const id = useId();
  const f = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  const [kx, ky] = pixelOf(st.frame);
  // The cell in the picture's pixels when the map's picture is known, else
  // in the board's units.
  const unit = st.frame ? gs.px : gs.units;
  const cx = Math.round((st.grid.size / kx) * 100) / 100;
  const cy = Math.round((st.grid.sizeY / ky) * 100) / 100;
  const none = st.type === "none";
  const square = st.type === "square" || (none && st.grid.type === "square");
  const typeWord = (t: AlignType): string => (t === "square" ? gs.square : t === "hex-pointy" ? gs.hexPointy : t === "hex-flat" ? gs.hexFlat : gs.none);
  const custom = st.grid.color.startsWith("#");
  const stop = (e: React.PointerEvent | React.MouseEvent): void => e.stopPropagation();
  const cellText = st.linked ? `${f.format(cx)} ${unit}` : `${f.format(cx)} × ${f.format(cy)} ${unit}`;
  const summary = gs.alignSummary(typeWord(st.type), cellText, none ? null : `${f.format(st.grid.angle)}°`);
  return (
    <div className={`board-grid-strip${p.phone ? " is-phone" : ""}`} role="group" aria-label={gs.strip(st.name)} onPointerDown={stop} data-testid="board-grid-strip">
      {st.drift !== "ok" && (
        <div className="board-grid-drift" role="group" aria-label={gs.drift}>
          <span>{gs.drift}</span>
          {st.drift !== "gone" && (
            <button type="button" className="board-edit-chip" onClick={p.onFollow} data-testid="board-grid-follow">
              {gs.follow}
            </button>
          )}
          <button type="button" className="board-edit-chip" onClick={p.onKeep} data-testid="board-grid-keep">
            {gs.keep}
          </button>
        </div>
      )}

      <section className={`board-grid-sec is-align${st.tools ? " is-open" : ""}`} aria-labelledby={`${id}-align`} data-testid="board-grid-sec-align">
        <h3 className="board-grid-sec-title">
          <button type="button" id={`${id}-align`} className="board-grid-fold" aria-expanded={st.tools} aria-controls={`${id}-align-body`} title={st.tools ? gs.alignHide : gs.alignShow} onClick={() => p.onTools(!st.tools)} data-testid="board-grid-tools">
            <span className="board-grid-chev" aria-hidden="true" />
            {gs.secAlign}
          </button>
        </h3>
        <div className="board-grid-body" id={`${id}-align-body`}>
          {!st.tools && (
            <button type="button" className="board-grid-summary" aria-label={`${gs.alignShow}: ${summary}`} onClick={() => p.onTools(true)} data-testid="board-grid-summary">
              <span className="board-grid-summary-grid">{summary}</span>
              <span className="board-grid-quiet">{gs.alignFolded}</span>
            </button>
          )}
          {st.tools && (
            <>
              <div className="board-grid-row">
                <div className="board-edit-seg board-grid-types" role="radiogroup" aria-label={gs.type}>
                  {TYPES.map((t) => (
                    <button key={t} type="button" role="radio" aria-checked={st.type === t} title={typeWord(t)} onClick={() => p.onType(t)} data-testid={`board-grid-type-${t}`}>
                      {typeWord(t)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="board-grid-row">
                <div className="board-grid-field" role="group" aria-labelledby={`${id}-cell`}>
                  <span className="board-grid-label" id={`${id}-cell`}>
                    {gs.cell}
                  </span>
                  <button type="button" className="board-edit-btn" aria-label={gs.smaller} title={gs.smaller} onClick={() => p.onGrow(-0.1)} data-testid="board-grid-smaller">
                    −
                  </button>
                  <input aria-label={st.linked ? gs.cell : gs.cellX} type="number" inputMode="decimal" step="0.1" min={1} value={cx} onChange={(e) => {
                    const v = num(e.target.value);
                    if (v && v > 0) p.onCell(v * kx, st.linked ? undefined : st.grid.sizeY);
                  }} data-testid="board-grid-cell" />
                  {!st.linked && (
                    <>
                      <span className="board-grid-unit" aria-hidden="true">
                        ×
                      </span>
                      <input aria-label={gs.cellY} type="number" inputMode="decimal" step="0.1" min={1} value={cy} onChange={(e) => {
                        const v = num(e.target.value);
                        if (v && v > 0) p.onCell(st.grid.size, v * ky);
                      }} data-testid="board-grid-cell-y" />
                    </>
                  )}
                  <span className="board-grid-unit">{unit}</span>
                  <button type="button" className="board-edit-btn" aria-label={gs.bigger} title={gs.bigger} onClick={() => p.onGrow(0.1)} data-testid="board-grid-bigger">
                    +
                  </button>
                  <button type="button" className="board-edit-btn" aria-pressed={!st.linked} title={gs.stretchTitle} onClick={() => p.onLinked(!st.linked)} data-testid="board-grid-linked">
                    {gs.stretch}
                  </button>
                </div>
                {!none && (
                  <div className="board-grid-field" role="group" aria-labelledby={`${id}-angle`}>
                    <span className="board-grid-label" id={`${id}-angle`}>
                      {gs.angle}
                    </span>
                    <button type="button" className="board-edit-btn" aria-label={gs.angleLeft} title={gs.angleLeft} onClick={() => p.onAngle(st.grid.angle - 0.1)}>
                      ⟲
                    </button>
                    <input aria-label={gs.angle} type="number" inputMode="decimal" step="0.1" min={-90} max={90} value={st.grid.angle} onChange={(e) => {
                      const v = num(e.target.value);
                      if (v !== null) p.onAngle(v);
                    }} data-testid="board-grid-angle" />
                    <span className="board-grid-unit">°</span>
                    <button type="button" className="board-edit-btn" aria-label={gs.angleRight} title={gs.angleRight} onClick={() => p.onAngle(st.grid.angle + 0.1)}>
                      ⟳
                    </button>
                  </div>
                )}
                {!none && (
                  <div className="board-grid-field board-grid-nudge" role="group" aria-labelledby={`${id}-move`}>
                    <span className="board-grid-label" id={`${id}-move`} title={gs.move}>
                      {gs.moveShort}
                    </span>
                    <button type="button" className="board-edit-btn" aria-label={gs.left} title={gs.left} onClick={() => p.onNudge(-1, 0)} data-testid="board-grid-left">←</button>
                    <button type="button" className="board-edit-btn" aria-label={gs.up} title={gs.up} onClick={() => p.onNudge(0, -1)}>↑</button>
                    <button type="button" className="board-edit-btn" aria-label={gs.down} title={gs.down} onClick={() => p.onNudge(0, 1)}>↓</button>
                    <button type="button" className="board-edit-btn" aria-label={gs.right} title={gs.right} onClick={() => p.onNudge(1, 0)} data-testid="board-grid-right">→</button>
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
                {st.suggestions.length > 0 && (
                  <div className="board-grid-field board-grid-suggest" role="group" aria-labelledby={`${id}-suggest`} data-testid="board-grid-suggest">
                    <span className="board-grid-label" id={`${id}-suggest`}>
                      {gs.suggest}
                    </span>
                    {st.suggestions.slice(0, 4).map((c) => (
                      <button key={c} type="button" className="board-edit-chip" title={gs.suggestTitle(f.format(c))} onClick={() => p.onSuggest(c)} data-testid={`board-grid-suggest-${c}`}>
                        {f.format(c)} px
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {st.measuring?.a && st.measuring.b && (
                <div className="board-grid-row board-grid-measure-cells" role="group" aria-labelledby={`${id}-measure`}>
                  <span className="board-grid-label" id={`${id}-measure`}>
                    {gs.measureCells}
                  </span>
                  <label className="board-grid-field">
                    <input type="number" inputMode="numeric" min={0} step={1} value={st.measuring.n} onChange={(e) => p.onMeasureCells(Math.max(0, Math.round(num(e.target.value) ?? 0)), st.measuring?.m ?? 0)} data-testid="board-grid-measure-n" />
                    <span className="board-grid-unit">{gs.measureCols}</span>
                  </label>
                  {st.type === "square" && (
                    <label className="board-grid-field">
                      <input type="number" inputMode="numeric" min={0} step={1} value={st.measuring.m} onChange={(e) => p.onMeasureCells(st.measuring?.n ?? 0, Math.max(0, Math.round(num(e.target.value) ?? 0)))} data-testid="board-grid-measure-m" />
                      <span className="board-grid-unit">{gs.measureRows}</span>
                    </label>
                  )}
                  <button type="button" className="board-edit-btn" onClick={p.onMeasureApply} data-testid="board-grid-measure-apply">
                    {gs.measureApply}
                  </button>
                </div>
              )}
              {p.corners && (
                <div className="board-grid-row board-grid-corners" data-testid="board-grid-corner-row">
                  {p.corners.map((at, i) => (
                    <Corner key={i} label={gs.cornerNames[i] ?? ""} at={at} px={p.cornerPx} draw={p.drawCorner} grid={st.grid} />
                  ))}
                </div>
              )}
            </>
          )}
          {/* Said in either state (a screen reader hears it); seen with the tools. */}
          <p className="board-grid-said" hidden={!st.tools}>
            <span role="status" aria-live="polite" data-testid="board-grid-said">
              {st.said}
            </span>
            {st.hits && !none && (
              <span className="board-grid-hits" data-testid="board-grid-hits" data-hit={st.hits.hit} data-lines={st.hits.lines}>
                {gs.hits(st.hits.hit, st.hits.lines)}
              </span>
            )}
          </p>
        </div>
      </section>

      <section className="board-grid-sec" aria-labelledby={`${id}-scale`} data-testid="board-grid-sec-scale">
        <h3 className="board-grid-sec-title" id={`${id}-scale`}>
          {gs.secScale}
        </h3>
        <div className="board-grid-body">
          <div className="board-grid-row">
            <div className="board-grid-field">
              <label className="board-grid-label" htmlFor={`${id}-distance`}>
                {gs.distance}
              </label>
              <Decimal id={`${id}-distance`} lang={lang} value={st.grid.distance} onValue={(v) => p.onScale({ distance: v })} testid="board-grid-distance" />
              <input type="text" className="board-grid-unit-input" aria-label={gs.unit} maxLength={16} placeholder={gs.unitPlaceholder} value={st.grid.unit} onChange={(e) => p.onScale({ unit: e.target.value.slice(0, 16) })} data-testid="board-grid-unit" />
            </div>
            {square && (
              <label className="board-grid-field">
                <span className="board-grid-label">{gs.diagonals}</span>
                <select value={st.grid.diagonals} onChange={(e) => p.onScale({ diagonals: e.target.value as Diagonals })} data-testid="board-grid-diagonals">
                  <option value="5-10-5">{gs.diag5105}</option>
                  <option value="equal">{gs.diagEqual}</option>
                  <option value="euclid">{gs.diagEuclid}</option>
                </select>
              </label>
            )}
          </div>
        </div>
      </section>

      {!none && (
        <section className="board-grid-sec" aria-labelledby={`${id}-look`} data-testid="board-grid-sec-look">
          <h3 className="board-grid-sec-title" id={`${id}-look`}>
            {gs.secLook}
          </h3>
          <div className="board-grid-body">
            <div className="board-grid-row">
              <div className="board-grid-field" role="group" aria-labelledby={`${id}-width`}>
                <span className="board-grid-label" id={`${id}-width`}>
                  {gs.width}
                </span>
                <span className="board-edit-seg">
                  {[1, 2, 3].map((w, i) => (
                    <button key={w} type="button" aria-pressed={Math.round(st.grid.width) === w} aria-label={gs.widths[i]} title={gs.widths[i]} onClick={() => p.onLook({ width: w })} data-testid={`board-grid-width-${w}`}>
                      <span className="board-scene-width-sample" style={{ height: `${w}px` }} aria-hidden="true" />
                    </button>
                  ))}
                </span>
              </div>
              <label className="board-grid-field">
                <span className="board-grid-label">{gs.color}</span>
                <select value={custom ? "custom" : st.grid.color} onChange={(e) => p.onLook({ color: e.target.value === "custom" ? "#1f6feb" : e.target.value })} data-testid="board-grid-color">
                  <option value="auto">{gs.colorAuto}</option>
                  <option value="dark">{gs.colorDark}</option>
                  <option value="light">{gs.colorLight}</option>
                  <option value="custom">{gs.colorCustom}</option>
                </select>
              </label>
              {custom && <input type="color" className="board-grid-swatch" aria-label={gs.colorPick} title={gs.colorPick} value={st.grid.color} onChange={(e) => p.onLook({ color: e.target.value })} data-testid="board-grid-swatch" />}
              <label className="board-grid-field board-grid-opacity">
                <span className="board-grid-label">{gs.opacity}</span>
                <input type="range" min={0} max={1} step={0.05} value={st.grid.opacity} onChange={(e) => p.onLook({ opacity: Number(e.target.value) })} data-testid="board-grid-opacity" />
                <span className="board-grid-unit board-grid-pct" aria-hidden="true">
                  {Math.round(st.grid.opacity * 100)} %
                </span>
              </label>
              <button type="button" className="board-edit-btn" aria-pressed={st.look} title={gs.lookTitle} onClick={p.onLookToggle} data-testid="board-grid-look">
                {gs.look}
              </button>
            </div>
          </div>
        </section>
      )}

      <div className="board-grid-foot">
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
    </div>
  );
}

/** A number above zero typed freely: what is typed stays while it is not
 *  one (an empty field, "1,"), and the field shows the grid's value again
 *  when left. */
function Decimal({ id, lang, value, onValue, testid }: { id: string; lang: string; value: number; onValue: (v: number) => void; testid: string }): JSX.Element {
  const [text, setText] = useState<string | null>(null);
  const v = num(text ?? "");
  const bad = text !== null && !(v !== null && v > 0);
  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      className="board-grid-num"
      aria-invalid={bad || undefined}
      value={text ?? numberText(value, lang)}
      onChange={(e) => {
        setText(e.target.value);
        const n = num(e.target.value);
        if (n !== null && n > 0) onValue(n);
      }}
      onBlur={() => setText(null)}
      data-testid={testid}
    />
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
