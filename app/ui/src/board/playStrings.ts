// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the play view and "Bring everyone here" say (ADR 0121 item 13, steps
// T7a and T7b), in both of the interface's languages (ADR 0035).

const pt = {
  open: "Abrir a cena",
  openTitle: "A cena em tela própria: o mapa, a grade e os tokens, sem editar — leve para o celular e para a TV",
  title: (name: string) => `Cena: ${name}`,
  scene: "Cena",
  close: "Fechar",
  closeTitle: "Voltar ao board (Esc)",
  zoomIn: "Aproximar",
  zoomOut: "Afastar",
  fit: "Ver a cena toda",
  stage: "O mapa da cena. Setas movem, + e − aproximam e afastam, 0 mostra a cena toda.",
  noMap: "Esta cena não tem imagem de mapa.",
  mapPreparing: "O mapa ainda está sendo preparado pelo mestre: ele precisa abrir esta cena.",
  tokens: (n: number) => (n === 1 ? "1 token na cena" : `${n} tokens na cena`),
  hiddenFromPlayers: "escondido dos jogadores",
  bring: "Trazer todos para cá",
  bringTitle: "Leva a visão de todos que veem este board para este lugar: a seleção, ou o que você está vendo",
  brought: "Você levou a visão de todos para cá.",
  moved: "O mestre moveu a sua visão.",
  back: "Voltar para onde eu estava",
  dismiss: "Dispensar",
  scenes: "Cenas",
  sceneRow: (name: string) => `Abrir a cena ${name}`,
  none: "Nenhuma cena neste board",
  window: "Janela dos jogadores",
  windowTitle: "Abre, em outra janela ou outra tela (a TV), a cena como o jogador escolhido a vê: só para olhar, e segue o \u201cTrazer todos para cá\u201d",
  windowNoPlayers: "Nenhum jogador ainda: convide alguém.",
  asPlayer: (name: string) => `Vendo como ${name}`,
  waiting: "Esperando o mestre mostrar uma cena…",
  fullscreen: "Tela cheia",
  exitFullscreen: "Sair da tela cheia",
};

const en: typeof pt = {
  open: "Open the scene",
  openTitle: "The scene on a screen of its own: the map, the grid and the tokens, with nothing to edit — light enough for a phone and a TV",
  title: (name: string) => `Scene: ${name}`,
  scene: "Scene",
  close: "Close",
  closeTitle: "Back to the board (Esc)",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  fit: "Show the whole scene",
  stage: "The scene's map. Arrows move, + and − zoom, 0 shows the whole scene.",
  noMap: "This scene has no map picture.",
  mapPreparing: "The map is still being prepared by the game master: he needs to open this scene.",
  tokens: (n: number) => (n === 1 ? "1 token in the scene" : `${n} tokens in the scene`),
  hiddenFromPlayers: "hidden from the players",
  bring: "Bring everyone here",
  bringTitle: "Moves the view of everyone who sees this board to this place: the selection, or what you are looking at",
  brought: "You moved everyone's view here.",
  moved: "The game master moved your view.",
  back: "Back to where I was",
  dismiss: "Dismiss",
  scenes: "Scenes",
  sceneRow: (name: string) => `Open the scene ${name}`,
  none: "No scene on this board",
  window: "Player window",
  windowTitle: "Opens, in another window or screen (the TV), the scene as the chosen player sees it: view only, and it follows \u201cBring everyone here\u201d",
  windowNoPlayers: "No players yet: invite someone.",
  asPlayer: (name) => `Seeing as ${name}`,
  waiting: "Waiting for the game master to show a scene…",
  fullscreen: "Full screen",
  exitFullscreen: "Leave full screen",
};

export type PlayStrings = typeof pt;

export function playStrings(lang: string): PlayStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
