// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The look of a scene's light in its settings (ADR 0121 item 11, DECIDED
// 2026-11-21, `lightLook.ts`): who runs the scene sets how dark the
// players see it, by one slider a keyboard and a screen reader work, and
// whether they see each light in its own colour (a switch whose words say
// that they then do).

import { type JSX, useId } from "react";
import { DARK_MAX, DARK_MIN } from "./lightLook";
import { type LightStrings } from "./lightStrings";

export type LightLook = { darkness: number; hues: boolean };

export function LightLookFields({ ls, value, onChange }: { ls: LightStrings; value: LightLook; onChange: (v: LightLook) => void }): JSX.Element {
  const id = useId();
  const pc = Math.round(value.darkness * 100);
  return (
    <fieldset className="board-scene-look" data-testid="board-scene-light-fields">
      <legend>{ls.lookTitle}</legend>
      <label className="board-scene-field">
        <span>{ls.darkness}</span>
        <input
          type="range"
          min={Math.round(DARK_MIN * 100)}
          max={Math.round(DARK_MAX * 100)}
          step={1}
          value={pc}
          aria-valuetext={ls.darknessSaid(pc)}
          aria-describedby={`${id}-dark`}
          onChange={(e) => onChange({ ...value, darkness: Number(e.target.value) / 100 })}
          data-testid="board-scene-darkness"
        />
        <output data-testid="board-scene-darkness-out">{ls.darknessSaid(pc)}</output>
      </label>
      <small className="board-scene-hint" id={`${id}-dark`}>
        {ls.darknessHint}
      </small>
      <label className="board-scene-check">
        <input type="checkbox" checked={value.hues} aria-describedby={`${id}-hues`} onChange={(e) => onChange({ ...value, hues: e.target.checked })} data-testid="board-scene-hues" />
        <span>{ls.hues}</span>
      </label>
      <small className="board-scene-hint" id={`${id}-hues`}>
        {ls.huesHint}
      </small>
    </fieldset>
  );
}
