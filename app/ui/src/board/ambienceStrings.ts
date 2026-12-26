// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a scene's weather and a video map say (weather.ts, videoCard.tsx;
// ADR 0121 items 9 and 11), in both of the interface's languages (ADR 0035).

import { type Strength, type WeatherKind } from "./weather";

const pt = {
  weather: "Clima",
  weatherHint: "Chuva, neve ou névoa sobre o mapa da cena. Os jogadores também veem. Com “reduzir movimento” ou a janela escondida, fica só uma tinta parada.",
  kind: "Efeito",
  kinds: { none: "Nenhum", rain: "Chuva", snow: "Neve", mist: "Névoa que passa" } satisfies Record<WeatherKind | "none", string>,
  strength: "Intensidade",
  strengths: { light: "Fraca", medium: "Média", strong: "Forte" } satisfies Record<Strength, string>,
  /** Said to a screen reader on the scene. */
  weatherOf: (scene: string, kind: string, strength: string) => `Clima de “${scene}”: ${kind.toLowerCase()}, ${strength.toLowerCase()}.`,
  videoUnreadable: "Este vídeo não pode ser tocado aqui.",
  posterMaking: (scene: string) => `Fazendo o quadro parado do vídeo de “${scene}” para os jogadores…`,
  posterFailed: (scene: string) => `Não foi possível tirar o quadro parado do vídeo de “${scene}”: os jogadores veem a cena coberta.`,
};

const en: typeof pt = {
  weather: "Weather",
  weatherHint: "Rain, snow or mist over the scene's map. Players see it too. With “reduce motion” or the window hidden, only a still tint stays.",
  kind: "Effect",
  kinds: { none: "None", rain: "Rain", snow: "Snow", mist: "Drifting mist" },
  strength: "Intensity",
  strengths: { light: "Light", medium: "Medium", strong: "Strong" },
  weatherOf: (scene, kind, strength) => `“${scene}” weather: ${kind.toLowerCase()}, ${strength.toLowerCase()}.`,
  videoUnreadable: "This video cannot be played here.",
  posterMaking: (scene) => `Making the still frame of “${scene}”'s video for the players…`,
  posterFailed: (scene) => `The still frame of “${scene}”'s video could not be made: the players see the scene covered.`,
};

export type AmbienceStrings = typeof pt;

/** The words for the interface's language (`pt…` or anything else). */
export function ambienceStrings(lang: string): AmbienceStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}

/** Both languages, for the tests. */
export const AMBIENCE_STRINGS = { pt, en };
