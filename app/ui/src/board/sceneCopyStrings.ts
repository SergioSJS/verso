// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a scene copied whole says (ADR 0121, the copy and paste of a scene,
// 2026-11-19; sceneCopy.ts), in both of the interface's languages (ADR
// 0035): the copy made, its teleports unlinked, a copy covered because its
// fog could not come, a fog stroke refused, and the map card offered.

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);
const named = (names: readonly string[], none: string): string => names.map((n) => `“${n || none}”`).join(", ");

const listed = (names: readonly string[], and: string): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]!}`);

/** What came with a scene, said only when it did (a scene with none said
 *  "com névoa, paredes e teleportes" all the same, 2026-12-22). */
export type Brought = "fog" | "walls" | "teleports";
const withAll = (brought: readonly Brought[], words: Record<Brought, string>, w: string, and: string): string => {
  const said = (["fog", "walls", "teleports"] as const).filter((b) => brought.includes(b)).map((b) => words[b]);
  if (said.length === 0) return "";
  return `, ${w} ${said.length === 1 ? said[0]! : `${said.slice(0, -1).join(", ")} ${and} ${said[said.length - 1]!}`}`;
};

const pt = {
  copied: (names: readonly string[], brought: readonly Brought[]): string => `${names.length === 1 ? "Cena colada" : "Cenas coladas"}: ${named(names, "Sem nome")}${withAll(brought, { fog: "névoa", walls: "paredes", teleports: "teleportes" }, "com", "e")}.`,
  duplicated: (names: readonly string[], brought: readonly Brought[], hidden: boolean): string =>
    `${names.length === 1 ? "Cena duplicada" : "Cenas duplicadas"}: ${named(names, "Sem nome")}${withAll(brought, { fog: "névoa", walls: "paredes", teleports: "teleportes" }, "com", "e")}.${hidden ? (names.length === 1 ? " Está escondida dos jogadores." : " Estão escondidas dos jogadores.") : ""}`,
  stayed: (names: readonly string[]): string => `${listed(names, "e")} ${names.length === 1 ? "ficou" : "ficaram"} na cena de antes: o personagem de um jogador está no board uma vez só.`,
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
  copied: (names: readonly string[], brought: readonly Brought[]): string => `${names.length === 1 ? "Scene pasted" : "Scenes pasted"}: ${named(names, "Untitled")}${withAll(brought, { fog: "fog", walls: "walls", teleports: "teleports" }, "with", "and")}.`,
  duplicated: (names: readonly string[], brought: readonly Brought[], hidden: boolean): string =>
    `${names.length === 1 ? "Scene duplicated" : "Scenes duplicated"}: ${named(names, "Untitled")}${withAll(brought, { fog: "fog", walls: "walls", teleports: "teleports" }, "with", "and")}.${hidden ? (names.length === 1 ? " It is hidden from the players." : " They are hidden from the players.") : ""}`,
  stayed: (names: readonly string[]): string => `${listed(names, "and")} stayed in the scene before: a player's character stands on the board once.`,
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
