// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the wall and door editor says (ADR 0121 item 7, step T8), in both of
// the interface's languages (ADR 0035).

import type { Blocks } from "./walls";

/** A door as the game master sees it outside the editor. */
export type DoorSeen = "open" | "shut" | "locked" | "secret";

/** What the line under the bar says, by the moment. */
export type Hint = "draw" | "drawMore" | "half" | "halfMore" | "door" | "doorMore" | "select" | "picked" | "many" | "toggle";

const pt = {
  walls: "Paredes e portas",
  wallsTitle: "Desenha, move e apaga as paredes e portas da cena; abre e fecha portas; marca portas secretas. Só o mestre as vê: nenhum jogador recebe uma parede nem uma porta, secreta ou não",
  group: "Editor de paredes e portas da cena",
  help: "1 a 5 escolhem a ferramenta: Desenhar, Meia parede, Porta, Selecionar, Abrir e fechar. Setas movem a mira, Shift anda uma célula inteira. Enter ou Espaço age onde a mira está. Em Desenhar e Meia parede, cada Enter põe um ponto e liga ao anterior; Esc termina a linha. Em Selecionar, Enter escolhe a parede mais perto; Shift e Enter a soma ou tira da escolha; Alt e setas movem a parede escolhida; E alterna a ponta que as setas movem; Delete apaga; Esc solta; O abre ou fecha a porta; L tranca; S marca secreta. Tab chega aos botões.",
  modes: "Ferramenta",
  modeDraw: "Desenhar paredes (1)",
  modeHalf: "Meia parede: bloqueia o movimento, não a visão nem a luz (2)",
  modeDoor: "Pôr porta (3)",
  modeSelect: "Selecionar e mover; arraste no vazio para escolher várias (4)",
  modeToggle: "Abrir e fechar portas (5)",
  modeDrawShort: "Desenhar",
  modeHalfShort: "Meia parede",
  modeDoorShort: "Porta",
  modeSelectShort: "Selecionar",
  modeToggleShort: "Abrir e fechar",
  /** The line under the bar: what to do now (`tap`: a touch screen). */
  hint: (k: Hint, tap: boolean): string => {
    const v = tap ? "Toque" : "Clique";
    if (k === "draw") return `${v} para pôr o primeiro ponto, ou arraste de um canto a outro.${tap ? "" : " Esc termina a linha."}`;
    if (k === "drawMore") return `${v} no próximo ponto para continuar a linha${tap ? ", ou no último para terminar." : ". Esc termina a linha."}`;
    if (k === "half") return `${v} para pôr o primeiro ponto da meia parede, ou arraste de um canto a outro: bloqueia o movimento, não a visão.${tap ? "" : " Esc termina a linha."}`;
    if (k === "halfMore") return `${v} no próximo ponto para continuar a meia parede${tap ? ", ou no último para terminar." : ". Esc termina a linha."}`;
    if (k === "door") return `${v} na primeira ponta da porta, ou arraste de uma ponta à outra.`;
    if (k === "doorMore") return `${v} na outra ponta da porta.${tap ? "" : " Esc desiste."}`;
    if (k === "select") return tap ? "Toque numa parede ou porta para escolher; arraste no vazio para escolher várias." : "Clique numa parede ou porta para escolher; arraste no vazio para escolher várias, Shift e clique soma ou tira uma.";
    if (k === "picked") return tap ? "Arraste uma ponta ou o meio para mover." : "Arraste uma ponta ou o meio para mover; Alt e setas movem pelo teclado, Delete apaga.";
    if (k === "many") return tap ? "Arraste no vazio para escolher outras; toque no vazio para soltar." : "Shift e clique soma ou tira uma; Delete apaga todas; Esc solta.";
    return `${v} numa porta para abri-la ou fechá-la.`;
  },
  finish: "Terminar a linha",
  cancelDoor: "Desistir da porta",
  back: "Desfazer ponto",
  more: "Mais opções",
  done: "Concluir",
  selected: "Escolhida",
  kind: "Bloqueia",
  /** Every wall stops a move (ADR 0121): the words say it (they said "Só
   *  luz" of one that stops a token too, 2026-12-22). */
  blocks: { "sight+light": "Tudo", sight: "Movimento e visão", light: "Movimento e luz", move: "Só movimento (meia parede)" } satisfies Record<Blocks, string>,
  /** Several picked (Selecionar's box, Shift and a click). */
  pickedMany: (n: number) => `${n} escolhidas`,
  mixed: "Misto",
  manyKindTitle: (walls: number) => (walls === 1 ? "Muda a parede escolhida" : `Muda as ${walls} paredes escolhidas`),
  manyDoors: (doors: number) => (doors === 1 ? "A porta não muda: bloqueia pelo seu estado." : `As ${doors} portas não mudam: cada uma bloqueia pelo seu estado.`),
  onlyDoors: "Só portas: escolha uma de cada vez para abri-la, trancá-la ou escondê-la.",
  removeMany: (n: number) => `Apagar as ${n} escolhidas`,
  changedMany: (n: number) => (n === 1 ? "1 parede alterada." : `${n} paredes alteradas.`),
  removedMany: (n: number) => `${n} apagadas.`,
  released: "Escolha solta.",
  toDoor: "Virar porta",
  toWall: "Virar parede",
  open: "Aberta",
  shut: "Fechada",
  openAction: "Abrir a porta",
  shutAction: "Fechar a porta",
  lockAction: "Trancar",
  shutAndLock: "Fechar e trancar",
  unlockAction: "Destrancar",
  lockTitle: "Um jogador não abre uma porta trancada",
  doorLocked: "Porta trancada.",
  revealAction: "Revelar aos jogadores",
  revealTitle: "Deixa de ser secreta: quem a tem à vista passa a ver a porta",
  doorRevealed: "A porta não é mais secreta.",
  doorMenu: "Porta",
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
  addedHalf: "Meia parede acrescentada.",
  addedDoor: "Porta posta.",
  addedDoorIn: "Porta posta no lugar da parede.",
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
  resetDoorsTitle: "Todas as portas deste board voltam ao estado inicial que o arquivo tem",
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
  help: "1 to 5 choose the tool: Draw, Half wall, Door, Select, Open and shut. Arrows move the crosshair, Shift goes a whole cell. Enter or Space acts where the crosshair is. In Draw and Half wall, each Enter places a point and joins it to the last; Esc ends the line. In Select, Enter picks the nearest wall; Shift and Enter add it to or take it from the selection; Alt and arrows move the picked wall; E switches the end the arrows move; Delete removes; Esc lets go; O opens or shuts the door; L locks; S marks it secret. Tab reaches the buttons.",
  modes: "Tool",
  modeDraw: "Draw walls (1)",
  modeHalf: "Half wall: blocks movement, not sight or light (2)",
  modeDoor: "Place a door (3)",
  modeSelect: "Select and move; drag over empty ground to pick several (4)",
  modeToggle: "Open and shut doors (5)",
  modeDrawShort: "Draw",
  modeHalfShort: "Half wall",
  modeDoorShort: "Door",
  modeSelectShort: "Select",
  modeToggleShort: "Open and shut",
  hint: (k, tap) => {
    const v = tap ? "Tap" : "Click";
    if (k === "draw") return `${v} to place the first point, or drag from corner to corner.${tap ? "" : " Esc ends the line."}`;
    if (k === "drawMore") return `${v} the next point to continue the line${tap ? ", or the last one to end it." : ". Esc ends the line."}`;
    if (k === "half") return `${v} to place the half wall's first point, or drag from corner to corner: it blocks movement, not sight.${tap ? "" : " Esc ends the line."}`;
    if (k === "halfMore") return `${v} the next point to continue the half wall${tap ? ", or the last one to end it." : ". Esc ends the line."}`;
    if (k === "door") return `${v} the door's first end, or drag from end to end.`;
    if (k === "doorMore") return `${v} the door's other end.${tap ? "" : " Esc gives it up."}`;
    if (k === "select") return tap ? "Tap a wall or a door to pick it; drag over empty ground to pick several." : "Click a wall or a door to pick it; drag over empty ground to pick several, Shift and a click adds or takes one.";
    if (k === "picked") return tap ? "Drag an end or the middle to move it." : "Drag an end or the middle to move it; Alt and the arrows move it by keyboard, Delete removes it.";
    if (k === "many") return tap ? "Drag over empty ground to pick others; tap empty ground to let go." : "Shift and a click adds or takes one; Delete removes them all; Esc lets go.";
    return `${v} a door to open or shut it.`;
  },
  finish: "End the line",
  cancelDoor: "Give up the door",
  back: "Undo point",
  more: "More options",
  done: "Done",
  selected: "Picked",
  kind: "Blocks",
  blocks: { "sight+light": "Everything", sight: "Movement and sight", light: "Movement and light", move: "Movement only (half wall)" },
  pickedMany: (n) => `${n} selected`,
  mixed: "Mixed",
  manyKindTitle: (walls) => (walls === 1 ? "Changes the picked wall" : `Changes the ${walls} picked walls`),
  manyDoors: (doors) => (doors === 1 ? "The door does not change: it blocks by its state." : `The ${doors} doors do not change: each blocks by its state.`),
  onlyDoors: "Doors only: pick one at a time to open, lock or hide it.",
  removeMany: (n) => `Delete the ${n} selected`,
  changedMany: (n) => (n === 1 ? "1 wall changed." : `${n} walls changed.`),
  removedMany: (n) => `${n} deleted.`,
  released: "Selection let go.",
  toDoor: "Make it a door",
  toWall: "Make it a wall",
  open: "Open",
  shut: "Shut",
  openAction: "Open the door",
  shutAction: "Shut the door",
  lockAction: "Lock",
  shutAndLock: "Shut and lock",
  unlockAction: "Unlock",
  lockTitle: "A player does not open a locked door",
  doorLocked: "Door locked.",
  revealAction: "Show to the players",
  revealTitle: "No longer secret: who has it in sight sees the door",
  doorRevealed: "The door is no longer secret.",
  doorMenu: "Door",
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
  addedHalf: "Half wall added.",
  addedDoor: "Door placed.",
  addedDoorIn: "Door placed, in the wall's place.",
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
