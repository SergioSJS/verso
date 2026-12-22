// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Token vision's fields (ADR 0121 item 10, T12), the game master's: in a
// scene's settings the switch, who shares sight (with the question that
// says who gains what before the scope changes), live or on drop, and the
// ghosts; in a token's dialog whether it gives sight, its darkvision, angle
// and facing, and who sees through it (decided 2026-11-18: the note's
// editors, every player, chosen players, the game master alone). The range
// is no longer offered (decided 2026-11-21, ADR 0121 item 11: one field,
// darkvision); an old one the file holds is kept and said. Every field a
// real control with its label, for the keyboard and a screen reader.

import { type JSX, useRef, useState } from "react";
import { darkvisionOf, withDarkvision } from "./lights";
import { numberText } from "./scene";
import type { Token } from "./token";
import { type SceneVision, type Scope, DEFAULT_VISION, SCOPES, darkvisionText, fieldNumber, heavy, tokenVisionOf, withTokenCone } from "./vision";
import { type VisionStrings } from "./visionStrings";
import { type Who, WHO_KINDS, sightOn, toggled, whoOf, withSight, withWho } from "./visionWho";

export type SceneVisionProps = {
  vs: VisionStrings;
  value: SceneVision | null;
  onChange: (v: SceneVision | null) => void;
  /** A server's folder that is no table: said, with what makes it one (null
   *  for who may not). */
  noTable?: { make: (() => void) | null } | undefined;
};

export function SceneVisionFields({ vs, value, onChange, noTable }: SceneVisionProps): JSX.Element {
  const v = value ?? DEFAULT_VISION;
  const set = (to: Partial<SceneVision>): void => onChange({ ...v, ...to });
  return (
    <fieldset className="board-scene-look" data-testid="board-scene-vision">
      <label className="board-scene-check">
        <input type="checkbox" checked={value !== null} onChange={(e) => onChange(e.target.checked ? { ...DEFAULT_VISION } : null)} aria-describedby="scene-vision-hint" data-testid="board-scene-vision-on" /> {vs.vision}
      </label>
      <small className="board-scene-hint" id="scene-vision-hint">
        {vs.visionHint}
      </small>
      {noTable && (
        <div className="board-scene-notable" role="note" data-testid="board-scene-no-table">
          <p>
            {vs.noTable}
            {noTable.make ? "" : ` ${vs.noTableOwner}`}
          </p>
          {noTable.make && (
            <div className="board-export-actions">
              <button type="button" title={vs.noTableMakeTitle} onClick={noTable.make} data-testid="board-scene-make-table">
                {vs.noTableMake}
              </button>
            </div>
          )}
        </div>
      )}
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

/** The question before vision goes off in a scene the players may see: with
 *  no cover under it they would be shown all of it in the same second
 *  (2026-12-22). Covering it first is the first choice. */
export function VisionOffAsk({ vs, onCover, onAnyway, onNo }: { vs: VisionStrings; onCover: () => void; onAnyway: () => void; onNo: () => void }): JSX.Element {
  return (
    <div className="board-scene-ask" role="alertdialog" aria-label={vs.offAsk} aria-describedby="scene-vision-off" data-testid="board-scene-vision-off-ask">
      <strong>{vs.offAsk}</strong>
      <p id="scene-vision-off">{vs.offShows}</p>
      <div className="board-export-actions">
        <button type="button" onClick={onNo} autoFocus data-testid="board-scene-vision-off-no">
          {vs.scopeNo}
        </button>
        <button type="button" onClick={onAnyway} data-testid="board-scene-vision-off-anyway">
          {vs.offAnyway}
        </button>
        <button type="button" className="primary" onClick={onCover} data-testid="board-scene-vision-off-cover">
          {vs.offCover}
        </button>
      </div>
    </div>
  );
}

export type TokenVisionProps = {
  vs: VisionStrings;
  lang: string;
  token: Token;
  onChange: (t: Token) => void;
  /** The scene grid's unit ("ft", "m"), or "" with no grid. */
  unit: string;
  /** The walls of the token's scene, for the heavy note. */
  walls: number;
  /** The table's players, for "Chosen players" (none outside a table). */
  players: readonly { id: string; name: string }[];
};

/** A token's sight (the game master's): on or off, its darkvision, angle
 *  and facing, and who sees through it. */
export function TokenVisionFields({ vs, lang, token, onChange, unit, walls, players }: TokenVisionProps): JSX.Element {
  const on = sightOn(token);
  const who = whoOf(token);
  // An old range the file held when the dialog opened: put back when sight
  // is turned on again (M9).
  const [kept] = useState(() => {
    const r = tokenVisionOf(token).range;
    return r !== null && r > 0 ? r : null;
  });
  // The players ticked, kept while the dialog is open: another choice looked
  // at and left does not empty the list (2026-12-22).
  const chosen = useRef<readonly string[]>([]);
  if (who.kind === "chosen") chosen.current = who.ids;
  return (
    <fieldset className="board-scene-look" data-testid="board-token-vision">
      <legend>{vs.tokenVision}</legend>
      <small className="board-token-hint">{vs.tokenVisionHint}</small>
      <label className="board-scene-check">
        <input type="checkbox" checked={on} onChange={(e) => onChange(withSight(token, e.target.checked, kept))} aria-describedby="token-vision-on-hint" data-testid="board-token-vision-on" /> {vs.sees}
      </label>
      <small className="board-scene-hint" id="token-vision-on-hint">
        {vs.seesHint}
      </small>
      {on && (
        <>
          <TokenSight key={String(on)} vs={vs} lang={lang} token={token} onChange={onChange} unit={unit} walls={walls} />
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
                  onChange={() => onChange(withWho(token, k === "chosen" ? { kind: "chosen", ids: [...chosen.current] } : ({ kind: k } as Who)))}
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

/** A token's darkvision (empty: none), angle and facing; an old range the
 *  file holds kept as it is, and said. */
function TokenSight({ vs, lang, token, onChange, unit, walls }: { vs: VisionStrings; lang: string; token: Token; onChange: (t: Token) => void; unit: string; walls: number }): JSX.Element {
  const value = tokenVisionOf(token);
  const dv = darkvisionOf(token);
  const [dark, setDark] = useState(dv === null ? "" : numberText(dv, lang));
  const [angle, setAngle] = useState(String(value.angle));
  const [facing, setFacing] = useState(String(value.facing));
  const cone = (a: string, f: string): void => {
    const an = fieldNumber(a);
    const fn = fieldNumber(f);
    onChange(withTokenCone(token, an === "bad" || an === null ? 360 : Math.max(0, Math.min(360, an)), fn === "bad" || fn === null ? 0 : ((fn % 360) + 360) % 360));
  };
  const takeDark = (d: string): void => {
    const n = darkvisionText(d);
    if (n !== "bad") onChange(withDarkvision(token, n));
  };
  const darkBad = darkvisionText(dark) === "bad";
  const u = unit || vs.unitsNone;
  return (
    <>
      <label className="board-scene-field" htmlFor="token-darkvision">
        <span>{vs.darkvision(u)}</span>
        <input
          id="token-darkvision"
          type="text"
          inputMode="decimal"
          placeholder={vs.darkvisionNone}
          value={dark}
          onChange={(e) => (setDark(e.target.value), takeDark(e.target.value))}
          aria-invalid={darkBad || undefined}
          aria-describedby={darkBad ? "token-darkvision-bad token-darkvision-hint" : "token-darkvision-hint"}
          data-testid="board-token-darkvision"
        />
        {darkBad && (
          <small id="token-darkvision-bad" className="board-field-bad" data-testid="board-token-darkvision-bad">
            {vs.darkvisionBad}
          </small>
        )}
        <small id="token-darkvision-hint">{vs.darkvisionHint}</small>
      </label>
      {value.range !== null && value.range > 0 && (
        <p className="board-token-hint" role="note" data-testid="board-token-vision-old-range">
          {vs.oldRange(`${numberText(value.range, lang)} ${u}`)}
        </p>
      )}
      <div className="board-scene-pair">
        <label className="board-scene-field" htmlFor="token-vision-angle">
          <span>{vs.angle}</span>
          <input id="token-vision-angle" type="number" inputMode="numeric" min={0} max={360} step={1} value={angle} onChange={(e) => (setAngle(e.target.value), cone(e.target.value, facing))} data-testid="board-token-vision-angle" />
          <small>{vs.angleHint}</small>
        </label>
        <label className="board-scene-field" htmlFor="token-vision-facing">
          <span>{vs.facing}</span>
          <input id="token-vision-facing" type="number" inputMode="numeric" min={0} max={359} step={1} value={facing} onChange={(e) => (setFacing(e.target.value), cone(angle, e.target.value))} data-testid="board-token-vision-facing" />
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
