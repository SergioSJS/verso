// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What area templates say (ADR 0121 item 3, amended 2026-11-20), in both
// of the interface's languages (ADR 0035): the tool *Área* / *Area* (the
// maintainer's answer 10), its shapes, where an origin is taken, its size,
// the author shown over its origin, and the room's refusals.

const pt = {
  measure: "Medir",
  ruler: "Régua",
  rulerTitle: "Medir distâncias arrastando",
  area: "Área",
  areaTitle: "Marcar uma área de efeito: redonda, quadrada, cone ou linha",
  group: "Áreas da cena",
  shapes: "Forma",
  shape: { circle: "Redonda", square: "Quadrada", cone: "Cone", line: "Linha" },
  shapeTitle: {
    circle: "Redonda (esfera): o tamanho é o raio",
    square: "Quadrada (cubo): o tamanho é o lado",
    cone: "Cone: o tamanho é o comprimento",
    line: "Linha: o tamanho é o comprimento; a largura nos ajustes",
  },
  settings: "Ajustes da área",
  from: "Origem",
  fromName: { corner: "Cruzamento da grade", centre: "Centro da casa", token: "Um token" },
  size: "Tamanho",
  width: "Largura",
  angle: "Abertura do cone",
  color: "Cor",
  colorName: ["Laranja", "Vermelho", "Azul", "Verde", "Roxo"],
  smaller: "Menor",
  bigger: "Maior",
  narrower: "Mais estreita",
  wider: "Mais larga",
  remove: "Apagar a área",
  removeTitle: "Apaga a área escolhida (Delete)",
  clear: (n: number) => (n === 1 ? "Apagar 1 área" : `Apagar ${n} áreas`),
  clearMine: (n: number) => (n === 1 ? "Apagar minha área" : `Apagar minhas ${n} áreas`),
  clearNone: "Nenhuma área para apagar",
  cleared: (n: number) => (n === 1 ? "1 área apagada." : `${n} áreas apagadas.`),
  hint: "Toque ou clique onde a área começa; arraste para apontar. Toque na origem de uma área sua para escolhê-la.",
  hintPicked: "Setas movem · R gira · + e − mudam o tamanho · Delete apaga · Esc solta",
  hintToken: "Toque ou clique num token: a área começa nele; arraste para apontar.",
  count: (n: number) => (n === 0 ? "Nenhuma área nesta cena" : n === 1 ? "1 área" : `${n} áreas`),
  outside: "Ponha a área dentro de uma cena com grade.",
  noToken: "Não há token aí: escolha um token, ou outra origem.",
  by: (who: string) => `Área de ${who}`,
  byNone: "Área do mestre",
  placed: (what: string) => `${what} posta.`,
  picked: (what: string) => `${what} escolhida.`,
  removed: "Área apagada.",
  describe: (shape: string, size: string, toward: string | null) => (toward ? `${shape} de ${size} para ${toward}` : `${shape} de ${size}`),
  toward: ["leste", "sudeste", "sul", "sudoeste", "oeste", "noroeste", "norte", "nordeste"],
  notYours: "Só quem pôs esta área, ou o mestre, a muda.",
  notYourName: "Esta área diz outro nome: só quem a põe pode assiná-la.",
  notAnArea: "Uma área só pode ser redonda, quadrada, cone ou linha, dentro da sua cena e do seu tamanho.",
  group_: "Área",
};

const en: typeof pt = {
  measure: "Measure",
  ruler: "Ruler",
  rulerTitle: "Measure distances by dragging",
  area: "Area",
  areaTitle: "Mark an area of effect: round, square, cone or line",
  group: "The scene's areas",
  shapes: "Shape",
  shape: { circle: "Round", square: "Square", cone: "Cone", line: "Line" },
  shapeTitle: {
    circle: "Round (sphere): its size is the radius",
    square: "Square (cube): its size is the side",
    cone: "Cone: its size is the length",
    line: "Line: its size is the length; the width in the settings",
  },
  settings: "Area settings",
  from: "Origin",
  fromName: { corner: "Grid intersection", centre: "Centre of a cell", token: "A token" },
  size: "Size",
  width: "Width",
  angle: "Cone's opening",
  color: "Colour",
  colorName: ["Orange", "Red", "Blue", "Green", "Purple"],
  smaller: "Smaller",
  bigger: "Bigger",
  narrower: "Narrower",
  wider: "Wider",
  remove: "Delete the area",
  removeTitle: "Deletes the chosen area (Delete)",
  clear: (n) => (n === 1 ? "Delete 1 area" : `Delete ${n} areas`),
  clearMine: (n) => (n === 1 ? "Delete my area" : `Delete my ${n} areas`),
  clearNone: "No area to delete",
  cleared: (n) => (n === 1 ? "1 area deleted." : `${n} areas deleted.`),
  hint: "Tap or click where the area starts; drag to aim. Tap the origin of an area of yours to choose it.",
  hintPicked: "Arrows move · R turns · + and − resize · Delete deletes · Esc lets go",
  hintToken: "Tap or click a token: the area starts there; drag to aim.",
  count: (n) => (n === 0 ? "No area in this scene" : n === 1 ? "1 area" : `${n} areas`),
  outside: "Put the area inside a scene with a grid.",
  noToken: "No token there: choose a token, or another origin.",
  by: (who) => `${who}'s area`,
  byNone: "The game master's area",
  placed: (what) => `${what} placed.`,
  picked: (what) => `${what} chosen.`,
  removed: "Area deleted.",
  describe: (shape, size, toward) => (toward ? `${shape} of ${size} toward the ${toward}` : `${shape} of ${size}`),
  toward: ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"],
  notYours: "Only who placed this area, or the game master, changes it.",
  notYourName: "This area names someone else: only who places it may sign it.",
  notAnArea: "An area is only round, square, a cone or a line, inside its scene and its size.",
  group_: "Area",
};

export type AreaStrings = typeof pt;

export function areaStrings(lang: string): AreaStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}

/** What the window says of the room's refusal of an area (`why`: its
 *  answer, `board_annotate` and `board_area` in the server); null for
 *  another. */
export function refusedAreaLine(why: string, lang: string): string | null {
  const s = areaStrings(lang);
  if (why.startsWith("not your area")) return s.notYours;
  if (why.startsWith("an area in another's name")) return s.notYourName;
  if (why.startsWith("not an area")) return s.notAnArea;
  return null;
}
