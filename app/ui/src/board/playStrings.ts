// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the table on the board, "Trazer todos aqui" and the player window
// say (ADR 0121 item 13; ADR 0124), in both of the interface's languages
// (ADR 0035).

const pt = {
  title: (name: string) => `Cena: ${name}`,
  scene: "Cena",
  brought: "Você levou a visão de todos para cá.",
  moved: "O mestre moveu a sua visão.",
  back: "Voltar para onde eu estava",
  dismiss: "Dispensar",
  scenes: "Cenas",
  window: "Janela dos jogadores",
  windowTitle: "Abre, em outra janela ou outra tela (a TV), o board como o jogador escolhido o vê: só para olhar, em tela cheia (F), e segue o \u201cTrazer todos aqui\u201d",
  asPlayer: (name: string) => `Vendo como ${name}`,
  waiting: "Esperando o mestre mostrar uma cena…",
  fullscreen: "Tela cheia",
  exitFullscreen: "Sair da tela cheia",
  wallsTitle: "Mostra ou esconde as paredes e as portas (só você as vê); um clique numa porta a abre ou fecha",
  fogRevealAll: "Revelar tudo…",
  fogRevealAllTitle: "Mostra a cena inteira a todos os jogadores (pergunta antes)",
  fogRevealAsk: "Revelar a cena inteira para os jogadores?",
  fogRevealYes: "Revelar tudo",
  cancel: "Cancelar",
  mine: "Meu token",
  // A table player with no token in the scene (the UX review of 2026-11-19, I6).
  alone: "Você não tem token nesta cena: você vê o que o mestre mostra.",
  aloneMine: (scene: string) => `Ir ao seu token em ${scene}`,
  fogCoverAll: "Cobrir tudo",
  fogRestart: "Recomeçar a exploração…",
  fogRestartTitle: "Numa cena com visão: o explorado e os fantasmas somem, tudo volta coberto menos o que os tokens veem agora (pergunta antes)",
  grid: "Grade…",
  gridTitle: "A grade da cena: aparência, tamanho e alinhamento",
  more: "Mais",
  windowShort: "Janela do jogador",
  // A switch's state in the top bar's tooltip (2026-11-18).
  wallsShown: "Mostrar paredes e portas",
  stateOn: "ligado",
  stateOff: "desligado",
  statePaused: "pausada",
  stateRunning: "em jogo",
  // "＋ Token" (the maintainer's request of 2026-11-18).
  addTokenNote: "Escolha uma nota (.md) para fazer um token.",
  addTokenPick: "Token de qual nota?",
  addTokenUnseen: (name: string) => `${name} está no mapa, e só você o vê. Para mostrá-lo, use o olho nos botões do token.`,
};

const en: typeof pt = {
  title: (name: string) => `Scene: ${name}`,
  scene: "Scene",
  brought: "You moved everyone's view here.",
  moved: "The game master moved your view.",
  back: "Back to where I was",
  dismiss: "Dismiss",
  scenes: "Scenes",
  window: "Player window",
  windowTitle: "Opens, in another window or screen (the TV), the board as the chosen player sees it: view only, full screen (F), and it follows \u201cBring everyone here\u201d",
  asPlayer: (name) => `Seeing as ${name}`,
  waiting: "Waiting for the game master to show a scene…",
  fullscreen: "Full screen",
  exitFullscreen: "Leave full screen",
  wallsTitle: "Shows or hides the walls and doors (only you see them); a click on a door opens or shuts it",
  fogRevealAll: "Reveal all…",
  fogRevealAllTitle: "Shows the whole scene to every player (asks first)",
  fogRevealAsk: "Reveal the whole scene to the players?",
  fogRevealYes: "Reveal all",
  cancel: "Cancel",
  mine: "My token",
  alone: "You have no token in this scene: you see what the game master shows.",
  aloneMine: (scene: string) => `Go to your token in ${scene}`,
  fogCoverAll: "Cover all",
  fogRestart: "Reset exploration…",
  fogRestartTitle: "In a scene with vision: what was explored and the ghosts go, everything covered again but what the tokens see now (asks first)",
  grid: "Grid…",
  gridTitle: "The scene's grid: its look, size and alignment",
  more: "More",
  windowShort: "Player window",
  wallsShown: "Show walls and doors",
  stateOn: "on",
  stateOff: "off",
  statePaused: "paused",
  stateRunning: "running",
  addTokenNote: "Pick a note (.md) to make a token.",
  addTokenPick: "A token of which note?",
  addTokenUnseen: (name) => `${name} is on the map, and only you see it. To show it, use the eye in the token's buttons.`,
};

export type PlayStrings = typeof pt;

export function playStrings(lang: string): PlayStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
