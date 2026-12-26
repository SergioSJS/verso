// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's light (ADR 0121 item 11, T13), the game master's, in the
// token's dialog: the light it carries (a torch: bright and dim radii in
// the grid's units, empty for none). Its darkvision is one field of its
// Vision section (`visionFields`, decided 2026-11-21). Never served to a
// player (`canvas_token`'s allowlist).

import { type JSX, useState } from "react";
import { tokenLightOf, withTokenFlicker, withTokenLight } from "./lights";
import { type LightStrings } from "./lightStrings";
import { numberText } from "./scene";
import type { Token } from "./token";
import { fieldNumber } from "./vision";

export function TokenLightFields({ ls, lang, token, onChange, unit }: { ls: LightStrings; lang: string; token: Token; onChange: (t: Token) => void; unit: string }): JSX.Element {
  const light = tokenLightOf(token);
  const [bright, setBright] = useState(light ? numberText(light.bright, lang) : "");
  const [dim, setDim] = useState(light ? numberText(light.dim, lang) : "");
  const num = (s: string): number => {
    const n = fieldNumber(s);
    return n === "bad" || n === null ? 0 : Math.max(0, n);
  };
  const takeLight = (b: string, d: string): void => {
    const nb = num(b);
    const nd = num(d);
    onChange(withTokenLight(token, nb > 0 || nd > 0 ? { bright: nb, dim: nd } : null));
  };
  const u = unit ? ` (${unit})` : "";
  return (
    <fieldset className="board-scene-look" data-testid="board-token-light">
      <legend>{ls.tokenLight}</legend>
      <small className="board-token-hint">{ls.tokenLightTitle}</small>
      <div className="board-scene-pair">
        <label className="board-scene-field" htmlFor="token-light-bright">
          <span>{`${ls.bright}${u}`}</span>
          <input id="token-light-bright" type="text" inputMode="decimal" placeholder={ls.none} value={bright} onChange={(e) => (setBright(e.target.value), takeLight(e.target.value, dim))} data-testid="board-token-light-bright" />
        </label>
        <label className="board-scene-field" htmlFor="token-light-dim">
          <span>{`${ls.dim}${u}`}</span>
          <input id="token-light-dim" type="text" inputMode="decimal" placeholder={ls.none} value={dim} onChange={(e) => (setDim(e.target.value), takeLight(bright, e.target.value))} data-testid="board-token-light-dim" />
        </label>
      </div>
      <label className="board-scene-check" title={ls.flickerTitle}>
        <input type="checkbox" checked={token.rest["light"] !== undefined && (token.rest["light"] as Record<string, unknown> | null)?.["flicker"] === true} disabled={light === null} onChange={(e) => onChange(withTokenFlicker(token, e.target.checked))} data-testid="board-token-light-flicker" /> {ls.flicker}
      </label>
    </fieldset>
  );
}
