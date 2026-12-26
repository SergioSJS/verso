// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The words of tokens on a board (ADR 0121 step T4), in both languages.

import type { NotAdded } from "../table/notAdded";
import { type BarState } from "./token";
import { type Mark } from "./tokenState";

export type TokenStrings = {
  makeToken: string;
  makeTokenTitle: string;
  tokenSettings: string;
  tokenSettingsTitle: string;
  tokenMade: (name: string) => string;
  tokenSaved: string;
  tokenUnmade: (name: string) => string;
  dialogTitle: (name: string) => string;
  size: string;
  sizeHint: string;
  faceHeading: string;
  faceHint: string;
  faceName: string;
  /** The name written inside the token (2026-11-24), off by default. */
  labelShown: string;
  labelHint: string;
  facePicture: string;
  pickPicture: string;
  pickPictureAsk: string;
  clearPicture: string;
  noPicture: string;
  barHeading: string;
  /** The bars' choice (2026-11-18): which tracker, none, a second one. */
  barPick: string;
  barPickHint: string;
  barNone: string;
  bar2Pick: string;
  barMissing: (key: string) => string;
  noTrackers: string;
  /** A token hidden from the players, said to the game master. */
  hiddenBadge: string;
  /** Not hidden, but no player is served it: no face, its note unseen. */
  unseenBadge: string;
  marks: Record<Mark, string>;
  barShown: string;
  barHint: string;
  apply: string;
  cancel: string;
  unmake: string;
  /** The token, said: its name (one with none served says so), the players' name, its size, its bar. */
  token: (name: string) => string;
  players: (name: string) => string;
  noFace: string;
  hiddenToken: string;
  /** A size as text shows it: "½ célula", "2 células". */
  cells: (n: number) => string;
  /** A size as a screen reader says it: "meia célula", "um quarto de célula". */
  cellsSaid: (n: number) => string;
  barOf: (label: string, current: number, max: number | string) => string;
  state: Record<BarState, string>;
  barState: (state: string) => string;
  barLess: (label: string) => string;
  barMore: (label: string) => string;
  barRefused: string;
  barChanged: string;
  tokens: string;
  addInitiative: string;
  addInitiativeTitle: string;
  initiativeAdded: (name: string) => string;
  initiativeNot: Record<NotAdded, string>;
};

const pt: TokenStrings = {
  makeToken: "Tornar token",
  makeTokenTitle: "Fazer deste cartão de nota um token: redondo, do tamanho de uma célula, preso às células da cena",
  tokenSettings: "Token",
  tokenSettingsTitle: "O tamanho do token, o rosto que os jogadores veem e a barra",
  tokenMade: (n) => `${n} virou um token.`,
  tokenSaved: "Token salvo.",
  tokenUnmade: (n) => `${n} voltou a ser um cartão.`,
  dialogTitle: (n) => `Token: ${n}`,
  size: "Tamanho (células)",
  sizeHint: "Quantas células o token ocupa de lado: ¼ e ½ cabem 16 e 4 numa célula.",
  faceHeading: "O rosto público",
  faceHint: "É tudo o que um jogador que não vê a nota recebe do token. Sem nome nem imagem, esse jogador não vê o token.",
  faceName: "Nome para os jogadores",
  labelShown: "Mostrar o nome no token",
  labelHint: "Escrito dentro do token, numa faixa ao pé dele. Desligado, o nome aparece só quando alguém age sobre o token. Cada um lê o nome que pode ler.",
  facePicture: "Imagem para os jogadores",
  pickPicture: "Escolher imagem…",
  pickPictureAsk: "Que figura usar no token?",
  clearPicture: "Sem imagem",
  noPicture: "Nenhuma (as iniciais)",
  barHeading: "A barra",
  barPick: "Barra",
  barPickHint: "Qual contador da ficha o token mostra (o primeiro, se você não escolher). Só você e quem vê a nota veem o número.",
  barNone: "Nenhuma",
  bar2Pick: "Segunda barra (pequena)",
  barMissing: (k) => `${k} (não está mais na ficha)`,
  noTrackers: "A ficha desta nota não tem contador: o token não mostra barra.",
  hiddenBadge: "escondido dos jogadores",
  unseenBadge: "os jogadores não o veem: não tem rosto e a nota é só sua",
  marks: { dead: "Morto", prone: "Caído", asleep: "Inconsciente", stunned: "Atordoado", bound: "Preso", afraid: "Amedrontado", poisoned: "Envenenado", focus: "Concentrado", marked: "Marcado" },
  barShown: "Mostrar aos jogadores que não veem a nota o estado da barra",
  barHint: "Em quatro passos (ileso, ferido, muito ferido, caído), nunca o número. Desligado: só o mestre e quem move o token veem a barra.",
  apply: "Aplicar",
  cancel: "Cancelar",
  unmake: "Voltar a ser um cartão",
  token: (n) => (n ? `Token ${n}` : "Token sem nome"),
  players: (n) => `jogadores: ${n}`,
  noFace: "sem rosto: os jogadores que não veem a nota não o veem",
  hiddenToken: "token",
  cells: (n) => (n === 0.25 ? "¼ de célula" : n === 0.5 ? "½ célula" : n === 1 ? "1 célula" : `${n} células`),
  cellsSaid: (n) => (n === 0.25 ? "um quarto de célula" : n === 0.5 ? "meia célula" : n === 1 ? "1 célula" : `${n} células`),
  barOf: (l, c, m) => `${l}: ${c} de ${m}`,
  state: { unhurt: "ileso", hurt: "ferido", badly: "muito ferido", down: "caído" },
  barState: (s) => `Estado: ${s}`,
  barLess: (l) => `${l}: menos um`,
  barMore: (l) => `${l}: mais um`,
  barRefused: "Você não edita essa nota: a barra não mudou.",
  barChanged: "A nota mudou enquanto isso: a barra não foi gravada. Tente de novo.",
  tokens: "Tokens",
  addInitiative: "Pôr na iniciativa",
  addInitiativeTitle: "Acrescenta este token ao fim da lista de iniciativa da mesa",
  initiativeAdded: (n) => `${n} entrou na iniciativa.`,
  initiativeNot: {
    there: "Não foi para a iniciativa: já está na lista.",
    full: "Não foi para a iniciativa: a lista está cheia. Tire dela quem não luta mais.",
    refused: "Não foi para a iniciativa: a mesa recusou.",
  },
};

const en: TokenStrings = {
  makeToken: "Make a token",
  makeTokenTitle: "Make this note's card a token: round, one cell in size, held to the scene's cells",
  tokenSettings: "Token",
  tokenSettingsTitle: "The token's size, the face the players see, and its bar",
  tokenMade: (n) => `${n} is a token now.`,
  tokenSaved: "Token saved.",
  tokenUnmade: (n) => `${n} is a card again.`,
  dialogTitle: (n) => `Token: ${n}`,
  size: "Size (cells)",
  sizeHint: "How many cells the token takes on a side: 16 of ¼ and 4 of ½ fit in a cell.",
  faceHeading: "The public face",
  faceHint: "All a player who does not see the note is given of the token. With no name and no picture, that player does not see the token.",
  faceName: "Name for the players",
  labelShown: "Show the name on the token",
  labelHint: "Written inside the token, on a strip at its foot. Off, the name shows only when someone acts on the token. Each person reads the name they may read.",
  facePicture: "Picture for the players",
  pickPicture: "Choose a picture…",
  pickPictureAsk: "Which picture for the token?",
  clearPicture: "No picture",
  noPicture: "None (the initials)",
  barHeading: "The bar",
  barPick: "Bar",
  barPickHint: "Which of the sheet's trackers the token shows (the first, unless you choose). Only you and whoever sees the note see the number.",
  barNone: "None",
  bar2Pick: "Second bar (small)",
  barMissing: (k) => `${k} (no longer in the sheet)`,
  noTrackers: "This note's sheet has no tracker: the token shows no bar.",
  hiddenBadge: "hidden from the players",
  unseenBadge: "the players do not see it: it has no face and its note is yours alone",
  marks: { dead: "Dead", prone: "Prone", asleep: "Unconscious", stunned: "Stunned", bound: "Restrained", afraid: "Frightened", poisoned: "Poisoned", focus: "Concentrating", marked: "Marked" },
  barShown: "Show the players who do not see the note the bar's state",
  barHint: "In four steps (unhurt, hurt, badly hurt, down), never the number. Off: only the game master and whoever moves the token see the bar.",
  apply: "Apply",
  cancel: "Cancel",
  unmake: "Make it a card again",
  token: (n) => (n ? `Token ${n}` : "Token with no name"),
  players: (n) => `players: ${n}`,
  noFace: "no face: players who do not see the note do not see it",
  hiddenToken: "token",
  cells: (n) => (n === 0.25 ? "¼ cell" : n === 0.5 ? "½ cell" : n === 1 ? "1 cell" : `${n} cells`),
  cellsSaid: (n) => (n === 0.25 ? "a quarter cell" : n === 0.5 ? "half a cell" : n === 1 ? "1 cell" : `${n} cells`),
  barOf: (l, c, m) => `${l}: ${c} of ${m}`,
  state: { unhurt: "unhurt", hurt: "hurt", badly: "badly hurt", down: "down" },
  barState: (s) => `State: ${s}`,
  barLess: (l) => `${l}: one less`,
  barMore: (l) => `${l}: one more`,
  barRefused: "You do not edit that note: the bar did not change.",
  barChanged: "The note changed meanwhile: the bar was not written. Try again.",
  tokens: "Tokens",
  addInitiative: "Add to initiative",
  addInitiativeTitle: "Adds this token to the end of the table's initiative list",
  initiativeAdded: (n) => `${n} joined the initiative.`,
  initiativeNot: {
    there: "Not added to the initiative: it is on the list already.",
    full: "Not added to the initiative: the list is full. Take off who fights no more.",
    refused: "Not added to the initiative: the table refused it.",
  },
};

export function tokenStrings(lang: string): TokenStrings {
  return lang.startsWith("pt") ? pt : en;
}
