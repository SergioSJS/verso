// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What token vision says (ADR 0121 item 10, step T12), in both of the
// interface's languages (ADR 0035).

import type { Scope } from "./vision";

const list = (names: readonly string[], and: string): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]}`);

const pt = {
  // The scene's settings.
  vision: "Visão dos tokens",
  visionHint: "Cada jogador vê só o que os tokens dele veem; as paredes param a visão. O que foi explorado fica escurecido, e o resto, coberto.",
  scope: "Quem compartilha a visão",
  scopes: { player: "Por jogador", party: "Pelo grupo", token: "Por token" } as Record<Scope, string>,
  scopeHints: {
    player: "Cada jogador vê pelos próprios tokens e lembra o que explorou.",
    party: "Os jogadores veem e lembram juntos.",
    token: "Cada token lembra o que ele explorou.",
  } as Record<Scope, string>,
  live: "A visão acompanha o arraste (ao vivo)",
  liveHint: "Desligado, a visão muda quando o token é solto.",
  ghosts: "Fantasmas: onde um token foi visto por último",
  needsMap: "A visão dos tokens precisa de uma figura como mapa da cena, como a névoa.",
  // Changing the scope.
  scopeAsk: "Mudar quem compartilha a visão?",
  scopeGains: {
    party: "Pelo grupo: a memória de cada jogador e de cada token passa a ser do grupo, compartilhada por todos.",
    player: "Por jogador: cada jogador fica com a memória do grupo e com a dos seus tokens.",
    token: "Por token: cada token recebe a memória dos jogadores que o movem.",
  } as Record<Scope, string>,
  scopeKeeps: "Nada é tirado de ninguém, e o que um aparelho já recebeu não pode ser tomado de volta.",
  scopeYes: "Mudar",
  scopeNo: "Cancelar",
  scopeFailed: "A mesa não mudou quem compartilha a visão: nada foi gravado.",
  // The token's dialog.
  tokenVision: "Visão",
  tokenVisionHint: "Só o mestre vê estes valores.",
  range: (unit: string) => `Alcance (${unit})`,
  unitsNone: "unidades do board",
  unlimited: "sem limite",
  rangeHint: "Vazio: sem limite. 0: não vê nada.",
  angle: "Ângulo (graus)",
  angleHint: "360: em volta toda.",
  facing: "Direção (graus)",
  facingHint: "0 é leste, 90 é sul.",
  heavy: "Esta cena tem muitas paredes: uma visão sem limite pesa mais no servidor. Um alcance a deixa mais leve.",
  sees: "Este token dá visão",
  seesHint: (range: string) => `Ligado, vê ${range} em volta; desligado, ninguém vê por ele (alcance 0).`,
  who: "Quem vê por este token",
  whoHint: "O mestre vê pela visão de todos os tokens.",
  whos: { editors: "Quem edita a nota", players: "Todos os jogadores da mesa", chosen: "Jogadores escolhidos", gm: "Só o mestre" },
  chosenNone: "A mesa ainda não tem jogadores.",
  chosenNobody: "Nenhum escolhido: ninguém vê por ele por enquanto.",
  // The fog bar's ⋯.
  reset: "Reiniciar a névoa",
  resetTitle: "O explorado e os fantasmas somem; a névoa que você pintou fica",
  resetAsk: (s: string) => `Reiniciar a névoa de ${s}? O que foi explorado e os fantasmas somem; a névoa que você pintou fica. Os aparelhos ficam com o que já receberam.`,
  resetYes: "Reiniciar",
  resetDone: (s: string) => `A névoa de ${s} foi reiniciada.`,
  forget: "Esquecer o explorado",
  forgetTitle: "Só a memória do que foi explorado some; os fantasmas ficam",
  forgetAsk: (s: string) => `Esquecer o que foi explorado em ${s}? Os fantasmas ficam. Os aparelhos ficam com o que já receberam.`,
  forgetYes: "Esquecer",
  forgetDone: (s: string) => `O explorado de ${s} foi esquecido.`,
  no: "Cancelar",
  failed: "A mesa não respondeu: nada mudou.",
  hideSight: "Esconder a visão dos jogadores",
  showSight: "Mostrar a visão dos jogadores",
  // The game master's token view.
  seeingAs: (name: string) => `Vendo como ${name}`,
  seeAll: "Ver tudo",
  viewHint: "Esc, um clique no chão ou Ver tudo volta.",
  viewHintTap: "Um toque no chão ou Ver tudo volta.",
  ghostCount: (n: number) => (n === 0 ? "Nenhum fantasma" : n === 1 ? "1 fantasma" : `${n} fantasmas`),
  removeGhost: (name: string) => `Tirar fantasma: ${name}`,
  ghostRemoved: (name: string) => `O fantasma de ${name} foi tirado.`,
  viewSaid: (name: string, ghosts: number) => `Vendo só o que ${name} vê${ghosts ? `; ${ghosts === 1 ? "1 fantasma" : `${ghosts} fantasmas`}` : ""}.`,
  viewEnded: "Vendo tudo de novo.",
  // The token view in Jogar: why nothing shows (2026-11-18, the maintainer's test).
  blind: (name: string) => `${name} não vê nada: confira o alcance em Ajustes do token.`,
  underPaint: (name: string) => `O que ${name} vê está sob a névoa que você pintou, e a névoa pintada vence a visão: revele a área em Névoa.`,
  sightToggle: "Visão dos jogadores",
  sightToggleTitle: "Mostrar ou esconder, em laranja, o que os tokens dos jogadores veem agora",
  noName: "um token sem nome",
  // What a player is shown.
  lastSeen: "Visto por último",
  lastSeenOf: (name: string) => `Visto por último: ${name}`,
  inSight: (scene: string, names: readonly string[], ghosts: readonly string[]) =>
    `${scene}: ${names.length ? `à vista ${list(names, "e")}` : "nada à vista"}${ghosts.length ? `. Visto por último: ${list(ghosts, "e")}` : ""}.`,
  playersSight: (scene: string) => `${scene}: a visão dos jogadores está contornada.`,
};

const en: typeof pt = {
  vision: "Token vision",
  visionHint: "Each player sees only what their tokens see; walls stop sight. What was explored stays dimmed, the rest covered.",
  scope: "Who shares sight",
  scopes: { player: "Per player", party: "Per party", token: "Per token" },
  scopeHints: {
    player: "Each player sees by their own tokens and remembers what they explored.",
    party: "The players see and remember together.",
    token: "Each token remembers what it explored.",
  },
  live: "Sight follows the drag (live)",
  liveHint: "Off, sight changes when the token is dropped.",
  ghosts: "Ghosts: where a token was last seen",
  needsMap: "Token vision needs a picture as the scene's map, as fog does.",
  scopeAsk: "Change who shares sight?",
  scopeGains: {
    party: "Per party: every player's and every token's memory becomes the party's, shared by all.",
    player: "Per player: each player keeps the party's memory and their own tokens'.",
    token: "Per token: each token gets the memory of the players who move it.",
  },
  scopeKeeps: "Nothing is taken away, and what a device already holds cannot be taken back.",
  scopeYes: "Change",
  scopeNo: "Cancel",
  scopeFailed: "The table did not change who shares sight: nothing was saved.",
  tokenVision: "Vision",
  tokenVisionHint: "Only the game master sees these values.",
  range: (unit) => `Range (${unit})`,
  unitsNone: "board units",
  unlimited: "unlimited",
  rangeHint: "Empty: no limit. 0: sees nothing.",
  angle: "Angle (degrees)",
  angleHint: "360: all around.",
  facing: "Facing (degrees)",
  facingHint: "0 is east, 90 is south.",
  heavy: "This scene has many walls: unlimited sight weighs more on the server. A range makes it lighter.",
  sees: "This token gives sight",
  seesHint: (range) => `On, it sees ${range} around; off, nobody sees through it (range 0).`,
  who: "Who sees through this token",
  whoHint: "The game master sees through every token's sight.",
  whos: { editors: "Who edits the note", players: "Every player at the table", chosen: "Chosen players", gm: "Only the game master" },
  chosenNone: "The table has no players yet.",
  chosenNobody: "Nobody chosen: nobody sees through it for now.",
  reset: "Reset fog",
  resetTitle: "What was explored and the ghosts go; the fog you painted stays",
  resetAsk: (s) => `Reset the fog of ${s}? What was explored and the ghosts go; the fog you painted stays. Devices keep what they already received.`,
  resetYes: "Reset",
  resetDone: (s) => `The fog of ${s} was reset.`,
  forget: "Forget explored",
  forgetTitle: "Only the memory of what was explored goes; the ghosts stay",
  forgetAsk: (s) => `Forget what was explored in ${s}? The ghosts stay. Devices keep what they already received.`,
  forgetYes: "Forget",
  forgetDone: (s) => `What was explored in ${s} was forgotten.`,
  no: "Cancel",
  failed: "The table did not answer: nothing changed.",
  hideSight: "Hide the players' sight",
  showSight: "Show the players' sight",
  seeingAs: (name) => `Seeing as ${name}`,
  seeAll: "See all",
  viewHint: "Esc, a click on the ground or See all goes back.",
  viewHintTap: "A tap on the ground or See all goes back.",
  ghostCount: (n) => (n === 0 ? "No ghosts" : n === 1 ? "1 ghost" : `${n} ghosts`),
  removeGhost: (name) => `Remove ghost: ${name}`,
  ghostRemoved: (name) => `The ghost of ${name} was removed.`,
  viewSaid: (name, ghosts) => `Seeing only what ${name} sees${ghosts ? `; ${ghosts === 1 ? "1 ghost" : `${ghosts} ghosts`}` : ""}.`,
  viewEnded: "Seeing all again.",
  blind: (name) => `${name} sees nothing: check the range in the token's settings.`,
  underPaint: (name) => `What ${name} sees is under the fog you painted, and painted fog wins over sight: reveal the area with Fog.`,
  sightToggle: "Players' sight",
  sightToggleTitle: "Show or hide, in orange, what the players' tokens see now",
  noName: "a token with no name",
  lastSeen: "Last seen",
  lastSeenOf: (name) => `Last seen: ${name}`,
  inSight: (scene, names, ghosts) => `${scene}: ${names.length ? `in sight ${list(names, "and")}` : "nothing in sight"}${ghosts.length ? `. Last seen: ${list(ghosts, "and")}` : ""}.`,
  playersSight: (scene) => `${scene}: the players' sight is outlined.`,
};

export type VisionStrings = typeof pt;

/** The words for the interface's language (`pt…` or anything else). */
export function visionStrings(lang: string): VisionStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
