// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What dynamic lighting says (ADR 0121 item 11, step T13), in both of the
// interface's languages (ADR 0035): the game master's Iluminação editor,
// and the token's light in its dialog (its darkvision is in its Vision
// section, `visionStrings`, decided 2026-11-21).

import { type LightLevel } from "./lights";

export type LightHint = "place" | "picked";

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

const pt = {
  tool: "Iluminação",
  toolDesc: "Luzes da cena e o quanto ela é escura: no escuro, cada jogador vê o que está iluminado e à vista do seu token, mesmo longe; só uma parede esconde",
  group: "Editor de luzes",
  help: "Setas movem a mira de uma célula. Enter ou Espaço põe uma luz onde a mira está, ou escolhe a luz sob ela. Com uma luz escolhida, Delete a remove. Esc solta a luz escolhida. Tab chega aos botões.",
  hint: (k: LightHint, tap: boolean, dark: boolean): string => {
    const v = tap ? "Toque" : "Clique";
    const more = dark ? "" : " A cena está clara: as luzes só aparecem na penumbra e no escuro.";
    if (k === "picked") return `Arraste a luz para movê-la, ou ${v.toLowerCase()} em outro lugar para pôr outra.${more}`;
    return `${v} numa cena para pôr uma luz, ou numa luz para escolhê-la.${more}`;
  },
  count: (n: number): string => (n === 0 ? "Nenhuma luz" : `${n} ${plural(n, "luz", "luzes")}`),
  level: "Escuridão da cena",
  levelName: { daylight: "Dia", dim: "Penumbra", dark: "Escuro" } as Record<LightLevel, string>,
  levelTitle: {
    daylight: "Dia: tudo o que o token vê está claro; as luzes não aparecem",
    dim: "Penumbra: o mapa um pouco escuro e as luzes brilham; vê-se tudo o que está à vista",
    dark: "Escuro: o mapa bem escuro; cada jogador vê o que está iluminado e à vista do seu token (mesmo longe), e o resto só com visão no escuro",
  } as Record<LightLevel, string>,
  levelSaid: (scene: string, l: LightLevel): string => `${scene}: ${l === "daylight" ? "dia" : l === "dim" ? "penumbra" : "escuro"}.`,
  scenePick: "Cena",
  light: "Luz",
  placed: (scene: string): string => `Luz posta em ${scene}.`,
  moved: "Luz movida.",
  removed: "Luz removida.",
  remove: "Remover",
  removeTitle: "Remove esta luz",
  bright: "Luz forte",
  dim: "Penumbra",
  radiusUnit: (unit: string): string => `(${unit})`,
  color: "Cor",
  noColor: "Sem cor",
  flicker: "Tremula",
  flickerTitle: "A luz tremula de leve, como uma chama (nunca com o movimento reduzido do sistema)",
  torchOut: (name: string): string => `Apagar a luz de ${name}`,
  torchLight: (name: string): string => `Acender a luz de ${name}`,
  describe: (bright: string, dim: string): string => `luz forte até ${bright}, penumbra até ${dim}`,
  outside: "Ponha a luz dentro de uma cena.",
  noScene: "O board não tem cena: faça uma cena primeiro.",
  cursor: (scene: string): string => `Mira em ${scene}.`,
  done: "Concluir",
  // The token's dialog.
  tokenLight: "Luz que carrega",
  tokenLightTitle: "Uma tocha ou lanterna: ilumina em volta do token, aonde ele for (vale nas cenas escuras)",
  none: "nenhuma",
  lookTitle: "Luz",
  darkness: "Escuridão para os jogadores",
  darknessSaid: (pc: number): string => `${pc}%`,
  darknessHint: "Quanto o mapa escurece para os jogadores numa cena Escura (padrão 86%). A Penumbra e a escuridão translúcida do mestre acompanham na mesma proporção.",
  hues: "Cada luz na sua cor",
  huesHint: "Ligado, os jogadores passam a ver a cor de cada luz no brilho dela. Desligado (o padrão), eles veem um brilho quente e nunca recebem a cor de uma luz.",
  huesHere: "Jogadores veem cores",
  huesSaid: (on: boolean, scene: string): string => (on ? `${scene}: os jogadores veem cada luz na sua cor.` : `${scene}: os jogadores veem as luzes num brilho quente, sem as cores.`),
};

const en: typeof pt = {
  tool: "Lighting",
  toolDesc: "The scene's lights and how dark it is: in the dark, each player sees what is lit in her token's line of sight, however far; only a wall hides it",
  group: "Lights editor",
  help: "The arrows move the crosshair one cell. Enter or Space puts a light where the crosshair is, or picks the light under it. With a light picked, Delete removes it. Esc lets the picked light go. Tab reaches the buttons.",
  hint: (k: LightHint, tap: boolean, dark: boolean): string => {
    const v = tap ? "Tap" : "Click";
    const more = dark ? "" : " The scene is lit: lights show only in dim and dark scenes.";
    if (k === "picked") return `Drag the light to move it, or ${v.toLowerCase()} elsewhere to put another.${more}`;
    return `${v} in a scene to put a light, or on a light to pick it.${more}`;
  },
  count: (n: number): string => (n === 0 ? "No light" : `${n} ${plural(n, "light", "lights")}`),
  level: "The scene's darkness",
  levelName: { daylight: "Daylight", dim: "Dim", dark: "Dark" },
  levelTitle: {
    daylight: "Daylight: everything a token sees is lit; lights do not show",
    dim: "Dim: the map a little dark and the lights glowing; everything in sight is seen",
    dark: "Dark: the map very dark; each player sees what is lit in her token's line of sight (however far), the rest only with darkvision",
  },
  levelSaid: (scene: string, l: LightLevel): string => `${scene}: ${l === "daylight" ? "daylight" : l === "dim" ? "dim" : "dark"}.`,
  scenePick: "Scene",
  light: "Light",
  placed: (scene: string): string => `Light put in ${scene}.`,
  moved: "Light moved.",
  removed: "Light removed.",
  remove: "Remove",
  removeTitle: "Removes this light",
  bright: "Bright light",
  dim: "Dim light",
  radiusUnit: (unit: string): string => `(${unit})`,
  color: "Colour",
  noColor: "No colour",
  flicker: "Flickers",
  flickerTitle: "The light flickers a little, like a flame (never with the system's reduced motion)",
  torchOut: (name: string): string => `Put out ${name}'s light`,
  torchLight: (name: string): string => `Light ${name}'s light`,
  describe: (bright: string, dim: string): string => `bright light to ${bright}, dim to ${dim}`,
  outside: "Put the light inside a scene.",
  noScene: "The board has no scene: make a scene first.",
  cursor: (scene: string): string => `Crosshair in ${scene}.`,
  done: "Done",
  tokenLight: "Light it carries",
  tokenLightTitle: "A torch or a lantern: lights around the token wherever it goes (in dark scenes)",
  none: "none",
  lookTitle: "Light",
  darkness: "Darkness for the players",
  darknessSaid: (pc: number): string => `${pc}%`,
  darknessHint: "How much the map darkens for the players in a Dark scene (86% by default). Dim and the game master's translucent darkness follow in the same proportion.",
  hues: "Each light in its own colour",
  huesHint: "On, the players see each light's colour in its glow. Off (the default), they see a warm glow and are never sent a light's colour.",
  huesHere: "Players see colours",
  huesSaid: (on, scene) => (on ? `${scene}: the players see each light in its own colour.` : `${scene}: the players see the lights in a warm glow, without their colours.`),
};

export type LightStrings = typeof pt;
export const lightStrings = (lang: string): LightStrings => (lang.startsWith("pt") ? pt : en);
