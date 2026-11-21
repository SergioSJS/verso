// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The scene's weather in its settings (ADR 0121 item 11, "As built
// (weather)"): who runs the scene picks an effect — none, rain, snow, mist —
// and its intensity, by two fields a keyboard and a screen reader work.

import { type JSX, useId } from "react";
import { type AmbienceStrings } from "./ambienceStrings";
import { STRENGTHS, type Strength, type Weather, WEATHER_KINDS, type WeatherKind } from "./weather";

export function WeatherFields({ as, value, onChange }: { as: AmbienceStrings; value: Weather | null; onChange: (w: Weather | null) => void }): JSX.Element {
  const id = useId();
  const strength: Strength = value?.strength ?? "medium";
  return (
    <fieldset className="board-scene-look" data-testid="board-scene-weather-fields">
      <legend>{as.weather}</legend>
      <div className="board-scene-pair">
        <label className="board-scene-field">
          <span>{as.kind}</span>
          <select
            value={value?.kind ?? "none"}
            onChange={(e) => {
              const k = e.target.value;
              onChange(k === "none" ? null : { kind: k as WeatherKind, strength });
            }}
            aria-describedby={`${id}-hint`}
            data-testid="board-scene-weather-kind"
          >
            <option value="none">{as.kinds.none}</option>
            {WEATHER_KINDS.map((k) => (
              <option key={k} value={k}>
                {as.kinds[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="board-scene-field">
          <span>{as.strength}</span>
          <select value={strength} disabled={value === null} onChange={(e) => value && onChange({ kind: value.kind, strength: e.target.value as Strength })} data-testid="board-scene-weather-strength">
            {STRENGTHS.map((s) => (
              <option key={s} value={s}>
                {as.strengths[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <small className="board-scene-hint" id={`${id}-hint`}>
        {as.weatherHint}
      </small>
    </fieldset>
  );
}
