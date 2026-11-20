// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the VTT mode rail, Tokens mode and the ping say (ADR 0124), in both
// of the interface's languages (ADR 0035).

import { prettyKeys } from "../keyNames";
import { MODE_KEYS, type ModeId } from "./railModel";

/** The mode's key as this machine writes it: T, or ⌥T / Alt+T in Desenho. */
const keyOf = (id: ModeId, alt: boolean): string => (alt ? prettyKeys(`Alt-${MODE_KEYS[id]}`) : MODE_KEYS[id].toUpperCase());

const ptMode: Record<ModeId, string> = { tokens: "Tokens", draw: "Desenho", measure: "Medir", walls: "Paredes", fog: "Névoa", notes: "Notas", teleport: "Teleporte", light: "Iluminação", sound: "Som" };
const enMode: Record<ModeId, string> = { tokens: "Tokens", draw: "Drawing", measure: "Measure", walls: "Walls", fog: "Fog", notes: "Notes", teleport: "Teleport", light: "Lighting", sound: "Sound" };

const ptDesc: Record<ModeId, string> = {
  tokens: "Só os tokens respondem: clique seleciona, botão direito abre os botões, arrastar move; o resto arrasta o mapa",
  draw: "O board do Excalidraw: desenhar, escrever, pôr cartões; os tokens ficam travados, e o mapa da cena enquanto estiver travado",
  measure: "A régua: arraste para medir",
  walls: "Paredes e portas da cena",
  fog: "Pintar e tirar a névoa",
  notes: "Notas como cartão ou alfinete: clique abre ao lado",
  teleport: "Pontos de teleporte entre cenas",
  light: "Luzes da cena",
  sound: "O som da cena (em breve)",
};
const enDesc: Record<ModeId, string> = {
  tokens: "Only tokens answer: a click selects, the right button opens its buttons, a drag moves it; anything else pans the map",
  draw: "Excalidraw's board: draw, write, place cards; tokens stay locked, and so does the scene's map while it is locked",
  measure: "The ruler: drag to measure",
  walls: "The scene's walls and doors",
  fog: "Paint and clear the fog",
  notes: "Notes as cards or pins: a click opens one beside",
  teleport: "Teleport points between scenes",
  light: "The scene's lights",
  sound: "The scene's sound (coming)",
};

const pt = {
  rail: "Modos da mesa",
  mode: ptMode,
  desc: ptDesc,
  tip: (id: ModeId, alt: boolean) => `${ptMode[id]} (${keyOf(id, alt)})`,
  said: (id: ModeId) => `Modo ${ptMode[id]}`,
  sub: (id: ModeId) => `Ferramentas: ${ptMode[id]}`,
  more: "Mais modos",
  noMeasure: "Nenhuma cena com grade alinhada para medir",
  noDraw: "Você não pode desenhar neste board",
  select: "Selecionar",
  selectTitle: "Clique seleciona um token; botão direito abre os botões dele; arrastar move",
  addToken: "Adicionar token",
  addTokenTitle: "Escolha uma nota: o token dela vai para o meio da vista",
  free: "Mover livre",
  freeTitle: "Mover sem paredes nem portas (também com Alt ao soltar)",
  tokensHint: "Clique seleciona · botão direito: botões do token · arraste para mover · segure para marcar um ponto (K)",
  tokensHintTouch: "Toque seleciona · toque de novo: botões do token · arraste para mover · segure o dedo parado para marcar um ponto",
  notesHint: "Clique num cartão ou alfinete: ele fica selecionado e a nota abre ao lado. Arrastar uma nota do painel de arquivos ainda pergunta token, cartão ou alfinete.",
  notesHintTouch: "Toque num cartão ou alfinete: ele fica selecionado e a nota abre ao lado.",
  notesPin: "Alfinete",
  notesPinTitle: "Escolha uma nota: ela é fixada no mapa, no meio da vista",
  notesNew: "Nova nota aqui",
  notesNewTitle: "Cria uma nota ao lado do board e a fixa no mapa no meio da vista (sem mapa ali: o cartão dela)",
  notesNewAsk: "Nome da nova nota",
  notesCard: "Cartão",
  notesCardTitle: "Escolha uma nota: o cartão dela vai para o meio da vista",
  notesHide: "Esconder",
  notesHideTitle: "O cartão ou alfinete selecionado fica secreto: os jogadores não o veem",
  notesReveal: "Revelar…",
  notesRevealTitle: "Mostra o alfinete secreto selecionado à mesa toda ou a jogadores escolhidos",
  notesPick: "Selecione um cartão ou alfinete de nota",
  notesPickPin: "Selecione um alfinete secreto",
  soundSoon: "O som da cena vem depois: tocar e parar, volume, repetir, tocar ao chamar todos, e fontes de som no mapa.",
  soundTitle: "Som da cena",
  bring: "Trazer todos aqui",
  bringTitle: "Leva a visão de cada um para cá (cada jogador pode dizer Não em 5 s); a janela da TV sempre vem. Também: Shift + segurar no mapa, ou Shift+K",
  bringAsk: (who: string) => `${who || "O mestre"} está trazendo todos para cá`,
  bringNo: "Não",
  bringNoTitle: "Ficar onde estou",
  bringLeft: (n: number) => `${n} s`,
  bringStayed: "Você ficou onde estava.",
  pinged: "Você marcou um ponto.",
  you: "Você",
  pingOf: (who: string) => `${who} marcou um ponto`,
  distance: (d: string) => d,
  hudKey: "Shift+F10 abre os botões do token selecionado",
  sceneBring: "Trazer todos para cá",
  sceneBringTitle: "Leva a visão de cada um para o que você vê desta cena (cada jogador pode dizer Não em 5 s)",
  scenePause: "Pausar esta cena",
  sceneSettings: "Ajustes da cena…",
  sceneSettingsTitle: "Nome, mapa, grade, visão e o resto da cena",
  sceneGo: (name: string) => `Ir para ${name}`,
  mineTitle: "Leva a câmera até o seu token (H)",
  noSheet: "Nenhum token selecionado para abrir a ficha.",
  help: "Arraste o seu token para movê-lo. H centra no seu token, C abre a sua ficha, e segurar o mouse parado no mapa marca um ponto para todos (K).",
  helpTouch: "Arraste o seu token para movê-lo. O botão Meu token, no fim do trilho, centra nele, e segurar o dedo parado no mapa marca um ponto para todos.",
  helpOk: "Entendi",
  callAsk: "O mestre está chamando você para uma cena",
  callUnseen: "O mestre chamou você para uma cena que você não vê. Você ficou onde estava.",
  called: (n: number) => (n === 1 ? "Uma janela em outro lugar foi chamada." : `${n} janelas em outro lugar foram chamadas.`),
  callFailed: "Não foi possível chamar quem está em outro lugar.",
};

type RailStrings = Omit<typeof pt, "mode" | "desc"> & { mode: Record<ModeId, string>; desc: Record<ModeId, string> };

const en: RailStrings = {
  rail: "Table modes",
  mode: enMode,
  desc: enDesc,
  tip: (id, alt) => `${enMode[id]} (${keyOf(id, alt)})`,
  said: (id) => `${enMode[id]} mode`,
  sub: (id) => `${enMode[id]} tools`,
  more: "More modes",
  noMeasure: "No scene with an aligned grid to measure on",
  noDraw: "You may not draw on this board",
  select: "Select",
  selectTitle: "A click selects a token; the right button opens its buttons; a drag moves it",
  addToken: "Add a token",
  addTokenTitle: "Pick a note: its token goes to the middle of the view",
  free: "Free move",
  freeTitle: "Move through walls and doors (also with Alt on the drop)",
  tokensHint: "Click selects · right button: the token's buttons · drag to move · hold to ping a spot (K)",
  tokensHintTouch: "Tap selects · tap again: the token's buttons · drag to move · hold a finger still to ping a spot",
  notesHint: "Click a card or a pin: it is selected and its note opens beside. A note dragged from the files panel still asks token, card or pin.",
  notesHintTouch: "Tap a card or a pin: it is selected and its note opens beside.",
  notesPin: "Pin",
  notesPinTitle: "Pick a note: it is pinned on the map, in the middle of the view",
  notesNew: "New note here",
  notesNewTitle: "Makes a note beside the board and pins it on the map in the middle of the view (no map there: its card)",
  notesNewAsk: "Name of the new note",
  notesCard: "Card",
  notesCardTitle: "Pick a note: its card goes to the middle of the view",
  notesHide: "Hide",
  notesHideTitle: "The selected card or pin becomes secret: the players do not see it",
  notesReveal: "Reveal…",
  notesRevealTitle: "Shows the selected secret pin to the whole table or to chosen players",
  notesPick: "Select a note's card or pin",
  notesPickPin: "Select a secret pin",
  soundSoon: "The scene's sound comes later: play and stop, volume, loop, play on bringing everyone, and sound sources on the map.",
  soundTitle: "Scene sound",
  bring: "Bring everyone here",
  bringTitle: "Brings everyone's view here (each player may say No within 5 s); the TV window always comes. Also: Shift + hold on the map, or Shift+K",
  bringAsk: (who) => `${who || "The game master"} is bringing everyone here`,
  bringNo: "No",
  bringNoTitle: "Stay where I am",
  bringLeft: (n) => `${n} s`,
  bringStayed: "You stayed where you were.",
  pinged: "You pinged a spot.",
  you: "You",
  pingOf: (who) => `${who} pinged a spot`,
  distance: (d) => d,
  hudKey: "Shift+F10 opens the selected token's buttons",
  sceneBring: "Bring everyone here",
  sceneBringTitle: "Brings everyone's view to what you see of this scene (each player may say No within 5 s)",
  scenePause: "Pause this scene",
  sceneSettings: "Scene settings…",
  sceneSettingsTitle: "The scene's name, map, grid, vision and the rest",
  sceneGo: (name) => `Go to ${name}`,
  mineTitle: "Takes the camera to your token (H)",
  noSheet: "No token selected to open its sheet.",
  help: "Drag your token to move it. H centres on your token, C opens your sheet, and holding the mouse still on the map pings a spot for everyone (K).",
  helpTouch: "Drag your token to move it. The My token button, at the rail's end, centres on it, and holding a finger still on the map pings a spot for everyone.",
  helpOk: "Got it",
  callAsk: "The game master is calling you to a scene",
  callUnseen: "The game master called you to a scene you do not see. You stayed where you were.",
  called: (n) => (n === 1 ? "One window elsewhere was called." : `${n} windows elsewhere were called.`),
  callFailed: "Those elsewhere could not be called.",
};

export type { RailStrings };

export function railStrings(lang: string): RailStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
