// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What maps on the board say (ADR 0090), in both of the interface's
// languages (ADR 0035): the map's commands, the pins, the tiles, the
// secret pins and the way back from the reader's view.

import { prettyKeys } from "../keyNames";

const pt = {
  toBack: "Enviar para trás",
  toBackTitle: "Põe o cartão atrás de todos os outros",
  toFront: "Trazer para a frente",
  toFrontTitle: "Põe o cartão na frente de todos os outros",
  pinNote: "Fixar uma nota aqui…",
  pinNoteTitle: "Escolhe uma nota e a fixa no mapa, no meio do que se vê",
  pinAsk: "O que fixar no mapa?",
  pinNeedsMap: "Nenhuma cena deste board tem um mapa ainda: selecione uma imagem e use “Fazer uma cena”.",
  pinned: (name: string) => `Nota “${name}” fixada no mapa.`,
  /** Pinned, but the table does not see the note yet. */
  pinnedHidden: (name: string) => `Nota “${name}” fixada no mapa, ainda não liberada: use Liberar.`,
  /** The pin of a note the player is not served. */
  lockedPin: "ainda não revelado",
  lockedPinOpen: "Alfinete trancado: ainda não revelado",
  lockedPinSaid: "O mestre ainda não revelou este alfinete.",
  pinOpen: (name: string) => `Abrir ${name}`,
  pinRemoved: (name: string) => `Alfinete de “${name}” removido do mapa (${prettyKeys("Mod-z")} desfaz).`,
  pinsHeading: "Alfinetes do mapa",
  mapsHeading: "Mapas",
  noPins: "Nenhum alfinete. Arraste uma nota da árvore para o mapa, ou use “Fixar uma nota aqui…”.",
  mapMissing: "A imagem do mapa não está na pasta.",
  /** The tiles. */
  preparing: (percent: number) => `Preparando o mapa… ${percent}%`,
  preparingShort: "Preparando o mapa…",
  loading: "Carregando o mapa…",
  tilesFailed: (why: string) => `Não deu para cortar o mapa em ladrilhos: ${why}. Ele é mostrado inteiro.`,
  tooBig: "Imagem grande demais para mostrar inteira neste formato: salve o mapa como PNG para que o Verso o corte em ladrilhos.",
  mapOf: (name: string) => `Mapa: ${name}`,
  /** Secret pins (ADR 0090 item 5). */
  secret: "Oculto dos leitores",
  secretTitle: "Marca o cartão selecionado como secreto: quem só lê o board num UniVerso não o recebe",
  secretOn: "Secreto",
  /** A table's secret pin revealed (ADR 0110 item 14). */
  revealPin: "Revelar…",
  revealPinTitle: "Revela o alfinete secreto selecionado à mesa toda ou a jogadores escolhidos",
  hidden: "Oculto para leitores",
  local: "Visível para quem tiver o arquivo",
  viewReader: "Ver como leitor",
  viewReaderTitle: "Mostra o board como quem só pode lê-lo o recebe: sem os cartões secretos. Só leitura.",
  viewing: "Vendo como um leitor: os cartões secretos não aparecem, e nada aqui se edita.",
  back: "Ver o board inteiro",
  viewFailed: (why: string) => `Não deu para mostrar o board como um leitor o vê: ${why}. O board inteiro continua aqui.`,
  exportSecret: "Deixar de fora os alfinetes e cartões secretos",
  secretCard: "secreto",
  /** A room's key on an imported map (ADR 0120). */
  pinKey: (name: string, key: string) => `Abrir ${name}, número ${key}`,
  /** The tracing of an imported map (ADR 0120). */
  tracing: "Mostrar o traçado",
  tracingTitle: "Mostra o traçado do Verso por cima do desenho do Watabou — salas, paredes e portas — para editar; aperte de novo para esconder. Só você vê o traçado",
  tracingShown: "Traçado do mapa à mostra só para você: as paredes e portas podem ser editadas.",
  tracingHidden: "Traçado do mapa escondido para você.",
};

const en: typeof pt = {
  toBack: "Send to back",
  toBackTitle: "Puts the card behind all the others",
  toFront: "Bring to front",
  toFrontTitle: "Puts the card in front of all the others",
  pinNote: "Pin a note here…",
  pinNoteTitle: "Choose a note and pin it on the map, in the middle of what is in view",
  pinAsk: "What to pin on the map?",
  pinNeedsMap: "No scene on this board has a map yet: select a picture and use “Make a scene”.",
  pinned: (name) => `Note “${name}” pinned on the map.`,
  pinnedHidden: (name) => `Note “${name}” pinned on the map, not released yet: use Release.`,
  lockedPin: "not revealed yet",
  lockedPinOpen: "Locked pin: not revealed yet",
  lockedPinSaid: "The game master has not revealed this pin yet.",
  pinOpen: (name) => `Open ${name}`,
  pinRemoved: (name) => `Pin of “${name}” removed from the map (${prettyKeys("Mod-z")} undoes it).`,
  pinsHeading: "Pins on the map",
  mapsHeading: "Maps",
  noPins: "No pins. Drag a note from the tree onto the map, or use “Pin a note here…”.",
  mapMissing: "The map's picture is not in the folder.",
  preparing: (percent) => `Preparing the map… ${percent}%`,
  preparingShort: "Preparing the map…",
  loading: "Loading the map…",
  tilesFailed: (why) => `Could not cut the map into tiles: ${why}. It is shown whole.`,
  tooBig: "Picture too large to show whole in this format: save the map as a PNG so Verso can cut it into tiles.",
  mapOf: (name) => `Map: ${name}`,
  secret: "Hidden from readers",
  secretTitle: "Marks the selected card as secret: those who may only read the board on a UniVerso do not receive it",
  secretOn: "Secret",
  revealPin: "Reveal…",
  revealPinTitle: "Reveals the selected secret pin to the whole table or to chosen players",
  hidden: "Hidden from readers",
  local: "Visible to anyone with the file",
  viewReader: "View as a reader",
  viewReaderTitle: "Shows the board as one who may only read it receives it: without the secret cards. Read-only.",
  viewing: "Viewing as a reader: the secret cards are left out, and nothing here can be edited.",
  back: "See the whole board",
  viewFailed: (why) => `Could not show the board as a reader sees it: ${why}. The whole board is still here.`,
  exportSecret: "Leave out the secret pins and cards",
  secretCard: "secret",
  pinKey: (name, key) => `Open ${name}, number ${key}`,
  tracing: "Show the tracing",
  tracingTitle: "Shows Verso's tracing over Watabou's drawing — rooms, walls and doors — to edit it; press again to hide it. Only you see it",
  tracingShown: "The map's tracing is shown to you only: its walls and doors can be edited.",
  tracingHidden: "The map's tracing is hidden for you.",
};

export type MapStrings = typeof pt;

/** The words for the interface's language (`pt…` or anything else). */
export function mapStrings(lang: string): MapStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
