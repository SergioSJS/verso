// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What token vision says (ADR 0121 item 10, step T12), in both of the
// interface's languages (ADR 0035).

import type { Scope } from "./vision";

const NAMELESS = { e: ["um token sem nome", "tokens sem nome"], and: ["a token with no name", "tokens with no name"] } as const;
/** Those with no name are counted, last: never "a token with no name" three times over. */
const counted = (names: readonly string[], and: keyof typeof NAMELESS): readonly string[] => {
  const [one, many] = NAMELESS[and];
  const named = names.filter((n) => n !== one);
  const rest = names.length - named.length;
  return rest === 0 ? names : [...named, rest === 1 ? one : `${rest} ${many}`];
};
const list = (all: readonly string[], and: keyof typeof NAMELESS): string => joined(counted(all, and), and);
const joined = (names: readonly string[], and: string): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} ${and} ${names[names.length - 1]}`);

const pt = {
  // The scene's settings.
  vision: "Visão dos tokens",
  visionHint: "Cada jogador vê só o que os tokens dele veem; as paredes param a visão. O que foi explorado fica escurecido, e o resto, coberto.",
  // A server's folder that is no table (play/noTableHost.ts).
  noTable: "Aqui a visão dos tokens, o modo névoa e a pausa ainda não fazem nada: no servidor, eles valem numa mesa, e esta pasta não é uma. A escolha fica guardada na cena até lá.",
  noTableOwner: "Quem é dono da pasta pode torná-la uma mesa.",
  noTableMake: "Aplicar e tornar a pasta uma mesa",
  noTableMakeTitle: "Grava estes ajustes e transforma a pasta numa mesa: você é o mestre e escolhe o que os jogadores veem",
  noTableDone: "Visão dos tokens gravada na cena. Ela começa a valer quando a pasta for uma mesa: veja em Ajustes da cena.",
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
  // Turning vision off where the players may see the scene.
  offAsk: "Desligar a visão dos tokens?",
  offShows: "Sem ela, os jogadores veem a cena inteira, menos o que a névoa cobre: o mapa, os tokens e as notas que a visão escondia. O que um aparelho receber não pode ser tomado de volta.",
  offCover: "Cobrir tudo e desligar",
  offAnyway: "Desligar sem cobrir",
  // The token's dialog.
  tokenVision: "Visão",
  tokenVisionHint: "Só o mestre vê estes valores.",
  darkvision: (unit: string) => `Visão no escuro (${unit})`,
  unitsNone: "unidades do board",
  darkvisionNone: "nenhuma",
  darkvisionHint: "Numa cena escura, até esta distância o token vê sem luz; vazio, só vê o que está iluminado. De dia e na penumbra ele vê toda a linha de visão: só as paredes barram.",
  oldRange: (range: string) => `Este token tem no arquivo um alcance antigo de ${range}: no escuro a visão no escuro não passa dele.`,
  darkvisionBad: "Um número, sem a unidade (vazio: nenhuma). O arquivo fica como estava até ele ser lido.",
  angle: "Ângulo (graus)",
  angleHint: "360: em volta toda.",
  facing: "Direção (graus)",
  facingHint: "0 é leste, 90 é sul.",
  heavy: "Esta cena tem muitas paredes: de dia a visão vai até as paredes, e isso pesa mais no servidor.",
  sees: "Este token dá visão",
  seesHint: "Ligado, vê tudo o que tem luz na linha de visão dele; desligado, ninguém vê por ele.",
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
  blind: (name: string) => `${name} não vê nada: em Ajustes do token, confira se ele dá visão e, numa cena escura, a visão no escuro dele.`,
  // A player's own token that sees nothing (darkNotice.tsx).
  inDark: (names: readonly string[]) => `Está escuro: ${list(names, "e")} ${names.length === 1 ? "não enxerga" : "não enxergam"} nada em volta. Só com uma luz por perto ou visão no escuro.`,
  // Fog mode (the maintainer, 2026-11-19), and the quick switch.
  fogMode: "Modo névoa",
  fogModeTitle: "Ligado: a névoa como os jogadores a têm, translúcida; com um token escolhido, só o que o jogador dele vê. Desligado: o mapa todo; com um token escolhido, até onde ele vê",
  quickOn: "Visão dos tokens",
  quickOnTitle: "Ligar a visão dos tokens nesta cena: os tokens do grupo veem toda a linha de visão, as paredes barram a visão, e no escuro eles enxergam 12 quadrados",
  quickDone: (names: readonly string[], range: string) => (names.length && range ? `Visão dos tokens ligada: no escuro, ${list(names, "e")} ${names.length === 1 ? "enxerga" : "enxergam"} ${range}.` : "Visão dos tokens ligada."),
  party: "Do grupo: revela a névoa ao explorar",
  partyHint: "Numa pasta sem servidor, só os tokens do grupo abrem a névoa no modo névoa. Sem nenhum marcado, contam os tokens sem nome público.",
  noName: NAMELESS.e[0] as string,
  // What a player is shown.
  lastSeenOf: (name: string) => `Visto por último: ${name}`,
  inSight: (scene: string, names: readonly string[], ghosts: readonly string[]) =>
    `${scene}: ${names.length ? `à vista ${list(names, "e")}` : "nada à vista"}${ghosts.length ? `. Visto por último: ${list(ghosts, "e")}` : ""}.`,
  playersFogSaid: (scene: string) => `${scene}: a névoa dos jogadores está à mostra.`,
};

const en: typeof pt = {
  vision: "Token vision",
  visionHint: "Each player sees only what their tokens see; walls stop sight. What was explored stays dimmed, the rest covered.",
  noTable: "Token vision, the fog mode and the pause do nothing here yet: on a server they work at a table, and this folder is not one. The scene keeps the choice until then.",
  noTableOwner: "The folder's owner can make it a table.",
  noTableMake: "Apply and make the folder a table",
  noTableMakeTitle: "Saves these settings and turns the folder into a table: you are the game master and choose what the players see",
  noTableDone: "Token vision saved in the scene. It starts working when the folder is a table: see the scene's settings.",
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
  offAsk: "Turn token vision off?",
  offShows: "Without it, the players see the whole scene but for what the fog covers: the map, the tokens and the notes that vision was hiding. What a device receives cannot be taken back.",
  offCover: "Cover all and turn off",
  offAnyway: "Turn off without covering",
  tokenVision: "Vision",
  tokenVisionHint: "Only the game master sees these values.",
  darkvision: (unit) => `Darkvision (${unit})`,
  unitsNone: "board units",
  darkvisionNone: "none",
  darkvisionHint: "In a dark scene the token sees with no light within this distance; empty, it sees only what is lit. By day and in dim light it sees its whole line of sight: only walls stop it.",
  oldRange: (range) => `This token's file holds an old range of ${range}: in the dark its darkvision does not reach past it.`,
  darkvisionBad: "A number, with no unit (empty: none). The file stays as it was until it reads.",
  angle: "Angle (degrees)",
  angleHint: "360: all around.",
  facing: "Facing (degrees)",
  facingHint: "0 is east, 90 is south.",
  heavy: "This scene has many walls: by day sight reaches every wall, and that weighs more on the server.",
  sees: "This token gives sight",
  seesHint: "On, it sees whatever is lit in its line of sight; off, nobody sees through it.",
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
  blind: (name) => `${name} sees nothing: in the token's settings, check that it gives sight and, in a dark scene, its darkvision.`,
  inDark: (names) => `It is dark: ${list(names, "and")} ${names.length === 1 ? "sees" : "see"} nothing around. Only with a light nearby or darkvision.`,
  fogMode: "Fog mode",
  fogModeTitle: "On: the fog as the players have it, translucent; with a token picked, only what its player sees. Off: the whole map; with a token picked, how far it sees",
  quickOn: "Token vision",
  quickOnTitle: "Turn token vision on in this scene: the party's tokens see their whole line of sight, walls stop sight, and in the dark they see 12 squares",
  quickDone: (names, range) => (names.length && range ? `Token vision on: in the dark, ${list(names, "and")} ${names.length === 1 ? "sees" : "see"} ${range}.` : "Token vision on."),
  party: "Party: reveals the fog when exploring",
  partyHint: "In a folder with no server, only the party's tokens open the fog in fog mode. With none marked, the tokens with no public name count.",
  noName: NAMELESS.and[0],
  lastSeenOf: (name) => `Last seen: ${name}`,
  inSight: (scene, names, ghosts) => `${scene}: ${names.length ? `in sight ${list(names, "and")}` : "nothing in sight"}${ghosts.length ? `. Last seen: ${list(ghosts, "and")}` : ""}.`,
  playersFogSaid: (scene) => `${scene}: the players' fog is shown.`,
};

export type VisionStrings = typeof pt;

/** The words for the interface's language (`pt…` or anything else). */
export function visionStrings(lang: string): VisionStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}
