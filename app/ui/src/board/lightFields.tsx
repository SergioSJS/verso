// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A token's light and darkvision (ADR 0121 item 11, T13), the game
// master's, in the token's dialog: the light it carries (a torch: bright
// and dim radii in the grid's units, empty for none) and its darkvision's
// range (within it the dark does not hide; never past its sight's range).
// Neither is ever served to a player (`canvas_token`'s allowlist).

import { type JSX, useState } from "react";
import { darkvisionOf, tokenLightOf, withDarkvision, withTokenFlicker, withTokenLight } from "./lights";
import { type LightStrings } from "./lightStrings";
import type { Token } from "./token";
import { fieldNumber } from "./vision";

export function TokenLightFields({ ls, token, onChange, unit }: { ls: LightStrings; token: Token; onChange: (t: Token) => void; unit: string }): JSX.Element {
  const light = tokenLightOf(token);
  const [bright, setBright] = useState(light ? String(light.bright) : "");
  const [dim, setDim] = useState(light ? String(light.dim) : "");
  const dv = darkvisionOf(token);
  const [dark, setDark] = useState(dv === null ? "" : String(dv));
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
      <label className="board-scene-field" htmlFor="token-darkvision">
        <span>{`${ls.darkvision}${u}`}</span>
        <input id="token-darkvision" type="text" inputMode="decimal" placeholder={ls.none} value={dark} onChange={(e) => (setDark(e.target.value), onChange(withDarkvision(token, num(e.target.value) || null)))} aria-describedby="token-darkvision-hint" data-testid="board-token-darkvision" />
        <small id="token-darkvision-hint">{ls.darkvisionTitle}</small>
      </label>
    </fieldset>
  );
}
