// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The words of the question asked when notes are dropped on a scene
// (ADR 0121 P1-6), of the line said when a token leaves the board and of
// an undo's notice, in both languages (ADR 0035).

const pt = {
  /** The question, naming the choices shown (a pin only on a map). */
  title: "Token ou cartão?",
  titlePin: "Token, cartão ou alfinete?",
  /** What is being dropped: one note by its name, or how many. */
  lead: (names: readonly string[]) => (names.length === 1 ? `Colocar «${names[0]}» nesta cena como:` : `Colocar ${names.length} notas nesta cena como:`),
  token: "Token",
  tokenHint: "Redondo, do tamanho de uma célula, preso às células da cena",
  card: "Cartão",
  cardHint: "Um cartão comum da nota",
  pin: "Alfinete",
  pinHint: "Um alfinete da nota no mapa",
  cancel: "Cancelar",
  madeMany: (n: number) => `${n} notas viraram tokens.`,
  /** A token, or several, taken off the board (the line with its Undo). */
  gone: (names: readonly string[]) => (names.length === 1 ? `${names[0]} saiu do board` : `${names.length} tokens saíram do board`),
  /** Tokens that took a teleport to another board. */
  went: (names: readonly string[], board: string) => (names.length === 1 ? `${names[0]} foi para ${board}` : `${names.length} tokens foram para ${board}`),
  undo: "Desfazer",
  undoTitle: "Põe de volta no board o que acabou de sair",
  back: (names: readonly string[]) => (names.length === 1 ? `${names[0]} voltou ao board.` : `${names.length} tokens voltaram ao board.`),
  /** Scenes, as a line names them, taken off the board and put back. */
  scenes: (names: readonly string[]) => (names.length === 1 ? `a cena “${names[0] || "Sem nome"}”` : `${names.length} cenas`),
  sceneGone: (names: readonly string[]) => (names.length === 1 ? `A cena “${names[0] || "Sem nome"}” saiu do board` : `${names.length} cenas saíram do board`),
  sceneBack: (names: readonly string[]) => (names.length === 1 ? `A cena “${names[0] || "Sem nome"}” voltou ao board.` : `${names.length} cenas voltaram ao board.`),
  undone: (names: readonly string[]) => (names.length === 1 ? `Desfeito: ${names[0]}` : `Desfeito: ${names.length} tokens`),
  /** An undo, and a redo, of anything else: the status bar's line. */
  undoneAny: "Desfeito.",
  redone: "Refeito.",
};

const en: typeof pt = {
  title: "Token or card?",
  titlePin: "Token, card or pin?",
  lead: (names) => (names.length === 1 ? `Put “${names[0]}” on this scene as:` : `Put ${names.length} notes on this scene as:`),
  token: "Token",
  tokenHint: "Round, one cell in size, held to the scene's cells",
  card: "Card",
  cardHint: "A plain card of the note",
  pin: "Pin",
  pinHint: "A pin of the note on the map",
  cancel: "Cancel",
  madeMany: (n) => `${n} notes are tokens now.`,
  gone: (names) => (names.length === 1 ? `${names[0]} taken off the board` : `${names.length} tokens taken off the board`),
  went: (names, board) => (names.length === 1 ? `${names[0]} went to ${board}` : `${names.length} tokens went to ${board}`),
  undo: "Undo",
  undoTitle: "Puts back on the board what just left it",
  back: (names) => (names.length === 1 ? `${names[0]} is back on the board.` : `${names.length} tokens are back on the board.`),
  scenes: (names) => (names.length === 1 ? `the scene “${names[0] || "Untitled"}”` : `${names.length} scenes`),
  sceneGone: (names) => (names.length === 1 ? `The scene “${names[0] || "Untitled"}” was taken off the board` : `${names.length} scenes were taken off the board`),
  sceneBack: (names) => (names.length === 1 ? `The scene “${names[0] || "Untitled"}” is back on the board.` : `${names.length} scenes are back on the board.`),
  undone: (names) => (names.length === 1 ? `Undone: ${names[0]}` : `Undone: ${names.length} tokens`),
  undoneAny: "Undone.",
  redone: "Redone.",
};

export type DropAskStrings = typeof pt;

export function dropAskStrings(lang: string): DropAskStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
