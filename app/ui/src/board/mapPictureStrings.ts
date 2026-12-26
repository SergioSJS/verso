// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the map picture's guard says (ADR 0121 item 9, Q6b; the gate of
// 2026-11-18, B1), in both of the interface's languages (ADR 0035).

const pt = {
  ask: (scene: string) =>
    `Em ${scene} os jogadores recebem o mapa só em peças, e nada fora da visão ou sob a névoa sai do servidor. A figura do mapa em si ainda abre para quem a vê na pasta: escondê-la deles agora? Se ela já está no aparelho de alguém, isso não a tira de lá.`,
  hide: "Esconder a figura",
  keep: "Agora não",
  hidden: (scene: string) => `A figura do mapa de ${scene} agora é “Não vê” para a mesa.`,
  failed: "A figura do mapa não pôde ser escondida.",
  warn: (scenes: string) => `Os jogadores ainda abrem a figura do mapa de ${scenes} na pasta.`,
  warnTitle: "A cena tem visão ou névoa, mas a figura do mapa continua visível na pasta para os jogadores. Esconder a deixa “Não vê” para a mesa.",
  unshown: (scenes: string) => `Os jogadores não veem o mapa de ${scenes}: a figura está escondida deles. Mostre o mapa inteiro, ou ligue a visão dos tokens ou a névoa e eles veem por partes.`,
  unshownTitle: "Mostrar deixa a figura do mapa “Vê” para a mesa. Com visão ou névoa ela pode continuar escondida: os jogadores recebem só as partes que veem.",
  show: "Mostrar o mapa",
  shown: (scenes: string) => `Os jogadores agora veem o mapa de ${scenes}.`,
  showFailed: "O mapa não pôde ser mostrado.",
};

const en: typeof pt = {
  ask: (scene) =>
    `In ${scene} the players are served the map only in tiles, and nothing out of sight or under the fog leaves the server. The map's picture itself still opens for whoever sees it in the folder: hide it from them now? If someone's device already holds it, this does not take it back.`,
  hide: "Hide the picture",
  keep: "Not now",
  hidden: (scene) => `The map picture of ${scene} is now “Does not see” for the table.`,
  failed: "The map's picture could not be hidden.",
  warn: (scenes) => `Players can still open the map picture of ${scenes} in the folder.`,
  warnTitle: "The scene has vision or fog, but the map's picture still shows in the folder for the players. Hiding it makes it “Does not see” for the table.",
  unshown: (scenes) => `The players do not see the map of ${scenes}: its picture is hidden from them. Show the whole map, or turn token vision or the fog on and they see it part by part.`,
  unshownTitle: "Showing makes the map's picture “Sees” for the table. With vision or fog it can stay hidden: the players are served only the parts they see.",
  show: "Show the map",
  shown: (scenes) => `The players now see the map of ${scenes}.`,
  showFailed: "The map could not be shown.",
};

export type MapGuardStrings = typeof pt;

export function mapGuardStrings(lang: string): MapGuardStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
