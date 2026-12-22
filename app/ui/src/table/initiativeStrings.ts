// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the table's initiative list says (ADR 0121 item 12, T6), in pt-BR and
// English: an ordered list of characters, each with an "already acted" check.

import { LANG } from "../strings";
import type { NotAdded } from "./notAdded";

type Words = {
  heading: string;
  list: string;
  empty: string;
  emptyMaster: string;
  /** The check's name for a screen reader: the character's. */
  acted: (name: string) => string;
  /** The read-only state said as words, for the player's list. */
  actedWord: string;
  notActedWord: string;
  shown: (name: string) => string;
  hidden: (name: string) => string;
  showTitle: string;
  hideTitle: string;
  seenAs: (name: string) => string;
  notSeen: string;
  up: (name: string) => string;
  down: (name: string) => string;
  remove: (name: string) => string;
  moved: (name: string, place: number, of: number) => string;
  removed: (name: string) => string;
  clear: string;
  clearTitle: string;
  cleared: string;
  addLabel: string;
  addPlaceholder: string;
  add: string;
  added: (name: string) => string;
  /** Why it was not added: on the list already, the list full, or neither. */
  notAdded: Record<NotAdded, string>;
  noNote: string;
  keys: string;
};

const pt: Words = {
  heading: "Iniciativa",
  list: "Ordem de iniciativa",
  empty: "A iniciativa ainda não tem ninguém que você veja.",
  emptyMaster: "Ninguém na lista. Ponha um token pela cena, ou escreva o nome de uma nota.",
  acted: (n) => `${n}: já agiu`,
  actedWord: "já agiu",
  notActedWord: "ainda não agiu",
  shown: (n) => `${n}: os jogadores veem esta entrada`,
  hidden: (n) => `${n}: os jogadores não veem esta entrada`,
  showTitle: "Mostrar aos jogadores",
  hideTitle: "Esconder dos jogadores",
  seenAs: (n) => `os jogadores veem: ${n}`,
  notSeen: "os jogadores não veem: escondido no board ou sem rosto público",
  up: (n) => `Subir ${n}`,
  down: (n) => `Descer ${n}`,
  remove: (n) => `Tirar ${n} da lista`,
  moved: (n, p, of) => `${n}: posição ${p} de ${of}.`,
  removed: (n) => `${n} saiu da lista.`,
  clear: "Limpar os checks",
  clearTitle: "Recomeça a lista: ninguém agiu ainda",
  cleared: "Checks limpos.",
  addLabel: "Nota a pôr na iniciativa",
  addPlaceholder: "Nome de uma nota",
  add: "Acrescentar",
  added: (n) => `${n} entrou na lista.`,
  notAdded: {
    there: "Não foi acrescentada: já está na lista.",
    full: "Não foi acrescentada: a lista está cheia. Tire quem não luta mais.",
    refused: "Não foi acrescentada: a mesa recusou.",
  },
  noNote: "Não achei essa nota.",
  keys: "Alt com as setas move a entrada.",
};

const en: Words = {
  heading: "Initiative",
  list: "Initiative order",
  empty: "The initiative holds nobody you see yet.",
  emptyMaster: "Nobody on the list. Add a token from the scene, or type a note's name.",
  acted: (n) => `${n}: already acted`,
  actedWord: "already acted",
  notActedWord: "not yet",
  shown: (n) => `${n}: players see this entry`,
  hidden: (n) => `${n}: players do not see this entry`,
  showTitle: "Show to players",
  hideTitle: "Hide from players",
  seenAs: (n) => `players see: ${n}`,
  notSeen: "players do not see it: hidden on the board, or with no public face",
  up: (n) => `Move ${n} up`,
  down: (n) => `Move ${n} down`,
  remove: (n) => `Take ${n} off the list`,
  moved: (n, p, of) => `${n}: place ${p} of ${of}.`,
  removed: (n) => `${n} left the list.`,
  clear: "Clear the checks",
  clearTitle: "Starts the list again: nobody has acted",
  cleared: "Checks cleared.",
  addLabel: "Note to add to the initiative",
  addPlaceholder: "A note's name",
  add: "Add",
  added: (n) => `${n} joined the list.`,
  notAdded: {
    there: "Not added: it is on the list already.",
    full: "Not added: the list is full. Take off who fights no more.",
    refused: "Not added: the table refused it.",
  },
  noNote: "I could not find that note.",
  keys: "Alt with the arrow keys moves the entry.",
};

export const is: Words = LANG.toLowerCase().startsWith("pt") ? pt : en;
