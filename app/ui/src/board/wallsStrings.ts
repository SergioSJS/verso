// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the wall and door editor says (ADR 0121 item 7, step T8), in both of
// the interface's languages (ADR 0035).

import type { Blocks } from "./walls";

/** A door as the game master sees it outside the editor. */
export type DoorSeen = "open" | "shut" | "locked" | "secret";

/** What the line under the bar says, by the moment. */
export type Hint = "draw" | "drawMore" | "door" | "doorMore" | "select" | "picked" | "toggle";

const pt = {
  walls: "Paredes e portas",
  wallsTitle: "Desenha, move e apaga as paredes e portas da cena; abre e fecha portas; marca portas secretas. Só o mestre as vê: nenhum jogador recebe uma parede nem uma porta, secreta ou não",
  group: "Editor de paredes e portas da cena",
  help: "Setas movem a mira, Shift anda uma célula inteira. Enter ou Espaço age onde a mira está. Em Desenhar, cada Enter põe um ponto e liga ao anterior; Esc termina a linha. Em Selecionar, Enter escolhe a parede mais perto; Alt e setas movem a parede escolhida; E alterna a ponta que as setas movem; Delete apaga; O abre ou fecha a porta; L tranca; S marca secreta. Tab chega aos botões.",
  modes: "Ferramenta",
  modeDraw: "Desenhar paredes",
  modeDoor: "Pôr porta",
  modeSelect: "Selecionar e mover",
  modeToggle: "Abrir e fechar portas",
  modeDrawShort: "Desenhar",
  modeDoorShort: "Porta",
  modeSelectShort: "Selecionar",
  modeToggleShort: "Abrir e fechar",
  /** The line under the bar: what to do now (`tap`: a touch screen). */
  hint: (k: Hint, tap: boolean): string => {
    const v = tap ? "Toque" : "Clique";
    if (k === "draw") return `${v} para pôr o primeiro ponto. Esc termina a linha.`;
    if (k === "drawMore") return `${v} no próximo ponto para continuar a linha. Esc termina a linha.`;
    if (k === "door") return `${v} na primeira ponta da porta.`;
    if (k === "doorMore") return `${v} na outra ponta da porta. Esc desiste.`;
    if (k === "select") return `${v} numa parede ou porta para escolher; arraste uma ponta ou o meio para mover.`;
    if (k === "picked") return tap ? "Arraste uma ponta ou o meio para mover." : "Arraste uma ponta ou o meio para mover; Alt e setas movem pelo teclado, Delete apaga.";
    return `${v} numa porta para abri-la ou fechá-la.`;
  },
  finish: "Terminar a linha",
  cancelDoor: "Desistir da porta",
  back: "Desfazer ponto",
  more: "Mais opções",
  done: "Concluir",
  selected: "Escolhida",
  kind: "Bloqueia",
  blocks: { "sight+light": "Visão e luz", sight: "Só visão", light: "Só luz", move: "Só movimento" } satisfies Record<Blocks, string>,
  toDoor: "Virar porta",
  toWall: "Virar parede",
  open: "Aberta",
  shut: "Fechada",
  openAction: "Abrir a porta",
  shutAction: "Fechar a porta",
  locked: "Trancada",
  secret: "Secreta",
  secretTitle: "Uma porta secreta nunca chega a um jogador, nem desenhada",
  remove: "Apagar",
  wall: "parede",
  door: "porta",
  wallTitle: "Parede",
  doorTitle: "Porta",
  count: (walls: number, doors: number) => `${walls} parede${walls === 1 ? "" : "s"}, ${doors} porta${doors === 1 ? "" : "s"}`,
  at: (x: string, y: string) => `(${x}, ${y})`,
  cellsLong: (n: string) => (n === "1" ? "1 célula" : `${n} células`),
  unitsLong: (n: string) => `${n} unidades`,
  placed: (n: number) => `Ponto ${n} posto.`,
  addedWall: "Parede acrescentada.",
  addedDoor: "Porta posta.",
  removed: "Apagada.",
  moved: "Movida.",
  doorOpened: "Porta aberta.",
  doorUnlocked: "Porta destrancada (ainda fechada).",
  doorShut: "Porta fechada.",
  changed: "Alterada.",
  nothingNear: "Nada perto: ponto fora de uma parede.",
  notDoor: "Isso não é uma porta.",
  many: (n: number) => `Este mapa tem ${n.toLocaleString("pt-BR")} paredes; pode ficar lento no celular`,
  outside: "Esse ponto não está numa cena.",
  noScene: "Faça uma cena (grupo com grade) para pôr paredes nela.",
  served: "O estado das portas (abertas, trancadas) fica no servidor da mesa: nada vai para o arquivo.",
  startNow: "Começar assim",
  startNowTitle: "Grava no arquivo o estado atual desta porta como o seu estado inicial",
  resetDoors: "Portas como no arquivo",
  resetDoorsTitle: "Todas as portas deste quadro voltam ao estado inicial que o arquivo tem",
  startedAs: "O estado atual da porta passou a ser o inicial.",
  doorsReset: "As portas voltaram ao estado inicial do arquivo.",
  cursor: (p: string) => `Mira em ${p}`,
  endA: "As setas movem a ponta A.",
  endB: "As setas movem a ponta B.",
  endNone: "As setas movem a mira.",
  /** A door's button outside the editor (only the game master's window). */
  doorsGroup: "Portas da cena: clique numa para abrir ou fechar",
  doorSeen: (state: DoorSeen, n: number) =>
    `Porta ${n}, ${state === "open" ? "aberta: fechar" : state === "locked" ? "trancada: destrancar" : state === "secret" ? "secreta e fechada: abrir" : "fechada: abrir"}`,
  doorSecretOpen: (n: number) => `Porta ${n}, secreta e aberta: fechar`,
  /** A player's door (decided 2026-11-22). */
  doorPlayer: (state: DoorSeen, n: number) => `Porta ${n}, ${state === "open" ? "aberta: fechar" : state === "locked" ? "trancada" : "fechada: abrir"}`,
  doorIsLocked: "Esta porta está trancada.",
  doorNotTurned: "Não deu para mexer nessa porta agora.",
};

const en: typeof pt = {
  walls: "Walls and doors",
  wallsTitle: "Draws, moves and deletes the scene's walls and doors; opens and shuts doors; marks secret doors. Only the game master sees them: no player is sent a wall or a door, secret or not",
  group: "The scene's wall and door editor",
  help: "Arrows move the crosshair, Shift goes a whole cell. Enter or Space acts where the crosshair is. In Draw, each Enter places a point and joins it to the last; Esc ends the line. In Select, Enter picks the nearest wall; Alt and arrows move the picked wall; E switches the end the arrows move; Delete removes; O opens or shuts the door; L locks; S marks it secret. Tab reaches the buttons.",
  modes: "Tool",
  modeDraw: "Draw walls",
  modeDoor: "Place a door",
  modeSelect: "Select and move",
  modeToggle: "Open and shut doors",
  modeDrawShort: "Draw",
  modeDoorShort: "Door",
  modeSelectShort: "Select",
  modeToggleShort: "Open and shut",
  hint: (k, tap) => {
    const v = tap ? "Tap" : "Click";
    if (k === "draw") return `${v} to place the first point. Esc ends the line.`;
    if (k === "drawMore") return `${v} the next point to continue the line. Esc ends the line.`;
    if (k === "door") return `${v} the door's first end.`;
    if (k === "doorMore") return `${v} the door's other end. Esc gives it up.`;
    if (k === "select") return `${v} a wall or a door to pick it; drag an end or the middle to move it.`;
    if (k === "picked") return tap ? "Drag an end or the middle to move it." : "Drag an end or the middle to move it; Alt and the arrows move it by keyboard, Delete removes it.";
    return `${v} a door to open or shut it.`;
  },
  finish: "End the line",
  cancelDoor: "Give up the door",
  back: "Undo point",
  more: "More options",
  done: "Done",
  selected: "Picked",
  kind: "Blocks",
  blocks: { "sight+light": "Sight and light", sight: "Sight only", light: "Light only", move: "Movement only" },
  toDoor: "Make it a door",
  toWall: "Make it a wall",
  open: "Open",
  shut: "Shut",
  openAction: "Open the door",
  shutAction: "Shut the door",
  locked: "Locked",
  secret: "Secret",
  secretTitle: "A secret door never reaches a player, not even drawn",
  remove: "Delete",
  wall: "wall",
  door: "door",
  wallTitle: "Wall",
  doorTitle: "Door",
  count: (walls, doors) => `${walls} wall${walls === 1 ? "" : "s"}, ${doors} door${doors === 1 ? "" : "s"}`,
  at: (x, y) => `(${x}, ${y})`,
  cellsLong: (n) => (n === "1" ? "1 cell" : `${n} cells`),
  unitsLong: (n) => `${n} units`,
  placed: (n) => `Point ${n} placed.`,
  addedWall: "Wall added.",
  addedDoor: "Door placed.",
  removed: "Deleted.",
  moved: "Moved.",
  doorOpened: "Door opened.",
  doorUnlocked: "Door unlocked (still shut).",
  doorShut: "Door shut.",
  changed: "Changed.",
  nothingNear: "Nothing near: that point is not on a wall.",
  notDoor: "That is not a door.",
  many: (n) => `This map has ${n.toLocaleString("en-US")} walls; it may be slow on a phone`,
  outside: "That point is not in a scene.",
  noScene: "Make a scene (a group with a grid) to put walls in it.",
  served: "The doors' state (open, locked) is kept on the table's server: nothing goes to the file.",
  startNow: "Start like this",
  startNowTitle: "Writes this door's current state to the file as its starting state",
  resetDoors: "Doors as in the file",
  resetDoorsTitle: "Every door of this board goes back to the starting state the file has",
  startedAs: "The door's current state is now its starting state.",
  doorsReset: "The doors went back to the file's starting state.",
  cursor: (p) => `Crosshair at ${p}`,
  endA: "Arrows move end A.",
  endB: "Arrows move end B.",
  endNone: "Arrows move the crosshair.",
  doorsGroup: "The scene's doors: click one to open or shut it",
  doorSeen: (state, n) => `Door ${n}, ${state === "open" ? "open: shut it" : state === "locked" ? "locked: unlock it" : state === "secret" ? "secret and shut: open it" : "shut: open it"}`,
  doorSecretOpen: (n) => `Door ${n}, secret and open: shut it`,
  doorPlayer: (state, n) => `Door ${n}, ${state === "open" ? "open: shut it" : state === "locked" ? "locked" : "shut: open it"}`,
  doorIsLocked: "This door is locked.",
  doorNotTurned: "That door could not be turned just now.",
};

export type WallStrings = typeof pt;

/** The words for the interface's language (`pt…` or anything else). */
export function wallStrings(lang: string): WallStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
