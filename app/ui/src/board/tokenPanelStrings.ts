// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The words of a selected token's HUD (ADR 0121 item 4; the round buttons
// around the token, 2026-11-18), in both languages (ADR 0035).

const pt = {
  panel: (name: string) => `Token: ${name}`,
  openNoteTitle: "Abre a nota deste token (a ficha)",
  bar: "Barra",
  noBar: "A nota não tem barra (nenhum contador na ficha).",
  size: "Tamanho",
  sizeLess: "Diminuir uma célula",
  sizeMore: "Aumentar uma célula",
  /** Whose hit points the bar is: the note's (its first token on the
   *  board) or this token's own (a further token of the note). */
  hpSheet: "PV da ficha",
  /** The pill's visible name of a hit points bar. */
  hpShort: "PV",
  barOff: "Sem barra: desligada nos Ajustes do token.",
  /** "Mover livre" (the game master's; moveFree.ts). */
  free: "Mover livre",
  freeOn: "ligado",
  freeOff: "desligado",
  freeTitle: "Desligado: seus movimentos no modo Tokens respeitam as paredes, como os de um jogador. Ligue para atravessá-las (ou segure Alt ao arrastar)",
  freeOnTitle: "Ligado: seus movimentos no modo Tokens atravessam as paredes. Clique para desligar",
  hpToken: "PV deste token",
  barSheet: (label: string) => `${label} da ficha`,
  barToken: (label: string) => `${label} deste token`,
  settingsTitle: "O tamanho, o rosto público (nome e imagem) e a barra que os jogadores veem",
  maker: "Fazer a imagem…",
  hide: "Esconder dos jogadores",
  hideTitle: "Nenhum jogador recebe este token enquanto estiver escondido",
  show: "Mostrar aos jogadores",
  showTitle: "Escondido: nenhum jogador recebe este token. Clique para mostrá-lo de novo",
  remove: "Tirar do board",
  removeTitle: "Apaga o token deste board; a nota continua na pasta",
  removeAsk: (name: string) => `Tirar ${name} do board? A nota continua na pasta.`,
  removeYes: "Tirar",
  removeNo: "Cancelar",
  noteShort: "Ficha",
  noteAsideTitle: "Abre a nota deste token (a ficha) ao lado da mesa",
  settingsShort: "Ajustes",
  makerShort: "Imagem",
  initiativeShort: "Iniciativa",
  more: "Mais ações do token",
  auras: "Auras",
  aurasTitle: "Auras do token: até duas, um raio em casas a partir da borda, uma cor e quem vê",
  close: "Fechar o painel (Esc)",
  underFog: "sob névoa",
  underFogTitle: "Coberto pela névoa: os jogadores não veem este token",
};

const en: typeof pt = {
  panel: (name) => `Token: ${name}`,
  openNoteTitle: "Opens this token's note (the sheet)",
  bar: "Bar",
  noBar: "The note has no bar (no tracker in its sheet).",
  size: "Size",
  sizeLess: "One cell smaller",
  sizeMore: "One cell bigger",
  hpSheet: "HP (sheet)",
  hpShort: "HP",
  barOff: "No bar: turned off in the token's settings.",
  free: "Move freely",
  freeOn: "on",
  freeOff: "off",
  freeTitle: "Off: your moves in Tokens mode are held by the walls, as a player's are. Turn it on to pass them (or hold Alt while dragging)",
  freeOnTitle: "On: your moves in Tokens mode pass the walls. Click to turn it off",
  hpToken: "HP (this token)",
  barSheet: (label) => `${label} (sheet)`,
  barToken: (label) => `${label} (this token)`,
  settingsTitle: "The size, the public face (name and picture) and the bar the players see",
  maker: "Make its picture…",
  hide: "Hide from the players",
  hideTitle: "No player is sent this token while it is hidden",
  show: "Show to the players",
  showTitle: "Hidden: no player is sent this token. Click to show it again",
  remove: "Take off the board",
  removeTitle: "Deletes the token from this board; the note stays in the folder",
  removeAsk: (name) => `Take ${name} off the board? The note stays in the folder.`,
  removeYes: "Take off",
  removeNo: "Cancel",
  noteShort: "Sheet",
  noteAsideTitle: "Opens this token's note (the sheet) beside the table",
  settingsShort: "Settings",
  makerShort: "Picture",
  initiativeShort: "Initiative",
  more: "More token actions",
  auras: "Auras",
  aurasTitle: "The token's auras: up to two, a radius in cells from its edge, a colour and who sees it",
  close: "Close the panel (Esc)",
  underFog: "under fog",
  underFogTitle: "Covered by the fog: the players do not see this token",
};

export type TokenPanelStrings = typeof pt;

export function tokenPanelStrings(lang: string): TokenPanelStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
