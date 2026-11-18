// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The words of a selected token's panel (ADR 0121 item 4), in both
// languages (ADR 0035).

const pt = {
  panel: (name: string) => `Token: ${name}`,
  openNote: "Abrir a nota",
  openNoteTitle: "Abre a nota deste token (a ficha)",
  bar: "Barra",
  noBar: "A nota não tem barra (nenhum contador na ficha).",
  size: "Tamanho",
  sizeLess: "Diminuir uma célula",
  sizeMore: "Aumentar uma célula",
  hp: "PV",
  /** Whose hit points the bar is: the note's (its first token on the
   *  board) or this token's own (a further token of the note). */
  hpSheet: "PV da ficha",
  hpToken: "PV deste token",
  barSheet: (label: string) => `${label} da ficha`,
  barToken: (label: string) => `${label} deste token`,
  face: "Para quem não vê a nota",
  noFace: "—",
  setFace: "Definir…",
  setFaceTitle: "O nome e a imagem que os jogadores que não veem a nota recebem (sem eles, esses jogadores não veem o token)",
  settings: "Ajustes do token…",
  settingsTitle: "O tamanho, o rosto público (nome e imagem) e a barra que os jogadores veem",
  maker: "Fazer a imagem…",
  hide: "Esconder dos jogadores",
  hideTitle: "Nenhum jogador recebe este token enquanto estiver escondido",
  hidden: "Escondido dos jogadores",
  remove: "Tirar do board",
  removeTitle: "Apaga o token deste board; a nota continua na pasta",
  move: "Em Jogar, arraste o token para movê-lo (ou setas, com ele em foco).",
  moveTouch: "Em Jogar, arraste o token para movê-lo.",
  noMove: "Só o mestre e quem edita a nota movem este token.",
  noteShort: "Ficha",
  noteAsideTitle: "Abre a nota deste token (a ficha) ao lado da mesa",
  hideShort: "Esconder",
  hiddenShort: "Escondido",
  settingsShort: "Ajustes",
  makerShort: "Imagem",
  initiativeShort: "Iniciativa",
  faceShort: "Rosto público",
  close: "Fechar o painel (Esc)",
  underFog: "sob névoa",
  underFogTitle: "Coberto pela névoa: os jogadores não veem este token",
};

const en: typeof pt = {
  panel: (name) => `Token: ${name}`,
  openNote: "Open the note",
  openNoteTitle: "Opens this token's note (the sheet)",
  bar: "Bar",
  noBar: "The note has no bar (no tracker in its sheet).",
  size: "Size",
  sizeLess: "One cell smaller",
  sizeMore: "One cell bigger",
  hp: "HP",
  hpSheet: "HP (sheet)",
  hpToken: "HP (this token)",
  barSheet: (label) => `${label} (sheet)`,
  barToken: (label) => `${label} (this token)`,
  face: "For who does not see the note",
  noFace: "—",
  setFace: "Set…",
  setFaceTitle: "The name and picture players who do not see the note are given (without them, those players do not see the token)",
  settings: "Token settings…",
  settingsTitle: "The size, the public face (name and picture) and the bar the players see",
  maker: "Make its picture…",
  hide: "Hide from the players",
  hideTitle: "No player is sent this token while it is hidden",
  hidden: "Hidden from the players",
  remove: "Take off the board",
  removeTitle: "Deletes the token from this board; the note stays in the folder",
  move: "In Play, drag the token to move it (or the arrows, with it focused).",
  moveTouch: "In Play, drag the token to move it.",
  noMove: "Only the game master and whoever edits the note move this token.",
  noteShort: "Sheet",
  noteAsideTitle: "Opens this token's note (the sheet) beside the table",
  hideShort: "Hide",
  hiddenShort: "Hidden",
  settingsShort: "Settings",
  makerShort: "Picture",
  initiativeShort: "Initiative",
  faceShort: "Public face",
  close: "Close the panel (Esc)",
  underFog: "under fog",
  underFogTitle: "Covered by the fog: the players do not see this token",
};

export type TokenPanelStrings = typeof pt;

export function tokenPanelStrings(lang: string): TokenPanelStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
