// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a scene following its map card says (useMapFollow.ts), in both of
// the interface's languages (ADR 0035).

const pt = {
  unlock: "Destravar mapa",
  unlockTitle: "Deixa você arrastar o mapa da cena ou puxar uma alça (em Desenho); a grade, os tokens, as paredes, as portas, a névoa, os teleportes, as áreas e as luzes da cena o acompanham. Os jogadores nunca movem o mapa",
  lock: "Travar mapa",
  lockTitle: "Ninguém move nem redimensiona o mapa da cena",
  mapLocked: "Mapa travado",
  mapLockedHint: "Destravado, você arrasta o mapa ou puxa uma alça em Desenho, e tudo da cena vai junto. Os jogadores nunca movem o mapa.",
  unlocked: (name: string) => `Mapa de “${name}” destravado: em Desenho, clique nele e depois arraste, ou puxe uma alça.`,
  locked: (name: string) => `Mapa de “${name}” travado.`,
  followed: (name: string) => `“${name}” acompanhou o mapa: a grade, os tokens, as paredes e a névoa foram junto.`,
  move: "Mover mapa",
  moveTitle: "Arraste o mapa para onde quiser: a cena inteira vai junto (grade, tokens, paredes, portas, névoa, teleportes, luzes, sons e áreas), e o mapa continua travado",
  moveHint: (name: string, tap: boolean) => `Arraste o mapa de “${name}” para onde quiser. ${tap ? "Um toque sem arrastar desiste." : "Esc cancela."}`,
  moved: (name: string) => `“${name}” mudou de lugar com tudo o que é dela; o mapa continua travado.`,
  moveCancelled: "Mover mapa cancelado.",
  menu: "Mapa da cena",
};

const en: typeof pt = {
  unlock: "Unlock map",
  unlockTitle: "Lets you drag the scene's map or pull a handle (in Drawing); the scene's grid, tokens, walls, doors, fog, teleports, areas and lights follow it. Players never move the map",
  lock: "Lock map",
  lockTitle: "Nobody moves or resizes the scene's map",
  mapLocked: "Map locked",
  mapLockedHint: "Unlocked, you drag the map or pull a handle in Drawing, and everything of the scene goes with it. Players never move the map.",
  unlocked: (name) => `“${name}” map unlocked: in Drawing, click it, then drag it or pull a handle.`,
  locked: (name) => `“${name}” map locked.`,
  followed: (name) => `“${name}” followed its map: the grid, tokens, walls and fog went with it.`,
  move: "Move map",
  moveTitle: "Drag the map where you want it: the whole scene goes with it (grid, tokens, walls, doors, fog, teleports, lights, sounds and areas), and the map stays locked",
  moveHint: (name, tap) => `Drag “${name}”'s map where you want it. ${tap ? "A tap without a drag gives up." : "Esc cancels."}`,
  moved: (name) => `“${name}” moved with everything of it; the map stays locked.`,
  moveCancelled: "Move map cancelled.",
  menu: "Scene's map",
};

export type MapFollowStrings = typeof pt;

/** The words for the interface's language (`pt…` or anything else). */
export function mapFollowStrings(lang: string): MapFollowStrings {
  return lang.toLowerCase().startsWith("pt") ? pt : en;
}

/** Both languages, for the tests. */
export const MAP_FOLLOW_STRINGS = { pt, en };
