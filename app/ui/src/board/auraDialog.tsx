// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's auras, the game master's (ADR 0121 item 3's answer 8, built
// 2026-11-21), from the token's ⋯: up to two, each a radius in cells from
// the token's edge (said in the scene's units when its grid has them), a
// colour of five and who sees it. Applied as one step of the board's
// history; the server serves each viewer only those she sees.

import { type JSX, useEffect, useRef, useState } from "react";
import { AURA_COLORS, AURAS_MOST, type Aura, NEW_AURA, RADIUS_MOST, SEENS, type AuraSeen } from "./auras";
import { type AuraStrings } from "./auraStrings";
import { distanceText } from "./ruler";
import { type Grid } from "./scene";
import { fieldNumber } from "./vision";
import { VttButton } from "./vttUi";

export function AuraDialog({ as, lang, name, auras, grid, onApply, onClose }: { as: AuraStrings; lang: string; name: string; auras: readonly Aura[]; grid: Grid | null; onApply: (list: Aura[]) => void; onClose: () => void }): JSX.Element {
  const [list, setList] = useState<Aura[]>(() => [...auras]);
  const [texts, setTexts] = useState<string[]>(() => auras.map((a) => String(a.radius)));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("input, select, button")?.focus();
  }, []);
  const change = (i: number, a: Partial<Aura>): void => setList((l) => l.map((x, j) => (j === i ? { ...x, ...a } : x)));
  const add = (): void => {
    setList((l) => [...l, { ...NEW_AURA, color: AURA_COLORS[l.length % AURA_COLORS.length] ?? NEW_AURA.color }]);
    setTexts((t) => [...t, String(NEW_AURA.radius)]);
  };
  const remove = (i: number): void => {
    setList((l) => l.filter((_, j) => j !== i));
    setTexts((t) => t.filter((_, j) => j !== i));
  };
  const radius = (i: number, s: string): void => {
    setTexts((t) => t.map((x, j) => (j === i ? s : x)));
    const n = fieldNumber(s);
    if (typeof n === "number" && n > 0) change(i, { radius: Math.min(RADIUS_MOST, n) });
  };
  return (
    <div
      className="board-export board-token-dialog"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="board-export-box" role="dialog" aria-modal="true" aria-label={as.title(name)} ref={box} data-testid="board-aura-dialog">
        <h2>{as.title(name)}</h2>
        <p className="board-token-hint">{as.hint}</p>
        {list.length === 0 && <p className="board-token-hint">{as.none}</p>}
        {list.map((a, i) => (
          <fieldset key={i} className="board-scene-look" data-testid={`board-aura-${i}`}>
            <legend>{as.aura(i + 1)}</legend>
            <label className="board-scene-field" htmlFor={`aura-radius-${i}`}>
              <span>{as.radius}</span>
              <input id={`aura-radius-${i}`} type="text" inputMode="decimal" value={texts[i] ?? ""} onChange={(e) => radius(i, e.target.value)} aria-describedby={grid ? `aura-radius-${i}-is` : undefined} data-testid={`board-aura-radius-${i}`} />
              {grid && grid.distance > 0 && <small id={`aura-radius-${i}-is`}>{as.radiusIs(distanceText(grid, a.radius * grid.distance, lang))}</small>}
            </label>
            <div className="board-scene-field">
              <span id={`aura-color-${i}`}>{as.color}</span>
              <div className="board-aura-colors" role="radiogroup" aria-labelledby={`aura-color-${i}`}>
                {AURA_COLORS.map((c, k) => (
                  <button key={c} type="button" role="radio" aria-checked={a.color === c} aria-label={as.colorName[k] ?? c} title={as.colorName[k] ?? c} className={`board-aura-swatch${a.color === c ? " is-on" : ""}`} style={{ background: c }} onClick={() => change(i, { color: c })} data-testid={`board-aura-color-${i}-${k}`} />
                ))}
              </div>
            </div>
            <label className="board-scene-field" htmlFor={`aura-seen-${i}`}>
              <span>{as.seen}</span>
              <select id={`aura-seen-${i}`} value={a.seen} onChange={(e) => change(i, { seen: e.target.value as AuraSeen })} aria-describedby={`aura-seen-${i}-hint`} data-testid={`board-aura-seen-${i}`}>
                {SEENS.map((s) => (
                  <option key={s} value={s}>
                    {as.seenName[s]}
                  </option>
                ))}
              </select>
              <small id={`aura-seen-${i}-hint`}>{as.seenHint}</small>
            </label>
            <div className="board-token-dialog-actions">
              <VttButton icon="trash" label={as.remove} onClick={() => remove(i)} testId={`board-aura-remove-${i}`} />
            </div>
          </fieldset>
        ))}
        {list.length < AURAS_MOST && (
          <div className="board-token-dialog-actions">
            <VttButton icon="plus" label={as.add} onClick={add} testId="board-aura-add" />
          </div>
        )}
        <div className="board-token-dialog-actions is-foot">
          <span className="board-export-gap" />
          <VttButton icon="close" label={as.cancel} onClick={onClose} testId="board-aura-cancel" />
          <VttButton icon="check" label={as.apply} primary onClick={() => onApply(list)} testId="board-aura-apply" />
        </div>
      </div>
    </div>
  );
}
