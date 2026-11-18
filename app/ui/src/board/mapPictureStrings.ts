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
};

export type MapGuardStrings = typeof pt;

export function mapGuardStrings(lang: string): MapGuardStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
