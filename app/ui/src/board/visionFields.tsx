// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Token vision's fields (ADR 0121 item 10, T12), the game master's: in a
// scene's settings the switch, who shares sight (with the question that
// says who gains what before the scope changes), live or on drop, and the
// ghosts; in a token's dialog whether it gives sight, its range, angle and
// facing, and who sees through it (decided 2026-11-18: the note's editors,
// every player, chosen players, the game master alone). Every field a real
// control with its label, for the keyboard and a screen reader.

import { type JSX, useState } from "react";
import type { Grid } from "./scene";
import type { Token } from "./token";
import { type SceneVision, type Scope, type TokenVision, DEFAULT_VISION, SCOPES, fieldNumber, heavy, tokenVisionOf, withTokenVision } from "./vision";
import { type VisionStrings } from "./visionStrings";
import { type Who, WHO_KINDS, chosenOf, onRange, sightOn, toggled, whoOf, withSight, withWho } from "./visionWho";

export type SceneVisionProps = {
  vs: VisionStrings;
  value: SceneVision | null;
  onChange: (v: SceneVision | null) => void;
  /** The scene's map is a picture (vision, as fog, needs one). */
  hasMap: boolean;
};

export function SceneVisionFields({ vs, value, onChange, hasMap }: SceneVisionProps): JSX.Element {
  const v = value ?? DEFAULT_VISION;
  const set = (to: Partial<SceneVision>): void => onChange({ ...v, ...to });
  return (
    <fieldset className="board-scene-look" data-testid="board-scene-vision">
      <label className="board-scene-check">
        <input type="checkbox" checked={value !== null} disabled={!hasMap && value === null} onChange={(e) => onChange(e.target.checked ? { ...DEFAULT_VISION } : null)} aria-describedby="scene-vision-hint" data-testid="board-scene-vision-on" /> {vs.vision}
      </label>
      <small className="board-scene-hint" id="scene-vision-hint">
        {hasMap ? vs.visionHint : vs.needsMap}
      </small>
      {value !== null && (
        <>
          <label className="board-scene-field" htmlFor="scene-vision-scope">
            <span>{vs.scope}</span>
            <select id="scene-vision-scope" value={v.scope} onChange={(e) => set({ scope: e.target.value as Scope })} aria-describedby="scene-vision-scope-hint" data-testid="board-scene-vision-scope">
              {SCOPES.map((s) => (
                <option key={s} value={s}>
                  {vs.scopes[s]}
                </option>
              ))}
            </select>
            <small id="scene-vision-scope-hint">{vs.scopeHints[v.scope]}</small>
          </label>
          <label className="board-scene-check">
            <input type="checkbox" checked={v.live} onChange={(e) => set({ live: e.target.checked })} aria-describedby="scene-vision-live-hint" data-testid="board-scene-vision-live" /> {vs.live}
          </label>
          <small className="board-scene-hint" id="scene-vision-live-hint">
            {vs.liveHint}
          </small>
          <label className="board-scene-check">
            <input type="checkbox" checked={v.ghosts} onChange={(e) => set({ ghosts: e.target.checked })} data-testid="board-scene-vision-ghosts" /> {vs.ghosts}
          </label>
        </>
      )}
    </fieldset>
  );
}

/** The question before the scope changes: who gains what. */
export function ScopeAsk({ vs, to, onYes, onNo }: { vs: VisionStrings; to: Scope; onYes: () => void; onNo: () => void }): JSX.Element {
  return (
    <div className="board-scene-ask" role="alertdialog" aria-label={vs.scopeAsk} aria-describedby="scene-scope-gains" data-testid="board-scene-scope-ask">
      <strong>{vs.scopeAsk}</strong>
      <p id="scene-scope-gains">
        {vs.scopeGains[to]} {vs.scopeKeeps}
      </p>
      <div className="board-export-actions">
        <button type="button" onClick={onNo} autoFocus data-testid="board-scene-scope-no">
          {vs.scopeNo}
        </button>
        <button type="button" className="primary" onClick={onYes} data-testid="board-scene-scope-yes">
          {vs.scopeYes}
        </button>
      </div>
    </div>
  );
}

export type TokenVisionProps = {
  vs: VisionStrings;
  token: Token;
  onChange: (t: Token) => void;
  /** The scene grid's unit ("ft", "m"), or "" with no grid. */
  unit: string;
  /** The walls of the token's scene, for the heavy note. */
  walls: number;
  /** The scene's grid, for the range a token is given when turned on. */
  grid: Pick<Grid, "size" | "distance"> | null;
  /** The table's players, for "Chosen players" (none outside a table). */
  players: readonly { id: string; name: string }[];
};

/** A token's sight (the game master's): on or off, its range, angle and
 *  facing (an empty range is unlimited), and who sees through it. */
export function TokenVisionFields({ vs, token, onChange, unit, walls, grid, players }: TokenVisionProps): JSX.Element {
  const on = sightOn(token);
  const who = whoOf(token);
  const start = onRange(grid);
  return (
    <fieldset className="board-scene-look" data-testid="board-token-vision">
      <legend>{vs.tokenVision}</legend>
      <small className="board-token-hint">{vs.tokenVisionHint}</small>
      <label className="board-scene-check">
        <input type="checkbox" checked={on} onChange={(e) => onChange(withSight(token, e.target.checked, start))} aria-describedby="token-vision-on-hint" data-testid="board-token-vision-on" /> {vs.sees}
      </label>
      <small className="board-scene-hint" id="token-vision-on-hint">
        {vs.seesHint(`${start} ${unit || vs.unitsNone}`)}
      </small>
      {on && (
        <>
          <TokenReach key={String(on)} vs={vs} value={tokenVisionOf(token)} onChange={(v) => onChange(withWho(withTokenVision(token, v), who))} unit={unit} walls={walls} />
          <fieldset className="board-scene-look" data-testid="board-token-vision-who">
            <legend>{vs.who}</legend>
            <small className="board-token-hint">{vs.whoHint}</small>
            {WHO_KINDS.map((k) => (
              <label key={k} className="board-scene-check">
                <input
                  type="radio"
                  name="token-vision-who"
                  value={k}
                  checked={who.kind === k}
                  onChange={() => onChange(withWho(token, k === "chosen" ? { kind: "chosen", ids: chosenOf(who) } : ({ kind: k } as Who)))}
                  data-testid={`board-token-vision-who-${k}`}
                />{" "}
                {vs.whos[k]}
              </label>
            ))}
            {who.kind === "chosen" && (
              <div className="board-token-chosen" role="group" aria-label={vs.whos.chosen} data-testid="board-token-vision-chosen">
                {players.length === 0 && <small className="board-token-hint">{vs.chosenNone}</small>}
                {players.map((p) => (
                  <label key={p.id} className="board-scene-check">
                    <input type="checkbox" checked={who.ids.includes(p.id)} onChange={(e) => onChange(withWho(token, toggled(who, p.id, e.target.checked)))} data-testid={`board-token-vision-chosen-${p.id}`} /> {p.name}
                  </label>
                ))}
                {players.length > 0 && who.ids.length === 0 && (
                  <small className="board-token-hint" role="note">
                    {vs.chosenNobody}
                  </small>
                )}
              </div>
            )}
          </fieldset>
        </>
      )}
    </fieldset>
  );
}

/** A token's range, angle and facing: empty range is unlimited. */
function TokenReach({ vs, value, onChange, unit, walls }: { vs: VisionStrings; value: TokenVision; onChange: (v: TokenVision) => void; unit: string; walls: number }): JSX.Element {
  const [range, setRange] = useState(value.range === null ? "" : String(value.range));
  const [angle, setAngle] = useState(String(value.angle));
  const [facing, setFacing] = useState(String(value.facing));
  const take = (r: string, a: string, f: string): void => {
    const rn = fieldNumber(r);
    const an = fieldNumber(a);
    const fn = fieldNumber(f);
    onChange({
      range: rn === "bad" || rn === null ? null : Math.max(0, rn),
      angle: an === "bad" || an === null ? 360 : Math.max(0, Math.min(360, an)),
      facing: fn === "bad" || fn === null ? 0 : ((fn % 360) + 360) % 360,
    });
  };
  return (
    <>
      <label className="board-scene-field" htmlFor="token-vision-range">
        <span>{vs.range(unit || vs.unitsNone)}</span>
        <input
          id="token-vision-range"
          type="text"
          inputMode="decimal"
          placeholder={vs.unlimited}
          value={range}
          onChange={(e) => (setRange(e.target.value), take(e.target.value, angle, facing))}
          aria-describedby="token-vision-range-hint"
          data-testid="board-token-vision-range"
        />
        <small id="token-vision-range-hint">{vs.rangeHint}</small>
      </label>
      <div className="board-scene-pair">
        <label className="board-scene-field" htmlFor="token-vision-angle">
          <span>{vs.angle}</span>
          <input id="token-vision-angle" type="number" inputMode="numeric" min={0} max={360} step={1} value={angle} onChange={(e) => (setAngle(e.target.value), take(range, e.target.value, facing))} data-testid="board-token-vision-angle" />
          <small>{vs.angleHint}</small>
        </label>
        <label className="board-scene-field" htmlFor="token-vision-facing">
          <span>{vs.facing}</span>
          <input id="token-vision-facing" type="number" inputMode="numeric" min={0} max={359} step={1} value={facing} onChange={(e) => (setFacing(e.target.value), take(range, angle, e.target.value))} data-testid="board-token-vision-facing" />
          <small>{vs.facingHint}</small>
        </label>
      </div>
      {heavy(walls, value.range) && (
        <p className="board-token-hint" role="note" data-testid="board-token-vision-heavy">
          {vs.heavy}
        </p>
      )}
    </>
  );
}
