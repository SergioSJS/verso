// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the grid aligner says (the maintainer's decisions of 2026-11-19),
// in both of the interface's languages (ADR 0035).

import type { Reason } from "./gridGuess";

const nf = (lang: string, n: number, digits = 2): string => new Intl.NumberFormat(lang, { maximumFractionDigits: digits }).format(n);

const pt = {
  strip: (name: string) => `Alinhar a grade: ${name}`,
  help: "Arraste para mover a grade; Espaço, o botão do meio ou dois dedos movem a vista. Setas movem 1 px (Shift 10, Alt 0,1); + e − mudam a célula em 0,1 (Shift 1); [ e ] giram. Enter conclui, Esc cancela.",
  helpFolded: "Alinhar está recolhido: arrastar move a vista, não a grade. Setas ainda movem a grade 1 px (Shift 10, Alt 0,1); + e − mudam a célula em 0,1 (Shift 1); [ e ] giram. Enter conclui, Esc cancela.",
  type: "Tipo de grade",
  square: "Quadrada",
  hexPointy: "Hex (ponta para cima)",
  hexFlat: "Hex (lado para cima)",
  none: "Sem grade",
  cell: "Célula",
  cellX: "Largura da célula",
  cellY: "Altura da célula",
  px: "px",
  units: "un.",
  smaller: "Célula menor",
  bigger: "Célula maior",
  stretch: "Esticar",
  stretchTitle: "Ligado, a largura e a altura da célula mudam separadas (uma grade esticada)",
  angle: "Giro",
  angleLeft: "Girar para a esquerda",
  angleRight: "Girar para a direita",
  move: "Mover a grade",
  moveShort: "Mover",
  left: "Para a esquerda",
  right: "Para a direita",
  up: "Para cima",
  down: "Para baixo",
  detect: "Detectar",
  detectTitle: "Procura a grade na imagem do mapa (em segundo plano, até 3 s)",
  detecting: "Procurando a grade na imagem…",
  measure: "Medir N casas",
  measureTitle: "Clique num cruzamento da grade do mapa e depois noutro bem longe: a célula sai da distância dividida pelas casas entre eles",
  measureFirst: "Clique num cruzamento das linhas do mapa (no hexágono, no centro de uma célula).",
  measureSecond: "Agora num cruzamento bem longe do primeiro, em qualquer direção.",
  measureCount: "Confira as casas entre os dois pontos e aplique, ou clique outro cruzamento.",
  measureCells: "Casas entre os pontos",
  measureCols: "colunas",
  measureRows: "linhas",
  measureApply: "Aplicar",
  measured: (cell: string) => `Medida: células de ${cell}.`,
  measureBad: "Esses pontos não dão uma grade: meça de novo.",
  corners: "Cantos",
  cornersTitle: "Mostra os quatro cantos do mapa ampliados, onde um erro no tamanho aparece",
  cornerNames: ["Canto superior esquerdo", "Canto superior direito", "Canto inferior esquerdo", "Canto inferior direito"] as readonly string[],
  look: "Ver como fica",
  lookTitle: "Mostra a grade como ela vai ficar, em vez da tinta de alinhar",
  width: "Espessura",
  widths: ["Fina", "Média", "Grossa"] as readonly string[],
  color: "Cor",
  colorPick: "Escolher a cor",
  colorAuto: "Automática",
  colorDark: "Escura",
  colorLight: "Clara",
  colorCustom: "Outra…",
  opacity: "Opacidade",
  more: "Mais da cena…",
  moreTitle: "Unidades, diagonais, números, encaixe, visão e anotações dos jogadores",
  cancel: "Cancelar",
  done: "Pronto",
  doneTitle: "Grava a grade (um passo de desfazer); só então os jogadores a veem",
  hits: (hit: number, lines: number) => `A grade passa em ${hit} de ${lines} linhas do mapa.`,
  suggest: "Pelo tamanho da imagem, a célula pode ter",
  suggestTitle: (cell: string) => `Aplica células de ${cell} px (o tamanho da imagem é um múltiplo exato dele; não foi conferido nas linhas)`,
  drift: "O mapa mudou desde o último alinhamento.",
  follow: "Seguir o mapa",
  keep: "Manter",
  saved: "Grade gravada.",
  cancelled: "Alinhamento cancelado: a grade ficou como estava.",
  secAlign: "Alinhar",
  alignShow: "Mostrar as ferramentas de alinhar",
  alignHide: "Recolher as ferramentas de alinhar",
  /** The folded Alinhar's one line: the grid as it lies. */
  alignSummary: (type: string, cell: string, angle: string | null) => (angle === null ? `${type}, célula de ${cell}` : `${type}, célula de ${cell}, giro ${angle}`),
  alignFolded: "Já está no mapa. Abra para mover, medir ou detectar.",
  secScale: "Escala",
  distance: "Cada célula vale",
  unit: "Unidade",
  unitPlaceholder: "unidade",
  diagonals: "Diagonais",
  diag5105: "5-10-5 (alternadas)",
  diagEqual: "Iguais às retas",
  diagEuclid: "Distância real",
  secLook: "Aparência",
  handleMove: "Alça de mover a grade",
  handleSize: "Alça do tamanho da célula",
  /** `video`: the map is a video, read as one frame of it. */
  reason: (r: Reason, lang: string, video = false): string => {
    switch (r.kind) {
      case "uvtt":
        return "Pela grade do arquivo Universal VTT.";
      case "name":
        return `Pelo nome do arquivo (${r.text}), não conferido na imagem. Confira e ajuste.`;
      case "image": {
        const share = `${nf(lang, r.support * 100, 0)} %`;
        if (r.confirms === "name") return `Pelo nome do arquivo (${r.text ?? ""}) e conferido na imagem: ${share} das linhas batem.`;
        if (r.differs === "name") return `Achada na imagem (${share} das linhas batem); o nome do arquivo dizia ${r.text ?? ""}.`;
        return `Achada na imagem: ${share} das linhas batem. Arraste a grade ou use as setas para acertar.`;
      }
      case "gridless":
        return `O nome do arquivo diz que o mapa não tem grade (${r.text}): meça N casas para dar a escala.`;
      case "none":
        if (r.timedOut) return "Nenhuma grade achada em 3 s: meça N casas.";
        return video ? "Nenhuma grade achada no quadro do vídeo: meça N casas." : "Nenhuma grade achada na imagem: meça N casas.";
      case "noWorker":
        return "Esta janela não pode analisar a imagem: meça N casas.";
      case "unreadable":
        return video ? "Nenhum quadro do vídeo do mapa pôde ser lido: meça N casas." : "A imagem do mapa não pôde ser lida: meça N casas.";
      case "cancelled":
        return "";
    }
  },
  ready: "Arraste a grade sobre o mapa, ou meça N casas.",
  readyNone: "Sem grade: nada é desenhado nem prende. O tamanho da célula fica só como escala, para a régua, a visão e os tokens.",
  noMap: "A cena não tem imagem de mapa: ajuste a célula pelos números.",
  phoneHelp: "Um dedo numa alça move ou muda a grade; fora delas, move a vista.",
};

const en: typeof pt = {
  strip: (name) => `Align the grid: ${name}`,
  help: "Drag to move the grid; Space, the middle button or two fingers move the view. Arrows move 1 px (Shift 10, Alt 0.1); + and − change the cell by 0.1 (Shift 1); [ and ] turn it. Enter finishes, Esc cancels.",
  helpFolded: "Align is folded: a drag moves the view, not the grid. Arrows still move the grid 1 px (Shift 10, Alt 0.1); + and − change the cell by 0.1 (Shift 1); [ and ] turn it. Enter finishes, Esc cancels.",
  type: "Grid type",
  square: "Square",
  hexPointy: "Hex (point up)",
  hexFlat: "Hex (flat top)",
  none: "No grid",
  cell: "Cell",
  cellX: "Cell width",
  cellY: "Cell height",
  px: "px",
  units: "u.",
  smaller: "Smaller cell",
  bigger: "Bigger cell",
  stretch: "Stretch",
  stretchTitle: "On, the cell's width and height change apart (a stretched grid)",
  angle: "Turn",
  angleLeft: "Turn left",
  angleRight: "Turn right",
  move: "Move the grid",
  moveShort: "Move",
  left: "Left",
  right: "Right",
  up: "Up",
  down: "Down",
  detect: "Detect",
  detectTitle: "Looks for the grid in the map's picture (in the background, up to 3 s)",
  detecting: "Looking for the grid in the picture…",
  measure: "Measure N cells",
  measureTitle: "Click a crossing of the map's grid, then another far away: the cell is their distance divided by the cells between them",
  measureFirst: "Click a crossing of the map's lines (on a hex grid, the centre of a cell).",
  measureSecond: "Now a crossing far from the first, in any direction.",
  measureCount: "Check the cells between the two points and apply, or click another crossing.",
  measureCells: "Cells between the points",
  measureCols: "columns",
  measureRows: "rows",
  measureApply: "Apply",
  measured: (cell) => `Measured: cells of ${cell}.`,
  measureBad: "Those points do not make a grid: measure again.",
  corners: "Corners",
  cornersTitle: "Shows the map's four corners enlarged, where an error in the size shows",
  cornerNames: ["Top-left corner", "Top-right corner", "Bottom-left corner", "Bottom-right corner"],
  look: "Preview",
  lookTitle: "Shows the grid as it will look, instead of the aligning ink",
  width: "Thickness",
  widths: ["Thin", "Medium", "Thick"],
  color: "Colour",
  colorPick: "Pick the colour",
  colorAuto: "Automatic",
  colorDark: "Dark",
  colorLight: "Light",
  colorCustom: "Other…",
  opacity: "Opacity",
  more: "More of the scene…",
  moreTitle: "Units, diagonals, numbers, snapping, vision and the players' annotations",
  cancel: "Cancel",
  done: "Done",
  doneTitle: "Saves the grid (one undo step); only then do the players see it",
  hits: (hit, lines) => `The grid lies on ${hit} of the map's ${lines} lines.`,
  suggest: "By the picture's size, a cell may be",
  suggestTitle: (cell) => `Applies cells of ${cell} px (the picture's size is an exact multiple of it; not checked on its lines)`,
  drift: "The map changed since the grid was last aligned.",
  follow: "Follow the map",
  keep: "Keep",
  saved: "Grid saved.",
  cancelled: "Aligning cancelled: the grid is as it was.",
  secAlign: "Align",
  alignShow: "Show the aligning tools",
  alignHide: "Fold the aligning tools",
  alignSummary: (type, cell, angle) => (angle === null ? `${type}, cell of ${cell}` : `${type}, cell of ${cell}, turned ${angle}`),
  alignFolded: "Already on the map. Open to move, measure or detect.",
  secScale: "Scale",
  distance: "Each cell is",
  unit: "Unit",
  unitPlaceholder: "unit",
  diagonals: "Diagonals",
  diag5105: "5-10-5 (alternating)",
  diagEqual: "Same as straight",
  diagEuclid: "True distance",
  secLook: "Look",
  handleMove: "Handle that moves the grid",
  handleSize: "Handle of the cell's size",
  reason: (r, lang, video = false) => {
    switch (r.kind) {
      case "uvtt":
        return "From the Universal VTT file's grid.";
      case "name":
        return `From the file's name (${r.text}), not checked on the picture. Check it and adjust.`;
      case "image": {
        const share = `${nf(lang, r.support * 100, 0)} %`;
        if (r.confirms === "name") return `From the file's name (${r.text ?? ""}) and checked on the picture: ${share} of the lines match.`;
        if (r.differs === "name") return `Found in the picture (${share} of the lines match); the file's name said ${r.text ?? ""}.`;
        return `Found in the picture: ${share} of the lines match. Drag the grid or use the arrows to fine-tune.`;
      }
      case "gridless":
        return `The file's name says the map has no grid (${r.text}): measure N cells to give it a scale.`;
      case "none":
        if (r.timedOut) return "No grid found in 3 s: measure N cells.";
        return video ? "No grid found in the video's frame: measure N cells." : "No grid found in the picture: measure N cells.";
      case "noWorker":
        return "This window cannot analyse the picture: measure N cells.";
      case "unreadable":
        return video ? "No frame of the map's video could be read: measure N cells." : "The map's picture could not be read: measure N cells.";
      case "cancelled":
        return "";
    }
  },
  ready: "Drag the grid over the map, or measure N cells.",
  readyNone: "No grid: nothing is drawn and nothing snaps. The cell's size stays as the scale only, for the ruler, sight and the tokens.",
  noMap: "The scene has no map picture: set the cell by its numbers.",
  phoneHelp: "One finger on a handle moves or resizes the grid; off them, it moves the view.",
};

export type GridAlignStrings = typeof pt;

export function gridAlignStrings(lang: string): GridAlignStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}

export const GRID_ALIGN_STRINGS = { pt, en };
export const fmt = nf;
