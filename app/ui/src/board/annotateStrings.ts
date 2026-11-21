// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What players' annotations inside a scene say (ADR 0121 steps T10b and
// T10c), in both of the interface's languages (ADR 0035): the game master's
// switch and his "clear" action in the scene's dialog, and the room's
// refusals of a player's change inside a scene. A refusal never says which
// player a thing is of, nor where a thing she drew met the fog or the edge
// of her sight: the players' annotations are free among them
// (T10c), and what is not theirs inside a scene is the game master's.

const pt = {
  annotate: "Jogadores podem anotar aqui",
  annotateHint: "Desenhos, textos e cartões de notas que os jogadores põem dentro da cena, também quem só vê o quadro. Um jogador que edita o quadro muda ou apaga o que os jogadores puseram; quem só vê, só o que pôs; o que é seu fica só seu. Desligado, só você muda algo na cena.",
  clear: (n: number) => (n === 1 ? "Limpar 1 anotação dos jogadores" : `Limpar ${n} anotações dos jogadores`),
  clearNone: "Os jogadores não anotaram nada nesta cena",
  clearTitle: "Apaga da cena o que os jogadores desenharam, escreveram ou puseram nela; o que é seu fica",
  clearAsk: (n: number) => (n === 1 ? "Apagar 1 anotação dos jogadores desta cena?" : `Apagar ${n} anotações dos jogadores desta cena?`),
  clearYes: "Apagar",
  clearNo: "Manter",
  cleared: (n: number, scene: string) => (n === 1 ? `1 anotação dos jogadores apagada da cena ${scene}.` : `${n} anotações dos jogadores apagadas da cena ${scene}.`),
  notPlayers: "Dentro da cena os jogadores mudam só o que os jogadores puseram.",
  outside: "Você só vê este quadro: fora de uma cena onde os jogadores podem anotar, você não muda nada.",
  heldWords: "Este cartão tem palavras que você não vê: você o move, as palavras ficam.",
  onlyOwn: "Você só vê este quadro: muda ou apaga só o que você pôs.",
  notYourStroke: "Esse traço não é seu.",
  notAnAnnotation: "Dentro da cena os jogadores põem só desenhos, textos e cartões de notas.",
  inside: "Dentro desta cena só o mestre muda algo agora.",
  outsideSight: "Você só pode desenhar onde enxerga: o que saía da sua visão foi descartado.",
};

const en: typeof pt = {
  annotate: "Players may annotate here",
  annotateHint: "Drawings, text and note cards the players put inside the scene, those who only see the board too. A player who edits the board changes or deletes what the players put; one who only sees it, only what she put; what is yours stays yours. Off, only you change anything in the scene.",
  clear: (n) => (n === 1 ? "Clear 1 of the players' annotations" : `Clear the players' ${n} annotations`),
  clearNone: "The players have annotated nothing in this scene",
  clearTitle: "Deletes from the scene what the players drew, wrote or put in it; what is yours stays",
  clearAsk: (n) => (n === 1 ? "Delete 1 of the players' annotations from this scene?" : `Delete the players' ${n} annotations from this scene?`),
  clearYes: "Delete",
  clearNo: "Keep",
  cleared: (n, scene) => (n === 1 ? `1 of the players' annotations deleted from the scene ${scene}.` : `The players' ${n} annotations deleted from the scene ${scene}.`),
  notPlayers: "Inside the scene players change only what players put there.",
  outside: "You only see this board: outside a scene where players may annotate, you change nothing.",
  heldWords: "This card holds words you are not shown: you move it, its words stay.",
  onlyOwn: "You only see this board: you change or delete only what you put there.",
  notYourStroke: "That stroke is not yours.",
  notAnAnnotation: "Inside the scene players put only drawings, text and note cards.",
  inside: "Inside this scene only the game master changes anything now.",
  outsideSight: "You can only draw where you can see: what reached outside your sight was dropped.",
};

export type AnnotateStrings = typeof pt;

export function annotateStrings(lang: string): AnnotateStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}

/** What the window says of a refused change inside a scene: `why` is the
 *  room's answer (`board_annotate` and `board_sight` in the server). */
export function refusedInsideLine(why: string, lang: string): string | null {
  const s = annotateStrings(lang);
  // "not yours": the words of a server before T10c.
  if (why.startsWith("not the players'") || why.startsWith("not yours")) return s.notPlayers;
  if (why.startsWith("you only see this board")) return s.outside;
  if (why.startsWith("a text card holds words")) return s.heldWords;
  // One who only sees the board: only her own (2026-11-21).
  if (why.startsWith("only your own")) return s.onlyOwn;
  // Her eraser over another's stroke (her window's own refusal, I5 of
  // 2026-11-21): said, never whose.
  if (why.startsWith("not your stroke")) return s.notYourStroke;
  if (why.startsWith("not an annotation")) return s.notAnAnnotation;
  if (why.startsWith("inside a scene")) return s.inside;
  // Into the fog or out of her sight (2026-11-18): only what her view
  // already shows her, never where.
  if (why.startsWith("outside your sight")) return s.outsideSight;
  return null;
}
