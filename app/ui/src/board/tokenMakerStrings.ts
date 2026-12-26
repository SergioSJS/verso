// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The words of the token maker (ADR 0121 item 19; step T4b), in both languages.

export type MakerStrings = {
  open: string;
  openHint: string;
  title: (name: string) => string;
  source: string;
  fromFolder: string;
  fromFolderAsk: string;
  fromComputer: string;
  dropHint: string;
  noSource: string;
  sourceName: (name: string) => string;
  unreadable: string;
  previewLabel: string;
  previewHelp: string;
  zoom: string;
  zoomIn: string;
  zoomOut: string;
  ringHeading: string;
  ringWidth: string;
  ringNone: string;
  ringColour: string;
  ringPick: string;
  tokenColour: Record<"seal" | "ink" | "paper", string>;
  willWrite: (file: string, folder: string) => string;
  untouched: string;
  webpNote: string;
  pngNote: string;
  make: string;
  cancel: string;
  refused: string;
  failed: string;
  linkFailed: (file: string) => string;
  done: (file: string, note: string) => string;
  encoding: string;
};

const pt: MakerStrings = {
  open: "Criar imagem do token…",
  openHint: "Recortar uma imagem em círculo, com uma borda, e gravar uma imagem nova ao lado da nota",
  title: (n) => `Imagem do token: ${n}`,
  source: "Imagem de origem",
  fromFolder: "Escolher da pasta…",
  fromFolderAsk: "Que figura recortar?",
  fromComputer: "Do computador…",
  dropHint: "Ou solte uma imagem aqui.",
  noSource: "Nenhuma imagem escolhida.",
  sourceName: (n) => `Origem: ${n} (não é alterada)`,
  unreadable: "Não foi possível ler essa imagem.",
  previewLabel: "Recorte do token",
  previewHelp: "Setas movem a imagem (Shift: mais); + e − dão zoom; arrastar com o ponteiro também move.",
  zoom: "Zoom",
  zoomIn: "Aproximar",
  zoomOut: "Afastar",
  ringHeading: "A borda",
  ringWidth: "Largura da borda",
  ringNone: "sem borda",
  ringColour: "Cor da borda",
  ringPick: "Escolher outra cor da borda",
  tokenColour: { seal: "selo", ink: "tinta", paper: "papel" },
  willWrite: (f, d) => `Vai gravar a imagem nova ${f}${d ? ` em ${d}` : ""}, ao lado da nota, e pôr o nome dela na propriedade token-image da nota.`,
  untouched: "A imagem de origem não é alterada e nada mais da nota muda.",
  webpNote: "Formato: WebP.",
  pngNote: "Formato: PNG (este navegador não grava WebP).",
  make: "Criar e usar no token",
  cancel: "Cancelar",
  refused: "Você não edita essa nota: nada foi criado.",
  failed: "A imagem não pôde ser gravada: nada foi criado.",
  linkFailed: (f) => `A imagem ${f} foi gravada, mas a propriedade token-image da nota não mudou.`,
  done: (f, n) => `Imagem ${f} criada; a propriedade token-image de ${n} aponta para ela.`,
  encoding: "Gerando a imagem…",
};

const en: MakerStrings = {
  open: "Make a token picture…",
  openHint: "Crop a picture round, with a border, and write a new picture beside the note",
  title: (n) => `Token picture: ${n}`,
  source: "Source picture",
  fromFolder: "Choose from the folder…",
  fromFolderAsk: "Which picture to cut?",
  fromComputer: "From this computer…",
  dropHint: "Or drop a picture here.",
  noSource: "No picture chosen.",
  sourceName: (n) => `Source: ${n} (left as it is)`,
  unreadable: "That picture could not be read.",
  previewLabel: "The token's crop",
  previewHelp: "Arrow keys move the picture (Shift: further); + and − zoom; dragging with the pointer moves it too.",
  zoom: "Zoom",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  ringHeading: "The border",
  ringWidth: "Border width",
  ringNone: "no border",
  ringColour: "Border colour",
  ringPick: "Pick another border colour",
  tokenColour: { seal: "seal", ink: "ink", paper: "paper" },
  willWrite: (f, d) => `Will write the new picture ${f}${d ? ` in ${d}` : ""}, beside the note, and put its name in the note's token-image property.`,
  untouched: "The source picture is left as it is and nothing else in the note changes.",
  webpNote: "Format: WebP.",
  pngNote: "Format: PNG (this browser does not write WebP).",
  make: "Make it and use it for the token",
  cancel: "Cancel",
  refused: "You do not edit that note: nothing was made.",
  failed: "The picture could not be written: nothing was made.",
  linkFailed: (f) => `The picture ${f} was written, but the note's token-image property did not change.`,
  done: (f, n) => `Picture ${f} made; ${n}'s token-image property names it.`,
  encoding: "Making the picture…",
};

export function makerStrings(lang: string): MakerStrings {
  return lang.startsWith("pt") ? pt : en;
}
