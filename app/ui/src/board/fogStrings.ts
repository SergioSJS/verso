// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the manual fog says (ADR 0121 item 8, step T11a), in both of the
// interface's languages (ADR 0035).

const pt = {
  fog: "Névoa",
  fogTitle: "Cobre e revela partes da cena para os jogadores. O que toca a névoa não chega a nenhum jogador; você vê a névoa meio transparente",
  group: "Névoa da cena",
  help: "Escolha cobrir ou revelar e a forma, e pinte sobre a cena. Com grade: setas movem a célula, Enter ou Espaço pinta a célula. Esc termina o polígono ou sai.",
  sense: "O que fazer",
  cover: "Cobrir",
  reveal: "Revelar",
  shape: "Forma",
  rect: "Retângulo",
  poly: "Polígono",
  brush: "Pincel",
  cells: "Células",
  size: "Tamanho do pincel",
  coverAll: "Cobrir tudo",
  revealAll: "Revelar tudo",
  finish: "Fechar o polígono",
  done: "Pronto",
  polyHelp: "Toque ou clique para pôr cada ponto; Enter ou o botão fecha o polígono.",
  outside: "Esse ponto não está numa cena.",
  noScene: "Faça uma cena (um grupo com uma grade) para pôr névoa nela.",
  full: "A névoa desta cena já tem traços demais: cubra ou revele tudo para recomeçar.",
  covered: "Coberto.",
  revealed: "Revelado.",
  allCovered: (s: string) => `${s}: tudo coberto.`,
  allRevealed: (s: string) => `${s}: tudo revelado.`,
  summary: (s: string, covered: boolean, covers: number, reveals: number) =>
    `Névoa de ${s}: começa ${covered ? "coberta" : "revelada"}; ${reveals} ${reveals === 1 ? "área revelada" : "áreas reveladas"}, ${covers} ${covers === 1 ? "área coberta" : "áreas cobertas"}.`,
  cell: (c: string) => `Célula ${c}`,
  mapAsk: "Enquanto a cena tem névoa, os jogadores recebem o mapa só em peças, e nada sob a névoa sai do servidor. A figura em si ainda abre para quem a vê na pasta: escondê-la deles agora? Se ela já está no aparelho de alguém, isso não a tira de lá.",
  mapHide: "Esconder a figura",
  mapKeep: "Agora não",
  mapHidden: "A figura do mapa agora é “Não vê” para a mesa.",
  mapFailed: "A figura do mapa não pôde ser escondida.",
  playersSee: (s: string) => `${s} tem névoa: só aparece o que não toca nela.`,
  drawn: "Esta cena não tem figura de mapa: a névoa num calabouço desenhado ainda não é oferecida (importe-o como figura).",
  players: "Figura dos jogadores…",
  playersTitle: "A mesma figura sem as salas secretas (no Watabou, desligue Salas secretas e exporte de novo): os jogadores recebem esta no lugar da sua",
  playersOff: "Sem figura dos jogadores",
  playersSet: (f: string) => `Os jogadores recebem ${f} no lugar da figura do mapa.`,
  playersCleared: "Os jogadores voltam a receber a figura do mapa.",
  preparing: (s: string, done: number, total: number) => `Preparando o mapa de ${s} para os jogadores: ${done} de ${total} peças.`,
  prepared: (s: string) => `O mapa de ${s} está pronto para os jogadores.`,
  prepareFailed: (s: string, why: string) => `O mapa de ${s} não pôde ser preparado para os jogadores: ${why}`,
  missing: (s: string) => `O mapa de ${s} ainda não foi preparado pelo mestre: a cena aparece coberta.`,
  mapOf: (s: string) => `Mapa de ${s}`,
};

const en: typeof pt = {
  fog: "Fog",
  fogTitle: "Covers and reveals parts of the scene for the players. Whatever touches the fog reaches no player; you see the fog half transparent",
  group: "The scene's fog",
  help: "Choose to cover or reveal and the shape, and paint over the scene. With a grid: arrows move the cell, Enter or Space paints the cell. Esc finishes the polygon or leaves.",
  sense: "What to do",
  cover: "Cover",
  reveal: "Reveal",
  shape: "Shape",
  rect: "Rectangle",
  poly: "Polygon",
  brush: "Brush",
  cells: "Cells",
  size: "Brush size",
  coverAll: "Cover all",
  revealAll: "Reveal all",
  finish: "Close the polygon",
  done: "Done",
  polyHelp: "Tap or click to place each point; Enter or the button closes the polygon.",
  outside: "That point is not in a scene.",
  noScene: "Make a scene (a group with a grid) to put fog in it.",
  full: "This scene's fog already has too many strokes: cover or reveal all to start again.",
  covered: "Covered.",
  revealed: "Revealed.",
  allCovered: (s) => `${s}: all covered.`,
  allRevealed: (s) => `${s}: all revealed.`,
  summary: (s, covered, covers, reveals) =>
    `Fog of ${s}: starts ${covered ? "covered" : "revealed"}; ${reveals} ${reveals === 1 ? "area revealed" : "areas revealed"}, ${covers} ${covers === 1 ? "area covered" : "areas covered"}.`,
  cell: (c) => `Cell ${c}`,
  mapAsk: "While the scene has fog, the players are served the map only in tiles, and nothing under the fog leaves the server. The picture itself still opens for whoever sees it in the folder: hide it from them now? If someone's device already holds it, this does not take it back.",
  mapHide: "Hide the picture",
  mapKeep: "Not now",
  mapHidden: "The map's picture is now “Does not see” for the table.",
  mapFailed: "The map's picture could not be hidden.",
  playersSee: (s) => `${s} has fog: only what does not touch it is shown.`,
  drawn: "This scene has no map picture: fog on a drawn dungeon is not offered yet (import it as a picture).",
  players: "Players' picture…",
  playersTitle: "The same picture without the secret rooms (in Watabou, turn Secret rooms off and export again): the players are served this one in place of yours",
  playersOff: "No players' picture",
  playersSet: (f) => `The players are served ${f} in place of the map's picture.`,
  playersCleared: "The players are served the map's picture again.",
  preparing: (s, done, total) => `Preparing the map of ${s} for the players: ${done} of ${total} tiles.`,
  prepared: (s) => `The map of ${s} is ready for the players.`,
  prepareFailed: (s, why) => `The map of ${s} could not be prepared for the players: ${why}`,
  missing: (s) => `The map of ${s} is not prepared by the game master yet: the scene shows covered.`,
  mapOf: (s) => `Map of ${s}`,
};

export type FogStrings = typeof pt;

/** The words for the interface's language (`pt…` or anything else). */
export function fogStrings(lang: string): FogStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
