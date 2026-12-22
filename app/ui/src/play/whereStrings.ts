// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What "Where everyone is" and the game master's call say (ADR 0121 item
// 13), in both of the interface's languages (ADR 0035): the Table panel's
// list, the play view's line, the token's "Call here" and the player's
// notice.

/** Names as a person lists them: "Ana, Bia e Caio". */
export const list = (names: readonly string[], lang: string): string => {
  try {
    return new Intl.ListFormat(lang, { style: "long", type: "conjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
};

const pt = {
  heading: "Onde estão",
  list: "Onde cada jogador está jogando",
  none: "Nenhum jogador na mesa agora.",
  out: "fora de cena",
  here: "Nesta cena",
  elsewhere: "Em outra",
  nobodyHere: "ninguém",
  lineLabel: "Onde estão os jogadores",
  go: (name: string) => `Ir até ${name}: abre o board e a cena onde está`,
  call: "Chamar",
  callTitle: (name: string) => `Chamar ${name} para a cena que você está jogando`,
  callAll: "Chamar todos",
  callAllTitle: "Chama todos os jogadores para esta cena, em qualquer board em que estejam",
  callHere: "Chamar para cá",
  callHereTitle: "Chama o jogador deste token para esta cena",
  needScene: "Vá até uma cena do board para chamar alguém até ela.",
  reached: (n: number) => (n === 0 ? "Ninguém foi chamado." : n === 1 ? "1 janela chamada." : `${n} janelas chamadas.`),
  unseen: (names: readonly string[]) => (names.length === 1 ? ` ${names[0]} não vê este board.` : ` ${list(names, "pt-BR")} não veem este board.`),
  sceneHidden: (names: readonly string[]) => (names.length === 1 ? ` ${names[0]} não vê esta cena: mostre a cena aos jogadores primeiro.` : ` ${list(names, "pt-BR")} não veem esta cena: mostre a cena aos jogadores primeiro.`),
  anyone: " Não sei quem joga este token: chamei todos que veem o board.",
  failed: "Não foi possível chamar.",
  summoned: (scene: string | null) => (scene ? `O mestre te chamou para ${scene}.` : "O mestre te chamou."),
  tokenElsewhere: (scene: string) => `Seu token está em ${scene}: aqui você só vê o que o mestre mostrar.`,
  back: "Voltar",
  backTitle: "Voltar para onde eu estava",
  dismiss: "Dispensar",
  hereItem: (name: string) => `Nesta cena: ${name}`,
  elseItem: (name: string, where: string) => `${name} (${where})`,
  chip: (here: number, away: number) => `${here} aqui · ${away} fora`,
  chipLabel: (here: number, away: number) => `Onde estão os jogadores: ${here} nesta cena, ${away} em outra. Abre a lista com os nomes`,
};

const en: typeof pt = {
  heading: "Where everyone is",
  list: "Where each player is playing",
  none: "No player at the table now.",
  out: "out of any scene",
  here: "In this scene",
  elsewhere: "Elsewhere",
  nobodyHere: "nobody",
  lineLabel: "Where the players are",
  go: (name: string) => `Go to ${name}: opens the board and the scene they are in`,
  call: "Call",
  callTitle: (name: string) => `Call ${name} to the scene you are playing`,
  callAll: "Call everyone",
  callAllTitle: "Calls every player to this scene, on whichever board they are",
  callHere: "Call here",
  callHereTitle: "Calls this token's player to this scene",
  needScene: "Go to a scene of the board to call someone to it.",
  reached: (n: number) => (n === 0 ? "Nobody was called." : n === 1 ? "1 window called." : `${n} windows called.`),
  unseen: (names: readonly string[]) => (names.length === 1 ? ` ${names[0]} does not see this board.` : ` ${list(names, "en")} do not see this board.`),
  sceneHidden: (names: readonly string[]) => (names.length === 1 ? ` ${names[0]} is not shown this scene: show it to the players first.` : ` ${list(names, "en")} are not shown this scene: show it to the players first.`),
  anyone: " Who plays this token is not known here: everyone who sees the board was called.",
  failed: "Could not call.",
  summoned: (scene: string | null) => (scene ? `The game master called you to ${scene}.` : "The game master called you."),
  tokenElsewhere: (scene: string) => `Your token is in ${scene}: here you only see what the game master shows.`,
  back: "Back",
  backTitle: "Back to where I was",
  dismiss: "Dismiss",
  hereItem: (name: string) => `In this scene: ${name}`,
  elseItem: (name: string, where: string) => `${name} (${where})`,
  chip: (here: number, away: number) => `${here} here · ${away} away`,
  chipLabel: (here: number, away: number) => `Where the players are: ${here} in this scene, ${away} elsewhere. Opens the list of names`,
};

export type WhereStrings = typeof pt;

export function whereStrings(lang: string): WhereStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}

/** What a call answered, in words: the windows called, who does not see
 *  the board, who is not shown the scene (a secret one: never called,
 *  decided 2026-12-06), and, for a token's call, that its player is not
 *  known. `scene_hidden` is absent from a server before 2026-12-06. */
export function summonSaid(ws: WhereStrings, r: { reached: number; unseen: readonly string[]; scene_hidden?: readonly string[] }, anyone = false): string {
  const hidden = r.scene_hidden ?? [];
  return `${ws.reached(r.reached)}${r.unseen.length > 0 ? ws.unseen(r.unseen) : ""}${hidden.length > 0 ? ws.sceneHidden(hidden) : ""}${anyone ? ws.anyone : ""}`;
}
