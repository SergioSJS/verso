// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the teleport points say (ADR 0121 item 21, step T14), in both of the
// interface's languages (ADR 0035): the game master's editor, the points'
// names, and the line a viewer is told when a token arrives elsewhere.

import { list } from "../play/whereStrings";
import { type Refusal, type Way } from "./teleportEdit";

/** What the line under the bar says, by the moment. */
export type TpHint = "first" | "second" | "picked";

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

const pt = {
  tool: "Teleporte",
  toolDesc: "Liga dois pontos: um token que termina o movimento num deles vai para o outro, na mesma cena ou em outra do board",
  group: "Editor de pontos de teleporte",
  help: "Setas movem a mira de uma célula. Enter ou Espaço põe um ponto onde a mira está, ou escolhe o ponto sob ela. Esc desiste de uma ligação pela metade, depois solta o ponto escolhido. Tab chega aos botões.",
  hint: (k: TpHint, tap: boolean): string => {
    const v = tap ? "Toque" : "Clique";
    if (k === "first") return `${v} numa cena para pôr o primeiro ponto, ou num ponto para escolhê-lo.`;
    if (k === "second") return `${v} onde ele leva: nesta cena ou em outra (mova e aproxime o board à vontade).${tap ? "" : " Esc desiste."}`;
    return `${v} em outro lugar para começar uma nova ligação.`;
  },
  count: (n: number): string => (n === 0 ? "Nenhum ponto" : `${n} ${plural(n, "ponto", "pontos")}`),
  oneWay: "Só ida",
  oneWayTitle: "As novas ligações levam só do primeiro ponto ao segundo; o segundo é só chegada",
  shown: "Visível aos jogadores",
  shownTitle: "Os novos pontos aparecem para os jogadores (para onde levam, nunca)",
  done: "Concluir",
  cancel: "Desistir",
  firstPlaced: (scene: string): string => `Primeiro ponto posto em ${scene}. Agora o ponto aonde ele leva.`,
  linked: (a: string, b: string, oneWay: boolean): string => (a === b ? `Dois pontos ligados em ${a}${oneWay ? ", só ida" : ""}.` : `Pontos ligados: ${a} e ${b}${oneWay ? ", só ida" : ""}.`),
  refused: (r: Refusal): string => (r === "wall" ? "Aqui há uma parede: ponha o ponto longe dela." : r === "taken" ? "Já há um ponto aqui." : "Esta cena já tem pontos demais (200)."),
  outside: "Ponha o ponto dentro de uma cena.",
  noScene: "O board não tem cena: faça uma cena primeiro.",
  cancelled: "Ligação desfeita: nada foi gravado.",
  removed: "Ponto removido.",
  nowShown: "Agora visível aos jogadores.",
  nowHidden: "Agora escondido dos jogadores.",
  nowOneWay: "Agora só ida: deste ponto para o par.",
  nowBoth: "Agora ida e volta.",
  cursor: (scene: string): string => `Mira em ${scene}.`,
  /** The picked point's menu: its name, where it leads, then the whole said. */
  point: "Ponto de teleporte",
  where: (way: Way, pair: string | null): string => (way === "none" || !pair ? "sem par" : way === "both" ? `ida e volta com ${pair}` : way === "out" ? `leva a ${pair}` : `chegada vinda de ${pair}`),
  describe: (way: Way, pair: string | null, shown: boolean): string => `${pt.where(way, pair)}, ${shown ? "visível aos jogadores" : "escondido dos jogadores"}`,
  makeOneWay: "Só ida daqui",
  makeBoth: "Ida e volta",
  relink: "Ligar a outro ponto",
  relinkTitle: "O próximo clique põe o ponto aonde este leva",
  remove: "Remover",
  removeTitle: "Remove este ponto; o par fica, sem levar a lugar nenhum",
  /** Where a point's pair is, on the board (another scene). */
  pointsIn: (n: number, scene: string): string => (n === 0 ? "" : `${n} ${plural(n, "ponto", "pontos")} de teleporte em ${scene}.`),
  /** A token went to another scene and the view went with it ("à cena", as
   *  a scene's own name may want "a", "ao" or "à": "chegou a Torre" read
   *  wrong, the real-app round of 2026-11-19). */
  arrived: (token: string, scene: string): string => `${token || "O token"} chegou à cena ${scene}`,
  /** A player's token on a point that does not take it (teleportShut.tsx). */
  shutScene: (token: string, scene: string): string => `${token || "Um token"} parou no teleporte para a cena ${scene}, que está escondida: para os jogadores é uma casa comum.`,
  shutBoard: (token: string, board: string, names: readonly string[]): string => `${token || "Um token"} parou no teleporte para ${board}, que ${list(names, "pt-BR")} não ${plural(names.length, "vê", "veem")}: ali é uma casa comum.`,
  /** Another board (teleportFar.ts, the maintainer's "ambos!" of 2026-11-19). */
  far: "Outro board…",
  farTitleBtn: "Faz este ponto levar a um ponto de outro board (só ida)",
  farTitle: "Levar a outro board",
  farHelp: "Escolha o board, a cena e o ponto aonde este leva. Só ida: para voltar, ligue um ponto de lá a este.",
  farBoard: "Board",
  farScene: "Cena",
  farPoint: "Ponto",
  farPointN: (i: number, n: number): string => `Ponto ${i} de ${n}`,
  /** A point by its cell, counted from the scene's corner. */
  farPointAt: (col: number, row: number): string => `Coluna ${col}, linha ${row}`,
  farMiddle: "No meio da cena (um ponto novo)",
  farMiddleHelp: (board: string): string => `Um ponto de chegada será posto em ${board}, no meio da cena, escondido dos jogadores.`,
  farMiddleFull: "Não há lugar livre perto do meio dessa cena: ponha o ponto lá.",
  farMiddleFailed: (board: string): string => `Não deu para pôr o ponto em ${board} agora: tente de novo.`,
  farUnnamed: "Cena sem nome",
  farNoBoard: "A pasta não tem outro board.",
  farReading: "Lendo o board…",
  farNoScene: "Esse board não tem cena.",
  farLink: "Ligar",
  farUnlink: "Desligar do outro board",
  linkedFar: (board: string): string => `Agora leva a ${board}, só ida.`,
  /** Players whose tokens it does not take: they do not see that board. */
  farBlind: (names: readonly string[], board: string): string => (names.length === 0 ? "" : `${list(names, "pt-BR")} não ${plural(names.length, "vê", "veem")} ${board}: para ${plural(names.length, "o token", "os tokens")} de ${list(names, "pt-BR")} este ponto é uma casa comum.`),
  unlinkedFar: "Desligado: o ponto não leva a lugar nenhum.",
  whereFar: (board: string, orphan: boolean): string => (orphan ? `levava a ${board}, que não tem mais esse ponto` : `leva a ${board}, só ida`),
  describeFar: (board: string, orphan: boolean, shown: boolean): string => `${orphan ? `levava a ${board}, que não tem mais esse ponto` : `leva a ${board}`}, ${shown ? "visível aos jogadores" : "escondido dos jogadores"}`,
  orphans: (n: number): string => (n === 0 ? "" : `${n} ${plural(n, "ponto leva", "pontos levam")} a um board ou ponto que não existe mais: ${plural(n, "ligue-o de novo ou remova-o", "ligue-os de novo ou remova-os")}.`),
  toOrphan: (n: number): string => plural(n, "Ir até o ponto", "Ir até o próximo"),
};

const en: typeof pt = {
  tool: "Teleport",
  toolDesc: "Links two points: a token whose move ends on one goes to the other, in the same scene or another of the board",
  group: "Teleport points editor",
  help: "Arrows move the crosshair one cell. Enter or Space puts a point where the crosshair is, or picks the point under it. Esc gives up a half-made link, then lets the picked point go. Tab reaches the buttons.",
  hint: (k: TpHint, tap: boolean): string => {
    const v = tap ? "Tap" : "Click";
    if (k === "first") return `${v} in a scene to put the first point, or on a point to pick it.`;
    if (k === "second") return `${v} where it leads: in this scene or another (pan and zoom the board freely).${tap ? "" : " Esc gives up."}`;
    return `${v} somewhere else to start a new link.`;
  },
  count: (n: number): string => (n === 0 ? "No points" : `${n} ${plural(n, "point", "points")}`),
  oneWay: "One-way",
  oneWayTitle: "New links lead only from the first point to the second; the second is an arrival only",
  shown: "Shown to players",
  shownTitle: "New points are shown to the players (never where they lead)",
  done: "Done",
  cancel: "Give up",
  firstPlaced: (scene: string): string => `First point put in ${scene}. Now the point it leads to.`,
  linked: (a: string, b: string, oneWay: boolean): string => (a === b ? `Two points linked in ${a}${oneWay ? ", one-way" : ""}.` : `Points linked: ${a} and ${b}${oneWay ? ", one-way" : ""}.`),
  refused: (r: Refusal): string => (r === "wall" ? "There is a wall here: put the point away from it." : r === "taken" ? "There is a point here already." : "This scene has too many points (200)."),
  outside: "Put the point inside a scene.",
  noScene: "The board has no scene: make a scene first.",
  cancelled: "Link given up: nothing was written.",
  removed: "Point removed.",
  nowShown: "Now shown to the players.",
  nowHidden: "Now hidden from the players.",
  nowOneWay: "Now one-way: from this point to its pair.",
  nowBoth: "Now both ways.",
  cursor: (scene: string): string => `Crosshair in ${scene}.`,
  point: "Teleport point",
  where: (way: Way, pair: string | null): string => (way === "none" || !pair ? "no pair" : way === "both" ? `both ways with ${pair}` : way === "out" ? `leads to ${pair}` : `arrival from ${pair}`),
  describe: (way: Way, pair: string | null, shown: boolean): string => `${en.where(way, pair)}, ${shown ? "shown to the players" : "hidden from the players"}`,
  makeOneWay: "One-way from here",
  makeBoth: "Both ways",
  relink: "Link to another point",
  relinkTitle: "The next click puts the point this one leads to",
  remove: "Remove",
  removeTitle: "Removes this point; its pair stays, leading nowhere",
  pointsIn: (n: number, scene: string): string => (n === 0 ? "" : `${n} teleport ${plural(n, "point", "points")} in ${scene}.`),
  arrived: (token: string, scene: string): string => `${token || "The token"} arrived in the scene ${scene}`,
  shutScene: (token: string, scene: string): string => `${token || "A token"} stopped on the teleport to the scene ${scene}, which is hidden: to the players it is an ordinary cell.`,
  shutBoard: (token: string, board: string, names: readonly string[]): string => `${token || "A token"} stopped on the teleport to ${board}, which ${list(names, "en")} ${plural(names.length, "does", "do")} not see: there it is an ordinary cell.`,
  far: "Another board…",
  farTitleBtn: "Makes this point lead to a point of another board (one-way)",
  farTitle: "Lead to another board",
  farHelp: "Pick the board, the scene and the point this one leads to. One-way: to come back, link a point there to this one.",
  farBoard: "Board",
  farScene: "Scene",
  farPoint: "Point",
  farPointN: (i: number, n: number): string => `Point ${i} of ${n}`,
  farPointAt: (col: number, row: number): string => `Column ${col}, row ${row}`,
  farMiddle: "In the middle of the scene (a new point)",
  farMiddleHelp: (board: string): string => `An arrival point will be put in ${board}, in the middle of the scene, hidden from the players.`,
  farMiddleFull: "There is no free place near the middle of that scene: put the point there yourself.",
  farMiddleFailed: (board: string): string => `The point could not be put in ${board} just now: try again.`,
  farUnnamed: "Unnamed scene",
  farNoBoard: "The folder has no other board.",
  farReading: "Reading the board…",
  farNoScene: "That board has no scene.",
  farLink: "Link",
  farUnlink: "Unlink from the other board",
  linkedFar: (board: string): string => `Now leads to ${board}, one-way.`,
  farBlind: (names: readonly string[], board: string): string => (names.length === 0 ? "" : `${list(names, "en")} ${plural(names.length, "does", "do")} not see ${board}: to ${plural(names.length, "the token", "the tokens")} of ${list(names, "en")} this point is an ordinary cell.`),
  unlinkedFar: "Unlinked: the point leads nowhere.",
  whereFar: (board: string, orphan: boolean): string => (orphan ? `led to ${board}, which no longer has that point` : `leads to ${board}, one-way`),
  describeFar: (board: string, orphan: boolean, shown: boolean): string => `${orphan ? `led to ${board}, which no longer has that point` : `leads to ${board}`}, ${shown ? "shown to the players" : "hidden from the players"}`,
  orphans: (n: number): string => (n === 0 ? "" : `${n} ${plural(n, "point leads", "points lead")} to a board or point that is no longer there: link ${plural(n, "it", "them")} again or remove ${plural(n, "it", "them")}.`),
  toOrphan: (n: number): string => plural(n, "Go to the point", "Go to the next"),
};

export type TeleportStrings = typeof pt;
export const teleportStrings = (lang: string): TeleportStrings => (lang.startsWith("pt") ? pt : en);
