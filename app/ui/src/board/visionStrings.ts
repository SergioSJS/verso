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
  rangeHint: "Vazio: sem limite. 0: não vê nada. De dia e na penumbra, só as paredes limitam a visão; no escuro, o alcance limita a visão no escuro.",
  angle: "Ângulo (graus)",
  angleHint: "360: em volta toda.",
  facing: "Direção (graus)",
  facingHint: "0 é leste, 90 é sul.",
  heavy: "Esta cena tem muitas paredes: de dia a visão vai até as paredes, e isso pesa mais no servidor.",
  sees: "Este token dá visão",
  seesHint: (range: string) => `Ligado, vê ${range} em volta; desligado, ninguém vê por ele (alcance 0).`,
  who: "Quem vê por este token",
  whoHint: "O mestre vê pela visão de todos os tokens.",
  whos: { editors: "Quem edita a nota", players: "Todos os jogadores da mesa", chosen: "Jogadores escolhidos", gm: "Só o mestre" },
  chosenNone: "A mesa ainda não tem jogadores.",
  chosenNobody: "Nenhum escolhido: ninguém vê por ele por enquanto.",
  // The fog bar's ⋯.
  reset: "Recomeçar a exploração…",
  resetTitle: "O explorado e os fantasmas somem: tudo volta coberto, menos o que os tokens veem agora (pergunta antes)",
  resetAsk: (s: string) => `Recomeçar a exploração de ${s}? O que foi explorado e os fantasmas somem: tudo volta coberto, menos o que os tokens veem agora. Os aparelhos ficam com o que já receberam.`,
  resetYes: "Recomeçar",
  resetDone: (s: string) => `A exploração de ${s} recomeçou.`,
  forget: "Esquecer o explorado",
  forgetTitle: "Só a memória do que foi explorado some; os fantasmas ficam",
  forgetAsk: (s: string) => `Esquecer o que foi explorado em ${s}? Os fantasmas ficam. Os aparelhos ficam com o que já receberam.`,
  forgetYes: "Esquecer",
  forgetDone: (s: string) => `O explorado de ${s} foi esquecido.`,
  no: "Cancelar",
  failed: "A mesa não respondeu: nada mudou.",
  // The game master's token view, told to a screen reader only (no chip, 2026-11-19).
  viewOf: (name: string) => `Visão de ${name}`,
  viewEnded: "Vendo tudo de novo.",
  // The token view: why nothing shows (2026-11-18, the maintainer's test).
  blind: (name: string) => `${name} não vê nada: confira o alcance em Ajustes do token.`,
  // Fog mode (the maintainer, 2026-11-19), and the quick switch.
  fogMode: "Modo névoa",
  fogModeTitle: "Ligado: a névoa como os jogadores a têm, translúcida; com um token escolhido, só o que o jogador dele vê. Desligado: o mapa todo; com um token escolhido, até onde ele vê",
  quickOn: "Visão dos tokens",
  quickOnTitle: "Ligar a visão dos tokens nesta cena: os tokens do grupo enxergam 12 quadrados e as paredes barram a visão",
  quickDone: (names: readonly string[], range: string) => (names.length ? `Visão dos tokens ligada: ${list(names, "e")} ${names.length === 1 ? "enxerga" : "enxergam"} ${range}.` : "Visão dos tokens ligada."),
  party: "Do grupo: revela a névoa ao explorar",
  partyHint: "Numa pasta sem servidor, só os tokens do grupo abrem a névoa no modo névoa. Sem nenhum marcado, contam os tokens sem nome público.",
  noName: "um token sem nome",
  // What a player is shown.
  lastSeen: "Visto por último",
  lastSeenOf: (name: string) => `Visto por último: ${name}`,
  inSight: (scene: string, names: readonly string[], ghosts: readonly string[]) =>
    `${scene}: ${names.length ? `à vista ${list(names, "e")}` : "nada à vista"}${ghosts.length ? `. Visto por último: ${list(ghosts, "e")}` : ""}.`,
  playersFogSaid: (scene: string) => `${scene}: a névoa dos jogadores está à mostra.`,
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
  rangeHint: "Empty: no limit. 0: sees nothing. By day and in dim light only walls limit sight; in the dark the range bounds darkvision.",
  angle: "Angle (degrees)",
  angleHint: "360: all around.",
  facing: "Facing (degrees)",
  facingHint: "0 is east, 90 is south.",
  heavy: "This scene has many walls: by day sight reaches every wall, and that weighs more on the server.",
  sees: "This token gives sight",
  seesHint: (range) => `On, it sees ${range} around; off, nobody sees through it (range 0).`,
  who: "Who sees through this token",
  whoHint: "The game master sees through every token's sight.",
  whos: { editors: "Who edits the note", players: "Every player at the table", chosen: "Chosen players", gm: "Only the game master" },
  chosenNone: "The table has no players yet.",
  chosenNobody: "Nobody chosen: nobody sees through it for now.",
  reset: "Reset exploration…",
  resetTitle: "What was explored and the ghosts go: everything is covered again but what the tokens see now (asks first)",
  resetAsk: (s) => `Reset the exploration of ${s}? What was explored and the ghosts go: everything is covered again but what the tokens see now. Devices keep what they already received.`,
  resetYes: "Reset",
  resetDone: (s) => `The exploration of ${s} was reset.`,
  forget: "Forget explored",
  forgetTitle: "Only the memory of what was explored goes; the ghosts stay",
  forgetAsk: (s) => `Forget what was explored in ${s}? The ghosts stay. Devices keep what they already received.`,
  forgetYes: "Forget",
  forgetDone: (s) => `What was explored in ${s} was forgotten.`,
  no: "Cancel",
  failed: "The table did not answer: nothing changed.",
  viewOf: (name) => `${name}'s view`,
  viewEnded: "Seeing all again.",
  blind: (name) => `${name} sees nothing: check the range in the token's settings.`,
  fogMode: "Fog mode",
  fogModeTitle: "On: the fog as the players have it, translucent; with a token picked, only what its player sees. Off: the whole map; with a token picked, how far it sees",
  quickOn: "Token vision",
  quickOnTitle: "Turn token vision on in this scene: the party's tokens see 12 squares and walls stop sight",
  quickDone: (names, range) => (names.length ? `Token vision on: ${list(names, "and")} ${names.length === 1 ? "sees" : "see"} ${range}.` : "Token vision on."),
  party: "Party: reveals the fog when exploring",
  partyHint: "In a folder with no server, only the party's tokens open the fog in fog mode. With none marked, the tokens with no public name count.",
  noName: "a token with no name",
  lastSeen: "Last seen",
  lastSeenOf: (name) => `Last seen: ${name}`,
  inSight: (scene, names, ghosts) => `${scene}: ${names.length ? `in sight ${list(names, "and")}` : "nothing in sight"}${ghosts.length ? `. Last seen: ${list(ghosts, "and")}` : ""}.`,
  playersFogSaid: (scene) => `${scene}: the players' fog is shown.`,
};

export type VisionStrings = typeof pt;

/** The words for the interface's language (`pt…` or anything else). */
export function visionStrings(lang: string): VisionStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
