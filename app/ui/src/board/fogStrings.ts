// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the manual fog says (ADR 0121 item 8, step T11a), in both of the
// interface's languages (ADR 0035).

/** The fog's shapes (`useFog.tsx`). */
export type FogShape = "rect" | "poly" | "brush" | "cells";

const pt = {
  fog: "Névoa",
  fogTitle: "Cobre e revela partes da cena para os jogadores. O que toca a névoa não chega a nenhum jogador; você vê a névoa meio transparente",
  group: "Névoa da cena",
  help: "Escolha cobrir ou revelar e a forma, e pinte sobre a cena. Com grade: setas movem a célula, Enter ou Espaço pinta a célula. Esc termina o polígono ou sai.",
  sense: "O que fazer",
  cover: "Cobrir",
  reveal: "Revelar",
  shape: "Forma",
  rect: "Retângulo",
  poly: "Polígono",
  brush: "Pincel",
  cells: "Células",
  size: "Tamanho do pincel",
  coverTitle: "Pinta névoa: o que ela toca some para os jogadores",
  revealTitle: "Tira névoa: o que ela deixa aparece para os jogadores",
  coverAll: "Cobrir tudo",
  revealAll: "Revelar tudo",
  finish: "Fechar o polígono",
  undoPoint: "Desfazer ponto",
  more: "Mais opções",
  done: "Concluir",
  /** The line under the bar: what to do now (`tap`: a touch screen). */
  hint: (shape: FogShape, cover: boolean, tap: boolean, points: number, cell: string): string => {
    const v = tap ? "Toque" : "Clique";
    const what = cover ? "cobrir" : "revelar";
    if (shape === "rect") return `Arraste sobre a cena para ${what} um retângulo.`;
    if (shape === "brush") return `Arraste sobre a cena para ${what} pintando.`;
    if (shape === "cells") return tap ? `${v} numa célula, ou arraste por várias, para ${what}. ${cell}.` : `${v} numa célula, ou arraste por várias, para ${what}; ou mova com as setas e use Enter. ${cell}.`;
    if (points === 0) return `${v} para pôr o primeiro ponto do polígono.`;
    if (tap) return points < 3 ? `${v} para pôr mais pontos.` : `${v} para pôr mais pontos, ou feche o polígono.`;
    return points < 3 ? `${v} para pôr mais pontos. Esc desiste.` : `${v} para pôr mais pontos; Enter fecha o polígono. Esc desiste.`;
  },
  /** The bar's plain count. */
  count: (covered: boolean, covers: number, reveals: number) =>
    covered
      ? `Toda coberta, ${reveals} ${reveals === 1 ? "área revelada" : "áreas reveladas"}`
      : `${covers} ${covers === 1 ? "área coberta" : "áreas cobertas"}${reveals ? `, ${reveals} ${reveals === 1 ? "revelada" : "reveladas"}` : ""}`,
  outside: "Esse ponto não está numa cena.",
  noScene: "Faça uma cena (um grupo com uma grade) para pôr névoa nela.",
  full: "A névoa desta cena já tem traços demais: cubra ou revele tudo para recomeçar.",
  covered: "Coberto.",
  // In a scene with vision the paint never hides what a token sees or explored (DECIDED 2026-11-18).
  coveredSight: "Coberto, menos onde um token vê agora ou já explorou.",
  revealed: "Revelado.",
  allCovered: (s: string) => `${s}: tudo coberto.`,
  allRevealed: (s: string) => `${s}: tudo revelado.`,
  summary: (s: string, covered: boolean, covers: number, reveals: number) =>
    `Névoa de ${s}: começa ${covered ? "coberta" : "revelada"}; ${reveals} ${reveals === 1 ? "área revelada" : "áreas reveladas"}, ${covers} ${covers === 1 ? "área coberta" : "áreas cobertas"}.`,
  cell: (c: string) => `Célula ${c}`,
  mapAsk: "Enquanto a cena tem névoa, os jogadores recebem o mapa só em peças, e nada sob a névoa sai do servidor. A figura em si ainda abre para quem a vê na pasta: escondê-la deles agora? Se ela já está no aparelho de alguém, isso não a tira de lá.",
  mapHide: "Esconder a figura",
  mapKeep: "Agora não",
  mapHidden: "A figura do mapa agora é “Não vê” para a mesa.",
  mapFailed: "A figura do mapa não pôde ser escondida.",
  playersSee: (s: string) => `${s} tem névoa: só aparece o que não toca nela.`,
  players: "Figura dos jogadores…",
  playersTitle: "A mesma figura sem as salas secretas (no Watabou, desligue Salas secretas e exporte de novo): os jogadores recebem esta no lugar da sua",
  playersAsk: "Que figura os jogadores recebem?",
  playersOff: "Sem figura dos jogadores",
  playersSet: (f: string) => `Os jogadores recebem ${f} no lugar da figura do mapa.`,
  playersCleared: "Os jogadores voltam a receber a figura do mapa.",
  preparing: (s: string, done: number, total: number) => `Preparando o mapa de ${s} para os jogadores: ${done} de ${total} peças.`,
  preparingShort: (done: number, total: number) => `Preparando o mapa: ${done} de ${total} peças`,
  preparedShort: "Mapa pronto para os jogadores",
  failedShort: "O mapa não pôde ser preparado",
  prepared: (s: string) => `O mapa de ${s} está pronto para os jogadores.`,
  prepareWhy: "tente de novo abrindo a cena outra vez; se continuar, veja o registro do Verso.",
  prepareFailed: (s: string, why: string) => `O mapa de ${s} não pôde ser preparado para os jogadores: ${why}`,
  turned: (s: string) => `O mapa de ${s} está girado: com névoa, recortado ou com a figura escondida, os jogadores não recebem nada dele até você endireitar o mapa.`,
  turnedShort: "Mapa girado: os jogadores não o recebem",
  croppedOld: (s: string) => `O mapa de ${s} está recortado, e este servidor ainda não sabe mandar aos jogadores só o recorte: com névoa, eles não recebem nada dele até o servidor do Verso ser atualizado.`,
  croppedOldShort: "Mapa recortado: atualize o servidor",
  tooLarge: (s: string, w: number, h: number, most: number) => `O mapa de ${s} tem ${w} × ${h} pixels, mais que os ${most.toLocaleString("pt-BR")} que um mapa com névoa pode ter no lado maior${most < 16384 ? " neste aparelho ou neste servidor" : ""}: os jogadores não recebem mapa nenhum. Use uma figura menor (até ${most.toLocaleString("pt-BR")} pixels no lado maior).`,
  tooHeavy: (s: string, mb: number) => `As peças do mapa de ${s} passam dos ${mb} MB que o servidor guarda para um mapa desse tamanho: os jogadores não recebem mapa nenhum. Use uma figura menor, ou a mesma em JPEG ou WebP (as peças de uma pintura são guardadas com perda; as de um PNG, sem perda).`,
  tooLargeHere: (s: string, w: number, h: number) => `O mapa de ${s} tem ${w} × ${h} pixels, mais do que este aparelho consegue abrir de uma vez para cortar em peças: os jogadores não recebem mapa nenhum. Use uma figura menor (até 8.192 pixels no lado maior abre em qualquer computador), ou prepare a cena no Verso para Windows ou num navegador Chrome ou Edge.`,
  tooLargeShort: "Mapa grande demais para os jogadores",
  waiting: "O mapa desta cena não chegou para você: a cena aparece coberta. Quando o computador do mestre prepara o mapa, com a cena aberta lá, ele aparece aqui sozinho.",
  loading: "Carregando o mapa…",
  waitingOpen: "O mapa desta cena ainda não chegou para você: o mestre ainda não o mostrou, ou o computador dele está preparando o mapa. Ele aparece aqui sozinho.",
  missingOpen: (s: string) => `O mapa de ${s} ainda não chegou para você.`,
  missing: (s: string) => `O mapa de ${s} não chegou para você: a cena aparece coberta.`,
  mapOf: (s: string) => `Mapa de ${s}`,
};

const en: typeof pt = {
  fog: "Fog",
  fogTitle: "Covers and reveals parts of the scene for the players. Whatever touches the fog reaches no player; you see the fog half transparent",
  group: "The scene's fog",
  help: "Choose to cover or reveal and the shape, and paint over the scene. With a grid: arrows move the cell, Enter or Space paints the cell. Esc finishes the polygon or leaves.",
  sense: "What to do",
  cover: "Cover",
  reveal: "Reveal",
  shape: "Shape",
  rect: "Rectangle",
  poly: "Polygon",
  brush: "Brush",
  cells: "Cells",
  size: "Brush size",
  coverTitle: "Paints fog: what it touches goes from the players' sight",
  revealTitle: "Takes fog away: what it leaves shows to the players",
  coverAll: "Cover all",
  revealAll: "Reveal all",
  finish: "Close the polygon",
  undoPoint: "Undo point",
  more: "More options",
  done: "Done",
  hint: (shape, cover, tap, points, cell) => {
    const v = tap ? "Tap" : "Click";
    const what = cover ? "cover" : "reveal";
    if (shape === "rect") return `Drag over the scene to ${what} a rectangle.`;
    if (shape === "brush") return `Drag over the scene to ${what} by painting.`;
    if (shape === "cells") return tap ? `${v} a cell, or drag over several, to ${what}. ${cell}.` : `${v} a cell, or drag over several, to ${what}; or move with the arrows and press Enter. ${cell}.`;
    if (points === 0) return `${v} to place the polygon's first point.`;
    if (tap) return points < 3 ? `${v} to place more points.` : `${v} to place more points, or close the polygon.`;
    return points < 3 ? `${v} to place more points. Esc gives it up.` : `${v} to place more points; Enter closes the polygon. Esc gives it up.`;
  },
  count: (covered, covers, reveals) =>
    covered
      ? `All covered, ${reveals} ${reveals === 1 ? "area revealed" : "areas revealed"}`
      : `${covers} ${covers === 1 ? "area covered" : "areas covered"}${reveals ? `, ${reveals} revealed` : ""}`,
  outside: "That point is not in a scene.",
  noScene: "Make a scene (a group with a grid) to put fog in it.",
  full: "This scene's fog already has too many strokes: cover or reveal all to start again.",
  covered: "Covered.",
  coveredSight: "Covered, except where a token sees now or has explored.",
  revealed: "Revealed.",
  allCovered: (s) => `${s}: all covered.`,
  allRevealed: (s) => `${s}: all revealed.`,
  summary: (s, covered, covers, reveals) =>
    `Fog of ${s}: starts ${covered ? "covered" : "revealed"}; ${reveals} ${reveals === 1 ? "area revealed" : "areas revealed"}, ${covers} ${covers === 1 ? "area covered" : "areas covered"}.`,
  cell: (c) => `Cell ${c}`,
  mapAsk: "While the scene has fog, the players are served the map only in tiles, and nothing under the fog leaves the server. The picture itself still opens for whoever sees it in the folder: hide it from them now? If someone's device already holds it, this does not take it back.",
  mapHide: "Hide the picture",
  mapKeep: "Not now",
  mapHidden: "The map's picture is now “Does not see” for the table.",
  mapFailed: "The map's picture could not be hidden.",
  playersSee: (s) => `${s} has fog: only what does not touch it is shown.`,
  players: "Players' picture…",
  playersTitle: "The same picture without the secret rooms (in Watabou, turn Secret rooms off and export again): the players are served this one in place of yours",
  playersAsk: "Which picture do the players get?",
  playersOff: "No players' picture",
  playersSet: (f) => `The players are served ${f} in place of the map's picture.`,
  playersCleared: "The players are served the map's picture again.",
  preparing: (s, done, total) => `Preparing the map of ${s} for the players: ${done} of ${total} tiles.`,
  preparingShort: (done, total) => `Preparing the map: ${done} of ${total} tiles`,
  preparedShort: "Map ready for the players",
  failedShort: "The map could not be prepared",
  prepared: (s) => `The map of ${s} is ready for the players.`,
  prepareWhy: "try again by opening the scene again; if it goes on, see Verso's log.",
  prepareFailed: (s, why) => `The map of ${s} could not be prepared for the players: ${why}`,
  turned: (s) => `The map of ${s} is turned: under fog, cropped or with its picture hidden, the players are shown none of it until you straighten the map.`,
  turnedShort: "Map turned: the players are not shown it",
  croppedOld: (s) => `The map of ${s} is cropped, and this server cannot yet send the players its crop alone: under fog they are shown none of it until the Verso server is updated.`,
  croppedOldShort: "Map cropped: update the server",
  tooLarge: (s, w, h, most) => `The map of ${s} is ${w} × ${h} pixels, more than the ${most.toLocaleString("en")} a fogged map may have on its longest side${most < 16384 ? " on this device or this server" : ""}: the players are shown no map. Use a smaller picture (at most ${most.toLocaleString("en")} pixels on its longest side).`,
  tooHeavy: (s, mb) => `The tiles of the map of ${s} pass the ${mb} MB the server keeps for a map of its size: the players are shown no map. Use a smaller picture, or the same one as a JPEG or WebP (a painting's tiles are kept lossy; a PNG's, lossless).`,
  tooLargeHere: (s, w, h) => `The map of ${s} is ${w} × ${h} pixels, more than this device can open at once to cut into tiles: the players are shown no map. Use a smaller picture (at most 8,192 pixels on its longest side opens on any computer), or prepare the scene in Verso for Windows or in a Chrome or Edge browser.`,
  tooLargeShort: "Map too large for the players",
  waiting: "This scene's map has not reached you: the scene shows covered. When the game master's computer prepares the map, with the scene open there, it shows here by itself.",
  loading: "Loading the map…",
  waitingOpen: "This scene's map has not reached you yet: the game master has not shown it, or their computer is preparing it. It shows here by itself.",
  missingOpen: (s) => `The map of ${s} has not reached you yet.`,
  missing: (s) => `The map of ${s} has not reached you: the scene shows covered.`,
  mapOf: (s) => `Map of ${s}`,
};

export type FogStrings = typeof pt;

/** The words for the interface's language (`pt…` or anything else). */
export function fogStrings(lang: string): FogStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
