// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What hiding things from the players says (ADR 0121 step T5), in both of
// the interface's languages (ADR 0035).

const pt = {
  hide: "Escondido dos jogadores",
  hideTitle: "Esconde o que está selecionado dos jogadores: quem só vê o board não recebe nada disso, nem o traço",
  hiddenNow: (n: number) => (n === 1 ? "Escondido dos jogadores: 1 item." : `Escondidos dos jogadores: ${n} itens.`),
  shownNow: (n: number) => (n === 1 ? "Mostrado aos jogadores: 1 item." : `Mostrados aos jogadores: ${n} itens.`),
  newHidden: "Novos itens escondidos",
  newHiddenTitle: "Enquanto ligado, tudo o que você pôr neste board (desenho, cartão, alfinete, o que colar ou soltar) já nasce escondido dos jogadores, até você mostrar. É só desta janela: não vai para o arquivo.",
  newHiddenOn: "Novos itens escondidos: ligado. O que você pôr nasce escondido dos jogadores.",
  newHiddenOff: "Novos itens escondidos: desligado.",
  showAll: "Mostrar tudo que está escondido",
  showAllTitle: "Mostra aos jogadores tudo o que está escondido neste board",
  showAllAsk: (n: number) => (n === 1 ? "Mostrar aos jogadores 1 item escondido?" : `Mostrar aos jogadores ${n} itens escondidos?`),
  showAllYes: "Mostrar",
  showAllNo: "Cancelar",
  mark: (what: string) => `Escondido dos jogadores: ${what}`,
  markTitle: "Escondido dos jogadores",
  menuHide: "Esconder dos jogadores",
  menuShow: "Mostrar aos jogadores",
  things: { drawn: "desenho", edge: "seta", scene: (name: string) => `a cena ${name}` },
  // A whole scene, from its chip's menu.
  sceneHide: "Esconder esta cena dos jogadores",
  sceneHideTitle: "Os jogadores deixam de receber a cena e tudo o que há nela, até você mostrar",
  sceneShow: "Mostrar esta cena aos jogadores",
  sceneShowTitle: "Os jogadores passam a receber a cena, como a névoa e a visão dela deixam",
  sceneHidden: (name: string) => `A cena “${name}” está escondida dos jogadores, com tudo o que há nela.`,
  sceneShown: (name: string) => `A cena “${name}” aparece para os jogadores.`,
  sceneMark: "escondida dos jogadores",
};

export type HiddenStrings = typeof pt;

const en: HiddenStrings = {
  hide: "Hidden from players",
  hideTitle: "Hides the selection from the players: those who only see the board receive none of it, not even the stroke",
  hiddenNow: (n) => (n === 1 ? "Hidden from players: 1 item." : `Hidden from players: ${n} items.`),
  shownNow: (n) => (n === 1 ? "Shown to players: 1 item." : `Shown to players: ${n} items.`),
  newHidden: "New items hidden",
  newHiddenTitle: "While on, everything you put on this board (a drawing, a card, a pin, what you paste or drop) is born hidden from the players until you show it. It is this window's alone: it is not written to the file.",
  newHiddenOn: "New items hidden: on. What you put is born hidden from the players.",
  newHiddenOff: "New items hidden: off.",
  showAll: "Show everything hidden",
  showAllTitle: "Shows the players everything hidden on this board",
  showAllAsk: (n) => (n === 1 ? "Show the players 1 hidden item?" : `Show the players ${n} hidden items?`),
  showAllYes: "Show",
  showAllNo: "Cancel",
  mark: (what) => `Hidden from players: ${what}`,
  markTitle: "Hidden from players",
  menuHide: "Hide from players",
  menuShow: "Show to players",
  things: { drawn: "drawing", edge: "arrow", scene: (name) => `the scene ${name}` },
  sceneHide: "Hide this scene from players",
  sceneHideTitle: "The players no longer receive the scene nor anything in it, until you show it",
  sceneShow: "Show this scene to players",
  sceneShowTitle: "The players receive the scene, as its fog and vision let them",
  sceneHidden: (name) => `The scene “${name}” is hidden from the players, with everything in it.`,
  sceneShown: (name) => `The scene “${name}” is shown to the players.`,
  sceneMark: "hidden from players",
};

/** The words for the interface's language (`pt…` or anything else). */
export function hiddenStrings(lang: string): HiddenStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
