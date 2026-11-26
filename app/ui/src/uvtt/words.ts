// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The words of the Universal VTT import (ADR 0121 item 7, T9), in pt-BR and
// English (ADR 0035).

import { LANG } from "../strings";
import type { Why } from "./read";

export type UvttWords = {
  command: string;
  title: string;
  intro: string;
  choose: string;
  dropHere: string;
  where: string;
  cancel: string;
  create: string;
  /** Said while the map is being written (a big file takes seconds). */
  working: string;
  empty: string;
  /** What the file is: squares, pixels a square, walls, doors. */
  summary: (w: number, h: number, cell: number, walls: number, doors: number) => string;
  lights: (n: number) => string;
  lightsSkipped: (n: number) => string;
  skipped: (n: number) => string;
  origin: string;
  hideLabel: string;
  hideNote: string;
  /** What one square is worth: the file has pixels a square, never a distance. */
  scale: string;
  scaleHint: string;
  scaleOther: string;
  scaleValue: string;
  scaleUnit: string;
  scaleBad: string;
  /** `scale`: what a square is worth, as said ("3 m"). */
  makes: (folder: string, hidden: boolean, scale: string) => string;
  tooBig: (name: string, mb: number, most: number) => string;
  why: Record<Exclude<Why, "tooBig">, string>;
  manyWalls: (n: number) => string;
  exists: string;
  made: (folder: string) => string;
  madeHidden: string;
  hideFailed: string;
  untitled: string;
};

const pt: UvttWords = {
  command: "Importar mapa Universal VTT…",
  title: "Importar mapa Universal VTT",
  intro:
    "Exporte o mapa do Dungeondraft, do DungeonFog ou do Dungeon Alchemist em Universal VTT (.dd2vtt, .df2vtt ou .uvtt), depois escolha ou solte o arquivo aqui. O Verso cria uma pasta com a imagem do mapa e um board com uma cena: a grade do arquivo, as paredes, as portas e as luzes. O arquivo pode ter até 40 MB; o original não é copiado para a pasta.",
  choose: "Escolher arquivo…",
  dropHere: "ou solte o arquivo aqui",
  where: "Pasta",
  cancel: "Cancelar",
  create: "Importar",
  working: "Importando o mapa…",
  empty: "Nenhum arquivo escolhido ainda.",
  summary: (w, h, cell, walls, doors) => `Mapa de ${w} × ${h} quadrados (${cell} px cada), ${walls === 1 ? "1 parede" : `${walls} paredes`} e ${doors === 1 ? "1 porta" : `${doors} portas`}.`,
  lights: (n) => `${n === 1 ? "1 luz do arquivo entra como luz da cena" : `${n} luzes do arquivo entram como luzes da cena`}, com o raio e a cor do arquivo: aparecem quando a cena está na Penumbra ou no Escuro (Iluminação).`,
  lightsSkipped: (n) => `${n === 1 ? "1 luz do arquivo sem lugar ou sem alcance foi ignorada" : `${n} luzes do arquivo sem lugar ou sem alcance foram ignoradas`}.`,
  skipped: (n) => `${n === 1 ? "1 porta sem as duas pontas foi ignorada" : `${n} portas sem as duas pontas foram ignoradas`}.`,
  origin: "A origem do mapa no arquivo não é 0, 0: as paredes foram postas a partir do canto da imagem. Confira-as no editor de paredes.",
  hideLabel: "Os jogadores ainda não veem esta imagem",
  hideNote: "A pasta nasce escondida da mesa antes de a imagem ser gravada, então a imagem não chega ao aparelho de nenhum jogador. Você a mostra depois em Acesso.",
  scale: "Cada quadrado vale",
  scaleHint: "O arquivo diz quantos pixels tem um quadrado, mas não quanto ele vale no jogo. A régua, o raio das luzes e o alcance da visão medem por isto.",
  scaleOther: "Outro",
  scaleValue: "Valor",
  scaleUnit: "Unidade",
  scaleBad: "Diga quanto vale um quadrado: um número maior que zero.",
  makes: (folder, hidden, scale) => `Cria a pasta “${folder}” com a imagem do mapa e o board com a cena${hidden ? ", escondida dos jogadores" : ""}. Cada quadrado vale ${scale}.`,
  tooBig: (name, mb, most) => `${name} tem ${mb} MB e o limite é ${most} MB: um arquivo maior não cabe com folga na memória de um celular.`,
  why: {
    notJson: "Este arquivo não é um JSON, então não é um mapa Universal VTT.",
    notUvtt: "Este JSON não tem a forma de um mapa Universal VTT (falta a resolução do mapa).",
    noImage: "O arquivo não traz a imagem do mapa.",
    badImage: "A imagem do arquivo não é PNG nem WebP.",
    badResolution: "O tamanho do mapa ou os pixels por quadrado do arquivo estão fora do que o Verso aceita.",
  },
  manyWalls: (n) => `Este mapa tem ${n.toLocaleString("pt-BR")} paredes; pode ficar lento no celular`,
  exists: "Já existe algo com esse nome nessa pasta.",
  made: (folder) => `Mapa importado em “${folder}”.`,
  madeHidden: " Escondido dos jogadores até você mostrar.",
  hideFailed: "Não foi possível esconder a pasta dos jogadores, então nada foi gravado.",
  untitled: "Mapa",
};

const en: UvttWords = {
  command: "Import Universal VTT map…",
  title: "Import Universal VTT map",
  intro:
    "Export the map from Dungeondraft, DungeonFog or Dungeon Alchemist as Universal VTT (.dd2vtt, .df2vtt or .uvtt), then choose or drop the file here. Verso makes a folder with the map's picture and a board with a scene: the file's grid, its walls, its doors and its lights. The file may be up to 40 MB; the original is not copied into the folder.",
  choose: "Choose file…",
  dropHere: "or drop the file here",
  where: "Folder",
  cancel: "Cancel",
  create: "Import",
  working: "Importing the map…",
  empty: "No file chosen yet.",
  summary: (w, h, cell, walls, doors) => `Map of ${w} × ${h} squares (${cell} px each), ${walls === 1 ? "1 wall" : `${walls} walls`} and ${doors === 1 ? "1 door" : `${doors} doors`}.`,
  lights: (n) => `${n === 1 ? "1 light in the file comes in as a light of the scene" : `${n} lights in the file come in as lights of the scene`}, with the file's radius and colour: they show when the scene is Dim or Dark (Lighting).`,
  lightsSkipped: (n) => `${n === 1 ? "1 light in the file with no place or no range was left out" : `${n} lights in the file with no place or no range were left out`}.`,
  skipped: (n) => `${n === 1 ? "1 door without its two ends was" : `${n} doors without their two ends were`} left out.`,
  origin: "The map's origin in the file is not 0, 0: the walls were put from the picture's corner. Check them in the walls editor.",
  hideLabel: "Players do not see this picture yet",
  hideNote: "The folder is made hidden from the table before the picture is written, so the picture reaches no player's device. You show it later in Access.",
  scale: "Each square is",
  scaleHint: "The file says how many pixels a square has, not what it is worth in the game. The ruler, the lights' radius and vision's range measure by this.",
  scaleOther: "Other",
  scaleValue: "Value",
  scaleUnit: "Unit",
  scaleBad: "Say what a square is worth: a number above zero.",
  makes: (folder, hidden, scale) => `Creates the folder “${folder}” with the map's picture and the board with the scene${hidden ? ", hidden from the players" : ""}. Each square is ${scale}.`,
  tooBig: (name, mb, most) => `${name} is ${mb} MB and the limit is ${most} MB: a larger file does not fit comfortably in a phone's memory.`,
  why: {
    notJson: "This file is not JSON, so it is not a Universal VTT map.",
    notUvtt: "This JSON does not have the shape of a Universal VTT map (the map's resolution is missing).",
    noImage: "The file holds no map picture.",
    badImage: "The file's picture is neither a PNG nor a WebP.",
    badResolution: "The map's size or the pixels per square in the file are outside what Verso accepts.",
  },
  manyWalls: (n) => `This map has ${n.toLocaleString("en-US")} walls; it may be slow on a phone`,
  exists: "Something with that name is already in that folder.",
  made: (folder) => `Map imported in “${folder}”.`,
  madeHidden: " Hidden from the players until you show it.",
  hideFailed: "The folder could not be hidden from the players, so nothing was written.",
  untitled: "Map",
};

export const uvttWords = (lang: string): UvttWords => (lang.toLowerCase().startsWith("pt") ? pt : en);
export const uw: UvttWords = uvttWords(LANG);
