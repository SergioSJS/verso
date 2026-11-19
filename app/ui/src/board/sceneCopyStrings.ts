// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a scene copied whole says (ADR 0121, the copy and paste of a scene,
// 2026-11-19; sceneCopy.ts), in both of the interface's languages (ADR
// 0035): the copy made, its teleports unlinked, a copy covered because its
// fog could not come, a fog stroke refused, and the map card offered.

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);
const named = (names: readonly string[], none: string): string => names.map((n) => `“${n || none}”`).join(", ");

const pt = {
  copied: (names: readonly string[]): string => `${names.length === 1 ? "Cena colada" : "Cenas coladas"}: ${named(names, "Sem nome")}, com névoa, paredes e teleportes.`,
  unlinked: (n: number): string => `${n} ${plural(n, "teleporte desligado", "teleportes desligados")}: o par ficou na outra cena. Ligue de novo com a ferramenta Teleporte.`,
  covered: (names: readonly string[]): string => `Cena colada coberta de névoa: ${named(names, "Sem nome")}. Revele o que os jogadores podem ver.`,
  refused: "A névoa não se cola sozinha: copie a cena inteira, ou pinte com a ferramenta Névoa.",
  offer: (scene: string): string => `Mapa colado em “${scene || "Sem nome"}”.`,
  useAsMap: "Usar como mapa desta cena",
  useAsMapTitle: "A grade desta cena passa a se alinhar a este mapa",
  usedAsMap: (scene: string): string => `“${scene || "Sem nome"}” usa o mapa colado. Confira o alinhamento da grade.`,
  close: "Fechar",
};

const en: typeof pt = {
  copied: (names: readonly string[]): string => `${names.length === 1 ? "Scene pasted" : "Scenes pasted"}: ${named(names, "Untitled")}, with fog, walls and teleports.`,
  unlinked: (n: number): string => `${n} ${plural(n, "teleport", "teleports")} unlinked: the other end stayed in the other scene. Link again with the Teleport tool.`,
  covered: (names: readonly string[]): string => `Pasted scene covered in fog: ${named(names, "Untitled")}. Reveal what the players may see.`,
  refused: "Fog is not pasted on its own: copy the whole scene, or paint with the Fog tool.",
  offer: (scene: string): string => `Map pasted into “${scene || "Untitled"}”.`,
  useAsMap: "Use as this scene's map",
  useAsMapTitle: "This scene's grid is aligned to this map from now on",
  usedAsMap: (scene: string): string => `“${scene || "Untitled"}” now uses the pasted map. Check the grid's alignment.`,
  close: "Close",
};

export type SceneCopyStrings = typeof pt;
export const sceneCopyStrings = (lang: string): SceneCopyStrings => (lang.toLowerCase().startsWith("pt") ? pt : en);
