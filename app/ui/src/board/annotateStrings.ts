// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What players' annotations inside a scene say (ADR 0121 step T10b), in both
// of the interface's languages (ADR 0035): the game master's switch and his
// "clear" action in the scene's dialog, and the room's refusals of a
// player's change inside a scene. A refusal never says whose a thing is.

const pt = {
  annotate: "Jogadores podem anotar aqui",
  annotateHint: "Desenhos, textos e cartões de notas que os jogadores põem dentro da cena. Cada um muda só o que pôs; você muda tudo. Desligado, só você muda algo na cena.",
  clear: (n: number) => (n === 1 ? "Limpar 1 anotação dos jogadores" : `Limpar ${n} anotações dos jogadores`),
  clearNone: "Os jogadores não anotaram nada nesta cena",
  clearTitle: "Apaga da cena o que os jogadores desenharam, escreveram ou puseram nela; o que é seu fica",
  clearAsk: (n: number) => (n === 1 ? "Apagar 1 anotação dos jogadores desta cena?" : `Apagar ${n} anotações dos jogadores desta cena?`),
  clearYes: "Apagar",
  clearNo: "Manter",
  cleared: (n: number, scene: string) => (n === 1 ? `1 anotação dos jogadores apagada da cena ${scene}.` : `${n} anotações dos jogadores apagadas da cena ${scene}.`),
  notYours: "Dentro da cena você muda só o que você mesmo pôs.",
  notAnAnnotation: "Dentro da cena os jogadores põem só desenhos, textos e cartões de notas.",
  inside: "Dentro desta cena só o mestre muda algo agora.",
};

const en: typeof pt = {
  annotate: "Players may annotate here",
  annotateHint: "Drawings, text and note cards the players put inside the scene. Each changes only what they put; you change anything. Off, only you change anything in the scene.",
  clear: (n) => (n === 1 ? "Clear 1 of the players' annotations" : `Clear the players' ${n} annotations`),
  clearNone: "The players have annotated nothing in this scene",
  clearTitle: "Deletes from the scene what the players drew, wrote or put in it; what is yours stays",
  clearAsk: (n) => (n === 1 ? "Delete 1 of the players' annotations from this scene?" : `Delete the players' ${n} annotations from this scene?`),
  clearYes: "Delete",
  clearNo: "Keep",
  cleared: (n, scene) => (n === 1 ? `1 of the players' annotations deleted from the scene ${scene}.` : `The players' ${n} annotations deleted from the scene ${scene}.`),
  notYours: "Inside the scene you change only what you put there yourself.",
  notAnAnnotation: "Inside the scene players put only drawings, text and note cards.",
  inside: "Inside this scene only the game master changes anything now.",
};

export type AnnotateStrings = typeof pt;

export function annotateStrings(lang: string): AnnotateStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}

/** What the window says of a refused change inside a scene: `why` is the
 *  room's answer (`board_annotate` and `board_sight` in the server). */
export function refusedInsideLine(why: string, lang: string): string | null {
  const s = annotateStrings(lang);
  if (why.startsWith("not yours")) return s.notYours;
  if (why.startsWith("not an annotation")) return s.notAnAnnotation;
  if (why.startsWith("inside a scene")) return s.inside;
  return null;
}
