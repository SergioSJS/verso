// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a player's token moves and the scene's pause say (ADR 0121 items 5
// and 20, step T10), in both of the interface's languages (ADR 0035). A
// refused move never says where the wall stands (Q14b).

import { NO_ROOM } from "./tokenMove";

const pt = {
  blocked: "Bloqueado: o token não pode ir até lá.",
  /** Who runs the scene is told how to pass. */
  blockedMaster: "Há uma parede no caminho. Para passar, segure Alt ao soltar ou ligue Mover livre.",
  blockedMasterTouch: "Há uma parede no caminho. Para passar, ligue Mover livre.",
  /** A teleport whose far end has no room for the token (landing.ts). */
  full: "Não há espaço do outro lado: o token fica onde está.",
  paused: "O mestre pausou a cena: nada se move agora.",
  pausedThere: (scene: string) => `${scene} está pausada pelo mestre.`,
  pausedThereUnknown: "A cena",
  refused: "A mesa recusou o movimento do token.",
  notYours: "Esse token não é seu.",
  under: (n: number, finger: boolean) => `Há mais ${n === 1 ? "um token" : `${n} tokens`} neste lugar: ${finger ? "com os botões dele abertos, um toque passa ao próximo" : "clique de novo para passar ao próximo"}.`,
  noWay: "Não há caminho até lá pelo que o token vê agora.",
  walkAsk: (far: string | null) => (far ? `Mover ${far}?` : "Mover até aqui?"),
  walkYes: "Sim",
  walkNo: "Não",
  walkGoing: "Andando…",
  walkStop: "Parar",
  pad: (name: string) => `Setas para mover ${name || "o token"}`,
  winds: { e: "Leste", se: "Sudeste", s: "Sul", sw: "Sudoeste", w: "Oeste", nw: "Noroeste", n: "Norte", ne: "Nordeste" },
  pausedBanner: "Cena pausada pelo mestre",
  pausedBannerMaster: "Cena pausada, só você move",
  pause: "Pausar a cena",
  pauseTitle: "Ninguém além de você move ou muda nada dentro da cena até você continuar. Dados, chat e as notas seguem livres.",
  resume: "Continuar a cena",
  resumeTitle: "Os jogadores voltam a mover os próprios tokens",
  pausedSaid: (name: string) => `A cena ${name} foi pausada pelo mestre.`,
  resumedSaid: (name: string) => `A cena ${name} continua: os tokens voltam a se mover.`,
  moveToken: (name: string) => `Mover ${name}`,
  moveHelp: "Setas ou W A S D movem uma casa; num mapa hexagonal duas teclas juntas vão às casas inclinadas (W+D para o nordeste, S+D para o sudeste). Esc solta o token.",
  moved: (name: string) => `${name} movido.`,
  pauseFailed: "Não foi possível pausar ou continuar a cena agora.",
  undoBlocked: "Não deu para desfazer: o caminho de volta está fechado.",
  undoPaused: "Não deu para desfazer: o mestre pausou a cena.",
  undoRefused: "A mesa recusou desfazer o movimento.",
  undoBusy: "Não deu para desfazer agora: há movimentos a caminho. Tente de novo.",
  undoNone: "Nada a desfazer.",
  redoNone: "Nada a refazer.",
  undoMoved: "Outra pessoa mexeu no token depois: nada a desfazer.",
  redoMoved: "Outra pessoa mexeu no token depois: nada a refazer.",
  undoneMove: (name: string) => `Desfeito: ${name} voltou.`,
  redoneMove: (name: string) => `Refeito: ${name} foi de novo.`,
  undo: "Desfazer",
  undoTitle: "Desfaz o seu último movimento de token",
  undoMasterTitle: "Desfaz o seu último passo: um movimento de token ou uma mudança no board",
  redo: "Refazer",
  redoTitle: "Refaz o movimento desfeito",
  // Solo play (answer B2, 2026-11-19): nobody else at the table.
  solo: {
    pausedBannerMaster: "Cena pausada",
    pauseTitle: "A cena fica pausada até você continuar: um teleporte para ela não leva o token, e as outras janelas desta pasta mostram a pausa.",
    resumeTitle: "A cena continua",
    pausedSaid: (name: string) => `A cena ${name} foi pausada.`,
    resumedSaid: (name: string) => `A cena ${name} continua.`,
    pausedThere: (scene: string) => `${scene} está pausada.`,
  },
};

const en: typeof pt = {
  blocked: "Blocked: the token cannot go there.",
  blockedMaster: "There is a wall in the way. To pass it, hold Alt on the drop or turn Free move on.",
  blockedMasterTouch: "There is a wall in the way. To pass it, turn Free move on.",
  full: "There is no room on the other side: the token stays where it is.",
  paused: "The game master paused the scene: nothing moves now.",
  pausedThere: (scene) => `${scene} is paused by the game master.`,
  pausedThereUnknown: "The scene",
  refused: "The table refused the token's move.",
  notYours: "That token is not yours.",
  under: (n, finger) => `${n === 1 ? "One more token is" : `${n} more tokens are`} in this place: ${finger ? "with its buttons open, a tap goes to the next" : "click again for the next"}.`,
  noWay: "There is no way there through what the token sees now.",
  walkAsk: (far) => (far ? `Move ${far}?` : "Move here?"),
  walkYes: "Yes",
  walkNo: "No",
  walkGoing: "Walking…",
  walkStop: "Stop",
  pad: (name) => `Arrows to move ${name || "the token"}`,
  winds: { e: "East", se: "South-east", s: "South", sw: "South-west", w: "West", nw: "North-west", n: "North", ne: "North-east" },
  pausedBanner: "Scene paused by the game master",
  pausedBannerMaster: "Scene paused, only you move",
  pause: "Pause the scene",
  pauseTitle: "Nobody but you moves or changes anything inside the scene until you go on. Dice, chat and notes stay open.",
  resume: "Go on with the scene",
  resumeTitle: "The players move their own tokens again",
  pausedSaid: (name) => `The game master paused the scene ${name}.`,
  resumedSaid: (name) => `The scene ${name} goes on: tokens move again.`,
  moveToken: (name) => `Move ${name}`,
  moveHelp: "Arrows or W A S D move one cell; on a hex map two keys together reach the slanted cells (W+D north-east, S+D south-east). Esc lets the token go.",
  moved: (name) => `${name} moved.`,
  pauseFailed: "The scene could not be paused or resumed now.",
  undoBlocked: "Could not undo: the way back is shut.",
  undoPaused: "Could not undo: the game master paused the scene.",
  undoRefused: "The table refused to undo the move.",
  undoBusy: "Could not undo just now: moves are still on their way. Try again.",
  undoNone: "Nothing to undo.",
  redoNone: "Nothing to redo.",
  undoMoved: "Someone else moved the token since: nothing to undo.",
  redoMoved: "Someone else moved the token since: nothing to redo.",
  undoneMove: (name) => `Undone: ${name} went back.`,
  redoneMove: (name) => `Redone: ${name} went again.`,
  undo: "Undo",
  undoTitle: "Undoes your last token move",
  undoMasterTitle: "Undoes your last step: a token move or a change to the board",
  redo: "Redo",
  redoTitle: "Redoes the move you undid",
  solo: {
    pausedBannerMaster: "Scene paused",
    pauseTitle: "The scene stays paused until you go on: a teleport into it does not carry the token, and this folder's other windows show the pause.",
    resumeTitle: "The scene goes on",
    pausedSaid: (name) => `The scene ${name} is paused.`,
    resumedSaid: (name) => `The scene ${name} goes on.`,
    pausedThere: (scene) => `${scene} is paused.`,
  },
};

export type MoveStrings = typeof pt;

export function moveStrings(lang: string, solo = false): MoveStrings {
  const s = lang.toLowerCase().startsWith("pt") ? pt : en;
  return solo ? { ...s, ...s.solo } : s;
}

/** What the window says of a refused move: `why` is the room's answer. */
export function refusedMoveLine(why: string, lang: string): string | null {
  const s = moveStrings(lang);
  if (why.startsWith(NO_ROOM)) return s.full;
  if (why.startsWith("blocked")) return s.blocked;
  if (why.startsWith("paused")) return s.paused;
  // The window's own refusal of a drag of another's token (UX 1 of
  // 2026-11-21: every refusal says one line).
  if (why.startsWith("not your token")) return s.notYours;
  return null;
}

/** Whether `text` is a refused move's line, in either language: the
 *  status bar's copy of it is put away with the notice. */
export function isRefusedMoveLine(text: string): boolean {
  const there = (f: (scene: string) => string): boolean => text.endsWith(f("")) && text.length > f("").length;
  // "Not your token" too: it stayed after her own move went through (the
  // scenario test of 2026-11-22).
  return text !== "" && [pt, en].some((s) => text === s.blocked || text === s.blockedMaster || text === s.blockedMasterTouch || text === s.full || text === s.paused || text === s.refused || text === s.notYours || text === s.noWay || [s.undoBlocked, s.undoPaused, s.undoRefused, s.undoBusy, s.undoNone, s.redoNone, s.undoMoved, s.redoMoved].includes(text) || there(s.pausedThere) || there(s.solo.pausedThere));
}
